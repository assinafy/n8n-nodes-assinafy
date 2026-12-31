import type {
	IBinaryData,
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError, sleep } from 'n8n-workflow';
import {
	assinafyApiRequest,
	assinafyApiRequestAllItems,
	executeListOperation,
	getCredentialsType,
	DELEGATED_CREDENTIAL_TYPE,
	getAccountId,
} from '../shared/transport';
import {
	documentResourceLocator,
	embeddedSignerField,
	signAsField,
	notificationMethodsField,
	signingStepField,
	maxTotalCreditsField,
	idempotencyKeyField,
	requireSignatureImageField,
	limitField,
	returnAllField,
	verificationMethodField,
	searchField,
	sortField,
	tagExpandField,
	tagResourceLocator,
	signerPrivacyField,
	templateResourceLocator,
} from '../shared/descriptions';
import {
	binaryOutput,
	asArray,
	assertBinaryFormat,
	assertEmail,
	cleanQs,
	extractRequiredId,
	imageExtension,
	idempotencyHeaders,
	normalizeTagFilter,
	parseBinaryResponse,
	parseJsonParam,
	parseStringList,
	showOnly as showOnlyFor,
	signerPrivacyBody,
	wrap,
} from '../shared/utils';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ZIP_SIGNATURE = Buffer.from('PK\x03\x04', 'latin1');
/** Editable formats that the API converts to PDF, with the bytes that each file starts with. */
const WORD_FORMATS: Record<string, { mimeType: string; signature: Buffer } | undefined> = {
	doc: { mimeType: 'application/msword', signature: Buffer.from('d0cf11e0a1b11ae1', 'hex') },
	docx: {
		mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
		signature: ZIP_SIGNATURE,
	},
	odt: { mimeType: 'application/vnd.oasis.opendocument.text', signature: ZIP_SIGNATURE },
};
const READY_STATUSES = new Set([
	'metadata_ready',
	'pending_signature',
	'pending_identity_review',
	'certificating',
	'certificated',
]);
const FAILED_STATUSES = new Set(['failed', 'rejected_by_signer', 'rejected_by_user', 'expired']);

const showOnly = showOnlyFor('document');

const methodFilter: INodeProperties = {
	displayName: 'Signature Method',
	name: 'method',
	type: 'options',
	default: '',
	description: 'Filter by assignment method',
	options: [
		{ name: 'Any', value: '' },
		{ name: 'Virtual', value: 'virtual' },
		{ name: 'Collect', value: 'collect' },
	],
};

const tagsFilter: INodeProperties = {
	displayName: 'Tag IDs',
	name: 'tags',
	type: 'string',
	typeOptions: { multipleValues: true },
	default: [],
	description: 'Tag IDs to filter by. Assinafy returns documents that have all listed tags.',
};

