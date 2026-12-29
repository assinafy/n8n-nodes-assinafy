import type {
	IBinaryData,
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import {
	assinafyApiRequest,
	DELEGATED_CREDENTIAL_TYPE,
	getCredentialsType,
	executeListOperation,
} from '../shared/transport';
import {
	idempotencyKeyField,
	limitField,
	returnAllField,
	workspaceIdField,
} from '../shared/descriptions';
import {
	asArray,
	assertBinaryFormat,
	cleanQs,
	extractRequiredId,
	idempotencyHeaders,
	normalizeHexColor,
	parseBinaryResponse,
	parseJsonObject,
	showOnly as showOnlyFor,
	validateBoolean,
	wrap,
} from '../shared/utils';

const showOnly = showOnlyFor('workspace');
const notificationPreferences: INodeProperties[] = [
	{
		displayName: 'Contract Expired',
		name: 'ContractExpired',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a tracked contract ends without renewal',
	},
	{
		displayName: 'Contract Expiring',
		name: 'ContractExpiring',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a tracked contract ends in 45 or 30 days',
	},
	{
		displayName: 'Contract Renewal Notice',
		name: 'ContractRenewalNotice',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a tracked contract enters its notice period',
	},
	{
		displayName: 'Contract Renewed',
		name: 'ContractRenewed',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a tracked contract automatically renews into its next term',
	},
	{
		displayName: 'Document About to Expire',
		name: 'DocumentAboutToExpire',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a signature deadline is approaching',
	},
	{
		displayName: 'Document Cancelled',
		name: 'DocumentCancelled',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a document is cancelled',
	},
	{
		displayName: 'Document Completed',
		name: 'DocumentCompleted',
		type: 'boolean',
		default: true,
		description: 'Whether to email when every signer has signed and the document is certified',
	},
	{
		displayName: 'Document Expiration Reset',
		name: 'DocumentExpirationReset',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a signature deadline is extended',
	},
	{
		displayName: 'Document Expired',
		name: 'DocumentExpired',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a signature deadline has passed',
	},
	{
		displayName: 'Document Processing Failed',
		name: 'DocumentProcessingFailed',
		type: 'boolean',
		default: true,
		description: 'Whether to email when an uploaded document cannot be processed',
	},
	{
		displayName: 'Plan Limit Near',
		name: 'PlanLimitNear',
		type: 'boolean',
		default: true,
		description:
			'Whether to email when a Free workspace you own has used most of its monthly documents',
	},
	{
		displayName: 'Plan Limit Reached',
		name: 'PlanLimitReached',
		type: 'boolean',
		default: true,
		description:
			'Whether to email when a Free workspace you own uses its last document of the month',
	},
	{
		displayName: 'Signer Declined',
		name: 'SignerDeclined',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a signer declines to sign',
	},
	{
		displayName: 'Signer Email Failed',
		name: 'SignerEmailFailed',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a signature request email cannot be delivered',
	},
	{
		displayName: 'Signer WhatsApp Failed',
		name: 'SignerWhatsappFailed',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a WhatsApp notification cannot be delivered',
	},
	{
		displayName: 'Template Processing Failed',
		name: 'TemplateProcessingFailed',
		type: 'boolean',
		default: true,
		description: 'Whether to email when a template cannot be processed',
	},
];

export const workspaceDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['workspace'] } },
		default: 'list',
		options: [
			{ name: 'Create', value: 'create', action: 'Create a workspace' },
			{ name: 'Delete', value: 'delete', action: 'Delete a workspace' },
			{ name: 'Delete Logo', value: 'deleteLogo', action: 'Delete the workspace logo' },
			{ name: 'Download Logo', value: 'downloadLogo', action: 'Download the workspace logo' },
			{ name: 'Get', value: 'get', action: 'Get a workspace' },
			{
				name: 'Get Account Statistics',
				value: 'getAccountStats',
				action: 'Get document statistics for a workspace',
			},
			{
				name: 'Get Current User',
				value: 'getCurrentUser',
				action: 'Get the authenticated user',
			},
			{
				name: 'Get Identity',
				value: 'getIdentity',
				action: 'Get the workspace legal identity',
			},
			{
				name: 'Get Notification Policy',
				value: 'getNotificationPolicy',
				action: 'Get workspace notification policy',
			},
			{
				name: 'Get Notification Preferences',
				value: 'getNotificationPreferences',
				action: 'Get my email notification preferences',
			},
			{
				name: 'Get Push Preferences',
				value: 'getPushPreferences',
				action: 'Get my push notification preferences',
			},
			{ name: 'Get Theme', value: 'getTheme', action: 'Get the workspace theme' },
			{ name: 'Get Usage', value: 'getUsage', action: 'Get workspace plan and balances' },
			{
				name: 'Get User Statistics',
				value: 'getUserStats',
				action: 'Get document statistics across the current user workspaces',
			},
			{ name: 'List', value: 'list', action: 'List accessible workspaces' },
			{ name: 'Update', value: 'update', action: 'Update a workspace' },
			{
				name: 'Update Identity',
				value: 'updateIdentity',
				action: 'Update the workspace legal identity',
			},
			{
				name: 'Update Notification Policy',
				value: 'updateNotificationPolicy',
				action: 'Update workspace notification policy',
			},
			{
				name: 'Update Notification Preferences',
				value: 'updateNotificationPreferences',
				action: 'Update my email notification preferences',
			},
			{
				name: 'Update Push Preferences',
				value: 'updatePushPreferences',
				action: 'Update my push notification preferences',
			},
			{ name: 'Upload Logo', value: 'uploadLogo', action: 'Upload or replace the workspace logo' },
		],
	},

	{
		displayName: 'Expand Signing Features',
		name: 'expandSigningFeatures',
		type: 'boolean',
		default: false,
		description: 'Whether to include the signing features the workspace can use',
		displayOptions: { show: showOnly(['get']) },
	},
	// --- create ---
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		default: '',
		required: true,
		description: 'Workspace name',
		displayOptions: { show: showOnly(['create']) },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: showOnly(['create']) },
		options: [
			{
				displayName: 'Notification Sender',
				name: 'notification_sender_type',
				type: 'options',
				default: 'User',
				description: 'Name signers see as the sender of document notifications',
				options: [
					{ name: 'User', value: 'User' },
					{ name: 'Workspace', value: 'Account' },
				],
			},
			{ displayName: 'Primary Color', name: 'primary_color', type: 'color', default: '' },
			{ displayName: 'Secondary Color', name: 'secondary_color', type: 'color', default: '' },
		],
	},

	// --- operations needing a workspace id ---
	{
		...workspaceIdField,
		displayOptions: {
			show: showOnly([
				'get',
				'getAccountStats',
				'getUsage',
				'getIdentity',
				'updateIdentity',
				'getNotificationPolicy',
				'updateNotificationPolicy',
				'update',
				'delete',
				'getTheme',
				'uploadLogo',
				'downloadLogo',
				'deleteLogo',
			]),
		},
	},
	{
		displayName: 'Granularity',
		name: 'granularity',
		type: 'options',
		default: 'monthly',
		description: 'Whether to return the last 12 months or each day in one month',
		options: [
			{ name: 'Monthly', value: 'monthly' },
			{ name: 'Daily', value: 'daily' },
		],
		displayOptions: { show: showOnly(['getAccountStats', 'getUserStats']) },
	},
	{
		displayName: 'Month',
		name: 'statsMonth',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. 2026-08',
		description: 'Target month in YYYY-MM format',
		displayOptions: {
			show: { ...showOnly(['getAccountStats', 'getUserStats']), granularity: ['daily'] },
		},
	},

	// --- update / delete ---
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: showOnly(['update']) },
		options: [
			{ displayName: 'Name', name: 'name', type: 'string', default: '' },
			{
				displayName: 'Notification Sender',
				name: 'notification_sender_type',
				type: 'options',
				default: 'User',
				options: [
					{ name: 'User', value: 'User' },
					{ name: 'Workspace', value: 'Account' },
				],
			},
			{ displayName: 'Primary Color', name: 'primary_color', type: 'color', default: '' },
			{
				displayName: 'Require Two-Factor Authentication',
				name: 'require_mfa',
				type: 'boolean',
				default: false,
				description:
					'Whether members must use two-factor authentication in Assinafy apps. Enabling this requires an owner who already uses it. API keys and third-party OAuth are unaffected.',
			},
			{ displayName: 'Secondary Color', name: 'secondary_color', type: 'color', default: '' },
		],
	},
	{
		displayName: 'Force',
		name: 'force',
		type: 'boolean',
		default: false,
		description:
			'Whether to cancel an active paid subscription and delete immediately. Use only with a disposable workspace.',
		displayOptions: { show: showOnly(['delete']) },
	},

	// --- updateNotificationPreferences ---
	{
		displayName: 'Preferences',
		name: 'notificationPreferences',
		type: 'collection',
		placeholder: 'Add Preference',
		default: {},
		description: 'Only selected preferences are changed; all omitted preferences keep their value',
		displayOptions: { show: showOnly(['updateNotificationPreferences']) },
		options: notificationPreferences,
	},

	{
		displayName: 'Identity (JSON)',
		name: 'workspaceIdentity',
		type: 'json',
		default: '{}',
		required: true,
		description:
			'Owner API key required. The first save requires name, taxpayer_id, phone_number, email and address with line1, house_number, neighborhood and postal_code. Later requests can send only changes.',
		displayOptions: { show: showOnly(['updateIdentity']) },
	},
	{
		displayName: 'Notification Settings (JSON)',
		name: 'notificationSettings',
		type: 'json',
		default: '{}',
		required: true,
		description:
			'Policy: events map and/or owners_receive_all. Push preferences: event-to-boolean map. Send only changes; false disables a notification. Requires an API key; policy updates require workspace ownership.',
		displayOptions: { show: showOnly(['updateNotificationPolicy', 'updatePushPreferences']) },
	},
	// --- uploadLogo / downloadLogo ---
	{
		displayName: 'Binary Property',
		name: 'binaryPropertyName',
		type: 'string',
		default: 'data',
		required: true,
		description: 'Name of the binary property holding the logo image (PNG or JPEG)',
		displayOptions: { show: showOnly(['uploadLogo']) },
	},
	{
		displayName: 'Put Output In Field',
		name: 'binaryOutputProperty',
		type: 'string',
		default: 'data',
		description: 'Name of the binary property on the output item to write the logo into',
		displayOptions: { show: showOnly(['downloadLogo']) },
	},

	// --- list ---
	{ ...returnAllField, displayOptions: { show: showOnly(['list']) } },
	{
		...limitField,
		displayOptions: { show: { ...showOnly(['list']), returnAll: [false] } },
	},
	{ ...idempotencyKeyField, displayOptions: { show: showOnly(['create']) } },
];

