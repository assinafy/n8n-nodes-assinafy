import type { INodeProperties } from 'n8n-workflow';

export const verificationMethodField: INodeProperties = {
	displayName: 'Verification Method',
	name: 'verification_method',
	type: 'options',
	default: 'Email',
	description:
		'Biometric requires the ID Document + Face Match feature and a valid signer CPF. Digital Certificate requires a virtual assignment, its plan feature and CPF/CNPJ. Estimate the cost before sending.',
	options: [
		{ name: 'Biometric (ID Document + Face Match)', value: 'IdDocumentFaceMatchBasic' },
		{ name: 'Digital Certificate', value: 'DigitalCertificate' },
		{ name: 'Email', value: 'Email' },
		{ name: 'WhatsApp', value: 'Whatsapp' },
	],
};

/** `document` as a resourceLocator: list picker, by ID, or by URL. */
export const documentResourceLocator: INodeProperties = {
	displayName: 'Document',
	name: 'documentId',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description: 'The Assinafy document to operate on',
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			placeholder: 'Select a document…',
			typeOptions: {
				searchListMethod: 'getDocuments',
				searchable: true,
			},
		},
		{
			displayName: 'By ID',
			name: 'id',
			type: 'string',
			placeholder: 'e.g. 9f0b1cb4-…',
			validation: [
				{
					type: 'regex',
					properties: {
						regex: '^[a-zA-Z0-9\\-]{8,}$',
						errorMessage: 'Not a valid Assinafy document ID',
					},
				},
			],
		},
		{
			displayName: 'By URL',
			name: 'url',
			type: 'string',
			placeholder: 'https://app.assinafy.com.br/documents/<id>',
			extractValue: {
				type: 'regex',
				regex: 'documents/([a-zA-Z0-9\\-]+)',
			},
			validation: [
				{
					type: 'regex',
					properties: {
						// n8n anchors validation patterns, so the whole URL has to match.
						regex: '.*documents/[a-zA-Z0-9\\-]+.*',
						errorMessage: 'Not a valid Assinafy document URL',
					},
				},
			],
		},
	],
};

export const signerResourceLocator: INodeProperties = {
	displayName: 'Signer',
	name: 'signerId',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description: 'The Assinafy signer to operate on',
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			placeholder: 'Select a signer…',
			typeOptions: {
				searchListMethod: 'getSigners',
				searchable: true,
			},
		},
		{
			displayName: 'By ID',
			name: 'id',
			type: 'string',
			placeholder: 'e.g. b4f2c93e-…',
		},
	],
};

export const tagResourceLocator: INodeProperties = {
	displayName: 'Tag',
	name: 'tagId',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description: 'The Assinafy tag to operate on',
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			placeholder: 'Select a tag...',
			typeOptions: {
				searchListMethod: 'getTags',
				searchable: true,
			},
		},
		{
			displayName: 'By ID',
			name: 'id',
			type: 'string',
			placeholder: 'e.g. fa8c09f3e709a8a1c82d69b1454',
		},
	],
};

export const tagExpandField: INodeProperties = {
	displayName: 'Expand',
	name: 'expand',
	type: 'multiOptions',
	default: [],
	description:
		'Usage details to include. In a workspace with teams, some need access to every team.',
	options: [
		{ name: 'Default for Templates Count', value: 'default_for_templates_count' },
		{ name: 'Documents Count', value: 'documents_count' },
		{ name: 'In Use', value: 'in_use' },
		{ name: 'Templates Count', value: 'templates_count' },
	],
};

export const templateResourceLocator: INodeProperties = {
	displayName: 'Template',
	name: 'templateId',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description: 'The Assinafy template to use',
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			placeholder: 'Select a template…',
			typeOptions: {
				searchListMethod: 'getTemplates',
				searchable: true,
			},
		},
		{
			displayName: 'By ID',
			name: 'id',
			type: 'string',
			placeholder: 'e.g. fa8c14f32d732271e071998246e',
		},
	],
};

export const assignmentIdField: INodeProperties = {
	displayName: 'Assignment ID',
	name: 'assignmentId',
	type: 'string',
	default: '',
	required: true,
	description: 'ID of the assignment (returned by Create Assignment)',
};

export const workspaceIdField: INodeProperties = {
	displayName: 'Workspace ID',
	name: 'workspaceId',
	type: 'string',
	default: '',
	required: true,
	description: 'ID of the workspace to operate on',
};

export const returnAllField: INodeProperties = {
	displayName: 'Return All',
	name: 'returnAll',
	type: 'boolean',
	default: false,
	description: 'Whether to return all results or only up to a given limit',
};

export const limitField: INodeProperties = {
	displayName: 'Limit',
	name: 'limit',
	type: 'number',
	typeOptions: { minValue: 1, maxValue: 100 },
	default: 50,
	description: 'Max number of results to return',
	displayOptions: {
		show: {
			returnAll: [false],
		},
	},
};

