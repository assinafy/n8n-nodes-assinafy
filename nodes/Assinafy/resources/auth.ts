import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import {
	assinafyApiRequest,
	DELEGATED_CREDENTIAL_TYPE,
	getCredentialsType,
} from '../shared/transport';
import { assertEmail, showOnly as showOnlyFor, wrap } from '../shared/utils';

const showOnly = showOnlyFor('auth');

const MFA_USER_OPERATIONS = [
	'listMfaMethods',
	'startTotpEnrollment',
	'confirmTotpEnrollment',
	'regenerateRecoveryCodes',
	'removeMfaMethod',
];

export const authDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['auth'] } },
		default: 'login',
		options: [
			{
				name: 'Change Password',
				value: 'changePassword',
				action: 'Change the authenticated user password',
			},
			{
				name: 'Complete Two-Factor Login',
				value: 'verifyMfa',
				action: 'Exchange a two factor login challenge for an access token',
			},
			{
				name: 'Confirm Authenticator Enrollment',
				value: 'confirmTotpEnrollment',
				action: 'Activate an authenticator app with a live code',
			},
			{
				name: 'Create API Key',
				value: 'createApiKey',
				action: 'Generate a new API key',
				displayOptions: { show: { '@version': [1] } },
			},
			{ name: 'Delete API Key', value: 'deleteApiKey', action: 'Revoke the current API key' },
			{
				name: 'Get API Key (Masked)',
				value: 'getApiKey',
				action: 'Retrieve a masked view of the current API key',
			},
			{
				name: 'Link Social Login',
				value: 'linkSocialLogin',
				action: 'Link a social provider to the authenticated user',
			},
			{
				name: 'List Two-Factor Methods',
				value: 'listMfaMethods',
				action: 'List the enrolled two factor methods',
			},
			{ name: 'Login', value: 'login', action: 'Exchange email and password for an access token' },
			{
				name: 'Regenerate Recovery Codes',
				value: 'regenerateRecoveryCodes',
				action: 'Issue a new set of two factor recovery codes',
			},
			{
				name: 'Remove Two-Factor Method',
				value: 'removeMfaMethod',
				action: 'Remove an enrolled two factor method',
			},
			{
				name: 'Request Password Reset',
				value: 'requestPasswordReset',
				action: 'Email password reset instructions to a user',
			},
			{
				name: 'Reset Password',
				value: 'resetPassword',
				action: 'Set a new password using the reset token',
			},
			{
				name: 'Social Login',
				value: 'socialLogin',
				action: 'Trade a social provider token for an access token',
			},
			{
				name: 'Start Authenticator Enrollment',
				value: 'startTotpEnrollment',
				action: 'Create an unconfirmed authenticator app method',
			},
		],
	},

	// login
	{
		displayName: 'Email',
		name: 'authEmail',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'name@example.com',
		displayOptions: {
			show: showOnly(['login', 'changePassword', 'requestPasswordReset', 'resetPassword']),
		},
	},
	{
		displayName: 'Password',
		name: 'authPassword',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		required: true,
		displayOptions: { show: showOnly(['login', 'createApiKey']) },
	},

	// social
	{
		displayName: 'Provider',
		name: 'provider',
		type: 'options',
		default: 'google',
		options: [{ name: 'Google', value: 'google' }],
		displayOptions: { show: showOnly(['socialLogin', 'linkSocialLogin']) },
	},
	{
		displayName: 'Social Token',
		name: 'socialToken',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		required: true,
		description: 'Access or ID token received from the social provider',
		displayOptions: { show: showOnly(['socialLogin', 'linkSocialLogin']) },
	},
	{
		displayName: 'Has Accepted Terms',
		name: 'hasAcceptedTerms',
		type: 'boolean',
		default: true,
		displayOptions: { show: showOnly(['socialLogin']) },
	},

	// API key ops require an access token (Bearer)
	{
		displayName: 'Access Token',
		name: 'accessToken',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		description:
			'Optional JWT from Login or Social Login. Leave empty to authenticate with the configured API key.',
		displayOptions: {
			show: showOnly([
				'linkSocialLogin',
				'createApiKey',
				'getApiKey',
				'deleteApiKey',
				'changePassword',
				...MFA_USER_OPERATIONS,
			]),
		},
	},

	// change password
	{
		displayName: 'Current Password',
		name: 'currentPassword',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		required: true,
		displayOptions: { show: showOnly(['changePassword']) },
	},
	{
		displayName: 'New Password',
		name: 'newPassword',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		required: true,
		displayOptions: { show: showOnly(['changePassword', 'resetPassword']) },
	},

	// reset password
	{
		displayName: 'Reset Token',
		name: 'resetToken',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		required: true,
		description: 'Token received in the password-reset email',
		displayOptions: { show: showOnly(['resetPassword']) },
	},

	// two-factor authentication
	{
		displayName: 'MFA Token',
		name: 'mfaToken',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		required: true,
		description: 'The mfa_token returned by Login; single-use and valid for 5 minutes',
		displayOptions: { show: showOnly(['verifyMfa']) },
	},
	{
		displayName: 'Code',
		name: 'mfaCode',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		required: true,
		description:
			'A 6-digit authenticator code. Complete Two-Factor Login also accepts a recovery code; Confirm Authenticator Enrollment needs a code from the new device.',
		displayOptions: { show: showOnly(['verifyMfa', 'confirmTotpEnrollment']) },
	},
	{
		displayName: 'Method ID',
		name: 'mfaMethodId',
		type: 'string',
		default: '',
		required: true,
		description: 'ID returned by Start Authenticator Enrollment or List Two-Factor Methods',
		displayOptions: { show: showOnly(['confirmTotpEnrollment', 'removeMfaMethod']) },
	},
	{
		displayName: 'Label',
		name: 'mfaLabel',
		type: 'string',
		default: '',
		description: 'Optional name for the authenticator app',
		displayOptions: { show: showOnly(['startTotpEnrollment']) },
	},
	{
		displayName: 'Re-Authentication Password',
		name: 'reauthPassword',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		description:
			'Current password. Provide this or a re-authentication code; Confirm Authenticator Enrollment needs one only when replacing a confirmed method.',
		displayOptions: {
			show: showOnly(['confirmTotpEnrollment', 'regenerateRecoveryCodes', 'removeMfaMethod']),
		},
	},
	{
		displayName: 'Re-Authentication Code',
		name: 'reauthCode',
		type: 'string',
		typeOptions: { password: true },
		default: '',
		description:
			'A live code from the current authenticator, or an existing recovery code (which is consumed)',
		displayOptions: {
			show: showOnly(['confirmTotpEnrollment', 'regenerateRecoveryCodes', 'removeMfaMethod']),
		},
	},
];