export async function executeWorkspace(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<INodeExecutionData | INodeExecutionData[]> {
	if (
		getCredentialsType(this) === DELEGATED_CREDENTIAL_TYPE &&
		!['list', 'get', 'getAccountStats', 'getTheme', 'downloadLogo'].includes(operation)
	) {
		throw new NodeOperationError(
			this.getNode(),
			'This workspace operation is not available to OAuth applications. Use API Key authentication.',
			{ itemIndex },
		);
	}
	const email =
		operation === 'getNotificationPreferences' || operation === 'updateNotificationPreferences';
	const identity = operation === 'getIdentity' || operation === 'updateIdentity';
	if (
		identity ||
		email ||
		[
			'getUsage',
			'getNotificationPolicy',
			'updateNotificationPolicy',
			'getPushPreferences',
			'updatePushPreferences',
		].includes(operation)
	) {
		const update = operation.startsWith('update');
		if (email) {
			return wrap(
				await assinafyApiRequest(this, {
					method: update ? 'PUT' : 'GET',
					path: '/users/self/notification-preferences',
					body: update ? getEmailPreferences.call(this, itemIndex) : undefined,
				}),
			);
		}
		const route = identity
			? 'customer'
			: operation === 'getUsage'
				? 'usage'
				: 'notification-policy';
		const push = operation === 'getPushPreferences' || operation === 'updatePushPreferences';
		const path = push
			? '/users/self/push-preferences'
			: `/accounts/${extractWorkspaceId.call(this, itemIndex)}/${route}`;
		const body = update
			? parseJsonObject(
					this,
					this.getNodeParameter(
						identity ? 'workspaceIdentity' : 'notificationSettings',
						itemIndex,
						'{}',
					),
					identity ? 'Identity' : 'Notification Settings',
					itemIndex,
				)
			: undefined;
		return wrap(await assinafyApiRequest(this, { method: update ? 'PUT' : 'GET', path, body }));
	}
	switch (operation) {
		case 'create':
			return wrap(await createWorkspace.call(this, itemIndex));
		case 'list':
			return listWorkspaces.call(this, itemIndex);
		case 'get':
			return wrap(await getWorkspace.call(this, itemIndex));
		case 'update':
			return wrap(await updateWorkspace.call(this, itemIndex));
		case 'delete':
			return wrap(await deleteWorkspace.call(this, itemIndex));
		case 'getCurrentUser':
			return wrap(await getCurrentUser.call(this));
		case 'getAccountStats':
			return getAccountStats.call(this, itemIndex);
		case 'getUserStats':
			return getUserStats.call(this, itemIndex);
		case 'getTheme':
			return wrap(await getTheme.call(this, itemIndex));
		case 'uploadLogo':
			return wrap(await uploadLogo.call(this, itemIndex));
		case 'downloadLogo':
			return downloadLogo.call(this, itemIndex);
		case 'deleteLogo':
			return wrap(await deleteLogo.call(this, itemIndex));
		default:
			throw new NodeOperationError(this.getNode(), `Unknown workspace operation: ${operation}`, {
				itemIndex,
			});
	}
}

async function getAccountStats(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	const id = extractWorkspaceId.call(this, itemIndex);
	return getStats.call(this, itemIndex, `/accounts/${id}/stats`);
}

async function getUserStats(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	return getStats.call(this, itemIndex, '/users/self/stats');
}

async function getStats(
	this: IExecuteFunctions,
	itemIndex: number,
	path: string,
): Promise<INodeExecutionData[]> {
	const granularity = this.getNodeParameter('granularity', itemIndex, 'monthly') as string;
	const qs: IDataObject = { granularity };
	if (granularity === 'daily') {
		const month = (this.getNodeParameter('statsMonth', itemIndex, '') as string).trim();
		if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
			throw new NodeOperationError(this.getNode(), 'Month must use YYYY-MM format', { itemIndex });
		}
		qs.month = month;
	}
	const response = await assinafyApiRequest<IDataObject[]>(this, {
		method: 'GET',
		path,
		qs,
	});
	return asArray<IDataObject>(response).map((row) => ({ json: row }));
}