export const documentDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['document'] } },
		default: 'upload',
		options: [
			{
				name: 'Append Tags',
				value: 'appendTags',
				action: 'Append tags to a document',
			},
			{ name: 'Cancel', value: 'cancel', action: 'Cancel a document awaiting signatures' },
			{
				name: 'Create From Template',
				value: 'createFromTemplate',
				action: 'Create a document from a template',
			},
			{ name: 'Delete', value: 'delete', action: 'Delete a document' },
			{
				name: 'Detach Tag',
				value: 'detachTag',
				action: 'Detach one tag from a document',
			},
			{
				name: 'Download Artifact',
				value: 'download',
				action: 'Download a document artifact (PDF or ZIP)',
			},
			{
				name: 'Download Page',
				value: 'downloadPage',
				action: 'Download a single page as a JPEG',
			},
			{
				name: 'Download Thumbnail',
				value: 'downloadThumbnail',
				action: 'Download the document thumbnail',
			},
			{
				name: 'Estimate Cost From Template',
				value: 'estimateCostFromTemplate',
				action: 'Estimate credit cost of creating a document from a template',
			},
			{ name: 'Get', value: 'get', action: 'Get a document' },
			{
				name: 'Get Activities',
				value: 'getActivities',
				action: 'List the activity log for a document',
			},
			{
				name: 'Get Notification History',
				value: 'getNotificationHistory',
				action: 'Get signer notification delivery history',
			},
			{
				name: 'Get Public Info',
				value: 'getPublicInfo',
				action: 'Get unauthenticated public document basics',
			},
			{
				name: 'Get Signing Progress',
				value: 'getSigningProgress',
				action: 'Return a signed total percentage summary',
			},
			{ name: 'List', value: 'list', action: 'List workspace documents' },
			{
				name: 'List Statuses',
				value: 'listStatuses',
				action: 'List supported document statuses and deletability',
			},
			{
				name: 'List Tags',
				value: 'listTags',
				action: 'List tags attached to a document',
			},
			{ name: 'List Watchers', value: 'listWatchers', action: 'List document watchers' },
			{
				name: 'Rename',
				value: 'rename',
				action: 'Rename a document',
			},
			{
				name: 'Replace Tags',
				value: 'replaceTags',
				action: 'Replace all tags on a document',
			},
			{
				name: 'Search',
				value: 'search',
				action: 'Search documents',
			},
			{
				name: 'Send Public Token',
				value: 'sendPublicToken',
				action: 'Resend the existing invitation to a pending signer',
			},
			{ name: 'Set Watchers', value: 'setWatchers', action: 'Replace document watchers' },
			{ name: 'Upload', value: 'upload', action: 'Upload a new document' },
			{ name: 'Verify', value: 'verify', action: 'Verify a document by its signature hash' },
			{
				name: 'Wait Until Ready',
				value: 'waitUntilReady',
				action: 'Poll the document until it reaches a ready status',
			},
		],
	},

	{
		displayName: 'Team ID',
		name: 'teamId',
		type: 'string',
		default: '',
		description:
			'Optional team for the new document. A team template assigns its own team. Otherwise leave empty for workspace visibility.',
		displayOptions: { show: showOnly(['upload', 'createFromTemplate']) },
	},
	{
		displayName: 'Unassigned Only',
		name: 'unassignedOnly',
		type: 'boolean',
		default: false,
		description:
			'Whether to refuse deletion when an assignment exists. Pending scheduled sends do not count as assignments.',
		displayOptions: { show: showOnly(['delete']) },
	},
	// --- upload ---
	{
		displayName: 'Binary Property',
		name: 'binaryPropertyName',
		type: 'string',
		default: 'data',
		required: true,
		description:
			'Name of the binary property on the incoming item that contains the PDF, DOC, DOCX or ODT file to upload',
		displayOptions: { show: showOnly(['upload']) },
	},
	{
		displayName: 'File Name',
		name: 'fileName',
		type: 'string',
		default: '',
		placeholder: 'contract.pdf',
		description:
			'Optional name to send to Assinafy. Defaults to the binary file name, or `document.pdf` as a last resort.',
		displayOptions: { show: showOnly(['upload']) },
	},
	// --- list ---
	{ ...returnAllField, displayOptions: { show: showOnly(['list']) } },
	{
		...limitField,
		displayOptions: { show: { ...showOnly(['list']), returnAll: [false] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: showOnly(['list']) },
		options: [
			{ ...searchField },
			{
				displayName: 'Envelope ID',
				name: 'envelope_id',
				type: 'string',
				default: '',
				description: 'Only documents belonging to this envelope',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				default: '',
				description: 'Filter by document status',
				options: [
					{ name: 'Any', value: '' },
					{ name: 'Certificated', value: 'certificated' },
					{ name: 'Certificating', value: 'certificating' },
					{ name: 'Expired', value: 'expired' },
					{ name: 'Failed', value: 'failed' },
					{ name: 'Metadata Processing', value: 'metadata_processing' },
					{ name: 'Metadata Ready', value: 'metadata_ready' },
					{ name: 'Pending Identity Review', value: 'pending_identity_review' },
					{ name: 'Pending Signature', value: 'pending_signature' },
					{ name: 'Rejected by Signer', value: 'rejected_by_signer' },
					{ name: 'Rejected by User', value: 'rejected_by_user' },
					{ name: 'Uploaded', value: 'uploaded' },
					{ name: 'Uploading', value: 'uploading' },
				],
			},
			methodFilter,
			{
				...sortField,
				placeholder: '-updated_at',
				description: 'Sort by name or updated_at; prefix with - for descending',
			},
			tagsFilter,
		],
	},

	// --- operations needing a document id ---
	{
		...documentResourceLocator,
		displayOptions: {
			show: showOnly([
				'get',
				'cancel',
				'delete',
				'download',
				'downloadThumbnail',
				'downloadPage',
				'getActivities',
				'getNotificationHistory',
				'getSigningProgress',
				'listTags',
				'listWatchers',
				'rename',
				'replaceTags',
				'appendTags',
				'detachTag',
				'setWatchers',
				'waitUntilReady',
			]),
		},
	},

	// --- rename ---
	{
		displayName: 'New Name',
		name: 'newName',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'signed-contract.pdf',
		description: 'New display name for the document',
		displayOptions: { show: showOnly(['rename']) },
	},

	// --- search ---
	{ ...returnAllField, displayOptions: { show: showOnly(['search']) } },
	{
		...limitField,
		displayOptions: { show: { ...showOnly(['search']), returnAll: [false] } },
	},
	{
		displayName: 'Search Filters',
		name: 'searchFilters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: showOnly(['search']) },
		options: [
			{ ...searchField },
			{
				displayName: 'Envelope ID',
				name: 'envelope_id',
				type: 'string',
				default: '',
				description: 'Only documents belonging to this envelope',
			},
			{
				displayName: 'Expand',
				name: 'expand',
				type: 'options',
				default: '',
				options: [
					{ name: 'None', value: '' },
					{ name: 'Awaiting Certification', value: 'awaiting_certification' },
				],
				description: 'Include whether every signer has signed and certification has yet to start',
			},
			methodFilter,
			{
				...sortField,
				placeholder: '-updated_at',
				description: 'Sort by name or updated_at; prefix with - for descending',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'string',
				default: '',
				description: 'Filter by document status (e.g. metadata_ready, pending_signature)',
			},
			tagsFilter,
		],
	},

	// --- createFromTemplate / estimateCostFromTemplate ---
	{
		...templateResourceLocator,
		displayOptions: { show: showOnly(['createFromTemplate', 'estimateCostFromTemplate']) },
	},
	{
		displayName: 'Signers',
		name: 'templateSigners',
		placeholder: 'Add Signer',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		default: {},
		required: true,
		description:
			'One entry per signing role and optional copy receiver. Use Template &gt; Get for role IDs; editor roles use Editor Fields instead.',
		displayOptions: { show: showOnly(['createFromTemplate', 'estimateCostFromTemplate']) },
		options: [
			{
				displayName: 'Signer',
				name: 'signer',
				values: [
					{
						displayName: 'Email',
						name: 'email',
						type: 'string',
						default: '',
						placeholder: 'signer@example.com',
						description:
							'When Signer ID is empty, reuse or create a signer by email. Ignored for Estimate Cost.',
					},
					{
						displayName: 'Full Name',
						name: 'name',
						type: 'string',
						default: '',
						description:
							'Full name, required by the API when Signer ID is empty. Ignored for Estimate Cost.',
					},
					notificationMethodsField,
					signAsField,
					{
						displayName: 'Role ID',
						name: 'role_id',
						type: 'string',
						default: '',
						required: true,
						description: 'Template role ID this signer is assigned to',
					},
					{
						displayName: 'Signer ID',
						name: 'id',
						type: 'string',
						default: '',
						description:
							'Existing signer ID. Takes precedence over Email; can be omitted for Estimate Cost.',
					},
					signingStepField,
					{ ...verificationMethodField },
					embeddedSignerField,
					{
						displayName: 'WhatsApp Phone Number',
						name: 'whatsapp_phone_number',
						type: 'string',
						default: '',
						description: 'E.164 number for a signer created from Email. Ignored for Estimate Cost.',
					},
				],
			},
		],
	},
	{
		...signerPrivacyField,
		displayOptions: { show: showOnly(['createFromTemplate', 'estimateCostFromTemplate']) },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: showOnly(['createFromTemplate']) },
		options: [
			maxTotalCreditsField,
			{
				displayName: 'Document Name',
				name: 'name',
				type: 'string',
				default: '',
				description: 'Override the default document name set on the template',
			},
			{
				displayName: 'Editor Fields (JSON)',
				name: 'editor_fields',
				type: 'json',
				default: '[]',
				description: 'Array of editor field values: [{ "field_id": "...", "value": "..." }]',
			},
			{
				displayName: 'Expires At',
				name: 'expires_at',
				type: 'dateTime',
				default: '',
				description:
					'ISO 8601 expiration date for the assignment. A time without an offset is read as UTC.',
			},
			{
				displayName: 'Message',
				name: 'message',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				description: 'Message to include in the signing invitation',
			},
			requireSignatureImageField,
			{
				displayName: 'Tag Names',
				name: 'tags',
				type: 'string',
				typeOptions: { multipleValues: true },
				default: [],
				description:
					'Tag names to attach to the new document. Missing tags are created by Assinafy.',
			},
		],
	},

	// --- document tags ---
	{
		displayName: 'Tag Names',
		name: 'tagNames',
		type: 'string',
		typeOptions: { multipleValues: true },
		default: [],
		description:
			'Tag names to attach. For Replace Tags, leaving this empty removes all document tags.',
		displayOptions: { show: showOnly(['replaceTags', 'appendTags']) },
	},
	{
		...tagResourceLocator,
		displayOptions: { show: showOnly(['detachTag']) },
	},

	{
		...idempotencyKeyField,
		displayOptions: { show: showOnly(['upload', 'createFromTemplate']) },
	},
	{
		displayName: 'Expand',
		name: 'expand',
		type: 'multiOptions',
		default: [],
		options: [
			{ name: 'Envelope', value: 'envelope' },
			{ name: 'Envelope ID', value: 'envelope_id' },
		],
		displayOptions: { show: showOnly(['get']) },
	},
	{
		...tagExpandField,
		name: 'expandTagUsage',
		displayOptions: { show: showOnly(['listTags']) },
	},
	// --- verify ---
	{
		displayName: 'Signature Hash',
		name: 'signatureHash',
		type: 'string',
		default: '',
		required: true,
		description: 'The signature hash from the signed document (used to verify its authenticity)',
		displayOptions: { show: showOnly(['verify']) },
	},

	// --- getPublicInfo / sendPublicToken ---
	{
		displayName: 'Document ID',
		name: 'publicDocumentId',
		type: 'string',
		default: '',
		required: true,
		description: 'Public document ID (no authentication required for these endpoints)',
		displayOptions: { show: showOnly(['getPublicInfo', 'sendPublicToken']) },
	},
	{
		displayName: 'Recipient',
		name: 'recipient',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'signer@example.com',
		description:
			'Email address of a signer of this document who has not signed yet. Request body: { "channel": "email", "recipient": "signer@example.com" }. Response: the document summary (ID, name, page count, creator), channel and recipient.',
		displayOptions: { show: showOnly(['sendPublicToken']) },
	},
	{
		displayName: 'Channel',
		name: 'channel',
		type: 'options',
		default: 'email',
		description: 'The API delivers public access tokens by email only',
		options: [{ name: 'Email', value: 'email' }],
		displayOptions: { show: showOnly(['sendPublicToken']) },
	},

	{
		displayName: 'Watcher IDs (JSON)',
		name: 'watcherIds',
		type: 'json',
		default: '[]',
		required: true,
		description:
			'Up to 10 workspace contact IDs with email. Replaces the full list; [] removes every watcher. Watchers receive an email when the document ends.',
		displayOptions: { show: showOnly(['setWatchers']) },
	},

	// --- download ---
	{
		displayName: 'Render Artifact',
		name: 'renderArtifact',
		type: 'options',
		default: '',
		description:
			'Original page by default. Signed pages require a certificated document; HTTP 503 means rendering is pending and can be retried after Retry-After.',
		displayOptions: { show: showOnly(['downloadThumbnail', 'downloadPage']) },
		options: [
			{ name: 'Original', value: '' },
			{ name: 'Certificated (Signed Page)', value: 'certificated' },
		],
	},
	{
		displayName: 'Artifact',
		name: 'artifact',
		type: 'options',
		default: 'certificated',
		description: 'Which artifact file to download',
		displayOptions: { show: showOnly(['download']) },
		options: [
			{ name: 'Bundle (ZIP)', value: 'bundle' },
			{ name: 'Certificate Page', value: 'certificate-page' },
			{ name: 'Certificated (Signed PDF)', value: 'certificated' },
			{ name: 'Original (Uploaded File)', value: 'original' },
			{ name: 'PAdES (Digital Certificate PDF)', value: 'pades' },
		],
	},
	{
		displayName: 'Put Output In Field',
		name: 'binaryOutputProperty',
		type: 'string',
		default: 'data',
		description: 'Name of the binary property on the output item to write the file into',
		displayOptions: {
			show: showOnly(['download', 'downloadThumbnail', 'downloadPage']),
		},
	},

	{
		...sortField,
		placeholder: '-id',
		description:
			'Sort activities by id or event. Prefix with - for descending. The default is -id (newest first).',
		displayOptions: { show: showOnly(['getActivities']) },
	},
	// --- downloadPage ---
	{
		displayName: 'Page ID',
		name: 'pageId',
		type: 'string',
		default: '',
		required: true,
		description: 'ID of the page to download (from Get > pages array)',
		displayOptions: { show: showOnly(['downloadPage']) },
	},

	// --- waitUntilReady ---
	{
		displayName: 'Max Wait (Ms)',
		name: 'maxWaitMs',
		type: 'number',
		default: 30000,
		typeOptions: { minValue: 1000 },
		description: 'Give up if the document has not reached a ready status after this many ms',
		displayOptions: { show: showOnly(['waitUntilReady']) },
	},
	{
		displayName: 'Poll Interval (Ms)',
		name: 'pollIntervalMs',
		type: 'number',
		default: 2000,
		typeOptions: { minValue: 250 },
		displayOptions: { show: showOnly(['waitUntilReady']) },
	},
];

