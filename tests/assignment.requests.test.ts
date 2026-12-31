/* eslint-disable @typescript-eslint/no-explicit-any */
import { executeAssignment } from '../nodes/Assinafy/resources/assignment';
import { makeCtx, lastAuth, lastPublic } from './helpers';

const BASE = 'https://api.assinafy.com.br/v1';

describe('assignment request construction', () => {
	it('creates a virtual assignment with signer refs', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			method: 'virtual',
			signers: {
				signer: [
					{ id: 'sig_1', verification_method: 'Email', notification_methods: ['Email'], step: 0 },
				],
			},
			additionalFields: { message: 'Please sign' },
		});
		await executeAssignment.call(ctx as any, 0, 'create');
		const req = lastAuth(requests);
		expect(req.method).toBe('POST');
		expect(req.url).toBe(`${BASE}/documents/doc_1/assignments`);
		expect(req.body).toEqual({
			method: 'virtual',
			signers: [{ id: 'sig_1', verification_method: 'Email', notification_methods: ['Email'] }],
			message: 'Please sign',
		});
	});

	it('lets Assinafy infer WhatsApp notification from verification method', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			signers: {
				signer: [{ id: 'sig_1', verification_method: 'Whatsapp', notification_methods: [] }],
			},
		});
		await executeAssignment.call(ctx as any, 0, 'create');
		expect(lastAuth(requests).body.signers).toEqual([
			{ id: 'sig_1', verification_method: 'Whatsapp' },
		]);
	});

	it('creates a collect assignment with entries JSON', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			method: 'collect',
			signers: { signer: [{ id: 'sig_1' }] },
			additionalFields: {},
			entries: '[{"page_id":"p1","fields":[{"signer_id":"sig_1","field_id":"f1"}]}]',
		});
		await executeAssignment.call(ctx as any, 0, 'create');
		const req = lastAuth(requests);
		expect(req.body.method).toBe('collect');
		expect(req.body.entries).toEqual([
			{ page_id: 'p1', fields: [{ signer_id: 'sig_1', field_id: 'f1' }] },
		]);
	});

	it('estimates cost allowing signers without ids', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			method: 'virtual',
			signers: { signer: [{ verification_method: 'Email' }] },
			additionalFields: {},
		});
		await executeAssignment.call(ctx as any, 0, 'estimateCost');
		const req = lastAuth(requests);
		expect(req.url).toBe(`${BASE}/documents/doc_1/assignments/estimate-cost`);
		expect(req.body.signers).toEqual([{ verification_method: 'Email' }]);
	});

	it('estimates Digital Certificate verification cost', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			method: 'virtual',
			signers: { signer: [{ verification_method: 'DigitalCertificate' }] },
		});
		await executeAssignment.call(ctx as any, 0, 'estimateCost');
		expect(lastAuth(requests).body.signers).toEqual([
			{ verification_method: 'DigitalCertificate' },
		]);
	});

	it('creates a standalone Digital Certificate signing step', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			method: 'virtual',
			signers: {
				signer: [
					{
						id: 'sig_1',
						verification_method: 'DigitalCertificate',
						notification_methods: ['Email'],
						step: 1,
					},
				],
			},
		});
		await executeAssignment.call(ctx as any, 0, 'create');
		expect(lastAuth(requests).body.signers).toEqual([
			{
				id: 'sig_1',
				verification_method: 'DigitalCertificate',
				notification_methods: ['Email'],
				step: 1,
			},
		]);
	});

	it.each(['create', 'estimateCost'])(
		'rejects Digital Certificate for a collect assignment during %s',
		async (operation) => {
			const { ctx, requests } = makeCtx({
				documentId: 'doc_1',
				method: 'collect',
				signers: {
					signer: [{ id: 'sig_1', verification_method: 'DigitalCertificate' }],
				},
				entries: '[{"page_id":"p1","fields":[]}]',
			});
			await expect(executeAssignment.call(ctx as any, 0, operation)).rejects.toThrow(
				'ASSINAFY_DIGITAL_CERTIFICATE_REQUIRES_VIRTUAL',
			);
			expect(requests).toHaveLength(0);
		},
	);

	it('rejects two notification methods for one signer before making a request', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			signers: { signer: [{ id: 'sig_1', notification_methods: ['Email', 'Whatsapp'] }] },
		});
		await expect(executeAssignment.call(ctx as any, 0, 'create')).rejects.toThrow(
			'at most one Notification Method',
		);
		expect(requests).toHaveLength(0);
	});

	it('rejects a Digital Certificate signer sharing a signing step', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			method: 'virtual',
			signers: {
				signer: [
					{ id: 'sig_1', verification_method: 'DigitalCertificate', step: 1 },
					{ id: 'sig_2', verification_method: 'Email', step: 1 },
				],
			},
		});
		await expect(executeAssignment.call(ctx as any, 0, 'create')).rejects.toThrow(
			'must be alone in their signing step',
		);
		expect(requests).toHaveLength(0);
	});

	it('includes signer IDs and steps in cost estimates', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			method: 'virtual',
			signers: {
				signer: [
					{
						id: 'sig_1',
						verification_method: 'Whatsapp',
						notification_methods: ['Whatsapp'],
						step: 1,
					},
				],
			},
		});
		await executeAssignment.call(ctx as any, 0, 'estimateCost');
		expect(lastAuth(requests).body).toEqual({
			method: 'virtual',
			signers: [
				{
					id: 'sig_1',
					step: 1,
					verification_method: 'Whatsapp',
					notification_methods: ['Whatsapp'],
				},
			],
		});
	});

	it('requires a signer row to estimate a collect assignment', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			method: 'collect',
			signers: {},
			entries: '[{"page_id":"p1","fields":[]}]',
		});
		await expect(executeAssignment.call(ctx, 0, 'estimateCost')).rejects.toThrow(
			'At least one signer is required',
		);
		expect(requests).toHaveLength(0);
	});

	it('creates a collect assignment that infers signers from entries', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			method: 'collect',
			signers: {},
			entries: '[{"page_id":"p1","fields":[]}]',
		});
		await executeAssignment.call(ctx as any, 0, 'create');
		expect(lastAuth(requests).body).toEqual({
			method: 'collect',
			entries: [{ page_id: 'p1', fields: [] }],
		});
	});

	it('estimates a collect assignment without field placements', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			method: 'collect',
			signers: { signer: [{ id: 's' }] },
			entries: '[]',
		});
		await executeAssignment.call(ctx, 0, 'estimateCost');
		expect(lastAuth(requests).body).toEqual({ method: 'collect', signers: [{ id: 's' }] });
	});

	it('resets the expiration date', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			assignmentId: 'asg_1',
			expiresAt: '2027-01-01T00:00:00Z',
		});
		await executeAssignment.call(ctx as any, 0, 'resetExpiration');
		const req = lastAuth(requests);
		expect(req.method).toBe('PUT');
		expect(req.url).toBe(`${BASE}/documents/doc_1/assignments/asg_1/reset-expiration`);
		expect(req.body).toEqual({ expires_at: '2027-01-01T00:00:00Z' });
	});

	it('rejects a blank expiration date before making a request', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			assignmentId: 'asg_1',
			expiresAt: '   ',
		});
		await expect(executeAssignment.call(ctx as any, 0, 'resetExpiration')).rejects.toThrow(
			'Expires At is required',
		);
		expect(requests).toHaveLength(0);
	});

	it('clears the expiration by sending a JSON null', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			assignmentId: 'asg_1',
			clearExpiration: true,
			expiresAt: '2027-01-01T00:00:00Z',
		});
		await executeAssignment.call(ctx as any, 0, 'resetExpiration');
		const req = lastAuth(requests);
		expect(req.body).toEqual({ expires_at: null });
		expect(JSON.stringify(req.body)).toBe('{"expires_at":null}');
	});

	it('rejects a decline reason over 2000 characters', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			assignmentId: 'asg_1',
			signerAccessCode: 'code123',
			declineReason: 'x'.repeat(2001),
		});
		await expect(executeAssignment.call(ctx as any, 0, 'decline')).rejects.toThrow(
			'at most 2000 characters',
		);
		expect(requests).toHaveLength(0);
	});

	it('resends a notification to a signer', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			assignmentId: 'asg_1',
			signerId: 'sig_1',
		});
		await executeAssignment.call(ctx as any, 0, 'resendNotification');
		const req = lastAuth(requests);
		expect(req.method).toBe('PUT');
		expect(req.url).toBe(`${BASE}/documents/doc_1/assignments/asg_1/signers/sig_1/resend`);
	});

	it('estimates resend cost', async () => {
		const estimate = {
			total: 0.45,
			breakdown: [
				{ code: 'NotificationWhatsappResend', name: 'Whatsapp Notification Resend', cost: 0.45 },
			],
			credit_balance: 10,
			has_sufficient_credits: true,
		};
		const { ctx, requests } = makeCtx(
			{
				documentId: 'doc_1',
				assignmentId: 'asg_1',
				signerId: 'sig_1',
			},
			{ response: estimate },
		);
		await expect(executeAssignment.call(ctx as any, 0, 'estimateResendCost')).resolves.toEqual({
			json: estimate,
		});
		expect(lastAuth(requests).url).toBe(
			`${BASE}/documents/doc_1/assignments/asg_1/signers/sig_1/estimate-resend-cost`,
		);
	});

	it('lists whatsapp notifications', async () => {
		const { ctx, requests } = makeCtx(
			{ documentId: 'doc_1', assignmentId: 'asg_1' },
			{ response: [] },
		);
		await executeAssignment.call(ctx as any, 0, 'listWhatsapp');
		expect(lastAuth(requests).url).toBe(
			`${BASE}/documents/doc_1/assignments/asg_1/whatsapp-notifications`,
		);
	});

	it('lists assignments with the required live account context', async () => {
		const { ctx, requests } = makeCtx(
			{ returnAll: false, limit: 25 },
			{ response: [{ id: 'asg_1' }] },
		);
		const result = (await executeAssignment.call(ctx as any, 0, 'list')) as any[];
		const req = lastAuth(requests);
		expect(req.method).toBe('GET');
		expect(req.url).toBe(`${BASE}/assignments`);
		expect(req.qs).toEqual({ accountId: 'acc_123', 'per-page': 25 });
		expect(result[0].json).toEqual({ id: 'asg_1' });
	});

	it('forwards the assignment sort order', async () => {
		const { ctx, requests } = makeCtx({ sort: '-expires_at', limit: 10 }, { response: [] });
		await executeAssignment.call(ctx, 0, 'list');
		expect(lastAuth(requests).qs).toEqual({
			accountId: 'acc_123',
			sort: '-expires_at',
			'per-page': 10,
		});
	});

	it('reads the sign page with the access code (no auth)', async () => {
		const { ctx, requests } = makeCtx({ signerAccessCode: 'code123' });
		await executeAssignment.call(ctx as any, 0, 'getSignPage');
		const req = lastPublic(requests);
		expect(req.method).toBe('GET');
		expect(req.url).toBe(`${BASE}/sign`);
		expect(req.qs).toEqual({ 'signer-access-code': 'code123' });
	});

	it('can accept terms while reading the sign page', async () => {
		const { ctx, requests } = makeCtx({
			signerAccessCode: 'code123',
			hasAcceptedTerms: true,
		});
		await executeAssignment.call(ctx as any, 0, 'getSignPage');
		expect(lastPublic(requests).qs).toEqual({
			'signer-access-code': 'code123',
			has_accepted_terms: true,
		});
	});

	it('signs an assignment with a raw items array (no auth)', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			assignmentId: 'asg_1',
			signerAccessCode: 'code123',
			signItems: '[{"itemId":"i1","fieldId":"f1","pageId":"p1","value":"X"}]',
		});
		await executeAssignment.call(ctx as any, 0, 'sign');
		const req = lastPublic(requests);
		expect(req.method).toBe('POST');
		expect(req.url).toBe(`${BASE}/documents/doc_1/assignments/asg_1`);
		expect(req.qs).toEqual({ 'signer-access-code': 'code123' });
		expect(req.body).toEqual([{ itemId: 'i1', fieldId: 'f1', pageId: 'p1', value: 'X' }]);
	});

	it('signs a virtual assignment with an empty items array', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			assignmentId: 'asg_1',
			signerAccessCode: 'code123',
			signItems: '[]',
		});
		await executeAssignment.call(ctx as any, 0, 'sign');
		expect(lastPublic(requests).body).toEqual(Buffer.from('[]'));
		expect(lastPublic(requests).headers).toMatchObject({ 'Content-Type': 'application/json' });
	});

	it('rejects a non-array sign payload before making a request', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			assignmentId: 'asg_1',
			signerAccessCode: 'code123',
			signItems: '{}',
		});
		await expect(executeAssignment.call(ctx as any, 0, 'sign')).rejects.toThrow(
			'Items must be a JSON array',
		);
		expect(requests).toHaveLength(0);
	});

	it('declines an assignment via reject (no auth)', async () => {
		const { ctx, requests } = makeCtx(
			{
				documentId: 'doc_1',
				assignmentId: 'asg_1',
				signerAccessCode: 'code123',
				declineReason: 'No thanks',
			},
			{ response: [] },
		);
		const result = (await executeAssignment.call(ctx as any, 0, 'decline')) as any;
		const req = lastPublic(requests);
		expect(req.method).toBe('PUT');
		expect(req.url).toBe(`${BASE}/documents/doc_1/assignments/asg_1/reject`);
		expect(req.body).toEqual({ decline_reason: 'No thanks' });
		expect(result.json).toEqual({ data: [] });
	});

	it('rejects a blank decline reason before making a request', async () => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc_1',
			assignmentId: 'asg_1',
			signerAccessCode: 'code123',
			declineReason: '   ',
		});
		await expect(executeAssignment.call(ctx as any, 0, 'decline')).rejects.toThrow(
			'Decline Reason is required',
		);
		expect(requests).toHaveLength(0);
	});

	it.each([
		['getSignPage', { signerAccessCode: '' }],
		[
			'sign',
			{
				documentId: 'doc_1',
				assignmentId: 'asg_1',
				signerAccessCode: '   ',
				signItems: '[{"itemId":"i1"}]',
			},
		],
		[
			'decline',
			{
				documentId: 'doc_1',
				assignmentId: 'asg_1',
				signerAccessCode: '',
				declineReason: 'No thanks',
			},
		],
	])('rejects a blank access code for %s', async (operation, params) => {
		const { ctx, requests } = makeCtx(params);
		await expect(executeAssignment.call(ctx as any, 0, operation)).rejects.toThrow(
			'Signer Access Code is required',
		);
		expect(requests).toHaveLength(0);
	});

	it('no longer exposes the removed cancel operation', async () => {
		const { ctx } = makeCtx({ documentId: 'doc_1' });
		await expect(executeAssignment.call(ctx as any, 0, 'cancel')).rejects.toThrow(
			'Unknown assignment operation: cancel',
		);
	});
});

