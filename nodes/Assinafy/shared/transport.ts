import { createHash } from 'node:crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeListSearchItems,
	INodeListSearchResult,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError, sleep } from 'n8n-workflow';
import { DEFAULT_BASE_URL, resolveCredentialBaseUrl, validateAssinafyBaseUrl } from './baseUrl';
import { asArray } from './utils';

export const CREDENTIALS_TYPE = 'assinafyApi';
export const DELEGATED_CREDENTIAL_TYPE = 'assinafyOAuth2Api';

export function getCredentialsType(ctx: AssinafyContext): string {
	return ctx.getNode().parameters?.authentication === 'oAuth2'
		? DELEGATED_CREDENTIAL_TYPE
		: CREDENTIALS_TYPE;
}

/** Maximum number of records a finite node Limit may return. */
const MAX_LIST_LIMIT = 100;

/** Documented API page-size cap. */
const API_PAGE_CAP = 50;

/** Bounded retry budget for transient HTTP 429 (Too Many Requests) responses. */
const MAX_RETRIES = 3;

/** Hard stop for corrupt or hostile pagination metadata. */
const MAX_PAGINATION_PAGES = 10000;

export type AssinafyContext =
	IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions | IWebhookFunctions;

export interface AssinafyRequestOptions {
	method: IHttpRequestMethods;
	path: string;
	qs?: IDataObject;
	body?: IDataObject | IDataObject[] | Buffer | FormData | URLSearchParams;
	headers?: IDataObject;
	/** Request binary response (full response with Buffer body). Used for artifact downloads. */
	returnBinary?: boolean;
	/**
	 * Skip the X-Api-Key authentication header — for `/public/*` endpoints and
	 * signer-access-code flows where the API key is irrelevant.
	 */
	skipAuth?: boolean;
	/** Resolve discovery metadata at the origin rather than below /v1. */
	basePath?: 'origin';
	/** Single-use authorization codes and rotating refresh tokens cannot be replayed. */
	retry?: false;
	/** Token download links must not follow expired-link redirects to an HTML page. */
	disableFollowRedirect?: boolean;
}

/** Resolve the effective base URL from credentials (respects environment/custom override). */
export async function getBaseUrl(
	ctx: AssinafyContext,
	allowMissingCredentials = false,
): Promise<string> {
	const credentialsType = getCredentialsType(ctx);
	let credentials: {
		environment?: string;
		customBaseUrl?: string;
		baseUrl?: string;
	};
	try {
		credentials = (await ctx.getCredentials(credentialsType)) as typeof credentials;
	} catch (error) {
		const hasSelectedCredential = Boolean(ctx.getNode().credentials?.[credentialsType]);
		if (allowMissingCredentials && !hasSelectedCredential) return DEFAULT_BASE_URL;
		throw new NodeApiError(ctx.getNode(), error as JsonObject, {
			message: hasSelectedCredential
				? 'Selected Assinafy credentials could not be loaded'
				: 'Assinafy credentials are required for this operation',
		});
	}
	if (credentialsType === DELEGATED_CREDENTIAL_TYPE) return DEFAULT_BASE_URL;
	return normalizeBaseUrl(ctx, resolveCredentialBaseUrl(credentials));
}

/** Workspace discovered for an OAuth credential, kept for the current execution. */
const discoveredAccounts = new WeakMap<AssinafyContext, string>();

/** Resolve the default account (workspace) ID from credentials. Throws if missing. */
export async function getAccountId(ctx: AssinafyContext, encodeForPath = true): Promise<string> {
	const credentialsType = getCredentialsType(ctx);
	const credentials = (await ctx.getCredentials(credentialsType)) as { accountId?: string };
	let accountId = String(credentials.accountId ?? '').trim() || (discoveredAccounts.get(ctx) ?? '');
	if (!accountId && credentialsType === DELEGATED_CREDENTIAL_TYPE) {
		const accounts = asArray<IDataObject>(
			await assinafyApiRequest(ctx, { method: 'GET', path: '/accounts' }),
		);
		if (accounts.length !== 1 || typeof accounts[0].id !== 'string' || !accounts[0].id.trim()) {
			throw new NodeOperationError(
				ctx.getNode(),
				'OAuth must grant access to exactly one workspace',
			);
		}
		accountId = accounts[0].id.trim();
		discoveredAccounts.set(ctx, accountId);
	}
	if (!accountId) {
		throw new NodeOperationError(ctx.getNode(), 'Assinafy credentials are missing an Account ID');
	}
	return encodeForPath ? encodeURIComponent(accountId) : accountId;
}