async function createWorkspace(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const name = (this.getNodeParameter('name', itemIndex) as string).trim();
	if (!name) {
		throw new NodeOperationError(this.getNode(), 'Name is required', { itemIndex });
	}
	const additional = this.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject;
	const body: IDataObject = { name };
	if (additional.notification_sender_type) {
		body.notification_sender_type = additional.notification_sender_type;
	}
	const primaryColor = normalizeHexColor(
		this,
		additional.primary_color,
		itemIndex,
		'Primary Color',
	);
	const secondaryColor = normalizeHexColor(
		this,
		additional.secondary_color,
		itemIndex,
		'Secondary Color',
	);
	if (primaryColor) body.primary_color = primaryColor;
	if (secondaryColor) body.secondary_color = secondaryColor;
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: '/accounts',
		headers: idempotencyHeaders(this, itemIndex),
		body,
	});
}

async function listWorkspaces(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	return executeListOperation(this, itemIndex, { path: '/accounts' });
}

async function getWorkspace(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const id = extractWorkspaceId.call(this, itemIndex);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'GET',
		path: `/accounts/${id}`,
		qs: this.getNodeParameter('expandSigningFeatures', itemIndex, false)
			? { expand: 'signing_features' }
			: undefined,
	});
}

async function updateWorkspace(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const id = extractWorkspaceId.call(this, itemIndex);
	const fields = this.getNodeParameter('updateFields', itemIndex, {}) as IDataObject;
	const updates = cleanQs(fields);
	if (updates.name !== undefined) {
		updates.name = String(updates.name).trim();
		if (!updates.name) {
			throw new NodeOperationError(this.getNode(), 'Name cannot be blank', { itemIndex });
		}
	}
	if (updates.primary_color !== undefined) {
		updates.primary_color = normalizeHexColor(
			this,
			updates.primary_color,
			itemIndex,
			'Primary Color',
		)!;
	}
	if (updates.secondary_color !== undefined) {
		updates.secondary_color = normalizeHexColor(
			this,
			updates.secondary_color,
			itemIndex,
			'Secondary Color',
		)!;
	}
	// An explicit null restores the default color.
	for (const color of ['primary_color', 'secondary_color']) {
		if (fields[color] === null) updates[color] = null;
	}
	if (Object.keys(updates).length === 0) {
		throw new NodeOperationError(this.getNode(), 'At least one update field is required', {
			itemIndex,
		});
	}
	return assinafyApiRequest<IDataObject>(this, {
		method: 'PUT',
		path: `/accounts/${id}`,
		body: updates,
	});
}