export async function executeDocument(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<INodeExecutionData | INodeExecutionData[]> {
	switch (operation) {
		case 'getNotificationHistory':
		case 'listWatchers':
		case 'setWatchers': {
			if (
				operation !== 'getNotificationHistory' &&
				getCredentialsType(this) === DELEGATED_CREDENTIAL_TYPE
			) {
				throw new NodeOperationError(
					this.getNode(),
					'Document watchers require API Key authentication',
					{ itemIndex },
				);
			}
			const documentId = extractDocumentId.call(this, itemIndex);
			let body: IDataObject | undefined;
			if (operation === 'setWatchers') {
				const ids = parseJsonParam(
					this,
					this.getNodeParameter('watcherIds', itemIndex, '[]'),
					'Watcher IDs',
					itemIndex,
				);
				if (
					!Array.isArray(ids) ||
					ids.some((id) => typeof id !== 'string' || !id.trim()) ||
					new Set(ids).size > 10
				) {
					throw new NodeOperationError(
						this.getNode(),
						'Watcher IDs must be an array of up to 10 distinct non-empty contact IDs',
						{ itemIndex },
					);
				}
				body = { watcher_ids: ids };
			}
			const result = await assinafyApiRequest(this, {
				method: body ? 'PUT' : 'GET',
				path: `/documents/${documentId}/${operation === 'getNotificationHistory' ? 'notification-history' : 'watchers'}`,
				body,
			});
			return body ? wrap(result) : asArray<IDataObject>(result).map((json) => ({ json }));
		}

		case 'upload':
			return uploadDocument.call(this, itemIndex);
		case 'list':
			return listDocuments.call(this, itemIndex);
		case 'search':
			return searchDocuments.call(this, itemIndex);
		case 'get':
			return wrap(await getDocument.call(this, itemIndex));
		case 'cancel': {
			const documentId = extractDocumentId.call(this, itemIndex);
			return wrap(
				await assinafyApiRequest(this, {
					method: 'PUT',
					path: `/documents/${documentId}/cancel`,
				}),
			);
		}
		case 'rename':
			return wrap(await renameDocument.call(this, itemIndex));
		case 'delete':
			return wrap(await deleteDocument.call(this, itemIndex));
		case 'download':
			return downloadArtifact.call(this, itemIndex, 'artifact');
		case 'downloadThumbnail':
			return downloadArtifact.call(this, itemIndex, 'thumbnail');
		case 'downloadPage':
			return downloadArtifact.call(this, itemIndex, 'page');
		case 'getActivities':
			return wrap(await getActivities.call(this, itemIndex));
		case 'getSigningProgress':
			return wrap(await getSigningProgress.call(this, itemIndex));
		case 'waitUntilReady':
			return wrap(await waitUntilReady.call(this, itemIndex));
		case 'createFromTemplate':
			return wrap(await createFromTemplate.call(this, itemIndex));
		case 'estimateCostFromTemplate':
			return wrap(await estimateCostFromTemplate.call(this, itemIndex));
		case 'verify':
			return wrap(await verifyDocument.call(this, itemIndex));
		case 'getPublicInfo':
			return wrap(await getPublicInfo.call(this, itemIndex));
		case 'sendPublicToken':
			return wrap(await sendPublicToken.call(this, itemIndex));
		case 'listStatuses':
			return wrap({ statuses: await listStatuses.call(this) });
		case 'listTags':
			return listDocumentTags.call(this, itemIndex);
		case 'replaceTags':
			return wrap(await replaceDocumentTags.call(this, itemIndex));
		case 'appendTags':
			return wrap(await appendDocumentTags.call(this, itemIndex));
		case 'detachTag':
			return wrap(await detachDocumentTag.call(this, itemIndex));
		default:
			throw new NodeOperationError(this.getNode(), `Unknown document operation: ${operation}`, {
				itemIndex,
			});
	}
}

async function uploadDocument(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData> {
	const binaryPropertyName = this.getNodeParameter(
		'binaryPropertyName',
		itemIndex,
		'data',
	) as string;
	const fileNameParam = this.getNodeParameter('fileName', itemIndex, '') as string;
	const binary = this.helpers.assertBinaryData(itemIndex, binaryPropertyName) as IBinaryData;
	const buffer = await this.helpers.getBinaryDataBuffer(itemIndex, binaryPropertyName);
	const fileName = fileNameParam || binary.fileName || 'document.pdf';

	if (buffer.byteLength === 0) {
		throw new NodeOperationError(this.getNode(), 'The uploaded file is empty', {
			itemIndex,
		});
	}

	const extension = /\.(pdf|docx?|odt)$/.exec(fileName.toLowerCase())?.[1];
	if (!extension) {
		throw new NodeOperationError(
			this.getNode(),
			'Only PDF, DOC, DOCX and ODT files are supported by Assinafy',
			{ itemIndex },
		);
	}

	if (buffer.byteLength > MAX_UPLOAD_BYTES) {
		throw new NodeOperationError(this.getNode(), "File size exceeds Assinafy's 25MB upload limit", {
			itemIndex,
		});
	}
	const word = WORD_FORMATS[extension];
	if (word && !buffer.subarray(0, word.signature.length).equals(word.signature)) {
		throw new NodeOperationError(
			this.getNode(),
			`Document upload content does not match its .${extension} file name`,
			{ itemIndex },
		);
	}
	const mimeType =
		word?.mimeType ??
		assertBinaryFormat(
			this,
			buffer,
			binary.mimeType || 'application/octet-stream',
			['pdf'],
			'Document upload',
			itemIndex,
		);

	const form = new FormData();
	const teamId = (this.getNodeParameter('teamId', itemIndex, '') as string).trim();
	if (teamId) form.append('team_id', teamId);
	const view = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
	form.append('file', new Blob([view], { type: mimeType }), fileName);

	const accountId = await getAccountId(this);
	const response = await assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: `/accounts/${accountId}/documents`,
		headers: idempotencyHeaders(this, itemIndex),
		body: form,
	});

	return { json: response };
}

