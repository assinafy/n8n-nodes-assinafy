import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import {
	documentResourceLocator,
	idempotencyKeyField,
	templateResourceLocator,
} from '../shared/descriptions';
import {
	assinafyApiRequest,
	DELEGATED_CREDENTIAL_TYPE,
	getAccountId,
	getCredentialsType,
} from '../shared/transport';
import {
	asArray,
	extractRequiredId,
	idempotencyHeaders,
	parseJsonObject,
	showOnly as showOnlyFor,
	wrap,
} from '../shared/utils';

const showOnly = showOnlyFor('team');
const reachOperations = ['getCredentialReach', 'setCredentialReach'];
const moves = ['moveContents', 'moveDocument', 'moveEnvelope', 'moveTemplate'];

export const teamDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		default: 'list',
		displayOptions: { show: { resource: ['team'] } },
		options: [
			{ name: 'Add Members', value: 'addMembers', action: 'Add workspace members to a team' },
			{ name: 'Create', value: 'create', action: 'Create a team' },
			{ name: 'Delete', value: 'delete', action: 'Delete a team' },
			{
				name: 'Get Credential Reach',
				value: 'getCredentialReach',
				action: 'Get team access for member credentials',
			},
			{ name: 'List', value: 'list', action: 'List workspace teams' },
			{
				name: 'Move Contents',
				value: 'moveContents',
				action: 'Move all team content',
			},
			{ name: 'Move Document', value: 'moveDocument', action: 'Change the team of a document' },
			{
				name: 'Move Envelope',
				value: 'moveEnvelope',
				action: 'Change the team of an envelope and its documents',
			},
			{ name: 'Move Template', value: 'moveTemplate', action: 'Change the team of a template' },
			{
				name: 'Remove Member',
				value: 'removeMember',
				action: 'Remove a workspace member from a team',
			},
			{
				name: 'Set Credential Reach',
				value: 'setCredentialReach',
				action: 'Set team access for member credentials',
			},
			{ name: 'Update', value: 'update', action: 'Update a team' },
		],
	},
	{
		displayName: 'Team ID',
		name: 'teamId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: {
			show: showOnly(['update', 'delete', 'moveContents', 'addMembers', 'removeMember']),
		},
	},
	{
		displayName: 'User ID',
		name: 'userId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: showOnly(['removeMember', ...reachOperations]) },
	},
	{ ...templateResourceLocator, displayOptions: { show: showOnly(['moveTemplate']) } },
	{ ...documentResourceLocator, displayOptions: { show: showOnly(['moveDocument']) } },
	{
		displayName: 'Envelope ID',
		name: 'envelopeId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: showOnly(['moveEnvelope']) },
	},
	{
		displayName: 'Team Settings (JSON)',
		name: 'teamBody',
		type: 'json',
		default: '{}',
		required: true,
		description:
			'Create or update with name (required on creation) and visibility (team or sender). Add Members takes user_ids. Use a boolean for api_key and a map of grant IDs to booleans for oauth_grants. True grants access to every team. Credential reach requires an owner API key.',
		displayOptions: { show: showOnly(['create', 'update', 'addMembers', 'setCredentialReach']) },
	},
	{
		displayName: 'Destination',
		name: 'destination',
		type: 'options',
		default: 'team',
		options: [
			{ name: 'Another Team', value: 'team' },
			{ name: 'Whole Workspace', value: 'workspace' },
		],
		description:
			'Moving to the whole workspace makes the selected content visible to everyone in it',
		displayOptions: { show: showOnly(moves) },
	},
	{
		displayName: 'If Team Has Content',
		name: 'destination',
		type: 'options',
		default: 'refuse',
		options: [
			{ name: 'Fail Without Moving', value: 'refuse' },
			{ name: 'Move to Another Team', value: 'team' },
			{ name: 'Move to Whole Workspace', value: 'workspace' },
		],
		displayOptions: { show: showOnly(['delete']) },
	},
	{
		displayName: 'Destination Team ID',
		name: 'destinationTeamId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: {
			show: { ...showOnly([...moves, 'delete']), destination: ['team'] },
		},
	},
	{ ...idempotencyKeyField, displayOptions: { show: showOnly(['create']) } },
];