export async function executeAuth(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<INodeExecutionData | INodeExecutionData[]> {
	switch (operation) {
		case 'login':
			return wrap(await login.call(this, itemIndex));
		case 'socialLogin':
			return wrap(await socialLogin.call(this, itemIndex));
		case 'linkSocialLogin':
			return wrap(await linkSocialLogin.call(this, itemIndex));
		case 'createApiKey':
			if (this.getNode().typeVersion !== 1) {
				throw new NodeOperationError(
					this.getNode(),
					'Create API Key is available only in Assinafy node version 1',
					{ itemIndex },
				);
			}
			return wrap(await createApiKey.call(this, itemIndex));
		case 'getApiKey':
			return wrap(await getApiKey.call(this, itemIndex));
		case 'deleteApiKey':
			return wrap(await deleteApiKey.call(this, itemIndex));
		case 'changePassword':
			return wrap(await changePassword.call(this, itemIndex));
		case 'requestPasswordReset':
			return wrap(await requestPasswordReset.call(this, itemIndex));
		case 'resetPassword':
			return wrap(await resetPassword.call(this, itemIndex));
		case 'verifyMfa':
			return wrap(
				await assinafyApiRequest(this, {
					method: 'POST',
					path: '/authentication/mfa/verify',
					body: {
						mfa_token: requireParam(this, 'mfaToken', 'MFA Token', itemIndex).trim(),
						code: requireParam(this, 'mfaCode', 'Code', itemIndex).trim(),
					},
					skipAuth: true,
				}),
			);
		case 'listMfaMethods':
			return wrap(await userRequest(this, itemIndex, 'GET', '/users/self/mfa'));
		case 'startTotpEnrollment': {
			const label = String(this.getNodeParameter('mfaLabel', itemIndex, '') ?? '').trim();
			return wrap(
				await userRequest(this, itemIndex, 'POST', '/users/self/mfa/totp', label ? { label } : {}),
			);
		}
		case 'confirmTotpEnrollment': {
			const { password, code } = readReauth(this, itemIndex, false);
			const body: IDataObject = {
				id: requireParam(this, 'mfaMethodId', 'Method ID', itemIndex).trim(),
				code: requireParam(this, 'mfaCode', 'Code', itemIndex).trim(),
			};
			if (password) body.password = password;
			if (code) body.reauth_code = code;
			return wrap(await userRequest(this, itemIndex, 'PUT', '/users/self/mfa/totp/confirm', body));
		}
		case 'regenerateRecoveryCodes':
			return wrap(
				await userRequest(
					this,
					itemIndex,
					'POST',
					'/users/self/mfa/recovery-codes',
					readReauth(this, itemIndex, true),
				),
			);
		case 'removeMfaMethod': {
			const id = encodeURIComponent(
				requireParam(this, 'mfaMethodId', 'Method ID', itemIndex).trim(),
			);
			return wrap(
				await userRequest(
					this,
					itemIndex,
					'DELETE',
					`/users/self/mfa/${id}`,
					readReauth(this, itemIndex, true),
				),
			);
		}
		default:
			throw new NodeOperationError(this.getNode(), `Unknown auth operation: ${operation}`, {
				itemIndex,
			});
	}
}

async function linkSocialLogin(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const provider = this.getNodeParameter('provider', itemIndex, 'google') as string;
	const token = requireNonBlank(
		this,
		this.getNodeParameter('socialToken', itemIndex),
		'Social Token',
		itemIndex,
	).trim();
	const accessToken = this.getNodeParameter('accessToken', itemIndex, '') as string;
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: '/auth/link-social-login',
		body: { provider, token },
		...optionalBearer(this, accessToken, itemIndex),
	});
}

