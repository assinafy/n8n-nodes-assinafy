import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import {
	assinafyApiRequest,
	DELEGATED_CREDENTIAL_TYPE,
	executeListOperation,
	getAccountId,
	getCredentialsType,
} from '../shared/transport';
import {
	assignmentIdField,
	embeddedSignerField,
	idempotencyKeyField,
	requireSignatureImageField,
	signAsField,
	signerPrivacyField,
	notificationMethodsField,
	signingStepField,
	scrolledToEndField,
	maxTotalCreditsField,
	documentResourceLocator,
	limitField,
	returnAllField,
	sortField,
	verificationMethodField,
	signerAccessCodeField,
} from '../shared/descriptions';
import {
	asArray,
	cleanQs,
	extractRequiredId,
	idempotencyHeaders,
	parseJsonObject,
	parseJsonParam,
	parseBinaryResponse,
	requireAccessCode,
	requireDeclineReason,
	signatureQuery,
	signerPrivacyBody,
	showOnly as showOnlyFor,
	validateDigitalCertificateMethod,
	validateDigitalCertificateSteps,
	validateSigningSteps,
	wrap,
} from '../shared/utils';

const showOnly = showOnlyFor('assignment');

export const assignmentDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['assignment'] } },
		default: 'create',
		options: [
			{
				name: 'Approve (Signer Side)',
				value: 'approve',
				action: 'Record approval without signing',
			},
			{ name: 'Create', value: 'create', action: 'Create an assignment' },
			{
				name: 'Decide Identity Review',
				value: 'decideIdentityReview',
				action: 'Approve or reject a signer identity review',
			},
			{
				name: 'Decline (Signer Side)',
				value: 'decline',
				action: 'Signer declines to sign the document',
			},
			{
				name: 'Download Identity Review Image',
				value: 'downloadIdentityReviewImage',
				action: 'Download evidence for an open signer identity review',
			},
			{
				name: 'Estimate Cost',
				value: 'estimateCost',
				action: 'Estimate the credit cost of an assignment',
			},
			{
				name: 'Estimate Resend Cost',
				value: 'estimateResendCost',
				action: 'Estimate the cost of resending a signer notification',
			},
			{
				name: 'Get Identity Review',
				value: 'getIdentityReview',
				action: 'Get a signer identity review',
			},
			{
				name: 'Get Sign Page',
				value: 'getSignPage',
				action: 'Signer reads document data for the signing flow',
			},
			{
				name: 'Get Signer Capacities',
				value: 'getSignerCapacities',
				action: 'Get the capacity each signer signs in',
			},
			{
				name: 'Get Workflow (Signer Side)',
				value: 'getWorkflow',
				action: 'Read the participant role and handoff scope',
			},
			{
				name: 'Hand Off (Signer Side)',
				value: 'handoff',
				action: 'Transfer pending documents to a new recipient',
			},
			{ name: 'List', value: 'list', action: 'List assignments for the current workspace' },
			{
				name: 'List WhatsApp Notifications',
				value: 'listWhatsapp',
				action: 'List notifications sent for this assignment via whatsapp',
			},
			{
				name: 'Preview Replacement',
				value: 'previewReplacement',
				action: 'Check pending documents and replacement invitation costs',
			},
			{
				name: 'Replace Signer',
				value: 'replaceSigner',
				action: 'Replace a pending signer with a workspace contact',
			},
			{
				name: 'Resend Notification',
				value: 'resendNotification',
				action: 'Resend the signing notification to a signer',
			},
			{
				name: 'Reset Expiration',
				value: 'resetExpiration',
				action: 'Update the expiration date of an assignment',
			},
			{
				name: 'Sign (Signer Side)',
				value: 'sign',
				action: 'Signer submits values for collect method input fields',
			},
		],
	},
	{ ...returnAllField, displayOptions: { show: showOnly(['list']) } },
	{
		...sortField,
		description: 'Sort by created_at (default), expires_at or id; prefix with - for descending',
		displayOptions: { show: showOnly(['list']) },
	},
	{
		...limitField,
		displayOptions: { show: { ...showOnly(['list']), returnAll: [false] } },
	},

	// Document target (all document-scoped operations)
	{
		...documentResourceLocator,
		displayOptions: {
			show: showOnly([
				'create',
				'estimateCost',
				'resetExpiration',
				'resendNotification',
				'estimateResendCost',
				'listWhatsapp',
				'sign',
				'decline',
				'getIdentityReview',
				'getSignerCapacities',
				'previewReplacement',
				'replaceSigner',
				'downloadIdentityReviewImage',
				'decideIdentityReview',
			]),
		},
	},

	// --- create / estimateCost payload ---
	{
		displayName: 'Method',
		name: 'method',
		type: 'options',
		default: 'virtual',
		description: 'Assignment method to use',
		displayOptions: { show: showOnly(['create', 'estimateCost']) },
		options: [
			{
				name: 'Virtual',
				value: 'virtual',
				description: 'Collect signatures remotely via email/WhatsApp',
			},
			{
				name: 'Collect',
				value: 'collect',
				description: 'Place signers directly on the document with field entries',
			},
		],
	},
	{
		displayName: 'Signers',
		name: 'signers',
		placeholder: 'Add Signer',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		default: {},
		description:
			'Required for virtual assignments and every estimate. Creating a collect assignment can infer signers from field placements.',
		displayOptions: { show: showOnly(['create', 'estimateCost']) },
		options: [
			{
				displayName: 'Signer',
				name: 'signer',
				values: [
					{
						displayName: 'Signer ID',
						name: 'id',
						type: 'string',
						default: '',
						description:
							'Existing signer ID. Leave empty on "Estimate Cost" to estimate without a specific signer.',
					},
					{ ...verificationMethodField },
					embeddedSignerField,
					signAsField,
					notificationMethodsField,
					signingStepField,
				],
			},
		],
	},
	{
		displayName: 'Approval and Handoff',
		name: 'workflowOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: showOnly(['create', 'estimateCost']) },
		options: [
			{
				displayName: 'Allow Handoff',
				name: 'allow_handoff',
				type: 'boolean',
				default: false,
				description:
					'Whether a verified Email or WhatsApp signer may transfer pending documents once. Original invitation charges apply.',
			},
			{
				displayName: 'Approvers (JSON)',
				name: 'approvers',
				type: 'json',
				default: '[]',
				description:
					'Array of workspace contacts with an ID and optional verification_method (Email or Whatsapp). All must approve before signing starts. A rejection stops the document.',
			},
		],
	},
	{ ...signerPrivacyField, displayOptions: { show: showOnly(['create', 'estimateCost']) } },
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: showOnly(['create']) },
		options: [
			{
				displayName: 'Automatic Reminders',
				name: 'reminder',
				type: 'options',
				default: '',
				options: [
					{ name: 'Daily', value: 'daily' },
					{ name: 'None', value: '' },
					{ name: 'Weekly', value: 'weekly' },
				],
				description:
					'Paid plans only. Up to five email reminders per signer, charged like manual reminders.',
			},
			{
				displayName: 'Copy Receivers',
				name: 'copy_receivers',
				type: 'string',
				typeOptions: { multipleValues: true, multipleValueButtonText: 'Add Signer ID' },
				default: [],
				description: 'Signer IDs that should receive a copy of the document without signing',
			},
			{
				displayName: 'Expires At',
				name: 'expires_at',
				type: 'dateTime',
				default: '',
				description:
					'ISO 8601 date at which the assignment expires. A time without an offset is read as UTC.',
			},
			maxTotalCreditsField,
			{
				displayName: 'Message',
				name: 'message',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				description: 'Message shown to the signer(s) in the invite',
			},
			{
				displayName: 'Require Scroll to End',
				name: 'require_scroll_to_end',
				type: 'boolean',
				default: false,
				description: 'Whether each signer must declare scrolling to the end before signing',
			},
			requireSignatureImageField,
		],
	},
	{ ...idempotencyKeyField, displayOptions: { show: showOnly(['create']) } },
	{
		displayName: 'Entries (JSON)',
		name: 'entries',
		type: 'json',
		default: '[]',
		required: true,
		description:
			'For collect assignments, provide an array like [{ "page_id": "...", "fields": [{ "signer_id": "...", "field_id": "...", "display_settings": { ... } }] }]. A field also accepts field_name (a name for this document only), field_required and sign_as.',
		displayOptions: {
			show: {
				...showOnly(['create', 'estimateCost']),
				method: ['collect'],
			},
		},
	},

	// --- resetExpiration ---
	{ ...assignmentIdField, displayOptions: { show: showOnly(['resetExpiration']) } },
	{
		displayName: 'Remove Expiration',
		name: 'clearExpiration',
		type: 'boolean',
		default: false,
		description:
			'Whether to remove the expiration so the assignment never expires. Sends { "expires_at": null }. Response: the updated assignment.',
		displayOptions: { show: showOnly(['resetExpiration']) },
	},
	{
		displayName: 'Expires At',
		name: 'expiresAt',
		type: 'dateTime',
		default: '',
		required: true,
		description:
			'New ISO 8601 expiration date, at least one hour in the future. A time without an offset is read as UTC. Sends { "expires_at": "2026-12-31T23:59:59Z" }. Response: the updated assignment.',
		displayOptions: { show: { ...showOnly(['resetExpiration']), clearExpiration: [false] } },
	},

	// --- resendNotification / estimateResendCost ---
	{
		...assignmentIdField,
		displayOptions: {
			show: showOnly([
				'resendNotification',
				'estimateResendCost',
				'getIdentityReview',
				'downloadIdentityReviewImage',
				'decideIdentityReview',
			]),
		},
	},
	{
		displayName: 'Signer ID',
		name: 'signerId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: {
			show: showOnly([
				'previewReplacement',
				'replaceSigner',
				'resendNotification',
				'estimateResendCost',
				'getIdentityReview',
				'downloadIdentityReviewImage',
				'decideIdentityReview',
			]),
		},
	},
	{
		displayName: 'Transfer (JSON)',
		name: 'transferBody',
		type: 'json',
		default: '{}',
		required: true,
		description:
			'Include the ordered document_ids from Get Workflow or Preview Replacement and a reason of up to 255 characters. Handoff needs full_name and the original contact channels (email or whatsapp_phone_number). Replacement needs the new signer_id and optionally max_total_credits.',
		displayOptions: { show: showOnly(['handoff', 'replaceSigner']) },
	},
	{
		displayName: 'Image Name',
		name: 'identityImageName',
		type: 'options',
		default: 'document_front',
		description: 'Use a name returned in the open review’s images array',
		options: [
			{ name: 'Document Back', value: 'document_back' },
			{ name: 'Document Front', value: 'document_front' },
			{ name: 'Document PDF', value: 'document_pdf' },
			{ name: 'Face', value: 'face' },
		],
		displayOptions: { show: showOnly(['downloadIdentityReviewImage']) },
	},
	{
		displayName: 'Put Output In Field',
		name: 'binaryOutputProperty',
		type: 'string',
		default: 'data',
		displayOptions: { show: showOnly(['downloadIdentityReviewImage']) },
	},
	{
		displayName: 'Decision',
		name: 'identityDecision',
		type: 'options',
		default: 'Approved',
		description:
			'Approve to release certification when all signers finish. Reject cancels the document and notifies signers and copy receivers.',
		options: [
			{ name: 'Approved', value: 'Approved' },
			{ name: 'Rejected', value: 'Rejected' },
		],
		displayOptions: { show: showOnly(['decideIdentityReview']) },
	},
	{
		displayName: 'Review Note',
		name: 'identityReviewNote',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		description:
			'Optional note, up to 2000 characters. Recorded in the activity log and sent to the provider; never shown to the signer.',
		displayOptions: { show: showOnly(['decideIdentityReview']) },
	},

	// --- listWhatsapp ---
	{ ...assignmentIdField, displayOptions: { show: showOnly(['listWhatsapp']) } },

	{
		displayName: 'Sign Page Options',
		name: 'signPageOptions',
		type: 'collection',
		default: {},
		placeholder: 'Add Option',
		displayOptions: { show: showOnly(['getSignPage']) },
		options: [
			{
				displayName: 'Document ID',
				name: 'document_id',
				type: 'string',
				default: '',
				description: 'Another document of the same envelope that this signer is on',
			},
			{
				displayName: 'Expand Scroll Requirement',
				name: 'expandScrollRequirement',
				type: 'boolean',
				default: false,
				description: 'Whether to include the scroll requirement while signer access is open',
			},
			{
				displayName: 'Expand Envelope',
				name: 'expandEnvelope',
				type: 'boolean',
				default: false,
				description: 'Whether to include the envelope ID and name',
			},
		],
	},
	// --- sign / decline / getSignPage ---
	{
		...signerAccessCodeField,
		displayOptions: {
			show: showOnly(['sign', 'decline', 'getSignPage', 'getWorkflow', 'handoff', 'approve']),
		},
	},
	{
		displayName: 'Accept Terms While Loading',
		name: 'hasAcceptedTerms',
		type: 'boolean',
		default: false,
		description:
			"Whether to accept the Assinafy terms while loading the sign page. Leave disabled to preserve the signer's current state.",
		displayOptions: { show: showOnly(['getSignPage']) },
	},
	{ ...assignmentIdField, displayOptions: { show: showOnly(['sign', 'decline']) } },
	{
		...scrolledToEndField,
		displayOptions: { show: showOnly(['sign', 'approve']) },
	},
	{
		displayName: 'Items (JSON)',
		name: 'signItems',
		type: 'json',
		default: '[]',
		required: true,
		description:
			'Array of items to sign: [{ "itemId": "...", "fieldId": "...", "pageId": "...", "value": "..." }]. Use [] for a virtual assignment after confirming signer data.',
		displayOptions: { show: showOnly(['sign']) },
	},
	{
		displayName: 'Decline Reason',
		name: 'declineReason',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		required: true,
		displayOptions: { show: showOnly(['decline']) },
	},
];

