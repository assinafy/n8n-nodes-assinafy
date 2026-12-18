import type { IExecuteFunctions, INodeExecutionData, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { documentResourceLocator, limitField, returnAllField } from '../shared/descriptions';
import {
	assinafyApiRequest,
	DELEGATED_CREDENTIAL_TYPE,
	executeListOperation,
	getAccountId,
	getCredentialsType,
} from '../shared/transport';
import { extractRequiredId, showOnly as showOnlyFor, wrap } from '../shared/utils';

const showOnly = showOnlyFor('documentRetention');
const periods = [
	{ name: 'Off', value: 'off' },
	{ name: '3 Months', value: 'P3M' },
	{ name: '6 Months', value: 'P6M' },
	{ name: '12 Months', value: 'P12M' },
	{ name: '24 Months', value: 'P24M' },
	{ name: '60 Months', value: 'P60M' },
];

export const documentRetentionDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		default: 'getPeriod',
		displayOptions: { show: { resource: ['documentRetention'] } },
		options: [
			{
				name: 'Get Document Status',
				value: 'getDocument',
				action: 'Check whether a document will be hidden',
			},
			{ name: 'Get Period', value: 'getPeriod', action: 'Get the workspace retention period' },
			{
				name: 'Keep Document',
				value: 'keep',
				action: 'Permanently exempt a document from retention',
			},
			{
				name: 'List Hidden Documents',
				value: 'listHidden',
				action: 'List documents hidden by retention',
			},
			{ name: 'Restore Document', value: 'restore', action: 'Restore and keep a hidden document' },
			{ name: 'Set Period', value: 'setPeriod', action: 'Set the workspace retention period' },
		],
	},
	{
		displayName:
			'This affects previously finished documents too. Hidden documents are permanently erased after 30 days, even if you turn retention off. Restore them before erasure starts.',
		name: 'retentionNotice',
		type: 'notice',
		default: '',
		displayOptions: { show: showOnly(['setPeriod']) },
	},
	{
		displayName: 'Retention Period',
		name: 'period',
		type: 'options',
		default: '',
		required: true,
		options: periods,
		displayOptions: { show: showOnly(['setPeriod']) },
	},
	{ ...documentResourceLocator, displayOptions: { show: showOnly(['getDocument', 'keep']) } },
	{
		displayName: 'Hidden Document ID',
		name: 'documentId',
		type: 'string',
		default: '',
		required: true,
		description: 'ID returned by List Hidden Documents',
		displayOptions: { show: showOnly(['restore']) },
	},
	{ ...returnAllField, displayOptions: { show: showOnly(['listHidden']) } },
	{ ...limitField, displayOptions: { show: { ...showOnly(['listHidden']), returnAll: [false] } } },
];

export async function executeDocumentRetention(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<INodeExecutionData | INodeExecutionData[]> {
	if (getCredentialsType(this) === DELEGATED_CREDENTIAL_TYPE) {
		throw new NodeOperationError(this.getNode(), 'Document retention requires an owner API key', {
			itemIndex,
		});
	}
	if (operation === 'getDocument' || operation === 'keep') {
		const id = extractRequiredId(this, 'documentId', 'Document ID', itemIndex);
		const path = `/documents/${id}/retention`;
		return wrap(
			await assinafyApiRequest(
				this,
				operation === 'keep' ? { method: 'PUT', path: `${path}/keep` } : { method: 'GET', path },
			),
		);
	}
	const path = `/accounts/${await getAccountId(this)}/document-retention`;
	switch (operation) {
		case 'getPeriod':
			return wrap(await assinafyApiRequest(this, { method: 'GET', path }));
		case 'setPeriod': {
			const period = this.getNodeParameter('period', itemIndex, '') as string;
			if (!periods.some(({ value }) => value === period)) {
				throw new NodeOperationError(this.getNode(), 'Select a retention period or Off', {
					itemIndex,
				});
			}
			return wrap(
				await assinafyApiRequest(this, {
					method: 'PUT',
					path,
					body: { period: period === 'off' ? null : period },
				}),
			);
		}
		case 'listHidden':
			return executeListOperation(this, itemIndex, { path: `${path}/hidden` });
		case 'restore': {
			const id = extractRequiredId(this, 'documentId', 'Hidden Document ID', itemIndex);
			return wrap(
				await assinafyApiRequest(this, { method: 'PUT', path: `${path}/hidden/${id}/restore` }),
			);
		}
		default:
			throw new NodeOperationError(
				this.getNode(),
				`Unknown document retention operation: ${operation}`,
				{ itemIndex },
			);
	}
}