it('infers collect signers from placements and maps the saved copy receiver field on creation', async () => {
	const entries = [
		{
			page_id: 'p',
			fields: [
				{
					signer_id: 's',
					field_id: 'f',
					display_settings: { left: 1, top: 2, width: 50, height: 25, fontSize: 10 },
				},
			],
		},
	];
	const { ctx, requests } = makeCtx({
		documentId: 'doc',
		method: 'collect',
		entries,
		additionalFields: {
			copy_receivers: ['cc'],
			reminder: 'weekly',
			expires_at: 0,
			max_total_credits: 0,
		},
	});
	await executeAssignment.call(ctx, 0, 'create');
	expect(lastAuth(requests).body).toEqual({
		method: 'collect',
		entries,
		copy_receiver_ids: ['cc'],
		reminder: 'weekly',
		expires_at: 0,
		max_total_credits: 0,
	});
});

it.each([
	['Email', 'Email'],
	['Whatsapp', 'Whatsapp'],
	['DigitalCertificate', 'Email'],
	['DigitalCertificate', 'Whatsapp'],
	['IdDocumentFaceMatchBasic', 'Email'],
	['IdDocumentFaceMatchBasic', 'Whatsapp'],
])('estimates and creates %s with %s notification', async (verification_method, channel) => {
	const signer = [{ id: 's', verification_method, notification_methods: [channel] }];
	const { ctx, requests } = makeCtx({ documentId: 'doc', signers: { signer } });
	for (const operation of ['estimateCost', 'create']) {
		await executeAssignment.call(ctx, 0, operation);
		expect(lastAuth(requests).body).toEqual({ method: 'virtual', signers: signer });
	}
});