export async function executeAssignment(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<INodeExecutionData | INodeExecutionData[]> {
	switch (operation) {
		case 'getWorkflow':
		case 'approve':
		case 'handoff': {
			const code = requireAccessCode(this, itemIndex);
			const scroll =
				operation === 'approve' &&
				this.getNodeParameter('scrolledToEnd', itemIndex, false) === true;
			return wrap(
				await assinafyApiRequest(this, {
					method: operation === 'getWorkflow' ? 'GET' : 'POST',
					path: operation === 'getWorkflow' ? '/signers/workflow' : `/signers/${operation}`,
					qs: { 'signer-access-code': code },
					skipAuth: true,
					body:
						operation === 'handoff'
							? transferBody.call(this, itemIndex, 'full_name')
							: scroll
								? { scrolled_to_end: true }
								: undefined,
				}),
			);
		}
		case 'previewReplacement':
		case 'replaceSigner': {
			if (getCredentialsType(this) === DELEGATED_CREDENTIAL_TYPE) {
				throw new NodeOperationError(
					this.getNode(),
					'Signer replacement requires API Key authentication',
					{ itemIndex },
				);
			}
			const documentId = extractDocumentId.call(this, itemIndex);
			const signerId = extractRequiredId(this, 'signerId', 'Signer ID', itemIndex);
			const replace = operation === 'replaceSigner';
			return wrap(
				await assinafyApiRequest(this, {
					method: replace ? 'POST' : 'GET',
					path: `/documents/${documentId}/signers/${signerId}/replacement`,
					body: replace ? transferBody.call(this, itemIndex, 'signer_id') : undefined,
				}),
			);
		}
		case 'getSignerCapacities': {
			const documentId = extractDocumentId.call(this, itemIndex);
			const result = await assinafyApiRequest(this, {
				method: 'GET',
				path: `/documents/${documentId}/signer-capacities`,
			});
			return asArray<IDataObject>(result).map((json) => ({ json }));
		}
		case 'create':
			return wrap(await createAssignment.call(this, itemIndex));
		case 'estimateCost':
			return wrap(await estimateCost.call(this, itemIndex));
		case 'resetExpiration':
			return wrap(await resetExpiration.call(this, itemIndex));
		case 'resendNotification':
			return wrap(await resendNotification.call(this, itemIndex));
		case 'estimateResendCost':
			return wrap(await estimateResendCost.call(this, itemIndex));
		case 'listWhatsapp':
			return wrap({ notifications: await listWhatsappNotifications.call(this, itemIndex) });
		case 'getSignPage':
			return wrap(await getSignPage.call(this, itemIndex));
		case 'list':
			return listAssignments.call(this, itemIndex);
		case 'sign':
			return wrap(await signAssignment.call(this, itemIndex));
		case 'decline':
			return wrap(await declineAssignment.call(this, itemIndex));
		case 'getIdentityReview':
		case 'decideIdentityReview':
		case 'downloadIdentityReviewImage':
			return identityReview.call(this, itemIndex, operation);
		default:
			throw new NodeOperationError(this.getNode(), `Unknown assignment operation: ${operation}`, {
				itemIndex,
			});
	}
}

function transferBody(
	this: IExecuteFunctions,
	itemIndex: number,
	recipient: 'full_name' | 'signer_id',
): IDataObject {
	const body = parseJsonObject(
		this,
		this.getNodeParameter('transferBody', itemIndex, '{}'),
		'Transfer',
		itemIndex,
	);
	const ids = body.document_ids;
	if (
		!Array.isArray(ids) ||
		!ids.length ||
		ids.some((id) => typeof id !== 'string' || !id.trim())
	) {
		throw new NodeOperationError(
			this.getNode(),
			'Transfer requires a non-empty document_ids array',
			{ itemIndex },
		);
	}
	const value = body[recipient];
	if (typeof value !== 'string' || !value.trim()) {
		throw new NodeOperationError(this.getNode(), `Transfer requires ${recipient}`, { itemIndex });
	}
	if (typeof body.reason !== 'string' || !body.reason.trim() || [...body.reason].length > 255) {
		throw new NodeOperationError(
			this.getNode(),
			'Transfer requires a reason of 1 to 255 characters',
			{ itemIndex },
		);
	}
	return body;
}

async function identityReview(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<INodeExecutionData> {
	if (operation !== 'getIdentityReview' && getCredentialsType(this) === DELEGATED_CREDENTIAL_TYPE) {
		throw new NodeOperationError(
			this.getNode(),
			'Identity review images and decisions are not available to OAuth applications; use API Key authentication',
			{ itemIndex },
		);
	}
	const documentId = extractDocumentId.call(this, itemIndex);
	const assignmentId = extractRequiredId(this, 'assignmentId', 'Assignment ID', itemIndex);
	const signerId = extractRequiredId(this, 'signerId', 'Signer ID', itemIndex);
	const path = `/documents/${documentId}/assignments/${assignmentId}/signers/${signerId}/identity-verification`;
	if (operation === 'downloadIdentityReviewImage') {
		const name = this.getNodeParameter('identityImageName', itemIndex, 'document_front') as string;
		if (!['document_front', 'document_back', 'document_pdf', 'face'].includes(name)) {
			throw new NodeOperationError(this.getNode(), 'Invalid identity review image name', {
				itemIndex,
			});
		}
		const outputProperty = this.getNodeParameter(
			'binaryOutputProperty',
			itemIndex,
			'data',
		) as string;
		const response = await assinafyApiRequest<{ body?: Buffer; headers?: IDataObject }>(this, {
			method: 'GET',
			path: `${path}/images/${name}`,
			returnBinary: true,
		});
		const { buffer, mimeType } = parseBinaryResponse(
			this,
			response,
			name === 'document_pdf' ? 'application/pdf' : 'image/jpeg',
			'Identity review image',
			itemIndex,
		);
		const extension =
			mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : 'jpg';
		const fileName = `${signerId}-${name}.${extension}`;
		const binary = await this.helpers.prepareBinaryData(buffer, fileName, mimeType);
		return {
			json: {
				documentId,
				assignmentId,
				signerId,
				name,
				fileName,
				mimeType,
				size: buffer.byteLength,
			},
			binary: { [outputProperty]: binary },
		};
	}
	if (operation === 'decideIdentityReview') {
		const decision = this.getNodeParameter('identityDecision', itemIndex) as string;
		if (!['Approved', 'Rejected'].includes(decision)) {
			throw new NodeOperationError(this.getNode(), 'Decision must be Approved or Rejected', {
				itemIndex,
			});
		}
		const note = String(this.getNodeParameter('identityReviewNote', itemIndex, '') ?? '').trim();
		if ([...note].length > 2000) {
			throw new NodeOperationError(this.getNode(), 'Review Note must be at most 2000 characters', {
				itemIndex,
			});
		}
		return wrap(
			await assinafyApiRequest(this, {
				method: 'POST',
				path: `${path}/review`,
				body: { decision, ...(note ? { note } : {}) },
			}),
		);
	}
	return wrap(await assinafyApiRequest(this, { method: 'GET', path }));
}

async function listAssignments(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	const accountId = await getAccountId(this, false);
	const sort = this.getNodeParameter('sort', itemIndex, '') as string;
	return executeListOperation(this, itemIndex, {
		path: '/assignments',
		qs: cleanQs({ accountId, sort }),
	});
}

interface SignerEntry {
	id?: string;
	verification_method?: string;
	notification_methods?: string[];
	step?: number;
	embedded?: boolean;
	sign_as?: string | null;
}

function buildAssignmentBody(
	this: IExecuteFunctions,
	itemIndex: number,
	options: { forEstimate?: boolean } = {},
): IDataObject {
	const method = this.getNodeParameter('method', itemIndex, 'virtual') as string;
	const signersParam = this.getNodeParameter('signers', itemIndex, {}) as {
		signer?: SignerEntry[];
	};
	const signerEntries = signersParam.signer ?? [];
	if (signerEntries.length === 0 && (method === 'virtual' || options.forEstimate)) {
		throw new NodeOperationError(this.getNode(), 'At least one signer is required', {
			itemIndex,
		});
	}
	validateDigitalCertificateMethod(this, method, signerEntries, itemIndex);
	validateSigningSteps(
		this,
		signerEntries.map((entry) => entry.step),
		itemIndex,
	);
	validateDigitalCertificateSteps(this, signerEntries, itemIndex);
	const signers: IDataObject[] = [];
	for (const entry of signerEntries) {
		if (entry.notification_methods && entry.notification_methods.length > 1) {
			throw new NodeOperationError(
				this.getNode(),
				'Each signer supports at most one Notification Method',
				{ itemIndex },
			);
		}
		const verification = entry.verification_method || 'Email';
		const channel = entry.notification_methods?.[0];
		if (verification === 'Email' || verification === 'Whatsapp') {
			if (channel && channel !== verification)
				throw new NodeOperationError(
					this.getNode(),
					`${verification} verification requires ${verification} notification`,
					{ itemIndex },
				);
		} else if (entry.embedded) {
			throw new NodeOperationError(
				this.getNode(),
				'Embedded signing requires Email or Whatsapp verification',
				{ itemIndex },
			);
		}
		const ref: IDataObject = {};
		if (entry.sign_as !== undefined && entry.sign_as !== '') ref.sign_as = entry.sign_as;
		if (entry.verification_method) ref.verification_method = entry.verification_method;
		if (entry.notification_methods && entry.notification_methods.length > 0) {
			ref.notification_methods = entry.notification_methods;
		}
		if (entry.id) ref.id = entry.id;
		if (entry.embedded !== undefined) ref.embedded = entry.embedded;
		if (entry.step && entry.step > 0) ref.step = entry.step;
		if (!options.forEstimate && !ref.id) {
			throw new NodeOperationError(
				this.getNode(),
				'Each signer requires an ID for this operation',
				{ itemIndex },
			);
		}
		signers.push(ref);
	}

	const body: IDataObject = { method, ...signerPrivacyBody(this, itemIndex) };
	if (signers.length > 0) body.signers = signers;
	const workflow = this.getNodeParameter('workflowOptions', itemIndex, {}) as IDataObject;
	if (workflow.allow_handoff !== undefined) body.allow_handoff = workflow.allow_handoff;
	if (workflow.approvers !== undefined) {
		const approvers = parseJsonParam(this, workflow.approvers, 'Approvers', itemIndex);
		if (
			!Array.isArray(approvers) ||
			approvers.some(
				(entry) =>
					typeof entry?.id !== 'string' ||
					!entry.id.trim() ||
					(entry.verification_method !== undefined &&
						!['Email', 'Whatsapp'].includes(entry.verification_method)),
			)
		) {
			throw new NodeOperationError(
				this.getNode(),
				'Approvers must be an array of contact IDs with optional Email or Whatsapp verification',
				{ itemIndex },
			);
		}
		body.approvers = approvers;
	}

	if (!options.forEstimate) {
		const additional = this.getNodeParameter('additionalFields', itemIndex, {}) as IDataObject;
		if (additional.require_scroll_to_end !== undefined)
			body.require_scroll_to_end = additional.require_scroll_to_end;
		if (additional.require_signature_image !== undefined)
			body.require_signature_image = additional.require_signature_image;
		if (additional.max_total_credits !== undefined)
			body.max_total_credits = additional.max_total_credits;
		if (additional.message) body.message = additional.message;
		if (additional.reminder !== undefined && additional.reminder !== '')
			body.reminder = additional.reminder;
		if (additional.expires_at !== undefined) body.expires_at = additional.expires_at;
		if (Array.isArray(additional.copy_receivers) && additional.copy_receivers.length > 0) {
			body.copy_receiver_ids = additional.copy_receivers;
		}
	}

	if (method === 'collect') {
		const entriesParam = this.getNodeParameter('entries', itemIndex, '[]') as unknown;
		const collectEntries = parseJsonParam(this, entriesParam, 'Entries', itemIndex);
		const empty = Array.isArray(collectEntries) && collectEntries.length === 0;
		if (!Array.isArray(collectEntries) || (empty && !options.forEstimate)) {
			throw new NodeOperationError(
				this.getNode(),
				'Collect assignments require a non-empty Entries JSON array',
				{ itemIndex },
			);
		}
		if (!empty) body.entries = collectEntries as IDataObject[];
	}

	return body;
}

async function createAssignment(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const body = buildAssignmentBody.call(this, itemIndex);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: `/documents/${documentId}/assignments`,
		headers: idempotencyHeaders(this, itemIndex),
		body,
	});
}