export const searchField: INodeProperties = {
	displayName: 'Search',
	name: 'search',
	type: 'string',
	default: '',
	description: 'Filter results by partial match on searchable fields (name, email, etc.)',
};

export const sortField: INodeProperties = {
	displayName: 'Sort',
	name: 'sort',
	type: 'string',
	default: '',
	placeholder: 'e.g. -created_at',
	description: 'Sort expression (prefix with `-` for descending)',
};

/** Explicit credential choice for routes that accept a signer access code or workspace credentials. */
export const authenticateWithField = (
	defaultMode: 'signerAccessCode' | 'workspaceCredentials',
): INodeProperties => ({
	displayName: 'Authenticate With',
	name: 'authenticateWith',
	type: 'options',
	default: defaultMode,
	description:
		'Signer Access Code sends only the code (no API key or OAuth token). Workspace Credentials sends the selected Assinafy credential instead.',
	options: [
		{ name: 'Signer Access Code', value: 'signerAccessCode' },
		{ name: 'Workspace Credentials', value: 'workspaceCredentials' },
	],
});

export const signAsField: INodeProperties = {
	displayName: 'Sign As',
	name: 'sign_as',
	type: 'string',
	default: '',
	description:
		'Optional signer capacity, for example Witness or LegalRepresentative. See the operation reference for all accepted values. Omit for ordinary signing; fixed after creation.',
};

export const notificationMethodsField: INodeProperties = {
	displayName: 'Notification Methods',
	name: 'notification_methods',
	type: 'multiOptions',
	default: [],
	description:
		'Leave empty to infer the channel from Verification Method. Choose one channel per signer when providing it.',
	options: [
		{ name: 'Email', value: 'Email' },
		{ name: 'WhatsApp', value: 'Whatsapp' },
	],
};

export const signingStepField: INodeProperties = {
	displayName: 'Step',
	name: 'step',
	type: 'number',
	default: 0,
	typeOptions: { minValue: 0 },
	description:
		'Optional signing order. Set every signer to a contiguous sequence starting at 1, or leave every signer at 0 to notify all at once.',
};

export const signerAccessCodeField: INodeProperties = {
	displayName: 'Signer Access Code',
	name: 'signerAccessCode',
	type: 'string',
	typeOptions: { password: true },
	default: '',
	required: true,
	description:
		'Access code from the participant’s notification. Sent as signer-access-code without workspace credentials.',
};

export const scrolledToEndField: INodeProperties = {
	displayName: 'Scrolled to End',
	name: 'scrolledToEnd',
	type: 'boolean',
	default: false,
	description:
		'Whether the signer has declared scrolling to the end of every document in this request. Enable only after the signer confirms this.',
};

export const embeddedSignerField: INodeProperties = {
	displayName: 'Embedded',
	name: 'embedded',
	type: 'boolean',
	default: false,
	description:
		'Whether this signer uses an iframe embed session. Requires the Embed plan feature and Email or WhatsApp verification. Normal invitations are still sent.',
};

export const maxTotalCreditsField: INodeProperties = {
	displayName: 'Maximum Total Credits',
	name: 'max_total_credits',
	type: 'number',
	default: 0,
	typeOptions: { minValue: 0 },
	description:
		'Spending ceiling for this request. Use total_credits from Estimate Cost; zero refuses any credit charge. Omit this field for no ceiling.',
};

export const requireSignatureImageField: INodeProperties = {
	displayName: 'Require Signature Image',
	name: 'require_signature_image',
	type: 'boolean',
	default: false,
	description:
		'Whether each signer needs a saved signature image before signing. Digital Certificate signers are exempt. Collect assignments always need one.',
};

export const signerPrivacyField: INodeProperties = {
	displayName: 'Signer Privacy',
	name: 'signerPrivacy',
	type: 'collection',
	placeholder: 'Add Option',
	default: {},
	description:
		'Paid plans only. Use the same values for the estimate and the creation; they cannot change afterwards.',
	options: [
		{
			displayName: 'Hide Signer Count',
			name: 'hide_signer_count',
			type: 'boolean',
			default: false,
			description:
				'Whether signers are also not told how many they are. Requires Hide Signers to be enabled.',
		},
		{
			displayName: 'Hide Signers',
			name: 'hide_signers',
			type: 'boolean',
			default: false,
			description:
				'Whether signers are hidden from each other in messages, on the signing page and in their certified copies. Not available with Digital Certificate signers.',
		},
	],
};

export const idempotencyKeyField: INodeProperties = {
	displayName: 'Idempotency Key',
	name: 'idempotencyKey',
	type: 'string',
	default: '',
	description:
		'Optional unique key for this intended creation. Reuse it to reconcile a lost response; a different body with the same key does not create another resource. An OAuth credential needs the matching read scope.',
};
