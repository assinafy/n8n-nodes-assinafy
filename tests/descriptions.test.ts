/* eslint-disable @typescript-eslint/no-explicit-any */
import { documentDescription } from '../nodes/Assinafy/resources/document';
import { contractDescription } from '../nodes/Assinafy/resources/contract';
import { signerDescription } from '../nodes/Assinafy/resources/signer';
import { assignmentDescription } from '../nodes/Assinafy/resources/assignment';
import { workspaceDescription } from '../nodes/Assinafy/resources/workspace';
import { webhookDescription } from '../nodes/Assinafy/resources/webhook';
import { templateDescription } from '../nodes/Assinafy/resources/template';
import { fieldDescription } from '../nodes/Assinafy/resources/field';
import { signerDocumentDescription } from '../nodes/Assinafy/resources/signerDocument';
import { authDescription } from '../nodes/Assinafy/resources/auth';
import { tagDescription } from '../nodes/Assinafy/resources/tag';
import { NodeHelpers, type INodeProperties, type INodePropertyModeValidation } from 'n8n-workflow';
import { documentResourceLocator } from '../nodes/Assinafy/shared/descriptions';
import { Assinafy } from '../nodes/Assinafy/Assinafy.node';
import { AssinafyTrigger } from '../nodes/AssinafyTrigger/AssinafyTrigger.node';
import actionMetadata from '../nodes/Assinafy/Assinafy.node.json';
import triggerMetadata from '../nodes/AssinafyTrigger/AssinafyTrigger.node.json';

const getOperations = (description: INodeProperties[]): string[] => {
	const operationProp = description.find((p: any) => p.name === 'operation');
	if (!operationProp || !operationProp.options) return [];
	return operationProp.options.map((o: any) => o.value);
};