/** Assemble the n8n HTTP options for an Assinafy request. */
function buildHttpOptions(
	url: string,
	options: AssinafyRequestOptions,
	extra: { qs?: IDataObject; returnFullResponse?: boolean } = {},
): IHttpRequestOptions {
	const requestOptions: IHttpRequestOptions = {
		method: options.method,
		url,
		timeout: 30000,
		...(options.disableFollowRedirect ? { disableFollowRedirect: true } : {}),
		headers: {
			Accept: 'application/json',
			...(options.headers ?? {}),
		},
	};

	const qs = extra.qs ?? options.qs;
	if (qs && Object.keys(qs).length > 0) {
		requestOptions.qs = qs;
	}

	if (options.body !== undefined) {
		const body = options.body;
		if (body instanceof FormData) {
			requestOptions.body = body as unknown as IDataObject;
		} else if (Array.isArray(body) && body.length === 0) {
			// n8n drops empty arrays unless the required JSON body is already serialized.
			requestOptions.body = Buffer.from('[]');
			requestOptions.headers = { ...requestOptions.headers, 'Content-Type': 'application/json' };
		} else if (Buffer.isBuffer(body) || body instanceof URLSearchParams) {
			requestOptions.body = body;
		} else {
			requestOptions.body = body as unknown as IDataObject;
			requestOptions.json = true;
		}
	}

	if (options.returnBinary) {
		requestOptions.encoding = 'arraybuffer';
		requestOptions.returnFullResponse = true;
	}
	if (extra.returnFullResponse) {
		requestOptions.returnFullResponse = true;
	}

	return requestOptions;
}

/** Issue the HTTP call with a bounded retry budget for rate-limit responses. */
async function sendRequest(
	ctx: AssinafyContext,
	options: AssinafyRequestOptions,
	requestOptions: IHttpRequestOptions,
): Promise<unknown> {
	for (let attempt = 0; ; attempt++) {
		try {
			return options.skipAuth
				? ((await ctx.helpers.httpRequest.call(ctx, requestOptions)) as unknown)
				: ((await ctx.helpers.httpRequestWithAuthentication.call(
						ctx,
						getCredentialsType(ctx),
						requestOptions,
					)) as unknown);
		} catch (error) {
			// A 429 is refused before the handler runs, so the request had no effect:
			// replaying it cannot duplicate a mutation, whatever the method. A 429
			// without an HTTP response came from n8n's own OAuth token refresh, and
			// the token endpoint is never replayed. Every other failure stays
			// single-shot, because an ambiguous response could mean the mutation was
			// applied.
			if (
				options.retry !== false &&
				getHttpCode(error) === 429 &&
				httpResponse(error) !== undefined &&
				apiErrorDetails(error).code !== 'FreePlanEmailLimitExceeded' &&
				attempt < MAX_RETRIES
			) {
				const delay = retryDelayMs(error, attempt);
				if (delay <= 30000) {
					await sleep(delay);
					continue;
				}
			}
			const apiError = new NodeApiError(ctx.getNode(), error as JsonObject, {
				message: `Assinafy API ${options.method} ${options.path.replace(/(\/signers\/downloads\/)[^/]+/, '$1[redacted]')} failed`,
			});
			const rateLimit = getHttpCode(error) === 429 ? describeRateLimit(error) : undefined;
			if (rateLimit) {
				apiError.description = [apiError.description, rateLimit].filter(Boolean).join(' ');
			}
			throw apiError;
		}
	}
}

/**
 * Execute an authenticated request against the Assinafy API and return the
 * unwrapped `data` field from the response envelope.
 */