it.each(['create', 'estimateCost'])('checks notification pairings for %s', async (operation) => {
	for (const [verification_method, notification_methods] of [
		['Email', ['Whatsapp']],
		['Whatsapp', ['Email']],
		['DigitalCertificate', ['Email', 'Whatsapp']],
	]) {
		const { ctx, requests } = makeCtx({
			documentId: 'doc',
			signers: { signer: [{ id: 's', verification_method, notification_methods }] },
		});
		await expect(executeAssignment.call(ctx, 0, operation)).rejects.toThrow(/notification/i);
		expect(requests).toHaveLength(0);
	}
});

it.each(['IdDocumentFaceMatchBasic', 'DigitalCertificate'])(
	'rejects embedded %s before sending',
	async (verification_method) => {
		const { ctx, requests } = makeCtx({
			documentId: 'doc',
			signers: { signer: [{ id: 's', verification_method, embedded: true }] },
		});
		await expect(executeAssignment.call(ctx, 0, 'create')).rejects.toThrow('Embedded signing');
		expect(requests).toHaveLength(0);
	},
);

it('allows a single certificate signer acting in two capacities in the same step', async () => {
	const signer = ['Sign', 'Witness'].map((sign_as) => ({
		id: 's',
		sign_as,
		verification_method: 'DigitalCertificate',
		step: 1,
	}));
	const { ctx, requests } = makeCtx({ documentId: 'd', signers: { signer } });
	await executeAssignment.call(ctx, 0, 'estimateCost');
	expect(lastAuth(requests).body.signers).toEqual(signer);
});

