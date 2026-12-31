# @assinafy/n8n-nodes-assinafy

[Português (Brasil)](README.pt-BR.md) · **English**

Community n8n nodes for [Assinafy](https://assinafy.com.br): documents, contracts, envelopes, embedded signing, teams, signers, assignments, templates, tags, fields, workspaces, scheduled sends, authentication, OAuth and webhooks. The package includes the **Assinafy** action node, **Assinafy Trigger**, **Assinafy API** credential and native **Assinafy OAuth2 API** credential.

## Installation

In self-hosted n8n, open **Settings → Community Nodes → Install**, enter `@assinafy/n8n-nodes-assinafy`, and restart n8n if prompted. npmjs is the primary registry; GitHub Packages is only a mirror. n8n Cloud availability depends on n8n catalog approval.

Use Node.js 26.15.1 LTS for development. The package runtime minimum is Node.js 24.21.0; the local runtime is pinned to n8n 3.7.9. Assinafy requires HTTPS with TLS 1.2 or newer.

## Credentials

### OAuth2

Use OAuth2 for applications acting in one consented workspace.

1. In the action node choose **Authentication → OAuth2** and create an **Assinafy OAuth2 API** credential.
2. Copy n8n's exact HTTPS callback URL. In Assinafy open **Integrações → Apps OAuth**, create an application, and register that callback.
3. A confidential server app uses its Client ID and private Client Secret. A public client omits the secret. n8n handles Authorization Code, PKCE S256, encrypted token storage and refresh.
4. Request only allowed scopes. Document flows use `documents:read documents:write account:read`; listing templates adds `templates:read`. For estimates, document creation from templates or **Team → Move Template**, add `templates:write`. To manage webhooks, add `webhooks:write`. Add `offline_access` for rotation and `openid profile email` only when identity claims are needed.
5. Leave **Account ID** empty to discover the one workspace selected during consent, or enter that workspace ID. Use `teams:read` to list teams and `teams:write` with owner consent to manage them. Workspace identity and member credential reach require an owner API key.
6. Test with **Workspace → List**. Access tokens last one hour; each refresh rotates the refresh token for another 30 days. A credential idle for 30 days must reconnect.

The OAuth resource exposes raw exchange, refresh, revocation, UserInfo and protected-resource metadata for integrations that manage their own tokens. Raw token output is sensitive and token mutations are never retried automatically.

### API key

Use **Assinafy API** for owner/admin routes, the Trigger, signing-secret reads, biometric review evidence/decisions, sandbox access or custom loopback fixtures. Configure the API key, default Account ID and Production, Sandbox or a validated custom `/v1` URL. The key is sent only as `X-Api-Key`. An owner who already uses two-factor authentication can require it for members in Assinafy apps through **Workspace → Update → Require Two-Factor Authentication**. Store returned API keys, OAuth tokens, signer codes, capture URLs and webhook secrets only in protected credential storage.

## Signing methods and notifications

| Verification method | Required signer data | Notification | Notes |
| --- | --- | --- | --- |
| `Email` | Email | `Email` | No notification credit |
| `Whatsapp` | `whatsapp_phone_number`; paid plan | `Whatsapp` | Plan price from Estimate Cost |
| `IdDocumentFaceMatchBasic` | Valid CPF; biometric feature | Email or WhatsApp | Explicit signer consent; estimate the per-signer fee |
| `DigitalCertificate` | CPF or alphanumeric CNPJ; certificate feature | Email or WhatsApp | ICP-Brasil A1/A3 in the signer browser; virtual assignment; signer alone in its step |

One notification method is allowed per signer. Estimate cost and confirm available resources before creating an assignment. Signer access codes arrive in notifications; document URLs do not contain them, and workflows must never derive or fabricate them.

Use **Sign As** to specify a capacity on an assignment, template role or envelope signer. If one contact signs a direct assignment in two capacities, include the same ID twice with distinct capacities and matching methods, step and embedded setting. Use the same rows for the estimate and creation. The signer receives one invitation.

For a **Field Definition** of type `choice`, supply 2–20 **Choices** and choose a menu or radio buttons. To require a scroll declaration, select **Require Scroll to End** on Assignment Create. Read the setting with **Get Sign Page → Expand Scroll Requirement**. **Require Signature Image** asks signers to save a signature image first. Enable **Scrolled to End** on Sign or Sign Multiple only after the signer confirms reaching the end of every document in that request.

## Complete document flow

1. **Document → Upload** a non-empty PDF, DOC, DOCX or ODT file up to 25 MB and persist its ID. Set **Team ID** on Upload or Create From Template to restrict visibility. A team template assigns its own team to future documents. Documents without a team are workspace-visible.
2. **Document → Wait Until Ready** until metadata is ready. This does not promise that a certified artifact exists.
3. **Signer → Create** or reuse a signer. Add email/WhatsApp and `government_id` required by the chosen method.
4. **Assignment → Estimate Cost**; stop when resources or plan features are insufficient.
5. **Assignment → Create** with a stable **Idempotency Key**, then persist the assignment and signer IDs. Use contiguous signing steps or omit all steps. For `collect`, fields can identify the signers. Add **Copy Receivers** by signer ID.
6. The signer receives a code, confirms data/terms, completes OTP or biometric capture when required, and signs. Digital-certificate signing stays in Assinafy's browser flow.
7. Run **Assinafy Trigger** in a separate workflow. Deduplicate on `webhook-id`, route by event, and treat `document_processing_failed`, rejection and expiry as terminal failures.
8. After all signatures, read **Document → Get** until status is `certificated` and the requested artifact is available. `document_metadata_ready` and all signers completed are not artifact-readiness signals.
9. **Document → Download Artifact** (`certificated`, `pades`, `certificate-page`, `original` or `bundle`) and store the binary.

For templates, **Create From Template** may initially return `uploaded` with `assignment: null`; persist the document ID and wait for `pending_signature` plus an assignment. For contract tracking, upload first, then use **Contract → Set Terms**; preserve the document ID if terms fail. Renew and terminate with the `updated_at` precondition read from Get.

For multiple documents, upload and wait for each PDF, then use **Envelope → Estimate Cost → Create** with a stable **Idempotency Key** and optional `max_total_credits` ceiling (zero is valid). Store the envelope ID, let each signer complete their documents, and download available artifacts as a ZIP. For embedded Email/WhatsApp signing, use an API key for both origin registration and session creation. Register an allowed origin, create the signer request with `embedded: true`, then **Embedded Signing → Create Session** and load its single-use iframe URL within five minutes. Biometric and certificate signers use the hosted flow. **Signer Document → Send Certified Copy** resends to the original signing contact after certification.

On paid plans, choose daily or weekly **Automatic Reminders** on Assignment Create or set `reminder` in the envelope JSON. Each Email signer can receive up to five. With their own access code, signers can use **Set Language (Signer Side)** for future messages and **Stop Reminders (Signer Side)** for this request. Track delivery failures with **Get Notification History**. Opening events are estimates.

Use **Document → Delete → Unassigned Only** for cleanup. It refuses to delete assigned documents. Cancel pending schedules separately. If the daily email limit returns `429 FreePlanEmailLimit`, wait for `Retry-After` and check the document before retrying.

Creating a schedule requires an active paid plan or contract. Scheduled sends accept the complete assignment/envelope body plus `send_at`; persist the returned ID, poll **Scheduled Send → List**, and follow the created assignment/envelope through certification. They reserve no credits; retain a `max_total_credits` ceiling for send time. A free-plan email limit can keep a due send pending with `next_attempt_at` for up to seven days; **Send Now** can return `FreePlanEmailLimit` with `Retry-After`. Use **Document → Cancel** for an independent document awaiting signatures; cancel an open envelope through **Envelope → Cancel**.

### Signer privacy

On paid plans, set **Signer Privacy → Hide Signers** to hide signers from each other, and add **Hide Signer Count** to withhold how many they are. Use the same values in the estimate and the creation; they are fixed afterwards. For envelopes and scheduled sends, add `hide_signers` and `hide_signer_count` to the JSON body. Not available with Digital Certificate signers. When replacing a signer's email or WhatsApp number, **Signer → Update → Cancel Previous Links** disables links already sent that open without a typed code; then use **Resend Notification**.

### Approvals and signer changes

On eligible plans, use the same **Assignment → Approval and Handoff** options for **Estimate Cost** and **Create**. Enter distinct contacts in **Approvers (JSON)**, for example `[{"id":"<contact-id>","verification_method":"Email"}]`. Keep at least one signer.

- Participants use their own code with **Get Workflow (Signer Side)**. Each approver uses **Approve (Signer Side)** to approve without signing or **Decline (Signer Side)** to reject. Signing starts after all approvals. A rejection stops the document.
- **Allow Handoff** lets a verified Email or WhatsApp signer transfer pending documents once. For envelopes use `allow_handoff`. Confirm the document list and channels before using **Hand Off (Signer Side)**.
- Senders use an API key for **Preview Replacement** and **Replace Signer**. Check invitation costs and preserve the order of document IDs. If the API returns 409, preview again before proceeding.

Subscribe to `document_approved`, `approval_rejected`, `signer_handoff` and `signer_replaced` in **Assinafy Trigger**. Use **Signer Document → Download** with the signer code for the pending original PDF. After certification, use **Download Certified Copy** with the link token.

Set an **Idempotency Key** on uploads and on every Create operation that offers it, and repeat the same key after a timeout to get the original result.

## Document retention and email notices

Use an owner API key for **Document Retention**. Start with **Get Period** and **Get Document Status**. On eligible plans, **Set Period** applies to previously finished documents too. **Keep Document** permanently exempts a document. Owners receive at least seven days' notice before hiding.

**Turning retention off does not stop erasure of hidden documents.** Use **List Hidden Documents** and pass the returned `id` to **Restore Document** before erasure starts, normally 30 days after hiding. Restoring also keeps the document. Verification by hash can still succeed after erasure. Check `erased_at` before relying on file availability.

Use **Document → Search → Search Filters → Expand → Awaiting Certification** to identify fully signed documents waiting for certification. For monthly Free plan usage emails, use an API key and select **Plan Limit Near** or **Plan Limit Reached** in **Workspace → Update Notification Preferences**.

## Assinafy Trigger

Activation creates or updates only this workflow's endpoint; deactivation deletes only that endpoint. A workspace supports one endpoint, or up to three on paid plans. On older environments the Trigger falls back to the single subscription.

The URL always carries a credential-derived token. **Verify Signature** also enables Standard Webhooks HMAC-SHA256 verification over the exact raw body, with a five-minute timestamp window and a signing-secret cache of at most 60 seconds. A delivery with an invalid token or signature receives `401` and starts no workflow. Credential-bearing incoming headers are redacted. Protect the endpoint signing secret and deduplicate deliveries by `webhook-id`.

## Supported operations

| Resource | Operations |
| --- | --- |
| Document | Append Tags, Cancel, Create From Template, Delete, Detach Tag, Download Artifact, Download Page, Download Thumbnail, Estimate Cost From Template, Get, Get Activities, Get Notification History, Get Public Info, Get Signing Progress, List, List Statuses, List Tags, List Watchers, Rename, Replace Tags, Search, Send Public Token, Set Watchers, Upload, Verify, Wait Until Ready |
| Document Retention | Get Document Status, Get Period, Keep Document, List Hidden Documents, Restore Document, Set Period |
| Envelope | Create, Estimate Cost, List, Get, Update, Delete, Cancel, Add Document, Remove Document, Get Activities, Resend Notification, Estimate Resend Cost, Download |
| Embedded Signing | List Origins, Add Origin, Update Origin, Remove Origin, Create Session |
| Contract | List, Get, Get Related, Set Terms, Renew, Terminate |
| Scheduled Send | Schedule Assignment, Schedule Envelope, List, Cancel, Send Now |
| Signer | Accept Terms (Signer Side), Confirm Data (Signer Side), Create, Delete, Download Signature (Signer Side), Find by Email, Get, Get Identity Verification (Signer Side), Get Self (Signer Side), List, Set Language (Signer Side), Start Identity Verification (Signer Side), Stop Reminders (Signer Side), Update, Upload Signature (Signer Side), Verify Code (Signer Side) |
| Assignment | Approve (Signer Side), Create, Decide Identity Review, Decline (Signer Side), Download Identity Review Image, Estimate Cost, Estimate Resend Cost, Get Identity Review, Get Sign Page, Get Signer Capacities, Get Workflow (Signer Side), Hand Off (Signer Side), List, List WhatsApp Notifications, Preview Replacement, Replace Signer, Resend Notification, Reset Expiration, Sign (Signer Side) |
| Template | List, Get |
| Team | Add Members, Create, Delete, Get Credential Reach, List, Move Contents, Move Document, Move Envelope, Move Template, Remove Member, Set Credential Reach, Update |
| Tag | Create, List, Update, Delete |
| Field Definition | Create, List, Get, Update, Delete, Validate, Validate Multiple, List Types |
| Signer Document | Get Current, List, Search, Sign Multiple, Decline Multiple, Download, Get Signing Theme, Download Signing Logo, Send Certified Copy, Download Certified Copy, Resend Certified Copy |
| OAuth | Exchange Code, Refresh Token, Revoke Token, Get User Info, Get Metadata |
| Authentication | Change Password, Complete Two-Factor Login, Confirm Authenticator Enrollment, Delete API Key, Get API Key (Masked), Link Social Login, List Two-Factor Methods, Login, Regenerate Recovery Codes, Remove Two-Factor Method, Request Password Reset, Reset Password, Social Login, Start Authenticator Enrollment |
| Workspace | Create, Delete, Delete Logo, Download Logo, Get, Get Account Statistics, Get Current User, Get Identity, Get Notification Preferences, Get Notification Policy, Get Push Preferences, Get Usage, Get Theme, Get User Statistics, List, Update, Update Identity, Update Notification Preferences, Update Notification Policy, Update Push Preferences, Upload Logo |
| Webhook | Create Endpoint, Delete Endpoint, Delete Endpoint by URL, Get Endpoint, Get Endpoint Signing Secret, Get Subscription, Inactivate Subscription, List Dispatches, List Endpoints, List Event Types, Register Subscription, Retry Dispatch, Rotate Endpoint Signing Secret, Test Endpoint, Update Endpoint |

New nodes use version 2. Existing workflows saved with node version 1 keep **Authentication → Create API Key** for compatibility; version 2 does not expose or execute API-key creation.

The complete parameter, authentication, endpoint, media-type, request, response, error and webhook-payload contract is in [docs/OPERATIONS.md](docs/OPERATIONS.md). Lists emit one n8n item per record; mutations returning arrays use `{ "data": [...] }`; successful Assinafy envelopes are unwrapped; binary outputs include metadata; every output remains paired to its input item. The node retries HTTP 429 up to three times. It returns longer waits (over 30 seconds) to the workflow. Other failures, embed sessions and raw OAuth token mutations are single-shot.

## Development

```bash
npm ci
npm run verify:dependencies
npm run build
npm run lint
npm run test:ci
npm run audit:dev
npm run audit:prod
npm run verify:package
```

Run `npm run build && docker compose up -d` for the isolated n8n instance at `http://localhost:5679`. See [CONTRIBUTING.md](CONTRIBUTING.md) for HTTPS OAuth, runtime fixtures, sandbox gates and release verification. Report vulnerabilities through [SECURITY.md](SECURITY.md); never put credentials, real identities or document data in public issues, tests or examples.

## License

[MIT](LICENSE.md)