function bearerHeader(token: string): IDataObject {
	return { Authorization: `Bearer ${token}` };
}

function optionalBearer(
	ctx: IExecuteFunctions,
	token: string,
	itemIndex: number,
): { headers?: IDataObject; skipAuth?: boolean } {
	const trimmed = token.trim();
	if (trimmed) return { headers: bearerHeader(trimmed), skipAuth: true };
	if (getCredentialsType(ctx) === DELEGATED_CREDENTIAL_TYPE) {
		throw new NodeOperationError(
			ctx.getNode(),
			'User administration is not available to OAuth applications. Use API Key authentication or an Access Token.',
			{ itemIndex },
		);
	}
	return {};
}

async function login(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const email = requireEmail(this, itemIndex);
	const password = requireNonBlank(
		this,
		this.getNodeParameter('authPassword', itemIndex),
		'Password',
		itemIndex,
	);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: '/login',
		body: { email, password },
		skipAuth: true,
	});
}

async function socialLogin(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const provider = this.getNodeParameter('provider', itemIndex, 'google') as string;
	const token = requireNonBlank(
		this,
		this.getNodeParameter('socialToken', itemIndex),
		'Social Token',
		itemIndex,
	).trim();
	const hasAcceptedTerms = this.getNodeParameter('hasAcceptedTerms', itemIndex, true) as boolean;
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: '/authentication/social-login',
		body: { provider, token, has_accepted_terms: hasAcceptedTerms },
		skipAuth: true,
	});
}

async function createApiKey(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const accessToken = this.getNodeParameter('accessToken', itemIndex, '') as string;
	const password = requireNonBlank(
		this,
		this.getNodeParameter('authPassword', itemIndex),
		'Password',
		itemIndex,
	);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: '/users/api-keys',
		body: { password },
		...optionalBearer(this, accessToken, itemIndex),
	});
}