export async function assinafyApiRequest<T = IDataObject>(
	ctx: AssinafyContext,
	options: AssinafyRequestOptions,
): Promise<T> {
	const baseURL = await getBaseUrl(ctx, options.skipAuth === true);
	const url = `${options.basePath === 'origin' ? new URL(baseURL).origin : baseURL}${ensureLeadingSlash(options.path)}`;
	const requestOptions = buildHttpOptions(url, options);

	const response = await sendRequest(ctx, options, requestOptions);
	if (options.returnBinary) {
		return response as T;
	}
	return unwrapEnvelope<T>(response);
}

/** Collect every page of a list endpoint via the X-Pagination-* headers. */
export async function assinafyApiRequestAllItems<T = IDataObject>(
	ctx: AssinafyContext,
	options: Omit<AssinafyRequestOptions, 'returnBinary'> & {
		perPage?: number;
		maxItems?: number;
	},
): Promise<T[]> {
	const baseURL = await getBaseUrl(ctx, options.skipAuth === true);
	const perPage = Math.min(clampPageSize(options.perPage ?? API_PAGE_CAP), API_PAGE_CAP);
	const url = `${baseURL}${ensureLeadingSlash(options.path)}`;

	const items: T[] = [];
	const seenPages = new Set<string>();
	let page = 1;
	let lastPage = 1;

	do {
		if (page > MAX_PAGINATION_PAGES) {
			throw new NodeOperationError(
				ctx.getNode(),
				`Assinafy pagination exceeded the ${MAX_PAGINATION_PAGES}-page safety limit`,
			);
		}
		const qs: IDataObject = { ...(options.qs ?? {}), page, 'per-page': perPage };
		const requestOptions = buildHttpOptions(url, options, { qs, returnFullResponse: true });

		const response = (await sendRequest(ctx, options, requestOptions)) as {
			body?: unknown;
			headers?: IDataObject;
		};

		const chunk = asArray<T>(unwrapEnvelope(response.body));
		if (chunk.length > 0) {
			const fingerprint = createHash('sha256').update(JSON.stringify(chunk)).digest('hex');
			if (seenPages.has(fingerprint)) {
				throw new NodeOperationError(
					ctx.getNode(),
					'Assinafy pagination returned a repeated page; the upstream server may be ignoring the page parameter',
				);
			}
			seenPages.add(fingerprint);
		}
		const pageCount = readPaginationHeader(response.headers, 'x-pagination-page-count');
		if (pageCount !== undefined && pageCount > MAX_PAGINATION_PAGES) {
			throw new NodeOperationError(
				ctx.getNode(),
				`Assinafy pagination declared ${pageCount} pages, exceeding the ${MAX_PAGINATION_PAGES}-page safety limit`,
			);
		}
		items.push(...chunk);
		if (options.maxItems !== undefined && items.length >= options.maxItems) break;
		// Some reverse proxies omit Assinafy's pagination headers. A full page is
		// therefore enough evidence to probe the next page, stopping on a short or
		// empty response.
		const responsePageSize = readPaginationHeader(response.headers, 'x-pagination-per-page');
		const effectivePageSize =
			responsePageSize && responsePageSize <= perPage ? responsePageSize : perPage;
		// A zero count on a page that has records is wrong, so it counts as absent.
		lastPage = pageCount || (chunk.length >= effectivePageSize ? page + 1 : page);
		page += 1;
		if (chunk.length === 0) break;
	} while (page <= lastPage && lastPage > 0);

	return items;
}

/**
 * Run a standard list operation: honors the `returnAll`/`limit` node parameters
 * and returns one n8n item per record. Collapses the pagination boilerplate that
 * every account-scoped list resource shares.
 */
