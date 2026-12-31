# Changelog

All notable changes to `@assinafy/n8n-nodes-assinafy` will be documented here.
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.20.0] - 2026-12-31

- Include usage counts when listing a document's tags.
- Answer `401` to webhook deliveries with an invalid token or signature, so that they are not retried.
- Discover the OAuth workspace once per execution instead of once per item.
- Keep the HTTP status on the error when a node stops on an API failure.
- Refuse OAuth2 credentials when listing or searching signer documents, which accept an API key or signer access code.
- Omit an empty expiration when creating an assignment.
- Validate an empty answer, and explain how to send numbers and booleans, in Field Definition → Validate.
- Name downloaded page images, thumbnails and signing logos after their actual image format.
- Build with TypeScript 6 and update the local n8n runtime to 3.7.9 and the node CLI to 1.7.5.
- Document the location fields of activity and webhook origins, and refresh the API error descriptions.

## [1.19.0] - 2026-12-29

- Hide signers from each other, and how many they are, when estimating or creating an assignment or a document from a template.
- Cancel links already sent when replacing a signer's email or WhatsApp number.
- Include default document tags when listing templates.
- Send an idempotency key when uploading a document or creating a signer, tag, field, team or workspace.
- Include signing order and embedded signing in template cost estimates.
- Require a signer row when estimating a `collect` assignment, and accept an estimate without field placements.
- Sort tags and webhook dispatches, and sort document and envelope activities by event.
- Return `httpCode`, `code` and `retryAfter` with the error message when a node continues on error.
- Accept full document URLs in the document picker.
- Refuse a Force value that is not a boolean when deleting a workspace.
- Upload and download WebP workspace logos, and clear a workspace color with `null`.
- Require the token in Reset Password.
- Report an unknown workspace in Get Subscription instead of `subscribed: false`.
- Stop retrying a send that exceeds the whole daily email limit.
- Refuse OAuth2 credentials for user administration, and API keys for Get User Info, before any request.
- Document per-document field names and required flags for `collect` entries, and refresh the API schemas.

## [1.18.0] - 2026-12-24

- Send an idempotency key when creating an assignment, so that a retry returns the original assignment without another charge.
- Require a saved signature image when creating an assignment or a document from a template.
- Use Return All or Limit (50 by default) when searching signer documents, filter the search by status, method and order, and filter lists and searches by tag.
- Upload DOC, DOCX and ODT files, which Assinafy converts to PDF.
- Filter document searches by signature method and tags, and include usage counts when listing tags.
- Turn the email about undeliverable signature requests on or off in the notification preferences.
- Update the local n8n runtime to 3.7.6 and align the workflow types, node CLI and package scanner.

## [1.17.0] - 2026-12-22

- Set approvers and allow a one-time signer handoff when estimating or creating a signature request.
- Read participant roles, record approvals, transfer pending documents and preview or replace a pending signer.
- Subscribe to approval, rejection, handoff and replacement events.
- Use the signer access code to download a pending original PDF and reject expired-link pages.
- Require API keys for embedded signing and workspace operations unavailable to OAuth applications.
- Use codex format `1.0` for both n8n nodes.

## [1.16.1] - 2026-12-18

- Update the local n8n runtime to 3.6.8 with Node.js 26.15.1 LTS and align the workflow types, node CLI and package scanner.

## [1.16.0] - 2026-12-18

- Manage workspace document retention, check scheduled hiding dates, keep documents and restore hidden documents with an owner API key.
- Include `awaiting_certification` in document search results on request.
- Configure Free plan usage emails and reject OAuth application credentials for personal email preferences before sending a request.

## [1.15.0] - 2026-12-17

- Move templates between teams and the whole workspace, and filter templates by New status.
- Set signer capacities on template roles and include signer IDs, signing order and embedded settings in assignment estimates.
- Require a scroll declaration when creating an assignment and submit signer confirmations for individual or bulk signing.
- Send the required empty JSON array for virtual signatures in n8n.
- Configure choice fields as menus or radio buttons and manage the workspace two-factor authentication requirement.

## [1.14.1] - 2026-12-14

- Set `nodeVersion` to `2.0` in the Assinafy action node's codex file.
- Mark **Verify Signature** as a required trigger setting while keeping it off by default.

## [1.14.0] - 2026-12-12