async function getApiKey(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const accessToken = this.getNodeParameter('accessToken', itemIndex, '') as string;
	return assinafyApiRequest<IDataObject>(this, {
		method: 'GET',
		path: '/users/api-keys',
		...optionalBearer(this, accessToken, itemIndex),
	});
}

async function deleteApiKey(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const accessToken = this.getNodeParameter('accessToken', itemIndex, '') as string;
	await assinafyApiRequest(this, {
		method: 'DELETE',
		path: '/users/api-keys',
		...optionalBearer(this, accessToken, itemIndex),
	});
	return { deleted: true };
}

async function changePassword(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const accessToken = this.getNodeParameter('accessToken', itemIndex, '') as string;
	const email = requireEmail(this, itemIndex);
	const password = requireNonBlank(
		this,
		this.getNodeParameter('currentPassword', itemIndex),
		'Current Password',
		itemIndex,
	);
	const newPassword = requireNonBlank(
		this,
		this.getNodeParameter('newPassword', itemIndex),
		'New Password',
		itemIndex,
	);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'PUT',
		path: '/authentication/change-password',
		body: { email, password, new_password: newPassword },
		...optionalBearer(this, accessToken, itemIndex),
	});
}

async function requestPasswordReset(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const email = requireEmail(this, itemIndex);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'PUT',
		path: '/authentication/request-password-reset',
		body: { email },
		skipAuth: true,
	});
}

async function resetPassword(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const email = requireEmail(this, itemIndex);
	const token = requireNonBlank(
		this,
		this.getNodeParameter('resetToken', itemIndex, ''),
		'Reset Token',
		itemIndex,
	);
	const newPassword = requireNonBlank(
		this,
		this.getNodeParameter('newPassword', itemIndex),
		'New Password',
		itemIndex,
	);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'PUT',
		path: '/authentication/reset-password',
		body: { email, token, new_password: newPassword },
		skipAuth: true,
	});
}

/** A user-scoped call with the optional Access Token, else the configured credential. */
async function userRequest(
	ctx: IExecuteFunctions,
	itemIndex: number,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
): Promise<IDataObject> {
	const accessToken = ctx.getNodeParameter('accessToken', itemIndex, '') as string;
	return assinafyApiRequest<IDataObject>(ctx, {
		method,
		path,
		...(body ? { body } : {}),
		...optionalBearer(ctx, accessToken, itemIndex),
	});
}

/** Password or code proving the user again before a two-factor change. */
function readReauth(
	ctx: IExecuteFunctions,
	itemIndex: number,
	required: boolean,
): { password?: string; code?: string } {
	const password = String(ctx.getNodeParameter('reauthPassword', itemIndex, '') ?? '');
	const code = String(ctx.getNodeParameter('reauthCode', itemIndex, '') ?? '').trim();
	if (required && !password && !code) {
		throw new NodeOperationError(
			ctx.getNode(),
			'Provide the current password or a re-authentication code',
			{ itemIndex },
		);
	}
	return { ...(password ? { password } : {}), ...(code ? { code } : {}) };
}

function requireParam(
	ctx: IExecuteFunctions,
	name: string,
	label: string,
	itemIndex: number,
): string {
	return requireNonBlank(ctx, ctx.getNodeParameter(name, itemIndex, ''), label, itemIndex);
}

function requireEmail(ctx: IExecuteFunctions, itemIndex: number): string {
	const email = requireNonBlank(
		ctx,
		ctx.getNodeParameter('authEmail', itemIndex),
		'Email',
		itemIndex,
	).trim();
	if (!assertEmail(email)) {
		throw new NodeOperationError(ctx.getNode(), 'Invalid email address', { itemIndex });
	}
	return email;
}

function requireNonBlank(
	ctx: IExecuteFunctions,
	value: unknown,
	label: string,
	itemIndex: number,
): string {
	if (typeof value !== 'string' || !value.trim()) {
		throw new NodeOperationError(ctx.getNode(), `${label} is required`, { itemIndex });
	}
	return value;
}
