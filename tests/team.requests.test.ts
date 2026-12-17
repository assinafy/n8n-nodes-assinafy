import { Assinafy } from '../nodes/Assinafy/Assinafy.node';
import { executeTeam } from '../nodes/Assinafy/resources/team';
import { makeCtx, lastAuth } from './helpers';

const root = 'https://api.assinafy.com.br/v1/accounts/acc_123';
const team = '/teams/a%2Fb';
const params = {
	teamId: 'a/b',
	userId: 'member?',
	documentId: 'd/1',
	envelopeId: 'e/1',
	templateId: 't/1',
};

it('lists teams through the action node with OAuth and item pairing', async () => {
	const response = [{ id: 'one' }, { id: 'two' }];
	const { ctx, requests, httpRequestWithAuthentication } = makeCtx(
		{ resource: 'team', operation: 'list', authentication: 'oAuth2' },
		{ response },
	);
	expect(await new Assinafy().execute.call(ctx)).toEqual([
		response.map((json) => ({ json, pairedItem: { item: 0 } })),
	]);
	expect(lastAuth(requests)).toMatchObject({ method: 'GET', url: root + '/teams' });
	expect(httpRequestWithAuthentication.mock.calls[0][0]).toBe('assinafyOAuth2Api');
});

it.each([
	['create', 'POST', '/teams', { name: 'Legal', visibility: 'sender' }],
	['update', 'PUT', team, { visibility: 'team' }],
	['addMembers', 'POST', team + '/members', { user_ids: ['user'] }],
	['removeMember', 'DELETE', team + '/members/member%3F', undefined],
	['getCredentialReach', 'GET', '/members/member%3F/credentials', undefined],
	[
		'setCredentialReach',
		'PUT',
		'/members/member%3F/credentials',
		{ api_key: false, oauth_grants: { grant: false } },
	],
] as const)('sends %s with the documented path and body', async (operation, method, path, body) => {
	const { ctx, requests } = makeCtx({ ...params, teamBody: JSON.stringify(body) });
	await executeTeam.call(ctx, 0, operation);
	expect(lastAuth(requests)).toMatchObject({ method, url: root + path });
	expect(lastAuth(requests).body).toEqual(body);
});

it.each(['getCredentialReach', 'setCredentialReach'])(
	'blocks OAuth for %s before discovery',
	async (operation) => {
		const { ctx, requests } = makeCtx({ ...params, authentication: 'oAuth2' }, { credentials: {} });
		await expect(executeTeam.call(ctx, 0, operation)).rejects.toThrow('owner API Key');
		expect(requests).toHaveLength(0);
	},
);

it.each([
	['moveDocument', 'https://api.assinafy.com.br/v1/documents/d%2F1/team'],
	['moveContents', root + team + '/move'],
	['moveTemplate', root + '/templates/t%2F1/team'],
	['moveEnvelope', root + '/envelopes/e%2F1/team'],
])('requires an explicit team or workspace for %s', async (operation, url) => {
	const { ctx, requests } = makeCtx({ ...params, destinationTeamId: '  ' });
	await expect(executeTeam.call(ctx, 0, operation)).rejects.toThrow('Destination Team ID');
	expect(requests).toHaveLength(0);
	for (const destination of ['team', 'workspace']) {
		const test = makeCtx({ ...params, destination, destinationTeamId: 'next/id' });
		await executeTeam.call(test.ctx, 0, operation);
		expect(lastAuth(test.requests)).toMatchObject({
			method: 'PUT',
			url,
			body: { team_id: destination === 'team' ? 'next/id' : null },
		});
	}
});

it.each([
	[undefined, undefined],
	['team', { team_id: 'next/id' }],
	['workspace', { team_id: '' }],
] as const)(
	'distinguishes omitted and empty deletion destinations (%s)',
	async (destination, qs) => {
		const { ctx, requests } = makeCtx({
			...params,
			...(destination ? { destination } : {}),
			destinationTeamId: 'next/id',
		});
		await executeTeam.call(ctx, 0, 'delete');
		expect(lastAuth(requests)).toMatchObject({ method: 'DELETE', url: root + team });
		expect(lastAuth(requests).qs).toEqual(qs);
	},
);

it('rejects unknown team operations and invalid JSON before submission', async () => {
	const { ctx, requests } = makeCtx({ ...params, teamBody: '[]' });
	await expect(executeTeam.call(ctx, 0, 'create')).rejects.toThrow('JSON object');
	await expect(executeTeam.call(ctx, 0, 'unknown')).rejects.toThrow('Unknown team operation');
	expect(requests).toHaveLength(0);
});