- Manage teams, membership, document and envelope visibility, and member credential reach.
- Read and update workspace identity with an owner API key.
- Set automatic reminders, choose a signer language and stop reminders for a request.
- Subscribe to signing deadlines, reminders and invitation delivery, opening and failure events.
- Send copy receiver IDs, infer collect signers from placed fields and validate notification channels and embedded verification methods.
- Restrict document deletion to unassigned documents and return long rate-limit waits to the workflow.

## [1.13.2] - 2026-12-03

- Add Assinafy action node version 2 for new workflows.
- Preserve **Authentication → Create API Key** for workflows saved with node version 1 while keeping it unavailable in version 2.

## [1.13.1] - 2026-12-02

- Document free-plan signer limits and scheduled-send email throttling, including `next_attempt_at` and `Retry-After` behavior.
- Correct workspace feature, statistics, webhook subject, OAuth error and signing error response contracts.
- Clarify that embedded signing supports Email and WhatsApp verification; biometric and digital-certificate signers continue through the hosted flow.
- Update the compatible `cross-spawn` development dependency to 7.1.2.

## [1.13.0] - 2026-11-30

- Add **Document → Cancel** for independent documents awaiting signatures or identity review.
- Return the requested number of list items when **Limit** exceeds the API page cap.
- Remove API-key creation while retaining masked reads and revocation.
- Document scheduled sends, watchers, notification history, signer capacities, envelope resend estimates and JPEG signatures as production operations.
- Update compatible development tooling while preserving the supported n8n runtime.

## [1.12.0] - 2026-11-24

- Add scheduled assignments and envelopes, with listing, cancellation and immediate sending.
- Add document watchers, notification history, signer capacities and envelope resend-cost estimates.
- Support signer capacities in assignment creation/estimation, JPEG signature uploads, document envelope filters and signed page/thumbnail rendering.
- Document environment availability, complete payloads and scheduled-send lifecycles in English and Brazilian Portuguese.
- Update compatible development tooling while preserving the supported n8n runtime.

## [1.11.0] - 2026-11-11

- Add envelope creation, cost estimation, document management, reminders, activity history and ZIP downloads.
- Add embedded-signing origin management and single-use sessions, embedded signer options, template idempotency keys and creation credit ceilings.
- Add workspace usage, notification policy and push preferences, signing-page branding and certified-copy delivery/download operations.
- Add endpoint test deliveries, optional signing-secret rotation overlap, envelope filters and document/contract/workspace expansions.
- Accept signer contact and terms confirmation fields; continue pagination when the server caps pages below the requested size; reject expired-link HTML downloads.
- Expand request/response schemas and English/Portuguese lifecycle guides; update the Node.js LTS patch and supported development tooling.

## [1.10.1] - 2026-11-02

- Document the current resend-cost response (`total`, per-line `cost`, nullable `credit_balance`, and `has_sufficient_credits`).
- Keep the installation, OAuth, signing, webhook, document-flow, and operation guidance concise in both English and Brazilian Portuguese.
- Update the compatible development tools and pinned GitHub Actions used by verification and release workflows.

## [1.10.0] - 2026-10-28

- Add contract tracking: list and manage terms, link amendments, read contract families, renew and terminate with concurrency preconditions.
- Add eight contract webhook events and four contract notification preferences. Support OAuth signing-secret rotation and deleting legacy endpoints by URL.
- Resume held webhook endpoints on activation, limit signing-secret caching to 60 seconds, and reject invalid signing/activity flags.
- Support template signers by email, preserve signer contact-field clearing, retrieve complete document activity history, and expose supported sort controls.
- Require API-key authentication for biometric review evidence and decisions while retaining OAuth review-summary access.
- Use Node.js 26 LTS for development and release tooling.
- Create GitHub Releases automatically after publication, with release notes and the verified package tarball.

## [1.9.1] - 2026-10-19

### Fixed

- Assignment creation and cost estimates reject `DigitalCertificate` signers unless the assignment method is `virtual`. Template creation and estimates apply the same guard when the template has placed fields, before any chargeable request.

## [1.9.0] - 2026-10-16

### Added