export async function executeListOperation(
	ctx: IExecuteFunctions,
	itemIndex: number,
	opts: { path: string; qs?: IDataObject; skipAuth?: boolean },
): Promise<INodeExecutionData[]> {
	const returnAll = ctx.getNodeParameter('returnAll', itemIndex, false) as boolean;

	if (returnAll) {
		const items = await assinafyApiRequestAllItems<IDataObject>(ctx, {
			method: 'GET',
			path: opts.path,
			qs: opts.qs,
			skipAuth: opts.skipAuth,
		});
		return items.map((item) => ({ json: item }));
	}

	const limit = clampPageSize(ctx.getNodeParameter('limit', itemIndex, 50) as number);
	if (limit <= API_PAGE_CAP) {
		const response = await assinafyApiRequest<IDataObject[]>(ctx, {
			method: 'GET',
			path: opts.path,
			qs: { ...(opts.qs ?? {}), 'per-page': limit },
			skipAuth: opts.skipAuth,
		});
		return asArray<IDataObject>(response).map((item) => ({ json: item }));
	}
	const items = await assinafyApiRequestAllItems<IDataObject>(ctx, {
		method: 'GET',
		path: opts.path,
		qs: opts.qs,
		skipAuth: opts.skipAuth,
		perPage: API_PAGE_CAP,
		maxItems: limit,
	});
	return items.slice(0, limit).map((item) => ({ json: item }));
}

/**
 * Back a `resourceLocator` list-search picker: requests one page, maps each
 * record through `toItem`, and emits an accurate next-page token derived from
 * the X-Pagination-Page-Count header. Shared by every listSearch method.
 */
export async function searchResource(
	ctx: ILoadOptionsFunctions,
	opts: { path: string; filter?: string; paginationToken?: string; perPage?: number },
	toItem: (entry: IDataObject) => INodeListSearchItems,
): Promise<INodeListSearchResult> {
	const baseURL = await getBaseUrl(ctx);
	const perPage = Math.min(clampPageSize(opts.perPage ?? API_PAGE_CAP), API_PAGE_CAP);
	const page = opts.paginationToken === undefined ? 1 : Number(opts.paginationToken);
	if (
		(opts.paginationToken !== undefined && !/^[1-9]\d*$/.test(opts.paginationToken)) ||
		!Number.isSafeInteger(page) ||
		page > MAX_PAGINATION_PAGES
	) {
		throw new NodeOperationError(ctx.getNode(), 'Invalid Assinafy pagination token');
	}

	const qs: IDataObject = { page, 'per-page': perPage };
	if (opts.filter) qs.search = opts.filter;

	const requestOptions = buildHttpOptions(
		`${baseURL}${ensureLeadingSlash(opts.path)}`,
		{ method: 'GET', path: opts.path },
		{ qs, returnFullResponse: true },
	);

	const response = (await sendRequest(ctx, { method: 'GET', path: opts.path }, requestOptions)) as {
		body?: unknown;
		headers?: IDataObject;
	};

	const items = asArray<IDataObject>(unwrapEnvelope(response.body));
	const result: INodeListSearchResult = { results: items.map(toItem) };
	const pageCount = readPaginationHeader(response.headers, 'x-pagination-page-count');
	if (pageCount !== undefined && pageCount > MAX_PAGINATION_PAGES) {
		throw new NodeOperationError(
			ctx.getNode(),
			'Assinafy pagination exceeded the page safety limit',
		);
	}
	const responsePageSize = readPaginationHeader(response.headers, 'x-pagination-per-page');
	const effectivePageSize =
		responsePageSize && responsePageSize <= perPage ? responsePageSize : perPage;
	if (
		page < MAX_PAGINATION_PAGES &&
		(pageCount ? page < pageCount : items.length >= effectivePageSize)
	) {
		result.paginationToken = String(page + 1);
	}
	return result;
}

export function unwrapEnvelope<T>(response: unknown): T {
	if (response && typeof response === 'object' && 'data' in (response as Record<string, unknown>)) {
		const envelope = response as { status?: number; data?: T };
		if (envelope.status === undefined || (envelope.status >= 200 && envelope.status < 300)) {
			return envelope.data as T;
		}
	}
	return response as T;
}

function ensureLeadingSlash(path: string): string {
	return path.startsWith('/') ? path : `/${path}`;
}

function clampPageSize(value: number): number {
	if (!Number.isFinite(value)) return MAX_LIST_LIMIT;
	return Math.max(1, Math.min(Math.trunc(value), MAX_LIST_LIMIT));
}