async function deleteWorkspace(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const id = extractWorkspaceId.call(this, itemIndex);
	const force = validateBoolean(
		this,
		this.getNodeParameter('force', itemIndex, false),
		'Force',
		itemIndex,
	);
	await assinafyApiRequest(this, {
		method: 'DELETE',
		path: `/accounts/${id}`,
		body: force ? { force: true } : undefined,
	});
	return { deleted: true, workspaceId: id };
}

/** GET /users/self — the authenticated user. */
async function getCurrentUser(this: IExecuteFunctions): Promise<IDataObject> {
	return assinafyApiRequest<IDataObject>(this, { method: 'GET', path: '/users/self' });
}

function getEmailPreferences(this: IExecuteFunctions, itemIndex: number): IDataObject {
	const preferences = this.getNodeParameter(
		'notificationPreferences',
		itemIndex,
		{},
	) as IDataObject;
	if (Object.keys(preferences).length === 0) {
		throw new NodeOperationError(
			this.getNode(),
			'At least one notification preference is required',
			{
				itemIndex,
			},
		);
	}
	const unknownKey = Object.keys(preferences).find(
		(key) => !notificationPreferences.some(({ name }) => name === key),
	);
	if (unknownKey !== undefined) {
		throw new NodeOperationError(this.getNode(), `Unknown notification preference: ${unknownKey}`, {
			itemIndex,
		});
	}
	if (Object.values(preferences).some((value) => typeof value !== 'boolean')) {
		throw new NodeOperationError(
			this.getNode(),
			'Notification preferences must be boolean values',
			{
				itemIndex,
			},
		);
	}
	return preferences;
}