describe('Resource Descriptions', () => {
	it('offers every contract operation', () => {
		expect(getOperations(contractDescription)).toEqual([
			'get',
			'getRelated',
			'list',
			'renew',
			'setTerms',
			'terminate',
		]);
	});
	it.each([
		[assignmentDescription, 'signers'],
		[documentDescription, 'templateSigners'],
	])('offers all verification methods in signer rows', (description, name) => {
		const rows = (description as INodeProperties[]).find((property) => property.name === name)!;
		const group = rows.options![0] as any;
		const method = group.values.find(
			(property: INodeProperties) => property.name === 'verification_method',
		);
		expect(method.options.map((option: any) => option.value)).toEqual([
			'IdDocumentFaceMatchBasic',
			'DigitalCertificate',
			'Email',
			'Whatsapp',
		]);
	});
	it('uses codex format 1.0 with the latest version of each node', () => {
		expect(actionMetadata).toMatchObject({ codexVersion: '1.0', nodeVersion: '2.0' });
		expect(triggerMetadata).toMatchObject({ codexVersion: '1.0', nodeVersion: '1.0' });
	});

	it('keeps Verify Signature as a required top-level toggle that defaults to off', () => {
		const { properties } = new AssinafyTrigger().description;
		expect(properties.find((p) => p.name === 'verifySignature')).toMatchObject({
			type: 'boolean',
			required: true,
			default: false,
		});
	});

	it('publishes action node versions 1 and 2', () => {
		expect(new Assinafy().description.version).toEqual([1, 2]);
	});

	describe('documentDescription', () => {
		it('should have operation property as first option selector', () => {
			const operationProp = documentDescription.find((p: any) => p.name === 'operation');
			expect(operationProp).toBeDefined();
			expect(operationProp!.type).toBe('options');
		});

		it('should have operation options', () => {
			const operations = getOperations(documentDescription);
			expect(operations.length).toBeGreaterThan(0);
		});

		it('should include all expected document operations', () => {
			const operations = getOperations(documentDescription);
			expect(operations).toEqual([
				'appendTags',
				'cancel',
				'createFromTemplate',
				'delete',
				'detachTag',
				'download',
				'downloadPage',
				'downloadThumbnail',
				'estimateCostFromTemplate',
				'get',
				'getActivities',
				'getNotificationHistory',
				'getPublicInfo',
				'getSigningProgress',
				'list',
				'listStatuses',
				'listTags',
				'listWatchers',
				'rename',
				'replaceTags',
				'search',
				'sendPublicToken',
				'setWatchers',
				'upload',
				'verify',
				'waitUntilReady',
			]);
		});
	});

	describe('signerDescription', () => {
		it('should have operation property as first option selector', () => {
			const operationProp = signerDescription.find((p: any) => p.name === 'operation');
			expect(operationProp).toBeDefined();
			expect(operationProp!.type).toBe('options');
		});

		it('should have operation options', () => {
			const operations = getOperations(signerDescription);
			expect(operations.length).toBeGreaterThan(0);
		});

		it('should include all expected signer operations', () => {
			const operations = getOperations(signerDescription);
			expect(operations).toEqual([
				'acceptTerms',
				'confirmData',
				'create',
				'delete',
				'downloadSignature',
				'findByEmail',
				'get',
				'getIdentityVerification',
				'getSelf',
				'list',
				'setLanguage',
				'startIdentityVerification',
				'stopReminders',
				'update',
				'uploadSignature',
				'verifyCode',
			]);
		});
	});

	describe('assignmentDescription', () => {
		it('should have operation property as first option selector', () => {
			const operationProp = assignmentDescription.find((p: any) => p.name === 'operation');
			expect(operationProp).toBeDefined();
			expect(operationProp!.type).toBe('options');
		});

		it('should have operation options', () => {
			const operations = getOperations(assignmentDescription);
			expect(operations.length).toBeGreaterThan(0);
		});

		it('should include all expected assignment operations', () => {
			const operations = getOperations(assignmentDescription);
			expect(operations).toEqual([
				'approve',
				'create',
				'decideIdentityReview',
				'decline',
				'downloadIdentityReviewImage',
				'estimateCost',
				'estimateResendCost',
				'getIdentityReview',
				'getSignPage',
				'getSignerCapacities',
				'getWorkflow',
				'handoff',
				'list',
				'listWhatsapp',
				'previewReplacement',
				'replaceSigner',
				'resendNotification',
				'resetExpiration',
				'sign',
			]);
		});
	});

	describe('workspaceDescription', () => {
		it('should have operation property as first option selector', () => {
			const operationProp = workspaceDescription.find((p: any) => p.name === 'operation');
			expect(operationProp).toBeDefined();
			expect(operationProp!.type).toBe('options');
		});

		it('should have operation options', () => {
			const operations = getOperations(workspaceDescription);
			expect(operations.length).toBeGreaterThan(0);
		});

		it('should include all expected workspace operations', () => {
			const operations = getOperations(workspaceDescription);
			expect(operations).toEqual([
				'create',
				'delete',
				'deleteLogo',
				'downloadLogo',
				'get',
				'getAccountStats',
				'getCurrentUser',
				'getIdentity',
				'getNotificationPolicy',
				'getNotificationPreferences',
				'getPushPreferences',
				'getTheme',
				'getUsage',
				'getUserStats',
				'list',
				'update',
				'updateIdentity',
				'updateNotificationPolicy',
				'updateNotificationPreferences',
				'updatePushPreferences',
				'uploadLogo',
			]);
		});
	});

	describe('webhookDescription', () => {
		it('should have operation property as first option selector', () => {
			const operationProp = webhookDescription.find((p: any) => p.name === 'operation');
			expect(operationProp).toBeDefined();
			expect(operationProp!.type).toBe('options');
		});

		it('should have operation options', () => {
			const operations = getOperations(webhookDescription);
			expect(operations.length).toBeGreaterThan(0);
		});

		it('should include all expected webhook operations', () => {
			const operations = getOperations(webhookDescription);
			expect(operations).toEqual([
				'createEndpoint',
				'deleteEndpoint',
				'deleteEndpointByUrl',
				'getEndpoint',
				'getEndpointSecret',
				'get',
				'inactivate',
				'listDispatches',
				'listEndpoints',
				'listEventTypes',
				'register',
				'retryDispatch',
				'rotateEndpointSecret',
				'testEndpoint',
				'updateEndpoint',
			]);
		});
	});

	describe('templateDescription', () => {
		it('should have operation property as first option selector', () => {
			const operationProp = templateDescription.find((p: any) => p.name === 'operation');
			expect(operationProp).toBeDefined();
			expect(operationProp!.type).toBe('options');
		});

		it('should have operation options', () => {
			const operations = getOperations(templateDescription);
			expect(operations.length).toBeGreaterThan(0);
		});

		it('should include list and get operations', () => {
			const operations = getOperations(templateDescription);
			expect(operations).toEqual(['get', 'list']);
		});

		it('wires the registered template list search into a resource locator', () => {
			const locator = templateDescription.find((property: any) => property.name === 'templateId');
			expect(locator?.type).toBe('resourceLocator');
			expect(locator?.modes?.[0]?.typeOptions?.searchListMethod).toBe('getTemplates');
		});
	});

	describe('tagDescription', () => {
		it('should cover workspace tag operations', () => {
			const operations = getOperations(tagDescription);
			expect(operations).toEqual(['create', 'delete', 'list', 'update']);
		});
	});

	describe('fieldDescription', () => {
		it('should cover field CRUD + validate + listTypes operations', () => {
			const operations = getOperations(fieldDescription);
			expect(operations).toEqual([
				'create',
				'delete',
				'get',
				'list',
				'listTypes',
				'update',
				'validate',
				'validateMultiple',
			]);
		});
	});

	describe('signerDocumentDescription', () => {
		it('should cover signer-side document operations', () => {
			const operations = getOperations(signerDocumentDescription);
			expect(operations).toEqual([
				'declineMultiple',
				'download',
				'downloadCertifiedCopy',
				'downloadSigningLogo',
				'getCurrent',
				'getSigningTheme',
				'list',
				'resendCertifiedCopy',
				'search',
				'sendCertifiedCopy',
				'signMultiple',
			]);
		});

		it('scopes every access-code field to the signer-document resource', () => {
			const fields = signerDocumentDescription.filter(
				(property: any) => property.name === 'signerAccessCode',
			);
			expect(fields).toHaveLength(3);
			for (const field of fields) {
				expect((field.displayOptions?.show as any)?.resource).toEqual(['signerDocument']);
			}
		});
	});

	describe('authDescription', () => {
		it('keeps API-key creation visible only in node version 1', () => {
			const operations = getOperations(authDescription);
			expect(operations).toEqual([
				'changePassword',
				'verifyMfa',
				'confirmTotpEnrollment',
				'createApiKey',
				'deleteApiKey',
				'getApiKey',
				'linkSocialLogin',
				'listMfaMethods',
				'login',
				'regenerateRecoveryCodes',
				'removeMfaMethod',
				'requestPasswordReset',
				'resetPassword',
				'socialLogin',
				'startTotpEnrollment',
			]);
			const create = (
				authDescription.find((property) => property.name === 'operation')!.options as any[]
			).find((option) => option.value === 'createApiKey');
			expect(create.displayOptions.show).toEqual({ '@version': [1] });
			expect(NodeHelpers.displayParameter({}, create, { typeVersion: 1 }, null)).toBe(true);
			expect(NodeHelpers.displayParameter({}, create, { typeVersion: 2 }, null)).toBe(false);
		});
	});
});