async function listDocuments(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	const filters = this.getNodeParameter('filters', itemIndex, {}) as IDataObject;
	const accountId = await getAccountId(this);
	return executeListOperation(this, itemIndex, {
		path: `/accounts/${accountId}/documents`,
		qs: normalizeTagFilter(cleanQs(filters)),
	});
}

async function searchDocuments(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	const accountId = await getAccountId(this);
	const filters = this.getNodeParameter('searchFilters', itemIndex, {}) as IDataObject;
	return executeListOperation(this, itemIndex, {
		path: `/accounts/${accountId}/documents/search`,
		qs: normalizeTagFilter(cleanQs(filters)),
	});
}

async function getDocument(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const expand = parseStringList(this.getNodeParameter('expand', itemIndex, []));
	return assinafyApiRequest<IDataObject>(this, {
		method: 'GET',
		path: `/documents/${documentId}`,
		qs: cleanQs({ expand: expand.join(',') }),
	});
}

async function renameDocument(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const name = (this.getNodeParameter('newName', itemIndex) as string).trim();
	if (!name) {
		throw new NodeOperationError(this.getNode(), 'New Name is required', { itemIndex });
	}
	return assinafyApiRequest<IDataObject>(this, {
		method: 'PATCH',
		path: `/documents/${documentId}`,
		body: { name },
	});
}

