import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { scheduledSendDescription, executeScheduledSend } from './resources/scheduledSend';
import { documentDescription, executeDocument } from './resources/document';
import {
	documentRetentionDescription,
	executeDocumentRetention,
} from './resources/documentRetention';
import { envelopeDescription, executeEnvelope } from './resources/envelope';
import { embeddedSigningDescription, executeEmbeddedSigning } from './resources/embeddedSigning';
import { contractDescription, executeContract } from './resources/contract';
import { signerDescription, executeSigner } from './resources/signer';
import { assignmentDescription, executeAssignment } from './resources/assignment';
import { workspaceDescription, executeWorkspace } from './resources/workspace';
import { webhookDescription, executeWebhook } from './resources/webhook';
import { teamDescription, executeTeam } from './resources/team';
import { templateDescription, executeTemplate } from './resources/template';
import { fieldDescription, executeField } from './resources/field';
import { signerDocumentDescription, executeSignerDocument } from './resources/signerDocument';
import { authDescription, executeAuth } from './resources/auth';
import { tagDescription, executeTag } from './resources/tag';
import { oauthDescription, executeOAuth } from './resources/oauth';
import { getDocuments } from './listSearch/getDocuments';
import { getSigners } from './listSearch/getSigners';
import { getTemplates } from './listSearch/getTemplates';
import { getTags } from './listSearch/getTags';
import { apiErrorDetails } from './shared/transport';

export class Assinafy implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Assinafy',
		name: 'assinafy',
		icon: { light: 'file:../../icons/assinafy.svg', dark: 'file:../../icons/assinafy.dark.svg' },
		group: ['transform'],
		version: [1, 2],
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Manage Assinafy documents, contracts, signers, assignments, templates, tags, workspaces and webhooks via the official REST API',
		defaults: {
			name: 'Assinafy',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'assinafyApi',
				required: false,
				displayOptions: { show: { authentication: ['apiKey'] } },
			},
			{
				name: 'assinafyOAuth2Api',
				required: true,
				displayOptions: { show: { authentication: ['oAuth2'] } },
			},
		],
		properties: [
			{
				displayName: 'Authentication',
				name: 'authentication',
				type: 'options',
				noDataExpression: true,
				default: 'apiKey',
				options: [
					{ name: 'API Key', value: 'apiKey' },
					{ name: 'OAuth2', value: 'oAuth2' },
				],
			},
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				default: 'document',
				options: [
					{ name: 'Assignment', value: 'assignment' },
					{ name: 'Authentication', value: 'auth' },
					{ name: 'Contract', value: 'contract' },
					{ name: 'Document', value: 'document' },
					{ name: 'Document Retention', value: 'documentRetention' },
					{ name: 'Embedded Signing', value: 'embeddedSigning' },
					{ name: 'Envelope', value: 'envelope' },
					{ name: 'Field Definition', value: 'field' },
					{ name: 'OAuth', value: 'oauth' },
					{ name: 'Scheduled Send', value: 'scheduledSend' },
					{ name: 'Signer', value: 'signer' },
					{ name: 'Signer Document', value: 'signerDocument' },
					{ name: 'Tag', value: 'tag' },
					{ name: 'Team', value: 'team' },
					{ name: 'Template', value: 'template' },
					{ name: 'Webhook', value: 'webhook' },
					{ name: 'Workspace', value: 'workspace' },
				],
			},
			...documentDescription,
			...documentRetentionDescription,
			...scheduledSendDescription,
			...contractDescription,
			...envelopeDescription,
			...embeddedSigningDescription,
			...signerDescription,
			...assignmentDescription,
			...teamDescription,
			...templateDescription,
			...tagDescription,
			...workspaceDescription,
			...webhookDescription,
			...fieldDescription,
			...signerDocumentDescription,
			...authDescription,
			...oauthDescription,
		],
	};

	methods = {
		listSearch: {
			getDocuments,
			getSigners,
			getTemplates,
			getTags,
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const resource = this.getNodeParameter('resource', 0) as string;

		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				let result: INodeExecutionData | INodeExecutionData[];

				switch (resource) {
					case 'scheduledSend':
						result = await executeScheduledSend.call(this, i, operation);
						break;
					case 'envelope':
						result = await executeEnvelope.call(this, i, operation);
						break;
					case 'embeddedSigning':
						result = await executeEmbeddedSigning.call(this, i, operation);
						break;
					case 'contract':
						result = await executeContract.call(this, i, operation);
						break;
					case 'documentRetention':
						result = await executeDocumentRetention.call(this, i, operation);
						break;
					case 'document':
						result = await executeDocument.call(this, i, operation);
						break;
					case 'signer':
						result = await executeSigner.call(this, i, operation);
						break;
					case 'assignment':
						result = await executeAssignment.call(this, i, operation);
						break;
					case 'workspace':
						result = await executeWorkspace.call(this, i, operation);
						break;
					case 'team':
						result = await executeTeam.call(this, i, operation);
						break;
					case 'template':
						result = await executeTemplate.call(this, i, operation);
						break;
					case 'tag':
						result = await executeTag.call(this, i, operation);
						break;
					case 'webhook':
						result = await executeWebhook.call(this, i, operation);
						break;
					case 'field':
						result = await executeField.call(this, i, operation);
						break;
					case 'signerDocument':
						result = await executeSignerDocument.call(this, i, operation);
						break;
					case 'auth':
						result = await executeAuth.call(this, i, operation);
						break;
					case 'oauth':
						result = await executeOAuth.call(this, i, operation);
						break;
					default:
						throw new NodeOperationError(this.getNode(), `Unknown resource: ${resource}`, {
							itemIndex: i,
						});
				}

				const asArray = Array.isArray(result) ? result : [result];
				for (const entry of asArray) {
					returnData.push({
						...entry,
						pairedItem: { item: i },
					});
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: (error as Error).message,
							...apiErrorDetails(error),
						},
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeApiError) {
					// Wrapping an API error as an operation error would lose its HTTP status.
					error.context.itemIndex = i;
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
