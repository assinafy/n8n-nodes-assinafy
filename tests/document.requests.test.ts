/* eslint-disable @typescript-eslint/no-explicit-any */
import { executeDocument } from '../nodes/Assinafy/resources/document';
import { makeCtx, lastAuth, lastPublic } from './helpers';

const BASE = 'https://api.assinafy.com.br/v1';

describe('document request construction', () => {
	it('uploads a PDF as multipart to the account documents endpoint', async () => {
		const { ctx, requests } = makeCtx(
			{ binaryPropertyName: 'data', fileName: 'contract.pdf', additionalFields: {} },
			{ binaryMeta: { fileName: 'contract.pdf', mimeType: 'application/pdf' } },
		);
		await executeDocument.call(ctx as any, 0, 'upload');
		const req = lastAuth(requests);
		expect(req.method).toBe('POST');
		expect(req.url).toBe(`${BASE}/accounts/acc_123/documents`);
		expect(req.body).toBeInstanceOf(FormData);
		const entries = [...(req.body as FormData).entries()];
		expect(entries.map(([name]) => name)).toEqual(['file']);
		expect((entries[0][1] as { name: string }).name).toBe('contract.pdf');
	});

	it('rejects a non-PDF upload', async () => {
		const { ctx } = makeCtx(
			{ binaryPropertyName: 'data', fileName: 'note.txt', additionalFields: {} },
			{ binaryMeta: { fileName: 'note.txt', mimeType: 'text/plain' } },
		);
		await expect(executeDocument.call(ctx as any, 0, 'upload')).rejects.toThrow(
			'Only PDF, DOC, DOCX and ODT files are supported',
		);
	});

	it('rejects a PDF filename whose content is not a PDF', async () => {
		const { ctx, requests } = makeCtx(
			{ binaryPropertyName: 'data', fileName: 'spoofed.pdf', additionalFields: {} },
			{
				binaryMeta: { fileName: 'spoofed.pdf', mimeType: 'application/pdf' },
				binaryBuffer: Buffer.from('not a pdf'),
			},
		);
		await expect(executeDocument.call(ctx as any, 0, 'upload')).rejects.toThrow(
			'content does not match',
		);
		expect(requests).toHaveLength(0);
	});

	it('gets a document by id', async () => {
		const { ctx, requests } = makeCtx({ documentId: 'doc_123' });
		await executeDocument.call(ctx as any, 0, 'get');
		const req = lastAuth(requests);
		expect(req.method).toBe('GET');
		expect(req.url).toBe(`${BASE}/documents/doc_123`);
	});

	it('cancels a document without a request body', async () => {
		const { ctx, requests } = makeCtx({ documentId: 'doc/id' });
		await executeDocument.call(ctx as any, 0, 'cancel');
		const request = lastAuth(requests);
		expect(request).toMatchObject({
			method: 'PUT',
			url: `${BASE}/documents/doc%2Fid/cancel`,
		});
		expect(request).not.toHaveProperty('body');
	});

	it('renames a document via PATCH', async () => {
		const { ctx, requests } = makeCtx({ documentId: 'doc_123', newName: 'signed.pdf' });
		await executeDocument.call(ctx as any, 0, 'rename');
		const req = lastAuth(requests);
		expect(req.method).toBe('PATCH');
		expect(req.url).toBe(`${BASE}/documents/doc_123`);
		expect(req.body).toEqual({ name: 'signed.pdf' });
	});

	it('rejects a rename with an empty new name', async () => {
		const { ctx } = makeCtx({ documentId: 'doc_123', newName: '  ' });
		await expect(executeDocument.call(ctx as any, 0, 'rename')).rejects.toThrow(
			'New Name is required',
		);
	});

	it('searches documents via the lightweight search endpoint', async () => {
		const { ctx, requests } = makeCtx(
			{
				returnAll: false,
				limit: 15,
				searchFilters: {
					search: 'contract',
					status: 'metadata_ready',
					sort: 'name',
					expand: 'awaiting_certification',
				},
			},
			{ response: [{ id: 'doc_1', awaiting_certification: false }] },
		);
		expect(await executeDocument.call(ctx, 0, 'search')).toEqual([
			{ json: { id: 'doc_1', awaiting_certification: false } },
		]);
		const req = lastAuth(requests);
		expect(req.method).toBe('GET');
		expect(req.url).toBe(`${BASE}/accounts/acc_123/documents/search`);
		expect(req.qs).toEqual({
			search: 'contract',
			status: 'metadata_ready',
			sort: 'name',
			expand: 'awaiting_certification',
			'per-page': 15,
		});
	});

	it('deletes a document by id', async () => {
		const { ctx, requests } = makeCtx({ documentId: 'doc_123' });
		const result = (await executeDocument.call(ctx as any, 0, 'delete')) as any;
		expect(lastAuth(requests).method).toBe('DELETE');
		expect(lastAuth(requests).url).toBe(`${BASE}/documents/doc_123`);
		expect(result.json).toEqual({ deleted: true, documentId: 'doc_123' });
	});

	it('downloads the certificated artifact as binary (authenticated)', async () => {
		const { ctx, requests } = makeCtx(
			{ documentId: 'doc_123', artifact: 'certificated', binaryOutputProperty: 'data' },
			{ binaryBuffer: Buffer.from('PDF'), headers: { 'content-type': 'application/pdf' } },
		);
		const result = (await executeDocument.call(ctx as any, 0, 'download')) as any;
		const req = lastAuth(requests);
		expect(req.method).toBe('GET');
		expect(req.url).toBe(`${BASE}/documents/doc_123/download/certificated`);
		expect(req.encoding).toBe('arraybuffer');
		expect(result.binary.data).toBeDefined();
	});

	it('downloads the PAdES digital-certificate artifact', async () => {
		const { ctx, requests } = makeCtx(
			{ documentId: 'doc_123', artifact: 'pades', binaryOutputProperty: 'data' },
			{ binaryBuffer: Buffer.from('PDF'), headers: { 'content-type': 'application/pdf' } },
		);
		const result = (await executeDocument.call(ctx as any, 0, 'download')) as any;
		expect(lastAuth(requests).url).toBe(`${BASE}/documents/doc_123/download/pades`);
		expect(result.json.fileName).toBe('doc_123-pades.pdf');
	});

	it('downloads a page image', async () => {
		const { ctx, requests } = makeCtx(
			{ documentId: 'doc_123', pageId: 'pg_1', binaryOutputProperty: 'data' },
			{ binaryBuffer: Buffer.from('JPG'), headers: { 'content-type': 'image/jpeg' } },
		);
		await executeDocument.call(ctx as any, 0, 'downloadPage');
		expect(lastAuth(requests).url).toBe(`${BASE}/documents/doc_123/pages/pg_1/download`);
	});

	it('downloads a document thumbnail', async () => {
		const { ctx, requests } = makeCtx(
			{ documentId: 'doc_123', binaryOutputProperty: 'thumbnail' },
			{ binaryBuffer: Buffer.from('JPEG'), headers: { 'content-type': 'image/jpeg' } },
		);
		const result = (await executeDocument.call(ctx as any, 0, 'downloadThumbnail')) as any;
		expect(lastAuth(requests).url).toBe(`${BASE}/documents/doc_123/thumbnail`);
		expect(result.binary.thumbnail).toBeDefined();
	});

	it('gets document activities', async () => {
		const { ctx, requests } = makeCtx(
			{ documentId: 'doc_123' },
			{ response: [{ event: 'document_created' }] },
		);
		const result = (await executeDocument.call(ctx as any, 0, 'getActivities')) as any;
		expect(lastAuth(requests).url).toBe(`${BASE}/documents/doc_123/activities`);
		expect(result.json.activities).toEqual([{ event: 'document_created' }]);
	});

	it('loads every activity page and preserves the requested sort order', async () => {
		const { ctx, httpRequestWithAuthentication } = makeCtx({ documentId: 'doc_123', sort: 'id' });
		httpRequestWithAuthentication.mockImplementation(async (_type, options) => ({
			body: { status: 200, data: [{ id: options.qs.page, event: 'signature_requested' }] },
			headers: { 'X-Pagination-Page-Count': '2' },
		}));
		await expect(executeDocument.call(ctx, 0, 'getActivities')).resolves.toEqual({
			json: {
				documentId: 'doc_123',
				activities: [
					{ id: 1, event: 'signature_requested' },
					{ id: 2, event: 'signature_requested' },
				],
			},
		});
		expect(httpRequestWithAuthentication).toHaveBeenCalledTimes(2);
		expect(httpRequestWithAuthentication).toHaveBeenLastCalledWith(
			'assinafyApi',
			expect.objectContaining({
				qs: { sort: 'id', page: 2, 'per-page': 50 },
			}),
		);
	});

	it('waits until the document is already ready', async () => {
		const { ctx, requests } = makeCtx(
			{ documentId: 'doc_123', maxWaitMs: 1000, pollIntervalMs: 250 },
			{ response: { id: 'doc_123', status: 'metadata_ready' } },
		);
		const result = (await executeDocument.call(ctx as any, 0, 'waitUntilReady')) as any;
		expect(lastAuth(requests).url).toBe(`${BASE}/documents/doc_123`);
		expect(result.json.status).toBe('metadata_ready');
	});

	it('does not sleep past the configured maximum wait', async () => {
		jest.useFakeTimers();
		try {
			const { ctx, requests } = makeCtx(
				{ documentId: 'doc_123', maxWaitMs: 20, pollIntervalMs: 1000 },
				{ response: { id: 'doc_123', status: 'metadata_processing' } },
			);
			const assertion = expect(
				executeDocument.call(ctx as any, 0, 'waitUntilReady'),
			).rejects.toThrow('Timed out after 20ms');

			await jest.advanceTimersByTimeAsync(20);
			await assertion;
			expect(requests).toHaveLength(1);
		} finally {
			jest.useRealTimers();
		}
	});

	it.each([
		[{ maxWaitMs: 0, pollIntervalMs: 100 }, 'Max Wait must be a positive number'],
		[{ maxWaitMs: 100, pollIntervalMs: 0 }, 'Poll Interval must be a positive number'],
	])('rejects invalid wait timing before making a request', async (timing, message) => {
		const { ctx, requests } = makeCtx({ documentId: 'doc_123', ...timing });
		await expect(executeDocument.call(ctx as any, 0, 'waitUntilReady')).rejects.toThrow(message);
		expect(requests).toHaveLength(0);
	});

	it('summarizes signing progress from assignment.summary', async () => {
		const { ctx } = makeCtx(
			{ documentId: 'doc_123' },
			{
				response: {
					status: 'pending_signature',
					assignment: { summary: { signer_count: 2, completed_count: 1 } },
				},
			},
		);
		const result = (await executeDocument.call(ctx as any, 0, 'getSigningProgress')) as any;
		expect(result.json).toMatchObject({
			available: true,
			signed: 1,
			total: 2,
			pending: 1,
			percentage: 50,
		});
	});

	it.each([null, {}, { summary: {} }, { signers: [{ id: 'signer_1' }] }])(
		'marks signing progress unavailable with incomplete assignment details: %j',
		async (assignment) => {
			const { ctx } = makeCtx(
				{ documentId: 'doc_123' },
				{ response: { status: 'pending_signature', assignment } },
			);
			const result = (await executeDocument.call(ctx as any, 0, 'getSigningProgress')) as any;
			expect(result.json).toMatchObject({
				available: false,
				signed: null,
				total: null,
				pending: null,
				percentage: null,
			});
		},
	);

	it('normalizes numeric signing-summary strings', async () => {
		const { ctx } = makeCtx(
			{ documentId: 'doc_123' },
			{
				response: {
					status: 'pending_signature',
					assignment: { summary: { signer_count: '2', completed_count: '2' } },
				},
			},
		);
		const result = (await executeDocument.call(ctx as any, 0, 'getSigningProgress')) as any;
		expect(result.json).toMatchObject({ signed: 2, total: 2, pending: 0, percentage: 100 });
		expect(result.json.isFullySigned).toBe(true);
	});

	it.each([
		{ signer_count: 'many', completed_count: 1 },
		{ signer_count: true, completed_count: 1 },
		{ signer_count: 2, completed_count: -1 },
		{ signer_count: 1, completed_count: 2 },
	])('rejects invalid signing-summary counts: %j', async (summary) => {
		const { ctx } = makeCtx(
			{ documentId: 'doc_123' },
			{ response: { status: 'pending_signature', assignment: { summary } } },
		);
		await expect(executeDocument.call(ctx as any, 0, 'getSigningProgress')).rejects.toThrow(
			'Document signing summary contains invalid counts',
		);
	});

	it('creates a document from a template with signers', async () => {
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: { signer: [{ role_id: 'role_1', id: 'sig_1', step: 0 }] },
			additionalFields: { name: 'Contract' },
		});
		await executeDocument.call(ctx as any, 0, 'createFromTemplate');
		const req = lastAuth(requests);
		expect(req.method).toBe('POST');
		expect(req.url).toBe(`${BASE}/accounts/acc_123/templates/tpl_1/documents`);
		expect(req.body.signers).toEqual([{ role_id: 'role_1', id: 'sig_1' }]);
		expect(req.body.name).toBe('Contract');
	});

	it('creates or reuses an inline template signer by email', async () => {
		const signer = {
			role_id: 'role_1',
			email: ' signer@example.com ',
			name: 'Example Signer',
			whatsapp_phone_number: '+5511999990001',
		};
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: { signer: [signer] },
		});
		await executeDocument.call(ctx, 0, 'createFromTemplate');
		expect(lastAuth(requests).body.signers).toEqual([{ ...signer, email: 'signer@example.com' }]);
	});

	it('lets an existing signer ID take precedence over inline contact fields', async () => {
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: {
				signer: [
					{
						role_id: 'role_1',
						id: 'sig_1',
						email: 'invalid',
						name: 'Ignored',
						whatsapp_phone_number: 'ignored',
					},
				],
			},
		});
		await executeDocument.call(ctx, 0, 'createFromTemplate');
		expect(lastAuth(requests).body.signers).toEqual([{ role_id: 'role_1', id: 'sig_1' }]);
	});

	it('rejects an invalid inline template signer email', async () => {
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: { signer: [{ role_id: 'role_1', email: 'invalid' }] },
		});
		await expect(executeDocument.call(ctx, 0, 'createFromTemplate')).rejects.toThrow(
			'Invalid template signer email',
		);
		expect(requests).toHaveLength(0);
	});

	it('requires signer IDs when creating a document from a template', async () => {
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: { signer: [{ role_id: 'role_1' }] },
			additionalFields: {},
		});
		await expect(executeDocument.call(ctx as any, 0, 'createFromTemplate')).rejects.toThrow(
			'Each template signer requires a Signer ID',
		);
		expect(requests).toHaveLength(0);
	});

	it('requires Editor Fields to be a JSON array', async () => {
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: { signer: [{ role_id: 'role_1', id: 'sig_1' }] },
			additionalFields: { editor_fields: '{"field_id":"field_1","value":"not-an-array"}' },
		});

		await expect(executeDocument.call(ctx as any, 0, 'createFromTemplate')).rejects.toThrow(
			'Editor Fields must be a valid JSON array',
		);
		expect(requests).toHaveLength(0);
	});

	it('estimates cost from a template (signers may omit ids)', async () => {
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: { signer: [{ role_id: 'role_1' }] },
		});
		await executeDocument.call(ctx as any, 0, 'estimateCostFromTemplate');
		const req = lastAuth(requests);
		expect(req.url).toBe(`${BASE}/accounts/acc_123/templates/tpl_1/documents/estimate-cost`);
		expect(req.body.signers).toEqual([{ role_id: 'role_1' }]);
	});

	it.each(['createFromTemplate', 'estimateCostFromTemplate'])(
		'lets the API validate certificate eligibility for %s',
		async (operation) => {
			const { ctx, requests } = makeCtx(
				{
					templateId: 'tpl_1',
					templateSigners: {
						signer: [{ role_id: 'role_1', id: 'sig_1', verification_method: 'DigitalCertificate' }],
					},
				},
				{
					rejectWith: {
						httpCode: '400',
						message: 'Digital certificate requires a virtual assignment',
					},
				},
			);
			await expect(executeDocument.call(ctx, 0, operation)).rejects.toMatchObject({
				httpCode: '400',
				description: 'Digital certificate requires a virtual assignment',
			});
			expect(requests).toHaveLength(1);
			expect(lastAuth(requests).method).toBe('POST');
		},
	);

	it.each([0, 1])('accepts a certificate signer with a copy receiver (step %s)', async (step) => {
		const signers = [
			{ role_id: 'signer_role', id: 'sig_1', verification_method: 'DigitalCertificate', step },
			{ role_id: 'copy_role', id: 'sig_2', step: 0 },
		];
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: { signer: signers },
			additionalFields: {
				editor_fields: [{ field_id: 'editor_field', value: 'Prepared by Example' }],
			},
		});
		await executeDocument.call(ctx, 0, 'createFromTemplate');
		expect(requests).toHaveLength(1);
		expect(lastAuth(requests).body).toEqual({
			signers: [
				{
					role_id: 'signer_role',
					id: 'sig_1',
					verification_method: 'DigitalCertificate',
					...(step ? { step } : {}),
				},
				{ role_id: 'copy_role', id: 'sig_2' },
			],
			editor_fields: [{ field_id: 'editor_field', value: 'Prepared by Example' }],
		});
	});

	it('preserves invalid explicit template steps for API validation', async () => {
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: { signer: [{ role_id: 'role_1', id: 'sig_1', step: -1 }] },
		});
		await executeDocument.call(ctx, 0, 'createFromTemplate');
		expect(lastAuth(requests).body.signers[0].step).toBe(-1);
	});

	it('omits contact details but keeps the step and embedded flag in a template cost estimate', async () => {
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: {
				signer: [
					{
						role_id: 'role_1',
						id: 'sig_1',
						email: 'signer@example.com',
						name: 'Example Signer',
						whatsapp_phone_number: '+5511999990001',
						verification_method: 'Email',
						notification_methods: ['Email'],
						step: 4,
						embedded: false,
					},
				],
			},
		});
		await executeDocument.call(ctx as any, 0, 'estimateCostFromTemplate');
		expect(lastAuth(requests).body.signers).toEqual([
			{
				role_id: 'role_1',
				verification_method: 'Email',
				notification_methods: ['Email'],
				embedded: false,
				step: 4,
			},
		]);
	});

	it('does not apply signing notification restrictions to an optional copy receiver', async () => {
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: {
				signer: [
					{ role_id: 'signer_role', id: 'sig_1', notification_methods: ['Email'] },
					{ role_id: 'copy_role', id: 'sig_2', notification_methods: ['Email', 'Whatsapp'] },
				],
			},
		});
		await executeDocument.call(ctx, 0, 'createFromTemplate');
		expect(lastAuth(requests).body.signers[1].notification_methods).toEqual(['Email', 'Whatsapp']);
	});

	it('allows multiple notification methods when estimating template cost', async () => {
		const { ctx, requests } = makeCtx({
			templateId: 'tpl_1',
			templateSigners: {
				signer: [
					{
						role_id: 'role_1',
						notification_methods: ['Email', 'Whatsapp'],
					},
				],
			},
		});

		await executeDocument.call(ctx as any, 0, 'estimateCostFromTemplate');

		expect(lastAuth(requests).body.signers).toEqual([
			{ role_id: 'role_1', notification_methods: ['Email', 'Whatsapp'] },
		]);
	});

	it('verifies a document by hash without authentication', async () => {
		const verification = { hash: 'hash', agreement_code: 'EXAMPLE-AGREEMENT', is_valid: true };
		const { ctx, requests } = makeCtx(
			{ signatureHash: ' hash/123?value ' },
			{ response: verification },
		);
		await expect(executeDocument.call(ctx as any, 0, 'verify')).resolves.toEqual({
			json: verification,
		});
		const req = lastPublic(requests);
		expect(req.method).toBe('GET');
		expect(req.url).toBe(`${BASE}/documents/hash%2F123%3Fvalue/verify`);
	});

	it('reads public info without authentication', async () => {
		const { ctx, requests } = makeCtx({ publicDocumentId: 'doc_pub' });
		await executeDocument.call(ctx as any, 0, 'getPublicInfo');
		expect(lastPublic(requests).url).toBe(`${BASE}/public/documents/doc_pub`);
	});

	it('sends a public token via the public endpoint', async () => {
		const { ctx, requests } = makeCtx({
			publicDocumentId: 'doc_pub',
			recipient: ' user@example.com ',
			channel: 'email',
		});
		await executeDocument.call(ctx as any, 0, 'sendPublicToken');
		const req = lastPublic(requests);
		expect(req.method).toBe('PUT');
		expect(req.url).toBe(`${BASE}/public/documents/doc_pub/send-token`);
		expect(req.body).toEqual({ channel: 'email', recipient: 'user@example.com' });
	});

	it('rejects an invalid email-channel public token recipient', async () => {
		const { ctx, requests } = makeCtx({
			publicDocumentId: 'doc_pub',
			recipient: 'not-an-email',
			channel: 'email',
		});
		await expect(executeDocument.call(ctx as any, 0, 'sendPublicToken')).rejects.toThrow(
			'Recipient must be the signer email address',
		);
		expect(requests).toHaveLength(0);
	});

	it('rejects a saved WhatsApp public token channel before calling the API', async () => {
		const { ctx, requests } = makeCtx({
			publicDocumentId: 'doc_pub',
			recipient: '+5511999990001',
			channel: 'whatsapp',
		});
		await expect(executeDocument.call(ctx as any, 0, 'sendPublicToken')).rejects.toThrow(
			'supports only the Email channel (got "whatsapp")',
		);
		expect(requests).toHaveLength(0);
	});

	it('defaults a missing public token channel to email', async () => {
		const { ctx, requests } = makeCtx({ publicDocumentId: 'doc_pub', recipient: 'a@example.com' });
		await executeDocument.call(ctx as any, 0, 'sendPublicToken');
		expect(lastPublic(requests).body).toEqual({ channel: 'email', recipient: 'a@example.com' });
	});

	it('lists document statuses', async () => {
		const { ctx, requests } = makeCtx({}, { response: [{ code: 'metadata_ready' }] });
		await executeDocument.call(ctx as any, 0, 'listStatuses');
		expect(lastAuth(requests).url).toBe(`${BASE}/documents/statuses`);
	});

	it('lists tags attached to a document', async () => {
		const { ctx, requests } = makeCtx(
			{ documentId: 'doc_123' },
			{ response: [{ id: 'tag_1', name: 'Legal' }] },
		);
		const result = (await executeDocument.call(ctx as any, 0, 'listTags')) as any[];
		expect(lastAuth(requests).url).toBe(`${BASE}/accounts/acc_123/documents/doc_123/tags`);
		expect(lastAuth(requests).qs).toBeUndefined();
		expect(result[0].json.name).toBe('Legal');
	});

	it('requests tag usage details for a document', async () => {
		const { ctx, requests } = makeCtx(
			{ documentId: 'doc_123', expandTagUsage: ['in_use', 'documents_count'] },
			{ response: [] },
		);
		await executeDocument.call(ctx as any, 0, 'listTags');
		expect(lastAuth(requests).qs).toEqual({ expand: 'in_use,documents_count' });
	});

	it('replaces document tags', async () => {
		const { ctx, requests } = makeCtx(
			{ documentId: 'doc_123', tagNames: ['A', 'B'] },
			{ response: [{ id: 'tag_1', name: 'A' }] },
		);
		const result = (await executeDocument.call(ctx as any, 0, 'replaceTags')) as any;
		const req = lastAuth(requests);
		expect(req.method).toBe('PUT');
		expect(req.url).toBe(`${BASE}/accounts/acc_123/documents/doc_123/tags`);
		expect(req.body).toEqual({ tags: ['A', 'B'] });
		expect(result.json).toEqual({ data: [{ id: 'tag_1', name: 'A' }] });
	});

	it('detaches a single tag', async () => {
		const { ctx, requests } = makeCtx({ documentId: 'doc_123', tagId: 'tag_1' });
		await executeDocument.call(ctx as any, 0, 'detachTag');
		const req = lastAuth(requests);
		expect(req.method).toBe('DELETE');
		expect(req.url).toBe(`${BASE}/accounts/acc_123/documents/doc_123/tags/tag_1`);
	});
});