async function deleteDocument(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const unassignedOnly = this.getNodeParameter('unassignedOnly', itemIndex, false);
	await assinafyApiRequest(this, {
		method: 'DELETE',
		path: `/documents/${documentId}`,
		qs: unassignedOnly ? { unassigned_only: true } : undefined,
	});
	return { deleted: true, documentId };
}

async function downloadArtifact(
	this: IExecuteFunctions,
	itemIndex: number,
	kind: 'artifact' | 'thumbnail' | 'page',
): Promise<INodeExecutionData> {
	const documentId = extractDocumentId.call(this, itemIndex);

	let path: string;
	let suggestedFileName: string;
	let mimeType = 'application/pdf';

	if (kind === 'artifact') {
		const artifact = extractRequiredId(this, 'artifact', 'Artifact', itemIndex, 'certificated');
		path = `/documents/${documentId}/download/${artifact}`;
		suggestedFileName = `${documentId}-${artifact}.pdf`;
		if (artifact === 'bundle') {
			mimeType = 'application/zip';
			suggestedFileName = `${documentId}-bundle.zip`;
		}
	} else if (kind === 'thumbnail') {
		path = `/documents/${documentId}/thumbnail`;
		suggestedFileName = `${documentId}-thumbnail`;
		mimeType = 'image/jpeg';
	} else {
		const pageId = extractRequiredId(this, 'pageId', 'Page ID', itemIndex);
		path = `/documents/${documentId}/pages/${pageId}/download`;
		suggestedFileName = `${documentId}-page-${pageId}`;
		mimeType = 'image/jpeg';
	}

	const response = (await assinafyApiRequest<unknown>(this, {
		method: 'GET',
		path,
		qs:
			kind === 'artifact'
				? undefined
				: cleanQs({ artifact: this.getNodeParameter('renderArtifact', itemIndex, '') }),
		returnBinary: true,
	})) as { body?: Buffer | ArrayBuffer; headers?: IDataObject };

	const file = parseBinaryResponse(this, response, mimeType, 'Document download', itemIndex);
	if (kind !== 'artifact') suggestedFileName += `.${imageExtension(file.mimeType)}`;
	return binaryOutput(this, itemIndex, { documentId }, suggestedFileName, file);
}