- **Biometric (ID Document + Face Match)** verification (`IdDocumentFaceMatchBasic`) for assignment and template creation and cost estimates.
- **Signer → Get Identity Verification** and **Start Identity Verification**, with explicit biometric-processing consent.
- **Assignment → Get Identity Review**, **Download Identity Review Image** and **Decide Identity Review** for account approval or rejection.
- Five identity-verification and review events in the action and trigger event selectors.
- **Webhook → Delete Endpoint by URL** and an exact URL filter on **List Endpoints**.

### Fixed

- **Signer → Create and Update** preserve letters in alphanumeric CNPJ values while normalizing formatting.
- **Document → Wait Until Ready** recognizes processed documents awaiting identity review or certification; **List** can filter by `pending_identity_review`.

### Changed

- Development and release workflows use Node.js 24.22.0 LTS. The minimum supported runtime remains Node.js 24.21.0.

## [1.8.1] - 2026-10-12

### Fixed

- **Document → Send Public Token** sends `{ "channel": "email", "recipient": "<signer email>" }`, as the API requires; the previous request was rejected with HTTP 400. The API delivers these tokens by email only, so the WhatsApp channel is gone: a workflow saved with it fails with an error asking to switch Channel to Email.
- **Signer → Upload Signature** accepts PNG images only, the format the API accepts.
- **Signer → Confirm Data** sends only `full_name`, `email` and `government_id`. A saved Accept Terms toggle is applied through the accept-terms route; a saved WhatsApp number fails with an error pointing to **Signer → Update**.
- **Signer Document → Download** no longer sends a signer access code to this public route.
- **Assignment → Decline** rejects reasons longer than 2000 characters before calling the API.

### Added

- **Assignment → Reset Expiration → Remove Expiration** sends `expires_at: null`, so the assignment no longer expires.
- **Signer → Create → Government ID** (CPF or CNPJ).
- **Authenticate With** on **Signer Document → List and Search** and **Field Definition → Validate and Validate Multiple**: choose the signer access code (only the code is sent) or the workspace credentials. A blank access code is rejected instead of falling back to the credentials. Validation defaults to the workspace credentials and no longer forwards a leftover access code alongside them.
- After the HTTP 429 retries are exhausted, the error lists the `X-Rate-Limit-Limit`, `X-Rate-Limit-Remaining`, `X-Rate-Limit-Reset` and `Retry-After` values.

### Changed

- **Webhook → Get and Rotate Endpoint Signing Secret** fail before sending the request under OAuth2 authentication, which the API does not allow for these routes.
- **Webhook → List Dispatches** accepts only whole, non-negative From/To timestamps.

## [1.8.0] — 2026-10-07

### Added

- **Webhook → List, Create, Get, Update and Delete Endpoint** manage the workspace's webhook endpoints: 1 per workspace, or up to 3 on paid plans, each with its own URL, events, contact email and signing setting.
- **Webhook → Get Endpoint Signing Secret** and **Rotate Endpoint Signing Secret** (API key only).
- **Webhook → List Dispatches** filters by **Endpoint ID**.
- **Authentication → Complete Two-Factor Login, List Two-Factor Methods, Start Authenticator Enrollment, Confirm Authenticator Enrollment, Regenerate Recovery Codes and Remove Two-Factor Method**.

### Changed

- **Assinafy Trigger** registers its own webhook endpoint on activation and deletes it on deactivation, leaving other endpoints untouched. Where the API offers no webhook endpoints, it keeps using the single workspace subscription.
- **Assinafy Trigger → Verify Signature** enables signing on the endpoint and verifies the Standard Webhooks signature (`webhook-id`, `webhook-timestamp`, `webhook-signature`) over the raw body with the endpoint secret, rejecting timestamps more than five minutes away. A rotated secret is picked up without reactivating the workflow. The credential **Webhook Secret** now only derives the URL token.
- Register, Get and Inactivate Subscription are documented as acting on the workspace's oldest endpoint.
- Development and local runtime use n8n 2.42.4 and `n8n-workflow` 2.42.2; package verification uses `@n8n/scan-community-package` 0.38.0.

## [1.7.8] — 2026-10-05

### Security

- Update compatible transitive dependencies in the development lockfile.
- Replace the release-tag audit bypass with expiring, advisory-specific development exceptions. Production auditing remains strict, and new or critical development advisories fail verification.

## [1.7.7] — 2026-10-01

### Fixed