async function estimateCost(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const body = buildAssignmentBody.call(this, itemIndex, { forEstimate: true });
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: `/documents/${documentId}/assignments/estimate-cost`,
		body,
	});
}

async function resetExpiration(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const assignmentId = extractRequiredId(this, 'assignmentId', 'Assignment ID', itemIndex);
	const clear = this.getNodeParameter('clearExpiration', itemIndex, false) as boolean;
	const expiresAt = clear
		? null
		: String(this.getNodeParameter('expiresAt', itemIndex, '') ?? '').trim();
	if (expiresAt === '') {
		throw new NodeOperationError(
			this.getNode(),
			'Expires At is required; enable Remove Expiration to clear it',
			{ itemIndex },
		);
	}
	return assinafyApiRequest<IDataObject>(this, {
		method: 'PUT',
		path: `/documents/${documentId}/assignments/${assignmentId}/reset-expiration`,
		body: { expires_at: expiresAt },
	});
}

async function resendNotification(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const assignmentId = extractRequiredId(this, 'assignmentId', 'Assignment ID', itemIndex);
	const signerId = extractRequiredId(this, 'signerId', 'Signer ID', itemIndex);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'PUT',
		path: `/documents/${documentId}/assignments/${assignmentId}/signers/${signerId}/resend`,
	});
}

