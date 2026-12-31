/* eslint-disable @typescript-eslint/no-explicit-any */
import { executeSignerDocument } from '../nodes/Assinafy/resources/signerDocument';
import { makeCtx, lastPublic } from './helpers';

const BASE = 'https://api.assinafy.com.br/v1';

describe('signerDocument request construction (signer-side, no auth)', () => {
	it('gets the current document', async () => {
		const { ctx, requests } = makeCtx({ signerAccessCode: 'code123', signerId: 'sig_1' });
		await executeSignerDocument.call(ctx as any, 0, 'getCurrent');
		const req = lastPublic(requests);
		expect(req.method).toBe('GET');
		expect(req.url).toBe(`${BASE}/signers/sig_1/document`);
		expect(req.qs).toEqual({ 'signer-access-code': 'code123' });
	});

	it('lists documents emitting one item per record', async () => {
		const { ctx, requests } = makeCtx(
			{
				signerAccessCode: 'code123',
				signerId: 'sig_1',
				filters: { method: 'virtual' },
				returnAll: false,
				limit: 25,
			},
			{ response: [{ id: 'd1' }, { id: 'd2' }] },
		);
		const result = (await executeSignerDocument.call(ctx as any, 0, 'list')) as any;
		expect(Array.isArray(result)).toBe(true);
		expect(result).toHaveLength(2);
		expect(result[0].json).toEqual({ id: 'd1' });
		expect(lastPublic(requests).qs).toEqual({
			'signer-access-code': 'code123',
			method: 'virtual',
			'per-page': 25,
		});
	});

	it('searches visible signer documents', async () => {
		const { ctx, requests } = makeCtx(
			{ signerAccessCode: 'code123', signerId: 'sig_1', search: 'contract' },
			{ response: [{ id: 'd1' }] },
		);
		const result = (await executeSignerDocument.call(ctx as any, 0, 'search')) as any[];
		const req = lastPublic(requests);
		expect(req.method).toBe('GET');
		expect(req.url).toBe(`${BASE}/signers/sig_1/documents/search`);
		expect(req.qs).toEqual({
			'signer-access-code': 'code123',
			search: 'contract',
			'per-page': 50,
		});
		expect(result[0].json).toEqual({ id: 'd1' });
	});

	it.each(['list', 'search'])('%s sends every filter and reads all pages', async (operation) => {
		const { ctx, requests, httpRequestWithAuthentication } = makeCtx({
			authenticateWith: 'workspaceCredentials',
			signerId: 'sig_1',
			search: 'top level',
			envelopeId: 'env_1',
			returnAll: true,
			filters: {
				status: 'pending_signature,certificated',
				method: 'collect',
				sort: '-updated_at',
				tags: 'tag_1, tag_2',
				search: 'filter',
			},
		});
		httpRequestWithAuthentication.mockImplementation(async (_type: string, options: any) => {
			requests.push({ auth: true, options });
			return {
				body: { status: 200, data: [{ id: `d${options.qs.page}` }] },
				headers: { 'x-pagination-page-count': '2' },
			} as any;
		});
		await expect(executeSignerDocument.call(ctx, 0, operation)).resolves.toEqual([
			{ json: { id: 'd1' } },
			{ json: { id: 'd2' } },
		]);
		expect(requests[1].options.qs).toEqual({
			status: 'pending_signature,certificated',
			method: 'collect',
			sort: '-updated_at',
			tags: 'tag_1,tag_2',
			search: operation === 'list' ? 'filter' : 'top level',
			envelope_id: 'env_1',
			page: 2,
			'per-page': 50,
		});
	});

	it.each(['list', 'search'])(
		'%s uses workspace credentials only when explicitly selected',
		async (operation) => {
			const { ctx, requests } = makeCtx(
				{
					authenticateWith: 'workspaceCredentials',
					signerAccessCode: 'code123',
					signerId: 'sig_1',
					search: 'contract',
					returnAll: false,
					limit: 10,
				},
				{ response: [{ id: 'd1' }] },
			);
			await executeSignerDocument.call(ctx as any, 0, operation);
			expect(requests).toHaveLength(1);
			expect(requests[0].auth).toBe(true);
			expect(requests[0].options.qs).not.toHaveProperty('signer-access-code');
		},
	);

	it.each(['list', 'search'])(
		'%s rejects a blank access code instead of falling back to credentials',
		async (operation) => {
			const { ctx, requests } = makeCtx({
				signerAccessCode: ' ',
				signerId: 'sig_1',
				returnAll: false,
				limit: 10,
			});
			await expect(executeSignerDocument.call(ctx as any, 0, operation)).rejects.toThrow(
				'Signer Access Code is required',
			);
			expect(requests).toHaveLength(0);
		},
	);

	it('signs multiple documents', async () => {
		const { ctx, requests } = makeCtx(
			{
				signerAccessCode: 'code123',
				documentIds: 'd1, d2 ,d3',
			},
			{ response: [] },
		);
		const result = (await executeSignerDocument.call(ctx as any, 0, 'signMultiple')) as any;
		const req = lastPublic(requests);
		expect(req.method).toBe('PUT');
		expect(req.url).toBe(`${BASE}/signers/documents/sign-multiple`);
		expect(req.qs).toEqual({ 'signer-access-code': 'code123' });
		expect(req.body).toEqual({ document_ids: ['d1', 'd2', 'd3'] });
		expect(result.json).toEqual({ data: [] });
	});

	it('declines multiple documents with a reason', async () => {
		const { ctx, requests } = makeCtx({
			signerAccessCode: 'code123',
			documentIds: 'd1,d2',
			declineReason: ' No ',
		});
		await executeSignerDocument.call(ctx as any, 0, 'declineMultiple');
		const req = lastPublic(requests);
		expect(req.url).toBe(`${BASE}/signers/documents/decline-multiple`);
		expect(req.body).toEqual({ document_ids: ['d1', 'd2'], decline_reason: 'No' });
	});

	it('rejects a blank multiple-decline reason before making a request', async () => {
		const { ctx, requests } = makeCtx({
			signerAccessCode: 'code123',
			documentIds: 'd1,d2',
			declineReason: '   ',
		});
		await expect(executeSignerDocument.call(ctx as any, 0, 'declineMultiple')).rejects.toThrow(
			'Decline Reason is required',
		);
		expect(requests).toHaveLength(0);
	});

	it('enforces the documented 2000-character multiple-decline reason limit', async () => {
		const params = {
			signerAccessCode: 'code123',
			documentIds: 'd1',
			declineReason: 'x'.repeat(2000),
		};
		const valid = makeCtx(params);
		await executeSignerDocument.call(valid.ctx as any, 0, 'declineMultiple');
		expect(lastPublic(valid.requests).body.decline_reason).toHaveLength(2000);
		const unicode = makeCtx({ ...params, declineReason: '😀'.repeat(2000) });
		await executeSignerDocument.call(unicode.ctx as any, 0, 'declineMultiple');

		const invalid = makeCtx({ ...params, declineReason: 'x'.repeat(2001) });
		await expect(
			executeSignerDocument.call(invalid.ctx as any, 0, 'declineMultiple'),
		).rejects.toThrow('at most 2000 characters');
		expect(invalid.requests).toHaveLength(0);
	});

	it('downloads only the original with the signer code and refuses redirects', async () => {
		const { ctx, requests } = makeCtx({
			signerAccessCode: ' code ',
			signerId: 's/1',
			documentId: 'd/1',
			authentication: 'oAuth2',
		});
		const result = await executeSignerDocument.call(ctx, 0, 'download');
		expect(requests).toHaveLength(1);
		expect(lastPublic(requests)).toMatchObject({
			url: BASE + '/signers/s%2F1/documents/d%2F1/download/original',
			qs: { 'signer-access-code': 'code' },
			disableFollowRedirect: true,
		});
		expect(result).toMatchObject({ binary: { data: { mimeType: 'application/pdf' } } });
		expect(JSON.stringify(result)).not.toContain('code');
	});

	it.each([undefined, ' ', 123])(
		'rejects an invalid signer download code %j',
		async (signerAccessCode) => {
			const { ctx, requests } = makeCtx({ signerAccessCode, signerId: 's', documentId: 'd' });
			await expect(executeSignerDocument.call(ctx, 0, 'download')).rejects.toThrow(
				'Signer Access Code',
			);
			expect(requests).toHaveLength(0);
		},
	);

	it.each(['original', 'certificated'])('rejects an expired HTML page for %s', async (artifact) => {
		const { ctx } = makeCtx(
			{ signerAccessCode: 'code', signerId: 's', documentId: 'd', artifact },
			{ headers: { 'content-type': 'text/html' } },
		);
		await expect(executeSignerDocument.call(ctx, 0, 'download')).rejects.toThrow(
			'did not return the requested file',
		);
	});

	it('keeps legacy certificated downloads free of credentials', async () => {
		const { ctx, requests } = makeCtx(
			{
				signerAccessCode: 'code123',
				signerId: 'sig_1',
				documentId: 'doc_1',
				artifact: 'certificated',
				binaryOutputProperty: 'data',
			},
			{ binaryBuffer: Buffer.from('PDF'), headers: { 'content-type': 'application/pdf' } },
		);
		const result = (await executeSignerDocument.call(ctx as any, 0, 'download')) as any;
		const req = lastPublic(requests);
		expect(req.url).toBe(`${BASE}/signers/sig_1/documents/doc_1/download/certificated`);
		expect(req.qs).toBeUndefined();
		expect(requests.every((r) => !r.auth)).toBe(true);
		expect(result.binary.data).toBeDefined();
	});

	it('downloads the public PAdES artifact without requiring an access code', async () => {
		const { ctx, requests } = makeCtx(
			{
				signerAccessCode: '',
				signerId: 'sig_1',
				documentId: 'doc_1',
				artifact: 'pades',
				binaryOutputProperty: 'data',
			},
			{ binaryBuffer: Buffer.from('PDF'), headers: { 'content-type': 'application/pdf' } },
		);
		await executeSignerDocument.call(ctx as any, 0, 'download');
		const req = lastPublic(requests);
		expect(req.url).toBe(`${BASE}/signers/sig_1/documents/doc_1/download/pades`);
		expect(req.qs).toBeUndefined();
	});

	it('uses a ZIP fallback MIME type for a bundle without a content-type header', async () => {
		const { ctx } = makeCtx(
			{
				signerAccessCode: '',
				signerId: 'sig_1',
				documentId: 'doc_1',
				artifact: 'bundle',
				binaryOutputProperty: 'data',
			},
			{ binaryBuffer: Buffer.from('ZIP'), headers: {} },
		);
		const result = (await executeSignerDocument.call(ctx as any, 0, 'download')) as any;
		expect(result.json.mimeType).toBe('application/zip');
		expect(result.json.fileName).toBe('doc_1-bundle.zip');
	});
});

it.each(['list', 'search'])('%s refuses an OAuth credential before HTTP', async (operation) => {
	const params = { authentication: 'oAuth2', signerId: 'sig_1' };
	const refused = makeCtx({ ...params, authenticateWith: 'workspaceCredentials' });
	await expect(executeSignerDocument.call(refused.ctx, 0, operation)).rejects.toThrow(
		'not available to OAuth applications',
	);
	expect(refused.requests).toHaveLength(0);
	const signer = makeCtx({ ...params, signerAccessCode: 'code' }, { response: [] });
	await executeSignerDocument.call(signer.ctx, 0, operation);
	expect(signer.requests.map((request) => request.auth)).toEqual([false]);
});