- Both node codex files use `nodeVersion: "1.0"`, independently of the package version.
- The signer duplicate-email comment uses an English paraphrase of the API error.

## [1.7.6] — 2026-09-25

### Fixed

- **OAuth → Exchange Code, Refresh Token and Revoke Token** send `application/x-www-form-urlencoded` bodies, as the Assinafy OAuth guide specifies.
- A token-endpoint HTTP 429 during n8n's automatic OAuth refresh is no longer retried by the node. Retried API 429s honor `Retry-After` when n8n wraps the error.
- **OAuth → Refresh Token** fails when a successful response has no new refresh token, instead of returning an item that leaves no usable token.

### Changed

- OAuth documentation describes the sliding refresh-token lifetime: every refresh returns a refresh token valid for another 30 days, and a connection expires only after 30 days without a refresh. The guides explain how to disconnect and keep rarely used credentials connected.
- Document verification output documents `agreement_code`.
- Requirements state that Assinafy accepts only TLS 1.2 or higher.

## [1.7.5] — 2026-09-23

### Changed

- Package author contact accepts n8n Creator Portal ownership verification.

## [1.7.4] — 2026-09-23

### Changed

- Maintainer release instructions live in `CONTRIBUTING.md`; the user guides focus on installation and operation.

## [1.7.3] — 2026-09-23

### Changed

- GitHub releases publish to npmjs through trusted publishing with provenance.

## [1.7.2] — 2026-09-23

### Fixed

- npm publishing uses the configured protected environment token.

### Changed

- Release publishing no longer depends on live Assinafy sandbox tests; those tests remain available for opt-in development use.

## [1.7.1] — 2026-09-23

### Fixed

- Public document email tokens use the API's email request field.
- Assignment and template signer notifications can follow the verification method when no channel is selected; assignment creation rejects multiple channels for one signer.
- Virtual assignments accept an empty array of signing items.
- Webhook registration, signer-document declines, and resource picker pagination reject invalid inputs before sending requests.

### Changed

- OAuth setup explains how to request `webhooks:write` for action-node webhook changes.
- Development types match the supported n8n release, and package verification scans source and compiled files.

## [1.7.0] — 2026-09-20

### Added

- Assinafy OAuth2 API credential with PKCE, automatic workspace discovery, and native n8n token refresh.
- OAuth code exchange, refresh, revocation, UserInfo, and protected-resource metadata operations.
- Local n8n Compose setup and HTTPS callback instructions.
- Complete Brazilian Portuguese guide with installation, OAuth, document signing, and the operation index.

### Changed

- Development and GitHub Actions use Node.js 24.21.0 LTS with strict peer-dependency validation.
- The package requires Node.js 24.21.0 or newer and uses the official n8n development tools and runtime.

### Fixed

- Signer email lookup and reuse follow all search pages.
- Pagination reads header names case-insensitively and ignores malformed page counts.
- Signing progress returns unknown counts when the API omits the required summary data.

## [1.6.2] — 2026-09-02

### Fixed

- Both nodes advertise the version declared in `package.json`.

## [1.6.1] — 2026-09-02

### Fixed

- Signer-side sandbox tests accept `ASSINAFY_TEST_SIGNER_ACCESS_CODE` from a signer notification.
- Package validation accepts npm 11's keyed `npm pack --json` output and older array output.

### Added

- Documented signer access codes and their delivery through signer notifications.

### Changed

- HTTP 429 responses are retried for every method with a bounded retry budget and support for `Retry-After`. Other failures are returned after one attempt.
- Example signing URLs in the documentation use the production host.

## [1.5.0] — 2026-08-09

### Added

- Added Assignment `List`, Authentication `Link Social Login`, Signer Document `Search`,
  Workspace `Get Account Statistics`, and Workspace `Get User Statistics`.
- Added request/response documentation for the new operations and a shared schema catalog
  with binary and response-envelope conventions.
- Added `notification_sender_type` to Workspace Create/Update, `force` to Workspace Delete,
  `has_accepted_terms` to Assignment Get Sign Page, and signature reuse control.

### Changed

- Corrected signer Accept Terms and Verify Code to send `signer-access-code` in the query
  string; Verify Code sends only `verification-code` in the JSON body.
- Signer Confirm Data now exposes `full_name`, `email`, `government_id`,
  `whatsapp_phone_number`, and `has_accepted_terms`. Signature uploads reject empty data
  and accept detected PNG or JPEG content.