/**
 * Normalize a credential-supplied API origin before attaching authentication.
 * HTTPS is mandatory except for explicit loopback development URLs. User-info,
 * query strings and fragments are rejected so credentials cannot be confused
 * with, or leaked through, an ambiguous base URL.
 */
function normalizeBaseUrl(ctx: AssinafyContext, value: string): string {
	const result = validateAssinafyBaseUrl(value);
	if (!result.valid) {
		throw new NodeOperationError(ctx.getNode(), result.error);
	}
	return result.url;
}

/** Read a response header case-insensitively, taking the first value of a repeated header. */
function readHeader(headers: IDataObject | undefined, name: string): string | undefined {
	if (!headers) return undefined;
	const raw = Object.entries(headers).find(
		([key]) => key.toLowerCase() === name.toLowerCase(),
	)?.[1];
	if (raw === undefined || raw === null) return undefined;
	return String(Array.isArray(raw) ? raw[0] : raw).trim();
}

function readPaginationHeader(headers: IDataObject | undefined, name: string): number | undefined {
	const value = readHeader(headers, name);
	if (value === undefined || !/^\d+$/.test(value)) return undefined;
	const parsed = Number(value);
	return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

/** Extract the numeric HTTP status from an n8n/axios-style request error. */
function getHttpCode(error: unknown): number | undefined {
	const raw =
		(error as { httpCode?: string | number })?.httpCode ??
		(error as { statusCode?: string | number })?.statusCode ??
		(error as { response?: { status?: string | number } })?.response?.status ??
		(error as { response?: { statusCode?: number } })?.response?.statusCode;
	if (raw === undefined || raw === null) return undefined;
	const parsed = Number.parseInt(String(raw), 10);
	return Number.isFinite(parsed) ? parsed : undefined;
}

/** The HTTP response of a failed request, whether n8n rethrew or wrapped the HTTP error. */
function httpResponse(error: unknown): { headers?: IDataObject; data?: unknown } | undefined {
	type WithResponse = { response?: { headers?: IDataObject; data?: unknown } };
	const failure = error as (WithResponse & { cause?: WithResponse }) | undefined;
	return failure?.response ?? failure?.cause?.response;
}

/** The fields of a failed API call that a workflow can branch on, without the full error. */
export function apiErrorDetails(error: unknown): IDataObject {
	const response = httpResponse(error);
	const code = (response?.data as IDataObject | undefined)?.code;
	const httpCode = getHttpCode(error);
	const retryAfter = readHeader(response?.headers, 'retry-after');
	return {
		...(httpCode !== undefined ? { httpCode } : {}),
		...(typeof code === 'string' ? { code } : {}),
		...(retryAfter ? { retryAfter } : {}),
	};
}

/** Honor a `Retry-After` header (seconds or HTTP-date) when present. */
function retryDelayMs(error: unknown, attempt: number): number {
	const value = readHeader(httpResponse(error)?.headers, 'retry-after');
	if (value !== undefined) {
		const seconds = /^\d+$/.test(value) ? Number.parseInt(value, 10) : Number.NaN;
		if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
		const retryAt = Date.parse(value);
		if (Number.isFinite(retryAt)) return Math.max(0, retryAt - Date.now());
	}
	return Math.min(500 * 2 ** attempt, 30000);
}

const RATE_LIMIT_HEADERS = [
	'X-Rate-Limit-Limit',
	'X-Rate-Limit-Remaining',
	'X-Rate-Limit-Reset',
	'Retry-After',
];

/** Summarize the documented rate-limit headers of a 429 response, if it carries any. */
function describeRateLimit(error: unknown): string | undefined {
	const headers = httpResponse(error)?.headers;
	const values = RATE_LIMIT_HEADERS.map(
		(name) => [name, readHeader(headers, name)] as const,
	).filter(([, value]) => value !== undefined && value !== '');
	if (values.length === 0) return undefined;
	return `Rate limited (${values.map(([name, value]) => `${name}: ${value}`).join(', ')}).`;
}