async function estimateResendCost(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const assignmentId = extractRequiredId(this, 'assignmentId', 'Assignment ID', itemIndex);
	const signerId = extractRequiredId(this, 'signerId', 'Signer ID', itemIndex);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: `/documents/${documentId}/assignments/${assignmentId}/signers/${signerId}/estimate-resend-cost`,
	});
}

function extractDocumentId(this: IExecuteFunctions, itemIndex: number): string {
	return extractRequiredId(this, 'documentId', 'Document ID', itemIndex);
}

async function listWhatsappNotifications(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject[]> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const assignmentId = extractRequiredId(this, 'assignmentId', 'Assignment ID', itemIndex);
	const response = await assinafyApiRequest<IDataObject[]>(this, {
		method: 'GET',
		path: `/documents/${documentId}/assignments/${assignmentId}/whatsapp-notifications`,
	});
	return asArray<IDataObject>(response);
}

async function getSignPage(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const code = requireAccessCode(this, itemIndex);
	const hasAcceptedTerms = this.getNodeParameter('hasAcceptedTerms', itemIndex, false) as boolean;
	const qs: IDataObject = { 'signer-access-code': code };
	if (hasAcceptedTerms) qs.has_accepted_terms = true;
	const options = this.getNodeParameter('signPageOptions', itemIndex, {}) as IDataObject;
	if (options.document_id) qs.document_id = options.document_id;
	const expand = [];
	if (options.expandEnvelope) expand.push('envelope');
	if (options.expandScrollRequirement) expand.push('require_scroll_to_end');
	if (expand.length) qs.expand = expand.join(',');
	return assinafyApiRequest<IDataObject>(this, {
		method: 'GET',
		path: '/sign',
		qs,
		skipAuth: true,
	});
}