- Field validation retains configured account authentication when optional signer context is
  supplied.
- Documentation now treats npmjs as the primary registry and uses synthetic identities and
  placeholders throughout.
- Centralized transport now validates base URLs, consistently wraps API failures, retries HTTP
  429 rate limits (including HTTP-date `Retry-After` values), and handles pagination when response
  headers are absent.
- Credential Test and runtime authentication now share the same HTTPS/loopback URL validation and
  reject invalid custom targets before attaching the API key. Credential-optional requests default
  to production only when no credential is selected; selected-credential load failures fail closed.
- Pagination detects repeated pages and enforces a generous page limit instead of allowing an
  upstream proxy that ignores `page` to grow memory indefinitely.
- Binary uploads validate both specific declared MIME type and file signature before making a
  request, while safely inferring allowed content from magic bytes for generic binary MIME data.
- Template document creation enforces the published one-notification-method rule per signer,
  while template cost estimates retain support for pricing both methods and omit create-only
  signer IDs and signing steps.
- The live sandbox harness is sandbox-URL locked, gates every mutation explicitly, cleans up in
  `finally` blocks, and keeps workspace/logo mutations behind a separate disposable-workspace
  gate.

### Fixed

- Removed Node.js 20 from supported build runtimes to satisfy the n8n expression runtime's Node.js requirement.

### CI

- Updated GitHub Actions to the current major releases pinned by full commit SHA, and moved
  CI/release execution to Node.js 24 LTS with least-privilege permissions.
- Added coverage-gated pipelines, production dependency vulnerability checks, package
  content/runtime-entry checks, npmjs provenance publishing, and a GitHub Packages mirror.

## [1.4.0] — 2026-07-20

### Added

- **Document — `Rename`** (`PATCH /documents/{id}`). Renames a document once it has
  finished processing.
- **Document — `Search`** (`GET /accounts/{accountId}/documents/search`). Lightweight
  name/status search that omits the heavy `pages`/`assignment` payload.
- **Workspace — `Get Current User`** (`GET /users/self`). Returns the authenticated
  user and every workspace they can access.
- **Workspace — `Get Theme`** (`GET /accounts/{workspaceId}/theme`). Returns branding
  (name, colors, logo URL).
- **Workspace — `Upload Logo` / `Download Logo` / `Delete Logo`**
  (`POST` / `GET` / `DELETE /accounts/{workspaceId}/logo`). Manage the workspace logo.

### Removed

- **Webhook — `Delete Subscription`.** Use **Inactivate Subscription** to stop deliveries.

### CI

- CI workflow now declares a least-privilege top-level `permissions: contents: read`
  and per-job `timeout-minutes`.

## [1.3.0] — 2026-06-05

### Removed

- **Assignment — `Cancel Signature Request`.** Assinafy provides no cancellation operation.

### Fixed

- **Signer reuse race now handles the real conflict status.** A duplicate-email create
  returns **HTTP 400** (`"Um signatário com este e-mail já existe."`), not 409. `Create`
  (with _Reuse If Exists_) now treats 400 and 409 alike: it re-resolves and returns the
  existing signer instead of surfacing the error.
- **`Verify` (document by hash) now calls the public endpoint with `skipAuth`,** matching the
  other public endpoints, so it works without an API key.
- **Pagination is header-accurate everywhere.** The resource-locator pickers
  (`getDocuments`/`getSigners`/`getTags`/`getTemplates`) now derive the next page from the
  `X-Pagination-Page-Count` header instead of a brittle page-size heuristic.
- **Transport retries transient `429 Too Many Requests`** with bounded exponential backoff,
  honoring a `Retry-After` header, including mid-pagination.

### Changed

- **Trigger signature verification is now opt-in (default off).** Enabling `Verify Signature`
  with a credential Webhook Secret performs an HMAC-SHA256 check and **fails closed** when the
  raw request body is unavailable.
- **`assinafyApiRequestAllItems` honors `skipAuth`** and wraps page errors in `NodeApiError`,
  and `per-page` is clamped to the documented maximum of 100.
- **Signer Document `List` emits one n8n item per document** (was a single bundled item),
  matching every other list operation.

### Refactored (no behaviour change)

