/* eslint-disable @typescript-eslint/no-explicit-any */
import { executeSigner } from '../nodes/Assinafy/resources/signer';
import { makeCtx, lastAuth, lastPublic } from './helpers';

const BASE = 'https://api.assinafy.com.br/v1';

describe('signer request construction', () => {
	it.each(['create', 'update'])('preserves alphanumeric CNPJ in %s', async (operation) => {
		const government_id = '12.abc.345/01de-35';
		const { ctx, requests } = makeCtx({
			fullName: 'Example Signer',
			signerId: 'signer_1',
			additionalFields: { government_id },
			updateFields: { government_id },
		});
		await executeSigner.call(ctx, 0, operation);
		expect(lastAuth(requests).body.government_id).toBe('12ABC34501DE35');
	});
	it('creates a signer with the documented fields', async () => {
		const { ctx, requests } = makeCtx({
			fullName: 'Jane Doe',
			email: 'jane@example.com',
			additionalFields: { reuseIfExists: false, whatsapp_phone_number: '+5548999990000' },
		});
		await executeSigner.call(ctx as any, 0, 'create');
		const req = lastAuth(requests);
		expect(req.method).toBe('POST');
		expect(req.url).toBe(`${BASE}/accounts/acc_123/signers`);
		expect(req.body).toEqual({
			full_name: 'Jane Doe',
			email: 'jane@example.com',
			whatsapp_phone_number: '+5548999990000',
		});
	});

	it('creates a signer with a sanitized government ID', async () => {
		const { ctx, requests } = makeCtx({
			fullName: 'Jane Doe',
			additionalFields: { government_id: '390.533.447-05' },
		});
		await executeSigner.call(ctx as any, 0, 'create');
		expect(lastAuth(requests).body).toEqual({
			full_name: 'Jane Doe',
			government_id: '39053344705',
		});
	});

	it('uploadSignature accepts JPEG bytes with the JPEG content type', async () => {
		const { ctx, requests } = makeCtx(
			{ signerAccessCode: 'code' },
			{
				binaryBuffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
				binaryMeta: { fileName: 'sig.jpg', mimeType: 'image/jpeg' },
			},
		);
		await executeSigner.call(ctx, 0, 'uploadSignature');
		expect(lastPublic(requests).headers['Content-Type']).toBe('image/jpeg');
		expect(requests.every((request) => !request.auth)).toBe(true);
	});

	it('creates a contactless signer when only the required full name is supplied', async () => {
		const { ctx, requests } = makeCtx({
			fullName: ' No Contact ',
			email: '',
			additionalFields: {},
		});
		await executeSigner.call(ctx as any, 0, 'create');
		expect(lastAuth(requests).body).toEqual({ full_name: 'No Contact' });
	});

	it.each([
		[{ fullName: '   ', email: '', additionalFields: {} }, 'Full Name is required'],
		[
			{ fullName: 'Jane Doe', email: 'not-an-email', additionalFields: {} },
			'Invalid email address',
		],
	])('rejects an invalid create payload before making a request', async (params, message) => {
		const { ctx, requests } = makeCtx(params);
		await expect(executeSigner.call(ctx as any, 0, 'create')).rejects.toThrow(message);
		expect(requests).toHaveLength(0);
	});

	it('reuses an existing signer by email before creating', async () => {
		const { ctx, requests } = makeCtx(
			{ fullName: 'Jane', email: 'jane@example.com', additionalFields: {} },
			{ response: [{ id: 'sig_existing', email: 'jane@example.com' }] },
		);
		const result = (await executeSigner.call(ctx as any, 0, 'create')) as any;
		// Only the lookup GET should have happened — no POST.
		expect(requests.every((r) => r.options.method === 'GET')).toBe(true);
		expect(result.json.id).toBe('sig_existing');
	});

	it('gets a signer', async () => {
		const { ctx, requests } = makeCtx({ signerId: 'sig_1' });
		await executeSigner.call(ctx as any, 0, 'get');
		expect(lastAuth(requests).url).toBe(`${BASE}/accounts/acc_123/signers/sig_1`);
	});

	it.each(['findByEmail', 'create'])(
		'finds an existing signer beyond the first search page for %s',
		async (operation) => {
			const { ctx, httpRequestWithAuthentication } = makeCtx({
				fullName: 'Jane',
				email: 'jane@example.com',
				additionalFields: {},
			});
			httpRequestWithAuthentication.mockImplementation(async (_type, options) => {
				const data =
					options.qs.page === 2
						? [{ id: 'existing', email: 'JANE@example.com' }]
						: [{ id: 'other', email: 'other@example.com' }];
				return options.returnFullResponse
					? { body: { data }, headers: { 'X-Pagination-Page-Count': '2' } }
					: { data };
			});
			const result = await executeSigner.call(ctx, 0, operation);
			expect(result).toEqual({ json: { id: 'existing', email: 'JANE@example.com' } });
			expect(httpRequestWithAuthentication).toHaveBeenCalledTimes(2);
			expect(httpRequestWithAuthentication).toHaveBeenLastCalledWith(
				'assinafyApi',
				expect.objectContaining({
					method: 'GET',
					qs: { search: 'jane@example.com', 'per-page': 50, page: 2 },
				}),
			);
		},
	);

	it('updates a signer with a sanitized government ID', async () => {
		const { ctx, requests } = makeCtx({
			signerId: 'sig_1',
			updateFields: { full_name: 'New Name', government_id: '111.222.333-44' },
		});
		await executeSigner.call(ctx as any, 0, 'update');
		const req = lastAuth(requests);
		expect(req.method).toBe('PUT');
		expect(req.url).toBe(`${BASE}/accounts/acc_123/signers/sig_1`);
		expect(req.body).toEqual({ full_name: 'New Name', government_id: '11122233344' });
	});

	it('maps the removed cpf field from saved workflows to government_id', async () => {
		const { ctx, requests } = makeCtx({
			signerId: 'sig_1',
			updateFields: { cpf: '111.222.333-44' },
		});
		await executeSigner.call(ctx as any, 0, 'update');
		expect(lastAuth(requests).body).toEqual({ government_id: '11122233344' });
	});

	it.each(['email', 'whatsapp_phone_number', 'government_id'])(
		'preserves explicit empty and null clears for %s',
		async (field) => {
			for (const value of ['', null]) {
				const { ctx, requests } = makeCtx({ signerId: 'sig_1', updateFields: { [field]: value } });
				await executeSigner.call(ctx, 0, 'update');
				expect(lastAuth(requests).body).toEqual({ [field]: value });
			}
		},
	);

	it('can clear government ID and email while changing a name', async () => {
		const { ctx, requests } = makeCtx({
			signerId: 'sig_1',
			updateFields: {
				full_name: 'Updated Example',
				email: '',
				government_id: null,
				cpf: '12345678900',
			},
		});
		await executeSigner.call(ctx, 0, 'update');
		expect(lastAuth(requests).body).toEqual({
			full_name: 'Updated Example',
			email: '',
			government_id: null,
		});
	});

	it.each([true, false])('sends cancel_previous_links %s with a new email', async (cancel) => {
		const updateFields = { email: 'new@example.com', cancel_previous_links: cancel };
		const { ctx, requests } = makeCtx({ signerId: 'sig_1', updateFields });
		await executeSigner.call(ctx, 0, 'update');
		expect(lastAuth(requests).body).toEqual(updateFields);
	});

	it.each(['', null])('rejects clearing the required full name (%s)', async (full_name) => {
		const { ctx, requests } = makeCtx({ signerId: 'sig_1', updateFields: { full_name } });
		await expect(executeSigner.call(ctx, 0, 'update')).rejects.toThrow('Full Name cannot be blank');
		expect(requests).toHaveLength(0);
	});

	it('rejects an update with only undefined fields', async () => {
		const { ctx, requests } = makeCtx({ signerId: 'sig_1', updateFields: { email: undefined } });
		await expect(executeSigner.call(ctx, 0, 'update')).rejects.toThrow('At least one update field');
		expect(requests).toHaveLength(0);
	});

	it.each([
		[{ signerId: 'sig_1', updateFields: {} }, 'At least one update field is required'],
		[{ signerId: 'sig_1', updateFields: { full_name: '   ' } }, 'Full Name cannot be blank'],
		[{ signerId: 'sig_1', updateFields: { email: 'not-an-email' } }, 'Invalid email address'],
	])('rejects an invalid update payload before making a request', async (params, message) => {
		const { ctx, requests } = makeCtx(params);
		await expect(executeSigner.call(ctx as any, 0, 'update')).rejects.toThrow(message);
		expect(requests).toHaveLength(0);
	});

	it('lists signers with the documented search filter and page size', async () => {
		const { ctx, requests } = makeCtx(
			{ returnAll: false, limit: 25, filters: { search: 'Jane' } },
			{ response: [] },
		);
		await executeSigner.call(ctx as any, 0, 'list');
		const req = lastAuth(requests);
		expect(req.method).toBe('GET');
		expect(req.url).toBe(`${BASE}/accounts/acc_123/signers`);
		expect(req.qs).toEqual({ search: 'Jane', 'per-page': 25 });
	});

	it('deletes a signer', async () => {
		const { ctx, requests } = makeCtx({ signerId: 'sig_1' });
		const result = (await executeSigner.call(ctx as any, 0, 'delete')) as any;
		expect(lastAuth(requests).method).toBe('DELETE');
		expect(result.json).toEqual({ deleted: true, signerId: 'sig_1' });
	});

	it('finds a signer by email via search', async () => {
		const { ctx, requests } = makeCtx(
			{ email: 'jane@example.com' },
			{ response: [{ id: 'sig_1', email: 'jane@example.com' }] },
		);
		await executeSigner.call(ctx as any, 0, 'findByEmail');
		const req = lastAuth(requests);
		expect(req.url).toBe(`${BASE}/accounts/acc_123/signers`);
		expect(req.qs).toEqual({ search: 'jane@example.com', 'per-page': 50, page: 1 });
	});

	it('getSelf sends the access code as a query param without auth', async () => {
		const { ctx, requests } = makeCtx({ signerAccessCode: 'code123' });
		await executeSigner.call(ctx as any, 0, 'getSelf');
		const req = lastPublic(requests);
		expect(req.method).toBe('GET');
		expect(req.url).toBe(`${BASE}/signers/self`);
		expect(req.qs).toEqual({ 'signer-access-code': 'code123' });
	});

	it('acceptTerms sends the access code as query authentication', async () => {
		const { ctx, requests } = makeCtx({ signerAccessCode: 'code123' });
		await executeSigner.call(ctx as any, 0, 'acceptTerms');
		const req = lastPublic(requests);
		expect(req.method).toBe('PUT');
		expect(req.url).toBe(`${BASE}/signers/accept-terms`);
		expect(req.qs).toEqual({ 'signer-access-code': 'code123' });
		expect(req.body).toBeUndefined();
	});

	it('verifyCode authenticates by query and posts only the verification code', async () => {
		const { ctx, requests } = makeCtx({ signerAccessCode: 'code123', verificationCode: '654321' });
		await executeSigner.call(ctx as any, 0, 'verifyCode');
		const req = lastPublic(requests);
		expect(req.method).toBe('POST');
		expect(req.url).toBe(`${BASE}/verify`);
		expect(req.qs).toEqual({ 'signer-access-code': 'code123' });
		expect(req.body).toEqual({ 'verification-code': '654321' });
	});

	it('confirmData sends current fields and preserves saved identity fields without account credentials', async () => {
		const confirmFields = {
			full_name: 'Jane Doe',
			email: 'jane@example.com',
			government_id: '12345678900',
			whatsapp_phone_number: '+5548999990000',
			has_accepted_terms: true,
		};
		const { ctx, requests } = makeCtx({
			signerAccessCode: 'code123',
			confirmDocumentId: 'doc_1',
			confirmFields,
		});
		await executeSigner.call(ctx, 0, 'confirmData');
		expect(requests).toHaveLength(1);
		expect(lastPublic(requests)).toMatchObject({
			method: 'PUT',
			url: `${BASE}/documents/doc_1/signers/confirm-data`,
			qs: { 'signer-access-code': 'code123' },
			body: confirmFields,
		});
	});

	it('confirmData preserves explicit refusal of terms', async () => {
		const { ctx, requests } = makeCtx({
			signerAccessCode: 'code123',
			confirmDocumentId: 'doc_1',
			confirmFields: { has_accepted_terms: false },
		});
		await executeSigner.call(ctx, 0, 'confirmData');
		expect(lastPublic(requests).body).toEqual({ has_accepted_terms: false });
	});

	it('uploadSignature posts the image buffer with code, type, and reuse query', async () => {
		const { ctx, requests } = makeCtx(
			{
				signerAccessCode: 'code123',
				signatureType: 'signature',
				binaryPropertyName: 'data',
				signatureOptions: { reuse: true },
			},
			{
				binaryMeta: { mimeType: 'image/png' },
				binaryBuffer: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'),
			},
		);
		await executeSigner.call(ctx as any, 0, 'uploadSignature');
		const req = lastPublic(requests);
		expect(req.method).toBe('POST');
		expect(req.url).toBe(`${BASE}/signature`);
		expect(req.qs).toEqual({
			'signer-access-code': 'code123',
			type: 'signature',
			reuse: true,
		});
		expect(Buffer.isBuffer(req.body)).toBe(true);
		expect(req.headers['Content-Type']).toBe('image/png');
	});

	it('uploadSignature rejects an empty image before making a request', async () => {
		const { ctx, requests } = makeCtx(
			{ signerAccessCode: 'code123', signatureType: 'signature', binaryPropertyName: 'data' },
			{ binaryMeta: { mimeType: 'image/png' }, binaryBuffer: Buffer.alloc(0) },
		);
		await expect(executeSigner.call(ctx as any, 0, 'uploadSignature')).rejects.toThrow(
			'Signature image cannot be empty',
		);
		expect(requests).toHaveLength(0);
	});

	it('uploadSignature rejects bytes that do not match the declared image type', async () => {
		const { ctx, requests } = makeCtx(
			{ signerAccessCode: 'code123', signatureType: 'signature', binaryPropertyName: 'data' },
			{ binaryMeta: { mimeType: 'image/png' }, binaryBuffer: Buffer.from('not png') },
		);
		await expect(executeSigner.call(ctx as any, 0, 'uploadSignature')).rejects.toThrow(
			'content does not match',
		);
		expect(requests).toHaveLength(0);
	});

	it('downloadSignature gets the image binary without auth', async () => {
		const { ctx, requests } = makeCtx(
			{ signerAccessCode: 'code123', signatureType: 'initial', binaryOutputProperty: 'data' },
			{ binaryBuffer: Buffer.from('PNG'), headers: { 'content-type': 'image/png' } },
		);
		const result = (await executeSigner.call(ctx as any, 0, 'downloadSignature')) as any;
		const req = lastPublic(requests);
		expect(req.method).toBe('GET');
		expect(req.url).toBe(`${BASE}/signature/initial`);
		expect(req.qs).toEqual({ 'signer-access-code': 'code123' });
		expect(result.binary.data).toBeDefined();
	});

	it('uses a jpg filename for the image/jpg compatibility MIME type', async () => {
		const { ctx } = makeCtx(
			{ signerAccessCode: 'code123', signatureType: 'signature', binaryOutputProperty: 'data' },
			{ binaryBuffer: Buffer.from('JPG'), headers: { 'content-type': 'image/jpg' } },
		);
		const result = (await executeSigner.call(ctx as any, 0, 'downloadSignature')) as any;
		expect(result.json.fileName).toBe('signature.jpg');
	});
});

it.each(['setLanguage', 'stopReminders'])('uses only the signer code for %s', async (operation) => {
	const language = operation === 'setLanguage';
	const response = language ? { language: 'en' } : [];
	const { ctx, requests } = makeCtx(
		{ signerAccessCode: ' code ', language: 'en', authentication: 'oAuth2' },
		{ response },
	);
	expect(await executeSigner.call(ctx, 0, operation)).toEqual({
		json: language ? response : { data: [] },
	});
	expect(lastPublic(requests)).toMatchObject({
		method: 'PUT',
		url: 'https://api.assinafy.com.br/v1/signers/' + (language ? 'language' : 'stop-reminders'),
		qs: { 'signer-access-code': 'code' },
	});
	expect(lastPublic(requests).body).toEqual(language ? response : undefined);
	expect(requests).toHaveLength(1);
	const blank = makeCtx({ signerAccessCode: ' ' });
	await expect(executeSigner.call(blank.ctx, 0, operation)).rejects.toThrow('Signer Access Code');
	expect(blank.requests).toHaveLength(0);
});