async function signAssignment(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const assignmentId = extractRequiredId(this, 'assignmentId', 'Assignment ID', itemIndex);
	const qs = signatureQuery(this, itemIndex);
	const raw = this.getNodeParameter('signItems', itemIndex, '[]') as unknown;
	const items = parseJsonParam(this, raw, 'Items', itemIndex);
	if (!Array.isArray(items)) {
		throw new NodeOperationError(this.getNode(), 'Items must be a JSON array', {
			itemIndex,
		});
	}
	return assinafyApiRequest<IDataObject>(this, {
		method: 'POST',
		path: `/documents/${documentId}/assignments/${assignmentId}`,
		qs,
		body: items as IDataObject[],
		skipAuth: true,
	});
}

async function declineAssignment(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const documentId = extractDocumentId.call(this, itemIndex);
	const assignmentId = extractRequiredId(this, 'assignmentId', 'Assignment ID', itemIndex);
	const code = requireAccessCode(this, itemIndex);
	const reason = requireDeclineReason(this, itemIndex);
	return assinafyApiRequest<IDataObject>(this, {
		method: 'PUT',
		path: `/documents/${documentId}/assignments/${assignmentId}/reject`,
		qs: { 'signer-access-code': code },
		body: { decline_reason: reason },
		skipAuth: true,
	});
}