- Extracted shared helpers to remove ~6× duplicated list-pagination blocks, ~10× envelope
  unwraps, and duplicated `requireAccessCode` / `normalizeTagFilter` / JSON-parse logic:
  `executeListOperation`, `searchResource`, `asArray` (transport) and `requireAccessCode`,
  `parseJsonParam`, `normalizeTagFilter` (utils). `cleanQs` now also drops empty arrays.

### Tooling

- **CI now runs the Jest suite** (and a Node `20 / 22 / 24` matrix); the publish workflow runs
  lint + tests + build and asserts the git tag matches `package.json` version before publishing.
- Added `engines.node >= 20.19`, pinned `@n8n/node-cli`, bumped `tsconfig` target/lib to ES2022,
  fixed `build:watch` to copy assets (`n8n-node dev`), corrected jest coverage globs, and added a
  coverage floor.

### Documentation & tests

- **New [`docs/OPERATIONS.md`](docs/OPERATIONS.md):** full request/response payload reference for
  all 80 operations across 10 resources.
- Added request-shape tests for resources and operations, Trigger HMAC/lifecycle behavior,
  and list-search pickers.

## [1.2.0] — 2026-05-11

Added signer-side flows authenticated by `signer-access-code` and public operations.

### Added

- **Document — `Get Public Info`** (`GET /public/documents/{id}`, unauthenticated).
- **Document — `Send Public Token`** (`PUT /public/documents/{id}/send-token`).
- **Document — `List Statuses`** (`GET /documents/statuses`).
- **Assignment — `List WhatsApp Notifications`**
  (`GET /documents/{documentId}/assignments/{assignmentId}/whatsapp-notifications`).
- **Assignment — `Get Sign Page` / `Sign` / `Decline`** (signer-side flow over
  `signer-access-code`).
- **Signer — `Get Self`, `Accept Terms`, `Verify Code`, `Confirm Data`,
  `Upload Signature`, `Download Signature`** (signer-side flows).
- **Field Definition** resource (entirely new): `Create`, `List`, `Get`,
  `Update`, `Delete`, `Validate`, `Validate Multiple`, `List Types` — covers
  `POST/GET/PUT/DELETE /accounts/{accountId}/fields(/{fieldId})`, the
  `validate(-multiple)` endpoints, and `GET /field-types`.
- **Signer Document** resource (entirely new, signer-side): `Get Current`,
  `List`, `Sign Multiple`, `Decline Multiple`, `Download` for
  `/signers/{signerId}/document(s)` and the bulk sign/decline endpoints.
- **Authentication** resource (entirely new): `Login`, `Social Login`,
  `Create / Get / Delete API Key`, `Change Password`, `Request Password Reset`,
  `Reset Password`.

### Changed

- **Trigger tear-down switched to the documented inactivate endpoint.**
  Deactivating an `Assinafy Trigger` workflow now calls
  `PUT /accounts/{accountId}/webhooks/inactivate` instead of the previously
  undocumented `DELETE /accounts/{accountId}/webhooks/subscriptions`. The
  trigger's `checkExists` hook now compares URL, contact email, active flag,
  and the full event set, so changing any of those re-registers the
  subscription on workflow re-activation.
- **Webhook — empty subscription detected.** The API returns
  `{ events: [], url: null, is_active: true }` when no subscription has ever
  been registered. The webhook resource now treats that sentinel as "no
  subscription" rather than returning it to callers.
- **Transport — unauthenticated requests.** `assinafyApiRequest` now supports
  a `skipAuth: true` option so the new public and signer-access-code endpoints
  can be called without the `X-Api-Key` header.

### Refactored (no behaviour change)

- `extractRequiredId`, `assertEmail`, `safeJsonParse`, `sanitizeCpf`, and a
  resource-scoped `showOnly` helper were consolidated in
  `nodes/Assinafy/shared/utils.ts`. Duplicates that lived inside `signer.ts`,
  `document.ts`, and `assignment.ts` were removed in favour of the shared
  versions.
- `cleanQs` now accepts an optional list of keys whose `0` values should also
  be dropped, eliminating the bespoke filter-cleanup loop in `webhook.ts`.

## [1.1.1] — 2026-05-06

### Added