it('sends raw team IDs for upload and template creation, and omits them on estimates', async () => {
	const { ctx, requests } = makeCtx({
		teamId: ' a/b ',
		templateId: 't',
		templateSigners: { signer: [{ id: 's', role_id: 'r' }] },
	});
	await executeDocument.call(ctx, 0, 'upload');
	expect(lastAuth(requests).body.get('team_id')).toBe('a/b');
	await executeDocument.call(ctx, 0, 'createFromTemplate');
	expect(lastAuth(requests).body.team_id).toBe('a/b');
	await executeDocument.call(ctx, 0, 'estimateCostFromTemplate');
	expect(lastAuth(requests).body).not.toHaveProperty('team_id');
});

it.each([true, false])(
	'guards document deletion only when requested (%s)',
	async (unassignedOnly) => {
		const { ctx, requests } = makeCtx({ documentId: 'd', unassignedOnly });
		await executeDocument.call(ctx, 0, 'delete');
		expect(lastAuth(requests).qs).toEqual(unassignedOnly ? { unassigned_only: true } : undefined);
	},
);

it.each([
	['doc', 'd0cf11e0a1b11ae1', 'application/msword'],
	['docx', '504b0304', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
	['odt', '504b0304', 'application/vnd.oasis.opendocument.text'],
])('uploads .%s only when its content matches', async (extension, signature, mimeType) => {
	const params = { binaryPropertyName: 'data', fileName: `Contract.${extension.toUpperCase()}` };
	const { ctx, requests } = makeCtx(params, {
		binaryBuffer: Buffer.from(`${signature}00`, 'hex'),
		binaryMeta: { mimeType: 'application/octet-stream' },
	});
	await executeDocument.call(ctx, 0, 'upload');
	expect((lastAuth(requests).body.get('file') as unknown as { type: string }).type).toBe(mimeType);
	const invalid = makeCtx(params, { binaryBuffer: Buffer.from('%PDF-1.4') });
	await expect(executeDocument.call(invalid.ctx, 0, 'upload')).rejects.toThrow(
		`does not match its .${extension} file name`,
	);
	expect(invalid.requests).toHaveLength(0);
});

it('searches documents by method and tags', async () => {
	const { ctx, requests } = makeCtx(
		{ returnAll: false, limit: 5, searchFilters: { method: 'collect', tags: ['t1', 't2'] } },
		{ response: [] },
	);
	await executeDocument.call(ctx, 0, 'search');
	expect(lastAuth(requests).qs).toEqual({ method: 'collect', tags: 't1,t2', 'per-page': 5 });
});

it.each([
	['downloadThumbnail', 'image/png', 'doc-thumbnail.png'],
	['downloadPage', 'image/jpeg', 'doc-page-p1.jpg'],
])('%s names an %s file after its format', async (operation, mime, fileName) => {
	const { ctx } = makeCtx(
		{ documentId: 'doc', pageId: 'p1' },
		{ headers: { 'content-type': mime } },
	);
	await expect(executeDocument.call(ctx, 0, operation)).resolves.toMatchObject({
		json: { fileName, mimeType: mime },
	});
});