async function getActivities(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const sort = this.getNodeParameter('sort', itemIndex, '') as string;
	const activities = await assinafyApiRequestAllItems<IDataObject>(this, {
		method: 'GET',
		path: `/documents/${documentId}/activities`,
		qs: cleanQs({ sort }),
	});
	return { documentId, activities };
}

async function getSigningProgress(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const details = await assinafyApiRequest<IDataObject>(this, {
		method: 'GET',
		path: `/documents/${documentId}`,
	});

	const status = details.status as string | undefined;
	const assignment = details.assignment as IDataObject | null | undefined;
	const summary = assignment?.summary as IDataObject | null | undefined;
	const totalValue =
		summary?.signer_count ??
		(Array.isArray(assignment?.signers) ? assignment.signers.length : undefined);
	const signedValue = summary?.completed_count;
	if (
		totalValue === undefined ||
		totalValue === null ||
		signedValue === undefined ||
		signedValue === null
	) {
		return {
			documentId,
			status,
			available: false,
			signed: null,
			total: null,
			pending: null,
			percentage: null,
			isFullySigned: status === 'certificated',
		};
	}

	const total = Number(totalValue);
	const signed = Number(signedValue);
	const isValidCount = (value: unknown, count: number) =>
		(typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) &&
		Number.isInteger(count) &&
		count >= 0;
	if (!isValidCount(totalValue, total) || !isValidCount(signedValue, signed) || signed > total) {
		throw new NodeOperationError(
			this.getNode(),
			'Document signing summary contains invalid counts',
			{
				itemIndex,
			},
		);
	}
	const pending = Math.max(total - signed, 0);
	const percentage = total > 0 ? Math.round((signed / total) * 10000) / 100 : 0;
	const isFullySigned = status === 'certificated' || (total > 0 && signed === total);

	return {
		documentId,
		status,
		available: true,
		signed,
		total,
		pending,
		percentage,
		isFullySigned,
	};
}