export async function executeTeam(
	this: IExecuteFunctions,
	itemIndex: number,
	operation: string,
): Promise<INodeExecutionData | INodeExecutionData[]> {
	if (
		reachOperations.includes(operation) &&
		getCredentialsType(this) === DELEGATED_CREDENTIAL_TYPE
	) {
		throw new NodeOperationError(this.getNode(), 'Credential reach requires an owner API Key', {
			itemIndex,
		});
	}
	const id = (name: string, label: string) => extractRequiredId(this, name, label, itemIndex);
	const settings = () =>
		parseJsonObject(
			this,
			this.getNodeParameter('teamBody', itemIndex, '{}'),
			'Team Settings',
			itemIndex,
		);
	const root = operation === 'moveDocument' ? '' : '/accounts/' + (await getAccountId(this));
	const teams = root + '/teams';
	const team = () => teams + '/' + id('teamId', 'Team ID');
	const user = () => id('userId', 'User ID');
	switch (operation) {
		case 'list': {
			const result = await assinafyApiRequest(this, { method: 'GET', path: teams });
			return asArray<IDataObject>(result).map((json) => ({ json }));
		}
		case 'create':
			return wrap(
				await assinafyApiRequest(this, {
					method: 'POST',
					path: teams,
					headers: idempotencyHeaders(this, itemIndex),
					body: settings(),
				}),
			);
		case 'update':
			return wrap(
				await assinafyApiRequest(this, { method: 'PUT', path: team(), body: settings() }),
			);
		case 'addMembers':
			return wrap(
				await assinafyApiRequest(this, {
					method: 'POST',
					path: team() + '/members',
					body: settings(),
				}),
			);
		case 'removeMember':
			return wrap(
				await assinafyApiRequest(this, { method: 'DELETE', path: team() + '/members/' + user() }),
			);
		case 'getCredentialReach':
		case 'setCredentialReach': {
			const update = operation === 'setCredentialReach';
			return wrap(
				await assinafyApiRequest(this, {
					method: update ? 'PUT' : 'GET',
					path: root + '/members/' + user() + '/credentials',
					body: update ? settings() : undefined,
				}),
			);
		}
		case 'delete':
		case 'moveContents':
		case 'moveDocument':
		case 'moveEnvelope':
		case 'moveTemplate': {
			const deleting = operation === 'delete';
			const destination = this.getNodeParameter(
				'destination',
				itemIndex,
				deleting ? 'refuse' : 'team',
			);
			if (deleting && destination === 'refuse')
				return wrap(await assinafyApiRequest(this, { method: 'DELETE', path: team() }));
			const target =
				destination === 'workspace'
					? null
					: String(this.getNodeParameter('destinationTeamId', itemIndex, '') ?? '').trim();
			if (target === '')
				throw new NodeOperationError(this.getNode(), 'Destination Team ID is required', {
					itemIndex,
				});
			if (deleting)
				return wrap(
					await assinafyApiRequest(this, {
						method: 'DELETE',
						path: team(),
						qs: { team_id: target ?? '' },
					}),
				);
			let path: string;
			if (operation === 'moveDocument')
				path = '/documents/' + id('documentId', 'Document ID') + '/team';
			else if (operation === 'moveEnvelope')
				path = root + '/envelopes/' + id('envelopeId', 'Envelope ID') + '/team';
			else if (operation === 'moveTemplate')
				path = root + '/templates/' + id('templateId', 'Template ID') + '/team';
			else path = team() + '/move';
			return wrap(
				await assinafyApiRequest(this, { method: 'PUT', path, body: { team_id: target } }),
			);
		}
		default:
			throw new NodeOperationError(this.getNode(), `Unknown team operation: ${operation}`, {
				itemIndex,
			});
	}
}
