import { Assinafy } from '../nodes/Assinafy/Assinafy.node';
import { makeCtx } from './helpers';

const root = '/accounts/acc_123/document-retention';
const state = { kept: true, deletes_on: null };
const hidden = { id: 'doc/1', name: null, hidden_on: '2026-12-01', erases_on: '2026-12-31' };

describe('Document Retention', () => {
	it.each([
		['getPeriod', 'GET', root, { period: null }],
		[
			'getDocument',
			'GET',
			'/documents/doc%2F1/retention',
			{ kept: false, deletes_on: '2026-12-25' },
		],
		['keep', 'PUT', '/documents/doc%2F1/retention/keep', state],
		['restore', 'PUT', root + '/hidden/doc%2F1/restore', state],
	] as const)(
		'%s preserves the response and sends no body',
		async (operation, method, path, response) => {
			const { ctx, requests } = makeCtx(
				{ resource: 'documentRetention', operation, documentId: 'doc/1' },
				{ response },
			);
			expect(await new Assinafy().execute.call(ctx)).toEqual([
				[{ json: response, pairedItem: { item: 0 } }],
			]);
			expect(requests).toEqual([
				{
					auth: true,
					options: expect.objectContaining({
						method,
						url: 'https://api.assinafy.com.br/v1' + path,
					}),
				},
			]);
			expect(requests[0].options.body).toBeUndefined();
		},
	);

	it.each(['off', 'P3M', 'P6M', 'P12M', 'P24M', 'P60M'])('sets %s explicitly', async (period) => {
		const body = { period: period === 'off' ? null : period };
		const { ctx, requests } = makeCtx(
			{ resource: 'documentRetention', operation: 'setPeriod', period },
			{ response: body },
		);
		expect(await new Assinafy().execute.call(ctx)).toEqual([
			[{ json: body, pairedItem: { item: 0 } }],
		]);
		expect(requests[0]).toMatchObject({
			auth: true,
			options: { method: 'PUT', url: 'https://api.assinafy.com.br/v1' + root, json: true, body },
		});
	});

	it('lists restorable documents with pagination and item pairing', async () => {
		const { ctx, requests } = makeCtx(
			{ resource: 'documentRetention', operation: 'listHidden', returnAll: true },
			{ response: [hidden] },
		);
		expect(await new Assinafy().execute.call(ctx)).toEqual([
			[{ json: hidden, pairedItem: { item: 0 } }],
		]);
		expect(requests[0].options).toMatchObject({
			method: 'GET',
			url: 'https://api.assinafy.com.br/v1' + root + '/hidden',
			qs: { page: 1, 'per-page': 50 },
		});
	});

	it.each([
		[{ operation: 'setPeriod' }, /retention period/i],
		[{ operation: 'setPeriod', period: 'P1M' }, /retention period/i],
		[{ operation: 'restore', documentId: ' ' }, /Hidden Document ID/],
		[{ operation: 'listHidden', authentication: 'oAuth2' }, /owner API key/],
		[{ operation: 'delete' }, /Unknown/],
	] as const)('rejects %j without sending a request', async (params, error) => {
		const { ctx, requests } = makeCtx({ resource: 'documentRetention', ...params });
		await expect(new Assinafy().execute.call(ctx)).rejects.toThrow(error);
		expect(requests).toHaveLength(0);
	});
});