it.each([1, 2])(
	'resolves original and saved signer downloads in node version %i',
	(typeVersion) => {
		const node = new Assinafy().description;
		const resolve = (artifact?: string) =>
			NodeHelpers.getNodeParameters(
				node.properties,
				{
					resource: 'signerDocument',
					operation: 'download',
					signerAccessCode: 'code',
					...(artifact ? { artifact } : {}),
				},
				true,
				false,
				{ typeVersion },
				node,
			);
		expect(resolve()).toMatchObject({ artifact: 'original', signerAccessCode: 'code' });
		expect(resolve('pades')?.artifact).toBe('pades');
		expect(resolve('pades')).not.toHaveProperty('signerAccessCode');
	},
);

it.each(['filters', 'searchFilters'])('exposes the document envelope filter in %s', (name) => {
	const property = documentDescription.find((p) => p.name === name)!;
	expect(property.options).toEqual(
		expect.arrayContaining([expect.objectContaining({ name: 'envelope_id', type: 'string' })]),
	);
});

it.each([
	['delete', 'refuse'],
	['moveContents', 'team'],
	['moveDocument', 'team'],
	['moveEnvelope', 'team'],
])('resolves the team destination and required ID for %s in n8n', (operation, expected) => {
	const node = new Assinafy().description;
	const resolve = (destination?: string) =>
		NodeHelpers.getNodeParameters(
			node.properties,
			{
				resource: 'team',
				operation,
				...(destination ? { destination } : {}),
				destinationTeamId: 'target',
			},
			true,
			false,
			{ typeVersion: 2 },
			node,
		);
	expect(resolve()?.destination).toBe(expected);
	expect(resolve('team')?.destinationTeamId).toBe('target');
	expect(resolve('workspace')).not.toHaveProperty('destinationTeamId');
});

it('accepts a full document URL in the document picker', () => {
	const byUrl = documentResourceLocator.modes?.find(({ name }) => name === 'url');
	const { regex } = (byUrl?.validation?.[0] as INodePropertyModeValidation).properties as {
		regex: string;
	};
	// n8n anchors the pattern on both sides.
	const accepts = (value: string) => new RegExp(`^${regex}$`).test(value);
	expect(accepts('https://app.assinafy.com.br/documents/1a2b3c4d?tab=signers')).toBe(true);
	expect(accepts('documents/1a2b3c4d')).toBe(true);
	expect(accepts('https://app.assinafy.com.br/templates/1a2b3c4d')).toBe(false);
});