describe('approval, handoff and replacement', () => {
	const transfer = { document_ids: ['doc/a', 'doc/b'], reason: 'Recipient changed' };
	const handoff = { ...transfer, full_name: 'New Recipient', email: 'recipient@example.com' };
	const replacement = { ...transfer, signer_id: 'new/id', max_total_credits: 0 };
	const ids = { documentId: 'doc/a', signerId: 'old/id' };

	it.each(['create', 'estimateCost'])(
		'sends the same approval settings on %s',
		async (operation) => {
			const approvers = [{ id: 'a' }, { id: 'b', verification_method: 'Whatsapp' }];
			const { ctx, requests } = makeCtx({
				...ids,
				signers: { signer: [{ id: 'signer' }] },
				workflowOptions: { approvers: JSON.stringify(approvers), allow_handoff: false },
			});
			await executeAssignment.call(ctx, 0, operation);
			expect(lastAuth(requests).body).toEqual({
				method: 'virtual',
				signers: [{ id: 'signer' }],
				approvers,
				allow_handoff: false,
			});
		},
	);

	it.each(['create', 'estimateCost'])('sends signer privacy on %s', async (operation) => {
		const signerPrivacy = { hide_signers: true, hide_signer_count: false };
		const { ctx, requests } = makeCtx({
			...ids,
			signers: { signer: [{ id: 'signer' }] },
			signerPrivacy,
		});
		await executeAssignment.call(ctx, 0, operation);
		expect(lastAuth(requests).body).toEqual({
			method: 'virtual',
			signers: [{ id: 'signer' }],
			...signerPrivacy,
		});
	});

	it('keeps the name and required flag a collect field has on this document', async () => {
		const entries = [
			{
				page_id: 'p',
				fields: [{ signer_id: 's', field_id: 'f', field_name: 'Role', field_required: false }],
			},
		];
		const { ctx, requests } = makeCtx({
			...ids,
			method: 'collect',
			entries: JSON.stringify(entries),
		});
		await executeAssignment.call(ctx, 0, 'create');
		expect(lastAuth(requests).body).toEqual({ method: 'collect', entries });
	});

	it.each([
		{ approvers: {} },
		{ approvers: [null] },
		{ approvers: [{ id: ' ' }] },
		{ approvers: [{ id: 'a', verification_method: 'DigitalCertificate' }] },
	])('rejects invalid approvers %j before sending', async (workflowOptions) => {
		const { ctx, requests } = makeCtx({
			...ids,
			signers: { signer: [{ id: 'signer' }] },
			workflowOptions,
		});
		await expect(executeAssignment.call(ctx, 0, 'create')).rejects.toThrow('Approvers');
		expect(requests).toHaveLength(0);
	});

	it.each([
		['getWorkflow', 'GET', 'workflow', {}, undefined],
		['handoff', 'POST', 'handoff', { transferBody: JSON.stringify(handoff) }, handoff],
		['approve', 'POST', 'approve', { scrolledToEnd: true }, { scrolled_to_end: true }],
		['approve', 'POST', 'approve', { scrolledToEnd: 'true' }, undefined],
	] as const)(
		'uses only the participant code for %s',
		async (operation, method, path, params, body) => {
			const response = { role: 'approver', handoff: null };
			const { ctx, requests } = makeCtx(
				{ ...params, signerAccessCode: ' code ', authentication: 'oAuth2' },
				{ response },
			);
			expect(await executeAssignment.call(ctx, 0, operation)).toEqual({ json: response });
			expect(requests).toHaveLength(1);
			expect(lastPublic(requests)).toMatchObject({
				method,
				url: BASE + '/signers/' + path,
				qs: { 'signer-access-code': 'code' },
			});
			expect(lastPublic(requests).body).toEqual(body);
		},
	);

	it.each(['approve', 'getWorkflow', 'handoff'])(
		'requires the participant code for %s',
		async (operation) => {
			const { ctx, requests } = makeCtx({ signerAccessCode: ' ', transferBody: handoff });
			await expect(executeAssignment.call(ctx, 0, operation)).rejects.toThrow('Signer Access Code');
			expect(requests).toHaveLength(0);
		},
	);

	it.each(['previewReplacement', 'replaceSigner'])(
		'uses the sender credential for %s',
		async (operation) => {
			const { ctx, requests } = makeCtx({
				...ids,
				transferBody: replacement,
				signerAccessCode: 'unused',
			});
			await executeAssignment.call(ctx, 0, operation);
			const req = lastAuth(requests);
			expect(req.url).toBe(BASE + '/documents/doc%2Fa/signers/old%2Fid/replacement');
			expect(req.method).toBe(operation === 'previewReplacement' ? 'GET' : 'POST');
			expect(req.qs).toBeUndefined();
			expect(req.body).toEqual(operation === 'previewReplacement' ? undefined : replacement);
			const oauth = makeCtx({ ...ids, authentication: 'oAuth2', transferBody: replacement });
			await expect(executeAssignment.call(oauth.ctx, 0, operation)).rejects.toThrow('API Key');
			expect(oauth.requests).toHaveLength(0);
		},
	);

	it.each([
		['handoff', { ...handoff, document_ids: [] }],
		['handoff', { ...handoff, document_ids: [' '] }],
		['handoff', { ...handoff, full_name: '' }],
		['replaceSigner', { ...replacement, signer_id: undefined }],
		['replaceSigner', { ...replacement, reason: '😀'.repeat(256) }],
		['replaceSigner', { ...replacement, reason: ' ' }],
	] as const)('requires complete transfer details on %s', async (operation, transferBody) => {
		const { ctx, requests } = makeCtx({ ...ids, transferBody, signerAccessCode: 'code' });
		await expect(executeAssignment.call(ctx, 0, operation)).rejects.toThrow();
		expect(requests).toHaveLength(0);
	});
});

