import {
	WEBHOOK_EVENT_OPTIONS,
	DEFAULT_WEBHOOK_EVENTS,
} from '../nodes/Assinafy/resources/webhookEvents';

describe('webhookEvents', () => {
	describe('WEBHOOK_EVENT_OPTIONS', () => {
		it('should be an array', () => {
			expect(Array.isArray(WEBHOOK_EVENT_OPTIONS)).toBe(true);
		});

		it('should have objects with name and value properties', () => {
			for (const option of WEBHOOK_EVENT_OPTIONS) {
				expect(option).toHaveProperty('name');
				expect(option).toHaveProperty('value');
				expect(typeof option.name).toBe('string');
				expect(typeof option.value).toBe('string');
			}
		});

		it('should contain every documented event type', () => {
			const values = WEBHOOK_EVENT_OPTIONS.map((o) => o.value);
			expect(values).toEqual([
				'approval_rejected',
				'assignment_created',
				'document_approved',
				'document_contract_amended',
				'document_contract_amendment_updated',
				'document_contract_expired',
				'document_contract_expiring',
				'document_contract_renewal_notice',
				'document_contract_renewed',
				'document_contract_terminated',
				'document_contract_updated',
				'document_expired',
				'document_expiring',
				'document_metadata_ready',
				'document_prepared',
				'document_processing_failed',
				'document_ready',
				'document_uploaded',
				'signature_reminder_sent',
				'signature_request_delivered',
				'signature_request_delivery_failed',
				'signature_request_opened',
				'signature_requested',
				'signer_created',
				'signer_data_confirmed',
				'signer_email_verified',
				'signer_handoff',
				'signer_identity_review_approved',
				'signer_identity_review_rejected',
				'signer_identity_review_required',
				'signer_identity_verification_failed',
				'signer_identity_verified',
				'signer_rejected_document',
				'signer_replaced',
				'signer_signed_document',
				'signer_viewed_document',
				'signer_whatsapp_verified',
				'template_created',
				'template_processed',
				'template_processing_failed',
				'user_rejected_document',
			]);
		});

		it('should have unique values', () => {
			const values = WEBHOOK_EVENT_OPTIONS.map((o) => o.value);
			const uniqueValues = new Set(values);
			expect(uniqueValues.size).toBe(values.length);
		});
	});

	describe('DEFAULT_WEBHOOK_EVENTS', () => {
		it('should be an array', () => {
			expect(Array.isArray(DEFAULT_WEBHOOK_EVENTS)).toBe(true);
		});

		it('should only contain values from WEBHOOK_EVENT_OPTIONS', () => {
			const validValues = new Set(WEBHOOK_EVENT_OPTIONS.map((o) => o.value));
			for (const event of DEFAULT_WEBHOOK_EVENTS) {
				expect(validValues.has(event)).toBe(true);
			}
		});

		it('should use the documented default event set', () => {
			expect(DEFAULT_WEBHOOK_EVENTS).toEqual([
				'document_ready',
				'document_prepared',
				'signer_signed_document',
				'signer_rejected_document',
				'document_processing_failed',
			]);
		});
	});
});