- **Signer: Create / Update — CPF field** — Added an optional `CPF` additional field to the Signer Create and Update operations. The value accepts any common CPF format (`123.456.789-00`, `12345678900`, etc.); non-digit characters are stripped before sending, matching the PHP SDK's `sanitizeDocument()` behaviour. CPF is a Brazilian tax ID used by the Assinafy platform for signer identity matching.

## [1.1.0] — 2026-05-06

Three new Document operations and a complete Template resource added.

### Added

- **Document: Create From Template** — `POST /accounts/{accountId}/templates/{templateId}/documents`. Accepts `signers[]` (with `role_id`, `id`, `verification_method`, `notification_methods`), optional `name`, `message`, `expires_at`, and `editor_fields` JSON array.
- **Document: Estimate Cost From Template** — `POST /accounts/{accountId}/templates/{templateId}/documents/estimate-cost`. Same signer shape as Create From Template.
- **Document: Verify** — `GET /documents/{hash}/verify`. Public endpoint that verifies a certificated document by its SHA-1 signature hash.
- **Template** resource (entirely new):
  - **List** — `GET /accounts/{accountId}/templates` with `search`, `status` (`uploading` / `uploaded` / `processing` / `ready` / `failed`), and `sort` filters; supports `Return All`.
  - **Get** — `GET /accounts/{accountId}/templates/{templateId}`.
- **`getTemplates` list-search method** — backs future resource-locator pickers for Template ID fields.

### Fixed

- **Document Upload — multipart boundary** — removed the explicit `Content-Type: multipart/form-data` header from `uploadDocument`. When `FormData` is passed as the request body the HTTP client generates the `Content-Type` header including the required boundary string; setting it explicitly dropped the boundary and caused server-side parse errors.
- **Signer Create — email now optional** — the API allows signers to be created with a WhatsApp phone number and no email address (WhatsApp-only verification flow). The `email` field is no longer required; the node now throws a validation error only when _neither_ email nor `whatsapp_phone_number` is supplied.

### Changed

- **Document List — Signature Method filter** — added `method` (`virtual` / `collect`) filter option to the Document List operation, matching the `?method=` query parameter documented by the API.
- Updated node description to reference the new Template resource.

## [1.0.0] — 2025-01-01

Initial release. Mirrors the surface of the official Assinafy PHP SDK and the public REST API at `https://api.assinafy.com.br/v1/docs`. Published to the GitHub Packages npm registry (`https://npm.pkg.github.com`) under the `@assinafy` scope.

### Added

- **AssinafyApi** credential — `X-Api-Key` authentication, Production / Sandbox / Custom base URL, default account ID, and optional webhook secret for HMAC verification. Credential test calls `GET /accounts/{accountId}`.
- **Assinafy** action node with five resources:
  - **Document** — Upload (multipart PDF), List, Get, Delete, Download Artifact (`original` / `certificated` / `certificate-page` / `bundle`), Download Thumbnail, Download Page, Get Activities, Get Signing Progress, Wait Until Ready.
  - **Signer** — Create, List, Get, Update, Delete, Find by Email.
  - **Assignment** — Create (virtual / collect), Estimate Cost, Reset Expiration, Resend Notification, Estimate Resend Cost, Cancel Signature Request.
  - **Workspace** — Create, List, Get, Update, Delete.
  - **Webhook** — Register / Get / Delete / Inactivate Subscription, List Event Types, List Dispatches, Retry Dispatch.
- Resource-locator pickers for documents and signers backed by `getDocuments` and `getSigners` list-search methods.
- **Assinafy Trigger** webhook node — registers and tears down the workspace webhook subscription on workflow activation, verifies the HMAC-SHA256 signature on each delivery, and emits `{ event, headers, body }` as a workflow item.
- Shared transport helper that authenticates through n8n's `httpRequestWithAuthentication`, unwraps the `{ status, message, data }` response envelope, and follows pagination via the `X-Pagination-*` response headers.

### Changed

- Updated the assignment node against the API so `collect` assignments accept the SDK-compatible `entries` payload and `copy_receivers` are correctly documented as signer IDs.
- Aligned webhook registration defaults and trigger signature verification with the API behavior (`document_prepared` stays in the default event set; only `X-Assinafy-Signature` is trusted for HMAC verification).
- Added guardrails for document uploads (reject empty PDFs and files larger than 25 MB) and signer email validation.