async function waitUntilReady(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const maxWaitMs = Number(this.getNodeParameter('maxWaitMs', itemIndex, 30000));
	const pollIntervalMs = Number(this.getNodeParameter('pollIntervalMs', itemIndex, 2000));
	if (!Number.isFinite(maxWaitMs) || maxWaitMs <= 0) {
		throw new NodeOperationError(this.getNode(), 'Max Wait must be a positive number', {
			itemIndex,
		});
	}
	if (!Number.isFinite(pollIntervalMs) || pollIntervalMs <= 0) {
		throw new NodeOperationError(this.getNode(), 'Poll Interval must be a positive number', {
			itemIndex,
		});
	}

	const start = Date.now();
	const deadline = start + maxWaitMs;
	let attempts = 0;

	while (Date.now() < deadline) {
		attempts += 1;
		const details = await assinafyApiRequest<IDataObject>(this, {
			method: 'GET',
			path: `/documents/${documentId}`,
		});
		const status = (details.status as string) ?? 'unknown';
		if (READY_STATUSES.has(status)) return details;
		if (FAILED_STATUSES.has(status)) {
			throw new NodeOperationError(
				this.getNode(),
				`Document processing failed with status: ${status}`,
				{ itemIndex },
			);
		}
		const remainingMs = deadline - Date.now();
		if (remainingMs > 0) await sleep(Math.min(pollIntervalMs, remainingMs));
	}

	throw new NodeOperationError(
		this.getNode(),
		`Timed out after ${maxWaitMs}ms waiting for document ${documentId} (${attempts} polls)`,
		{ itemIndex },
	);
}

function extractDocumentId(this: IExecuteFunctions, itemIndex: number): string {
	return extractRequiredId(this, 'documentId', 'Document ID', itemIndex);
}

/** Map the fixedCollection template-signer rows into the documented `signers[]` payload. */
function buildTemplateSigners(
	signersRaw: IDataObject[],
	options: { forEstimate?: boolean } = {},
): IDataObject[] {
	return signersRaw.map((s) => {
		const entry: IDataObject = { role_id: s.role_id };
		if (!options.forEstimate) {
			if (s.id) {
				entry.id = s.id;
			} else {
				entry.email = String(s.email).trim();
				if (s.name) entry.name = s.name;
				if (s.whatsapp_phone_number) entry.whatsapp_phone_number = s.whatsapp_phone_number;
			}
		}
		if (s.sign_as !== undefined && s.sign_as !== '') entry.sign_as = s.sign_as;
		if (s.verification_method) entry.verification_method = s.verification_method;
		if (Array.isArray(s.notification_methods) && (s.notification_methods as unknown[]).length > 0) {
			entry.notification_methods = s.notification_methods;
		}
		if (s.embedded !== undefined) entry.embedded = s.embedded;
		const step = Number(s.step ?? 0);
		if (step !== 0) entry.step = step;
		return entry;
	});
}

/** Read + validate the shared template-signer rows for create/estimate operations. */
function readTemplateSigners(
	this: IExecuteFunctions,
	itemIndex: number,
	requireSignerId: boolean,
): IDataObject[] {
	const signersRaw =
		(this.getNodeParameter('templateSigners', itemIndex, {}) as { signer?: IDataObject[] })
			.signer ?? [];
	if (signersRaw.length === 0) {
		throw new NodeOperationError(this.getNode(), 'At least one template signer is required', {
			itemIndex,
		});
	}
	for (const signer of signersRaw) {
		if (!signer.role_id) {
			throw new NodeOperationError(this.getNode(), 'Each template signer requires a Role ID', {
				itemIndex,
			});
		}
		if (requireSignerId && !signer.id) {
			const email = String(signer.email ?? '').trim();
			if (!email) {
				throw new NodeOperationError(
					this.getNode(),
					'Each template signer requires a Signer ID or Email',
					{
						itemIndex,
					},
				);
			}
			if (!assertEmail(email)) {
				throw new NodeOperationError(this.getNode(), 'Invalid template signer email address', {
					itemIndex,
				});
			}
		}
	}
	// The API resolves Signer, CopyReceiver and Editor roles before validating signing rules.
	return signersRaw;
}

async function createFromTemplate(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const accountId = await getAccountId(this);
	const templateId = extractRequiredId(this, 'templateId', 'Template ID', itemIndex);
	const additional = this.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject;
	const signersRaw = readTemplateSigners.call(this, itemIndex, true);

	const body: IDataObject = {
		signers: buildTemplateSigners(signersRaw),
		...signerPrivacyBody(this, itemIndex),
	};

	if (additional.max_total_credits !== undefined)
		body.max_total_credits = additional.max_total_credits;
	if (additional.require_signature_image !== undefined)
		body.require_signature_image = additional.require_signature_image;
	const teamId = (this.getNodeParameter('teamId', itemIndex, '') as string).trim();
	if (teamId) body.team_id = teamId;
	if (additional.name) body.name = additional.name;
	if (additional.message) body.message = additional.message;
	if (additional.expires_at) body.expires_at = additional.expires_at;
	if (additional.editor_fields !== undefined && additional.editor_fields !== '') {
		const editorFields = parseJsonParam(this, additional.editor_fields, 'Editor Fields', itemIndex);
		if (!Array.isArray(editorFields)) {
			throw new NodeOperationError(this.getNode(), 'Editor Fields must be a valid JSON array', {
				itemIndex,
			});
		}
		if (editorFields.length > 0) body.editor_fields = editorFields;
	}
	const tags = parseStringList(additional.tags);
	if (tags.length > 0) body.tags = tags;
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: `/accounts/${accountId}/templates/${templateId}/documents`,
		headers: idempotencyHeaders(this, itemIndex),
		body,
	});
}