it.each([true, false, null])('creates with require_signature_image %j', async (value) => {
	const { ctx, requests } = makeCtx({
		documentId: 'd',
		signers: { signer: [{ id: 's' }] },
		additionalFields: { require_signature_image: value },
	});
	await executeAssignment.call(ctx, 0, 'create');
	expect(lastAuth(requests).body).toEqual({
		method: 'virtual',
		signers: [{ id: 's' }],
		require_signature_image: value,
	});
});

it('sends an idempotency key only when creating', async () => {
	const { ctx, requests } = makeCtx({
		documentId: 'd',
		signers: { signer: [{ id: 's' }] },
		idempotencyKey: 'send-1',
		additionalFields: { require_signature_image: true },
	});
	await executeAssignment.call(ctx, 0, 'create');
	expect(lastAuth(requests).headers['Idempotency-Key']).toBe('send-1');
	await executeAssignment.call(ctx, 0, 'estimateCost');
	expect(lastAuth(requests).headers).not.toHaveProperty('Idempotency-Key');
	expect(lastAuth(requests).body).not.toHaveProperty('require_signature_image');
});

it('omits an empty expiration and sends a step expression as a number', async () => {
	const { ctx, requests } = makeCtx({
		documentId: 'doc',
		signers: { signer: [{ id: 's', step: '1' }] },
		additionalFields: { expires_at: '' },
	});
	await executeAssignment.call(ctx, 0, 'create');
	expect(lastAuth(requests).body).toEqual({ method: 'virtual', signers: [{ id: 's', step: 1 }] });
});