/** GET /accounts/{id}/theme — branding (name, colors, logo URL) for a workspace. */
async function getTheme(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const id = extractWorkspaceId.call(this, itemIndex);
	return assinafyApiRequest<IDataObject>(this, { method: 'GET', path: `/accounts/${id}/theme` });
}

async function uploadLogo(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const id = extractWorkspaceId.call(this, itemIndex);
	const binaryPropertyName = this.getNodeParameter(
		'binaryPropertyName',
		itemIndex,
		'data',
	) as string;
	const binary = this.helpers.assertBinaryData(itemIndex, binaryPropertyName) as IBinaryData;
	const buffer = await this.helpers.getBinaryDataBuffer(itemIndex, binaryPropertyName);
	if (buffer.byteLength === 0) {
		throw new NodeOperationError(this.getNode(), 'The logo image is empty', { itemIndex });
	}
	const mimeType = assertBinaryFormat(
		this,
		buffer,
		binary.mimeType || 'application/octet-stream',
		['png', 'jpeg', 'webp'],
		'Workspace logo',
		itemIndex,
	);

	const form = new FormData();
	const view = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
	form.append(
		'file',
		new Blob([view], { type: mimeType }),
		binary.fileName || `logo.${logoExtension(mimeType)}`,
	);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: `/accounts/${id}/logo`,
		body: form,
	});
}

async function downloadLogo(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData> {
	const id = extractWorkspaceId.call(this, itemIndex);
	const outputProperty = this.getNodeParameter('binaryOutputProperty', itemIndex, 'data') as string;
	const response = (await assinafyApiRequest<unknown>(this, {
		method: 'GET',
		path: `/accounts/${id}/logo`,
		returnBinary: true,
	})) as { body?: Buffer | ArrayBuffer; headers?: IDataObject };

	const { buffer, mimeType } = parseBinaryResponse(
		this,
		response,
		'image/png',
		'Workspace logo download',
		itemIndex,
	);
	const fileName = `${id}-logo.${logoExtension(mimeType)}`;

	const binary = await this.helpers.prepareBinaryData(buffer, fileName, mimeType);
	return {
		json: { workspaceId: id, fileName, mimeType, size: buffer.byteLength },
		binary: { [outputProperty]: binary },
	};
}

function logoExtension(mimeType: string): string {
	if (mimeType.includes('webp')) return 'webp';
	return /jpe?g/.test(mimeType) ? 'jpg' : 'png';
}

async function deleteLogo(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const id = extractWorkspaceId.call(this, itemIndex);
	await assinafyApiRequest(this, { method: 'DELETE', path: `/accounts/${id}/logo` });
	return { deleted: true, workspaceId: id };
}

function extractWorkspaceId(this: IExecuteFunctions, itemIndex: number): string {
	return extractRequiredId(this, 'workspaceId', 'Workspace ID', itemIndex);
}