async function estimateCostFromTemplate(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const accountId = await getAccountId(this);
	const templateId = extractRequiredId(this, 'templateId', 'Template ID', itemIndex);
	const signersRaw = readTemplateSigners.call(this, itemIndex, false);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: `/accounts/${accountId}/templates/${templateId}/documents/estimate-cost`,
		body: {
			signers: buildTemplateSigners(signersRaw, { forEstimate: true }),
			...signerPrivacyBody(this, itemIndex),
		},
	});
}

async function verifyDocument(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const hash = extractRequiredId(this, 'signatureHash', 'Signature Hash', itemIndex);
	// Public endpoint — no API key required (consistent with getPublicInfo/sendPublicToken).
	return assinafyApiRequest<IDataObject>(this, {
		method: 'GET',
		path: `/documents/${hash}/verify`,
		skipAuth: true,
	});
}

async function getPublicInfo(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const id = extractRequiredId(this, 'publicDocumentId', 'Document ID', itemIndex);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'GET',
		path: `/public/documents/${id}`,
		skipAuth: true,
	});
}

async function sendPublicToken(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const id = extractRequiredId(this, 'publicDocumentId', 'Document ID', itemIndex);
	const recipient = (this.getNodeParameter('recipient', itemIndex) as string).trim();
	const channel = String(this.getNodeParameter('channel', itemIndex, 'email') || 'email');
	if (channel !== 'email') {
		// Saved workflows may still select the former WhatsApp channel.
		throw new NodeOperationError(
			this.getNode(),
			`Send Public Token supports only the Email channel (got "${channel}"); set Channel to Email and Recipient to the signer's email address`,
			{ itemIndex },
		);
	}
	if (!recipient) {
		throw new NodeOperationError(this.getNode(), 'Recipient is required', { itemIndex });
	}
	if (!assertEmail(recipient)) {
		throw new NodeOperationError(this.getNode(), 'Recipient must be the signer email address', {
			itemIndex,
		});
	}
	return assinafyApiRequest<IDataObject>(this, {
		method: 'PUT',
		path: `/public/documents/${id}/send-token`,
		body: { channel: 'email', recipient },
		skipAuth: true,
	});
}

async function listStatuses(this: IExecuteFunctions): Promise<IDataObject[]> {
	const response = await assinafyApiRequest<IDataObject[]>(this, {
		method: 'GET',
		path: '/documents/statuses',
	});
	return asArray<IDataObject>(response);
}

async function listDocumentTags(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	const accountId = await getAccountId(this);
	const documentId = extractDocumentId.call(this, itemIndex);
	const expand = parseStringList(this.getNodeParameter('expandTagUsage', itemIndex, []));
	const response = await assinafyApiRequest<IDataObject[]>(this, {
		method: 'GET',
		path: `/accounts/${accountId}/documents/${documentId}/tags`,
		qs: cleanQs({ expand: expand.join(',') }),
	});
	const tags = asArray<IDataObject>(response);
	return tags.map((tag) => ({ json: tag }));
}

async function replaceDocumentTags(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const accountId = await getAccountId(this);
	const documentId = extractDocumentId.call(this, itemIndex);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'PUT',
		path: `/accounts/${accountId}/documents/${documentId}/tags`,
		body: { tags: parseStringList(this.getNodeParameter('tagNames', itemIndex, [])) },
	});
}

async function appendDocumentTags(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const tags = parseStringList(this.getNodeParameter('tagNames', itemIndex, []));
	if (tags.length === 0) {
		throw new NodeOperationError(this.getNode(), 'At least one tag name is required', {
			itemIndex,
		});
	}

	const accountId = await getAccountId(this);
	const documentId = extractDocumentId.call(this, itemIndex);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: `/accounts/${accountId}/documents/${documentId}/tags`,
		body: { tags },
	});
}

async function detachDocumentTag(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const accountId = await getAccountId(this);
	const documentId = extractDocumentId.call(this, itemIndex);
	const tagId = extractRequiredId(this, 'tagId', 'Tag ID', itemIndex);
	await assinafyApiRequest(this, {
		method: 'DELETE',
		path: `/accounts/${accountId}/documents/${documentId}/tags/${tagId}`,
	});
	return { detached: true, documentId, tagId };
}
