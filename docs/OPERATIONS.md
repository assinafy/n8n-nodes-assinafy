# Assinafy n8n Node — Operation Reference

Full request/response reference for every operation exposed by the **Assinafy** action node, including signer-side and authentication flows. Account-scoped paths use the **Account ID** from the credential (shown as `{accountId}`). List operations paginate via the `X-Pagination-*` response headers when **Return All** is enabled.

Reference: [Assinafy v1 API documentation](https://api.assinafy.com.br/v1/docs) and [OpenAPI JSON](https://api.assinafy.com.br/v1/docs/openapi.json).

## How to read payloads

Unless a section says otherwise, the HTTP response is a JSON envelope:

```json
{
	"status": 200,
	"message": "",
	"data": "<operation payload>"
}
```

The node unwraps `data`, so each **Example response** below is the n8n JSON output, not the outer transport envelope. List operations emit one n8n item per resource unless the section documents a synthesized wrapper. A mutation that returns an array emits one item shaped as `{ "data": [...] }`. Empty delete responses may be converted to an explicit confirmation such as `{ "deleted": true }`.

Errors keep the API's standard shape and are surfaced by n8n as node errors:

```json
{
	"status": 400,
	"message": "Bad request.",
	"data": null
}
```

The API error families are validation, unauthorized, not found, and server errors. Deletion can additionally return the complete blocker payload below. `PendingDocuments` appears only together with `ActivePaidSubscription`, never alone. `SharedWorkspacePaidPlan` applies to user deletion outside this node when a shared workspace keeps a paid plan; `force` does not lift it.

```json
{
	"status": 400,
	"message": "Cannot delete while restrictions are active.",
	"data": null,
	"restrictions": [
		{
			"code": "ActivePaidSubscription",
			"message": "Account has an active paid subscription.",
			"account_ids": ["<workspace-id>"]
		}
	]
}
```

Requests have a 30-second timeout. HTTP 429 responses are retried at most three times, using bounded exponential backoff when `Retry-After` is absent. If the server requires a wait longer than 30 seconds, the node returns the error immediately. Schedule the next attempt after the indicated time. A daily signer email limit can return `429 FreePlanEmailLimit` for direct sends, envelopes or Send Now. `FreePlanEmailLimitExceeded`, for a send larger than the whole daily limit, is never retried. When the retries are exhausted, the error description lists the response's `X-Rate-Limit-Limit`, `X-Rate-Limit-Remaining`, `X-Rate-Limit-Reset` and `Retry-After` values. Other failures are not retried. Embedded-session creation and OAuth code exchange, refresh, and revocation are never automatically replayed, including after HTTP 429 and including the refresh n8n performs for the OAuth2 credential. Avoid workflow-level retries of single-use tokens or mutations whose outcome is unknown.

With **On Error** set to continue, the failed item is `{ error, httpCode?, code?, retryAfter? }`: the message, the HTTP status, the API's error code such as `PlanRestricted`, and the `Retry-After` header. Each optional field is present only when the API sent it. Branch on `code` or `httpCode`, not on the message.

Binary endpoints do not use the JSON envelope in the node output. Their bytes are written to the configured n8n binary property and the JSON side contains only file metadata. Multipart endpoints describe their form parts rather than pretending they have a JSON request body.

The action-node credential is optional for public routes, signer-access-code flows, and calls that supply a Bearer token. When no credential is selected, those requests default to `https://api.assinafy.com.br/v1`. If a selected credential cannot be loaded, the node fails rather than redirecting the request or a Bearer token to production. Select a Sandbox credential to route even an unauthenticated request to `https://sandbox.assinafy.com.br/v1`. Account-scoped and API-key-authenticated operations still require a credential and its Account ID. Custom credential URLs must be absolute HTTPS URLs ending in `/v1` (HTTP is allowed only for loopback hosts) and cannot contain user info, a query, or a fragment; the same validation runs before credential Test and runtime authentication attach the API key. The trigger always requires a credential.

Examples use synthetic placeholders only:

- `<account-id>`, `<workspace-id>`, `<document-id>`, `<signer-id>`, `<government-id>`, `<telephone>`, and similar values are identifiers.
- `<signer-access-code>`, `<verification-code>`, `<access-token>`, `<api-key>`, password, reset-token, and provider-token placeholders represent secrets that must never be logged or committed.
- All example email addresses use the reserved `example.com` domain.

GET requests and bodyless DELETE operations send no request body unless their section explicitly specifies one. Authenticated requests use `Accept: application/json` and either `X-Api-Key: <api-key>` or `Authorization: Bearer <oauth-access-token>`; JSON bodies add `Content-Type: application/json`. Multipart content types and boundaries are generated by the HTTP client. The endpoint paths below are relative to `/v1` unless an absolute URL is shown. Paginated requests add `page` starting at 1 and `per-page=50`, the API maximum. Without Return All, Limit defaults to 50 and is clamped to 1–100; a Limit above 50 reads additional pages and stops at the requested count. Pagination uses page-count headers when present, otherwise the returned per-page header (or a conservative 50-record fallback), so a full page is not mistaken for the end. Other list endpoints describe their own output wrapper. OAuth flat responses are documented separately.

## Shared schema catalog

The following OpenAPI schemas define complete payloads, nested fields, required properties, nullability and allowed values. `$ref` resolves to the named schema in this catalog. `Envelope` is the HTTP wrapper; `DocumentEnvelope` is a group of signing documents. The node unwraps HTTP `data`, preserves unknown fields and wraps array-valued mutations as `{ "data": [...] }`. Examples in operation sections illustrate payloads; these schemas define their full shape.

#### Schema: Envelope

```json
{
  "description": "Standard success wrapper. Operations add their own `data`.",
  "properties": {
    "status": {
      "description": "HTTP status code, mirrored in the body.",
      "type": "integer"
    },
    "message": {
      "description": "Human-readable message; empty on success.",
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: ErrorEnvelope

```json
{
  "description": "Standard error wrapper. `status` mirrors the HTTP status code.",
  "properties": {
    "status": {
      "type": "integer"
    },
    "message": {
      "description": "Human-readable error message.",
      "type": "string"
    },
    "data": {
      "description": "Always `null`.",
      "maxProperties": 0,
      "type": [
        "object",
        "null"
      ]
    },
    "code": {
      "description": "On the refusals a client can act on: see Reading a refusal, and the route's own description.",
      "type": "string",
      "x-only_where_declared": true
    },
    "errors": {
      "description": "On a `400` about a field (a model's validation, a missing or an unknown field): one entry per field in error, or one with `field` `null` about the request as a whole; `message` stays the first entry's. See Reading a refusal.",
      "type": "array",
      "items": {
        "required": [
          "field",
          "code",
          "message"
        ],
        "properties": {
          "field": {
            "description": "The field as sent, a dot for a nested one (`address.line1`) and brackets for an item of a list (`user_ids[0]`); `null` when the request as a whole is refused.",
            "type": [
              "string",
              "null"
            ]
          },
          "code": {
            "description": "`Required`, `UnknownField` or `Invalid`; the contract endpoints have codes of their own.",
            "type": "string"
          },
          "message": {
            "description": "In the platform's language.",
            "type": "string"
          }
        },
        "type": "object"
      },
      "x-only_where_declared": true
    }
  },
  "type": "object"
}
```

#### Schema: SendConflict

```json
{
  "description": "What the error of a send refused with `409` adds, when it takes `max_total_credits` and an `Idempotency-Key`.",
  "properties": {
    "status": {
      "type": "integer"
    },
    "code": {
      "type": "string",
      "enum": [
        "CreditCeilingExceeded",
        "IdempotencyKeyInUse"
      ]
    },
    "total_credits": {
      "description": "With `CreditCeilingExceeded`: what the send costs now.",
      "type": "number"
    },
    "max_total_credits": {
      "description": "With `CreditCeilingExceeded`: the ceiling it was sent with.",
      "type": "number"
    }
  },
  "type": "object"
}
```

#### Schema: ApiKey

```json
{
  "properties": {
    "api_key": {
      "type": [
        "string",
        "null"
      ]
    }
  },
  "type": "object"
}
```

#### Schema: AuthUser

```json
{
  "properties": {
    "id": {
      "type": "string"
    },
    "name": {
      "type": "string"
    },
    "email": {
      "type": "string",
      "format": "email"
    },
    "telephone": {
      "type": [
        "string",
        "null"
      ]
    },
    "government_id": {
      "type": [
        "string",
        "null"
      ]
    },
    "is_email_verified": {
      "type": "boolean"
    },
    "has_accepted_terms": {
      "type": "boolean"
    },
    "language": {
      "description": "The language the user chose for messages, e-mails and app push alerts. `null` until they choose one: each request is then answered in the language of its `Accept-Language` header (see **Language** in the introduction).",
      "type": [
        "string",
        "null"
      ],
      "enum": [
        "pt-BR",
        "en",
        null
      ]
    },
    "is_password_set": {
      "type": "boolean"
    },
    "is_mfa_enabled": {
      "type": "boolean"
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "to_be_deleted_at": {
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: AuthAccount

```json
{
  "properties": {
    "resource": {
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "name": {
      "type": "string"
    },
    "primary_color": {
      "type": [
        "string",
        "null"
      ]
    },
    "secondary_color": {
      "type": [
        "string",
        "null"
      ]
    },
    "notification_sender_type": {
      "type": "string",
      "enum": [
        "User",
        "Account"
      ]
    },
    "require_mfa": {
      "description": "Whether the workspace requires two-factor authentication of its members' logins in the dashboard and in Assinafy's own apps (an owner's setting: `PUT /v1/accounts/{accountId}`). API keys and other applications' OAuth tokens are not affected.",
      "type": "boolean"
    },
    "roles": {
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "is_delete_allowed": {
      "type": "boolean"
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: Signer

```json
{
  "description": "A signing party belonging to a workspace account.",
  "properties": {
    "resource": {
      "description": "Present in single-resource responses.",
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "full_name": {
      "type": "string"
    },
    "email": {
      "type": [
        "string",
        "null"
      ],
      "format": "email"
    },
    "whatsapp_phone_number": {
      "description": "E.164 format; normalized on save. A number written with `+` is read with the country code it names first, and as Brazilian if it isn't valid there; one without `+` is read as a Brazilian area code and number first.",
      "type": [
        "string",
        "null"
      ]
    },
    "government_id": {
      "description": "Signer's normalized CPF (11 digits) or CNPJ (14 characters; may be alphanumeric).",
      "type": [
        "string",
        "null"
      ]
    },
    "has_accepted_terms": {
      "type": "boolean"
    },
    "language": {
      "description": "The language the signer chose on the signing page, kept for their later signature requests in the workspace and for the e-mails sent to them. `null` until they choose one: their e-mails are then in Brazilian Portuguese.",
      "type": [
        "string",
        "null"
      ],
      "enum": [
        "pt-BR",
        "en",
        null
      ]
    }
  },
  "type": "object"
}
```

#### Schema: SignerSelf

```json
{
  "description": "The current signer, as returned by `GET /v1/signers/self`. Extends Signer with the signature-state flags that are only computed for the authenticated signer.",
  "type": "object",
  "allOf": [
    {
      "$ref": "#/components/schemas/Signer"
    },
    {
      "properties": {
        "has_signature": {
          "description": "Whether the signer has a saved signature image stored.",
          "type": "boolean"
        },
        "has_initial": {
          "description": "Whether the signer has a saved initials image stored.",
          "type": "boolean"
        },
        "is_signature_reusable": {
          "description": "Whether the signer opted to reuse their saved signature/initials in future processes. When false, clients should not pre-render the saved image even if `has_signature`/`has_initial` is true.",
          "type": "boolean"
        },
        "verification_method": {
          "description": "How this signature request verifies the signer. `Email`/`Whatsapp` ask for the 6-digit code; `IdDocumentFaceMatchBasic` runs the identity document check instead (see **Identity document verification status**).",
          "type": "string",
          "enum": [
            "Email",
            "Whatsapp",
            "DigitalCertificate",
            "IdDocumentFaceMatchBasic"
          ]
        }
      },
      "type": "object"
    }
  ]
}
```

#### Schema: DocumentPage

```json
{
  "properties": {
    "id": {
      "type": "string"
    },
    "number": {
      "type": "integer"
    },
    "height": {
      "type": "integer"
    },
    "width": {
      "type": "integer"
    },
    "download_url": {
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: DisplaySettings

```json
{
  "description": "A field placement rectangle on a document page. Geometry values are pixels in Assinafy's 150-DPI page image, measured from the upper-left corner. Clients must keep the rectangle within the selected page's width and height; the API does not clamp out-of-bounds values. Send it as an object: text holding a JSON object is read as that object, and any other text (a list, a number, other text, or an object whose `left`, `top`, `width`, `height` or `fontSize` is too large to stamp: `1e400` as a number or as text, or values whose sum overflows) answers `400` (`Give display_settings as an object.`).",
  "required": [
    "left",
    "top",
    "width",
    "height",
    "fontSize"
  ],
  "properties": {
    "left": {
      "description": "Horizontal distance from the page's left edge, in page-image pixels.",
      "type": "number",
      "format": "float",
      "minimum": 0
    },
    "top": {
      "description": "Vertical distance from the page's top edge, in page-image pixels.",
      "type": "number",
      "format": "float",
      "minimum": 0
    },
    "width": {
      "description": "Width of the placement rectangle, in page-image pixels.",
      "type": "number",
      "format": "float",
      "exclusiveMinimum": 0
    },
    "height": {
      "description": "Height of the placement rectangle, in page-image pixels.",
      "type": "number",
      "format": "float",
      "exclusiveMinimum": 0
    },
    "fontFamily": {
      "description": "Font-family presentation metadata.",
      "type": "string"
    },
    "fontSize": {
      "description": "Font size in the 150-DPI page-image coordinate system.",
      "type": "number",
      "format": "float",
      "exclusiveMinimum": 0
    },
    "backgroundColor": {
      "description": "CSS-compatible background-color presentation metadata.",
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: DocumentStatus

```json
{
  "properties": {
    "code": {
      "type": "string"
    },
    "deletable": {
      "type": "boolean"
    }
  },
  "type": "object"
}
```

#### Schema: Document

```json
{
  "description": "A document and its current lifecycle state.",
  "properties": {
    "resource": {
      "description": "Present in single-resource responses.",
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "account_id": {
      "type": "string"
    },
    "template_id": {
      "type": [
        "string",
        "null"
      ]
    },
    "team_id": {
      "description": "The team the document is filed under; `null` when everyone in the workspace sees it. Left out for a signer's access code.",
      "type": [
        "string",
        "null"
      ]
    },
    "name": {
      "type": "string"
    },
    "status": {
      "description": "Status code — see GET /v1/documents/statuses.",
      "type": "string"
    },
    "artifacts": {
      "description": "Artifact download URLs keyed by name. Always `original`, plus `thumbnail` once one exists. A certificated document also carries `certificated`, `certificate-page` and `bundle`, and `pades` when it was signed with a digital certificate — the PAdES version holds the signers' ICP-Brasil signatures, which certification flattens out of the certificated PDF.",
      "required": [
        "original"
      ],
      "properties": {
        "original": {
          "type": "string",
          "format": "uri"
        },
        "thumbnail": {
          "type": "string",
          "format": "uri"
        },
        "certificated": {
          "type": "string",
          "format": "uri"
        },
        "certificate-page": {
          "type": "string",
          "format": "uri"
        },
        "pades": {
          "type": "string",
          "format": "uri"
        },
        "bundle": {
          "type": "string",
          "format": "uri"
        }
      },
      "type": "object"
    },
    "is_closed": {
      "type": "boolean"
    },
    "signing_url": {
      "type": "string"
    },
    "verification_code": {
      "description": "The code printed on the certificate page. Anyone can check it with `GET /v1/documents/{verification_code}/verify` or on `verification_url`. `null` until the document is `certificated`, and on documents certificated before verification codes existed.",
      "type": [
        "string",
        "null"
      ]
    },
    "verification_url": {
      "description": "The public verification page for this document. `null` until the document is `certificated`.",
      "type": [
        "string",
        "null"
      ],
      "format": "uri"
    },
    "decline_reason": {
      "type": [
        "string",
        "null"
      ]
    },
    "declined_by": {
      "oneOf": [
        {
          "$ref": "#/components/schemas/Signer"
        },
        {
          "type": "null"
        }
      ]
    },
    "tags": {
      "description": "The workspace's labels on the document. Always empty when the signer reads it with their code.",
      "type": "array",
      "items": {
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "color": {
            "description": "6-char hex without leading #.",
            "type": [
              "string",
              "null"
            ]
          }
        },
        "type": "object"
      }
    },
    "assignment": {
      "description": "The document's assignment, or `null` before one is created. The server decides when it is included, whatever `expand` the request sends: the document list, `GET /v1/documents/{documentId}`, the signer's document list and document creation from a template always include it; `/documents/search` and the upload response never do. Only the rename, cancel and team-move responses follow `?expand=assignment`.",
      "oneOf": [
        {
          "$ref": "#/components/schemas/Assignment"
        },
        {
          "type": "null"
        }
      ]
    },
    "pages": {
      "description": "The document's pages. Included on the same responses as `assignment`, and also on the upload response.",
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/DocumentPage"
      }
    },
    "awaiting_certification": {
      "description": "Only on `GET /v1/accounts/{accountId}/documents/search?expand=awaiting_certification`, not in other document lists or webhooks: whether everyone has signed and the document only waits to be certificated. Its `status` is still `pending_signature` then, and becomes `certificating` when the certification starts.",
      "type": "boolean"
    },
    "envelope_id": {
      "description": "Only on `GET /v1/documents/{documentId}?expand=envelope_id` read by the workspace, not in document lists or webhooks, so their payloads keep their shape: the envelope this document is in, or `null` for a document sent on its own, taken out of its envelope, or whose envelope was deleted.",
      "type": [
        "string",
        "null"
      ]
    },
    "envelope": {
      "description": "Only on `GET /v1/documents/{documentId}?expand=envelope` read by the workspace and `GET /v1/sign?expand=envelope` or `GET /v1/signers/{signerId}/document?expand=envelope` read with the signer's code, not in document lists or webhooks: the envelope this document is in, or `null` for a document sent on its own, taken out of its envelope, or whose envelope was deleted. The signer's reads name the envelope their code belongs to even when the code's own document was taken out, since the code still reaches the rest.",
      "required": [
        "id",
        "name"
      ],
      "properties": {
        "id": {
          "type": "string"
        },
        "name": {
          "type": "string"
        }
      },
      "type": [
        "object",
        "null"
      ]
    },
    "has_contract": {
      "description": "Only on `GET /v1/documents/{documentId}` read by the workspace, while the environment has contract tracking on: not with a signer's access code, not in document lists or webhooks, and left out when the lookup fails, so a missing key means unknown. Whether `GET /v1/accounts/{accountId}/documents/{documentId}/contract` answers with contract terms, the document's own or those of a contract it amends whose document still exists, so a page can lay out the contract section before reading it.",
      "type": "boolean"
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "updated_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: SigningDocument

```json
{
  "description": "The document as its signer reads it with the access code: the document with `current_signer`, `is_signer_access_closed` and `certified_copy`. Once the code is closed, only `id`, `name`, `status` and these three, and `envelope` when asked for. A document its workspace's retention period erased reads with an empty `name`.",
  "required": [
    "id",
    "name",
    "status",
    "current_signer",
    "is_signer_access_closed",
    "certified_copy"
  ],
  "type": "object",
  "allOf": [
    {
      "$ref": "#/components/schemas/Document"
    },
    {
      "properties": {
        "current_signer": {
          "description": "This signer. Once the code is closed, only `id`, `verification_method`, `notification_methods` and `completed`.",
          "type": "object",
          "allOf": [
            {
              "$ref": "#/components/schemas/Signer"
            },
            {
              "properties": {
                "verification_method": {
                  "description": "This signature request's verification method.",
                  "type": "string"
                },
                "notification_methods": {
                  "description": "This signature request's notification methods; `null` on requests stored before they were recorded.",
                  "type": [
                    "array",
                    "null"
                  ],
                  "items": {
                    "type": "string"
                  }
                },
                "completed": {
                  "description": "Whether this signer has signed, or this approver approved.",
                  "type": "boolean"
                },
                "role": {
                  "description": "Only for an approver, who approves or rejects instead of signing and never has `allow_handoff`; left out for a signer.",
                  "type": "string",
                  "enum": [
                    "approver"
                  ],
                  "x-only_where_declared": true
                },
                "allow_handoff": {
                  "description": "Only when the sender lets this signer pass the document to another person (`POST /v1/signers/handoff`); left out otherwise.",
                  "type": "boolean",
                  "enum": [
                    true
                  ],
                  "x-only_where_declared": true
                }
              },
              "type": "object"
            }
          ]
        },
        "is_signer_access_closed": {
          "description": "Whether the code is closed.",
          "type": "boolean"
        },
        "require_scroll_to_end": {
          "description": "Only on `GET /v1/sign` with `?expand=require_scroll_to_end`, while the code is open: whether the document was sent with `require_scroll_to_end`. When `true`, the page holds the signing action until the signer has scrolled the document to its end, then signs with `?scrolled_to_end=true`.",
          "type": "boolean"
        },
        "certified_copy": {
          "description": "Whether the signer can ask for the certified copy again (`POST /v1/sign/certified-copy`).",
          "required": [
            "available",
            "notification_method",
            "resends_left"
          ],
          "properties": {
            "available": {
              "description": "Whether it can be asked for; never once its workspace's retention period erases the document.",
              "type": "boolean"
            },
            "notification_method": {
              "description": "The channel it goes on; `null` when there is none.",
              "type": [
                "string",
                "null"
              ],
              "enum": [
                "Email",
                "Whatsapp",
                null
              ]
            },
            "resends_left": {
              "description": "WhatsApp re-sends left; `null` for e-mail.",
              "type": [
                "integer",
                "null"
              ]
            }
          },
          "type": "object"
        }
      },
      "type": "object"
    }
  ]
}
```

#### Schema: Account

```json
{
  "description": "A workspace account (organization).",
  "properties": {
    "resource": {
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "name": {
      "type": "string"
    },
    "primary_color": {
      "type": [
        "string",
        "null"
      ]
    },
    "secondary_color": {
      "type": [
        "string",
        "null"
      ]
    },
    "notification_sender_type": {
      "type": "string",
      "enum": [
        "User",
        "Account"
      ]
    },
    "require_mfa": {
      "description": "Whether the workspace requires two-factor authentication of its members' logins in the dashboard and in Assinafy's own apps (an owner's setting: `PUT /v1/accounts/{accountId}`). API keys and other applications' OAuth tokens are not affected.",
      "type": "boolean"
    },
    "roles": {
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "is_delete_allowed": {
      "type": "boolean"
    },
    "limits": {
      "description": "Limits of the workspace's current plan. Returned only by `GET /v1/accounts/{accountId}`, not in account lists. More keys may be added.",
      "properties": {
        "webhook_endpoints": {
          "description": "How many webhook endpoints the workspace can have: `1`, or `3` with the Multiple Webhooks feature. Creating one past the limit returns `403`.",
          "type": "integer"
        }
      },
      "type": "object"
    },
    "signing_features": {
      "description": "Only with `?expand=signing_features` on `GET /v1/accounts/{accountId}`: which signing features the workspace's subscription includes now (its plan's and any granted to it), so a client offers only the identity checks, notices, embedded signing and teams it can use. `DigitalCertificate` and `VerificationIdDocumentFaceMatchBasic` gate the `DigitalCertificate` and `IdDocumentFaceMatchBasic` verification methods, `WhatsappNotification` the `Whatsapp` notification method (and so the `Whatsapp` verification method). `false` means creating an assignment, or a document from a template, with that method (or estimating its cost) answers `403`. `Embed` gates embedded signing: with `false`, the embed origins endpoints, `\"embedded\": true` on a signer and minting an embed session answer `403` with code `PlanRestricted`. `true` is not a promise: credits, the assignment's own rules (a `DigitalCertificate` signer needs a `virtual` assignment) and a change of plan still apply. Requires the `account:read` OAuth scope.",
      "required": [
        "DigitalCertificate",
        "VerificationIdDocumentFaceMatchBasic",
        "WhatsappNotification",
        "Embed",
        "Teams"
      ],
      "properties": {
        "DigitalCertificate": {
          "description": "Signing with the signer's own ICP-Brasil certificate.",
          "type": "boolean"
        },
        "VerificationIdDocumentFaceMatchBasic": {
          "description": "Identity check by ID document and face match.",
          "type": "boolean"
        },
        "WhatsappNotification": {
          "description": "Sending signature requests by WhatsApp.",
          "type": "boolean"
        },
        "Embed": {
          "description": "Embedded signing: the signing screen inside your own app (see **Embedded Signing Guide**).",
          "type": "boolean"
        },
        "Teams": {
          "description": "Teams (see **Teams**): without it, creating or changing a team, adding members and filing under one answer `403` with code `PlanRestricted`.",
          "type": "boolean"
        }
      },
      "type": "object"
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: Field

```json
{
  "description": "A reusable field definition.",
  "properties": {
    "resource": {
      "description": "Always `field_definition` in single-resource responses; list items carry none.",
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "name": {
      "type": "string"
    },
    "type": {
      "description": "One of the types `GET /v1/field-types` lists, or a built-in one. A `checkbox` takes `true` (ticked) or `false`; a `choice` takes one of its `choices`, exactly. A required `checkbox` must be `true`.",
      "type": "string"
    },
    "choices": {
      "description": "A pick-one field's options (type `choice`): 2 to 20 different plain texts of up to 100 characters: no line break or other control character, `<`, `>` or HTML entity (`&amp;`), no space at either end, and only characters Windows-1252 has (the certificate prints them in it). Only a `choice` definition has them. On an assignment's item, the choices offered when the assignment was created: editing the definition changes them for later assignments only.",
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "display": {
      "description": "How a pick-one (type `choice`) is shown on the signing page: `menu`, a dropdown, or `radio`, one button per choice. Only a `choice` definition has it; on an assignment's item it is the definition's as it is now. The certificate prints the chosen text either way.",
      "type": "string",
      "enum": [
        "menu",
        "radio"
      ]
    },
    "regex": {
      "description": "A pattern, which must compile whatever the type. Only the values of `text`, `personName` and `companyName` fields are checked against it; with one, a value over 10,000 characters is not valid.",
      "type": [
        "string",
        "null"
      ]
    },
    "is_pre_defined": {
      "type": "boolean"
    },
    "is_active": {
      "description": "Whether the field is offered for new placements: the field list leaves an inactive one out unless `include_inactive` is set. Documents and templates already using an inactive field keep working: its values are still validated and signed.",
      "type": "boolean"
    },
    "is_required": {
      "type": "boolean"
    },
    "is_standard": {
      "type": "boolean"
    },
    "is_read_only": {
      "type": "boolean"
    },
    "is_visible": {
      "type": "boolean"
    }
  },
  "type": "object"
}
```

#### Schema: Tag

```json
{
  "description": "A workspace-scoped label. Names are unique per workspace, whatever their case and accents.",
  "properties": {
    "resource": {
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "name": {
      "type": "string"
    },
    "color": {
      "description": "6-char hex without leading #.",
      "type": [
        "string",
        "null"
      ]
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "updated_at": {
      "type": "string",
      "format": "date-time"
    },
    "in_use": {
      "description": "Only when `expand` asks for it, on any tag route: whether a document or template carries the tag, or a template gives it to the documents it creates. In a workspace with teams, asking for it answers `403` to a member who does not see every team.",
      "type": "boolean"
    },
    "documents_count": {
      "description": "Only when `expand` asks for it, on any tag route: how many documents carry the tag. In a workspace with teams, asking for it answers `403` to a member who does not see every team.",
      "type": "integer"
    },
    "templates_count": {
      "description": "Only when `expand` asks for it: how many templates carry the tag, of those the member sees (in a workspace with teams, a template filed under a team counts only for its members, the member who created it, owners and credentials that see every team).",
      "type": "integer"
    },
    "default_for_templates_count": {
      "description": "Only when `expand` asks for it: how many templates give the tag to the documents they create, of those the member sees, as `templates_count` counts them.",
      "type": "integer"
    }
  },
  "type": "object"
}
```

#### Schema: DocumentContract

```json
{
  "description": "The contract terms tracked on a document. Every key below is always present, `null` when it holds no value, except `resource`, `document` and `amendments`, which depend on the response.",
  "required": [
    "document_id",
    "status",
    "counterparty_name",
    "counterparty_taxpayer_id",
    "value",
    "currency",
    "start_date",
    "end_date",
    "auto_renew",
    "renewal_term_months",
    "notice_period_days",
    "term",
    "owner_id",
    "metadata",
    "external_references",
    "created_at",
    "updated_at"
  ],
  "properties": {
    "resource": {
      "description": "On a response that is this contract alone; list items carry none.",
      "type": "string"
    },
    "document_id": {
      "type": "string"
    },
    "status": {
      "type": "string",
      "enum": [
        "draft",
        "active",
        "expired",
        "terminated"
      ]
    },
    "counterparty_name": {
      "type": [
        "string",
        "null"
      ]
    },
    "counterparty_taxpayer_id": {
      "description": "CPF or CNPJ, digits only.",
      "type": [
        "string",
        "null"
      ]
    },
    "value": {
      "description": "Two decimal places at most.",
      "type": [
        "number",
        "null"
      ]
    },
    "currency": {
      "description": "ISO 4217 code; `BRL` when a value is sent without one.",
      "type": [
        "string",
        "null"
      ]
    },
    "start_date": {
      "type": [
        "string",
        "null"
      ],
      "format": "date"
    },
    "end_date": {
      "type": [
        "string",
        "null"
      ],
      "format": "date"
    },
    "auto_renew": {
      "type": "boolean"
    },
    "renewal_term_months": {
      "type": [
        "integer",
        "null"
      ]
    },
    "notice_period_days": {
      "type": [
        "integer",
        "null"
      ]
    },
    "term": {
      "description": "Starts at 1; steps on every renewal, and when `end_date` is set for the first time on stored terms or moved later, except by a termination.",
      "type": "integer"
    },
    "owner_id": {
      "description": "ID of the workspace member who owns the contract. When the owner is no longer a member of the workspace (removed, left, or deleted with their account), the hourly run hands the contract to the first owner who is still an active member, or leaves it without one; an inactive member stays the owner. The contract's e-mails (renewal notice, expiring, expired, renewed) go to the first of the owner and the document's creator who is an active member, as that member's notification preferences allow.",
      "type": [
        "string",
        "null"
      ]
    },
    "metadata": {
      "description": "Up to 50 keys of your own, each holding text of at most 500 characters; `null` when there are none. Values come back exactly as sent. A key ending in `_at`, or `stuck_since`, cannot hold a number.",
      "type": [
        "object",
        "null"
      ],
      "additionalProperties": {
        "type": "string"
      }
    },
    "external_references": {
      "description": "IDs outside systems use for this contract, ordered by system and id (the answer to a write that sends them lists them in the order sent); `[]` when there are none.",
      "type": "array",
      "items": {
        "required": [
          "system",
          "id"
        ],
        "properties": {
          "system": {
            "type": "string"
          },
          "id": {
            "type": "string"
          }
        },
        "type": "object"
      }
    },
    "document": {
      "$ref": "#/components/schemas/Document",
      "description": "Only with `expand=document`: the document the terms are tracked on."
    },
    "amendments": {
      "description": "Only on the contract read and the related read (`GET …/contract`, `GET …/contract/related`), never on the list or on the answer to a write, renewal or termination: the documents that amend, renew or terminate this contract, the applied ones first by `number`, then the pending ones. Those of a team the member does not see are left out.",
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/DocumentContractAmendment"
      }
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "updated_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: DocumentContractInput

```json
{
  "description": "Every attribute is optional and only the ones sent change. `null` clears an attribute, except `auto_renew` (back to `false`) and `currency` (back to `BRL` while a `value` is set); `status` does not accept `null`. An `end_date` moved later, or set where there was none, starts a new `term`.",
  "properties": {
    "status": {
      "description": "On creation any status, so a contract that ended before it was tracked is registered as it ended: `expired` needs an `end_date` in the past, `terminated` its `end_date`; neither is walked by the lifecycle. Afterwards only `draft` or `active` (a contract in force never goes back to `draft`): `expired` and `terminated` are set by the lifecycle and the terminate endpoint; an expired contract is reopened by renewing it or by moving its `end_date` to today or later; a terminated one stays terminated. Left out on creation: `active`.",
      "type": "string",
      "enum": [
        "draft",
        "active",
        "expired",
        "terminated"
      ]
    },
    "counterparty_name": {
      "description": "Emoji are kept.",
      "type": [
        "string",
        "null"
      ],
      "maxLength": 255
    },
    "counterparty_taxpayer_id": {
      "description": "A valid CPF or CNPJ, formatted or not.",
      "type": [
        "string",
        "null"
      ]
    },
    "value": {
      "description": "Two decimal places at most.",
      "type": [
        "number",
        "null"
      ],
      "maximum": 9999999999999.99,
      "minimum": 0
    },
    "currency": {
      "description": "Three letters, such as `BRL` or `USD`, stored in capitals; `BRL` when a `value` is set without one.",
      "type": [
        "string",
        "null"
      ]
    },
    "start_date": {
      "description": "`YYYY-MM-DD`, from the year 1000.",
      "type": [
        "string",
        "null"
      ],
      "format": "date"
    },
    "end_date": {
      "description": "`YYYY-MM-DD`, on or after `start_date`.",
      "type": [
        "string",
        "null"
      ],
      "format": "date"
    },
    "auto_renew": {
      "description": "Whether the hourly run starts the next term the day after `end_date`, by `renewal_term_months`, instead of expiring the contract.",
      "type": [
        "boolean",
        "null"
      ]
    },
    "renewal_term_months": {
      "description": "How far a renewal by the term moves `end_date`; 12 when unset.",
      "type": [
        "integer",
        "null"
      ],
      "maximum": 600,
      "minimum": 1
    },
    "notice_period_days": {
      "description": "Days before `end_date` the notice period starts (`document_contract_renewal_notice`); none when unset.",
      "type": [
        "integer",
        "null"
      ],
      "maximum": 3650,
      "minimum": 0
    },
    "owner_id": {
      "description": "An active member of this workspace.",
      "type": [
        "string",
        "null"
      ]
    },
    "metadata": {
      "description": "Your own fields: up to 50 keys of 1 to 40 letters, digits, `_`, `-` or `.`, each holding plain text of at most 500 characters; no number under a key ending in `_at`, or `stuck_since`.",
      "maxProperties": 50,
      "type": [
        "object",
        "null"
      ],
      "additionalProperties": {
        "type": "string",
        "maxLength": 500
      }
    },
    "external_references": {
      "description": "Replaces the whole list; `[]` or `null` clears it. Two items whose `system` and `id` compare equal case aside are one reference (the first sent is kept); a pair the database takes for one beyond that (accents, `ß` and `ss`) answers `400`.",
      "type": [
        "array",
        "null"
      ],
      "items": {
        "required": [
          "system",
          "id"
        ],
        "properties": {
          "system": {
            "description": "Letters, digits, `_`, `-` and `.`; stored in lower case.",
            "type": "string",
            "maxLength": 64
          },
          "id": {
            "description": "Kept as sent; must not contain emoji or other 4-byte characters.",
            "type": "string",
            "maxLength": 255
          }
        },
        "type": "object"
      },
      "maxItems": 20
    },
    "parent_document_id": {
      "description": "Links the document as an amendment of this contract document, or of any document in its family (resolved to the root); `null` unlinks a pending amendment. With it, the other attributes are the terms the instrument changes, not terms of its own; on a pending amendment a `null` value drops that term from the delta rather than clearing it on the parent.",
      "type": [
        "string",
        "null"
      ]
    },
    "relation_type": {
      "description": "Required on the first link. `amendment` may change `value`, `currency`, `start_date` (effective from, display only), `end_date`, `auto_renew`, `renewal_term_months`, `notice_period_days`, `counterparty_name`, `counterparty_taxpayer_id` and `metadata`; `renewal` only `end_date` and `value`; `termination` only `end_date` (the effective date).",
      "type": "string",
      "enum": [
        "amendment",
        "renewal",
        "termination"
      ]
    },
    "updated_at": {
      "description": "Optional precondition: the `updated_at` the client read the contract (or this document's amendment link) with, as the API returned it. If the contract or link changed since, nothing is written and the answer is `409` with `code: ContractChanged`. Not sent, or `null`: the write applies whatever changed meanwhile (last write wins). Compared to the second; a fraction of a second, as a JavaScript date prints it, is read and ignored. New terms and a first link have nothing to have read, so sending one answers `409`; on a pending amendment, send the link's own `updated_at` (the GET on that document).",
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: DocumentContractAmendment

```json
{
  "description": "A document that amends, renews or terminates a contract: its link and the terms it changes. The parent's terms take the delta once this document is certificated; until then the parent is untouched. Every key below is always present, `null` when it holds no value, except `resource`.",
  "required": [
    "document_id",
    "document_name",
    "parent_document_id",
    "relation_type",
    "number",
    "status",
    "document_status",
    "apply_error",
    "currency",
    "terms",
    "changes",
    "applied_at",
    "created_at",
    "updated_at"
  ],
  "properties": {
    "resource": {
      "description": "On a response that is this amendment alone; the entries of a contract's `amendments` carry none.",
      "type": "string"
    },
    "document_id": {
      "description": "This document, the instrument.",
      "type": "string"
    },
    "document_name": {
      "description": "This document's name.",
      "type": "string"
    },
    "parent_document_id": {
      "description": "The contract document whose terms change.",
      "type": "string"
    },
    "relation_type": {
      "type": "string",
      "enum": [
        "amendment",
        "renewal",
        "termination"
      ]
    },
    "number": {
      "description": "Position among the parent's applied amendments by signing date; `null` while pending.",
      "type": [
        "integer",
        "null"
      ]
    },
    "status": {
      "description": "`applied` once the delta moved the parent's terms.",
      "type": "string",
      "enum": [
        "pending",
        "applied"
      ]
    },
    "document_status": {
      "description": "This document's own status, so a declined, cancelled or expired instrument shows as such. An instrument applies only while its document is `certificated`: one whose document reads `failed` after it was signed waits, with no `apply_error`, until it is certificated again, and then applies in its place in the signing order.",
      "type": "string"
    },
    "apply_error": {
      "description": "Why a signed instrument has not applied yet, retried every hour: the workspace's plan does not include contract tracking (it applies on the first run after the plan returns), the parent would not take the delta, an instrument signed before this one has not applied yet, one signed after it has already applied (this one then stays blocked: unlink it, and record what it still changes on a new instrument), or an unexpected failure.",
      "type": [
        "string",
        "null"
      ]
    },
    "currency": {
      "description": "The currency of the amounts in `terms` and `changes`. Once applied, the contract's currency at that moment, kept whatever the contract moves to later. While pending (and for an instrument applied before this was kept), the one this instrument moves the contract to, otherwise the contract's. `null` when neither has one.",
      "type": [
        "string",
        "null"
      ]
    },
    "terms": {
      "description": "The delta: only the terms this instrument changes; `null` when it changes none (a termination on the day it is signed). Each comes back as it was sent, a number or a boolean sent as text too.",
      "properties": {
        "value": {
          "type": [
            "number",
            "string"
          ]
        },
        "currency": {
          "type": "string"
        },
        "start_date": {
          "type": "string",
          "format": "date"
        },
        "end_date": {
          "type": "string",
          "format": "date"
        },
        "auto_renew": {
          "type": [
            "boolean",
            "integer",
            "string"
          ]
        },
        "renewal_term_months": {
          "type": [
            "integer",
            "string"
          ]
        },
        "notice_period_days": {
          "type": [
            "integer",
            "string"
          ]
        },
        "counterparty_name": {
          "type": "string"
        },
        "counterparty_taxpayer_id": {
          "type": [
            "string",
            "integer"
          ]
        },
        "metadata": {
          "description": "As sent, a key to remove with `null`; `[]` when the link empties them.",
          "type": [
            "object",
            "array"
          ],
          "items": {},
          "maxItems": 0,
          "additionalProperties": {
            "type": [
              "string",
              "number",
              "boolean",
              "null"
            ]
          }
        }
      },
      "type": [
        "object",
        "null"
      ]
    },
    "changes": {
      "description": "Every parent field the roll-up moves, as `{from, to}`: a preview while pending, the record once applied; `null` when it moves none.",
      "type": [
        "object",
        "null"
      ],
      "additionalProperties": {
        "description": "Keyed by the contract's own field.",
        "required": [
          "from",
          "to"
        ],
        "properties": {
          "from": {
            "type": [
              "string",
              "number",
              "boolean",
              "object",
              "null"
            ],
            "additionalProperties": true
          },
          "to": {
            "type": [
              "string",
              "number",
              "boolean",
              "object",
              "null"
            ],
            "additionalProperties": true
          }
        },
        "type": "object"
      }
    },
    "applied_at": {
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "updated_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: SigningUrl

```json
{
  "description": "One entry per signer whose turn has come. The link depends on how the signer gets the invitation: with `Email` it is a page that does not open the document by itself, where the signer asks for their invitation again by e-mail; with `Whatsapp` only it is `null` (the signer has their link in the WhatsApp message). An embedded signer (`embedded: true`) never gets a link: `url` is `null` and the integrator mints an embed session for them instead.",
  "properties": {
    "signer_id": {
      "type": "string"
    },
    "url": {
      "description": "See the schema description. `null` for a signer notified only by WhatsApp and for an embedded signer.",
      "type": [
        "string",
        "null"
      ]
    },
    "embedded": {
      "description": "Whether the signer was marked `embedded` when the assignment was created.",
      "type": "boolean"
    }
  },
  "type": "object"
}
```

#### Schema: AssignmentSigner

```json
{
  "description": "A signer within an assignment: the base Signer plus per-assignment verification/notification details.",
  "type": "object",
  "allOf": [
    {
      "$ref": "#/components/schemas/Signer"
    },
    {
      "properties": {
        "verification_method": {
          "type": [
            "string",
            "null"
          ]
        },
        "notification_methods": {
          "type": [
            "array",
            "null"
          ],
          "items": {
            "type": "string"
          }
        },
        "step": {
          "description": "Sequential signing step (defaults to 1).",
          "type": [
            "integer",
            "null"
          ]
        },
        "notified": {
          "type": [
            "boolean",
            "null"
          ]
        },
        "identity_verification_status": {
          "description": "Latest identity-document verification status; `InReview` means the account must decide it before the document can be certificated.",
          "type": [
            "string",
            "null"
          ],
          "enum": [
            "Pending",
            "InReview",
            "Approved",
            "Declined",
            "Expired",
            "Abandoned",
            null
          ]
        },
        "completed": {
          "description": "Only present in account-owner contexts.",
          "type": [
            "boolean",
            "null"
          ]
        },
        "notification_history": {
          "description": "Per-channel delivery history for this signer (email + WhatsApp), most-recent send order.",
          "type": [
            "array",
            "null"
          ],
          "items": {
            "$ref": "#/components/schemas/NotificationHistoryEntry"
          }
        }
      },
      "type": "object"
    }
  ]
}
```

#### Schema: NotificationHistoryEntry

```json
{
  "description": "A single notification delivery record for a signer channel.",
  "properties": {
    "event": {
      "type": "string"
    },
    "status": {
      "description": "Furthest delivery stage reached. `opened` means the email was opened/clicked or the WhatsApp message was read.",
      "type": "string",
      "enum": [
        "sent",
        "delivered",
        "opened",
        "failed"
      ]
    },
    "error_code": {
      "description": "Why the notification failed. Only set when `status` is `failed`.",
      "type": [
        "string",
        "null"
      ],
      "enum": [
        "MailboxFull",
        "AddressNotFound",
        "AddressSuppressed",
        "ContentRejected",
        "MarkedAsSpam",
        "NotOnWhatsapp",
        "RecipientRestricted",
        "NotSent",
        "Unknown",
        null
      ]
    },
    "error_message": {
      "description": "Human-readable, localized explanation of `error_code`. Only set when `status` is `failed`.",
      "type": [
        "string",
        "null"
      ]
    },
    "sent_at": {
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    },
    "failed_at": {
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: AssignmentItem

```json
{
  "properties": {
    "id": {
      "type": "string"
    },
    "page": {
      "oneOf": [
        {
          "$ref": "#/components/schemas/DocumentPage"
        },
        {
          "type": "null"
        }
      ]
    },
    "signer": {
      "description": "Signer responsible for this item; `null` once their contact is deleted.",
      "oneOf": [
        {
          "$ref": "#/components/schemas/Signer"
        },
        {
          "type": "null"
        }
      ]
    },
    "field": {
      "description": "Field definition associated with the item, with the name and required flag the document was sent with (`field_name` and `field_required` on Create assignment), when it was.",
      "oneOf": [
        {
          "$ref": "#/components/schemas/Field"
        },
        {
          "type": "null"
        }
      ]
    },
    "field_name": {
      "description": "The name this document gave the field, already in `field.name`; `null` when it has the field's own name.",
      "type": [
        "string",
        "null"
      ]
    },
    "display_settings": {
      "$ref": "#/components/schemas/StoredDisplaySettings"
    },
    "value": {
      "$ref": "#/components/schemas/FieldValue",
      "description": "Captured value when completed, as the signer's page sent it; `null` until then. Text for most fields, a boolean for a `checkbox`; a number stays one when sent as one, and only a `signature` or `initial` can hold a list or an object. A signature date the API fills in is its text, and a `virtual` signature reads `SIGNED`."
    },
    "completed": {
      "type": "boolean"
    }
  },
  "type": "object"
}
```

#### Schema: AssignmentSummary

```json
{
  "properties": {
    "signer_count": {
      "type": "integer"
    },
    "completed_count": {
      "type": "integer"
    },
    "signers": {
      "type": "array",
      "items": {
        "type": "object",
        "allOf": [
          {
            "$ref": "#/components/schemas/Signer"
          },
          {
            "properties": {
              "completed": {
                "description": "Whether the signer has finished signing.",
                "type": "boolean"
              }
            },
            "type": "object"
          }
        ]
      }
    }
  },
  "type": "object"
}
```

#### Schema: Assignment

```json
{
  "description": "A request for signers to sign a document.",
  "properties": {
    "resource": {
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "document_id": {
      "description": "The document this assignment belongs to. `null` only if the document was deleted.",
      "type": [
        "string",
        "null"
      ]
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "sender_email": {
      "description": "Email of the user who sent the document; null once that user has deleted their account.",
      "type": [
        "string",
        "null"
      ],
      "format": "email"
    },
    "method": {
      "type": "string",
      "enum": [
        "virtual",
        "collect"
      ]
    },
    "expires_at": {
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    },
    "message": {
      "type": [
        "string",
        "null"
      ]
    },
    "signers": {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/AssignmentSigner"
      }
    },
    "copy_receivers": {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/Signer"
      }
    },
    "items": {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/AssignmentItem"
      }
    },
    "summary": {
      "$ref": "#/components/schemas/AssignmentSummary"
    },
    "signing_urls": {
      "description": "Left out for a read-only member and in what a signer reads.",
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/SigningUrl"
      }
    },
    "hide_signers": {
      "description": "Only on an assignment sent with `hide_signers`: its signers are hidden from each other. A signer's code then reads only their own entries in `signers`, `copy_receivers` and `summary.signers`.",
      "type": "boolean",
      "enum": [
        true
      ]
    },
    "hide_signer_count": {
      "description": "Only on an assignment sent with `hide_signer_count`: a signer's code reads a `summary` that counts only them and a `step` of 1.",
      "type": "boolean",
      "enum": [
        true
      ]
    }
  },
  "type": "object"
}
```

#### Schema: EnvelopeCreateRequest

```json
{
  "description": "An envelope as sent: on creation, and to estimate what creating it would cost.",
  "required": [
    "name",
    "signers",
    "documents"
  ],
  "properties": {
    "name": {
      "description": "What the invitation calls what is being signed, in place of a document's name. `<` is refused (`400`).",
      "type": "string",
      "maxLength": 255,
      "minLength": 1
    },
    "message": {
      "description": "Optional message sent to every signer; their invitation adds the names of the documents they are on.",
      "type": [
        "string",
        "null"
      ]
    },
    "max_total_credits": {
      "description": "Optional ceiling on what this request may spend (`null` or left out, none), as on an assignment: refused with `409` and code `CreditCeilingExceeded`, nothing created or charged, when the envelope's total credits are above it. A value that is not a number of credits, zero or more, answers `400`; numeric text counts, as a form-encoded body sends it. The estimate ignores it.",
      "type": [
        "number",
        "null"
      ],
      "minimum": 0
    },
    "allow_handoff": {
      "description": "Paid plans only. A verified Email or Whatsapp signer can transfer all remaining eligible documents in the envelope, each document once. One invitation is charged, by the original channel, at the price in effect then.",
      "type": [
        "boolean",
        "null"
      ],
      "default": false
    },
    "reminder": {
      "description": "Automatic e-mail reminders, as on an assignment, for the whole envelope: each signer gets one for all their documents of it still to sign, from their invitation, and stopping them stops the envelope's. A document added later takes the envelope's. Left out or `null`, none; anything else answers `400`, and any on the free plan `403` (`PlanRestricted`). The estimate checks it and prices nothing for it.",
      "type": [
        "string",
        "null"
      ],
      "enum": [
        "daily",
        "weekly",
        null
      ]
    },
    "require_signature_image": {
      "description": "`true`: a signer signs only once they have a signature image, as in **Create assignment**, for every document of the envelope; one added later takes the envelope's. A `DigitalCertificate` signer needs none. `false`, `null` or left out, signing as before; anything else answers `400`.",
      "type": [
        "boolean",
        "null"
      ]
    },
    "hide_signers": {
      "description": "Paid plans only (`403`, `PlanRestricted`). `true`: the signers are hidden from each other, as in **Create assignment**, on every document of the envelope; one added later takes the envelope's. Not with a `DigitalCertificate` signer (`400`). `false`, `null` or left out, as before; anything else answers `400`.",
      "type": [
        "boolean",
        "null"
      ]
    },
    "hide_signer_count": {
      "description": "Only with `hide_signers: true` (`400` otherwise): the signers are not told how many they are, as in **Create assignment**; a document added later takes the envelope's.",
      "type": [
        "boolean",
        "null"
      ]
    },
    "signers": {
      "description": "Every signer of the envelope, once, by id: up to 20. They all sign at once: an envelope takes no `step`.",
      "type": "array",
      "items": {
        "required": [
          "id"
        ],
        "properties": {
          "id": {
            "description": "An existing signer's ID.",
            "type": "string",
            "minLength": 1
          },
          "verification_method": {
            "description": "As on an assignment. A `DigitalCertificate` signer signs only virtual documents, alone on each, each with their certificate, and is charged on each. An `IdDocumentFaceMatchBasic` signer checks their identity once for the whole envelope, and is charged for it once.",
            "type": "string",
            "enum": [
              "Email",
              "Whatsapp",
              "DigitalCertificate",
              "IdDocumentFaceMatchBasic"
            ]
          },
          "notification_methods": {
            "description": "As on an assignment: one method, inferred from `verification_method` when left out.",
            "type": "array",
            "items": {
              "type": "string",
              "enum": [
                "Email",
                "Whatsapp"
              ]
            },
            "maxItems": 1
          },
          "embedded": {
            "description": "As on an assignment: the signer signs inside your app, through an embed session, on every document of the envelope, the ones added later too. Their `signing_urls` entry has no link (`url` is `null`). An embed session minted on any of their documents still waiting for them lists the documents of the envelope they still have to sign, and the code their invitation carries verifies them there.",
            "type": "boolean",
            "default": false
          },
          "sign_as": {
            "description": "As on an assignment: the capacity the signer signs in, here on every document of the envelope they are on, the ones added later too. `Sign`, plain signing, when left out or `null`; any other value prints on their row of each document's certificate page and is read back per document with **Get signer capacities**. Matched exactly; anything else answers `400` naming `signers[i].sign_as`. The estimate checks it and prices nothing for it.",
            "type": [
              "string",
              "null"
            ],
            "enum": [
              "Sign",
              "Approve",
              "Acknowledge",
              "Party",
              "Witness",
              "Intervening",
              "Receipt",
              "IssuerEndorserGuarantor",
              "IssuerEndorserGuarantorSurety",
              "Surety",
              "PartySurety",
              "JointDebtor",
              "PartyJointDebtor",
              "ContractingParty",
              "ContractedParty",
              "Landlord",
              "Tenant",
              "Buyer",
              "Seller",
              "AttorneyInFact",
              "LegalRepresentative",
              "Employer",
              "Employee",
              null
            ]
          }
        },
        "type": "object"
      },
      "maxItems": 20,
      "minItems": 1
    },
    "documents": {
      "description": "The documents, in the order the envelope lists them: up to 20.",
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/EnvelopeDocumentRequest"
      },
      "maxItems": 20,
      "minItems": 1
    }
  },
  "type": "object"
}
```

#### Schema: EnvelopeDocumentRequest

```json
{
  "description": "A document of an envelope, as sent on creation (`documents[]`) and when added.",
  "required": [
    "id",
    "signer_ids"
  ],
  "properties": {
    "id": {
      "description": "A `metadata_ready` document of the workspace with no assignment, filed under the same team as the envelope's other documents, or under none as they are (`400` otherwise).",
      "type": "string",
      "minLength": 1
    },
    "method": {
      "description": "As on an assignment: `virtual` (the default), signed on its virtual page, or `collect`, signed on the fields placed in `entries`.",
      "type": "string",
      "default": "virtual",
      "enum": [
        "virtual",
        "collect"
      ]
    },
    "entries": {
      "description": "Required for `collect`, as on an assignment: the fields placed on each page of the document. Its signers are the ones on its fields, exactly its `signer_ids`.",
      "type": "array",
      "items": {
        "required": [
          "page_id",
          "fields"
        ],
        "properties": {
          "page_id": {
            "description": "A page of the document.",
            "type": "string"
          },
          "fields": {
            "description": "The fields placed on this page. A page with none adds nothing, as on an assignment.",
            "type": "array",
            "items": {
              "required": [
                "signer_id",
                "field_id",
                "display_settings"
              ],
              "properties": {
                "signer_id": {
                  "description": "A signer of the document.",
                  "type": "string"
                },
                "field_id": {
                  "description": "A field definition of the workspace.",
                  "type": "string"
                },
                "display_settings": {
                  "$ref": "#/components/schemas/DisplaySettings"
                },
                "field_name": {
                  "description": "The field's name on this document, shown to the signer in place of its definition's, which stays as it is. Its definition's when left out, `null` or blank. Not text, longer than 255 characters (an emoji counts as about 13) or with HTML, `400`. Not used for a `signature`, `initial` or `signatureDate` field.",
                  "type": [
                    "string",
                    "null"
                  ],
                  "maxLength": 255
                },
                "field_required": {
                  "description": "Whether this document needs the field's value, in place of its definition's `is_required`, which stays as it is: `false`, the signer may leave it empty; `true`, they must fill it. Its definition's when left out or `null`; anything else, `400`. Not used for a `signature`, `initial` or `signatureDate` field, always required.",
                  "type": [
                    "boolean",
                    "null"
                  ]
                }
              },
              "type": "object"
            }
          }
        },
        "type": "object"
      },
      "minItems": 1
    },
    "signer_ids": {
      "description": "The signers of this document, each listed once: on creation, signers listed in `signers`; when added, signers of the envelope's documents.",
      "type": "array",
      "items": {
        "type": "string"
      },
      "minItems": 1
    },
    "expires_at": {
      "description": "This document's expiration, read as on an assignment, at least one hour in the future. Text is read as a date: ISO 8601 is the format to send (a UTC offset in the value is honored, a value without one is read as UTC, and a date alone means 23:59 UTC that day), and text that is a number is Unix time. A number is Unix time in seconds, its fraction dropped. Null, 0, an empty text or leaving it out means no expiration; a value that can't be read as a date answers `400`.",
      "oneOf": [
        {
          "type": "string"
        },
        {
          "type": "number"
        },
        {
          "type": "null"
        }
      ]
    },
    "copy_receiver_ids": {
      "description": "Signer IDs that only receive a copy of this document, as on an assignment.",
      "type": "array",
      "items": {
        "type": "string"
      }
    }
  },
  "type": "object"
}
```

#### Schema: DocumentEnvelope

```json
{
  "description": "Documents sent together to the same signers. Each document keeps its own assignment, status, certificate and downloads.",
  "required": [
    "id",
    "name",
    "message",
    "team_id",
    "documents",
    "counts",
    "created_at"
  ],
  "properties": {
    "resource": {
      "description": "Present in single-resource responses.",
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "name": {
      "type": "string"
    },
    "team_id": {
      "description": "The team of its documents, which share one or none; `null` when everyone in the workspace sees them.",
      "type": [
        "string",
        "null"
      ]
    },
    "message": {
      "type": [
        "string",
        "null"
      ]
    },
    "documents": {
      "description": "The envelope's documents, in the order it lists them.",
      "type": "array",
      "items": {
        "required": [
          "id",
          "position",
          "name",
          "status",
          "artifacts",
          "signers"
        ],
        "properties": {
          "id": {
            "type": "string"
          },
          "position": {
            "description": "The document's place in the envelope's order, from 1.",
            "type": "integer",
            "minimum": 1
          },
          "name": {
            "type": "string"
          },
          "status": {
            "description": "Status code — see GET /v1/documents/statuses.",
            "type": "string"
          },
          "artifacts": {
            "description": "The document's files, as its own read (`GET /v1/documents/{documentId}`) gives them: always `original`, plus `thumbnail` once one exists, and for a certificated document `certificated`, `certificate-page`, `bundle` and, when signed with a digital certificate, `pades`. In the envelope list (`GET /v1/accounts/{accountId}/envelopes`) only `thumbnail`, given without checking that it exists: its URL answers `404` until the thumbnail is generated.",
            "type": "object",
            "additionalProperties": {
              "type": "string"
            }
          },
          "signers": {
            "description": "The document's signers: a signer appears only on the documents they are on.",
            "type": "array",
            "items": {
              "required": [
                "id",
                "full_name",
                "email",
                "whatsapp_phone_number",
                "completed",
                "signed_at"
              ],
              "properties": {
                "id": {
                  "type": "string"
                },
                "full_name": {
                  "type": "string"
                },
                "email": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "whatsapp_phone_number": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "completed": {
                  "description": "Whether they have signed this document.",
                  "type": "boolean"
                },
                "signed_at": {
                  "description": "When they signed this document; `null` until they do.",
                  "type": [
                    "string",
                    "null"
                  ],
                  "format": "date-time"
                }
              },
              "type": "object"
            }
          }
        },
        "type": "object"
      }
    },
    "counts": {
      "description": "How many of its documents are in each status (status code => count); only the statuses present. An envelope has no status of its own. `null` once it lists no document: every one deleted or taken out.",
      "type": [
        "object",
        "null"
      ],
      "additionalProperties": {
        "type": "integer"
      }
    },
    "signing_urls": {
      "description": "One entry per signer, as on an assignment (`SigningUrl`): the link of the document their invitation is sent from while it waits for them, else of their first document that still does (the e-mail page asks that document for the invitation again; any of their links opens the whole envelope). Left out for a read-only member.",
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/SigningUrl"
      }
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: CostEstimateBreakdownItem

```json
{
  "properties": {
    "code": {
      "type": "string"
    },
    "name": {
      "type": "string"
    },
    "cost": {
      "type": "number"
    },
    "quantity": {
      "type": "integer"
    },
    "unit_cost": {
      "type": "number"
    }
  },
  "type": "object"
}
```

#### Schema: CostEstimate

```json
{
  "description": "Cost breakdown for an assignment plus current account balances. `credits` is the sum of `breakdown` (notifications, digital-certificate signatures and identity checks). `total_credits` is what the send will take from the credit balance: `credits`, plus `extra_document_cost` when `needs_extra_document` is true. The extra document is not a `breakdown` line.",
  "required": [
    "documents",
    "credits",
    "needs_extra_document",
    "extra_document_cost",
    "total_credits",
    "breakdown",
    "document_balance",
    "credit_balance",
    "has_sufficient_resources",
    "blocking_reason",
    "message"
  ],
  "properties": {
    "documents": {
      "description": "Documents consumed: 1, for an assignment as for an envelope, whatever its documents.",
      "type": "integer"
    },
    "credits": {
      "description": "Sum of the `breakdown` costs: notifications, digital-certificate signatures and identity checks. Does not include the extra document.",
      "type": "number"
    },
    "needs_extra_document": {
      "description": "True when the plan's document allowance is exhausted and an extra document will be charged from credits.",
      "type": "boolean"
    },
    "extra_document_cost": {
      "description": "Credits for one extra document. Charged only when `needs_extra_document` is true.",
      "type": "number"
    },
    "total_credits": {
      "description": "Credits the send will consume: `credits`, plus `extra_document_cost` when `needs_extra_document` is true.",
      "type": "number"
    },
    "breakdown": {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/CostEstimateBreakdownItem"
      }
    },
    "document_balance": {
      "description": "Documents left in the plan. `null` when the account's documents are not limited.",
      "type": [
        "number",
        "null"
      ]
    },
    "credit_balance": {
      "description": "Credits available. `null` when the account's credits are not limited.",
      "type": [
        "number",
        "null"
      ]
    },
    "has_sufficient_resources": {
      "description": "Whether creating it would pass its balance checks now: the checks creation itself makes, so a contract that allows overage passes with a low `document_balance` or `credit_balance`.",
      "type": "boolean"
    },
    "blocking_reason": {
      "type": [
        "string",
        "null"
      ],
      "enum": [
        "PendingPayment",
        "InsufficientDocuments",
        "InsufficientCredits",
        null
      ]
    },
    "message": {
      "type": [
        "string",
        "null"
      ]
    }
  },
  "type": "object"
}
```

#### Schema: ResendCostEstimate

```json
{
  "description": "Credits a reminder to one signer will take, and whether the account can pay for it. A reminder uses no document.",
  "properties": {
    "total": {
      "description": "Sum of the `breakdown` costs.",
      "type": "number"
    },
    "breakdown": {
      "type": "array",
      "items": {
        "properties": {
          "code": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "cost": {
            "type": "number"
          }
        },
        "type": "object"
      }
    },
    "credit_balance": {
      "description": "Credits available. `null` when the account's credits are not limited.",
      "type": [
        "number",
        "null"
      ]
    },
    "has_sufficient_credits": {
      "description": "Whether the reminder would pass its credit check now: the check the reminder itself makes, so a contract that allows overage passes with a low `credit_balance`, and a plan whose payment is pending doesn't, whatever the balance.",
      "type": "boolean"
    }
  },
  "type": "object"
}
```

#### Schema: TemplateFieldPlacement

```json
{
  "properties": {
    "id": {
      "type": "string"
    },
    "field_id": {
      "type": "string"
    },
    "role_id": {
      "type": "string"
    },
    "label": {
      "type": "string"
    },
    "display_settings": {
      "$ref": "#/components/schemas/StoredDisplaySettings"
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "updated_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: TemplatePage

```json
{
  "properties": {
    "id": {
      "type": "string"
    },
    "number": {
      "type": "integer"
    },
    "height": {
      "type": "integer"
    },
    "width": {
      "type": "integer"
    },
    "download_url": {
      "type": "string"
    },
    "fields": {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/TemplateFieldPlacement"
      }
    }
  },
  "type": "object"
}
```

#### Schema: TemplateRole

```json
{
  "properties": {
    "id": {
      "type": "string"
    },
    "resource": {
      "description": "Only when a role is created or updated.",
      "type": "string"
    },
    "name": {
      "description": "The `Editor` role is named `TemplateEditor`.",
      "type": "string"
    },
    "assignment_type": {
      "type": "string",
      "enum": [
        "Editor",
        "Signer",
        "CopyReceiver"
      ]
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "updated_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: Template

```json
{
  "description": "A reusable document template.",
  "properties": {
    "resource": {
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "team_id": {
      "description": "The team the template is filed under, all of whose members see it whatever the team's visibility (a `sender` team limits only its documents and envelopes), and under which the documents sent from it go; `null` when everyone in the workspace sees it.",
      "type": [
        "string",
        "null"
      ]
    },
    "name": {
      "type": "string"
    },
    "document_name": {
      "description": "The uploaded file's name. It does not name the documents created from the template: they take the `name` sent to Create from template, or the template's `name`.",
      "type": [
        "string",
        "null"
      ]
    },
    "message": {
      "description": "Default invitation message.",
      "type": [
        "string",
        "null"
      ]
    },
    "status": {
      "description": "As the list's `status` filter takes it: `Uploading` and `Uploaded` while the file is stored, `Processing` while its pages are read, then `Ready`, or `Failed`.",
      "type": "string",
      "enum": [
        "New",
        "Uploading",
        "Uploaded",
        "Processing",
        "Ready",
        "Failed"
      ]
    },
    "pages": {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/TemplatePage"
      }
    },
    "roles": {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/TemplateRole"
      }
    },
    "tags": {
      "type": "array",
      "items": {
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "color": {
            "description": "6-char hex without leading #.",
            "type": [
              "string",
              "null"
            ]
          }
        },
        "type": "object"
      }
    },
    "default_document_tags": {
      "description": "Applied to documents created from this template. Always on **Get template**; the other routes return them only with `expand=default_document_tags`.",
      "type": "array",
      "items": {
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "color": {
            "description": "6-char hex without leading #.",
            "type": [
              "string",
              "null"
            ]
          }
        },
        "type": "object"
      }
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "updated_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: Balance

```json
{
  "description": "A document or credit balance for the current billing cycle.",
  "properties": {
    "balance": {
      "description": "Remaining quantity; null for unlimited.",
      "type": [
        "number",
        "null"
      ]
    },
    "limit": {
      "description": "Allowance per cycle/pool; null when not cycle-limited or unlimited.",
      "type": [
        "number",
        "null"
      ]
    },
    "spent": {
      "description": "Quantity consumed in the current cycle, without what came back from sends whose file could not be processed. Credits: documents past the plan's, notifications, digital certificate signatures and identity document verifications.",
      "type": "number"
    }
  },
  "type": "object"
}
```

#### Schema: AccountUsage

```json
{
  "description": "The workspace's plan and what is left of it.",
  "properties": {
    "plan": {
      "description": "The plan's name. `null` when the subscription has no plan or its plan was retired.",
      "type": [
        "string",
        "null"
      ]
    },
    "type": {
      "description": "`plan` (standard) or `custom_contract` (enterprise via user contract).",
      "type": "string",
      "enum": [
        "plan",
        "custom_contract"
      ]
    },
    "documents_renewal_date": {
      "description": "When the document allowance next renews. On a custom contract, the next boundary of the contract's billing day. `null` while the subscription awaits its first payment, or on a contract with no billing day.",
      "type": [
        "string",
        "null"
      ],
      "format": "date"
    },
    "balances": {
      "description": "Document and credit balances.",
      "properties": {
        "documents": {
          "$ref": "#/components/schemas/Balance"
        },
        "credits": {
          "$ref": "#/components/schemas/Balance"
        }
      },
      "type": "object"
    },
    "features": {
      "description": "The features the subscription includes.",
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/Feature"
      }
    }
  },
  "type": "object"
}
```

#### Schema: WebhookSubscription

```json
{
  "description": "An account's webhook subscription configuration.",
  "properties": {
    "events": {
      "description": "Event types subscribed for delivery.",
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "is_active": {
      "description": "Whether webhook delivery is active.",
      "type": "boolean"
    },
    "is_held": {
      "description": "Whether deliveries are paused after 10 failures in a row (see **Delivery contract**).",
      "type": "boolean"
    },
    "held_since": {
      "description": "When the pause began (Unix timestamp, seconds); `null` while deliveries run.",
      "type": [
        "integer",
        "null"
      ]
    },
    "url": {
      "description": "Webhook endpoint URL; `https` is required for a new or changed URL.",
      "type": [
        "string",
        "null"
      ]
    },
    "email": {
      "description": "Contact email for delivery notices.",
      "type": [
        "string",
        "null"
      ]
    },
    "updated_at": {
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: WebhookEndpoint

```json
{
  "description": "A URL that receives the account's webhook events. Every active endpoint subscribed to an event receives it.",
  "properties": {
    "resource": {
      "description": "Always `activity_event_subscription` in single-resource responses.",
      "type": "string"
    },
    "id": {
      "description": "Endpoint ID.",
      "type": "string"
    },
    "name": {
      "description": "Label to tell endpoints apart.",
      "type": [
        "string",
        "null"
      ]
    },
    "url": {
      "description": "URL that receives the events; `https` is required for a new or changed URL. `null` on an endpoint switched off before it was ever set up.",
      "type": [
        "string",
        "null"
      ],
      "format": "uri"
    },
    "email": {
      "description": "Contact email for delivery-failure notices; `null` as `url`.",
      "type": [
        "string",
        "null"
      ],
      "format": "email"
    },
    "events": {
      "description": "Event types delivered to this endpoint (see **List webhook event types**).",
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "is_active": {
      "description": "Whether events are delivered to this endpoint.",
      "type": "boolean"
    },
    "is_held": {
      "description": "Whether deliveries are paused after 10 failures in a row: we probe the endpoint on a growing schedule and, while it is active, deliver what it missed when it answers (see **Delivery contract**). Sending `url` for an active endpoint, or `is_active: true`, lifts the pause and queues the events it missed oldest first.",
      "type": "boolean"
    },
    "held_since": {
      "description": "When the pause began (Unix timestamp, seconds); `null` while deliveries run.",
      "type": [
        "integer",
        "null"
      ]
    },
    "signing_enabled": {
      "description": "Whether deliveries carry a `webhook-signature` header (see **Webhook Payloads → Verifying signatures**).",
      "type": "boolean"
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "updated_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: EmbedOrigin

```json
{
  "description": "An origin allowed to embed the workspace's signing pages.",
  "properties": {
    "id": {
      "description": "Embed origin ID.",
      "type": "string"
    },
    "resource": {
      "description": "Only when one is created or updated.",
      "type": "string"
    },
    "origin": {
      "description": "Exact `scheme://host[:port]`.",
      "type": "string"
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: EmbedSession

```json
{
  "description": "A single-use embed session for an embedded signer.",
  "properties": {
    "url": {
      "description": "Load this URL in an iframe within 5 minutes. Opening it spends the token.",
      "type": "string"
    },
    "expires_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: EmbedSessionExchange

```json
{
  "description": "What the embed page gets for a session token.",
  "properties": {
    "signer_access_code": {
      "description": "The signer's access code, used by the embed page only.",
      "type": "string"
    },
    "signer_id": {
      "type": "string"
    },
    "document_id": {
      "type": "string"
    },
    "verification_method": {
      "type": "string"
    },
    "embed_origins": {
      "type": "array",
      "items": {
        "type": "string"
      }
    }
  },
  "type": "object"
}
```

#### Schema: WebhookEndpointSecret

```json
{
  "description": "An endpoint's signing secret.",
  "properties": {
    "secret": {
      "description": "Standard Webhooks secret: `whsec_` followed by the base64-encoded key.",
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: WebhookDispatch

```json
{
  "description": "A single webhook delivery-history entry.",
  "properties": {
    "resource": {
      "description": "Always `activity_dispatching_history` in single-resource responses.",
      "type": "string"
    },
    "id": {
      "description": "Dispatch entry ID.",
      "type": "string"
    },
    "event": {
      "description": "Event type that triggered the dispatch; `null` when its activity no longer exists.",
      "type": [
        "string",
        "null"
      ]
    },
    "activity_id": {
      "description": "Internal activity ID associated with the dispatch.",
      "type": "integer"
    },
    "endpoint_id": {
      "description": "ID of the webhook endpoint the delivery was sent to (`null` once that endpoint is deleted).",
      "type": [
        "string",
        "null"
      ]
    },
    "endpoint": {
      "description": "URL that received the request.",
      "type": [
        "string",
        "null"
      ]
    },
    "payload": {
      "description": "JSON payload sent to the endpoint: a WebhookEvent, its dates (`created_at` too) written here as ISO 8601 text. `null` unless the requester is an owner of the workspace.",
      "type": [
        "object",
        "null"
      ],
      "additionalProperties": true
    },
    "delivered": {
      "description": "Whether delivery succeeded.",
      "type": "boolean"
    },
    "webhook_id": {
      "description": "The `webhook-id` header of the request: the same on every attempt of this event to this endpoint.",
      "type": [
        "string",
        "null"
      ]
    },
    "attempt": {
      "description": "Which attempt of this event to this endpoint the entry records, counted from 1.",
      "type": [
        "integer",
        "null"
      ]
    },
    "kind": {
      "description": "`scheduled`: the delivery of the event as it happened; `probe`: the one delivery we send to a paused endpoint to see whether it answers; `manual`: asked for through **Retry webhook delivery** or **Send a test delivery**.",
      "type": "string",
      "enum": [
        "scheduled",
        "probe",
        "manual"
      ]
    },
    "will_retry": {
      "description": "Whether another attempt follows this one. `false` on a delivered entry and on the last attempt of a failed one. It can stay `true` on the last entry when an attempt could not be prepared on our side: that one counts, but leaves no entry.",
      "type": "boolean"
    },
    "duration_ms": {
      "description": "How long the endpoint took to answer or fail, in milliseconds. `null` when no request was sent (a host that does not resolve, an address that is not public) and on entries recorded before it was measured.",
      "type": [
        "integer",
        "null"
      ]
    },
    "http_status": {
      "description": "HTTP status returned (null if connection failed).",
      "type": [
        "integer",
        "null"
      ]
    },
    "response_body": {
      "description": "Endpoint response body; one over 2,000 bytes is cut there and ends in `... (truncated)`. `null` unless the requester is an owner of the workspace.",
      "type": [
        "string",
        "null"
      ]
    },
    "error": {
      "description": "Delivery error message, if any. For an owner of the workspace it can quote the endpoint's response.",
      "type": [
        "string",
        "null"
      ]
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "updated_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: RequestLocation

```json
{
  "description": "Where the address is, when known: any of the keys below.",
  "properties": {
    "city": {
      "type": "string"
    },
    "region": {
      "type": "string"
    },
    "region_code": {
      "type": "string"
    },
    "postal_code": {
      "type": "string"
    },
    "country": {
      "type": "string"
    },
    "continent": {
      "type": "string"
    },
    "latitude": {
      "type": "string"
    },
    "longitude": {
      "type": "string"
    },
    "timezone": {
      "type": "string"
    },
    "metro_code": {
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: WebhookEvent

```json
{
  "description": "Body of every webhook delivery. Timestamps in the body (`created_at`, and the `*_at` fields of `subject`/`object`) are Unix timestamps in seconds, not the ISO strings the REST responses use. `subject` and `object` are serialized from their current state when the delivery is sent.",
  "required": [
    "id",
    "event",
    "created_at",
    "subject",
    "object",
    "account_id"
  ],
  "properties": {
    "id": {
      "description": "ID of the activity that produced the event.",
      "type": "integer"
    },
    "event": {
      "description": "Event type. See **List webhook event types**; `webhook_test` is sent only by **Send a test delivery**.",
      "type": "string"
    },
    "message": {
      "description": "Reserved; currently always `null`.",
      "type": [
        "string",
        "null"
      ]
    },
    "payload": {
      "description": "Event-specific parameters. Events without parameters can carry `[]` or `null`.",
      "type": [
        "object",
        "array",
        "null"
      ],
      "items": {},
      "maxItems": 0,
      "additionalProperties": true
    },
    "origin": {
      "description": "Where the action came from, when it was triggered by a request.",
      "properties": {
        "ip": {
          "description": "`null` when the request carried no client address.",
          "type": [
            "string",
            "null"
          ]
        },
        "location": {
          "$ref": "#/components/schemas/RequestLocation"
        },
        "user-agent": {
          "type": [
            "string",
            "null"
          ]
        }
      },
      "type": [
        "object",
        "null"
      ]
    },
    "created_at": {
      "description": "When the event was recorded (Unix timestamp, seconds).",
      "type": "integer"
    },
    "subject": {
      "description": "Who performed the action: a `User`, `Signer` or `Account` (the endpoint itself in a `webhook_test`; the document itself for `document_expiring`, `document_expired`, `signature_reminder_sent` and an automatic reminder's `signature_requested`), plus a `type` property naming it. An `Account` comes without its members.",
      "type": "object",
      "additionalProperties": true
    },
    "object": {
      "description": "What the action was performed on: a `Document`, `Signer` or `Template` with its relations expanded (the endpoint itself in a `webhook_test`), plus a `type` property naming it.",
      "type": "object",
      "additionalProperties": true
    },
    "account_id": {
      "description": "ID of the account that owns the event.",
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: WebhookEventType

```json
{
  "description": "A subscribable webhook event type.",
  "properties": {
    "id": {
      "description": "Event type code.",
      "type": "string"
    },
    "description": {
      "description": "When the event is triggered.",
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: AccountTheme

```json
{
  "description": "An account's branding theme.",
  "properties": {
    "account_name": {
      "type": "string"
    },
    "primary_color": {
      "description": "Button background: hex color without leading `#`. The platform default when the account set none.",
      "type": "string"
    },
    "secondary_color": {
      "description": "Button text: hex color without leading `#`. The platform default when the account set none.",
      "type": "string"
    },
    "logo": {
      "description": "Absolute URL of the logo for the caller: `/v1/accounts/{accountId}/logo` for workspace members, `/v1/sign/logo` (append `signer-access-code`) for signers. `null` when the account has no logo.",
      "type": [
        "string",
        "null"
      ]
    }
  },
  "type": "object"
}
```

#### Schema: FieldType

```json
{
  "description": "A supported field/validation type.",
  "properties": {
    "type": {
      "type": "string"
    },
    "name": {
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: FieldValidation

```json
{
  "description": "The result of validating a value against a field definition.",
  "properties": {
    "type": {
      "description": "The field's validation type.",
      "type": "string"
    },
    "success": {
      "type": "boolean"
    },
    "error_message": {
      "description": "Empty when valid.",
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: FieldValidationResult

```json
{
  "description": "A per-field result from a multi-field validation.",
  "properties": {
    "field_id": {
      "type": "string"
    },
    "type": {
      "type": "string"
    },
    "success": {
      "type": "boolean"
    },
    "error_message": {
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: DocumentRetentionSetting

```json
{
  "description": "How long the workspace keeps its finished documents before hiding and then erasing them, set by its owners.",
  "required": [
    "period"
  ],
  "properties": {
    "period": {
      "description": "An ISO 8601 period in months: 3, 6, 12, 24 or 60 months; anything else answers `400`. `null`, as every workspace starts, keeps them.",
      "type": [
        "string",
        "null"
      ],
      "enum": [
        "P3M",
        "P6M",
        "P12M",
        "P24M",
        "P60M",
        null
      ]
    }
  },
  "type": "object"
}
```

#### Schema: DocumentRetention

```json
{
  "description": "Where a document stands under its workspace's retention period.",
  "required": [
    "deletes_on",
    "kept"
  ],
  "properties": {
    "deletes_on": {
      "description": "The day the document is hidden, as its owners were told by e-mail seven days before; it is erased thirty days later. `null` while no hiding is announced for it.",
      "type": [
        "string",
        "null"
      ],
      "format": "date"
    },
    "kept": {
      "description": "An owner chose to keep it: it is never hidden or erased for retention.",
      "type": "boolean"
    }
  },
  "type": "object"
}
```

#### Schema: HiddenDocument

```json
{
  "description": "A document the workspace's retention period hid and has not erased yet.",
  "required": [
    "id",
    "name",
    "hidden_on",
    "erases_on"
  ],
  "properties": {
    "id": {
      "type": "string"
    },
    "name": {
      "description": "Its name; `null` only for a document stored without one.",
      "type": [
        "string",
        "null"
      ]
    },
    "hidden_on": {
      "description": "The day it was hidden.",
      "type": "string",
      "format": "date"
    },
    "erases_on": {
      "description": "The day it is erased, thirty days later, while the workspace is on a plan with its own retention period (off it, the erasure waits for the plan); an owner can restore it until then.",
      "type": "string",
      "format": "date"
    }
  },
  "type": "object"
}
```

#### Schema: DocumentVerification

```json
{
  "description": "The verification result for a document looked up by signature hash. When not verified, `is_valid` is false and the fields about the signing are null.",
  "properties": {
    "hash": {
      "type": "string"
    },
    "id": {
      "type": [
        "string",
        "null"
      ]
    },
    "agreement_code": {
      "description": "Agreement code printed on the document certificate.",
      "type": [
        "string",
        "null"
      ]
    },
    "status": {
      "type": [
        "string",
        "null"
      ]
    },
    "page_count": {
      "type": [
        "string",
        "null"
      ]
    },
    "signer_count": {
      "description": "`null` too on a document sent with `hide_signer_count`.",
      "type": [
        "string",
        "null"
      ]
    },
    "completed_count": {
      "description": "As `signer_count`.",
      "type": [
        "integer",
        "null"
      ]
    },
    "completed_at": {
      "description": "When the last signature was made.",
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    },
    "certificated_at": {
      "description": "When certification was first recorded by the document_ready event. Null when no certification event is available, including some historical documents.",
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    },
    "verified_at": {
      "description": "When this check ran (the time of the request). It says nothing about when the document was signed or certified.",
      "type": "string",
      "format": "date-time"
    },
    "is_valid": {
      "type": "boolean"
    },
    "message": {
      "description": "Reason when not valid; for a document its workspace's retention erased, that it is authentic, when it was signed and when it was erased.",
      "type": "string"
    },
    "erased_at": {
      "description": "When the workspace's retention period erased the document: its files, names and signers are gone, and only its hashes and dates remain. `null` otherwise.",
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: DocumentActivity

```json
{
  "description": "A document activity/audit event.",
  "properties": {
    "id": {
      "type": "integer"
    },
    "event": {
      "description": "Event type code.",
      "type": "string"
    },
    "message": {
      "type": "string"
    },
    "payload": {
      "description": "`[]` for the events that record nothing (`document_uploaded`, `document_metadata_ready`, `document_prepared`). Otherwise an event-specific snapshot taken when the event happened, with the same keys as the webhook of that event (see **Webhook Payloads**). The common ones: `user_name` (`assignment_created`, `user_rejected_document`); `signer_full_name` (every `signer_*` and `signature_*` event); `signer_email`, `signer_whatsapp_phone_number` and `notification_method` (the `signature_*` events); `reviewer_name` (identity review decisions); `error_message` (`document_processing_failed`). `message` already carries the actor's name, translated, so clients can show it as is. A `*_at` key inside the payload is returned as an ISO 8601 string here, as in every API response, but as a Unix integer in webhook bodies.",
      "type": [
        "object",
        "array",
        "null"
      ],
      "items": {},
      "maxItems": 0,
      "additionalProperties": true
    },
    "origin": {
      "description": "Request origin when available.",
      "properties": {
        "ip": {
          "description": "`null` when the request carried no client address.",
          "type": [
            "string",
            "null"
          ]
        },
        "location": {
          "$ref": "#/components/schemas/RequestLocation"
        },
        "user-agent": {
          "type": "string"
        }
      },
      "type": [
        "object",
        "null"
      ]
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: EnvelopeActivity

```json
{
  "description": "A document activity of an envelope's trail, naming its document.",
  "required": [
    "document_id",
    "document_name"
  ],
  "type": "object",
  "allOf": [
    {
      "$ref": "#/components/schemas/DocumentActivity"
    },
    {
      "properties": {
        "document_id": {
          "description": "The document the activity is about.",
          "type": "string"
        },
        "document_name": {
          "type": "string"
        }
      },
      "type": "object"
    }
  ]
}
```

#### Schema: WhatsappNotification

```json
{
  "description": "A rendered WhatsApp notification sent for an assignment, split into header/body/buttons as the signer would see them.",
  "properties": {
    "sent_at": {
      "description": "When the message was sent.",
      "type": "string",
      "format": "date-time"
    },
    "header": {
      "type": "string"
    },
    "body": {
      "type": "string"
    },
    "buttons": {
      "type": "array",
      "items": {
        "properties": {
          "text": {
            "description": "The button label shown to the signer.",
            "type": "string"
          }
        },
        "type": "object"
      }
    },
    "phone_number": {
      "description": "Recipient phone (E.164).",
      "type": "string"
    },
    "signer_id": {
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: UserWithAccounts

```json
{
  "description": "The user and the workspaces they belong to, as their login lists them.",
  "properties": {
    "user": {
      "$ref": "#/components/schemas/AuthUser"
    },
    "accounts": {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/AuthAccount"
      }
    }
  },
  "type": "object"
}
```

#### Schema: MfaChallenge

```json
{
  "description": "The user has two-factor authentication on: no access token yet. The login completes with `mfa_token` and a code from a second factor.",
  "required": [
    "mfa_required",
    "mfa_token",
    "methods"
  ],
  "properties": {
    "mfa_required": {
      "description": "Always `true`.",
      "type": "boolean"
    },
    "mfa_token": {
      "description": "Single-use; expires 5 minutes after the login.",
      "type": "string"
    },
    "methods": {
      "description": "The second factors the user set up: `Totp`, an authenticator app.",
      "type": "array",
      "items": {
        "type": "string"
      }
    }
  },
  "type": "object"
}
```

#### Schema: AuthSession

```json
{
  "description": "A JWT access token plus the authenticated user and the accounts they belong to.",
  "required": [
    "access_token",
    "user",
    "accounts"
  ],
  "properties": {
    "access_token": {
      "type": "string"
    },
    "user": {
      "$ref": "#/components/schemas/AuthUser"
    },
    "accounts": {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/AuthAccount"
      }
    }
  },
  "type": "object"
}
```

#### Schema: SignerIdentityReview

```json
{
  "properties": {
    "id": {
      "type": "string"
    },
    "status": {
      "type": "string",
      "enum": [
        "Pending",
        "InReview",
        "Approved",
        "Declined",
        "Expired",
        "Abandoned"
      ]
    },
    "verification_method": {
      "type": "string",
      "enum": [
        "IdDocumentFaceMatchBasic"
      ]
    },
    "reason_codes": {
      "description": "Why the provider sent it to review, in its order. Unknown codes have the code as description.",
      "type": "array",
      "items": {
        "properties": {
          "code": {
            "type": "string"
          },
          "description": {
            "type": "string"
          }
        },
        "type": "object"
      }
    },
    "evidence_available": {
      "type": "boolean"
    },
    "expected": {
      "description": "What the signer was registered with.",
      "properties": {
        "name": {
          "type": [
            "string",
            "null"
          ]
        },
        "cpf": {
          "type": [
            "string",
            "null"
          ]
        }
      },
      "type": [
        "object",
        "null"
      ]
    },
    "document": {
      "description": "What was read from the document.",
      "properties": {
        "type": {
          "type": [
            "string",
            "null"
          ]
        },
        "name": {
          "type": [
            "string",
            "null"
          ]
        },
        "cpf": {
          "type": [
            "string",
            "null"
          ]
        }
      },
      "type": [
        "object",
        "null"
      ]
    },
    "matches": {
      "properties": {
        "cpf": {
          "type": [
            "boolean",
            "null"
          ]
        },
        "name": {
          "description": "Name similarity, 0-1.",
          "type": [
            "number",
            "null"
          ]
        },
        "birth_date": {
          "type": [
            "boolean",
            "null"
          ]
        }
      },
      "type": [
        "object",
        "null"
      ]
    },
    "checks": {
      "type": "array",
      "items": {
        "properties": {
          "name": {
            "type": "string"
          },
          "result": {
            "description": "pass, review, skipped, or a failure result.",
            "type": "string"
          },
          "score": {
            "type": [
              "number",
              "null"
            ]
          },
          "reasons": {
            "type": "array",
            "items": {
              "type": "string"
            }
          }
        },
        "type": "object"
      }
    },
    "images": {
      "description": "The evidence images the reviewer can open with **Signer identity review image**, in display order: `document_front`, `document_back`, `document_pdf`, `face`. Only while `status` is `InReview`; empty once decided.",
      "type": "array",
      "items": {
        "type": "string",
        "enum": [
          "document_front",
          "document_back",
          "document_pdf",
          "face"
        ]
      }
    },
    "ruleset_version": {
      "type": [
        "string",
        "null"
      ]
    },
    "evidence_sha256": {
      "type": [
        "string",
        "null"
      ]
    },
    "reviewed_by": {
      "properties": {
        "id": {
          "type": "string"
        },
        "name": {
          "type": "string"
        }
      },
      "type": [
        "object",
        "null"
      ]
    },
    "reviewed_at": {
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    },
    "review_note": {
      "type": [
        "string",
        "null"
      ]
    },
    "completed_at": {
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: DocumentStatsRow

```json
{
  "description": "One period of the document-funnel KPI series. `period` is `YYYY-MM` (monthly) or `YYYY-MM-DD` (daily); series are zero-filled, no gaps. People who only approve a document are not counted as signature requests. Signature requests come with two independent breakdowns: the `signature_requests_notification_*` counters split them by the channels the signer was notified on — a signer reached on more than one channel counts once per channel, so these add up to at least `signature_requests` — while the `signature_requests_verification_*` counters split them by how the signer's identity is verified, and each request has exactly one verification method.",
  "properties": {
    "period": {
      "description": "`YYYY-MM` (monthly) or `YYYY-MM-DD` (daily).",
      "type": "string"
    },
    "documents_uploaded": {
      "type": "integer"
    },
    "documents_sent": {
      "type": "integer"
    },
    "signature_requests": {
      "type": "integer"
    },
    "signature_requests_notification_email": {
      "description": "Requests notified by e-mail.",
      "type": "integer"
    },
    "signature_requests_notification_whatsapp": {
      "description": "Requests notified by WhatsApp.",
      "type": "integer"
    },
    "signature_requests_verification_email": {
      "description": "Requests verified by an e-mail token.",
      "type": "integer"
    },
    "signature_requests_verification_whatsapp": {
      "description": "Requests verified by a WhatsApp token.",
      "type": "integer"
    },
    "signature_requests_verification_digital_certificate": {
      "description": "Requests signed with the signer's own ICP-Brasil digital certificate.",
      "type": "integer"
    },
    "signature_requests_viewed": {
      "description": "Signature requests whose document was first viewed during the period.",
      "type": "integer"
    },
    "signature_requests_completed": {
      "description": "Signature requests completed by individual signers during the period.",
      "type": "integer"
    },
    "documents_certified": {
      "type": "integer"
    }
  },
  "type": "object"
}
```

#### Schema: NotificationPreferences

```json
{
  "description": "Owner-facing e-mails, keyed by notification type: about documents, and about the plan of the workspaces the user owns. `true` means the e-mail is sent.",
  "properties": {
    "DocumentCompleted": {
      "description": "Every signer has signed and the document is certified.",
      "type": "boolean"
    },
    "SignerDeclined": {
      "description": "A signer declined to sign.",
      "type": "boolean"
    },
    "DocumentCancelled": {
      "description": "The document was cancelled.",
      "type": "boolean"
    },
    "DocumentAboutToExpire": {
      "description": "The signature deadline is approaching.",
      "type": "boolean"
    },
    "DocumentExpired": {
      "description": "The signature deadline passed.",
      "type": "boolean"
    },
    "DocumentExpirationReset": {
      "description": "The signature deadline was extended.",
      "type": "boolean"
    },
    "DocumentProcessingFailed": {
      "description": "An uploaded document could not be processed.",
      "type": "boolean"
    },
    "TemplateProcessingFailed": {
      "description": "A template could not be processed.",
      "type": "boolean"
    },
    "SignerWhatsappFailed": {
      "description": "A WhatsApp notification to a signer could not be delivered.",
      "type": "boolean"
    },
    "SignerEmailFailed": {
      "description": "A signature request e-mail could not be delivered.",
      "type": "boolean"
    },
    "ContractRenewalNotice": {
      "description": "A tracked contract entered its notice period: it is about to end or to renew.",
      "type": "boolean"
    },
    "ContractExpiring": {
      "description": "A tracked contract ends in 45 or in 30 days.",
      "type": "boolean"
    },
    "ContractExpired": {
      "description": "A tracked contract ended without renewal.",
      "type": "boolean"
    },
    "ContractRenewed": {
      "description": "A tracked contract was auto-renewed into its next term.",
      "type": "boolean"
    },
    "PlanLimitNear": {
      "description": "A Free workspace the user owns used most of its month's documents. Sent once a month, by its sends, to each of its owners.",
      "type": "boolean"
    },
    "PlanLimitReached": {
      "description": "A Free workspace the user owns spent its month's last document. Sent once a month, by its sends, to each of its owners.",
      "type": "boolean"
    }
  },
  "type": "object"
}
```

#### Schema: NotificationPolicyEvents

```json
{
  "description": "Every e-mail and push alert, keyed by notification type, but the plan's usage notices (`PlanLimitNear`, `PlanLimitReached`), which each owner switches for themselves (Get my notification preferences). `false` means the workspace never sends it. New keys may be added.",
  "properties": {
    "DocumentCompleted": {
      "type": "boolean"
    },
    "SignerDeclined": {
      "type": "boolean"
    },
    "DocumentCancelled": {
      "type": "boolean"
    },
    "DocumentAboutToExpire": {
      "type": "boolean"
    },
    "DocumentExpired": {
      "type": "boolean"
    },
    "DocumentExpirationReset": {
      "type": "boolean"
    },
    "DocumentProcessingFailed": {
      "type": "boolean"
    },
    "TemplateProcessingFailed": {
      "type": "boolean"
    },
    "SignerWhatsappFailed": {
      "type": "boolean"
    },
    "SignerEmailFailed": {
      "type": "boolean"
    },
    "ContractRenewalNotice": {
      "type": "boolean"
    },
    "ContractExpiring": {
      "type": "boolean"
    },
    "ContractExpired": {
      "type": "boolean"
    },
    "ContractRenewed": {
      "type": "boolean"
    },
    "SignerViewed": {
      "type": "boolean"
    },
    "SignerSigned": {
      "type": "boolean"
    },
    "SignerIdentityReviewRequired": {
      "description": "Turns off the push only; the identity review e-mail is always sent.",
      "type": "boolean"
    }
  },
  "type": "object"
}
```

#### Schema: NotificationPolicy

```json
{
  "description": "The workspace's notification rules, set by its owners.",
  "properties": {
    "editable": {
      "description": "Whether the requesting user is an owner and can change the policy.",
      "type": "boolean"
    },
    "owners_receive_all": {
      "description": "Owners also get the push alerts for every member's documents. Each owner's own preferences still apply.",
      "type": "boolean"
    },
    "events": {
      "$ref": "#/components/schemas/NotificationPolicyEvents"
    }
  },
  "type": "object"
}
```

#### Schema: PushPreferences

```json
{
  "description": "Document alerts sent as push notifications to the user's phones, keyed by notification type. `true` means the push is sent. Separate from the e-mail preferences. New keys may be added.",
  "properties": {
    "SignerViewed": {
      "description": "A signer opened the document for the first time.",
      "type": "boolean"
    },
    "SignerSigned": {
      "description": "A signer signed the document.",
      "type": "boolean"
    },
    "DocumentCompleted": {
      "description": "Every signer has signed and the document is certified.",
      "type": "boolean"
    },
    "SignerDeclined": {
      "description": "A signer declined to sign.",
      "type": "boolean"
    },
    "DocumentAboutToExpire": {
      "description": "The signature deadline is approaching.",
      "type": "boolean"
    },
    "DocumentExpired": {
      "description": "The signature deadline passed.",
      "type": "boolean"
    },
    "SignerIdentityReviewRequired": {
      "description": "A signer's identity awaits the sender's review. The e-mail for this is always sent.",
      "type": "boolean"
    },
    "SignerWhatsappFailed": {
      "description": "A WhatsApp notification to a signer could not be delivered.",
      "type": "boolean"
    }
  },
  "type": "object"
}
```

#### Schema: OAuthTokenRequest

```json
{
  "description": "Body of `POST /v1/oauth/token`. Sent form-encoded per RFC 6749, or as JSON.",
  "required": [
    "grant_type",
    "client_id"
  ],
  "properties": {
    "grant_type": {
      "description": "`urn:ietf:params:oauth:grant-type:token-exchange` is for internal service clients only (Assinafy's own MCP server) — an ordinary confidential or public client authenticates with it and always gets `invalid_client`, exactly as an unrecognized client would. Everyday integrators use `authorization_code` and `refresh_token`.",
      "type": "string",
      "enum": [
        "authorization_code",
        "refresh_token",
        "urn:ietf:params:oauth:grant-type:token-exchange"
      ]
    },
    "code": {
      "description": "Required for `authorization_code`.",
      "type": "string"
    },
    "redirect_uri": {
      "description": "Required for `authorization_code`.",
      "type": "string",
      "format": "uri"
    },
    "code_verifier": {
      "description": "Required for `authorization_code`. RFC 7636: 43-128 characters from [A-Za-z0-9-._~]. Shorter values are rejected with `invalid_grant`.",
      "type": "string"
    },
    "refresh_token": {
      "description": "Required for `refresh_token`.",
      "type": "string"
    },
    "client_id": {
      "type": "string"
    },
    "client_secret": {
      "description": "Confidential clients only. Public clients authenticate with PKCE and are never issued a secret; the token-exchange grant requires a confidential, internal-service client and therefore always requires this.",
      "type": "string"
    },
    "resource": {
      "description": "RFC 8707 resource indicator. For `authorization_code`/`refresh_token`, optional; when present it must be the `resource` value published by /.well-known/oauth-protected-resource and must match the one sent to /authorize, otherwise `invalid_target`. For the token-exchange grant it is REQUIRED and must equal this API's own resource identifier exactly (never a front-end resource such as the MCP server), otherwise `invalid_target`.",
      "type": "string",
      "format": "uri"
    },
    "subject_token": {
      "description": "Token-exchange grant only. Required. The front-end resource's access token being traded in. Must be a live, original (never itself exchanged) token minted for a resource this server issues tokens for, other than this API's own audience.",
      "type": "string"
    },
    "subject_token_type": {
      "description": "Token-exchange grant only. Required; only `urn:ietf:params:oauth:token-type:access_token` is supported.",
      "type": "string",
      "enum": [
        "urn:ietf:params:oauth:token-type:access_token"
      ]
    },
    "requested_token_type": {
      "description": "Token-exchange grant only. Optional; when present it must agree with the only type this server issues.",
      "type": "string",
      "enum": [
        "urn:ietf:params:oauth:token-type:access_token"
      ]
    }
  },
  "type": "object"
}
```

#### Schema: OAuthRevokeRequest

```json
{
  "description": "Body of `POST /v1/oauth/revoke`. Sent form-encoded per RFC 7009, or as JSON.",
  "required": [
    "token",
    "client_id"
  ],
  "properties": {
    "token": {
      "type": "string"
    },
    "token_type_hint": {
      "type": "string",
      "enum": [
        "access_token",
        "refresh_token"
      ]
    },
    "client_id": {
      "type": "string"
    },
    "client_secret": {
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: ScheduledSend

```json
{
  "description": "A **Create assignment** or **Create envelope** request kept until `send_at`, then made as that route makes it, by the member who scheduled it.",
  "required": [
    "id",
    "type",
    "document_ids",
    "status",
    "send_at",
    "next_attempt_at",
    "assignment_id",
    "envelope_id",
    "failure_reason",
    "created_at",
    "processed_at"
  ],
  "properties": {
    "resource": {
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "type": {
      "description": "What it creates.",
      "type": "string",
      "enum": [
        "assignment",
        "envelope"
      ]
    },
    "document_ids": {
      "description": "The documents it sends: one for an assignment, the envelope's for an envelope. A deleted document is left out.",
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "status": {
      "description": "`pending` until `send_at` (or **Send a scheduled send now**); `processing` while its request is being made; then `sent` (the request was made; its invitations go out right after), `failed` or, if cancelled while pending, `cancelled`. A send whose run was interrupted while `processing` made nothing, and fails within about an hour.",
      "type": "string",
      "enum": [
        "pending",
        "processing",
        "sent",
        "cancelled",
        "failed"
      ]
    },
    "send_at": {
      "description": "When it was scheduled to go. It stays as scheduled when the send is postponed (`next_attempt_at`).",
      "type": "string",
      "format": "date-time"
    },
    "next_attempt_at": {
      "description": "Set while a `pending` send is postponed by the free plan's daily signer email limit: when it is tried again, as the limit has room for its invitations then. `null` for a send that was never held back; once the send is over it keeps its last value.",
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    },
    "assignment_id": {
      "description": "The assignment it created, once an `assignment` is `sent`.",
      "type": [
        "string",
        "null"
      ]
    },
    "envelope_id": {
      "description": "The envelope it created, once an `envelope` is `sent`; `null` again once the envelope is deleted.",
      "type": [
        "string",
        "null"
      ]
    },
    "failure_reason": {
      "description": "Why it was not sent, once `failed`: the refusal the create route answered then (no documents or credits left, a signer removed, the document already sent, the plan without Envelopes), that the workspace is being deleted, that the member who scheduled it left the workspace, or that the free plan's daily signer email limit held it back for 7 days after `send_at`. Written in Portuguese.",
      "type": [
        "string",
        "null"
      ]
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "processed_at": {
      "description": "When it was sent, failed or cancelled.",
      "type": [
        "string",
        "null"
      ],
      "format": "date-time"
    }
  },
  "type": "object"
}
```

`DisplaySettings` uses pixels in the document’s 150-DPI page image, measured from the upper-left corner. `left` and `top` must be non-negative; `width`, `height` and `fontSize` must be positive. These five numeric fields are required for a placement. Keep each rectangle within the selected page’s width and height; the API does not clamp out-of-bounds coordinates. `fontFamily` and `backgroundColor` are optional presentation metadata.

`Document.verification_code` identifies the public verification page, and `verification_url` links to it; either can be null on older documents. `has_contract` is returned only by the workspace-authenticated single-document read when contract tracking is enabled: true means the document has terms or belongs to a family with terms. An omitted value is unknown, including when the lookup failed; lists, webhooks and signer-code reads omit it. Document List, Get, signer-side List and Create From Template include `assignment` and `pages`; Search omits both, Upload includes pages but no assignment, and Rename can include assignment through its expansion option.

`DocumentActivity.payload` is the event snapshot, with the same event-specific keys as its webhook. REST activity timestamps, including `*_at` keys inside payloads, are ISO 8601 strings; webhook body timestamps are Unix seconds.

`DocumentContract` and `DocumentContractAmendment` are documented field by field under [Contract schemas](#contract-schemas).

`SignerIdentityReview` is documented in full under [Get Identity Review](#get-identity-review), including every field, nullability and lifecycle state.

#### Schema: Team

```json
{
  "description": "A team of a workspace, for workspaces whose plan includes Teams (others answer creating or changing a team, adding members, and a `team_id` sent, `403` with code `PlanRestricted`; a workspace that loses the feature keeps its teams, still read, unwound and enforced). Its documents and envelopes are seen by its members, or only by their sender, as `visibility` says; its templates by all its members, whatever `visibility` says; owners see every team's.",
  "properties": {
    "resource": {
      "description": "Present in single-resource responses.",
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "name": {
      "type": "string"
    },
    "visibility": {
      "type": "string",
      "enum": [
        "team",
        "sender"
      ]
    },
    "member_ids": {
      "description": "The members' ids, as the member list gives them.",
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "created_at": {
      "type": "string",
      "format": "date-time"
    },
    "updated_at": {
      "type": "string",
      "format": "date-time"
    }
  },
  "type": "object"
}
```

#### Schema: TeamCredentialReach

```json
{
  "description": "A member's credentials in the workspace and whether each sees every team, not only what the member sees. Assinafy's own apps follow their member, as the dashboard does, and are not listed.",
  "properties": {
    "user_id": {
      "description": "Only in Add team members.",
      "type": "string"
    },
    "api_key": {
      "description": "Whether the member's API key, in this workspace, sees every team; `false` without a key.",
      "type": "boolean"
    },
    "oauth_grants": {
      "description": "The member's active OAuth grants of integrations to this workspace.",
      "type": "array",
      "items": {
        "properties": {
          "id": {
            "type": "string"
          },
          "client": {
            "type": [
              "string",
              "null"
            ]
          },
          "workspace_wide": {
            "description": "Whether the grant sees every team.",
            "type": "boolean"
          }
        },
        "type": "object"
      }
    }
  },
  "type": "object"
}
```

#### Schema: Feature

```json
{
  "description": "An add-on feature enabled by a plan or subscription.",
  "properties": {
    "id": {
      "type": "string"
    },
    "code": {
      "description": "Internal feature code.",
      "type": "string"
    },
    "name": {
      "description": "Human-readable feature name.",
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: FieldValue

```json
{
  "description": "What a signer gives a field.",
  "oneOf": [
    {
      "type": [
        "string",
        "number",
        "boolean"
      ]
    },
    {
      "type": "object",
      "additionalProperties": {
        "$ref": "#/components/schemas/FieldValue"
      }
    },
    {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/FieldValue"
      }
    },
    {
      "type": "null"
    }
  ]
}
```

#### Schema: PublicDocument

```json
{
  "description": "What anyone with the document's ID sees of it.",
  "properties": {
    "resource": {
      "type": "string"
    },
    "id": {
      "type": "string"
    },
    "name": {
      "type": "string"
    },
    "page_count": {
      "description": "Number of pages, as text.",
      "type": "string"
    },
    "created_by": {
      "description": "Name of who sent it, or of the workspace.",
      "type": "string"
    }
  },
  "type": "object"
}
```

#### Schema: SignerReplacementPreview

```json
{
  "description": "What passes to a new person when a signer hands off or is replaced.",
  "required": [
    "documents",
    "channels",
    "credits"
  ],
  "properties": {
    "documents": {
      "description": "The pending documents that change hands together, all of the signer's in an envelope. Send their ids back in this order.",
      "type": "array",
      "items": {
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          }
        },
        "type": "object"
      }
    },
    "channels": {
      "description": "How the new person is invited and verified, as the signer was: they need contact details for each.",
      "type": "array",
      "items": {
        "type": "string",
        "enum": [
          "Email",
          "Whatsapp"
        ]
      }
    },
    "credits": {
      "description": "What the new invitation costs the workspace; `0` when it is free or the signer's step has not started yet, and always `0` in the signer's own read.",
      "type": "number"
    }
  },
  "type": "object"
}
```

#### Schema: StoredDisplaySettings

```json
{
  "description": "Where the field sits on the page, as it was sent: a DisplaySettings object, whose numbers come back as text when they were sent as text. Empty (`[]`, an empty text or `null`) for an item with no place on a page, as in a `virtual` assignment.",
  "properties": {
    "left": {
      "type": [
        "number",
        "string"
      ]
    },
    "top": {
      "type": [
        "number",
        "string"
      ]
    },
    "width": {
      "type": [
        "number",
        "string"
      ]
    },
    "height": {
      "type": [
        "number",
        "string"
      ]
    },
    "fontFamily": {
      "type": "string"
    },
    "fontSize": {
      "type": [
        "number",
        "string"
      ]
    },
    "backgroundColor": {
      "type": "string"
    }
  },
  "type": [
    "object",
    "array",
    "string",
    "null"
  ],
  "items": {},
  "maxItems": 0
}
```

#### Schema: AccountIdentityAddress

```json
{
  "description": "The address of the person or company behind a workspace.",
  "properties": {
    "line1": {
      "type": [
        "string",
        "null"
      ]
    },
    "line2": {
      "type": [
        "string",
        "null"
      ]
    },
    "house_number": {
      "type": [
        "string",
        "null"
      ]
    },
    "neighborhood": {
      "type": [
        "string",
        "null"
      ]
    },
    "city": {
      "description": "",
      "type": [
        "string",
        "null"
      ]
    },
    "state": {
      "description": "",
      "type": [
        "string",
        "null"
      ]
    },
    "postal_code": {
      "type": [
        "string",
        "null"
      ]
    }
  },
  "type": "object"
}
```

#### Schema: AccountIdentity

```json
{
  "description": "The person or company behind a workspace: CPF or CNPJ, legal name, address and contact.",
  "properties": {
    "resource": {
      "description": "",
      "type": "string",
      "readOnly": true
    },
    "id": {
      "description": "Identity ID. `null`, as every identity field, until an identity is saved.",
      "type": [
        "string",
        "null"
      ],
      "readOnly": true
    },
    "taxpayer_id": {
      "description": "CPF (11 digits) or CNPJ (14 chars, may be alphanumeric).",
      "type": [
        "string",
        "null"
      ]
    },
    "name": {
      "type": [
        "string",
        "null"
      ]
    },
    "phone_number": {
      "type": [
        "string",
        "null"
      ]
    },
    "email": {
      "type": [
        "string",
        "null"
      ],
      "format": "email"
    },
    "municipal_inscription": {
      "type": [
        "string",
        "null"
      ]
    },
    "state_inscription": {
      "type": [
        "string",
        "null"
      ]
    },
    "company": {
      "type": [
        "string",
        "null"
      ]
    },
    "address": {
      "$ref": "#/components/schemas/AccountIdentityAddress"
    },
    "created_at": {
      "description": "Null until a profile exists.",
      "type": [
        "string",
        "null"
      ],
      "format": "date-time",
      "readOnly": true
    },
    "updated_at": {
      "type": [
        "string",
        "null"
      ],
      "format": "date-time",
      "readOnly": true
    }
  },
  "type": "object"
}
```

## Cross-operation behavior

Signer terms acceptance and OTP verification send `signer-access-code` in the query string. The OTP itself remains in the JSON body as `verification-code`. Five wrong attempts within 15 minutes of the first one lock verification until that window ends. The API returns HTTP 429 even for a correct code during the lock. Documents in the same envelope share the attempt count for that signer. Field validation uses the explicit Authenticate With selection: Workspace Credentials (default) sends the selected credential; Signer Access Code sends only the required code. The Account ID still comes from the configured credential.

### Idempotency keys

**Idempotency Key** (`idempotencyKey`) is an optional string sent unchanged as the `Idempotency-Key` header. It is available on Document Upload and Create From Template, Signer Create, Assignment Create, Envelope Create, Tag Create, Field Definition Create, Team Create and Workspace Create. Use a new value, such as a UUID, for each thing you mean to create, and store it before sending. After a lost response, repeat the request with the same key: the API answers what the first request created and creates nothing, whatever the new body says.

For uploads, signers, tags, fields, teams and workspaces, a key belongs to its user (and OAuth app), workspace and route. A deleted resource answers 404. `409 IdempotencyKeyInUse` means that the first request is still running. A refused request leaves its key free. An OAuth token without the resource's `read` scope has its key ignored. Assignment, envelope and template keys follow the rules in their own sections. With **Reuse If Exists**, Signer Create returns an existing signer before any creation request.

### Where a signer access code comes from

Signer-side operations authenticate with `signer-access-code` instead of the workspace API key. **The node cannot retrieve a signer code with a workspace credential.** It reaches the signer only out of band, in the body of the notification the API sends when an assignment is created (or resent) — by email, or by WhatsApp for a `Whatsapp` signer. Production provides no API-key-authenticated way to read, mint or look one up: holding one is equivalent to being that signer. In sandbox, List WhatsApp Notifications returns simulated button URLs containing the actual test codes; production strips those URLs.

In particular, the `signing_urls` array on an Assignment is **not** a source of access codes. Each entry addresses the web signing page for the _document_ and identifies the signer by email address:

```json
{
	"signer_id": "<signer-id>",
	"url": "https://app.assinafy.com.br/sign/<document-id>?email=signer%40example.com"
}
```

The path segment is the document ID, not a code — passing it as `signer-access-code` returns `401 Credenciais inválidas.` Give that URL to the signer and let the signing page do the rest, or send them there with **Document → Send Public Token** (`PUT /public/documents/{documentId}/send-token`), which resends the existing invitation without renewing its access code.

An n8n workflow therefore drives the signer-side operations only when a code arrives through a step you control — an inbox-reading node, a WhatsApp integration, or a human pasting it in. Use the API-key credential for owner administration, and the OAuth credential for operations permitted by its scopes. See [OAuth](#oauth) for token-specific requirements.

### Verification, notification, and digital-certificate rules

Assignment and template signer rows use `verification_method` (`Email`, `Whatsapp`, `DigitalCertificate`, or `IdDocumentFaceMatchBasic`) and `notification_methods` (`Email` or `Whatsapp`). If both are omitted, both default to `Email`. Create and cost-estimate operations accept exactly one compatible notification channel per signer when supplied; the array shape is historical. When only a verification method is supplied, the API infers its notification channel. Create From Template also infers the verification method when only a notification channel is supplied.

| Verification               | Requirements                                                                                                                                     | Per-signer signature cost                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| `Email`                    | Signer has an email address.                                                                                                                     | 0 credits                                |
| `Whatsapp`                 | Signer has `whatsapp_phone_number`; paid subscription.                                                                                           | 0 credits                                |
| `DigitalCertificate`       | `method: virtual`, Digital Certificate feature (Standard/Pro), signer CPF/CNPJ in `government_id`, and no other signer in the same signing step. | Per-signer fee returned by Estimate Cost |
| `IdDocumentFaceMatchBasic` | ID Document + Face Match feature, valid signer CPF in `government_id`, and explicit consent to biometric processing.                             | Per-signer fee returned by Estimate Cost |

Email notifications cost 0 credits. WhatsApp notifications require the plan feature; their price depends on the plan. Use Estimate Cost for current prices and available resources.

`Email` verification pairs only with Email notification, and `Whatsapp` only with Whatsapp. `DigitalCertificate` and `IdDocumentFaceMatchBasic` accept either channel. Always check the returned cost estimate and `has_sufficient_resources` before creation; fees and plan entitlements are enforced by the API.

Biometric verification opens a hosted capture session after the signer consents. Open the returned URL unchanged, including any fragment, and keep it out of logs and public storage. A Pending session must be reused. Only Expired sessions can be restarted; Declined or Abandoned requires a new document and assignment. InReview lets the signer continue viewing, confirming data and signing, but certification waits for account approval. Once all signers finish, the document remains `pending_identity_review` until all reviews are approved; rejecting one cancels the document and notifies signers and copy receivers. Successful completion still requires `certificated` status and the certified artifact.

For `DigitalCertificate`, a CPF requires that person's e-CPF or an e-CNPJ naming that person as legal representative. A CNPJ requires an e-CNPJ for that company from any representative. Signing is completed through Assinafy's ICP-Brasil A1/A3 browser flow, which completes the signer's virtual assignment item; the ordinary signer **Sign** operation used for placed fields refuses certificate signers. Therefore `DigitalCertificate` requires `method: virtual`. Assignment Create and Estimate Cost reject `collect` before the request with stable error code `ASSINAFY_DIGITAL_CERTIFICATE_REQUIRES_VIRTUAL`. Template operations let the API resolve template roles and validate the resulting assignment before charging: Editor fields are baked into the document and do not make it `collect`; only placed Signer fields do. CopyReceiver roles do not sign and their verification, notification and step settings do not constrain signer steps. The certificate flow produces the optional `pades` artifact. The cost-estimate response reports the signature charge with breakdown code `SignatureDigitalCertificate`; an extra document costs 1 credit when the plan allowance is exhausted.

Assignment Create and Estimate Cost reject multiple notification channels and mismatched Email or Whatsapp verification and notification. Both operations reject embedded biometric and certificate signers. Template creation and estimation forward methods and capacity for role-aware API validation; the API applies signing rules only after resolving Signer, CopyReceiver and Editor roles.

## Resources

- [Document](#document)
- [Envelope](#envelope)
- [Embedded Signing](#embedded-signing)
- [Scheduled Send](#scheduled-sends-and-signer-delivery)
- [Team](#team)
- [Contract](#contract)
- [Signer](#signer)
- [Assignment](#assignment)
- [Template](#template)
- [Tag](#tag)
- [Field Definition](#field-definition)
- [Webhook](#webhook)
- [Signer Document (signer-side)](#signer-document-signer-side)
- [OAuth](#oauth)
- [Authentication](#authentication)
- [Workspace](#workspace)

---

### Document

#### Upload

Uploads a PDF, DOC, DOCX or ODT file from an incoming binary item and creates a document in the workspace. The API converts DOC, DOCX and ODT files to PDF.

**Endpoint:** `POST /accounts/{accountId}/documents`

**Node parameters:**

- Team ID (`teamId`) — optional multipart `team_id`. Choose a team you belong to, or any workspace team as owner. Omit for workspace visibility.
- Binary Property — string — required — name of the binary property holding the file (default `data`).
- File Name — string — optional — name sent to Assinafy; defaults to the binary file name, or `document.pdf`. Must end in `.pdf`, `.doc`, `.docx` or `.odt`.
- Idempotency Key (`idempotencyKey`) — string — optional — see [Idempotency keys](#idempotency-keys).

The node rejects other formats, empty files and files over 25MB before sending. The API additionally limits a document to 2,000 pages. The node checks the PDF file signature as well as any specific declared MIME type; a missing or generic `application/octet-stream` MIME type is accepted only when the bytes identify an allowed PDF. For DOC, DOCX and ODT, the first bytes must match the file name extension, which also sets the MIME type sent. The request contains one `file` part whose multipart filename is the configured File Name.

**Example request:**

```
multipart/form-data:
  team_id: <team-id>  (optional)
  file: <binary file>   (filename = File Name)
```

**Example response:**

```json
{
	"resource": "document",
	"id": "1031abf...",
	"account_id": "<account-id>",
	"template_id": null,
	"name": "contract.pdf",
	"status": "uploaded",
	"artifacts": {
		"original": "https://.../documents/1031abf.../download/original"
	},
	"is_closed": false,
	"signing_url": "https://app.assinafy.com.br/sign/1031abf...",
	"decline_reason": null,
	"declined_by": null,
	"tags": [],
	"assignment": null,
	"pages": [],
	"created_at": "2026-06-05T12:00:00Z",
	"updated_at": "2026-06-05T12:00:00Z"
}
```

#### List workspace documents

Lists documents in the workspace, with optional filters; paginates via `X-Pagination-*` headers when Return All is set.

**Endpoint:** `GET /accounts/{accountId}/documents`

**Node parameters:**

- Return All — boolean — optional — return every page of results.
- Limit — number — optional — max results when Return All is off.
- Filters > Search — string — optional — partial match on document name, signer full name, signer email.
- Filters > Status — options — optional — filter by document status (e.g. `pending_signature`, `certificated`).
- Filters > Signature Method — options — optional — `virtual` or `collect`.
- Filters > Sort — options — optional — sort by `name` or `updated_at`.
- Filters > Tag IDs — string (multiple) — optional — tag IDs; returns documents having all listed tags (AND, comma-joined into `tags`).

**Example request:**

```json
{
	"search": "contract",
	"status": "pending_signature",
	"method": "virtual",
	"sort": "updated_at",
	"tags": "tagId1,tagId2"
}
```

**Example response:**

```json
[
	{
		"resource": "document",
		"id": "1031...",
		"account_id": "<account-id>",
		"template_id": null,
		"name": "document.pdf",
		"status": "metadata_ready",
		"artifacts": {
			"original": "https://.../download/original",
			"thumbnail": "https://.../thumbnail"
		},
		"is_closed": false,
		"signing_url": "https://app.assinafy.com.br/sign/1031...",
		"decline_reason": null,
		"declined_by": null,
		"tags": [],
		"assignment": null,
		"pages": [
			{
				"id": "...",
				"number": 1,
				"height": 417,
				"width": 417,
				"download_url": "https://.../pages/<pid>/download"
			}
		],
		"created_at": "2026-05-12T18:05:11Z",
		"updated_at": "2026-05-12T18:05:11Z"
	}
]
```

#### Get a document

Fetches a single document by ID, including expanded `assignment` and `pages`.

**Endpoint:** `GET /documents/{documentId}`

**Node parameters:**

- Document ID — resourceLocator — required — the document to fetch.

`decline_reason` is returned only when the credential belongs to the document creator.

**Example response:**

```json
{
	"resource": "document",
	"id": "<document-id-1>",
	"account_id": "<account-id>",
	"name": "3.pdf",
	"status": "pending_signature",
	"assignment": {
		"id": "<assignment-id-1>",
		"sender_email": "sender@example.com",
		"method": "virtual",
		"expires_at": null,
		"message": null,
		"signers": [
			{
				"id": "customid1",
				"full_name": "Signer 1",
				"email": "signer1@example.com",
				"whatsapp_phone_number": null,
				"has_accepted_terms": false,
				"completed": false,
				"notification_history": [],
				"verification_method": "Email",
				"notification_methods": ["Email"],
				"step": 1,
				"notified": true
			}
		],
		"copy_receivers": [],
		"items": [],
		"summary": {
			"signer_count": 1,
			"completed_count": 0,
			"signers": [{ "id": "customid1", "full_name": "Signer 1", "completed": false }]
		},
		"signing_urls": [{ "signer_id": "customid1", "url": "https://.../sign/..." }]
	},
	"tags": [],
	"pages": [],
	"is_closed": false,
	"created_at": "2026-05-12T18:05:11Z",
	"updated_at": "2026-05-12T18:05:11Z"
}
```

#### Rename a document

Changes a document's display name.

**Endpoint:** `PATCH /documents/{documentId}`

**Node parameters:**

- Document ID — resourceLocator — required — the document to rename.
- New Name — string — required — the new display name.

> Rename is allowed only while status is `uploaded` or `metadata_ready` and before an assignment exists. The API accepts at most 255 characters, removes diacritics, and replaces unsupported characters with dashes. If you rename immediately after upload, run **Wait Until Ready** first.

**Example request:**

```json
{ "name": "signed-contract.pdf" }
```

**Example response:**

```json
{
	"resource": "document",
	"id": "<document-id-1>",
	"account_id": "<account-id>",
	"template_id": null,
	"name": "signed-contract.pdf",
	"status": "metadata_ready",
	"artifacts": {
		"original": "https://.../download/original",
		"thumbnail": "https://.../thumbnail"
	},
	"is_closed": false,
	"tags": [],
	"created_at": "2026-07-20T18:49:23Z",
	"updated_at": "2026-07-20T19:00:00Z"
}
```

#### Delete a document

Deletes a document by ID. The SDK returns a synthesized confirmation rather than the API's empty `data` array.

**Endpoint:** `DELETE /documents/{documentId}`

**Request body:** none.

**Node parameters:**

- Document ID — resourceLocator — required — the document to delete.

- Unassigned Only (`unassignedOnly`) — boolean, default false. When enabled the query is `?unassigned_only=true`. The API atomically refuses deletion with `409 DocumentAssigned` for an assignment in any state. A pending schedule alone does not protect the document. Cancel it first.

Check the `deletable` flag in **List Statuses**. Without the guard, deleting a pending document can cancel it and notify its signers and owner. Close the entire envelope first for a document it contains or previously contained.

**Example response:**

```json
{ "deleted": true, "documentId": "<document-id-1>" }
```

#### Cancel a document

Cancels an independent document that is awaiting signatures or an identity review. An open document inside an envelope must be cancelled through **Envelope → Cancel** instead. Cancellation may notify signers and copy receivers.

**Endpoint:** `PUT /documents/{documentId}/cancel`

**Authentication:** API key or OAuth with `documents:write`.

**Request body:** none.

**Node parameters:**

- Document ID — resourceLocator — required — the document to cancel.

**HTTP 200:** the full cancelled [Document](#schema-document) object, unwrapped from `{status,message,data}`. Its status is `rejected_by_user`, `is_closed` is true, and the remaining fields retain the Document schema's nullable values, assignment, pages, artifacts, tags and timestamps.

**Errors:** `400` when the document is not pending signature or identity review; `403` for membership, role, plan or OAuth-scope refusal; `404` when the document is unavailable; `409 EnvelopeOpen` for an open envelope or `409 DocumentClosed` once every signer has signed or certification has started.

#### Search documents (lightweight)

Use an API key or OAuth `documents:read`. This GET has no body. An invalid query returns 400, invalid credentials 401, insufficient access 403, a missing workspace 404 and a server error 500.

Searches workspace documents via the dedicated lightweight search endpoint. Unlike **List**, each record omits the expanded `pages`/`assignment` objects, so it is faster for name/status lookups. Honors **Return All** / **Limit** and paginates via `X-Pagination-*` headers.

**Endpoint:** `GET /accounts/{accountId}/documents/search`

**Node parameters:**

- Return All — boolean — return every page (default false).
- Limit — number — max records when Return All is off (default 50).
- Search Filters > Search — string — partial match on the document name.
- Search Filters > Status — string — filter by status code (e.g. `metadata_ready`, `pending_signature`).
- Search Filters > Envelope ID — optional string `envelope_id`.
- Search Filters > Signature Method — Any (default), `virtual` or `collect`, sent as `method`.
- Search Filters > Tag IDs — string array sent comma-separated as `tags`; a document must have all of them.
- Search Filters > Sort — `name`, `-name`, `updated_at` or `-updated_at` (default).
- Search Filters > Expand — **None** (default) or **Awaiting Certification**. The latter sends `expand=awaiting_certification` and includes a boolean on each result. True means all signatures are in but certification has yet to start. Status remains `pending_signature`. An omitted flag is unknown. Check the artifact separately before download.

**Example request (query):**

```json
{
	"search": "contract",
	"expand": "awaiting_certification",
	"status": "metadata_ready"
}
```

**Example response (one item per document):**

```json
[
	{
		"id": "<document-id-2>",
		"account_id": "<account-id>",
		"template_id": null,
		"name": "contract.pdf",
		"awaiting_certification": false,
		"status": "metadata_ready",
		"artifacts": {
			"original": "https://.../download/original",
			"thumbnail": "https://.../thumbnail"
		},
		"is_closed": false,
		"signing_url": "https://app.assinafy.com.br/sign/<document-id-2>",
		"decline_reason": null,
		"declined_by": null,
		"tags": [],
		"created_at": "2026-07-20T18:49:23Z",
		"updated_at": "2026-07-20T18:49:26Z"
	}
]
```

#### Download a document artifact (PDF or ZIP)

Downloads a document artifact (`original`, certificated/signed PDF, certificate page, PAdES PDF, or ZIP bundle) into a binary property.

**Endpoint:** `GET /documents/{documentId}/download/{artifact}`

**Node parameters:**

- Document ID — resourceLocator — required — the document.
- Artifact — options — required — one of `original`, `certificated`, `certificate-page`, `pades`, or `bundle` (default `certificated`). `pades` contains the signers' ICP-Brasil signatures plus the platform certification box and is available only when the document had digital-certificate signers.
- Put Output In Field — string — optional — output binary property name (default `data`).

**Example response:** Output is a binary item (no JSON payload other than metadata). The binary is the raw `application/pdf` file (or `application/zip` when Artifact is `bundle`), with a suggested filename of `{documentId}-{artifact}.pdf` (or `{documentId}-bundle.zip`). The mime type is taken from the response `Content-Type` header. A bundle contains `original`, `certificated`, and `certificate-page`, plus `pades` when present. Accompanying JSON: `{ "documentId", "fileName", "mimeType", "size" }`.

#### Download the document thumbnail

Downloads the document's thumbnail image into a binary property.

**Endpoint:** `GET /documents/{documentId}/thumbnail`

**Node parameters:**

- Document ID — resourceLocator — required — the document.
- Render Artifact — options — optional — Original (default, no query) or Certificated (sends `artifact=certificated`).
- Put Output In Field — string — optional — output binary property name (default `data`).

**Example response:** Output is a binary item. The binary is the raw `image/jpeg` thumbnail with suggested filename `{documentId}-thumbnail.jpg`. Accompanying JSON: `{ "documentId", "fileName", "mimeType", "size" }`.

#### Download a single page as a JPEG

Downloads a single rendered page of the document as a JPEG into a binary property.

**Endpoint:** `GET /documents/{documentId}/pages/{pageId}/download`

**Node parameters:**

- Document ID — resourceLocator — required — the document.
- Page ID — string — required — the page to download (from Get > `pages` array).
- Render Artifact — options — optional — Original (default, no query) or Certificated (sends `artifact=certificated`).
- Put Output In Field — string — optional — output binary property name (default `data`).

**Example response:** Output is a binary item. The binary is the raw `image/jpeg` page image with suggested filename `{documentId}-page-{pageId}.jpg`. Accompanying JSON: `{ "documentId", "fileName", "mimeType", "size" }`.

Signed renders require workspace credentials and a certificated document; otherwise the API returns 404. The first request renders up to ten surrounding pages. HTTP 503 with `Retry-After` means rendering is busy or pending; use a bounded Wait/retry workflow. The node does not automatically retry 503. Certificate pages have no page IDs; the digital-certificate seal is available in the `pades` file. No request body is sent; successful output is image bytes. Other errors include 401/403 for authorization and 500 for a server failure.

#### List the activity log for a document

Fetches every page of the document's activity log and returns one item shaped as `{documentId:string,activities:DocumentActivity[]}`. Pagination uses up to 50 entries per page, stops after the reported final page and rejects repeated pages or more than 10,000 pages.

**Endpoint:** `GET /documents/{documentId}/activities`

**Node parameters:**

- Document ID — resourceLocator — required — the document.
- Sort — string — optional — `id` for oldest first or `-id` for newest first (API default), `event` or `-event` to order by event name; the selected value is sent as `sort`.

**Example response:**

```json
{
	"documentId": "<document-id-1>",
	"activities": [
		{
			"id": 8232,
			"event": "document_metadata_ready",
			"message": "Documento processado.",
			"payload": null,
			"origin": null,
			"created_at": "2026-05-12T18:05:11Z"
		}
	]
}
```

#### Return a signed total percentage summary

Convenience wrapper: it fetches the document and synthesizes a signing-progress summary from `assignment.summary` (no dedicated API endpoint).

**Endpoint:** `GET /documents/{documentId}` (used internally to compute the summary)

**Node parameters:**

- Document ID — resourceLocator — required — the document.

**Example response:** Synthesized JSON returned by the SDK (`signed`/`total` from `assignment.summary.completed_count`/`signer_count`; `percentage` rounded to 2 decimals; `isFullySigned` true when status is `certificated` or all signers completed):

```json
{
	"documentId": "<document-id-1>",
	"status": "pending_signature",
	"available": true,
	"signed": 1,
	"total": 2,
	"pending": 1,
	"percentage": 50,
	"isFullySigned": false
}
```

If the document omits its assignment or the counts needed to compute progress, `available` is `false`; `signed`, `total`, `pending`, and `percentage` are `null`. `isFullySigned` remains `true` when the document status is `certificated`.

#### Poll the document until it reaches a ready status

Convenience wrapper: repeatedly fetches the document until its status is one of `metadata_ready`, `pending_signature`, `pending_identity_review`, `certificating`, `certificated`, then returns the full document. These statuses confirm metadata is processed, not that the certified artifact is available. Throws if the status becomes `failed`, `rejected_by_signer`, `rejected_by_user`, or `expired`, or if it times out.

**Endpoint:** `GET /documents/{documentId}` (polled internally)

**Node parameters:**

- Document ID — resourceLocator — required — the document.
- Max Wait (Ms) — number — optional — give up after this many ms (default 30000, min 1000).
- Poll Interval (Ms) — number — optional — delay between polls (default 2000, min 250).

**Example response:** The full document object once it reaches a ready status (same shape as Get a document), e.g. with `"status": "metadata_ready"`.

#### Create a document from a template

Creates a document from a template, mapping entries to its Signer and CopyReceiver roles. Fill Editor fields through Additional Fields > Editor Fields; do not send an Editor role in `signers`.

**Endpoint:** `POST /accounts/{accountId}/templates/{templateId}/documents`

**Authentication:** API key or OAuth `templates:write`.

**Node parameters:**

- Team ID (`teamId`) — optional string sent as `team_id`. A team template assigns its team to every new document. Omit the field or specify that same team. A different team returns 400. For other templates, omitting the field gives workspace visibility.
- Template ID — resourceLocator — required — the template to use, selected from a searchable list or entered by ID.
- Signers — fixedCollection (multiple) — required — one entry per Signer role and optional CopyReceiver entries, each with:
  - Role ID — string — required — template role ID.
  - Sign As (`sign_as`) — optional [capacity](#scheduled-sends-and-signer-delivery) for this signer. Copy receivers ignore it.
  - Signer ID — string — optional — existing signer ID. Supply this or Email. When present, ID wins and inline contact fields are omitted; it does not update the existing signer.
  - Email — string — required when Signer ID is absent — email for a new or reusable signer (`email`).
  - Full Name — string — required when Signer ID is empty — name for inline signer resolution (`name`, not `full_name`). The API checks it.
  - WhatsApp Phone Number — string — optional — inline signer contact (`whatsapp_phone_number`).
  - Verification Method — options — optional — `Email`, `Whatsapp`, `DigitalCertificate`, or `IdDocumentFaceMatchBasic` (default `Email`).
  - Notification Methods — multiOptions — optional — `Email` or `Whatsapp` (default empty, so the API infers a channel). The API requires one compatible method for a Signer role; CopyReceiver role settings are ignored.
  - Step — number — optional — signing order; 0 = notify all at once, otherwise a contiguous sequence starting at 1.
- Signer Privacy — optional `hide_signers` and `hide_signer_count` as described in [Signer privacy](#signer-privacy).
- Additional Fields > Document Name — string — optional — overrides the template's default name.
- Additional Fields > Editor Fields (JSON) — json — optional — array of `{ "field_id", "value" }`.
- Additional Fields > Expires At — dateTime — optional — ISO 8601 assignment expiration.
- Additional Fields > Message — string — optional — message for the signing invitation.
- Additional Fields > Require Signature Image (`require_signature_image`) — boolean — optional — asks each signer for a saved signature image before signing. Digital-certificate signers are exempt. It does not change the cost.
- Additional Fields > Tag Names — string (multiple) — optional — tag names to attach (missing tags auto-created). Each value is kept as one tag even when it contains a comma; a scalar comma-delimited expression is split.

The complete request schema is `{signers:[{role_id:string,sign_as?:string|null,id?:string,email?:string,name?:string,whatsapp_phone_number?:string,verification_method?:string,notification_methods?:string[],step?:number,embedded?:boolean}],name?:string,message?:string,expires_at?:string,editor_fields?:[{field_id:string,value:any}],tags?:string[],team_id?:string|null,require_signature_image?:boolean|null,hide_signers?:boolean|null,hide_signer_count?:boolean|null,max_total_credits?:number|null}`. Each row needs a Role ID and either a Signer ID or a valid email. `step: 0` is omitted; an explicit nonzero step is forwarded for API validation. Methods are sent only when present. The API resolves each role and validates signing steps, notification compatibility and [digital-certificate requirements](#verification-notification-and-digital-certificate-rules) before creating the assignment or charging. Editor fields are filled before signature; only placed Signer fields make the assignment `collect`. CopyReceiver roles ignore signing methods and steps. Invalid role IDs, contact data, signing configurations or missing required Editor fields return `400`; `403 FreePlanSignerLimit` reports that the free workspace exceeds its signer limit, `403 PlanRestricted` reports an unavailable plan method, and `403 InsufficientScope` requires OAuth `templates:write`. On the free plan, `429 FreePlanEmailLimit` carries `Retry-After`, and `429 FreePlanEmailLimitExceeded` means that the invitations exceed the whole daily limit.

**Example request:**

```json
{
	"name": "sample-contract.pdf",
	"message": "Please sign",
	"expires_at": "2027-07-30T23:59:00Z",
	"editor_fields": [{ "field_id": "fa8c14f3...", "value": "Field value" }],
	"tags": ["Onboarding"],
	"signers": [
		{
			"role_id": "<role-id-1>",
			"id": "<signer-id-5>",
			"verification_method": "Email",
			"notification_methods": ["Email"],
			"step": 1
		}
	]
}
```

**Example response:**

```json
{
	"resource": "document",
	"id": "<document-id-5>",
	"account_id": "<account-id>",
	"template_id": "<template-id-2>",
	"name": "sample-contract.pdf",
	"status": "uploaded",
	"assignment": null,
	"tags": [
		{
			"id": "ab12cd34...",
			"name": "Onboarding"
		}
	],
	"pages": [],
	"is_closed": false,
	"decline_reason": null,
	"declined_by": null,
	"created_at": "2026-06-05T15:05:17Z",
	"updated_at": "2026-06-05T15:05:17Z"
}
```

The initial response has `status: "uploaded"` and `assignment: null`. Generation and assignment creation run in the background. Persist the document ID immediately, then poll **Document → Get** with bounded waits or receive `assignment_created`; save the assignment ID once it exists and the document reaches `pending_signature`. A successful upload response alone does not confirm that invitations were sent. Background failure produces `failed` and `document_processing_failed`, without charging for the failed generation.

#### Estimate credit cost of creating a document from a template

Estimates the credit/document cost of a template-based document without creating it. Contact info is not required; only `role_id` (and optionally verification/notification method) per signer.

**Endpoint:** `POST /accounts/{accountId}/templates/{templateId}/documents/estimate-cost`

**Authentication:** API key or OAuth `templates:write`.

**Node parameters:**

- Template ID — resourceLocator — required — the template to use, selected from a searchable list or entered by ID.
- Signers — fixedCollection (multiple) — required — same row shape as Create From Template. Only `role_id`, `sign_as`, `step`, `embedded`, `verification_method` (`Email`, `Whatsapp`, `DigitalCertificate`, or `IdDocumentFaceMatchBasic`) and `notification_methods` (`Email` or `Whatsapp`) are sent for pricing, with role-aware validation by the API. The node accepts the shared UI's `id`, `email`, `name` and `whatsapp_phone_number` values but omits them from the estimate request.
- Signer Privacy — optional; the same values as Create From Template.

The node requires at least one row and a `role_id` for each row. The complete request schema is `{signers:[{role_id:string,sign_as?:string|null,verification_method?:string,notification_methods?:string[],step?:number,embedded?:boolean}],hide_signers?:boolean|null,hide_signer_count?:boolean|null}`. It does not validate ignored create-only values or send additional document fields. The API resolves roles before validating signing settings: CopyReceiver settings do not constrain Signer roles and Editor placements do not make the result `collect`. A valid virtual-template `DigitalCertificate` estimate reports the current per-signer fee, plus the selected notification cost; the signature line uses breakdown code `SignatureDigitalCertificate`. The estimate has the same `403 FreePlanSignerLimit`, `PlanRestricted`, and `InsufficientScope` errors as creation.

**Example request:**

```json
{
	"signers": [
		{
			"role_id": "<role-id-1>",
			"verification_method": "Whatsapp",
			"notification_methods": ["Whatsapp"]
		}
	]
}
```

**Example response:**

```json
{
	"documents": 1,
	"credits": 0.45,
	"needs_extra_document": false,
	"extra_document_cost": 0,
	"total_credits": 0.45,
	"breakdown": [
		{
			"code": "NotificationWhatsapp",
			"name": "Whatsapp Notification",
			"cost": 0.45,
			"quantity": 1,
			"unit_cost": 0.45
		}
	],
	"document_balance": 100,
	"credit_balance": 50,
	"has_sufficient_resources": true,
	"blocking_reason": null,
	"message": null
}
```

#### Verify a document by its signature hash

Verifies a signed document's authenticity by its signature hash. Public endpoint — no API key is sent.

**Endpoint:** `GET /documents/{signatureHash}/verify`

**Node parameters:**

- Signature Hash — string — required — the document `verification_code` printed on the certificate page (legacy signature hashes remain accepted by the API).

**Example response:**

```json
{
	"hash": "FE32EDDADE7CBDDCBB934E7402047450B0E59C02",
	"id": null,
	"agreement_code": null,
	"status": null,
	"page_count": null,
	"signer_count": null,
	"completed_count": null,
	"completed_at": null,
	"verified_at": "2026-06-05T19:30:15Z",
	"is_valid": false,
	"message": "Documento não assinado ou não encontrado."
}
```

After retention erases the files, a matching hash still returns `is_valid: true`, the signing dates and counts (null for a document sent with `hide_signer_count`), `erased_at` and an explanatory `message`. Otherwise `erased_at` is null. See `DocumentVerification` for the full result.

For a verified document, `agreement_code` is the agreement code printed on the document certificate.

#### Get unauthenticated public document basics

Fetches basic public document details (no authentication required). Public endpoint — no API key is sent.

**Endpoint:** `GET /public/documents/{publicDocumentId}`

**Node parameters:**

- Document ID — string — required — public document ID.

The node returns the unwrapped document information without reshaping it. The payload includes document identification and may include the complete [`Document`](#shared-schema-catalog) fields.

**Example response:**

```json
{
	"id": "doc1",
	"name": "1.pdf",
	"page_count": "1",
	"created_by": "Example User"
}
```

#### Resend the existing signing invitation to a pending signer

Resends the existing invitation to a signer of a public document so they can view it. It does not renew the access code; a two-minute resend interval applies per signer, shared with envelope notifications. Public endpoint — no API key or OAuth token is sent. The document must be pending signature, and the recipient must be the email address of a signer who has not signed yet. The API supports only the `email` channel; a workflow saved with the former WhatsApp channel fails before any request with an error asking to switch Channel to Email.

**Endpoint:** `PUT /public/documents/{publicDocumentId}/send-token`

**Node parameters:**

- Document ID — string — required — public document ID.
- Recipient — string — required — the signer's email address.
- Channel — options — `email` (the only value the API accepts; default `email`).

**Example request:**

```json
{ "channel": "email", "recipient": "signer@example.com" }
```

**Errors:** `400` when the document is not pending signature or the recipient is not a pending signer; `404` when the document does not exist.

**Example response:**

```json
{
	"document": {
		"resource": "document",
		"id": "doc1",
		"name": "1.pdf",
		"page_count": "1",
		"created_by": "Example User"
	},
	"channel": "email",
	"recipient": "signer@example.com"
}
```

#### List supported document statuses and deletability

Lists every supported document status code and whether a document in that status can be deleted. The SDK wraps the array under `statuses`.

**Endpoint:** `GET /documents/statuses`

**Node parameters:** none.

**Example response:**

```json
{
	"statuses": [
		{ "code": "uploading", "deletable": false },
		{ "code": "uploaded", "deletable": false },
		{ "code": "metadata_processing", "deletable": false },
		{ "code": "metadata_ready", "deletable": true },
		{ "code": "expired", "deletable": true },
		{ "code": "certificating", "deletable": false },
		{ "code": "certificated", "deletable": false },
		{ "code": "rejected_by_signer", "deletable": true },
		{ "code": "pending_signature", "deletable": true },
		{ "code": "rejected_by_user", "deletable": true },
		{ "code": "failed", "deletable": true }
	]
}
```

#### List tags attached to a document

Lists the tags currently attached to a document. Returns one output item per tag.

**Endpoint:** `GET /accounts/{accountId}/documents/{documentId}/tags`

**Node parameters:**

- Document ID — resourceLocator — required — the document.
- Expand (`expandTagUsage`) — multiOptions — optional — any of `in_use` (boolean), `documents_count`, `templates_count` and `default_for_templates_count` (integers), sent comma-separated as `expand`. Each selected property is added to every tag. In a workspace with teams, `in_use` and `documents_count` return 403 to a member who does not see every team.

**Example response:**

```json
[
	{
		"id": "<tag-id-1>",
		"name": "Contracts",
		"color": "ff0000",
		"created_at": "2026-05-14T12:00:00Z",
		"updated_at": "2026-05-14T12:00:00Z"
	}
]
```

#### Replace all tags on a document

Replaces the document's entire tag set with the provided list. Unknown tag names are auto-created; an empty list detaches all tags.

**Endpoint:** `PUT /accounts/{accountId}/documents/{documentId}/tags`

**Node parameters:**

- Document ID — resourceLocator — required — the document.
- Tag Names — string (multiple) — optional — tag names to set; leaving this empty removes all tags. Array entries are preserved whole, so `Example, Inc.` remains one tag; only a scalar comma-delimited expression is split.

**Example request:**

```json
{ "tags": ["Contracts", "2026-Q1"] }
```

**Example response:**

```json
{
	"data": [
		{ "id": "fa8c...", "name": "2026-Q1", "color": null, "created_at": "...", "updated_at": "..." },
		{
			"id": "ab12...",
			"name": "Contracts",
			"color": null,
			"created_at": "...",
			"updated_at": "..."
		}
	]
}
```

#### Append tags to a document

Attaches additional tags without removing existing ones (idempotent; unknown names auto-created). At least one tag name is required.

**Endpoint:** `POST /accounts/{accountId}/documents/{documentId}/tags`

**Node parameters:**

- Document ID — resourceLocator — required — the document.
- Tag Names — string (multiple) — required — tag names to attach (at least one). Array entries are preserved whole, including embedded commas; only a scalar comma-delimited expression is split.

**Example request:**

```json
{ "tags": ["Urgent"] }
```

**Example response:**

```json
{
	"data": [
		{
			"id": "<tag-id-2>",
			"name": "Contracts",
			"color": "ff0000",
			"created_at": "2026-05-14T12:00:00Z",
			"updated_at": "2026-05-14T12:00:00Z"
		},
		{
			"id": "<tag-id-1>",
			"name": "Urgent",
			"color": null,
			"created_at": "2026-05-14T13:00:00Z",
			"updated_at": "2026-05-14T13:00:00Z"
		}
	]
}
```

#### Detach one tag from a document

Detaches a single tag from a document (the tag itself is not deleted; detaching an unattached tag is a no-op). The SDK returns a synthesized confirmation.

**Endpoint:** `DELETE /accounts/{accountId}/documents/{documentId}/tags/{tagId}`

**Request body:** none.

**Node parameters:**

- Document ID — resourceLocator — required — the document.
- Tag ID — resourceLocator — required — the tag to detach.

**Example response:**

```json
{
	"detached": true,
	"documentId": "<document-id-3>",
	"tagId": "<tag-id-1>"
}
```

---

### Document Retention

Use an owner API key for all six operations. The credential supplies `accountId`. OAuth applications cannot use these routes. Get Period, Set Period, Get Document Status and Keep Document require a paid-up Pro or Enterprise monthly or annual plan or an Enterprise contract. Owners can list and restore hidden documents on any plan.

Paths are relative to `/v1`. Only Set Period has a request body (`application/json`). HTTP 200 wraps the indicated JSON payload in `data`. The node emits that payload, one item per document for List Hidden Documents. The complete schemas are `DocumentRetentionSetting`, `DocumentRetention` and `HiddenDocument`.

| Operation | Method and path | Inputs | Output example |
| --- | --- | --- | --- |
| Get Period | `GET /accounts/{accountId}/document-retention` | None | `{"period":null}` |
| Set Period | `PUT /accounts/{accountId}/document-retention` | **Retention Period** (`period`) required, e.g. `{"period":"P6M"}` | `{"period":"P6M"}` |
| Get Document Status | `GET /documents/{documentId}/retention` | **Document** locator | `{"deletes_on":"2027-01-08","kept":false}` |
| Keep Document | `PUT /documents/{documentId}/retention/keep` | **Document** locator | `{"deletes_on":null,"kept":true}` |
| List Hidden Documents | `GET /accounts/{accountId}/document-retention/hidden` | **Return All** or **Limit** (default 50, 1–100) | `{"id":"doc-1","name":null,"hidden_on":"2027-01-08","erases_on":"2027-02-07"}` |
| Restore Document | `PUT /accounts/{accountId}/document-retention/hidden/{documentId}/restore` | **Hidden Document ID** (`documentId`) from the list | `{"deletes_on":null,"kept":true}` |

Choose 3, 6, 12, 24 or 60 months (`P3M`, `P6M`, `P12M`, `P24M`, `P60M`). **Off** (`off`) explicitly sends `{"period":null}`. Missing or invalid selections fail before sending. The initial workspace setting is null.

The period covers existing and future signed, declined, cancelled and expired documents. Count calendar months from completion, clamping to the last day of the target month. Hiding starts the following day at the earliest. At least one eligible owner must receive seven days' notice. Each active owner outside account deletion gets at most one daily notice covering up to 100 documents. Changing or disabling the period withdraws outstanding notices. A new period requires fresh notice. Drafts, pending signatures or identity reviews, ongoing or failed certification, open envelopes, tracked contracts and related instruments, and kept documents are exempt.

`deletes_on` is the announced hiding date or null. Keep Document cancels any notice and permanently exempts the document. Hidden documents appear only in the hidden list, newest first. The API defaults to 20 per page and accepts up to 100. The node uses `page`, `per-page` (up to 50) and the shared pagination headers. Names can be null. At hiding, completed documents trigger one email per original signer email address with the erasure date and signed copy links, including A1 when available. Other outcomes send no signer notice.

**Turning retention off does not rescue already hidden documents.** Restore before erasure starts to recover the document in its team and keep it permanently. Repeating Keep or restoring a visible document is harmless. Erasure normally follows hiding by 30 days and removes files, signer entries, addresses, locations, identity evidence and messages. Backups expire later. Verification by hash remains available. A plan lapse or arrears suspends notices, hiding and erasure. On resumption, overdue hidden documents may be erased immediately and other due documents receive fresh notice.

Errors use `ErrorEnvelope`. Invalid periods return 400, invalid authentication 401, insufficient ownership or OAuth access 403, an ineligible plan 403 with `PlanRestricted`, missing resources or a member-deleted document on restore 404, erasure already underway on restore 410 and server errors 500. A 410 includes `status` and `message`.

### Contract

Tracks contract terms and lifecycle on an existing document: counterparties, amounts, dates, renewals, ownership, external references and signed amendments. Upload or select the document first, then set its terms. Tracking does not alter upload, signature collection or certification; if Set Terms fails, the uploaded document remains available. Contract `status` is separate from the signing document's status.

All six operations use the credential's workspace. API keys are supported; OAuth needs `documents:read` for Get, Get Related and List, or `documents:write` for Set Terms, Renew and Terminate. Any active workspace owner or organizer may write, provided the workspace plan includes contract tracking. Reads remain available after that entitlement lapses. JSON writes use `Content-Type: application/json`; GET requests have no body. The node unwraps the standard response envelope.

#### Contract schemas

Every `DocumentContract` response uses the complete schema below. Optional expansions are identified explicitly; dates are calendar dates (`YYYY-MM-DD`), while timestamps are ISO 8601 strings.

| Field                      | Type                                  | Meaning                                                                                                                                  |
| -------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `resource`                 | string                                | `document_contract`.                                                                                                                     |
| `document_id`              | string                                | Document holding these terms.                                                                                                            |
| `status`                   | string                                | `draft`, `active`, `expired` or `terminated`.                                                                                            |
| `counterparty_name`        | string / null                         | Counterparty name.                                                                                                                       |
| `counterparty_taxpayer_id` | string / null                         | CPF or CNPJ, returned without formatting.                                                                                                |
| `value`                    | number / null                         | Contract amount, with at most two decimal places.                                                                                        |
| `currency`                 | string / null                         | Currency code; defaults to `BRL` when an amount is set without a currency.                                                               |
| `start_date`, `end_date`   | string / null                         | Contract dates.                                                                                                                          |
| `auto_renew`               | boolean                               | Whether the lifecycle starts the next term automatically.                                                                                |
| `renewal_term_months`      | integer / null                        | Months per renewal; unset means 12.                                                                                                      |
| `notice_period_days`       | integer / null                        | Days before the end when the notice period starts; unset disables that notice.                                                           |
| `term`                     | integer                               | Current term, starting at 1 and advancing on renewal or a changed end date.                                                              |
| `owner_id`                 | string / null                         | Workspace member responsible for the contract.                                                                                           |
| `metadata`                 | object of string values / null        | Custom fields; null when none exist.                                                                                                     |
| `external_references`      | array of `{system:string,id:string}`  | References in external systems, ordered by system then ID.                                                                               |
| `document`                 | Document, optional                    | Present only with List's `expand=document`. See the shared schema catalog.                                                               |
| `amendments`               | DocumentContractAmendment[], optional | Included on single-contract reads, including Get Related. Applied instruments appear first by `number`, followed by pending instruments. |
| `created_at`, `updated_at` | string                                | Creation and latest change timestamps.                                                                                                   |

`DocumentContractAmendment` is the complete response for an instrument linked to a root contract:

| Field                          | Type           | Meaning                                                                                                                                                                |
| ------------------------------ | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resource`                     | string         | `document_contract_amendment`.                                                                                                                                         |
| `document_id`, `document_name` | string         | Instrument document ID and name.                                                                                                                                       |
| `parent_document_id`           | string         | Root contract document, including when the link originally named another family member.                                                                                |
| `relation_type`                | string         | `amendment`, `renewal` or `termination`.                                                                                                                               |
| `number`                       | integer / null | Applied position in signing order; null while pending.                                                                                                                 |
| `status`                       | string         | `pending` or `applied`.                                                                                                                                                |
| `document_status`              | string         | Current signing status of the instrument itself.                                                                                                                       |
| `apply_error`                  | string / null  | Reason a signed instrument could not apply, such as plan entitlement, invalid resulting terms or signing-order blockage. Retried hourly.                               |
| `currency`                     | string / null  | Currency used by `terms` and `changes`. An applied instrument retains its currency snapshot; pending instruments use the changed currency or the parent's current one. |
| `terms`                        | object / null  | Only the attributes changed by this instrument. A termination effective on signing can have no delta.                                                                  |
| `changes`                      | object / null  | Each changed parent field mapped to `{from:any,to:any}`. A preview while pending and a fixed record after application; null if nothing changes.                        |
| `applied_at`                   | string / null  | Application timestamp.                                                                                                                                                 |
| `created_at`, `updated_at`     | string         | Link creation and latest change timestamps.                                                                                                                            |

**Complete contract example:**

```json
{
	"resource": "document_contract",
	"document_id": "<contract-document-id>",
	"status": "active",
	"counterparty_name": "Example Company",
	"counterparty_taxpayer_id": null,
	"value": 120000.5,
	"currency": "BRL",
	"start_date": "2026-11-01",
	"end_date": "2027-10-31",
	"auto_renew": true,
	"renewal_term_months": 12,
	"notice_period_days": 30,
	"term": 1,
	"owner_id": "<workspace-member-id>",
	"metadata": { "crm_stage": "won" },
	"external_references": [{ "system": "crm", "id": "deal-123" }],
	"amendments": [],
	"created_at": "2026-10-28T12:00:00Z",
	"updated_at": "2026-10-28T12:00:00Z"
}
```

**Complete pending-amendment example:**

```json
{
	"resource": "document_contract_amendment",
	"document_id": "<instrument-document-id>",
	"document_name": "Contract amendment.pdf",
	"parent_document_id": "<contract-document-id>",
	"relation_type": "amendment",
	"number": null,
	"status": "pending",
	"document_status": "pending_signature",
	"apply_error": null,
	"currency": "BRL",
	"terms": { "value": 130000 },
	"changes": { "value": { "from": 120000.5, "to": 130000 } },
	"applied_at": null,
	"created_at": "2026-10-28T13:00:00Z",
	"updated_at": "2026-10-28T13:00:00Z"
}
```

#### List contracts

**Operation:** Contract → `list`.
**Endpoint:** `GET /accounts/{accountId}/contracts`.
**Authentication:** API key or OAuth `documents:read`.
**Request body:** none.

**Node parameters:** Return All (default false), Limit (default 50, up to 100), and optional Filters:

| UI field / query name                     | Type         | Behavior                                                                                                                                     |
| ----------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Status / `status`                         | multiOptions | `draft`, `active`, `expired`, `terminated`; sent as a comma-separated string and matches any selected status.                                |
| Counterparty / `counterparty`             | string       | Partial name or exact CPF/CNPJ.                                                                                                              |
| Search / `search`                         | string       | Partial document name.                                                                                                                       |
| End Date From / `end_date_from`           | string       | Inclusive lower date, `YYYY-MM-DD`.                                                                                                          |
| End Date To / `end_date_to`               | string       | Inclusive upper date, `YYYY-MM-DD`.                                                                                                          |
| Ending Within Days / `ending_within_days` | integer      | 0–3650, including today through that many days later in Brasília time. Zero means today. Applies to every status unless Status restricts it. |
| External System / `external_system`       | string       | System of an external reference.                                                                                                             |
| External ID / `external_id`               | string       | ID of that external reference.                                                                                                               |
| Sort / `sort`                             | options      | `end_date`, `-end_date`, `updated_at` or `-updated_at` (default). Contracts without an end date are last in either direction.                |
| Expand Document / `expand`                | options      | `document` includes each underlying Document.                                                                                                |

Return All sends `page=1` onward with `per-page=50`; otherwise Limit up to 50 determines `per-page`, and a larger Limit reads additional 50-record pages. Pagination follows `X-Pagination-*` headers and rejects repeated pages or more than 10,000 pages. Empty filters are omitted; numeric zero is preserved.

**Example query:**

```json
{
	"status": "active,expired",
	"ending_within_days": 30,
	"external_system": "crm",
	"sort": "end_date",
	"expand": "document",
	"per-page": 50
}
```

**Response:** an API array of `DocumentContract`, emitted as one n8n item per contract; no items for an empty list. The complete fields are in [Contract schemas](#contract-schemas), with `document` when requested and without the single-read `amendments` expansion. Invalid filters return the structured `400` errors below.

To recover missed webhook changes, list with `sort=-updated_at` until the contracts precede your last sync. Every user or lifecycle change moves `updated_at`. Document → Get Activities supplies that document's event history.

#### Get contract terms or an amendment

**Operation:** Contract → `get`.
**Endpoint:** `GET /accounts/{accountId}/documents/{documentId}/contract`.
**Authentication:** API key or OAuth `documents:read`.
**Node parameters:** Document — resource locator — required.
**Request:** no body or query.
**Response:** one `DocumentContract` including `amendments` for a root document, or one `DocumentContractAmendment` for an instrument. Both full schemas and examples are above. A workspace document without either returns `404` with `code: "NoContractTerms"`; an absent or inaccessible document returns the standard `404`.

#### Get the related contract family

**Operation:** Contract → `getRelated`.
**Endpoint:** `GET /accounts/{accountId}/documents/{documentId}/contract/related`.
**Authentication:** API key or OAuth `documents:read`.
**Node parameters:** Document — resource locator — required; either the root or any linked instrument.
**Request:** no body or query.
**Response:** one root `DocumentContract` including every linked `DocumentContractAmendment` in `amendments`. The root and instrument schemas above are complete. Missing terms and missing documents use the same `404` behavior as Get.

#### Set contract terms or link an instrument

**Operation:** Contract → `setTerms`.
**Endpoint:** `PUT /accounts/{accountId}/documents/{documentId}/contract`.
**Authentication:** API key or OAuth `documents:write`; contract-tracking plan required.
**Node parameters:** Document (required) and Terms (JSON) (`contractTerms`, required non-empty object).

Only supplied attributes change. The following table is the complete request schema. Unless noted otherwise, null clears a term; omitted terms stay unchanged. The node preserves the body, including null, false, zero, nested objects and arrays, and leaves domain validation to the API.

| Field                      | Type             | Constraints and behavior                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`                   | string           | `draft`, `active`, `expired`, `terminated`; no null. Initial `expired` requires a past end date; initial `terminated` requires an end date. Later writes may use only draft/active, cannot return active to draft and cannot reopen a closed contract; use Renew or Terminate for lifecycle transitions.                                                                                                         |
| `counterparty_name`        | string / null    | At most 255 stored characters, no HTML. Emoji are retained and can count as several stored characters; other four-byte characters are removed.                                                                                                                                                                                                                                                                   |
| `counterparty_taxpayer_id` | string / null    | Valid CPF/CNPJ, with or without formatting; at most 20 input characters.                                                                                                                                                                                                                                                                                                                                         |
| `value`                    | number / null    | 0–9999999999999.99, at most two decimal places.                                                                                                                                                                                                                                                                                                                                                                  |
| `currency`                 | string / null    | Exactly three letters, uppercased. Missing or cleared currency defaults to BRL while an amount is set.                                                                                                                                                                                                                                                                                                           |
| `start_date`, `end_date`   | string / null    | Valid `YYYY-MM-DD` from year 1000; end cannot precede start. Changing the end date starts a new term.                                                                                                                                                                                                                                                                                                            |
| `auto_renew`               | boolean          | Automatically renew after the end date; null resets false.                                                                                                                                                                                                                                                                                                                                                       |
| `renewal_term_months`      | integer / null   | 1–600; unset uses 12.                                                                                                                                                                                                                                                                                                                                                                                            |
| `notice_period_days`       | integer / null   | 0–3650; unset sends no renewal notice.                                                                                                                                                                                                                                                                                                                                                                           |
| `owner_id`                 | string / null    | Active workspace member ID.                                                                                                                                                                                                                                                                                                                                                                                      |
| `metadata`                 | object / null    | At most 50 keys, each 1–40 letters, digits, `_`, `-` or `.`, with plain-text string values of at most 500 characters. Sequential numeric keys `0`, `1`, ... are rejected. Numeric values under keys ending in `_at` or named `stuck_since` are rejected because those keys serialize as dates.                                                                                                                   |
| `external_references`      | array / null     | At most 20 `{system:string,id:string}` objects; both fields required. `system` uses letters, digits, `_`, `-` or `.`, up to 64 characters, stored lowercase. `id` is retained as sent, up to 255 characters and without four-byte characters. Replaces the whole list; `[]` or null clears it. Case-insensitive duplicate pairs retain the first; database-equivalent accents or `ß`/`ss` collisions return 400. |
| `parent_document_id`       | string / null    | Links this document as an instrument of the named root or family member. Null unlinks a pending instrument. A document cannot hold its own terms and also be an instrument.                                                                                                                                                                                                                                      |
| `relation_type`            | string           | `amendment`, `renewal` or `termination`, required on first link; allowed delta fields are below.                                                                                                                                                                                                                                                                                                                 |
| `updated_at`               | timestamp / null | Optional concurrency condition from the latest Get. A mismatch returns 409 without writing. Omitted or null uses last-write-wins. The API compares whole seconds and ignores fractional seconds. First creation/link has no prior timestamp, so supplying one returns 409. For an instrument, use the link's timestamp, not its parent's.                                                                        |

**Example request to create terms:**

```json
{
	"status": "active",
	"counterparty_name": "Example Company",
	"value": 120000.5,
	"currency": "BRL",
	"start_date": "2026-11-01",
	"end_date": "2027-10-31",
	"auto_renew": true,
	"renewal_term_months": 12,
	"notice_period_days": 30,
	"owner_id": "<workspace-member-id>",
	"metadata": { "crm_stage": "won" },
	"external_references": [{ "system": "crm", "id": "deal-123" }]
}
```

**Example request on a separate instrument document:**

```json
{
	"parent_document_id": "<contract-document-id>",
	"relation_type": "amendment",
	"value": 130000
}
```

An `amendment` may change `value`, `currency`, `start_date`, `end_date`, `auto_renew`, `renewal_term_months`, `notice_period_days`, `counterparty_name`, `counterparty_taxpayer_id` and `metadata`. Its start date is a display-only effective-from date. A `renewal` changes only `end_date` and `value`. A `termination` changes only `end_date`; when absent its effective date is the signing date. The API validates the resulting parent terms when accepting the link. A later PUT merges a pending delta; null removes that field from the delta rather than clearing it on the parent. An amendment must still change at least one term; renewal and termination links may have no explicit delta.

**Response:** one `DocumentContract` when setting own terms, or one `DocumentContractAmendment` when linking/editing an instrument; full schemas and examples are above. Unlinking removes the pending relation. Changed terms emit `document_contract_updated`; changed links emit `document_contract_amendment_updated`. A write that changes nothing emits neither. New terms or a first link are refused on cancelled, declined or expired signing documents; existing terms/links remain editable.

#### Renew a contract

**Operation:** Contract → `renew`.
**Endpoint:** `POST /accounts/{accountId}/documents/{documentId}/contract/renew`.
**Authentication:** API key or OAuth `documents:write`; contract-tracking plan required.
**Node parameters:** Document (required) and Renewal (JSON) (`contractRenewal`, required object).

| Request field | Type             | Behavior                                                                                                                                                                                                                |
| ------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `term`        | integer          | Current term, at least 1. Required unless a non-empty end date is supplied. A different current term returns `TermMismatch`.                                                                                            |
| `end_date`    | string / null    | New `YYYY-MM-DD`, later than the current end date. If absent, empty or null, the API advances by `renewal_term_months` (default 12) until the end is in the future; this needs the current term and a current end date. |
| `value`       | number / null    | Optional replacement amount, with the same range/precision as Set Terms. Omitted keeps it; null clears it.                                                                                                              |
| `updated_at`  | timestamp / null | Optional concurrency condition with the same semantics as Set Terms.                                                                                                                                                    |

**Example request:**

```json
{
	"term": 1,
	"end_date": "2028-10-31",
	"value": 130000,
	"updated_at": "2026-10-28T12:00:00Z"
}
```

**Response:** one complete `DocumentContract` as above, with an increased `term`, new end date and updated timestamp. Renewing an expired contract reopens it as active; terminated contracts cannot be renewed. It emits `document_contract_renewed` and, for changed terms, `document_contract_updated`. Repeating the same term/end-date request after an uncertain result is refused with 400 (or 409 with the previous timestamp), preventing a second renewal. Read the contract to reconcile the outcome.

#### Terminate a contract

**Operation:** Contract → `terminate`.
**Endpoint:** `POST /accounts/{accountId}/documents/{documentId}/contract/terminate`.
**Authentication:** API key or OAuth `documents:write`; contract-tracking plan required.
**Node parameters:** Document (required) and Termination (JSON) (`contractTermination`, optional object, default `{}`).

The complete request schema is `{reason?:string|null,updated_at?:string|null}`. `reason` is at most 500 Unicode code points; the API removes HTML and stores it in the termination event. `updated_at` has the concurrency semantics above. No extra fields are accepted.

**Example request:**

```json
{
	"reason": "Service ended by agreement",
	"updated_at": "2026-10-28T12:00:00Z"
}
```

**Response:** one complete `DocumentContract` with `status: "terminated"` and an updated timestamp. This stops contract lifecycle alerts without cancelling the signing document. It emits `document_contract_terminated` carrying the reason and `document_contract_updated` for the changed terms. An already terminated contract returns 400 (`AlreadyTerminated`).

#### Contract lifecycle and signed instruments

The hourly lifecycle follows calendar days in Brasília. Active contracts enter their notice period at `end_date - notice_period_days`, receive expiry warnings at 45 and 30 days, and renew or expire the day after their end date. Each notice is sent once per term; if both warning windows are already due when tracking starts, only the nearer warning is sent. An automatic renewal follows the contract's own cycle until its end is in the future. Closed historical contracts are not walked by the lifecycle.

Lifecycle emails go to the first active workspace member among the contract owner and document creator, subject to that member's Contract Renewal Notice, Contract Expiring, Contract Expired and Contract Renewed preferences. If the owner leaves or is removed/deleted, the hourly run assigns the first workspace owner who is still active, or leaves the contract unowned. An inactive member who still belongs to the workspace retains ownership.

Instruments apply only once their signing document is `certificated`, immediately when an already certificated document is linked. Application follows recorded certification order: an earlier blocked instrument holds later ones back. A certificated document without a recorded certification waits for the next hourly run to place it by certification time. An instrument signed before an already applied instrument remains blocked; unlink it and record the outstanding change with a new instrument. A document that becomes `failed` after signing waits without an `apply_error` until it is certificated again, keeping its place. Applied instruments cannot be edited or unlinked. A pending instrument, including a signed but blocked one, can still have its delta corrected.

When the plan no longer includes contract tracking, the hourly lifecycle and pending instrument application pause; reads remain available. The first run after entitlement returns applies waiting instruments in signing order and advances overdue contracts to their current renewal term or expires them. It does not replay alerts whose windows have passed. A past-due payment still inside the subscription grace period retains entitlement.

#### Contract errors and concurrency

HTTP 400 responses include `{status:400,message:string,errors:[{field:string|null,code:string,message:string}]}`. The top message is the first error; messages use the platform's language and codes are stable. A null field describes the whole request. Term validation and external-reference validation can report one error for each invalid field; other checks stop at their first error. Invalid JSON is rejected before contract handling and may have no `errors` array.

| Codes                                                                         | Meaning                                                                                      |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `InvalidBody`                                                                 | Body is not an object, or Set Terms is empty.                                                |
| `UnknownField`                                                                | Unsupported attribute.                                                                       |
| `NotSingleValue`                                                              | An array was sent for a scalar term.                                                         |
| `Required`                                                                    | A link needs its parent/relation type, or an external reference needs system/ID.             |
| `Invalid`                                                                     | Wrong type, format, enum, forbidden characters or HTML; also invalid list filters.           |
| `TooSmall`, `TooBig`, `TooLong`, `TooMany`, `TooManyDecimals`                 | A documented numeric, length, item-count or amount-precision limit was exceeded.             |
| `InvalidDate`, `DateTooEarly`, `DateTooLate`, `EndBeforeStart`                | Invalid date/timestamp, date before year 1000, renewal past 9999-12-31, or end before start. |
| `InvalidTaxpayerId`, `NotAMember`                                             | Invalid CPF/CNPJ or owner not an active member.                                              |
| `TooManyKeys`, `InvalidKey`, `InvalidValue`, `NumberUnderDateKey`, `ListKeys` | Invalid metadata shape or contents.                                                          |
| `DuplicateReference`                                                          | External references collide under the database's text equivalence rules.                     |
| `StatusNotSettable`, `CannotReturnToDraft`                                    | Invalid direct status transition.                                                            |
| `ExpiredNeedsPastEndDate`, `TerminatedNeedsEndDate`                           | Historical initial status lacks its required end date.                                       |
| `UnsignableDocument`                                                          | New terms/link on a cancelled, declined or expired signing document.                         |
| `DocumentIsAmendment`, `DocumentHasOwnTerms`                                  | A document cannot be both a root contract and its own instrument.                            |
| `ParentHasNoTerms`, `ParentTerminated`                                        | Link parent has no root terms or is terminated.                                              |
| `NoTermChanged`, `TermNotAllowed`                                             | Empty amendment delta or field forbidden for this relation type.                             |
| `AmendmentApplied`                                                            | An applied instrument is immutable.                                                          |
| `TermOrEndDateRequired`, `TermMismatch`                                       | Renewal lacks its guard or the current term has changed.                                     |
| `ContractTerminated`, `AlreadyTerminated`                                     | Cannot renew a terminated contract or terminate it again.                                    |
| `EndDateRequired`, `EndDateNotAfterCurrent`                                   | Renewal lacks a required end date or does not extend it.                                     |

HTTP 403 means the plan does not include contract tracking or authorization is insufficient. HTTP 404 can mean an inaccessible document/parent, or an unlink request on a document that is not an instrument. Get, Get Related, Renew and Terminate return `code: "NoContractTerms"` when the document exists in the workspace but has no terms/link. Authentication and server failures use the shared 401/500 envelopes; shared rate-limit handling applies.

A stale `updated_at` returns `{status:409,message:string,code:"ContractChanged"}` without a write. Fetch the latest resource, reconcile changes and resubmit deliberately. Do not replace the saved timestamp automatically and overwrite another writer's change.

### Signer

#### Create a signer

Creates a signer in the account. Only `full_name` is required; email and WhatsApp are optional and can be added later before requesting a remote signature. By default, if an email is supplied and a signer with that email already exists, the existing signer is returned instead of creating a duplicate.

**Endpoint:** `POST /accounts/{accountId}/signers`

**Node parameters:**

- Full Name — string — required — signer's full name.
- Email — string — optional — signer email.
- Additional Fields — collection — optional:
  - Reuse If Exists — boolean (default `true`) — when true and an email is provided, looks up an existing signer with that email and returns it instead of creating a duplicate.
  - Government ID — string — CPF or CNPJ, sent as `government_id` with formatting removed and alphanumeric CNPJ letters preserved and uppercased; required later for Digital Certificate verification.
  - WhatsApp Phone Number — string — E.164 format (e.g. `+55` followed by the area code and subscriber number).
- Idempotency Key (`idempotencyKey`) — string — optional — see [Idempotency keys](#idempotency-keys).

Assinafy rejects undeliverable email addresses on Create or Update with HTTP 400 and code `InvalidEmail`.

Signer Create sends `full_name`, `email`, `whatsapp_phone_number` and `government_id`; create-time `cpf` and `metadata` keys are not sent.

**Example request:**

```json
{
	"full_name": "Example Signer"
}
```

**Example response:**

```json
{
	"resource": "signer",
	"id": "1031...",
	"full_name": "Example Signer",
	"email": null,
	"whatsapp_phone_number": null,
	"has_accepted_terms": false
}
```

#### List signers

Lists signers in the account. Supports return-all or a capped limit and is paginated via `X-Pagination-*` headers. The node forwards `search` and an optional `sort` query value.

**Endpoint:** `GET /accounts/{accountId}/signers`

**Node parameters:**

- Return All — boolean — optional — return every result, paging through automatically.
- Limit — number — optional (shown when Return All is off) — max number of results.
- Filters — collection — optional:
  - Search — string — filter by `full_name` or email.
  - Sort — string — sort term.

**Example request:**

```json
{
	"search": "example"
}
```

`sort` is forwarded only when configured.

**Example response:**

```json
[
	{
		"id": "<signer-id-1>",
		"full_name": "Example Signer One",
		"email": "joan@example.com",
		"whatsapp_phone_number": "<e164-whatsapp-number>",
		"has_accepted_terms": false
	},
	{
		"id": "<signer-id-2>",
		"full_name": "Example Signer Two",
		"email": "mary@example.com",
		"whatsapp_phone_number": null,
		"has_accepted_terms": true
	}
]
```

#### Get a signer

Retrieves a single signer by ID.

**Endpoint:** `GET /accounts/{accountId}/signers/{signerId}`

**Node parameters:**

- Signer — resourceLocator — required — the signer to fetch (by ID or list selection).

**Example response:**

```json
{
	"resource": "signer",
	"id": "<signer-id-3>",
	"full_name": "Example Signer",
	"email": "john@example.com",
	"whatsapp_phone_number": "<e164-whatsapp-number>",
	"has_accepted_terms": false
}
```

#### Update a signer

Updates a signer's information. At least one update field must be provided. `email`/`whatsapp_phone_number` cannot be changed while the signer has verified, in-flight (non-certificated) documents using that channel — the API returns 400 naming the affected documents. Changing an unverified channel while requests are in flight rotates its access/verification codes, invalidating old links and OTPs; use **Resend Notification** to deliver the new code. A certified document can still block a change if the signer has an unfinished document in that envelope. `full_name` can always be updated.

**Endpoint:** `PUT /accounts/{accountId}/signers/{signerId}`

**Node parameters:**

- Signer — resourceLocator — required — the signer to update.
- Update Fields — collection — optional (at least one required):
  - Cancel Previous Links — boolean (`cancel_previous_links`) — when the email or WhatsApp number is replaced, links already sent through that channel that open without a typed code (`DigitalCertificate` and `IdDocumentFaceMatchBasic`) stop working. Nothing is sent, so use **Resend Notification** for the new ones. Signers who have finished keep their link. True returns 400 when the same request clears the email or number. False, null or omission keeps those links working.
  - Email — string — new email address.
  - Full Name — string (`full_name`) — new full name.
  - Government ID — string (`government_id`) — signer's CPF or CNPJ; formatting is removed and alphanumeric CNPJ letters are preserved and uppercased.
  - WhatsApp Phone Number — string (`whatsapp_phone_number`) — E.164 format.

For `email`, `government_id` and `whatsapp_phone_number`, an explicit empty string or JSON `null` clears the value. Omitted fields remain unchanged. Use an n8n expression returning `null` when needed. `full_name` must be non-empty and cannot be cleared. The legacy `cpf` parameter remains supported, but an explicitly supplied `government_id`, including null, takes precedence.

**Example request:**

```json
{
	"full_name": "Example Signer",
	"email": "john.dove@example.com",
	"government_id": "<cpf-or-cnpj>",
	"whatsapp_phone_number": "<e164-whatsapp-number>"
}
```

**Example response:**

```json
{
	"resource": "signer",
	"id": "<signer-id-3>",
	"full_name": "Example Signer",
	"email": "john.dove@example.com",
	"whatsapp_phone_number": "<e164-whatsapp-number>",
	"has_accepted_terms": false
}
```

#### Delete a signer

An association with a restorable hidden document also blocks signer deletion with HTTP 400.

Deletes a signer. The SDK returns a synthesized confirmation object (the API itself returns an empty array).

**Endpoint:** `DELETE /accounts/{accountId}/signers/{signerId}`

**Request body:** none.

**Node parameters:**

- Signer — resourceLocator — required — the signer to delete.

**Example response:**

```json
{
	"deleted": true,
	"signerId": "<signer-id-3>"
}
```

#### Look up a signer by email address

Convenience wrapper: searches all result pages for an exact (case-insensitive) email match and returns the matching signer. If none is found, the SDK returns a synthesized `{ "found": false, "email": ... }` object instead of erroring.

**Endpoint:** `GET /accounts/{accountId}/signers` (called with `search` set to the email; matched client-side)

**Node parameters:**

- Email — string — required — email address to search for.

**Example request:**

```json
{
	"search": "signer@example.com",
	"page": 1,
	"per-page": 100
}
```

**Example response (match found):**

```json
{
	"resource": "signer",
	"id": "1031...",
	"full_name": "Example Signer",
	"email": "signer@example.com",
	"whatsapp_phone_number": null,
	"has_accepted_terms": false
}
```

**Example response (no match):**

```json
{
	"found": false,
	"email": "signer@example.com"
}
```

#### Signer retrieves their own info via access code

Signer-side flow: the signer obtains their own record using the per-signer access code from their email/WhatsApp link. Authenticated only by the access code (no API key).

**Endpoint:** `GET /signers/self`

**Node parameters:**

- Signer Access Code — string (password) — required — per-signer access code.

**Example request (query):**

```json
{
	"signer-access-code": "<signer-access-code>"
}
```

**Example response:**

```json
{
	"resource": "signer",
	"id": "uahkinwvg8tWJ2RC",
	"full_name": "Signer Name",
	"email": "signer@example.com",
	"whatsapp_phone_number": "<e164-whatsapp-number>",
	"has_accepted_terms": false,
	"has_signature": false,
	"has_initial": false,
	"is_signature_reusable": false
}
```

#### Signer accepts the terms of use

Signer-side flow: marks the terms of use as accepted for the signer identified by the access code. The request puts the access code in the query string and has no body.

**Endpoint:** `PUT /signers/accept-terms`

**Node parameters:**

- Signer Access Code — string (password) — required — per-signer access code.

**Example request (query):**

```json
{
	"signer-access-code": "<signer-access-code>"
}
```

**Example response:**

```json
{
	"full_name": "Signer Name",
	"email": "signer@example.com",
	"has_accepted_terms": true
}
```

#### Submit a six digit verification code

Signer-side flow: verifies the OTP delivered to the signer (via email or WhatsApp). The access code is a query parameter and the six-digit OTP is the `verification-code` JSON field.

**Endpoint:** `POST /verify`

**Node parameters:**

- Signer Access Code — string (password) — required — per-signer access code.
- Verification Code — string — required — the 6-digit code delivered to the signer.

**Example request (query + body):**

```json
{
	"query": { "signer-access-code": "<signer-access-code>" },
	"body": { "verification-code": "<verification-code>" }
}
```

**Example response:**

```json
{
	"message": "Code verified successfully"
}
```

#### Signer confirms identity data before signing

Signer-side flow: confirms contact data and terms for a document. Current fields are `email`, `whatsapp_phone_number` and `has_accepted_terms`; only selected fields are sent, including explicit false. Existing workflows may still send legacy `full_name` and `government_id`; the API decides whether to accept these fields. Use **Signer → Update** with workspace credentials to change the signer's stored identity. The access code is sent as a query parameter.

**Endpoint:** `PUT /documents/{documentId}/signers/confirm-data`

**Node parameters:**

- Signer Access Code — string (password) — required — per-signer access code.
- Document ID — string — required — the document being confirmed for.
- Confirm Fields — collection — optional:
  - Accept Terms — boolean — optional — sent as `has_accepted_terms`, including false.
  - WhatsApp Number — string — optional — sent as `whatsapp_phone_number`.
  - Full Name — string — optional — legacy `full_name`.
  - Email — string — optional — sent as `email`; must match an existing email if already set.
  - Government ID — string — optional — legacy `government_id`.

**Example request:**

```json
{
	"query": { "signer-access-code": "<signer-access-code>" },
	"body": {
		"email": "signer@example.com",
		"whatsapp_phone_number": "<e164-whatsapp-number>",
		"has_accepted_terms": true
	}
}
```

**Example response:** (an empty `data` array; read the stored signer with **Signer → Get Self (Signer Side)**)

```json
{ "data": [] }
```

#### Upload a signer signature or initial image

Signer-side flow: uploads the signer's signature or initials image as the raw request body. The API accepts `image/png` or `image/jpeg`; the node requires a non-empty PNG or JPEG and rejects other or contradictory MIME types. A missing or generic `application/octet-stream` MIME type is accepted only when the PNG or JPEG signature bytes are present. The access code, signature `type`, and optional `reuse` preference are query parameters.

**Endpoint:** `POST /signature`

**Node parameters:**

- Signer Access Code — string (password) — required — per-signer access code.
- Signature Type — options (`signature` | `initial`, default `signature`) — which image is being uploaded.
- Binary Property — string (default `data`) — required — name of the binary property on the incoming item holding the PNG or JPEG image.
- Signature Options > Reuse in Future Processes — boolean — optional — sends `reuse=true` or `reuse=false` when present; omit the option to preserve the existing preference.

**Example request (query + raw image body):**

```json
{
	"query": { "signer-access-code": "<signer-access-code>", "type": "signature", "reuse": true },
	"headers": { "Content-Type": "image/png" },
	"body": "<raw PNG or JPEG bytes>"
}
```

**Example response:**

```json
{ "data": [] }
```

PNG and JPEG uploads send raw bytes with the matching `Content-Type`. The node verifies the file signature and declared MIME type. Each upload replaces the signer’s image of that type for future signatures. Completed signatures keep their images even before certification. Older signatures from before image snapshots use the image stored at certification. Collect signing requires both `signature` and `initial` images, even without an initials field. Images larger than 1000 pixels on a side are scaled by the API. Blank or unreadable images are refused.

#### Download a signer signature or initial image

Signer-side flow: downloads the signer's stored signature or initials image. The node outputs a binary item (no JSON payload from the API). Authenticated only by the access code.

**Endpoint:** `GET /signature/{type}` (where `{type}` is `signature` or `initial`)

**Node parameters:**

- Signer Access Code — string (password) — required — per-signer access code.
- Signature Type — options (`signature` | `initial`, default `signature`) — which image to download.
- Put Output In Field — string (`binaryOutputProperty`, default `data`) — binary property to place the downloaded image in.

**Example request (query):**

```json
{
	"signer-access-code": "<signer-access-code>"
}
```

**Example response:** The output is a binary item, not JSON. The downloaded image (`image/png` or `image/jpeg`) is placed in the configured binary property (default `data`) as `signature.png` / `signature.jpg` (or `initial.*`). The item's JSON carries only metadata, e.g.:

```json
{
	"type": "signature",
	"fileName": "signature.png",
	"mimeType": "image/png",
	"size": 20480
}
```

---

#### Get Identity Verification (Signer Side)

**Operation:** Signer → `getIdentityVerification`.
**Endpoint:** `GET /signers/identity-verification?signer-access-code=<signer-access-code>`.
**Authentication:** required Signer Access Code only; no API key or OAuth token. Select the Sandbox credential for sandbox requests.
**Request:** no body. The API reconciles pending provider decisions before returning the state.

**Complete unwrapped response:**

```json
{
	"can_start": false,
	"status": "Pending",
	"url": "https://verify.example.com/c/<session-id>#t=<capture-token>",
	"expires_at": "2026-12-31T12:00:00Z",
	"completed_at": null
}
```

`can_start` is boolean, true before the first session or after Expired. `status` is string or null (`Pending`, `InReview`, `Approved`, `Declined`, `Expired`, `Abandoned`). `url` is string or null, present only while Pending. `expires_at` and `completed_at` are nullable ISO 8601 timestamps. Poll with bounded Wait/Get loops. HTTP 401 means the access code is invalid; provider/API failures surface as errors.

#### Start Identity Verification (Signer Side)

**Operation:** Signer → `startIdentityVerification`.
**Endpoint:** `POST /signers/identity-verification?signer-access-code=<signer-access-code>`.
**Authentication:** required Signer Access Code only; no workspace credential is sent.
**Node parameters:** Signer Access Code (required, secret) and Biometric Processing Consent (boolean, default false). Set consent only after the signer explicitly agrees; other values fail before a request.
**Request media type:** `application/json`.

```json
{ "consent": true }
```

**Complete unwrapped response:**

```json
{
	"id": "<verification-id>",
	"url": "https://verify.example.com/c/<session-id>#t=<capture-token>",
	"expires_at": "2026-12-31T12:00:00Z"
}
```

`id` and `url` are strings; `expires_at` is a nullable ISO 8601 timestamp. The URL is a bearer link and must be opened intact. Requires a biometric assignment with the plan feature and valid signer CPF. HTTP 400 means missing consent or a session already exists in a state other than Expired; HTTP 401 means an invalid access code. A resend preserves the existing live session. Restarts after Expired incur no additional verification fee: billing occurs once per signer at assignment creation.

#### Set Language (Signer Side)

`PUT /signers/language?signer-access-code=<code>` uses the required Signer Access Code alone, before or after verification. **Language** (`language`) is English (`en`) or Portuguese (Brazil) (`pt-BR`, default). Send JSON `{"language":"en"}`. The unwrapped response has the same shape. Regional variants normalize to a supported language. This choice persists for the signing page and subsequent email in this workspace. WhatsApp remains in Brazilian Portuguese.

#### Stop Reminders (Signer Side)

`PUT /signers/stop-reminders?signer-access-code=<code>` uses the required Signer Access Code alone. Send no body. The API returns an empty array in `data` and the node emits `{"data":[]}`. No OTP is required. Repeating the request has no additional effect.

Both operations reject blank codes locally. Expect 400 for invalid input or a pending step, 401 for an unknown code, 410 for closed access and 500 for a server error. Neither sends workspace credentials.

#### Automatic reminders

Paid plans accept `reminder` on assignment and envelope creation. The API counts a day or week from the invitation or last manual or automatic reminder. Each signer using Email notification can receive up to five automatic reminders, on weekdays from 09:00 to 18:00 São Paulo time. Each costs the same as a manual email reminder. The free plan refuses configuration with `403 PlanRestricted`. Sending stops after signature, opt-out, closure, deadline, permanent delivery failure, a spam report or loss of eligibility.

One envelope reminder covers all remaining documents for that signer, including later additions. Envelope Estimate Cost checks the setting without pricing future reminders. Stop Reminders covers the whole request or envelope for that signer. Manual reminders and deadline notices remain enabled.

### Assignment

Manages signature requests (assignments) on a document — creating them, estimating costs, resending notifications, resetting expiration, and signer-side sign/decline/read flows. All account-scoped operations target a document by ID; the document target is selected via a resource locator. Each assignment always consumes 1 document from the plan allowance.

#### Approval and Handoff

**Create** and **Estimate Cost** both accept **Approval and Handoff** (`workflowOptions`). These options require plan eligibility. Include the same values in both requests. The node sends each selected property at the top level of the JSON body. The account credential can be an API key or OAuth with `documents:write`. A successful estimate returns `CostEstimate`. Creation returns `Assignment`. Both operations can return `403 PlanRestricted` before any invitation.

```json
{
  "method": "virtual",
  "signers": [
    { "id": "<signer-id>", "verification_method": "Email", "notification_methods": ["Email"] }
  ],
  "approvers": [
    { "id": "<reviewer-id>", "verification_method": "Email" }
  ],
  "allow_handoff": true
}
```

- **Approvers (JSON)** (`approvers`) is an optional array of distinct workspace contacts. Each object requires a string `id`. Optional `verification_method` accepts `Email` (default) or `Whatsapp`. Keep at least one signer. Every approver must approve before the first signing step. A rejection stops the document. The signing capacity `sign_as: "Approve"` still requires a signature.
- **Allow Handoff** (`allow_handoff`, optional boolean, default false) lets a verified Email or Whatsapp signer transfer pending documents once. The original invitation channels and prices apply. For an envelope, set `allow_handoff` directly in **Envelope (JSON)** on Estimate Cost and Create. One invitation covers the remaining eligible documents.

#### Signer privacy

**Signer Privacy** (`signerPrivacy`) is available on Assignment Create and Estimate Cost and on Document Create From Template and Estimate Cost From Template. Paid plans only; other plans get `403 PlanRestricted`. Send the same values in the estimate and the creation. They do not change the price and cannot be changed after creation.

- Hide Signers (`hide_signers`) — optional boolean or null. True hides the signers from each other: what a signer reads and receives names no other signer, approver or copy receiver. The sender is still named. Each signer's certified copy shows only their own fields, signature and events. The sender, approvers and copy receivers get the whole document. Text written in the document itself is not changed. A `DigitalCertificate` signer in the same request returns 400.
- Hide Signer Count (`hide_signer_count`) — optional boolean or null. True also withholds the number of signers and returns 400 unless `hide_signers` is true. Signers read a `summary` that counts only them and a `step` of 1. Public **Verify** answers `signer_count` and `completed_count` as null for everyone.

```json
{
	"method": "virtual",
	"signers": [{ "id": "<signer-id-1>" }, { "id": "<signer-id-2>" }],
	"hide_signers": true,
	"hide_signer_count": true
}
```

The created assignment then carries `hide_signers: true` and `hide_signer_count: true`. Each key is absent when the option is off. Envelope (JSON) and Send (JSON) accept the same two properties at the top level of the body.

#### Get Workflow (Signer Side)

Send `GET /signers/workflow?signer-access-code=<signer-access-code>` with no body. This operation, **Approve (Signer Side)** and **Hand Off (Signer Side)** use only the verified participant's **Signer Access Code**. Missing or revoked codes return 401. Closed access returns 410. The node rejects empty codes before sending.

Read the participant's `role` (`signer` or `approver`) and `handoff` scope. A null scope disables transfer. Preserve the full list of pending document IDs in the order supplied. The API does not specify a fixed schema for a non-null scope or the success bodies of the mutations below. The node returns the complete `data` object unchanged, wraps an array in `{"data": [...]}` and emits `{}` for null.

```json
{ "role": "approver", "handoff": null }
```

#### Approve (Signer Side)

A verified approver records a review without signing via `POST /signers/approve?signer-access-code=<signer-access-code>`. Send no body unless the approver confirms reaching the end of the document. Enabling **Scrolled to End** sends the following JSON body.

```json
{ "scrolled_to_end": true }
```

HTTP 200 records approval. HTTP 409 means the review is no longer pending. For a rejection use **Decline (Signer Side)** with the document ID, assignment ID, code and `decline_reason`.

#### Hand Off (Signer Side)

Use `POST /signers/handoff?signer-access-code=<signer-access-code>`. **Transfer (JSON)** (`transferBody`) requires an ordered array of pending `document_ids`, the recipient's `full_name` and a `reason` of 1–255 characters. Supply `email` and/or `whatsapp_phone_number` as needed for the original channels. IDs in JSON are plain strings.

```json
{
  "document_ids": ["<document-id>"],
  "full_name": "Example Recipient",
  "email": "recipient@example.com",
  "reason": "The recipient has changed"
}
```

HTTP 200 transfers the pending documents and invalidates their old links. On HTTP 409, read **Get Workflow (Signer Side)** again and confirm the changed scope before proceeding.

#### Preview Replacement and Replace Signer

Both operations use the sender's **API Key**, **Document** and current **Signer ID**. OAuth application tokens and participant codes cannot authorize these requests.

1. **Preview Replacement** sends `GET /documents/{documentId}/signers/{signerId}/replacement` without a body. The result contains ordered pending documents, required channels and invitation credits. The API leaves the detailed response fields unspecified. Check the cost and use the pending IDs in the returned order. HTTP 404 means the pending participant was not found.
2. **Replace Signer** sends `POST /documents/{documentId}/signers/{signerId}/replacement`. In **Transfer (JSON)** supply the ordered `document_ids`, a different workspace contact's `signer_id` and a `reason` of 1–255 characters. Optional numeric `max_total_credits` limits invitation charges. Zero disallows a credit charge.

```json
{
  "document_ids": ["<document-id>", "<second-document-id>"],
  "signer_id": "<new-signer-id>",
  "reason": "The contact responsible for signing has changed",
  "max_total_credits": 0
}
```

A successful replacement preserves existing signatures and fields. On 409 the pending list or contact changed. Preview again before proceeding. Both operations can return 401 for invalid credentials or 403 for insufficient permissions or plan restrictions. After an uncertain response, read the current participants before retrying. All five workflow operations can return 500 on a server failure.

#### List assignments for the credential workspace

Returns the assignments visible in the credential's default workspace.

**Endpoint:** `GET /assignments`

**Node parameters:**

- Return All — boolean — optional — fetch every response page.
- Limit — number — optional — maximum items when Return All is disabled.
- Sort — string — optional — `created_at`, `expires_at` or `id`; prefix with `-` for descending. Blank preserves the API default.

**Effective query:**

```json
{
	"accountId": "<account-id>",
	"per-page": 50
}
```

`accountId` is supplied automatically from the credential. The transport adds `per-page`; Return All also adds `page` starting at 1. The optional Sort is forwarded as `sort`.

**Example response:**

```json
[
	{
		"resource": "assignment",
		"id": "<assignment-id>",
		"sender_email": "sender@example.com",
		"method": "virtual",
		"expires_at": null,
		"message": "Please review and sign",
		"signers": [],
		"copy_receivers": [],
		"items": [],
		"summary": { "signer_count": 0, "completed_count": 0, "signers": [] },
		"signing_urls": []
	}
]
```

#### Create an assignment

Creates a signature request on a document. Use `virtual` to collect signatures remotely (email/WhatsApp) or `collect` to place signer fields on specific pages.

**Endpoint:** `POST /documents/{documentId}/assignments`

**Node parameters:**

- Document — resource locator (ID/URL) — required — the target document.
- Method — options (`virtual` | `collect`) — required — assignment method (default `virtual`).
- Approval and Handoff — optional `approvers` and `allow_handoff` as described [above](#approval-and-handoff).
- Signer Privacy — optional `hide_signers` and `hide_signer_count` as described [above](#signer-privacy).
- Signers — fixedCollection (multiple) — required for `virtual`. For `collect`, omit to infer signers from the placed fields. Each listed signer must own a field in a collect assignment.
  - Signer ID — string — required for each listed signer on creation.
  - Embedded — boolean — optional, default false. Email and Whatsapp verification only.
  - Sign As — optional signer capacity, listed under [Scheduled sends and signer delivery](#scheduled-sends-and-signer-delivery).
  - Verification Method — options (`Email` | `Whatsapp` | `DigitalCertificate` | `IdDocumentFaceMatchBasic`) — optional (default `Email`).
  - Notification Methods — multiOptions (`Email` | `Whatsapp`) — optional (default empty, so the API infers a channel from Verification Method); select exactly one compatible channel when supplying it.
  - Step — number (≥0) — optional — signing order; set every signer to a contiguous sequence starting at 1, or leave all at 0 to notify everyone at once.
- Additional Fields — collection — optional:
  - Maximum Total Credits (`max_total_credits`) — optional nonnegative number. Zero disallows charges. A higher actual cost returns `409 CreditCeilingExceeded`.
  - Message — string — optional — invite message.
  - Expires At — dateTime — optional ISO 8601 date or timestamp. The API also accepts Unix seconds. Zero, null, an empty string or omission leaves the assignment without a deadline. Set a deadline at least one hour ahead and no later than `2106-02-07T06:28:15Z`. A date alone means 23:59 UTC, and a time without an offset is read as UTC, so use an expression that includes the offset for local times.
  - Copy Receivers (`copy_receivers`) — optional signer ID array sent as `copy_receiver_ids`. Empty or unknown IDs return 400.
  - Require Scroll to End (`require_scroll_to_end`) — optional JSON boolean. True requires a declaration from every signer. False, null or omission leaves signing unrestricted. The setting is fixed at creation and also works in Scheduled Send → Schedule Assignment. Text values return 400.
  - Require Signature Image (`require_signature_image`) — optional JSON boolean. True asks each signer to save a signature image before signing. `DigitalCertificate` signers are exempt, and `collect` always needs the images. False, null or omission leaves virtual signing without this requirement. A signer without the image gets 400 `SignatureMissing`. Also accepted by Scheduled Send → Schedule Assignment.
  - Automatic Reminders (`reminder`) — None (omitted), `daily` or `weekly`. The API also accepts null for none. Set only at creation. See [automatic reminders](#automatic-reminders).
- Idempotency Key (`idempotencyKey`) — optional string sent unchanged as the `Idempotency-Key` header. Use a new value for each intended assignment, and store it before sending. Repeating the request with the same key returns the assignment already created, in its current state, without sending or charging again, whatever the new body says. The key belongs to the document and does not expire. An empty value sends no header.
- Entries (JSON) — json — required only when Method is `collect` — array of `{ page_id, fields: [{ signer_id, field_id, display_settings }] }`. Each `display_settings` requires numeric `left`, `top`, `width`, `height`, and `fontSize`; `fontFamily` and `backgroundColor` are optional. Each field also accepts:
  - `field_name` — optional string or null, up to 255 characters without HTML. Shown to the signer on this document in place of the field definition's name. Null, blank or omission keeps the definition's name.
  - `field_required` — optional boolean or null. Overrides the definition's `is_required` on this document. Null or omission keeps it.
  - `sign_as` — required on every field of a contact who signs in two capacities.

`field_name` and `field_required` are not used for `signature`, `initial` and `signatureDate` fields, which are always required. An invalid value returns 400, also on an estimate. Envelope documents and scheduled sends accept the same `entries`.

A contact signing in two capacities appears twice with the exact same `id`, two distinct explicit `sign_as` codes and identical verification, notification, step and embedded settings. For example, use `[{"id":"<signer-id>","sign_as":"Sign"},{"id":"<signer-id>","sign_as":"Witness"}]` for `signers`. For collect, each field also names its `sign_as` and both capacities need fields. Other duplicate contacts return 400. One invitation, charge, verification and signature cover both capacities. The response has one signer and, for virtual signing, two items. The certificate and Get Signer Capacities show both roles.

The API infers omitted verification/notification methods as described in the [shared rules](#verification-notification-and-digital-certificate-rules). `DigitalCertificate` additionally requires `method: virtual`, the account feature, the signer's CPF/CNPJ in `government_id`, and a signing step with no other signer. The node rejects `collect` with code `ASSINAFY_DIGITAL_CERTIFICATE_REQUIRES_VIRTUAL` before sending the request. Use Estimate Cost for the current per-signer certificate fee, in addition to Email or WhatsApp notification credits.

Creation returns `403 FreePlanSignerLimit` when the free workspace exceeds its signer limit, `403 PlanRestricted` when the plan lacks a selected verification/notification method, and `403 InsufficientScope` when OAuth lacks `documents:write`. A document accepts one assignment. After a lost response, repeat the request with the same Idempotency Key; without one, a repeat returns 400 and charges nothing, so read the result with Document Get. An OAuth token without `documents:read` cannot replay the result, and its key is ignored. `409 IdempotencyKeyInUse` means that the first request is still running after five seconds; retry with the same key. `403 InactiveWorkspaceMember` reports a deactivated membership. On the free plan, `429 FreePlanEmailLimit` includes `Retry-After`; `429 FreePlanEmailLimitExceeded` means that the invitations exceed the whole daily limit, so waiting does not help: send to fewer signers at a time. 503 means that the email limit could not be checked; nothing is kept or charged in any of these cases.

**Example request:**

```json
{
	"method": "collect",
	"signers": [
		{
			"id": "<signer-id-4>",
			"verification_method": "Email",
			"notification_methods": ["Email"],
			"step": 1
		}
	],
	"message": "Please sign the contract",
	"copy_receiver_ids": ["<copy-receiver-id>"],
	"reminder": "weekly",
	"expires_at": "2026-09-30T21:00:00Z",
	"entries": [
		{
			"page_id": "<page-id-1>",
			"fields": [
				{
					"signer_id": "<signer-id-4>",
					"field_id": "<field-id-1>",
					"display_settings": {
						"top": 282,
						"left": 69,
						"width": 421,
						"height": 45.86,
						"fontSize": 18,
						"fontFamily": "Arial",
						"backgroundColor": "rgb(185, 218, 255)"
					}
				}
			]
		}
	]
}
```

**Example response:**

```json
{
	"resource": "assignment",
	"id": "<assignment-id-2>",
	"sender_email": "sender@example.com",
	"method": "collect",
	"expires_at": "2026-09-30T21:00:00Z",
	"message": "Please sign the contract",
	"signers": [
		{
			"id": "<signer-id-4>",
			"full_name": "Example Signer",
			"email": "signer@example.com",
			"whatsapp_phone_number": null,
			"has_accepted_terms": false,
			"completed": false,
			"notification_history": [],
			"verification_method": "Email",
			"notification_methods": ["Email"],
			"step": 1,
			"notified": true
		}
	],
	"copy_receivers": [],
	"items": [
		{
			"id": "<assignment-item-id-1>",
			"page": {
				"id": "<page-id-1>",
				"number": 1,
				"height": 2100,
				"width": 1275,
				"download_url": "https://api.assinafy.com.br/v1/documents/<document-id-4>/pages/<page-id-1>/download"
			},
			"signer": {
				"id": "<signer-id>",
				"full_name": "Example Signer",
				"email": "signer@example.com"
			},
			"field": { "id": "<field-id-1>", "name": "Signature", "type": "signature" },
			"display_settings": {
				"top": 282,
				"left": 69,
				"width": 421,
				"height": 45.86,
				"fontSize": 18,
				"fontFamily": "Arial",
				"backgroundColor": "rgb(185, 218, 255)"
			},
			"value": null,
			"completed": false
		}
	],
	"summary": {
		"signer_count": 1,
		"completed_count": 0,
		"signers": [{ "id": "<signer-id-4>", "completed": false }]
	},
	"signing_urls": [
		{ "signer_id": "<signer-id-4>", "url": "https://api.assinafy.com.br/v1/sign/abc" }
	]
}
```

> Note: For a `virtual` assignment, the document may still be in `uploaded`/`metadata_processing`; it is promoted to `pending_signature` automatically once metadata processing completes. A `collect` assignment requires the document to be in `metadata_ready`.

#### Estimate the credit cost of an assignment

Estimates the credit/document cost of an assignment without creating it, returning a breakdown plus current account balances. Include signer IDs when the same signer has two capacities so the API can price the contact once.

**Endpoint:** `POST /documents/{documentId}/assignments/estimate-cost`

**Node parameters:**

- Document — resource locator — required.
- Method — options (`virtual` | `collect`) — required (default `virtual`).
- Approval and Handoff — optional `approvers` and `allow_handoff` as described [above](#approval-and-handoff).
- Signer Privacy — optional `hide_signers` and `hide_signer_count` as described [above](#signer-privacy).
- Signers — fixedCollection (multiple) — required, one row per signer to price. Signer ID may be left empty here to estimate without a specific signer; an empty signer defaults to Email.
  - Signer ID — string — optional.
  - Verification Method — options (`Email` | `Whatsapp` | `DigitalCertificate` | `IdDocumentFaceMatchBasic`) — optional.
  - Notification Methods — multiOptions (`Email` | `Whatsapp`) — optional.
  - Step, Embedded and Sign As — same values as Create. Send the exact Signer ID on both rows of a dual-capacity signer to price the contact once. The API checks embedded eligibility and signing order.
- Entries (JSON) — json — optional; sent only when Method is `collect` and the array is not empty. Required when a contact signs in two capacities.

> Note: The Additional Fields (message / expires_at / copy_receivers / reminder / require_scroll_to_end / require_signature_image / max_total_credits) and Idempotency Key are not sent on this operation — they only show for Create.

Pricing depends on the workspace allowance, notification channel and verification method; request a fresh estimate before creating the assignment. Use the returned `breakdown`, `total_credits` and `has_sufficient_resources` as the pricing authority for each request. Digital-certificate charges appear under breakdown code `SignatureDigitalCertificate`. The node rejects a `collect` estimate containing a certificate signer with code `ASSINAFY_DIGITAL_CERTIFICATE_REQUIRES_VIRTUAL` before sending the request.

The estimate returns the same `403 FreePlanSignerLimit`, `PlanRestricted`, and `InsufficientScope` errors as creation.

`blocking_reason` is `PendingPayment`, `InsufficientDocuments`, `InsufficientCredits`, or `null`.

**Example request:**

```json
{
	"method": "virtual",
	"signers": [
		{ "verification_method": "Whatsapp", "notification_methods": ["Whatsapp"] },
		{ "verification_method": "Whatsapp", "notification_methods": ["Whatsapp"] }
	]
}
```

**Example response:**

```json
{
	"documents": 1,
	"credits": 0.9,
	"needs_extra_document": false,
	"extra_document_cost": 0,
	"total_credits": 0.9,
	"breakdown": [
		{
			"code": "NotificationWhatsapp",
			"name": "Whatsapp Notification",
			"cost": 0.9,
			"quantity": 2,
			"unit_cost": 0.45
		}
	],
	"document_balance": 68,
	"credit_balance": 0,
	"has_sufficient_resources": true,
	"blocking_reason": null,
	"message": null
}
```

#### Estimate the cost of resending a signer notification

Estimates the credit cost of resending a notification to one signer without resending it. A reminder consumes no document. `total` is the sum of the `breakdown` costs; `credit_balance` is `null` when the workspace's credits are not limited. Check `has_sufficient_credits` immediately before resending.

**Endpoint:** `POST /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/estimate-resend-cost`

**Node parameters:**

- Document — resource locator — required.
- Assignment ID — string — required.
- Signer ID — string — required.

**Request body:** none.

**Example response:**

```json
{
	"total": 0.45,
	"breakdown": [
		{
			"code": "NotificationWhatsappResend",
			"name": "Whatsapp Notification Resend",
			"cost": 0.45
		}
	],
	"credit_balance": 10,
	"has_sufficient_credits": true
}
```

#### Signer reads document data for the signing flow

Signer-side read: retrieves the document and embedded assignment details using only a per-signer access code (no account auth). The SDK calls this with `skipAuth`. For `DigitalCertificate`, first confirm the signer data with **Confirm Data** and accept terms with **Accept Terms**; otherwise this route returns 400. Its own `has_accepted_terms` query parameter is processed too late to open that DC gate.

**Endpoint:** `GET /sign`

**Node parameters:**

- Signer Access Code — string (password) — required — per-signer code from the email/WhatsApp link.
- Sign Page Options — optional Document ID selects another document of the same envelope. Expand Envelope adds `envelope` and Expand Scroll Requirement adds the boolean `require_scroll_to_end` while access is open. Enable both to send `expand=envelope,require_scroll_to_end`.
- Accept Terms While Loading — boolean — optional (default `false`) — when enabled, adds `has_accepted_terms=true`; when disabled the parameter is omitted so the signer state is not changed. This does not satisfy the precondition for a `DigitalCertificate` signer; accept terms before this request.

**Example request (query):**

```json
{
	"signer-access-code": "<signer-access-code>",
	"has_accepted_terms": true
}
```

**Example response:** Selected fields from `SigningDocument`; only the current signer's assignment items are exposed. Other signers, signing URLs, copy receivers and summary are omitted. Closed access returns the limited state documented by the schema.

```json
{
  "id": "<document-id>",
  "name": "Example document.pdf",
  "status": "pending_signature",
  "is_signer_access_closed": false,
  "current_signer": {
    "id": "<signer-id>",
    "verification_method": "Email",
    "notification_methods": [
      "Email"
    ],
    "completed": false
  },
  "certified_copy": {
    "available": false,
    "notification_method": "Email",
    "resends_left": null
  },
  "assignment": {
    "id": "<assignment-id>",
    "method": "virtual",
    "items": [
      {
        "id": "<item-id>",
        "signer": {
          "id": "<signer-id>"
        },
        "completed": false
      }
    ]
  }
}
```

> Note: May return `409 Conflict` ("The document is not ready to be viewed yet.") during the brief window before metadata processing finishes — retry with backoff.

#### List notifications sent for this assignment via WhatsApp

Lists the WhatsApp notification messages sent for an assignment, including the rendered header, body, and buttons. The SDK wraps the array under a `notifications` key.

**Endpoint:** `GET /documents/{documentId}/assignments/{assignmentId}/whatsapp-notifications`

**OAuth scope:** `documents:read`.

**Node parameters:**

- Document — resource locator — required.
- Assignment ID — string — required.

**Example response:**

```json
{
	"notifications": [
		{
			"sent_at": 1710000000,
			"header": "Documento para assinatura: Contrato de Servico",
			"body": "Oi, Maria.\n\nJoao Silva enviou um documento para voce revisar e assinar.\n\nMensagem:\nPor favor assine o contrato\n\nPara acessar o documento, toque em \"Abrir documento\".",
			"buttons": [{ "text": "Abrir documento" }],
			"phone_number": "<e164-whatsapp-number>",
			"signer_id": "a51edaee68a7"
		}
	]
}
```

When no WhatsApp notifications have been sent, the node returns `{ "notifications": [] }`. Sandbox WhatsApp messages are simulated and their button URLs include signer access/verification codes for testing; production strips the URLs. Treat sandbox button links as secrets and use only the actual returned codes.

#### Resend the signing notification to a signer

Resends the signing-request notification (link) to one signer, using the notification methods configured when the assignment was created.

**Endpoint:** `PUT /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/resend`

**Node parameters:**

- Document — resource locator — required.
- Assignment ID — string — required.
- Signer ID — string — required.

**Request body:** none.

**Example response:**

```json
{
	"is_sent": true,
	"document_id": "c57d51eaad68a7",
	"signer_id": "a51edaee68a7"
}
```

> Note: Notification pricing can change, so call **Estimate Resend Cost** immediately before resending instead of hard-coding a credit value. Resending to a signer in a not-yet-activated step is rejected with a `400`.

#### Update the expiration date of an assignment

Sets a new expiration date for an assignment, or removes it. `expires_at` is always sent: a date at least one hour in the future, or `null` to clear the expiration.

**Endpoint:** `PUT /documents/{documentId}/assignments/{assignmentId}/reset-expiration`

**Node parameters:**

- Document — resource locator — required.
- Assignment ID — string — required.
- Remove Expiration — boolean — optional (default `false`) — sends `{ "expires_at": null }` so the assignment no longer expires.
- Expires At — dateTime — required unless Remove Expiration is enabled — new ISO 8601 expiration date.

**Example request:**

```json
{
	"expires_at": "2030-08-03T21:00:00Z"
}
```

With Remove Expiration enabled the body is `{ "expires_at": null }` and the response has `"expires_at": null`.

**Example response:**

```json
{
	"resource": "assignment",
	"id": "1",
	"expires_at": "2030-08-03T21:00:00Z",
	"method": "virtual",
	"signers": [
		{
			"id": "customid1",
			"full_name": "Signer 1",
			"email": "signer1@example.com",
			"has_accepted_terms": false
		}
	],
	"items": [
		{
			"id": "1",
			"page": {
				"id": "1",
				"number": 1,
				"height": 1,
				"width": 1,
				"download_url": "https://api.assinafy.com.br/v1/documents/1/pages/1/download"
			},
			"signer": {
				"id": "customid1",
				"full_name": "Signer 1",
				"email": "signer1@example.com",
				"has_accepted_terms": false
			},
			"field": null,
			"display_settings": "",
			"value": "",
			"completed": true
		}
	],
	"summary": {
		"signer_count": 2,
		"completed_count": 1,
		"signers": [
			{
				"id": "customid1",
				"full_name": "Signer 1",
				"email": "signer1@example.com",
				"has_accepted_terms": false,
				"completed": true
			},
			{
				"id": "customid2",
				"full_name": "Signer 2",
				"email": "signer2@example.com",
				"has_accepted_terms": false,
				"completed": false
			}
		]
	}
}
```

#### Signer submits values for collect method input fields

Signer-side sign: submits values for the signer's collect-method input items, authenticated by the per-signer access code passed as a query param (no account auth; SDK uses `skipAuth`). The request body is the raw JSON array of items. For a virtual assignment, submit an empty array after confirming signer data; collect assignments require both stored signature/initial images and values for required editable items. Omitted optional/read-only items are filled by the API. A repeat after completion returns the existing assignment without changing the signature.

**Endpoint:** `POST /documents/{documentId}/assignments/{assignmentId}`

**Node parameters:**

- Scrolled to End (`scrolledToEnd`) — optional, off by default. Only enable after the signer declares scrolling to the end of every document in this request. Sends `scrolled_to_end=true` alongside the access code. Otherwise the parameter is omitted. If required, a missing declaration returns 400 `ScrollToEndRequired` without signing. The certificate records the declaration.
- Signer Access Code — string (password) — required.
- Document — resource locator — required.
- Assignment ID — string — required.
- Items (JSON) — json — required — array of `{ itemId, fieldId, pageId, value }`; empty for virtual signing after data confirmation, non-empty for collect signing.

**Example request (query + body):**

```json
{
	"query": { "signer-access-code": "<signer-access-code>" },
	"body": [
		{
			"itemId": "<assignment-item-id-2>",
			"fieldId": "<field-id-1>",
			"pageId": "<page-id-1>",
			"value": "Signed by Example Signer"
		}
	]
}
```

**Example response:**

```json
{}
```

> Note: For virtual assignments the signer must first confirm their data (`PUT /documents/{documentId}/signers/confirm-data`) or signing fails with `400` ("Signer data must be confirmed before signing."). `409 DocumentNotReady` means the document is still being prepared, held for identity review, or being certificated; retry with backoff. `409 DocumentClosed` is terminal. A `DigitalCertificate` signer cannot use this operation and must finish through Assinafy's ICP-Brasil browser signing flow.

#### Signer declines to sign the document

Signer-side decline (reject): the signer declines the assignment with a reason, authenticated by the access code query param (no account auth; SDK uses `skipAuth`).

**Endpoint:** `PUT /documents/{documentId}/assignments/{assignmentId}/reject`

**Node parameters:**

- Signer Access Code — string (password) — required.
- Document — resource locator — required.
- Assignment ID — string — required.
- Decline Reason — string — required — descriptive reason for declining.

**Example request (query + body):**

```json
{
	"query": { "signer-access-code": "<signer-access-code>" },
	"body": { "decline_reason": "I do not agree with clause 2." }
}
```

**Example response:**

```json
{ "data": [] }
```

The API exposes signer rejection and document deletion in permitted statuses. It does not define a separate assignment cancellation endpoint.

---

#### Get Identity Review

**Operation:** Assignment → `getIdentityReview`.
**Endpoint:** `GET /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/identity-verification`.
**Authentication:** selected API key or OAuth credential for the document workspace (`documents:read`).
**Node parameters:** Document (resource locator), Assignment ID and Signer ID, all required. IDs are encoded once as path segments.
**Request:** no body.

**Complete unwrapped `SignerIdentityReview` response:**

```json
{
	"id": "<verification-id>",
	"status": "InReview",
	"verification_method": "IdDocumentFaceMatchBasic",
	"reason_codes": [
		{ "code": "NAME_MISMATCH", "description": "Name differs from the registered name" }
	],
	"evidence_available": true,
	"expected": { "name": "Example Signer", "cpf": "<cpf>" },
	"document": { "type": "CNH", "name": "EXAMPLE SIGNER", "cpf": "<cpf>" },
	"matches": { "cpf": true, "name": 0.6, "birth_date": null },
	"checks": [{ "name": "name", "result": "review", "score": 0.6, "reasons": ["NAME_MISMATCH"] }],
	"images": ["document_front", "document_back", "face"],
	"ruleset_version": "<ruleset-version>",
	"evidence_sha256": "<sha256>",
	"reviewed_by": null,
	"reviewed_at": null,
	"review_note": null,
	"completed_at": null
}
```

`id` and `verification_method` are strings. The method is `IdDocumentFaceMatchBasic`. `status` is `Pending`, `InReview`, `Approved`, `Declined`, `Expired` or `Abandoned`. `reason_codes` contains `{code:string,description:string}` entries. `evidence_available` is boolean. `expected`, `document` and `matches` are nullable objects; their fields are nullable strings except `matches.cpf`/`birth_date` (nullable booleans) and `matches.name` (nullable number, similarity 0–1). `checks` contains `{name:string,result:string,score:number|null,reasons:string[]}`. `images` is an array of `document_front`, `document_back`, `document_pdf` or `face`, available only InReview and empty after a decision. `ruleset_version`, `evidence_sha256` and `review_note` are nullable strings; `reviewed_by` is null or `{id:string,name:string}`; `reviewed_at` and `completed_at` are nullable ISO 8601 timestamps.

The stored evidence is a summary, without images or biometrics. `evidence_available` may be false because no evidence exists or fetching is incomplete. Provider-approved verifications without account review have evidence on the `signer_identity_verified` activity instead. HTTP 404 means assignment, signer or verification not found; HTTP 401 means authentication failed.

#### Download Identity Review Image

**Operation:** Assignment → `downloadIdentityReviewImage`.
**Endpoint:** `GET /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/identity-verification/images/{name}`.
**Authentication:** API key only. Selecting OAuth2 fails before the request; the OAuth-readable review summary does not grant access to evidence images.
**Node parameters:** Document, Assignment ID and Signer ID (required); Image Name (`document_front`, default; `document_back`, `document_pdf` or `face`); Put Output In Field (default `data`). Choose an image listed in the open review's `images`.
**Request:** no body.
**Response media types:** `image/jpeg`, `image/png` or `application/pdf`, with `Cache-Control: no-store`. No JSON envelope. The node writes the bytes using n8n binary storage and emits metadata:

```json
{
	"documentId": "<document-id>",
	"assignmentId": "<assignment-id>",
	"signerId": "<signer-id>",
	"name": "face",
	"fileName": "<signer-id>-face.jpg",
	"mimeType": "image/jpeg",
	"size": 12345
}
```

All metadata fields are strings except `size` (bytes, integer). The binary is attached under the selected property. Images are fetched from the provider and available only while InReview. HTTP 404 also means the review has closed or the named image is absent. Unknown image names and empty binary responses fail. Restrict execution-data access and retention because evidence contains identity documents and face photos.

#### Decide Identity Review

**Operation:** Assignment → `decideIdentityReview`.
**Endpoint:** `POST /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/identity-verification/review`.
**Authentication:** API key only. Selecting OAuth2 fails before the request.
**Node parameters:** Document, Assignment ID and Signer ID (required); Decision (`Approved`, default, or `Rejected`); Review Note (optional, up to 2000 Unicode code points).
**Request media type:** `application/json`.

```json
{ "decision": "Approved", "note": "Reviewed by the account operator" }
```

The complete request schema is `{decision:"Approved"|"Rejected",note?:string|null}`. The node omits a blank note. The response is the complete `SignerIdentityReview` object described above, with the decided status, reviewer and timestamps filled in, and `images: []`.

Requires InReview verification and a document in `pending_signature` or `pending_identity_review`. Approval releases certification after all signatures and all other reviews complete. Rejection cancels the document as `rejected_by_user` and sends cancellation notices to every signer and copy receiver; the review note is logged and sent to the provider but never shown to signers. The signer receives no separate decision message. HTTP 400 means invalid decision, verification no longer InReview or document no longer awaiting signatures; HTTP 404 means assignment, signer or verification not found. Reconcile the review before repeating a decision after an uncertain result.

### Template

#### List workspace templates

Lists templates in the workspace and supports pagination (return all or limited) via the shared list handler. The node exposes `search`, `status`, `tags`, and `sort` query controls.

**Endpoint:** `GET /accounts/{accountId}/templates`

**Node parameters:**

- Return All — boolean — optional — if true, paginates through every result; otherwise the Limit applies.
- Limit — number — optional (shown only when Return All is false) — max number of results to return.
- Filters — collection — optional, containing:
  - Expand (`expand`) — options — optional — `default_document_tags` adds each template's `default_document_tags`.
  - Search — string — optional — partial match on the template name.
  - Status — options — optional — one of `failed`, `new`, `processing`, `ready`, `uploaded`, `uploading`, or Any (empty = no filter).
  - Tag IDs — string (multiple values) — optional — tag IDs joined into a comma-separated `tags` query param.
  - Sort — string — optional — for example `name` or `updated_at`.

**Example request:**

```json
{
	"query": {
		"search": "contract"
	}
}
```

Use an API key or OAuth `templates:read`. Members see their own templates and templates in their teams regardless of sender visibility. Supply a status, tag IDs (all must match) or a sort key of `name` or `updated_at`. Prefix with `-` for descending order. The default is `-updated_at`.

**Example response:**

```json
[
	{
		"id": "<template-id-1>",
		"name": "sample-contract-one-page.pdf",
		"document_name": "sample-contract-one-page.pdf",
		"message": null,
		"status": "ready",
		"pages": [
			{
				"id": "<page-id-3>",
				"number": 1,
				"height": 2100,
				"width": 1275,
				"download_url": "https://api.assinafy.com.br/v1/accounts/1a/templates/<template-id-1>/pages/<page-id-3>/download",
				"fields": []
			}
		],
		"roles": [
			{
				"id": "<role-id-2>",
				"name": "Editor",
				"assignment_type": "Editor",
				"created_at": "2024-07-19T15:23:03Z",
				"updated_at": "2024-07-19T15:23:03Z"
			}
		],
		"tags": [{ "id": "<tag-id-1>", "name": "HR" }],
		"created_at": "2024-07-19T15:23:03Z",
		"updated_at": "2024-07-19T15:23:03Z"
	}
]
```

The list endpoint returns an array of template objects (paginated via `X-Pagination-*` headers, which the list handler follows when Return All is enabled). `default_document_tags` appears in Get, and in this list only when Expand asks for it.

#### Get a template

Retrieves a single template by ID, including its pages, roles, field placements, and tags.

**Endpoint:** `GET /accounts/{accountId}/templates/{templateId}`

**Node parameters:**

- Template ID — resourceLocator — required — template selected from a searchable list or entered by ID.

**Example response:**

```json
{
	"resource": "template",
	"id": "<template-id-1>",
	"name": "sample-contract-one-page.pdf",
	"document_name": "sample-contract-one-page.pdf",
	"message": null,
	"status": "ready",
	"pages": [
		{
			"id": "<page-id-3>",
			"number": 1,
			"height": 2100,
			"width": 1275,
			"download_url": "https://api.assinafy.com.br/v1/accounts/1a/templates/<template-id-1>/pages/<page-id-3>/download",
			"fields": [
				{
					"id": "<template-field-id-1>",
					"field_id": "<field-id-8>",
					"role_id": "<role-id-2>",
					"label": "Full Name",
					"display_settings": null,
					"created_at": "2024-07-19T15:23:03Z",
					"updated_at": "2024-07-19T15:23:03Z"
				}
			]
		}
	],
	"roles": [
		{
			"id": "<role-id-2>",
			"name": "Editor",
			"assignment_type": "Editor",
			"created_at": "2024-07-19T15:23:03Z",
			"updated_at": "2024-07-19T15:23:03Z"
		}
	],
	"tags": [{ "id": "<tag-id-1>", "name": "HR" }],
	"default_document_tags": [{ "id": "<tag-id-1>", "name": "HR" }],
	"created_at": "2024-07-19T15:23:03Z",
	"updated_at": "2024-07-19T15:23:03Z"
}
```

The single-template response additionally includes `default_document_tags` (tags automatically applied to every document created from this template), which is absent from the List response.

---

### Tag

#### Create a workspace tag

Creates a new workspace-scoped tag that can later be attached to documents and templates.

**Endpoint:** `POST /accounts/{accountId}/tags`

**Node parameters:**

- Name — string — required — Tag display name, max 64 characters; Assinafy trims and collapses whitespace. Commas are allowed and have no special meaning in this single-name body. Returns 409 if a tag with the same name (case-insensitive) already exists.
- Color — color (hex) — optional — 6-character hex color, with or without the leading `#`. Normalized by the SDK; omitted from the request body when empty.
- Idempotency Key (`idempotencyKey`) — string — optional — see [Idempotency keys](#idempotency-keys).

**Example request:**

```json
{
	"name": "Contracts",
	"color": "ff8800"
}
```

**Example response:**

```json
{
	"resource": "tag",
	"id": "1031...",
	"name": "sdk-example-tag",
	"color": "ff8800",
	"created_at": "2026-05-14T12:00:00Z",
	"updated_at": "2026-05-14T12:00:00Z"
}
```

#### List workspace tags

Lists the tags in the workspace, ordered alphabetically by name.

**Endpoint:** `GET /accounts/{accountId}/tags`

**Node parameters:**

- Return All — boolean — optional — Return every tag (auto-paginates) instead of a limited page.
- Limit — number — optional (shown when Return All is off) — Max results to return, 1–100, default 50.
- Filters — collection — optional — Contains:
  - Expand (`expand`) — multiOptions — optional — any of `in_use` (boolean), `documents_count`, `templates_count` and `default_for_templates_count` (integers), sent comma-separated. Each selected property is added to every tag. In a workspace with teams, `in_use` and `documents_count` return 403 to a member who does not see every team.
  - Search — string — optional — Case-insensitive substring filter applied to the tag name (sent as the `search` query param).
  - Sort — string — optional — `name` (default), `created_at` or `updated_at`; prefix with `-` for descending.

**Example request:**

```json
{
	"search": "contract"
}
```

**Example response:**

```json
[
	{
		"id": "1031...",
		"name": "sdk-example-tag",
		"color": "ff8800",
		"created_at": "2026-05-14T12:00:00Z",
		"updated_at": "2026-05-14T12:00:00Z"
	}
]
```

#### Update a workspace tag

Updates a tag's name and/or color. Existing document and template attachments are preserved; only the tag's own attributes change.

**Endpoint:** `PUT /accounts/{accountId}/tags/{tagId}`

**Node parameters:**

- Tag — resourceLocator — required — The tag to update, selected from a searchable list (`getTags`) or by ID.
- Update Fields — collection — optional — Contains:
  - Require Two-Factor Authentication (`require_mfa`) — boolean, owner API key. Send `{"require_mfa":true}` to require MFA in Assinafy apps. The owner must already use MFA or the API returns 409 `OwnerMfaRequired`. False removes the requirement. API keys and third-party OAuth grants are unaffected. The response is the updated `Account`.
  - Name — string — optional — New display name (trimmed). Commas are allowed. Omit to leave unchanged.
  - Color — color (hex) — optional — New 6-character hex color, with or without the leading `#`.
  - Clear Color — boolean — optional — When true, clears the existing color (sends `color: null`).

Notes: At least one update field must be provided or the node errors before calling the API. Setting both Color and Clear Color is rejected with a node error. Returns 409 if another tag already uses the new name (case-insensitive).

**Example request:**

```json
{
	"name": "Sales Contracts",
	"color": "112233"
}
```

To clear the color instead:

```json
{
	"name": "Sales Contracts",
	"color": null
}
```

**Example response:**

```json
{
	"resource": "tag",
	"id": "1031...",
	"name": "Sales Contracts",
	"color": "112233",
	"created_at": "2026-05-14T12:00:00Z",
	"updated_at": "2026-05-14T13:00:00Z"
}
```

#### Delete a workspace tag

Deletes a tag from the workspace. By default fails with `409 TagInUse` if a document or template, including a deleted one, still has the tag or a template adds it by default.

**Endpoint:** `DELETE /accounts/{accountId}/tags/{tagId}`

**Node parameters:**

- Tag — resourceLocator — required — The tag to delete, selected from a searchable list (`getTags`) or by ID.
- Force — boolean — optional — When true, detaches the tag from all documents and templates before deleting it (sent as `force=true`); the documents and templates themselves are not deleted. Defaults to false.

**Example request:** (query params, no body)

```json
{
	"force": true
}
```

**Example response:** The SDK does not return the raw API body (`{ "deleted": true }`); it synthesizes and returns a confirmation object:

```json
{
	"deleted": true,
	"tagId": "1031...",
	"force": true
}
```

---

### Field Definition

#### Create a field definition

Creates a new workspace field definition (custom input field) in the account. Create and Update accept an API key or OAuth `documents:write` and return a `Field`. For a pick-one field send JSON such as `{"type":"choice","name":"Plan","choices":["Monthly","Annual"],"display":"radio","is_required":false}`. Each label must be distinct, 1–100 Windows-1252 characters without controls, surrounding spaces, angle brackets or HTML entities. Invalid settings return 400. Other types ignore choices and display. A required checkbox must be checked.

**Endpoint:** `POST /accounts/{accountId}/fields`

**Node parameters:**

- Type — string — required — Input type code (use List Types to discover allowed values).
- Name — string — required — Display label shown to signers.
- Additional Fields — collection — optional:
  - Choices (`choices`) — 2–20 strings, required for `choice`.
  - Display (`display`) — `menu` (default, including null) or `radio`.
  - Regex — string — optional — Regular expression to validate text inputs (effective only for text types).
  - Is Required — boolean — optional — Defaults to true.
  - Is Active — boolean — optional — Defaults to true.
- Idempotency Key (`idempotencyKey`) — string — optional — see [Idempotency keys](#idempotency-keys).

**Example request:**

```json
{
	"type": "text",
	"name": "sdk-example-field",
	"is_required": true,
	"is_active": true
}
```

**Example response:**

```json
{
	"resource": "field_definition",
	"id": "1031...",
	"name": "sdk-example-field",
	"type": "text",
	"regex": null,
	"is_pre_defined": false,
	"is_active": true,
	"is_required": true,
	"is_standard": false,
	"is_read_only": false,
	"is_visible": true
}
```

#### Delete a field definition

Deletes a field definition. A field definition already used in a document cannot be deleted.

**Endpoint:** `DELETE /accounts/{accountId}/fields/{fieldId}`

**Request body:** none.

**Node parameters:**

- Field ID — string — required — ID of the field definition to delete.

**Example response:**

```json
{
	"deleted": true,
	"fieldId": "1031..."
}
```

The API returns an empty `data: []`; the SDK synthesizes the `{ deleted, fieldId }` object shown above.

#### Get a field definition

Retrieves a single field definition by ID.

**Endpoint:** `GET /accounts/{accountId}/fields/{fieldId}`

**Node parameters:**

- Field ID — string — required — ID of the field definition to retrieve.

**Example response:**

```json
{
	"resource": "field_definition",
	"id": "<field-id-2>",
	"name": "Field Name",
	"type": "text",
	"regex": null,
	"is_active": true,
	"is_required": true,
	"is_standard": false,
	"is_read_only": false,
	"is_visible": true
}
```

#### List workspace field definitions

Lists the field definitions in the workspace. The SDK returns them wrapped under a `fields` key.

**Endpoint:** `GET /accounts/{accountId}/fields`

**Node parameters:**

- Filters — collection — optional:
  - Include Inactive — boolean — optional — Return inactive records too (default false).
  - Include Standard — boolean — optional — Include standard fields (signature, initial, signatureDate); default false.

**Example request:**

```json
{
	"include_inactive": false,
	"include_standard": false
}
```

(Sent as query string; empty values are stripped, while explicit `false` values are forwarded.)

**Example response:**

```json
{
	"fields": [
		{
			"id": "<field-id-4>",
			"name": "Name",
			"type": "personName",
			"regex": null,
			"is_pre_defined": true,
			"is_active": true,
			"is_required": false,
			"is_standard": false,
			"is_read_only": false,
			"is_visible": true
		},
		{
			"id": "<field-id-5>",
			"name": "CPF",
			"type": "cpf",
			"regex": null,
			"is_pre_defined": true,
			"is_active": true,
			"is_required": false,
			"is_standard": false,
			"is_read_only": false,
			"is_visible": true
		}
	]
}
```

#### List allowed input types

Lists the input type codes available for field definitions. This is a non-account-scoped endpoint. The SDK returns the list wrapped under a `types` key.

Validation rules include: `cpf` expects 11 digits; `cnpj` accepts 14 characters, with A–Z allowed in positions 1–12 and numeric check digits in positions 13–14. Punctuation is ignored during validation.

**Endpoint:** `GET /field-types`

**Node parameters:** none.

**Example response:**

```json
{
	"types": [
		{ "type": "personName", "name": "Nome" },
		{ "type": "cpf", "name": "CPF" },
		{ "type": "text", "name": "Texto" }
	]
}
```

#### Update a field definition

Updates only supplied fields. Send at least one, for example `{"choices":["Monthly","Annual"],"display":"menu"}`. Choices and Display follow the creation rules. Standard fields cannot be updated. Other predefined fields accept only `is_active` and `is_required`. Placed fields cannot change to or from `choice` or `checkbox`.

**Endpoint:** `PUT /accounts/{accountId}/fields/{fieldId}`

**Node parameters:**

- Field ID — string — required — ID of the field definition to update.
- Update Fields — collection — optional (at least one required):
  - Is Active — boolean — optional.
  - Is Required — boolean — optional.
  - Name — string — optional.
  - Regex — string — optional.
  - Type — string — optional.

**Example request:**

```json
{
	"name": "New Field Name"
}
```

**Example response:**

```json
{
	"resource": "field_definition",
	"id": "<field-id-3>",
	"name": "New Field Name",
	"type": "text",
	"regex": null,
	"is_active": true,
	"is_required": true,
	"is_standard": false,
	"is_read_only": false,
	"is_visible": true
}
```

#### Validate a value against a field definition

Validates a single value against a field definition. **Authenticate With** selects the credentials explicitly: **Workspace Credentials** (default) sends the selected Assinafy credential; **Signer Access Code** sends only the code as the `signer-access-code` query parameter, with no API key or OAuth token, and rejects a blank code. The Account ID in the path still comes from the credential.

**Endpoint:** `POST /accounts/{accountId}/fields/{fieldId}/validate`

**Node parameters:**

- Field ID — string — required — ID of the field definition to validate against.
- Authenticate With — options — `workspaceCredentials` (default) or `signerAccessCode`.
- Signer Access Code — string (password) — required when Authenticate With is Signer Access Code.
- Value — string — optional — Value to validate; empty text checks an empty answer. An expression keeps its type, so `{{ true }}` sends a boolean: a `checkbox` takes only `true`, `false` or `null`.

**Example request:**

```json
{
	"value": "400.676.228-36"
}
```

In Signer Access Code mode the request is `POST …/validate?signer-access-code=<signer-access-code>` without credentials.

**Example response:**

```json
{
	"type": "text",
	"success": true,
	"error_message": ""
}
```

#### Validate multiple values at once

Validates multiple `{field_id, value}` pairs in a single request. It uses the same **Authenticate With** choice as Validate. The node returns the results wrapped under a `results` key.

**Endpoint:** `POST /accounts/{accountId}/fields/validate-multiple`

**Node parameters:**

- Authenticate With — options — `workspaceCredentials` (default) or `signerAccessCode`.
- Signer Access Code — string (password) — required when Authenticate With is Signer Access Code.
- Items (JSON) — json — required — Array of `{ "field_id": "...", "value": "..." }` objects (must be a non-empty array).

**Example request:**

```json
[
	{ "field_id": "<field-id-6>", "value": "<government-id>" },
	{ "field_id": "<field-id-7>", "value": "user@example.com" }
]
```

The request body is the bare JSON array (not wrapped in an object).

**Example response:**

```json
{
	"results": [
		{
			"field_id": "<field-id-6>",
			"type": "cpf",
			"success": false,
			"error_message": "Invalid CPF."
		},
		{
			"field_id": "<field-id-7>",
			"type": "email",
			"success": true,
			"error_message": ""
		}
	]
}
```

---

### Webhook

The Webhook resource manages the account's webhook endpoints, inspects the event catalog, and reviews/retries delivery history. A workspace holds 1 webhook endpoint, or up to 3 on paid plans; each endpoint has its own URL, event list, contact email and signing setting, and every active endpoint subscribed to an event receives it. The subscription operations (**Register**, **Get**, **Inactivate Subscription**) act on the workspace's oldest endpoint. All account-scoped paths use the Account ID from the credential. Action operations accept an API key or an OAuth Bearer token for the consented workspace. OAuth needs `account:read` to read endpoints or the subscription, `webhooks:write` to create, update, delete, register or inactivate them, and `documents:read` to list event types or dispatches. Reading an existing signing secret is API-key only. Rotating a secret accepts an API key or OAuth `webhooks:write`. The **Assinafy Trigger** manages its endpoint with an API-key credential.

New or changed delivery URLs must use HTTPS and resolve only to public addresses. The production API rejects private, loopback, link-local and reserved addresses with 400 and does not follow redirects. The node accepts loopback HTTP only to support local API fixtures; production will reject those URLs.

Webhook endpoint object (`WebhookEndpoint`) returned by the endpoint operations:

| Field             | Type              | Description                                                   |
| ----------------- | ----------------- | ------------------------------------------------------------- |
| `resource`        | string, optional  | `activity_event_subscription` in single-resource responses    |
| `id`              | string            | Endpoint ID                                                   |
| `name`            | string \| null    | Label that tells endpoints apart                              |
| `url`             | string            | URL receiving the events                                      |
| `email`           | string            | Contact for delivery-failure notices                          |
| `events`          | string[]          | Event types delivered to this endpoint                        |
| `is_active`       | boolean           | Whether events are delivered                                  |
| `is_held`         | boolean           | Whether delivery is paused after consecutive failures         |
| `held_since`      | integer / null    | Unix seconds when the pause began; null when not paused       |
| `signing_enabled` | boolean           | Whether deliveries carry a `webhook-signature` header         |
| `secret`          | string, optional  | Returned once when creating a signing secret; keep it private |
| `created_at`      | string (ISO 8601) | Creation time                                                 |
| `updated_at`      | string (ISO 8601) | Last change                                                   |

#### List Endpoints

Lists the workspace's webhook endpoints, oldest first, one n8n item per endpoint.

**Endpoint:** `GET /accounts/{accountId}/webhooks/endpoints`

**Node parameters:** Filters → URL — optional exact delivery URL. When set, the request adds `?url=<registered-url>`.

**Example response (one item):**

```json
{
	"id": "a1b2c3d4e5f6a7b8c9d0e1f2a3b4",
	"name": "CRM",
	"url": "https://example.com/hooks/assinafy",
	"email": "ops@example.com",
	"events": ["document_ready", "signer_signed_document"],
	"is_active": true,
	"is_held": false,
	"held_since": null,
	"signing_enabled": true,
	"created_at": "2026-10-01T12:00:00Z",
	"updated_at": "2026-10-01T12:00:00Z"
}
```

#### Create Endpoint

Registers a new URL to receive the workspace's events. Creating an endpoint past the plan limit returns `403`; a URL already used by another endpoint of the workspace returns `400`. With signing enabled, the creation response includes `secret` once. Store it securely. API-key callers can also read it with **Get Endpoint Signing Secret**. API-key and OAuth callers can use **Rotate Endpoint Signing Secret** to replace a lost secret and receive the new one.

**Endpoint:** `POST /accounts/{accountId}/webhooks/endpoints`

**Node parameters:**

- URL — string — required — HTTPS delivery URL resolving to public addresses; relative URLs, user information and fragments are rejected. Loopback HTTP is accepted by the node only for local API fixtures.
- Notification Email — string — required — contact for delivery-failure notices.
- Events — multiOptions — optional — event types; empty selects the default set (`document_ready`, `document_prepared`, `signer_signed_document`, `signer_rejected_document`, `document_processing_failed`).
- Is Active — boolean — optional — default `true`.
- Additional Fields — collection — optional:
  - Name — string — label for the endpoint.
  - Signing Enabled — boolean — sign deliveries with a Standard Webhooks signature (API default `false`).

**Example request:**

```json
{
	"url": "https://example.com/hooks/assinafy",
	"email": "ops@example.com",
	"events": ["document_ready", "signer_signed_document"],
	"is_active": true,
	"name": "CRM",
	"signing_enabled": true
}
```

**Example response:** the complete `WebhookEndpoint` above, including `resource`, plus `secret: "whsec_<base64-key>"` once when signing is enabled.

#### Get Endpoint

**Endpoint:** `GET /accounts/{accountId}/webhooks/endpoints/{endpointId}`

**Node parameters:** Endpoint ID — string — required.

**Example response:** one `WebhookEndpoint`. Unknown IDs return `404`.

#### Update Endpoint

Changes only supplied fields. Enabling signing when the endpoint has no secret generates a secret and returns it once in `secret`; enabling already enabled signing preserves the current secret without returning it. Setting signing to false discards the secret. Changing the URL or sending `is_active: true` lifts a delivery pause. A duplicate URL or a new/changed URL that fails the public-HTTPS rules returns `400`.

**Endpoint:** `PUT /accounts/{accountId}/webhooks/endpoints/{endpointId}`

**Node parameters:**

- Endpoint ID — string — required.
- Update Fields — collection — at least one of: Events (non-empty), Is Active, Name, Notification Email, Signing Enabled, URL. `false` values are sent.

**Example request:**

```json
{ "events": ["document_ready"], "is_active": false, "signing_enabled": false }
```

**Example response:** the complete updated `WebhookEndpoint`, with a one-time `secret` only when signing was newly enabled.

#### Delete Endpoint

Stops delivering events to the endpoint and frees its slot.

**Endpoint:** `DELETE /accounts/{accountId}/webhooks/endpoints/{endpointId}`

**Node parameters:** Endpoint ID — string — required.

**Example response:**

```json
{ "deleted": true, "id": "a1b2c3d4e5f6a7b8c9d0e1f2a3b4" }
```

#### Delete Endpoint by URL

**Operation:** Webhook → `deleteEndpointByUrl`.
**Endpoint:** `DELETE /accounts/{accountId}/webhooks/endpoints?url=<registered-url>`.
**Authentication:** API key or OAuth credential (`webhooks:write`).
**Node parameters:** URL — required, exact registered delivery URL, including its query, without user information or a fragment. HTTPS and legacy public HTTP registrations are accepted for deletion; this operation does not register a new delivery target.
**Request:** no body; the HTTP client URL-encodes the query value.
**API response:** `{ "status": 200, "message": "", "data": [] }`.
**Complete node output:**

```json
{ "deleted": true, "url": "https://example.com/hooks/assinafy?app=n8n" }
```

Deletion stops delivery and frees the endpoint slot. HTTP 400 means missing URL; HTTP 404 means no endpoint in this workspace has that exact URL. Other endpoints are unchanged.

#### Get Endpoint Signing Secret

Returns the secret used to sign deliveries to the endpoint. Returns `400` when signing is disabled. Not available to OAuth applications; with OAuth2 authentication the node fails before sending the request.

**Endpoint:** `GET /accounts/{accountId}/webhooks/endpoints/{endpointId}/secret`

**Node parameters:** Endpoint ID — string — required.

**Example response:**

```json
{ "secret": "whsec_<base64-encoded key>" }
```

The output is a credential; keep it out of logs and shared executions.

#### Rotate Endpoint Signing Secret

Replaces the secret and returns the new one. Deliveries after rotation are signed only with the new secret. API-key authentication or OAuth `webhooks:write` is accepted. Returns `400` when signing is disabled. Receiver caches can still accept the old key until they expire; rotation is not immediate receiver-side revocation. The Assinafy Trigger caches a secret for up to 60 seconds and refreshes sooner on a signature mismatch.

**Endpoint:** `POST /accounts/{accountId}/webhooks/endpoints/{endpointId}/secret/rotate`

**Node parameters:** Endpoint ID — string — required. **Request body:** none.

**Example response:**

```json
{ "secret": "whsec_<base64-encoded key>" }
```

#### Register Subscription

Updates the workspace's oldest webhook endpoint, creating it when the workspace has none. Workspaces with several endpoints should use **Update Endpoint**.

**Endpoint:** `PUT /accounts/{accountId}/webhooks/subscriptions`

**Node parameters:**

- URL — string — required — absolute HTTPS endpoint on public addresses (for example `https://example.com/hooks/assinafy`). The node rejects relative URLs, embedded user information and fragments. Loopback HTTP is accepted only for local API fixtures; production rejects private and loopback destinations.
- Notification Email — string — required — address contacted if webhook deliveries start failing.
- Events — multiOptions — optional — event types to subscribe to. If left empty, the SDK falls back to the default set (`document_ready`, `document_prepared`, `signer_signed_document`, `signer_rejected_document`, `document_processing_failed`).
- Is Active — boolean — optional — whether delivery is active (default `true`).

Available event values: `assignment_created`, `document_contract_amended`, `document_contract_amendment_updated`, `document_contract_expired`, `document_contract_expiring`, `document_contract_renewal_notice`, `document_contract_renewed`, `document_contract_terminated`, `document_contract_updated`, `document_expired`, `document_expiring`, `document_metadata_ready`, `document_prepared`, `document_processing_failed`, `document_ready`, `document_uploaded`, `signature_reminder_sent`, `signature_request_delivered`, `signature_request_delivery_failed`, `signature_request_opened`, `signature_requested`, `signer_created`, `signer_data_confirmed`, `signer_email_verified`, `signer_identity_review_approved`, `signer_identity_review_rejected`, `signer_identity_review_required`, `signer_identity_verification_failed`, `signer_identity_verified`, `signer_rejected_document`, `signer_signed_document`, `signer_viewed_document`, `signer_whatsapp_verified`, `template_created`, `template_processed`, `template_processing_failed`, `user_rejected_document`.

**Example request:**

```json
{
	"url": "https://example.com/hooks/assinafy",
	"email": "ops@example.com",
	"events": ["document_ready", "document_prepared"],
	"is_active": true
}
```

**Example response:**

```json
{
	"events": ["document_ready", "document_prepared"],
	"is_active": true,
	"is_held": false,
	"held_since": null,
	"url": "https://example.com/hooks/assinafy",
	"email": "ops@example.com",
	"updated_at": "2023-05-10T14:58:24Z"
}
```

#### Get Subscription

Retrieves the workspace's oldest webhook endpoint in the subscription shape. Workspaces with several endpoints should use **List Endpoints**.

**Endpoint:** `GET /accounts/{accountId}/webhooks/subscriptions`

**Node parameters:** none.

**Example response:**

```json
{
	"events": ["document_ready", "document_prepared"],
	"is_active": false,
	"is_held": false,
	"held_since": null,
	"url": "https://example.com/test",
	"email": "sdk@example.com",
	"updated_at": "2023-05-10T14:58:24Z"
}
```

If no subscription has ever been registered the API returns a sentinel (`{"events":[],"url":null,"email":null,"is_active":true}`); the SDK treats this as "no subscription" and returns the object below. An unknown workspace is a `404` error.

```json
{ "subscribed": false }
```

#### Inactivate Subscription

Deactivates the workspace's oldest webhook endpoint without deleting it. While inactive, no events are sent to it; other endpoints are unaffected.

**Endpoint:** `PUT /accounts/{accountId}/webhooks/inactivate`

**Node parameters:** none.

**Request body:** none.

**Example response:**

```json
{
	"events": ["document_ready", "document_prepared"],
	"is_active": false,
	"is_held": false,
	"held_since": null,
	"url": "https://example.com/test",
	"email": "sdk@example.com",
	"updated_at": "2023-05-10T14:58:24Z"
}
```

> To remove an endpoint and free its slot, use **Delete Endpoint**.

#### List Event Types

Lists the webhook event types exposed by the API (catalog of subscribable events with descriptions). This is a global endpoint and not account-scoped.

**Endpoint:** `GET /webhooks/event-types`

**Node parameters:** none.

**Example response:** the SDK wraps the array under an `eventTypes` key:

```json
{
	"eventTypes": [
		{
			"id": "document_uploaded",
			"description": "Triggered when the User has uploaded a Document"
		},
		{
			"id": "document_prepared",
			"description": "Triggered when the User as subject prepares a Document."
		},
		{
			"id": "document_ready",
			"description": "Triggered when the document is certificated after signatures and any required identity review."
		}
	]
}
```

#### List Dispatches

Lists webhook delivery history retained for seven days: each delivery attempt, its payload and outcome for the account. Supports n8n pagination via Return All / Limit, and forwards filters as query params.

**Endpoint:** `GET /accounts/{accountId}/webhooks`

**Node parameters:**

- Return All — boolean — optional — return all results, paging automatically (default `false`).
- Limit — number — optional — max results when Return All is off (default 50).
- Filters — collection — optional, with options:
  - Delivered — options — optional — `Any`, `Delivered` (`true`), or `Not Delivered` (`false`).
  - Endpoint ID — string — optional — only deliveries sent to this endpoint (`endpoint_id`).
  - Event — options — optional — filter by event type (`Any` / one of the catalog values).
  - From (Unix Timestamp) — number — optional — only dispatches after this time.
  - To (Unix Timestamp) — number — optional — only dispatches before this time.
  - Sort — string — optional — `created_at` or `delivered`; prefix with `-` for descending (default `-created_at`).

Empty filter values are stripped; `from`/`to` are dropped when zero before being sent.

**Example request (query):**

```json
{
	"event": "document_ready",
	"delivered": "false",
	"from": 1705312000,
	"to": 1705320000
}
```

**Example response:**

```json
[
	{
		"id": "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6",
		"event": "document_ready",
		"activity_id": 456,
		"endpoint_id": "a1b2c3d4e5f6a7b8c9d0e1f2a3b4",
		"endpoint": "https://example.com/webhook",
		"payload": {
			"id": 456,
			"event": "document_ready",
			"message": null,
			"payload": null,
			"origin": null,
			"created_at": 1787227200,
			"subject": {
				"resource": "account",
				"id": "<account-id>",
				"name": "Example Workspace",
				"type": "Account"
			},
			"object": {
				"resource": "document",
				"id": "abc123",
				"name": "contract.pdf",
				"type": "Document"
			},
			"account_id": "<account-id>"
		},
		"delivered": true,
		"webhook_id": "<webhook-message-id>",
		"attempt": 1,
		"kind": "scheduled",
		"will_retry": false,
		"http_status": 200,
		"response_body": "OK",
		"error": null,
		"created_at": "2026-08-20T12:30:00Z",
		"updated_at": "2026-08-20T12:30:00Z"
	}
]
```

The full `WebhookDispatch` schema is in the shared catalog. `webhook_id` identifies the same event/endpoint across attempts, `attempt` starts at 1, and `kind` is `scheduled`, `probe` or `manual`. `will_retry` says whether another attempt follows and is false for successful or final attempts. The message ID and attempt may be null on older entries. When no delivery history exists, this operation returns no output items.

#### Retry Dispatch

Retries delivery of a specific webhook dispatch entry without waiting for automatic retries. Returns the newly created dispatch entry. It sends immediately even while the endpoint is held; success lifts the pause.

**Endpoint:** `POST /accounts/{accountId}/webhooks/{dispatchId}/retry`

**Node parameters:**

- Dispatch ID — string — required — the ID of the webhook dispatch entry to retry.

**Request body:** none.

**Example response:**

```json
{
	"resource": "activity_dispatching_history",
	"id": "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6",
	"event": "document_ready",
	"activity_id": 456,
	"endpoint_id": "a1b2c3d4e5f6a7b8c9d0e1f2a3b4",
	"endpoint": "https://example.com/webhook",
	"payload": {
		"id": 456,
		"event": "document_ready",
		"message": null,
		"payload": null,
		"origin": null,
		"created_at": 1787227200,
		"subject": {
			"resource": "account",
			"id": "<account-id>",
			"name": "Example Workspace",
			"type": "Account"
		},
		"object": {
			"resource": "document",
			"id": "abc123",
			"name": "contract.pdf",
			"type": "Document"
		},
		"account_id": "<account-id>"
	},
	"delivered": true,
	"webhook_id": "<webhook-message-id>",
	"attempt": 2,
	"kind": "manual",
	"will_retry": false,
	"http_status": 200,
	"response_body": "OK",
	"error": null,
	"created_at": "2026-08-20T12:30:00Z",
	"updated_at": "2026-08-20T12:30:00Z"
}
```

`endpoint_id` is `null` once the endpoint is deleted. A retry is sent only to the endpoint of that entry; it fails with `404` if the entry does not belong to the account, or `400` if the endpoint is inactive or the event type is not subscribed.

### Webhook delivery payloads

Assinafy sends each event to every active endpoint subscribed to it, independently per endpoint, with this delivery contract:

| Property              | Contract                                                                                                                                                                                                                            |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Method and media type | `POST`, `Content-Type: application/json`, `Connection: close`.                                                                                                                                                                      |
| `User-Agent`          | `Assinafy-Webhooks/1.0`.                                                                                                                                                                                                            |
| `webhook-id`          | Same message ID for every attempt of one event to one endpoint.                                                                                                                                                                     |
| `webhook-timestamp`   | Unix seconds of this delivery attempt.                                                                                                                                                                                              |
| `webhook-signature`   | Present only when endpoint signing is enabled; see below.                                                                                                                                                                           |
| Success               | Any `2xx` response.                                                                                                                                                                                                                 |
| Attempts              | Up to six per event, about ten minutes apart. Connection errors, timeouts, HTTP 408, 429 and 5xx are retried; other non-2xx statuses are final.                                                                                     |
| Delivery pause        | After ten consecutive failed deliveries, `is_held` becomes true. The oldest missed event is probed after 3 minutes, then 15, then 60, then every 6 hours. A successful probe lifts the pause and drains missed events oldest first. |
| Resume                | Supplying the URL on an active endpoint or sending `is_active: true` lifts the pause. Retry Dispatch sends one attempt immediately while held; success also lifts the pause.                                                                                |
| History               | Entries last seven days. Only owners see payloads and response bodies (up to 2,000 characters). Other members receive null for both.                                                                                                                                             |

Every non-2xx response, connection failure or timeout counts toward the pause, including final failures. `will_retry` in dispatch history indicates whether another attempt follows. Return a 2xx promptly, then process the event asynchronously. An event can be delivered more than once: deduplicate by `webhook-id`, which distinguishes the same event sent to different endpoints. The body's integer `id` identifies the underlying activity.

#### Verifying signatures

Signatures follow the [Standard Webhooks](https://www.standardwebhooks.com) specification:

1. Take the raw request body exactly as received.
2. Build `{webhook-id}.{webhook-timestamp}.{body}`.
3. Base64-decode the part of the endpoint secret after `whsec_`, compute HMAC-SHA256 of the content with it, and base64-encode the result.
4. `webhook-signature` holds one or more space-separated `v1,<signature>` entries; accept the request when any entry matches (constant-time comparison).
5. Reject timestamps more than a few minutes from the receiver's clock.

Every webhook body has this complete common envelope; only `payload`, `subject`, and `object` vary by event:

```json
{
	"id": 456,
	"event": "document_uploaded",
	"message": null,
	"payload": null,
	"origin": {
		"ip": "203.0.113.10",
		"user-agent": "Assinafy"
	},
	"created_at": 1787227200,
	"subject": {
		"id": "<user-id>",
		"name": "Example User",
		"email": "user@example.com",
		"telephone": null,
		"government_id": null,
		"is_email_verified": true,
		"has_accepted_terms": true,
		"is_mfa_enabled": false,
		"is_password_set": true,
		"created_at": 1785585600,
		"to_be_deleted_at": null,
		"type": "User"
	},
	"object": {
		"resource": "document",
		"id": "<document-id>",
		"account_id": "<account-id>",
		"template_id": null,
		"name": "contract.pdf",
		"status": "uploaded",
		"artifacts": {},
		"is_closed": false,
		"signing_url": "https://app.assinafy.com.br/sign/<document-id>",
		"verification_code": null,
		"verification_url": null,
		"decline_reason": null,
		"declined_by": null,
		"tags": [],
		"assignment": null,
		"pages": [],
		"created_at": 1787227200,
		"updated_at": 1787227200,
		"type": "Document"
	},
	"account_id": "<account-id>"
}
```

Required common fields are `id:integer`, `event:string`, `created_at:integer`, `subject:object`, `object:object` and `account_id:string`. Optional `message` is reserved and currently always null; `payload` is an object or null, and `origin` is `{ip:string,"user-agent":string}` or null. All body timestamps, including nested `*_at` fields, are Unix seconds; REST response timestamps are ISO 8601 strings. `subject.type` is User, Signer or Account; `object.type` is Document, Signer or Template, using the corresponding resource fields in the [shared catalog](#shared-schema-catalog), with object relationships expanded. `subject` and `object` reflect their current state at delivery time; `payload` records the event-specific snapshot. An Account's internal `integration` property is removed. System events use the Account as subject. Document `has_contract` is omitted from webhooks.

The event catalog also includes `document_approved` (approval without a signature), `approval_rejected` (review stopped signing), `signer_handoff` (the participant transferred a pending document) and `signer_replaced` (the sender changed a pending signer). These events use the common delivery format. Assinafy does not specify their event-specific payload keys. The trigger forwards the complete body. Subscribe explicitly and read the document before acting on a participant change.

The following events have documented payload fields.

| Event                                 | Subject         | Object                | `payload` keys                                                                                                              |
| ------------------------------------- | --------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `document_uploaded`                   | User            | Document              | none                                                                                                                        |
| `document_metadata_ready`             | User            | Document              | none                                                                                                                        |
| `document_prepared`                   | User            | Document              | none                                                                                                                        |
| `assignment_created`                  | User            | Document              | `user_name`, `user_email`, `user_telephone`                                                                                 |
| `document_ready`                      | Account         | Document              | none                                                                                                                        |
| `document_processing_failed`          | Account         | Document              | `error_message`                                                                                                             |
| `document_expiring` | Document | Document | none |
| `document_expired` | Document | Document | none |
| `signature_requested` | User or Document (automatic reminder) | Document | `signer_full_name`, `signer_email`, `signer_whatsapp_phone_number`, `notification_method` (`email` or `whatsapp`) |
| `signature_reminder_sent` | Document | Document | `signer_full_name`, `signer_email`, `signer_whatsapp_phone_number`, `notification_method` (`email` or `whatsapp`) |
| `signature_request_delivery_failed` | Signer | Document | `signer_full_name`, `signer_email`, `signer_whatsapp_phone_number`, `notification_method` (`email` or `whatsapp`) |
| `signature_request_delivered` | Signer | Document | `signer_full_name`, `signer_email`, `signer_whatsapp_phone_number`, `notification_method` (`email`) |
| `signature_request_opened` | Signer | Document | `signer_full_name`, `signer_email`, `signer_whatsapp_phone_number`, `notification_method` (`email`) |
| `signer_created`                      | User            | Signer                | `signer_full_name`                                                                                                          |
| `signer_email_verified`               | Signer          | Document              | `signer_full_name`, `signer_email`                                                                                          |
| `signer_whatsapp_verified`            | Signer          | Document              | `signer_full_name`, `signer_whatsapp_phone_number`                                                                          |
| `signer_identity_verified`            | Signer          | Document              | `signer_full_name`, `evidence` when available                                                                               |
| `signer_identity_verification_failed` | Signer          | Document              | `signer_full_name`, `reason`                                                                                                |
| `signer_identity_review_required`     | Signer          | Document              | `signer_full_name`, `reason_codes`                                                                                          |
| `signer_identity_review_approved`     | Signer          | Document              | `signer_full_name`, `reviewer_id`, `reviewer_name`, `reason_codes`                                                          |
| `signer_identity_review_rejected`     | Signer          | Document              | `signer_full_name`, `reviewer_id`, `reviewer_name`, `note`                                                                  |
| `signer_data_confirmed`               | Signer          | Document              | `signer_full_name`, `signer_email`, `signer_whatsapp_phone_number`, `verification_method`                                   |
| `signer_viewed_document`              | Signer          | Document              | `signer_full_name`                                                                                                          |
| `signer_signed_document`              | Signer          | Document              | `signer_full_name`                                                                                                          |
| `signer_rejected_document`            | Signer          | Document              | `signer_full_name`                                                                                                          |
| `user_rejected_document`              | User            | Document              | `user_name`                                                                                                                 |
| `template_created`                    | User            | Template              | none                                                                                                                        |
| `template_processed`                  | User            | Template              | none                                                                                                                        |
| `template_processing_failed`          | Account         | Template              | `error_message`                                                                                                             |
| `document_contract_updated`           | User or Account | Document (root)       | `end_date`, `changed`, and `user_name` for a User subject                                                                   |
| `document_contract_renewal_notice`    | Account         | Document (root)       | `end_date`                                                                                                                  |
| `document_contract_expiring`          | Account         | Document (root)       | `days_before`, `end_date`                                                                                                   |
| `document_contract_expired`           | Account         | Document (root)       | `end_date`, `changed`                                                                                                       |
| `document_contract_renewed`           | User or Account | Document (root)       | `end_date`, `changed`, and `user_name` for a User subject                                                                   |
| `document_contract_terminated`        | User            | Document (root)       | `user_name`, `reason`, `end_date`, `changed`                                                                                |
| `document_contract_amended`           | User or Account | Document (parent)     | `document_id`, `relation_type`, `number`, `changes`, `end_date`, `changed`, and `user_name` for a User subject              |
| `document_contract_amendment_updated` | User            | Document (instrument) | `user_name`, `parent_document_id`, `relation_type`, `terms`, `changed`                                                      |

An invitation or reminder emits `signature_requested` for each channel that sent it. A reminder also emits `signature_reminder_sent`. For automatic envelope reminders, each outstanding document gets its event. Delivery and opening events refer to the document that sent the invitation. Email delivery and opening are reported once per message and omitted from activities. An opening may reflect image preloading or a link scanner. An asynchronous failure can follow delivery, including a spam report. Read `notification_history[].error_code` for the cause. An immediate refusal appears only in history. The hourly deadline check sends `document_expiring` once per deadline when less than 24 hours remain and pending signers are warned, and `document_expired` when the deadline passes with signatures missing.

`assignment_created` and `document_metadata_ready` have no guaranteed ordering: virtual assignments may emit `assignment_created` first. Treat unknown fields and events as forward-compatible additions.

#### Contract lifecycle webhook payloads

These eight events use the complete common envelope above. The `payload` schemas below list every event-specific field; all are present unless marked optional. Date values use `YYYY-MM-DD`. `changed` lists resource field names, while `changes` records each field's old and new values. Read Contract → Get or Get Related to fetch current terms; the Document in the envelope does not embed the contract terms.

| Event                                 | Complete `payload` schema                                                                                                                                           | When emitted                                                                                                                                                                                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `document_contract_updated`           | `{end_date:string/null,changed:string[],user_name?:string}`                                                                                                         | Own terms created/edited, ownership handed over, or another lifecycle/instrument action changes terms. `user_name` only for a User subject. Follows amended/renewed/expired/terminated events when terms actually change. No event for an unchanged write.                 |
| `document_contract_renewal_notice`    | `{end_date:string}`                                                                                                                                                 | First hourly run finding the notice period due, once per term, including late-created tracking.                                                                                                                                                                            |
| `document_contract_expiring`          | `{days_before:45/30,end_date:string}`                                                                                                                               | First hourly run finding each 45- or 30-day warning due, once per term. If both are already due, only the nearer warning is emitted.                                                                                                                                       |
| `document_contract_expired`           | `{end_date:string,changed:["status"]}`                                                                                                                              | Hourly run after the end date, when the contract does not auto-renew.                                                                                                                                                                                                      |
| `document_contract_renewed`           | `{end_date:string,changed:string[],user_name?:string}`                                                                                                              | A new term begins automatically (Account) or through Renew (User, with `user_name`). End date is the new date.                                                                                                                                                             |
| `document_contract_terminated`        | `{user_name:string,reason:string/null,end_date:string/null,changed:["status"]}`                                                                                     | A user terminates the contract. Reason is null when omitted.                                                                                                                                                                                                               |
| `document_contract_amended`           | `{document_id:string,relation_type:"amendment"/"renewal"/"termination",number:integer,changes:object/null,end_date:string/null,changed:string[],user_name?:string}` | A signed instrument applies to the parent. Object is the parent; payload document ID is the instrument. `changes` maps fields to `{from:any,to:any}`. Account is the subject for queued/hourly application; User with `user_name` when linking an already signed document. |
| `document_contract_amendment_updated` | `{user_name:string,parent_document_id:string/null,relation_type:"amendment"/"renewal"/"termination"/null,terms:object/null,changed:string[]}`                       | A user links, edits or unlinks an instrument. Object is the instrument. First link and unlink list all three link fields in `changed`; a delta edit lists only `terms`. All three values are null after unlink. An unchanged write emits no event.                         |

`document_contract_amended.changes` is null and `changed` is empty when the instrument changes nothing; no `document_contract_updated` follows in that case. A pending instrument already signed but blocked from application can still be corrected, emitting `document_contract_amendment_updated`. The API may apply an instrument seconds after certification through its queued `document_ready` processing, or later during the hourly run. Do not treat delivery order as a transaction boundary.

**Payload examples:** Each entry below shows the `event` and complete `payload` to place in the common envelope; subject/object follow the event table.

```json
[
	{
		"event": "document_contract_updated",
		"payload": {
			"user_name": "Example User",
			"end_date": "2027-10-31",
			"changed": ["value", "end_date", "term"]
		}
	},
	{
		"event": "document_contract_renewal_notice",
		"payload": { "end_date": "2027-10-31" }
	},
	{
		"event": "document_contract_expiring",
		"payload": { "days_before": 45, "end_date": "2027-10-31" }
	},
	{
		"event": "document_contract_expired",
		"payload": { "end_date": "2027-10-31", "changed": ["status"] }
	},
	{
		"event": "document_contract_renewed",
		"payload": {
			"end_date": "2028-10-31",
			"changed": ["end_date", "term"]
		}
	},
	{
		"event": "document_contract_terminated",
		"payload": {
			"user_name": "Example User",
			"reason": "Service ended by agreement",
			"end_date": "2027-10-31",
			"changed": ["status"]
		}
	},
	{
		"event": "document_contract_amended",
		"payload": {
			"document_id": "<instrument-document-id>",
			"relation_type": "amendment",
			"number": 1,
			"changes": { "value": { "from": 120000.5, "to": 130000 } },
			"end_date": "2027-10-31",
			"changed": ["value"]
		}
	},
	{
		"event": "document_contract_amendment_updated",
		"payload": {
			"user_name": "Example User",
			"parent_document_id": "<contract-document-id>",
			"relation_type": "amendment",
			"terms": { "value": 130000 },
			"changed": ["parent_document_id", "relation_type", "terms"]
		}
	}
]
```

#### Assinafy Trigger

The **Assinafy Trigger** registers an HTTPS delivery URL carrying a mandatory `assinafy-token` query parameter. Loopback HTTP is permitted only with a local API fixture; production requires a public HTTPS destination. The token is derived from the credential Webhook Secret, or from the API key when the Webhook Secret is empty; users do not enter it manually. Incoming requests without the matching token are answered `401 {"message": "..."}` and start no workflow. Assinafy does not retry a `401`.

On activation the trigger creates a webhook endpoint named `n8n Assinafy Trigger` for its secured URL, or updates the endpoint already registered for that URL. It counts toward the plan's endpoint limit; a full workspace returns `403`. On deactivation it deletes the endpoint registered for its URL and leaves every other endpoint untouched. **Verify Signature** creates the endpoint with `signing_enabled: true`.

Where the API has no webhook endpoints (`404`), the trigger uses the workspace subscription instead: activation replaces it, and deactivation requests inactivation only after the secured URL, notification email, active state and event set still match, because inactivation is unconditional. **Verify Signature** requires webhook endpoints and refuses activation in that case.

After token authentication, the trigger emits one n8n item and does not reshape the delivery body. This compact output example abbreviates `body`; its complete schema is the envelope above:

```json
{
	"event": "signer_signed_document",
	"headers": {
		"content-type": "application/json",
		"webhook-id": "msg_2mBp6Qf0aXg8kLr4",
		"webhook-timestamp": "1787227200",
		"webhook-signature": "[REDACTED]"
	},
	"body": { "event": "signer_signed_document", "payload": { "signer_full_name": "Example Signer" } }
}
```

Activation resumes a matching held endpoint or legacy subscription by updating `is_active: true`; other endpoints remain unchanged.

The trigger resolves `event` from `body.event` (or `body.type`), redacts authentication, cookie, token, secret, API-key, and signature headers, and preserves the parsed `body`. With **Verify Signature**, it verifies the Standard Webhooks signature over the raw request body with the endpoint signing secret and rejects deliveries with missing headers, a timestamp more than five minutes away, or no matching signature with `401`. An unavailable raw body or a signing secret that cannot be read is a workflow error (`500`), which Assinafy retries. The secret is read from **Get Endpoint Signing Secret** on the first signed delivery and cached for up to 60 seconds per n8n process. It is fetched again when the cache expires or a signature mismatches. Old-key signatures may pass until the cached entry expires; a valid new-key delivery refreshes it sooner. Rotation does not require workflow reactivation, but is not immediate receiver-side revocation.

---

### Signer Document (signer-side)

Get Current, Download, Sign Multiple and Decline Multiple require the per-signer access code as the `signer-access-code` query parameter and never send the API key or OAuth token. List and Search accept a code or an API key, never an OAuth credential, chosen explicitly with **Authenticate With**: **Signer Access Code** (default) sends only the code and rejects a blank one; **Workspace Credentials** sends the selected Assinafy credential, and the signer must belong to that workspace. Download requires a pending document. Use Download Certified Copy with a link token after certification.

#### Signer reads the document tied to the active access code

Retrieves the single document bound to the signer's access code (page content omitted). Useful right after the signer opens the link, before code verification.

**Endpoint:** `GET /signers/{signerId}/document`

**Node parameters:**

- Signer Access Code — string (password) — required — per-signer access code from the email/WhatsApp link.
- Signer ID — string — required — the signer ID bound to the access code.

**Example request:** (query only)

```json
{
	"signer-access-code": "<signer-access-code>"
}
```

**Example response:** Selected fields from `SigningDocument`; only the current signer's assignment items are exposed. Other signers, signing URLs, copy receivers and summary are omitted. Closed access returns the limited state documented by the schema.

```json
{
  "id": "<document-id>",
  "name": "Example document.pdf",
  "status": "pending_signature",
  "is_signer_access_closed": false,
  "current_signer": {
    "id": "<signer-id>",
    "verification_method": "Email",
    "notification_methods": [
      "Email"
    ],
    "completed": false
  },
  "certified_copy": {
    "available": false,
    "notification_method": "Email",
    "resends_left": null
  },
  "assignment": {
    "id": "<assignment-id>",
    "method": "virtual",
    "items": [
      {
        "id": "<item-id>",
        "signer": {
          "id": "<signer-id>"
        },
        "completed": false
      }
    ]
  }
}
```

#### Signer lists their visible documents

Lists the documents visible to the signer and returns one n8n item per document. With a signer access code, only documents whose signing step has been reached are listed, and each one includes `is_readable`: whether this code can read the document now. Private data of other signers is null.

**Endpoint:** `GET /signers/{signerId}/documents`

**Node parameters:**

- Authenticate With — options — `signerAccessCode` (default) or `workspaceCredentials`.
- Signer Access Code — string (password) — required when Authenticate With is Signer Access Code.
- Signer ID — string — required — the signer ID.
- Return All — boolean — optional — fetch every response page.
- Limit — number — optional (shown when Return All is off) — maximum documents to return.
- Filters — collection — optional; empty values are stripped before sending:
  - Status — string — optional — one status code, or several separated by commas (e.g. `pending_signature,certificated`).
  - Method — options (Any / `virtual` / `collect`) — optional — signature method filter.
  - Search — string — optional — partial match on `document.name`, `signer.full_name`, `signer.email`.
  - Sort — string — optional — `name` or `updated_at`; prefix with `-` for descending (default `-updated_at`).
  - Tag IDs (`tags`) — string — optional — comma-separated tag IDs. A document must have all of them. Ignored with a signer access code.
- Envelope ID (`envelopeId`) — string — optional — only documents of this envelope, sent as `envelope_id`.

**Example request:** (query only)

```json
{
	"signer-access-code": "<signer-access-code>",
	"page": 1,
	"per-page": 50
}
```

**Example response:** (unwrapped `data` array; one document shown)

```json
[
	{
		"id": "6981dbd199996981d",
		"account_id": "<account-id>",
		"name": "my_document.pdf",
		"status": "metadata_ready",
		"assignment": {
			"id": "1",
			"sender_email": "sender@example.com",
			"method": "virtual",
			"expires_at": null,
			"message": null,
			"signers": [
				{
					"id": "<signer-id-1>",
					"full_name": "Example Signer One",
					"email": "signer-one@example.com",
					"has_accepted_terms": false
				},
				{
					"id": "<signer-id-2>",
					"full_name": "Example Signer Two",
					"email": "signer-two@example.com",
					"has_accepted_terms": false
				}
			],
			"summary": {
				"signer_count": 2,
				"completed_count": 1,
				"signers": [
					{
						"id": "<signer-id-1>",
						"full_name": "Example Signer One",
						"email": "signer-one@example.com",
						"has_accepted_terms": false,
						"completed": true
					},
					{
						"id": "<signer-id-2>",
						"full_name": "Example Signer Two",
						"email": "signer-two@example.com",
						"has_accepted_terms": false,
						"completed": false
					}
				]
			}
		},
		"artifacts": {
			"original": "https://api.assinafy.com.br/v1/documents/doc1/download/original",
			"thumbnail": "https://api.assinafy.com.br/v1/documents/doc1/thumbnail"
		},
		"is_closed": false,
		"decline_reason": null,
		"declined_by": null,
		"created_at": "2023-07-21T13:43:17Z",
		"updated_at": "2023-07-21T13:43:17Z"
	}
]
```

#### Search signer-visible documents

Performs the dedicated lightweight search for documents visible to one signer. The access code, or the workspace credentials when explicitly selected, authorizes the route; the search term is optional. The node emits one n8n item per result.

**Endpoint:** `GET /signers/{signerId}/documents/search`

**Node parameters:**

- Authenticate With — options — `signerAccessCode` (default) or `workspaceCredentials`.
- Signer Access Code — string (password) — required when Authenticate With is Signer Access Code.
- Signer ID — string — required — signer whose visible documents are searched.
- Search — string — optional — text matched by the API against signer-visible documents.
- Return All — boolean — optional — fetch every response page.
- Limit — number — optional (shown when Return All is off) — maximum documents to return.
- Filters — collection — optional: Status, Method, Sort and Tag IDs, with the same values as List.
- Envelope ID (`envelopeId`) — string — optional — only documents of this envelope.

**Example request (query):**

```json
{
	"signer-access-code": "<signer-access-code>",
	"search": "service agreement",
	"status": "pending_signature",
	"per-page": 50
}
```

**Example response:**

```json
[
	{
		"resource": "document",
		"id": "<document-id>",
		"account_id": "<account-id>",
		"template_id": null,
		"name": "service-agreement.pdf",
		"status": "pending_signature",
		"artifacts": {
			"original": "https://api.assinafy.com.br/v1/documents/<document-id>/download/original",
			"thumbnail": "https://api.assinafy.com.br/v1/documents/<document-id>/thumbnail"
		},
		"is_closed": false,
		"signing_url": "https://api.assinafy.com.br/v1/sign/<document-id>",
		"assignment": null,
		"decline_reason": null,
		"declined_by": null,
		"tags": [],
		"pages": [],
		"created_at": "2026-08-01T12:00:00Z",
		"updated_at": "2026-08-01T12:00:00Z"
	}
]
```

#### Signer signs multiple virtual method documents at once

Signs several documents in one call. Each document must be prepared for the `virtual` signature method. This is a code-only path — no Signer ID is sent.

**Endpoint:** `PUT /signers/documents/sign-multiple`

**Node parameters:**

- Scrolled to End (`scrolledToEnd`) — optional, off by default. Only enable after the signer declares scrolling to the end of every document in this request. Sends `scrolled_to_end=true` alongside the access code. Otherwise the parameter is omitted. If required, a missing declaration returns 400 `ScrollToEndRequired` without signing. The certificate records the declaration.
- Signer Access Code — string (password) — required — per-signer access code.
- Document IDs (CSV) — string — required — comma-separated list of document IDs (the SDK splits it into `document_ids`; an empty list errors before the request is sent).

**Example request:**

```json
{
	"document_ids": ["documentid1", "documentid2"]
}
```

Query: `?signer-access-code=<signer-access-code>`

**Example response:**

```json
{ "data": [] }
```

#### Signer declines multiple documents at once

Declines several documents in one call with a shared reason. This is a code-only path — no Signer ID is sent.

**Endpoint:** `PUT /signers/documents/decline-multiple`

**Node parameters:**

- Signer Access Code — string (password) — required — per-signer access code.
- Document IDs (CSV) — string — required — comma-separated list of document IDs (split into `document_ids`; an empty list errors before the request is sent).
- Decline Reason — string (multiline) — required — text explaining the reason for the decline (sent as `decline_reason`, maximum 2,000 characters).

**Example request:**

```json
{
	"document_ids": ["documentid1", "documentid2"],
	"decline_reason": "Unfavorable terms."
}
```

Query: `?signer-access-code=<signer-access-code>`

**Example response:**

```json
{ "data": [] }
```

#### Download

Use **Signer ID**, **Document ID** and **Signer Access Code** for a pending original PDF. Optional **Put Output In Field** defaults to `data`. The request has no body or workspace credentials.

```http
GET /signers/{signerId}/documents/{documentId}/download/original?signer-access-code=<signer-access-code>
```

HTTP 200 returns PDF bytes. The node stores the file in the selected binary property and emits metadata.

```json
{
  "documentId": "<document-id>",
  "signerId": "<signer-id>",
  "artifact": "original",
  "fileName": "<document-id>-original.pdf",
  "mimeType": "application/pdf",
  "size": 51234
}
```

HTTP 400 can mean a future signing step or missing data confirmation, terms or identity verification. Invalid codes return 401. Other artifacts return 403. An inaccessible or missing document returns 404. Signer access closes 30 minutes after the signer finishes, across all their documents for an envelope. Closed access or permanent erasure can return 410.

Saved `artifact` values `certificated`, `certificate-page`, `pades` and `bundle` still request the corresponding legacy path without credentials. The current API redirects requests without a code to an expired-link page (302). The node disables redirects and rejects HTML. For a completed document use **Download Certified Copy** with the link token, or **Document → Download Artifact** with workspace credentials.

---

### OAuth

For normal workflows, select **Authentication → OAuth2** and use the **Assinafy OAuth2 API** credential as described in the [connection guide](../README.md#oauth2). n8n handles consent, PKCE, encrypted token storage, and renewal. These five operations expose the protocol endpoints for workflows that explicitly manage their own OAuth connection. Raw tokens returned by these operations are sensitive execution data: restrict execution retention and access, and never pin or export token-bearing output.

Production authorization server: `https://auth.assinafy.com.br`. Its discovery document is `https://auth.assinafy.com.br/.well-known/oauth-authorization-server`. The API origin is `https://api.assinafy.com.br`; token, revocation, and UserInfo endpoints are below `/v1`. The protected-resource metadata endpoint is at the origin, outside `/v1`.

When managing authorization yourself, generate an unpredictable single-use state, validate the returned state and `iss` (`https://auth.assinafy.com.br`), and use PKCE S256 with an original 43–128-character unreserved verifier. Register an exact HTTPS callback and send the same `redirect_uri` when exchanging the code. The authorization code expires after 60 seconds and can be exchanged only once. The native n8n credential delegates its callback handling to n8n.

The token endpoint accepts `authorization_code` and `refresh_token`. Confidential applications authenticate with `client_secret_post`; public applications omit the secret. Client-credentials and password grants are not supported by these OAuth operations. The token-exchange grant (`urn:ietf:params:oauth:grant-type:token-exchange`) is reserved for Assinafy's internal service clients and returns `invalid_client` to any other application, so the node does not expose it. `resource`, when supplied, must equal the value published by protected-resource metadata and the value used during authorization.

#### Exchange Code

**Endpoint:** `POST /oauth/token` — public transport; `application/x-www-form-urlencoded` body that also authenticates the OAuth client.

| Node parameter     | HTTP field      | Requirement                                                          |
| ------------------ | --------------- | -------------------------------------------------------------------- |
| Client ID          | `client_id`     | Required                                                             |
| Client Secret      | `client_secret` | Required for confidential applications; omit for public applications |
| Authorization Code | `code`          | Required, unused code from the callback                              |
| Redirect URI       | `redirect_uri`  | Required, exact registered HTTPS callback; no user info or fragment  |
| Code Verifier      | `code_verifier` | Required, original 43–128 characters from `A–Z a–z 0–9 - . _ ~`      |
| Resource Indicator | `resource`      | Optional, must match authorization                                   |

`grant_type` is set to `authorization_code`. No query parameters or workspace API key are sent.

**Complete form body, including optional fields (decoded, one field per line; the node URL-encodes each value):**

```text
grant_type=authorization_code
client_id=<client-id>
client_secret=<client-secret>
code=<authorization-code>
redirect_uri=https://n8n.example.com/rest/oauth2-credential/callback
code_verifier=<original-43-to-128-character-verifier>
resource=https://api.assinafy.com.br
```

**Complete success shape (flat HTTP response and n8n JSON output):**

```json
{
	"access_token": "<access-token>",
	"token_type": "Bearer",
	"expires_in": 3600,
	"refresh_token": "<refresh-token>",
	"scope": "documents:read documents:write account:read openid profile email",
	"id_token": "<signed-id-token>"
}
```

`refresh_token` is present only when `offline_access` was requested and granted. `id_token` is present only with `openid`; it is a signed RS256 OIDC token and requires signature, issuer, audience, expiry, and applicable nonce validation before trusting its claims. Optional token fields may be absent or null. `scope` describes the access-token permissions and excludes the request-only `offline_access` signal. The node preserves the response without extracting or logging tokens.

#### Refresh Token

**Endpoint:** `POST /oauth/token` — public transport; `application/x-www-form-urlencoded` body with client authentication.

**Node parameters:** Client ID, Client Secret (confidential clients), Refresh Token (required current token), and Resource Indicator (optional). No query parameters or API key are sent.

**Complete form body, including optional fields (decoded):**

```text
grant_type=refresh_token
client_id=<client-id>
client_secret=<client-secret>
refresh_token=<current-refresh-token>
resource=https://api.assinafy.com.br
```

**Response:** the same flat token shape as Exchange Code, containing the new access token and replacement refresh token. Persist the replacement before another refresh. Serialize refreshes across all workers using the connection; replaying a used refresh token revokes the entire grant. Each refresh token is valid for 30 days and every refresh returns a new one with a fresh 30 days, so the connection expires only after 30 days without a refresh. Treat a timeout or ambiguous response as possibly successful: re-read the saved token before retrying, never retry blindly with the old one, and reconnect when the current token state cannot be established. Do not use this operation to refresh tokens belonging to an n8n-managed credential.

#### Revoke Token

**Endpoint:** `POST /oauth/revoke` — public transport; `application/x-www-form-urlencoded` body with client authentication.

**Node parameters:** Client ID, Client Secret (confidential clients), Token (required), and Token Type Hint (`access_token`, `refresh_token`, or Automatic/omitted).

**Complete form body, including optional fields (decoded):**

```text
client_id=<client-id>
client_secret=<client-secret>
token=<token-to-revoke>
token_type_hint=refresh_token
```

**HTTP response:** `200` with no required body. Unknown, malformed, expired, and already-revoked tokens also return success; this response does not prove the token existed. Failed client authentication returns `401`.

**n8n output:**

```json
{ "revoked": true }
```

#### Get User Info

**Endpoint:** `GET /oauth/userinfo`.

**Node parameters:** Access Token is optional. If supplied, it is sent as `Authorization: Bearer <access-token>` without the account credential. Otherwise, use the connected OAuth credential; the node refuses an API key before any request. There is no request body or query string. The token needs `openid`; `profile` allows `name`, and `email` allows the email claims.

**Complete response shape (flat HTTP response and n8n JSON output):**

```json
{
	"sub": "<authorized-user-id>",
	"name": "Example User",
	"email": "user@example.com",
	"email_verified": true
}
```

`sub` identifies the authorizing user. Other fields are optional/nullable according to the granted scopes. The node does not wrap these claims in `data`.

#### Get Metadata

**Endpoint:** `GET https://api.assinafy.com.br/.well-known/oauth-protected-resource`.

**Node parameters:** none. No authentication, request body, or query parameters. With an API-key credential targeting another environment, the same origin-level path is used on that environment.

**Complete response shape (flat HTTP response and n8n JSON output):**

```json
{
	"resource": "https://api.assinafy.com.br",
	"authorization_servers": ["https://auth.assinafy.com.br"],
	"scopes_supported": [
		"documents:read",
		"documents:write",
		"templates:read",
		"templates:write",
		"account:read",
		"openid",
		"profile",
		"email"
	],
	"bearer_methods_supported": ["header"]
}
```

The resource's scope list excludes `offline_access`; clients request refresh capability at the authorization server. Read the current metadata rather than assuming its scope list is fixed.

#### OAuth errors and retries

Token and revocation errors use a flat OAuth error object, surfaced as a node error:

```json
{
	"error": "invalid_grant",
	"error_description": "The authorization grant is invalid or expired."
}
```

| Status / error               | Meaning and next step                                                                                                                                                                                                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `400 invalid_grant`          | Expired/reused code or refresh token, invalid PKCE verifier, callback mismatch, or revoked authorization. Reconnect when necessary.                                                                                                                                             |
| `400 invalid_request`        | A required token parameter is missing, duplicated, malformed, or incompatible with the selected grant. Correct the request rather than retrying it.                                                                                                                           |
| `400 invalid_scope`          | The requested scopes are invalid or exceed the authorization/client grant. Request only the allowed subset.                                                                                                                                                                   |
| `400 invalid_target`         | Resource indicator is unsupported or differs from the authorized value.                                                                                                                                                                                                         |
| `400 unsupported_grant_type` | Use authorization code or refresh token.                                                                                                                                                                                                                                        |
| `401 invalid_client`         | Client is unknown/disabled or client authentication failed. Check the client type and secret.                                                                                                                                                                                   |
| `401` on an API request      | Token is missing, expired, or invalid. Let the native credential renew or reconnect it.                                                                                                                                                                                         |
| `403` on an API request      | With `WWW-Authenticate: Bearer error="insufficient_scope", scope="…"`, add that scope to the credential and reconnect; do not retry. Otherwise the workspace, the user's role, or the endpoint is outside the grant; additional scopes cannot enable owner-only administration. |

Exchange Code, Refresh Token, and Revoke Token never automatically retry, including after HTTP 429. Metadata and UserInfo use the shared bounded rate-limit retry behavior. All five preserve the selected environment and use the common request timeout.

---

### Authentication

Login, Social Login, Complete Two-Factor Login, Request Password Reset, and Reset Password are public and do not send the configured API key. Link Social Login and the API-key/password management routes accept the configured API key or an Access Token when the node exposes that field. They refuse the OAuth2 credential before any request. A Bearer-only call can run without an action credential, in which case it uses the production base URL; select a Sandbox credential to target sandbox.

#### Login

Exchanges an email and password for a JWT access token, returning the user profile and accessible accounts.

**Endpoint:** `POST /login`

**Node parameters:**

- Email (`authEmail`) — string — required — user's login email.
- Password (`authPassword`) — string (password) — required — user's password.

**Example request:**

```json
{
	"email": "name@example.com",
	"password": "<password>"
}
```

**Example response:**

```json
{
	"access_token": "<access-token>",
	"user": {
		"id": "bgjazeo5r9v2lq7l36dx48np",
		"name": "Example User",
		"email": "john.smith@example.com",
		"telephone": "<telephone>",
		"government_id": "<government-id>",
		"is_email_verified": false,
		"has_accepted_terms": true,
		"created_at": "2023-03-03T11:51:34Z",
		"to_be_deleted_at": null
	},
	"accounts": [
		{
			"id": "<user-id-1>",
			"name": "JS",
			"roles": ["owner"],
			"is_delete_allowed": true,
			"created_at": "2023-03-03T11:51:34Z"
		}
	]
}
```

For a user with two-factor authentication enabled, the response carries an `mfa_token` to pass to **Complete Two-Factor Login** instead of an access token. A deactivated user gets `403 UserInactive`.

#### Social Login

Trades a social provider access/ID token (currently Google only) for an Assinafy access token.

**Endpoint:** `POST /authentication/social-login`

**Node parameters:**

- Provider (`provider`) — options — optional — social provider; only `google` is available (defaults to `google`).
- Social Token (`socialToken`) — string (password) — required — access or ID token received from the social provider.
- Has Accepted Terms (`hasAcceptedTerms`) — boolean — optional — indicates the user accepted the terms (defaults to `true`).

**Example request:**

```json
{
	"provider": "google",
	"token": "<social-provider-token>",
	"has_accepted_terms": true
}
```

**Example response:**

```json
{
	"access_token": "<access-token>",
	"user": {
		"id": "bgjazeo5r9v2lq7l36dx48np",
		"name": "Example User",
		"email": "john.smith@example.com",
		"telephone": "<telephone>",
		"government_id": "<government-id>",
		"is_email_verified": false,
		"has_accepted_terms": true,
		"created_at": "2023-03-03T11:51:34Z",
		"to_be_deleted_at": null
	},
	"accounts": [
		{
			"id": "<user-id-1>",
			"name": "JS",
			"roles": ["owner"],
			"is_delete_allowed": true,
			"created_at": "2023-03-03T11:51:34Z"
		}
	]
}
```

#### Link Social Login

Links a social identity provider to an already authenticated Assinafy user. Google is the currently exposed provider. Authentication may use the configured `X-Api-Key`; when **Access Token** is provided, the node uses `Authorization: Bearer <access-token>` for this call instead.

**Endpoint:** `POST /auth/link-social-login`

**Node parameters:**

- Provider — options — optional — currently `google` (default).
- Social Token — string (password) — required — access or ID token received from the provider.
- Access Token — string (password) — optional — Assinafy JWT; leave empty to use the configured API key.

**Example request:**

```json
{
	"provider": "google",
	"token": "<social-provider-token>"
}
```

**Example response:**

```json
{}
```

The node returns the unwrapped `data` value unchanged. An invalid or expired provider token returns an authentication error.

#### Create API Key (legacy node version 1 only)

Existing workflows saved with Assinafy node version 1 retain this operation for compatibility. New nodes use version 2, which neither displays nor executes API-key creation. Generating a key replaces the previous key, so store the returned value immediately and update affected credentials.

**Endpoint:** `POST /users/api-keys`

**Node parameters:**

- Access Token (`accessToken`) — string (password) — optional — JWT from Login or Social Login. Leave empty to use the configured API key.
- Password (`authPassword`) — string (password) — required — user's password.

**Example request:**

```json
{
	"password": "<password>"
}
```

**Example response:**

```json
{
	"api_key": "<api-key>"
}
```

#### Get API Key (Masked)

Retrieves a masked view of the current API key. For security the full key is never returned; if no key has been generated yet, `null` is returned.

**Endpoint:** `GET /users/api-keys`

**Node parameters:**

- Access Token (`accessToken`) — string (password) — optional — JWT from Login or Social Login. Leave empty to use the configured API key.

**Example response:**

```json
{
	"api_key": "<masked-api-key>"
}
```

#### Delete API Key

Revokes the current API key using an optional Bearer access token or the configured API key. This can invalidate the credential running other workflows. The node returns a synthesized confirmation object for the API's empty response.

**Endpoint:** `DELETE /users/api-keys`

**Request body:** none.

**Node parameters:**

- Access Token (`accessToken`) — string (password) — optional — JWT from Login or Social Login. Leave empty to use the configured API key.

**Example response:**

```json
{
	"deleted": true
}
```

#### Change Password

Changes the authenticated user's password using an optional Bearer access token or the configured API key, plus the current and new passwords.

**Endpoint:** `PUT /authentication/change-password`

**Node parameters:**

- Email (`authEmail`) — string — required — user's email.
- Access Token (`accessToken`) — string (password) — optional — JWT from Login or Social Login. Leave empty to use the configured API key.
- Current Password (`currentPassword`) — string (password) — required — the current password.
- New Password (`newPassword`) — string (password) — required — the new password to set.

**Example request:**

```json
{
	"email": "john.smith@example.com",
	"password": "<current-password>",
	"new_password": "<new-password>"
}
```

**Example response:**

```json
{
	"email": "john.smith@example.com"
}
```

#### Request Password Reset

Emails password-reset instructions to a user. Typically used when the user forgot their password or has not set one yet. No authentication required.

**Endpoint:** `PUT /authentication/request-password-reset`

**Node parameters:**

- Email (`authEmail`) — string — required — user's email.

**Example request:**

```json
{
	"email": "john.smith@example.com"
}
```

**Example response:**

```json
{
	"email": "john.smith@example.com"
}
```

#### Reset Password

Sets a new password using the reset token received by email. No authentication required.

**Endpoint:** `PUT /authentication/reset-password`

**Node parameters:**

- Email (`authEmail`) — string — required — user's email.
- Reset Token (`resetToken`) — string (password) — required — token received in the password-reset email, sent as `token`.
- New Password (`newPassword`) — string (password) — required — the new password to set.

**Example request:**

```json
{
	"email": "john.smith@example.com",
	"token": "<reset-token>",
	"new_password": "<new-password>"
}
```

**Example response:**

```json
{
	"email": "john.smith@example.com"
}
```

#### Two-factor authentication

When two-factor authentication is enabled for a user, **Login** returns an `mfa_token` instead of a session; **Complete Two-Factor Login** exchanges it for the access token. The user-scoped operations below use the optional **Access Token** (a JWT from Login or Complete Two-Factor Login) as `Authorization: Bearer`, or the configured credential when it is empty. Codes and secrets in their outputs are credentials; restrict execution retention and access.

##### Complete Two-Factor Login

**Endpoint:** `POST /authentication/mfa/verify` — public transport (no account authentication).

**Node parameters:**

- MFA Token (`mfaToken`) — string (password) — required — the `mfa_token` from Login; single-use, expires 5 minutes after login.
- Code (`mfaCode`) — string (password) — required — a 6-digit authenticator code or a recovery code such as `ABCD-EFGH-JKMN`.

**Example request:**

```json
{ "mfa_token": "<mfa-token>", "code": "123456" }
```

**Example response:** the same session shape as **Login** (`access_token`, `user`, `accounts`). Errors: `400` invalid or already-used code; `401` challenge expired, already used, or too many attempts.

##### List Two-Factor Methods

**Endpoint:** `GET /users/self/mfa`

**Node parameters:** Access Token — optional.

**Example response:**

```json
{
	"methods": [
		{
			"id": "<method-id>",
			"type": "totp",
			"label": "Phone",
			"confirmed_at": "2026-10-01T12:00:00Z",
			"last_used_at": "2026-10-05T09:30:00Z"
		}
	],
	"recovery_codes_remaining": 10
}
```

##### Start Authenticator Enrollment

Creates an unconfirmed authenticator method. The shared secret is returned only by this call. Two-factor authentication is not active until the enrollment is confirmed.

**Endpoint:** `POST /users/self/mfa/totp`

**Node parameters:** Access Token — optional; Label (`mfaLabel`) — string — optional.

**Example request:**

```json
{ "label": "Phone" }
```

**Example response:**

```json
{
	"id": "<method-id>",
	"secret": "<base32-secret>",
	"provisioning_uri": "otpauth://totp/Assinafy:user%40example.com?secret=<base32-secret>&issuer=Assinafy"
}
```

##### Confirm Authenticator Enrollment

Activates the method with a live code from the new device and returns the recovery codes, shown only once. From then on every login requires a second factor. Confirming while a method of the same type is already confirmed replaces it and reissues recovery codes, and then requires re-authentication by password or by a code from the current device or a recovery code.

**Endpoint:** `PUT /users/self/mfa/totp/confirm`

**Node parameters:**

- Access Token — optional.
- Method ID (`mfaMethodId`) — string — required — the `id` from Start Authenticator Enrollment.
- Code (`mfaCode`) — string (password) — required — live code from the new device.
- Re-Authentication Password (`reauthPassword`) — optional — sent as `password`.
- Re-Authentication Code (`reauthCode`) — optional — sent as `reauth_code`.

**Example request:**

```json
{ "id": "<method-id>", "code": "123456", "reauth_code": "654321" }
```

**Example response:**

```json
{ "recovery_codes": ["ABCD-EFGH-JKMN", "PQRS-TUVW-XYZ2"] }
```

Errors: `400` invalid enrollment code or missing/invalid re-authentication; `404` unknown method.

##### Regenerate Recovery Codes

Issues ten new recovery codes and invalidates the previous set.

**Endpoint:** `POST /users/self/mfa/recovery-codes`

**Node parameters:** Access Token — optional; Re-Authentication Password (`password`) or Re-Authentication Code (`code`, a live authenticator code or an existing recovery code, which is consumed) — at least one required.

**Example request:**

```json
{ "password": "<password>" }
```

**Example response:**

```json
{ "recovery_codes": ["ABCD-EFGH-JKMN", "PQRS-TUVW-XYZ2"] }
```

##### Remove Two-Factor Method

Removes an enrolled method. Removing the last method also discards the recovery codes.

**Endpoint:** `DELETE /users/self/mfa/{methodId}` — JSON body.

**Node parameters:** Access Token — optional; Method ID — required; Re-Authentication Password (`password`) or Re-Authentication Code (`code`) — at least one required.

**Example request:**

```json
{ "code": "123456" }
```

**Example response:**

```json
{ "is_mfa_enabled": false }
```

Errors: `400` missing or invalid re-authentication; `404` unknown method.

---

### Team

Use the credential's Account ID. Select `teams:read` for List and `teams:write` for team administration with owner consent. Individual document and envelope moves use `documents:write`. Move Template needs an API key or OAuth `templates:write`. Credential reach requires an owner API key. A team requires the Teams plan feature to create, edit, add members or receive documents. Owners can remove restrictions after the feature lapses. A hidden document is absent from lists and reads as 404. Read-only members may receive assignments and envelopes without `signing_urls`.

All bodies use JSON. The paths in this table are relative to `/accounts/{accountId}` except the document move. Team ID (`teamId`), User ID (`userId`), Document (`documentId`), Template (`templateId`) and Envelope ID (`envelopeId`) fill the named path segments. Supply **Team Settings (JSON)** (`teamBody`) for Create, Update, Add Members and Set Credential Reach. Response types refer to the shared schemas above, after unwrapping `data`.

| Operation | Request | Body or query | Output |
| --- | --- | --- | --- |
| List | `GET /teams` | None | One `Team` per item in name order |
| Create | `POST /teams` | `{"name":"Legal","visibility":"sender"}`, optional [Idempotency Key](#idempotency-keys) | `Team` |
| Update | `PUT /teams/{teamId}` | Same fields, both optional | `Team` |
| Add Members | `POST /teams/{teamId}/members` | `{"user_ids":["<user-id>"]}` | `{team:Team,credentials:TeamCredentialReach[]}`, empty credentials with OAuth |
| Remove Member | `DELETE /teams/{teamId}/members/{userId}` | None | `Team` |
| Get Credential Reach | `GET /members/{userId}/credentials` | None | `TeamCredentialReach` |
| Set Credential Reach | `PUT /members/{userId}/credentials` | `{"api_key":false,"oauth_grants":{"<grant-id>":false}}`, either field optional | `TeamCredentialReach` |
| Move Contents | `PUT /teams/{teamId}/move` | `{"team_id":"<target-id>"}` or `{"team_id":null}` | `{documents:integer,envelopes:integer,templates:integer}` |
| Move Document | `PUT /v1/documents/{documentId}/team` | Same destination body | `Document` |
| Move Envelope | `PUT /envelopes/{envelopeId}/team` | Same destination body | `DocumentEnvelope` |
| Move Template | `PUT /templates/{templateId}/team` | Same destination body | `Template` |
| Delete | `DELETE /teams/{teamId}` | Optional query `team_id`, no body | `{"deleted":true}` |

Names accept up to 64 characters. Visibility `team` (default) includes the team's members, while `sender` limits each document to its sender and owners. Credential reach uses booleans. True grants the specified credential access to every team and requires the Teams feature. False restores member visibility. API key rotation preserves reach.

**Destination** (`destination`) defaults to Another Team on moves. Set **Destination Team ID** (`destinationTeamId`) to a different team in this workspace. Whole Workspace explicitly sends JSON null, exposing the selected content to all members. A nonempty team includes templates, documents and envelopes. Restorable hidden documents count toward team contents and move with the team in bulk. A template creator can move it to a team they belong to. Owners can also clear the team. Only future documents inherit the change. On Delete, **If Team Has Content** defaults to Fail Without Moving (no query, 409 if nonempty). Move to Another Team sets `?team_id=<target-id>`. Move to Whole Workspace sets an explicitly empty `?team_id=`. Only owners can move contents in bulk or move out of a team. Scheduled sends retain their times. A sender can move their own document into a team they belong to. Move an envelope as a unit. The sender must own every document it has held, including removed ones.

Errors use the common envelope. Invalid inputs and same-team targets return 400, invalid authentication 401, missing ownership, scopes or features 403 (`PlanRestricted` for missing features), unavailable resources 404 and server failures 500.

### Workspace

OAuth application credentials can list consented workspaces and read the selected workspace, theme, logo and account statistics with `account:read`. Other Workspace operations require an API key and the necessary account permissions. The node rejects OAuth for those operations before sending.

#### Get Identity and Update Identity

Both require an owner API key and **Workspace ID** (`workspaceId`). `GET /accounts/{accountId}/customer` has no body. `PUT /accounts/{accountId}/customer` takes **Identity (JSON)** (`workspaceIdentity`). The first save requires `name`, `taxpayer_id` (CPF or CNPJ), `phone_number`, `email` and an `address` with `line1`, `house_number`, `neighborhood` and `postal_code`. Later updates can send only changed fields. The complete JSON request schema is below.

```json
{
  "properties": {
    "name": {
      "description": "Full name of the person, or the trading name of the company.",
      "type": "string"
    },
    "taxpayer_id": {
      "description": "CPF (11 digits) or CNPJ (14 chars, may be alphanumeric: A-Z in positions 1–12, numeric check digits).",
      "type": "string"
    },
    "phone_number": {
      "type": "string"
    },
    "email": {
      "type": "string",
      "format": "email"
    },
    "municipal_inscription": {
      "description": "Municipal registration.",
      "type": "string"
    },
    "state_inscription": {
      "description": "State registration.",
      "type": "string"
    },
    "company": {
      "description": "Legal name of the company.",
      "type": "string"
    },
    "address": {
      "properties": {
        "line1": {
          "type": "string"
        },
        "line2": {
          "type": "string"
        },
        "house_number": {
          "type": "string"
        },
        "neighborhood": {
          "type": "string"
        },
        "city": {
          "description": "",
          "type": "string"
        },
        "state": {
          "description": "",
          "type": "string"
        },
        "postal_code": {
          "type": "string"
        }
      },
      "type": "object"
    }
  },
  "type": "object"
}
```

Both return one [AccountIdentity](#schema-accountidentity) with [AccountIdentityAddress](#schema-accountidentityaddress). Before the first save, all values including the nested address fields are null. Errors include invalid input (400), invalid key (401), insufficient access (403) and server failure (500).

A workspace maps to an Assinafy "account". These operations manage the workspaces (accounts) accessible to your API key. Note that account-scoped resources elsewhere in the node use the **Account ID** from the credential; the Workspace resource instead targets accounts directly via the top-level `/accounts` collection and a per-workspace ID.

#### Create a workspace

Creates a new workspace (account).

**Endpoint:** `POST /accounts`

**Node parameters:**

- Name — string — required — Workspace name.
- Additional Fields — collection — optional — extra workspace attributes:
  - Notification Sender — options — optional — `User` (send as the acting user) or `Account` (show the workspace), sent as `notification_sender_type`.
  - Primary Color — color — optional — sent as `primary_color` only when set.
  - Secondary Color — color — optional — sent as `secondary_color` only when set.
- Idempotency Key (`idempotencyKey`) — string — optional — see [Idempotency keys](#idempotency-keys).

**Example request:**

```json
{
	"name": "sdk-example-workspace",
	"notification_sender_type": "Account",
	"primary_color": "1a73e8",
	"secondary_color": "ff8800"
}
```

**Example response:**

```json
{
	"id": "<workspace-id>",
	"name": "sdk-example-workspace",
	"primary_color": "1a73e8",
	"secondary_color": "ff8800",
	"created_at": "2026-07-20T19:00:30Z"
}
```

#### Delete a workspace

Deletes a workspace by ID.

**Endpoint:** `DELETE /accounts/{workspaceId}`

**Node parameters:**

- Workspace ID — string — required — ID of the workspace to delete.
- Force — boolean — optional (default `false`) — when true, sends `{ "force": true }` to cancel an active paid subscription and delete immediately. Use only with a confirmed disposable workspace.

A refused deletion returns 400 with `restrictions`, whose codes are `ActivePaidSubscription`, `PendingDocuments`, `SharedWorkspacePaidPlan` or `ActiveContract`.

**Example request body when Force is enabled:**

```json
{ "force": true }
```

**Example response:**

The API returns an empty array (`data: []`); the SDK returns a synthesized confirmation object instead:

```json
{
	"deleted": true,
	"workspaceId": "<workspace-id>"
}
```

#### Get a workspace

Retrieves a single workspace by ID.

**Endpoint:** `GET /accounts/{workspaceId}`

**Node parameters:**

- Workspace ID — string — required — ID of the workspace to retrieve.

**Example response:**

```json
{
	"id": "<workspace-id>",
	"name": "Example Workspace",
	"primary_color": null,
	"secondary_color": null,
	"created_at": "2026-05-12T18:05:11Z"
}
```

#### List accessible workspaces

Lists the workspaces (accounts) accessible to the API key. Supports pagination via the standard `Return All` / `Limit` controls; the SDK reads the `X-Pagination-*` response headers.

**Endpoint:** `GET /accounts`

**Node parameters:**

- Return All — boolean — optional — when true, fetches every page; default false.
- Limit — number — optional — max results to return when Return All is false.

**Example response:**

```json
[
	{
		"id": "<workspace-id>",
		"name": "Example Workspace",
		"primary_color": null,
		"secondary_color": null,
		"created_at": "2026-05-12T18:05:11Z"
	}
]
```

#### Update a workspace

Updates an existing workspace. At least one update field is required — the node throws `At least one update field is required` if none are supplied.

**Endpoint:** `PUT /accounts/{workspaceId}`

**Node parameters:**

- Workspace ID — string — required — ID of the workspace to update.
- Update Fields — collection — required (at least one) — fields to change:
  - Name — string — optional — sent as `name`.
  - Notification Sender — options — optional — `User` or `Account`, sent as `notification_sender_type`.
  - Primary Color — color — optional — sent as `primary_color`. An expression that returns `null` removes the custom color.
  - Secondary Color — color — optional — sent as `secondary_color`; `null` works the same way.

**Example request:**

```json
{
	"name": "Renamed Example Workspace",
	"notification_sender_type": "User",
	"primary_color": "1a73e8"
}
```

**Example response:**

```json
{
	"id": "<workspace-id>",
	"name": "Renamed Example Workspace",
	"primary_color": "1a73e8",
	"secondary_color": "ff8800",
	"created_at": "2026-05-12T18:05:11Z"
}
```

#### Get Account Statistics

Returns document-funnel statistics for one workspace. The node emits one n8n item per statistics row.

**Endpoint:** `GET /accounts/{workspaceId}/stats`

**Node parameters:**

- Workspace ID — string — required — workspace to report.
- Granularity — options — optional — `monthly` (default, last twelve months) or `daily` (days in one month).
- Month — string — required only for daily granularity — strict `YYYY-MM` format.

**Example request (query):**

```json
{
	"granularity": "daily",
	"month": "2026-08"
}
```

**Example response:**

```json
[
	{
		"period": "2026-08-01",
		"documents_uploaded": 2,
		"documents_sent": 2,
		"signature_requests": 3,
		"signature_requests_notification_email": 2,
		"signature_requests_notification_whatsapp": 1,
		"signature_requests_verification_email": 2,
		"signature_requests_verification_whatsapp": 1,
		"signature_requests_verification_digital_certificate": 0,
		"signature_requests_viewed": 2,
		"signature_requests_completed": 1,
		"documents_certified": 1
	}
]
```

Monthly rows cover the last 12 months and daily rows cover every day of the requested month; both are zero-filled and ordered most recent first. Notification counters split requests by delivery channel, so a request sent through more than one channel counts once in each channel and those counters can total more than `signature_requests`. Verification counters split requests by their single verification method and therefore total exactly `signature_requests`.

#### Get User Statistics

Requires an API key. OAuth applications can use **Get Account Statistics** for their consented workspace. Returns aggregate document-funnel statistics across workspaces accessible to the current user. The node emits one n8n item per row.

**Endpoint:** `GET /users/self/stats`

**Node parameters:**

- Granularity — options — optional — `monthly` (default) or `daily`.
- Month — string — required only for daily granularity — strict `YYYY-MM` format.

**Example request (query):**

```json
{ "granularity": "monthly" }
```

**Example response:**

```json
[
	{
		"period": "2026-08",
		"documents_uploaded": 20,
		"documents_sent": 18,
		"signature_requests": 24,
		"signature_requests_notification_email": 20,
		"signature_requests_notification_whatsapp": 4,
		"signature_requests_verification_email": 18,
		"signature_requests_verification_whatsapp": 2,
		"signature_requests_verification_digital_certificate": 4,
		"signature_requests_viewed": 17,
		"signature_requests_completed": 15,
		"documents_certified": 12
	}
]
```

As with account statistics, the series is zero-filled and ordered most recent first. Notification counters can overlap when a request uses multiple delivery channels; verification counters form a non-overlapping breakdown by verification method.

#### Get Notification Preferences

Returns the authenticated user's owner-facing document, contract and plan usage email preferences. Account and security messages such as password resets, workspace invitations, and account deletion are not configurable through this route.

**Endpoint:** `GET /users/self/notification-preferences`

**Node parameters:** none. Both preference operations require an API key. OAuth applications receive 403 and the node refuses OAuth before sending. GET has no body. PUT accepts a partial JSON object. Both return the full `NotificationPreferences` object. Empty updates, unknown keys and non-booleans fail validation (400). Other errors include 401, 403 and 500.

Each preference defaults to true. Each Free plan usage notice goes to owners at most once a month per workspace. Neither key belongs to push preferences or workspace notification policy.

**Example response:**

```json
{
	"DocumentCompleted": true,
	"SignerDeclined": true,
	"DocumentCancelled": true,
	"DocumentAboutToExpire": true,
	"DocumentExpired": true,
	"DocumentExpirationReset": true,
	"DocumentProcessingFailed": true,
	"TemplateProcessingFailed": true,
	"SignerWhatsappFailed": true,
	"SignerEmailFailed": true,
	"ContractRenewalNotice": true,
	"ContractExpiring": true,
	"ContractExpired": true,
	"ContractRenewed": true,
	"PlanLimitNear": true,
	"PlanLimitReached": true
}
```

All sixteen keys are always returned; `true` means that email is enabled.

#### Update Notification Preferences

Merges one or more owner-facing email preferences into the authenticated user's current map. Omitted keys keep their existing values, and the API returns all sixteen preferences. Setting a key to `false` disables that email for this user across every account they belong to. The node rejects an empty collection or a non-boolean expression value before sending the request.

**Endpoint:** `PUT /users/self/notification-preferences`

**Node parameters:**

- Preferences — collection — required (at least one) — any partial selection of:
  - Contract Expired (`ContractExpired`) — boolean — contract ended without renewal.
  - Contract Expiring (`ContractExpiring`) — boolean — contract ends in 45 or 30 days.
  - Contract Renewal Notice (`ContractRenewalNotice`) — boolean — notice period starts.
  - Contract Renewed (`ContractRenewed`) — boolean — contract automatically enters its next term.
  - Document About to Expire (`DocumentAboutToExpire`) — boolean.
  - Document Cancelled (`DocumentCancelled`) — boolean.
  - Document Completed (`DocumentCompleted`) — boolean.
  - Document Expiration Reset (`DocumentExpirationReset`) — boolean.
  - Document Expired (`DocumentExpired`) — boolean.
  - Document Processing Failed (`DocumentProcessingFailed`) — boolean.
  - Plan Limit Near (`PlanLimitNear`) — boolean, most monthly documents used.
  - Plan Limit Reached (`PlanLimitReached`) — boolean, last monthly document used.
  - Signer Declined (`SignerDeclined`) — boolean.
  - Signer Email Failed (`SignerEmailFailed`) — boolean — a signature request email cannot be delivered.
  - Signer WhatsApp Failed (`SignerWhatsappFailed`) — boolean.
  - Template Processing Failed (`TemplateProcessingFailed`) — boolean.

**Example request:**

```json
{
	"DocumentCompleted": false,
	"SignerDeclined": true
}
```

**Example response:**

```json
{
	"DocumentCompleted": false,
	"SignerDeclined": true,
	"DocumentCancelled": true,
	"DocumentAboutToExpire": true,
	"DocumentExpired": true,
	"DocumentExpirationReset": true,
	"DocumentProcessingFailed": true,
	"TemplateProcessingFailed": true,
	"SignerWhatsappFailed": true,
	"SignerEmailFailed": true,
	"ContractRenewalNotice": true,
	"ContractExpiring": true,
	"ContractExpired": true,
	"ContractRenewed": true,
	"PlanLimitNear": true,
	"PlanLimitReached": true
}
```

#### Get Current User

Returns the API key owner and their workspace memberships as `UserWithAccounts`. The nested `user` follows `AuthUser` and each member of `accounts` follows `AuthAccount`. OAuth applications can use **OAuth → Get User Info** for identity claims.

**Endpoint:** `GET /users/self`

**Node parameters:** none. No request body. Errors include 401 for invalid credentials, 403 for denied access and 500 for a server failure.

**Example response:**

```json
{
	"user": {
		"id": "<user-id>",
		"name": "Example User",
		"email": "user@example.com",
		"telephone": null,
		"government_id": null,
		"is_email_verified": true,
		"has_accepted_terms": true,
		"created_at": "2026-05-12T18:05:11Z",
		"to_be_deleted_at": null
	},
	"accounts": []
}
```

#### Get Theme

Returns the workspace branding (display name, hex colors, and logo URL if any).

**Endpoint:** `GET /accounts/{workspaceId}/theme`

**Node parameters:**

- Workspace ID — string — required — the workspace whose theme to fetch.

**Example response:**

```json
{
	"account_name": "Example Workspace",
	"primary_color": "2072b9",
	"secondary_color": "ffffff",
	"logo": null
}
```

#### Upload Logo

Uploads (or replaces) the workspace logo from an incoming binary item. Sent as `multipart/form-data` with a single `file` part (PNG, JPEG or WebP).

**Endpoint:** `POST /accounts/{workspaceId}/logo`

**Node parameters:**

- Workspace ID — string — required — the workspace to set the logo on.
- Binary Property — string — required — name of the binary property holding the logo image (PNG, JPEG or WebP; default `data`). A missing or generic `application/octet-stream` MIME type is accepted only when the file's magic bytes identify an allowed image.

**Example request:**

```text
multipart/form-data:
  file: <binary PNG, JPEG or WebP>
```

**Example response:**

```json
{ "mime_type": "image/png", "version": 1784574086, "updated_at": "2026-07-20T19:01:26Z" }
```

#### Download Logo

Downloads the current workspace logo as a binary image on the output item. Returns HTTP 404 if no logo is set.

**Endpoint:** `GET /accounts/{workspaceId}/logo`

**Node parameters:**

- Workspace ID — string — required — the workspace whose logo to download.
- Put Output In Field — string — the binary property to write the image into (default `data`).

**Example output item:**

```json
{
	"json": {
		"workspaceId": "<workspace-id>",
		"fileName": "<workspace-id>-logo.png",
		"mimeType": "image/png",
		"size": 69
	},
	"binary": {
		"data": { "fileName": "<workspace-id>-logo.png", "mimeType": "image/png", "data": "<base64>" }
	}
}
```

#### Delete Logo

Removes the workspace logo.

**Endpoint:** `DELETE /accounts/{workspaceId}/logo`

**Request body:** none.

**Node parameters:**

- Workspace ID — string — required — the workspace to clear the logo on.

**Example response:** the API returns an empty array (`data: []`); the SDK returns a synthesized confirmation:

```json
{ "deleted": true, "workspaceId": "<workspace-id>" }
```

## Additional operation contracts

Each request below is relative to the production API origin. Path IDs come from the node fields described per resource. JSON bodies use `application/json`; absent bodies are omitted. Parameters show all optional fields; response schemas include the HTTP envelope before node unwrapping. Referenced schemas resolve to the shared catalog above. Errors are surfaced as n8n errors; structured `errors` entries identify invalid fields, and 401/403/404/409 distinguish authentication, permissions/plan, missing records and conflicts.

### Envelope

Use **Envelope → Estimate Cost**, then **Create** after every PDF reaches `metadata_ready`. **Envelope (JSON)** (`envelopeBody`) supplies the full request object for Create, Estimate Cost, Update and Add Document. **Envelope ID** selects an existing envelope; Remove Document also requires Document ID and Resend Notification requires Signer ID. Create alone exposes **Idempotency Key**, sent unchanged as `Idempotency-Key`. List supports Search/Status; List and Get Activities support Return All/Limit; activities use Sort (`id`, `-id`, `event` or `-event`). Download uses Artifact (default `certificated`) and Put Output In Field (default `data`). Lists emit one item per result; downloads use n8n binary storage with `{envelopeId,fileName,mimeType,size}` metadata; other outputs unwrap `data`.

Store the returned envelope/document IDs before proceeding. One invitation covers a signer's documents; HTTP 200 confirms creation, not delivery. Check each signer's notification history. `max_total_credits: 0` permits only a zero-credit transaction. Reuse the key only for the same intended envelope after a lost response. Deleting the envelope ends replay of that response. The API enforces plan features, membership, field placement, methods, budgets and lifecycle rules. Existing document events include `envelope_id`; download only after the desired per-document certified artifacts exist. Cancel and Remove Document can notify signers. Delete requires closed documents. OAuth uses `documents:read` for reads and `documents:write` for mutations; API keys also work.

#### List envelopes

**Endpoint:** `GET /accounts/{accountId}/envelopes`

The workspace's envelopes, the most recent first: each with its documents in order, their statuses and signers, and the counts by status.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "page",
    "in": "query",
    "description": "Page number.",
    "schema": {
      "type": "integer",
      "minimum": 1
    }
  },
  {
    "name": "per-page",
    "in": "query",
    "description": "Records per page: 20 by default, at most 50; a larger value answers 50 a page.",
    "schema": {
      "type": "integer",
      "default": 20,
      "maximum": 50,
      "minimum": 1
    }
  },
  {
    "name": "search",
    "in": "query",
    "description": "Part of the envelope's name.",
    "required": false,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "status",
    "in": "query",
    "description": "`open`: envelopes with a document still open; `closed`: every document signed, declined, cancelled, expired or failed.",
    "required": false,
    "schema": {
      "type": "string",
      "enum": [
        "open",
        "closed"
      ]
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The workspace's envelopes

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "type": "array",
              "items": {
                "$ref": "#/components/schemas/DocumentEnvelope"
              }
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** A filter refused as sent, an entry of `errors` each: `search` (not text), `status` (other than `open` or `closed`).

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:read` (`InsufficientScope`). Also a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The workspace does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Create envelope

**Endpoint:** `POST /accounts/{accountId}/envelopes`

Send several documents to the same signers at once. Each document gets its own assignment and keeps its own status, certificate and downloads; one invitation goes to each signer, through the methods sent for them, for all the documents they are on, from the first of them. A send that fails is recorded on that signer's request (`notification_history`) and doesn't undo the envelope: `200` means the envelope was created, not that every invitation was delivered. The envelope is charged as one document, whatever its documents, each signer's notifications and identity check once for the whole envelope, and each digital-certificate signature on every document it is made on. Every document must be uploaded and processed (`metadata_ready`) with no assignment, all filed under one team or all under none, and every listed signer must be on at least one document. Each document is signed on its virtual page or, with `collect`, on the fields placed on its pages, as on an assignment; a digital-certificate signer signs only virtual documents, alone on each. A signer's `sign_as` is the capacity they sign every document of the envelope in, as on an assignment: `Sign`, plain signing, when left out or `null`; any other value prints on their row of each document's certificate page and is read back per document with **Get signer capacities**. Needs the Envelopes feature on the workspace's plan (`403` with code `PlanRestricted` otherwise). Free workspaces can use up to three distinct signers across the envelope by default (`403 FreePlanSignerLimit` when the workspace exceeds its limit). A refused request creates and charges nothing; `errors` names every field at fault.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "Idempotency-Key",
    "in": "header",
    "description": "Any text, case-sensitive and new for each envelope you mean to create (a UUID, say). Retrying with the same key after a lost response answers the envelope the first request created, and creates and charges nothing, whatever the body says. A key belongs to its workspace and doesn't expire; one used for another member's envelope you don't see answers `409` without a code. `409` with code `IdempotencyKeyInUse` if the first request is still running: try again. An empty value counts as no key, as on template documents.",
    "required": false,
    "schema": {
      "type": "string"
    }
  }
]
```

**Full request body contract:**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "$ref": "#/components/schemas/EnvelopeCreateRequest"
      }
    }
  }
}
```

**HTTP 200:** The created envelope

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/DocumentEnvelope"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** Refused as sent; nothing was created or charged. Each field at fault is an entry of `errors` (a list refused as a whole is not read item by item), an item of a list named by its index (`documents[1].signer_ids`): `name`; `message` (not text) or a `message` over 65,535 bytes as stored; `reminder` (other than `daily`, `weekly` or `null`); `require_signature_image` (other than `true`, `false` or `null`); `hide_signers` (the same, or with a digital-certificate signer); `hide_signer_count` (the same, or without `hide_signers`); `signers` and `documents` (missing, empty, not a list, or more than 20 signers or 20 documents; `documents` also when its documents hold more than 2,000 fields between them, a virtual document's being one per signer, or more than 100 copy receivers); `signers[i].id` (missing, listed twice, not a signer of the workspace, or on no document); `signers[i].verification_method` (not a code); `signers[i].notification_methods` (not a list of codes); `signers[i].step` (sent at all); `signers[i].sign_as` (not one of the codes, matched exactly as on an assignment); `documents[i].id` (missing, listed twice, or a document that can't take the assignment: not found, not `metadata_ready`, or already assigned); `documents[i].method` (other than `virtual` or `collect`); `documents[i].entries` (missing for `collect`, or not a list of pages with fields naming their `signer_id`); `documents[i].entries[j].fields[k].display_settings` (text that holds no JSON object), or its box or font size (neither a number nor text starting with one); `documents[i].entries[j].fields[k]` (a `field_name` or `field_required` it can't keep, named in the `message`); `documents[i].expires_at` (not text, a number or null); `documents[i].signer_ids` (missing, not a list of ids, a signer not listed once in `signers`, for `collect` not exactly the signers on its fields, or a digital-certificate signer on a `collect` document or with another signer). A page or field the assignment doesn't find on a `collect` document (or a `page_id` or `field_id` that is a list or an object), a method code the platform doesn't know, a verification and notification that don't pair, a signer without the e-mail or WhatsApp number their method needs, an `embedded` other than `true`, `false`, `1` or `0` (`null` reads as left out, as on an assignment) or set for a signer verified other than by Email or WhatsApp, an `expires_at` or `copy_receiver_ids` the assignment refuses, and a document another request assigned or put back into processing meanwhile answer `400` with `message` only, as on an assignment; a balance too low for the envelope also with its `code`, `InsufficientDocuments` or `InsufficientCredits`.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 403:** The workspace's plan lacks the Envelopes feature, a signer's method or embedded signing, for an `allow_handoff` sent, that option, or, for a `reminder` sent, automatic reminders (`PlanRestricted`); a free workspace exceeds its signer limit (`FreePlanSignerLimit`); or an OAuth app's token lacks `documents:write` (`InsufficientScope`). Also a `read_only` member, a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "PlanRestricted",
                "FreePlanSignerLimit",
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 409:** The envelope costs more than `max_total_credits` (`CreditCeilingExceeded`), or another request with this `Idempotency-Key` is still running (`IdempotencyKeyInUse`); or the key was used for another member's envelope the caller doesn't see (no `code`).

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "$ref": "#/components/schemas/SendConflict"
        }
      ]
    }
  }
}
```

**HTTP 429:** On the free plan, the invitations don't fit the daily signer email limit now (`FreePlanEmailLimit`, with `Retry-After` giving the seconds until they do), or they are more than the whole daily limit (`FreePlanEmailLimitExceeded`): send to fewer signers at a time, or offer the upgrade. Nothing is created or charged.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "FreePlanEmailLimit",
                "FreePlanEmailLimitExceeded"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 503:** On the free plan, the daily signer email limit could not be checked just now. Nothing is created or charged; try again in a moment.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Estimate envelope cost

**Endpoint:** `POST /accounts/{accountId}/envelopes/estimate-cost`

What creating the envelope would cost, creating and charging nothing. Takes the creation body and checks it as creation does (`max_total_credits` aside); answers as an assignment's estimate: the envelope counts as one document (`documents` is 1, an extra one when the plan's allowance doesn't cover it), each signer's notifications and identity check count once for the whole envelope, and each digital-certificate signature on every document it is made on, as creation charges them.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Full request body contract:**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "$ref": "#/components/schemas/EnvelopeCreateRequest"
      }
    }
  }
}
```

**HTTP 200:** Cost estimate and balances

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/CostEstimate"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** Refused on the same fields as creation, in `errors`, and with `message` alone for a method the platform does not know or a pairing it refuses. What creation checks while it creates each document (a signer's missing contact, a page or field not found, a deadline or copy receiver it refuses, the balance) is not checked here: `has_sufficient_resources` says what the balance allows.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 403:** The workspace's plan lacks the Envelopes feature, a signer's method or embedded signing, for an `allow_handoff` sent, that option, or, for a `reminder` sent, automatic reminders (`PlanRestricted`); a free workspace exceeds its signer limit (`FreePlanSignerLimit`); or an OAuth app's token lacks `documents:write` (`InsufficientScope`). Also a `read_only` member, a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "PlanRestricted",
                "FreePlanSignerLimit",
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The workspace does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Get envelope

**Endpoint:** `GET /accounts/{accountId}/envelopes/{envelopeId}`

One envelope of the workspace: its documents in order, each with its status and signers, and the counts by status.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "envelopeId",
    "in": "path",
    "description": "The envelope ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The envelope

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/DocumentEnvelope"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:read` (`InsufficientScope`). Also a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Delete envelope

**Endpoint:** `DELETE /accounts/{accountId}/envelopes/{envelopeId}`

Delete an envelope once every document of it is closed: certificated, declined, cancelled, expired or failed. Before that it answers `409` with code `EnvelopeOpen`: cancel it first. The envelope is gone: it is no longer listed and reads `404`, and a create retried with its `Idempotency-Key` no longer answers it. Its documents stay as ordinary documents, with their certificates, downloads and webhooks; `GET /v1/documents/{documentId}?expand=envelope_id` reads null for them.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "envelopeId",
    "in": "path",
    "description": "The envelope ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** Envelope deleted

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "type": "array",
              "items": {},
              "maxItems": 0
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:write` (`InsufficientScope`). Also a `read_only` member, a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 409:** A document of the envelope is still open (`EnvelopeOpen`).

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "EnvelopeOpen"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Update envelope

**Endpoint:** `PATCH /accounts/{accountId}/envelopes/{envelopeId}`

Rename the envelope, change its message or put its documents in a new order; send only what changes. Nothing is sent to anyone: the reads and every notice sent from then on (a reminder, a cancel, a document added) use the new name, message and order. The message is also each document's assignment `message`. Works on a closed envelope too. A refused request changes nothing; `errors` names every field at fault.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "envelopeId",
    "in": "path",
    "description": "The envelope ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Full request body contract:**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "properties": {
          "name": {
            "description": "What the invitation calls what is being signed. `<` is refused (`400`).",
            "type": "string",
            "maxLength": 255,
            "minLength": 1
          },
          "message": {
            "description": "The message sent to every signer from now on; null for none.",
            "type": [
              "string",
              "null"
            ]
          },
          "document_ids": {
            "description": "Every document of the envelope, each once, in the new order; `position` follows it. An envelope listing no document takes no order.",
            "type": "array",
            "items": {
              "type": "string"
            },
            "minItems": 1
          }
        },
        "type": "object"
      }
    }
  }
}
```

**HTTP 200:** The envelope as changed

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/DocumentEnvelope"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** Refused as sent; nothing changed. Each field at fault is an entry of `errors`: `name` (empty, not text, over 255 characters, or holding `<`), `message` (not text) or a `message` over 65,535 bytes as stored, `document_ids` (empty, or not a list of every document of the envelope, each once).

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:write` (`InsufficientScope`). Also a `read_only` member, a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### List envelope activities

**Endpoint:** `GET /accounts/{accountId}/envelopes/{envelopeId}/activities`

The envelope's trail: the activities of every document it has had, one taken out included (not one deleted, whose own list answers 404), newest first (`sort=id` for oldest first), each naming its document (`document_id`, `document_name`). Each entry is otherwise a document activity, as `GET /v1/documents/{documentId}/activities` answers it, and the e-mail delivery events (`signature_request_delivered`, `signature_request_opened`) are left out as there. Paged: 20 per page by default; the `X-Pagination-Total-Count`, `X-Pagination-Page-Count`, `X-Pagination-Current-Page` and `X-Pagination-Per-Page` headers describe the full list, and a page past the end returns an empty `data`.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "envelopeId",
    "in": "path",
    "description": "The envelope ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "sort",
    "in": "query",
    "description": "`-id` (default, newest first) or `id`; `event` or `-event` orders by event name.",
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "page",
    "in": "query",
    "description": "Page number.",
    "schema": {
      "type": "integer",
      "minimum": 1
    }
  },
  {
    "name": "per-page",
    "in": "query",
    "description": "Records per page: 20 by default, at most 50; a larger value answers 50 a page.",
    "schema": {
      "type": "integer",
      "default": 20,
      "maximum": 50,
      "minimum": 1
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The envelope's activities

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "type": "array",
              "items": {
                "$ref": "#/components/schemas/EnvelopeActivity"
              }
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:read` (`InsufficientScope`). Also a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Download envelope artifacts

**Endpoint:** `GET /accounts/{accountId}/envelopes/{envelopeId}/download/{artifactName}`

One zip, named after the envelope, of the chosen artifact of every document of it, in order. Each file is named after its document's position (`1 - contract.pdf`); `bundle` gives each document a folder of its bundle's files (`1 - contract/`). `certificated`, `certificate-page`, `pades` and `bundle` include only the documents certified so far, and `pades` only those that have one; `404` when no document has the artifact. The artifacts are those of `GET /v1/documents/{documentId}/download/{artifactName}`.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "envelopeId",
    "in": "path",
    "description": "The envelope ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "artifactName",
    "in": "path",
    "description": "Artifact type.",
    "required": true,
    "schema": {
      "type": "string",
      "enum": [
        "original",
        "certificated",
        "certificate-page",
        "pades",
        "bundle"
      ]
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The zip

```json
{
  "application/zip": {
    "schema": {
      "type": "string",
      "format": "binary"
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:read` (`InsufficientScope`). Also a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The envelope does not exist, none of its documents has the artifact, or a file it bundles is not in storage.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 206:** The part of the file a `Range` header asked for.

```json
{
  "application/zip": {
    "schema": {
      "type": "string",
      "format": "binary"
    }
  }
}
```

**HTTP 416:** The `Range` header names no part of the file.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            }
          }
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Cancel envelope

**Endpoint:** `PUT /accounts/{accountId}/envelopes/{envelopeId}/cancel`

Cancels every document of the envelope that can still be cancelled, the way deleting a pending document cancels it: the owner, its signers, its copy receivers and its watchers are told. A document already closed, one every signer has signed (its certification queued), or one being certificated, is left as it is. A notice that fails doesn't stop the other documents. Safe to repeat: a second call cancels nothing and answers each document's status.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "envelopeId",
    "in": "path",
    "description": "The envelope ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** What happened to each document, in the envelope's order

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "type": "array",
              "items": {
                "required": [
                  "id",
                  "status",
                  "cancelled"
                ],
                "properties": {
                  "id": {
                    "type": "string"
                  },
                  "status": {
                    "description": "The document's status after the call.",
                    "type": "string"
                  },
                  "cancelled": {
                    "description": "Whether this call cancelled it.",
                    "type": "boolean"
                  }
                },
                "type": "object"
              }
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:write` (`InsufficientScope`). Also a `read_only` member, a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Remind envelope signer

**Endpoint:** `PUT /accounts/{accountId}/envelopes/{envelopeId}/signers/{signerId}/resend`

Reminds a signer of the whole envelope at once: one message, the envelope's invitation sent again from their first link, listing the documents they still have to sign and, by e-mail, those they already signed. Paid notification methods are charged once for it, for each message that goes out. Each document they still have to sign records a `signature_requested` event, as the invitation does.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "envelopeId",
    "in": "path",
    "description": "The envelope ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "signerId",
    "in": "path",
    "description": "The signer ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** Reminder result

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "required": [
                "is_sent",
                "envelope_id",
                "signer_id"
              ],
              "properties": {
                "is_sent": {
                  "description": "Whether every notification method sent it, as on a document's reminder.",
                  "type": "boolean"
                },
                "envelope_id": {
                  "type": "string"
                },
                "signer_id": {
                  "type": "string"
                }
              },
              "type": "object"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** The signer has nothing left to sign in the envelope: every document of theirs is signed, closed or past its deadline; their identity check was declined or abandoned (they need a new signature request); the signer was reminded less than 2 minutes ago, or is being reminded now, or the workspace already reminded them 10 times in the 24 hours since the first of those reminders (one that may have gone out counts; the signer asking for their link again doesn't; a reminder through any document of the envelope counts); or the account lacks credits for the reminder.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:write` (`InsufficientScope`). Also a `read_only` member, a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The envelope was not found, or the signer is not one of its signers.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 409:** The envelope is closed: every document of it is signed, declined, cancelled, expired or failed (`EnvelopeClosed`).

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "EnvelopeClosed"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 429:** On the free plan, the daily signer email limit has no room for the e-mail now (`FreePlanEmailLimit`, with `Retry-After` giving the seconds until it has). The e-mail does not go out.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            },
            "code": {
              "type": "string",
              "enum": [
                "FreePlanEmailLimit"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 503:** On the free plan, the daily signer email limit could not be checked just now. The e-mail does not go out, but the attempt counts as a reminder, as on a document's reminder.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Add document to envelope

**Endpoint:** `POST /accounts/{accountId}/envelopes/{envelopeId}/documents`

Add a document to an open envelope for some of its signers. The document is checked as on creation: a `metadata_ready` document of the workspace with no assignment, signed on its virtual page or, with `collect`, on the fields placed in `entries`, with its own `expires_at` and `copy_receiver_ids`. An envelope holds up to 20 documents, and 60 over its life, ones taken out included: past that, adding answers `400` and sends nothing. It charges only its digital-certificate signatures, the envelope having paid for its document and its signers' notifications and identity checks when it was sent, and goes last in the envelope's order; a signer whose identity check the envelope approved is verified on it too, and each signer signs it in the capacity (`sign_as`) the envelope gave them, needing a signature image when the envelope was sent with `require_signature_image`, unless they sign with a digital certificate. A signer the envelope lets transfer their documents (`allow_handoff`) can transfer this one too, along with their other pending ones. Each chosen signer is sent the envelope's invitation again, through the methods and with the link of their first invitation, now listing the new document, even once the document that invitation was sent from is taken out; the other signers hear nothing. The signers are the envelope's own: no one new joins once it was sent. Needs the Envelopes feature on the workspace's plan, as creating does. A refused request creates and charges nothing; `errors` names every field at fault.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "envelopeId",
    "in": "path",
    "description": "The envelope ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Full request body contract:**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "allOf": [
          {
            "$ref": "#/components/schemas/EnvelopeDocumentRequest"
          },
          {
            "properties": {
              "max_total_credits": {
                "description": "Optional ceiling on what this request may spend (`null` or left out, none), as on an assignment: refused with `409` and code `CreditCeilingExceeded`, nothing created or charged, when the document costs more on its own. A value that is not a number of credits, zero or more, answers `400`; numeric text counts, as a form-encoded body sends it.",
                "type": [
                  "number",
                  "null"
                ],
                "minimum": 0
              }
            },
            "type": "object"
          }
        ]
      }
    }
  }
}
```

**HTTP 200:** The envelope with the document added

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/DocumentEnvelope"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** Refused as sent; nothing was created or charged. Each field at fault is an entry of `errors`: `id` (missing, or a document that can't take the assignment: not found, not `metadata_ready`, or already assigned); `method` (other than `virtual` or `collect`); `entries` (missing for `collect`, or not a list of pages with fields naming their `signer_id`); `entries[j].fields[k].display_settings` (text that holds no JSON object), or its box or font size (neither a number nor text starting with one); `entries[j].fields[k]` (a `field_name` or `field_required` it can't keep, named in the `message`); `signer_ids` (missing, not a list of ids, listed twice, not a signer of the envelope's documents, for `collect` not exactly the signers on its fields, or a digital-certificate signer on a `collect` document or with another signer); `expires_at` (not text, a number or null); a null `field` when the envelope already has 20 documents or has had 60 in all, ones taken out included, or would hold more than 2,000 fields (a virtual document's being one per signer) or more than 100 copy receivers with this one. A page or field the assignment doesn't find on a `collect` document (or a `page_id` or `field_id` that is a list or an object), a balance too low, an `expires_at` or `copy_receiver_ids` the assignment refuses, and a document another request assigned or put back into processing meanwhile answer `400` with `message` only, as on an assignment.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 403:** The workspace's plan lacks the Envelopes feature, a signer's method or embedded signing, for an `allow_handoff` sent, that option, or, for a `reminder` sent, automatic reminders (`PlanRestricted`); a free workspace exceeds its signer limit (`FreePlanSignerLimit`); or an OAuth app's token lacks `documents:write` (`InsufficientScope`). Also a `read_only` member, a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "PlanRestricted",
                "FreePlanSignerLimit",
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 409:** Every document of the envelope is closed (`EnvelopeClosed`), or the document costs more than `max_total_credits` on its own (`CreditCeilingExceeded`).

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "EnvelopeClosed",
                "CreditCeilingExceeded"
              ]
            },
            "total_credits": {
              "description": "With `CreditCeilingExceeded`: what the document costs now.",
              "type": "number"
            },
            "max_total_credits": {
              "description": "With `CreditCeilingExceeded`: the ceiling it was sent with.",
              "type": "number"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 429:** On the free plan, the document's invitations don't fit the daily signer email limit now (`FreePlanEmailLimit`, with `Retry-After` giving the seconds until they do), or they are more than the whole daily limit (`FreePlanEmailLimitExceeded`). Nothing is added or charged.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "FreePlanEmailLimit",
                "FreePlanEmailLimitExceeded"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 503:** On the free plan, the daily signer email limit could not be checked just now. Nothing is added or charged; try again in a moment.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Take document out of envelope

**Endpoint:** `DELETE /accounts/{accountId}/envelopes/{envelopeId}/documents/{documentId}`

Take an open document out of the envelope: it is cancelled as cancelling the envelope cancels it, its owner, signers and copy receivers told in a notice naming the envelope, its watchers in one naming the document, and it is no longer listed; the other documents carry on. Out of the envelope, `GET /v1/documents/{documentId}?expand=envelope_id` reads null for it; a signer whose invitation link was sent from it keeps reaching the envelope's other documents with that link, so it can't be deleted on its own (`409` with code `EnvelopeOpen`) until every document of the envelope is closed. A document that is not in the envelope, or was taken out already, answers `404`.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "envelopeId",
    "in": "path",
    "description": "The envelope ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "documentId",
    "in": "path",
    "description": "Document ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The envelope without the document

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/DocumentEnvelope"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:write` (`InsufficientScope`). Also a `read_only` member, a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 409:** The document is closed, signed by every signer (its certification queued) or being certificated, and can no longer be cancelled (`DocumentClosed`).

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "DocumentClosed"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Embedded Signing

List/Add/Update/Remove Origin use the credential's Account ID and require an API key. Add/Update take **Origin**; Update/Remove require **Origin ID**. Create Session takes Document ID, Assignment ID and Signer ID and requires an API key. The node rejects OAuth application credentials for every Embedded Signing operation before sending a request. It requires a signer created with `embedded: true` and an allowed origin. Only Email and Whatsapp support embedded signing; biometric and digital-certificate signers use the hosted page. List returns one item per origin; mutations return the unwrapped response.

Create Session returns a secret, single-use iframe URL expiring in five minutes. Keep it out of logs, load it only on an allowed origin and mint another for a new opening. The node never retries this creation automatically. `/embed/sessions/{token}/exchange` belongs to the hosted Assinafy iframe page and is intentionally not an integration operation. Do not call it to extract signer credentials.

#### List embed origins

**Endpoint:** `GET /accounts/{accountId}/embed-origins`

List the origins allowed to embed the workspace's signing pages, oldest first. Returns `403` with code `PlanRestricted` when the workspace's plan does not include embedded signing. Not available to OAuth applications.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The allowed origins

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "type": "array",
              "items": {
                "$ref": "#/components/schemas/EmbedOrigin"
              }
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** Authenticated but not allowed to perform this action: for example, the member's role does not reach it (an owner's route, or most changes for a `read_only` member), the membership is deactivated, or an OAuth app's token lacks the scope (`InsufficientScope`) or may not reach the route.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The workspace does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Add embed origin

**Endpoint:** `POST /accounts/{accountId}/embed-origins`

Allow one more origin to embed the workspace's signing pages. An origin is an exact `scheme://host[:port]`: `https` (or `http` for `localhost` and `127.0.0.1` only), with no path, query, fragment, credentials or wildcard. The host is lowercased and a trailing `/` and the default port are dropped. Returns `400` when the origin is invalid, already registered, or the workspace already has 10 origins. Returns `403` with code `PlanRestricted` when the workspace's plan does not include embedded signing. Not available to OAuth applications.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Full request body contract:**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "required": [
          "origin"
        ],
        "properties": {
          "origin": {
            "type": "string"
          }
        },
        "type": "object"
      }
    }
  }
}
```

**HTTP 200:** The origin added

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/EmbedOrigin"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** The origin is invalid or already registered, or the workspace has 10 origins.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** Authenticated but not allowed to perform this action: for example, the member's role does not reach it (an owner's route, or most changes for a `read_only` member), the membership is deactivated, or an OAuth app's token lacks the scope (`InsufficientScope`) or may not reach the route.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The workspace does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Update embed origin

**Endpoint:** `PUT /accounts/{accountId}/embed-origins/{originId}`

Replace one allowed origin with another, keeping its `id`. The same rules as **Add embed origin** apply. Returns `400` when the new origin is invalid or another entry already has it. Returns `403` with code `PlanRestricted` when the workspace's plan does not include embedded signing. Not available to OAuth applications.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "originId",
    "in": "path",
    "description": "The embed origin ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Full request body contract:**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "required": [
          "origin"
        ],
        "properties": {
          "origin": {
            "type": "string"
          }
        },
        "type": "object"
      }
    }
  }
}
```

**HTTP 200:** The updated origin

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/EmbedOrigin"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** The origin is invalid or already registered.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** Authenticated but not allowed to perform this action: for example, the member's role does not reach it (an owner's route, or most changes for a `read_only` member), the membership is deactivated, or an OAuth app's token lacks the scope (`InsufficientScope`) or may not reach the route.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Remove embed origin

**Endpoint:** `DELETE /accounts/{accountId}/embed-origins/{originId}`

Stop allowing an origin to embed the workspace's signing pages. Removing the last origin disables embedding: new sessions return `409` with code `embed_origins_missing`. Returns `403` with code `PlanRestricted` when the workspace's plan does not include embedded signing. Not available to OAuth applications.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "originId",
    "in": "path",
    "description": "The embed origin ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** Origin removed

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "type": "array",
              "items": {},
              "maxItems": 0
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** Authenticated but not allowed to perform this action: for example, the member's role does not reach it (an owner's route, or most changes for a `read_only` member), the membership is deactivated, or an OAuth app's token lacks the scope (`InsufficientScope`) or may not reach the route.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Create an embed session

**Endpoint:** `POST /documents/{documentId}/assignments/{assignmentId}/signers/{signerId}/embed-sessions`

Mint a single-use embed URL for a signer created with `embedded: true`. Load the URL in an iframe on one of the workspace's embed origins within 5 minutes; opening it spends the token, so mint a fresh one each time the signer opens the page. The signer's access code is never returned. Refused with `400` (`embed_not_enabled_for_signer`) for a signer that is not embedded, `409` when the signer already finished (`already_signed`), the document is still being uploaded or processed (`document_not_ready`: retry in a moment), the document can no longer be signed or the signer's step has not started (`document_unavailable`), or the workspace has no embed origin (`embed_origins_missing`), `403` with code `PlanRestricted` when the plan does not include embedded signing, and `429` after 30 sessions for one signer in an hour.

**HTTP parameters:**

```json
[
  {
    "name": "documentId",
    "in": "path",
    "description": "Document ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "assignmentId",
    "in": "path",
    "description": "The assignment ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "signerId",
    "in": "path",
    "description": "The signer ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The embed session

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/EmbedSession"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** The request was rejected because of its current state or invalid input.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** Authenticated but not allowed to perform this action: for example, the member's role does not reach it (an owner's route, or most changes for a `read_only` member), the membership is deactivated, or an OAuth app's token lacks the scope (`InsufficientScope`) or may not reach the route.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The document, assignment or signer was not found.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            }
          }
        }
      ]
    }
  }
}
```

**HTTP 409:** The signer can not sign right now (`already_signed`, `document_not_ready`, `document_unavailable`), or the workspace has no embed origin (`embed_origins_missing`).

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "code": {
              "type": "string",
              "enum": [
                "already_signed",
                "document_not_ready",
                "document_unavailable",
                "embed_origins_missing"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 429:** More than 30 sessions for this signer of the assignment in an hour, or too many API requests. Wait the `Retry-After` seconds.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            }
          }
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Workspace notification controls and usage

**Workspace → Get Usage**, **Get Notification Policy**, **Update Notification Policy**, **Get Push Preferences** and **Update Push Preferences** require API-key authentication and reject OAuth before any request. Usage/policy require **Workspace ID**; push preferences apply to the authenticated user. Updates take **Notification Settings (JSON)** (`notificationSettings`), send only the supplied fields and preserve false/null/nested values. Owner-only policy changes remain enforced by the API. Each operation emits one item with the unwrapped payload.

#### Get account usage

**Endpoint:** `GET /accounts/{accountId}/usage`

The workspace's plan, what is left of it and the features it includes, for a plan and credit meter. Every member can read it, a read-only member too. Nothing about prices or payments. Not available to third-party OAuth applications (`403`), whatever their scopes: this is billing data. Assinafy's own apps can read it with the `account:read` scope.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The usage

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/AccountUsage"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** Authenticated but not allowed to perform this action: for example, the member's role does not reach it (an owner's route, or most changes for a `read_only` member), the membership is deactivated, or an OAuth app's token lacks the scope (`InsufficientScope`) or may not reach the route.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Get the workspace notification policy

**Endpoint:** `GET /accounts/{accountId}/notification-policy`

Which document alerts this workspace sends, set by its owners. Every member can read it; `editable` says whether the requesting user can change it. Not available to third-party OAuth applications (`403`), whatever their scopes. Assinafy's own apps can reach it.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The policy

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/NotificationPolicy"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** Authenticated but not allowed to perform this action: for example, the member's role does not reach it (an owner's route, or most changes for a `read_only` member), the membership is deactivated, or an OAuth app's token lacks the scope (`InsufficientScope`) or may not reach the route.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The workspace does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Update the workspace notification policy

**Endpoint:** `PUT /accounts/{accountId}/notification-policy`

Owners only (`403` for other members). Merges the supplied fields: send only `events` keys you want to change, and/or `owners_receive_all`. An event set to `false` reaches nobody in this workspace, on any channel, whatever each member's own preferences; the identity review e-mail is the exception and is always sent, because the signer cannot continue without it. An unknown field or code, a non-boolean value or an empty body is rejected with `400` and nothing is written. Returns the full policy.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Full request body contract:**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "properties": {
          "events": {
            "$ref": "#/components/schemas/NotificationPolicyEvents"
          },
          "owners_receive_all": {
            "type": "boolean"
          }
        },
        "type": "object"
      }
    }
  }
}
```

**HTTP 200:** The updated policy

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/NotificationPolicy"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** One or more fields failed validation.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** Authenticated but not allowed to perform this action: for example, the member's role does not reach it (an owner's route, or most changes for a `read_only` member), the membership is deactivated, or an OAuth app's token lacks the scope (`InsufficientScope`) or may not reach the route.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The workspace does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Get my push notification preferences

**Endpoint:** `GET /users/self/push-preferences`

Which document alerts the authenticated user receives as push notifications on their phones, separate from the e-mail preferences. Every key is always returned; everything defaults to `true`. New keys may be added. Not available to third-party OAuth applications (`403`), whatever their scopes: these are the user's personal settings. Assinafy's own apps can reach it.

**Request body:** none.

**HTTP 200:** The current preferences

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/PushPreferences"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** A third-party OAuth application's token cannot reach it, whatever its scopes; the tokens of Assinafy's own apps can, unless the user is deactivated in the token's workspace (`InactiveWorkspaceMember`). Also once the user's deletion is scheduled, until they cancel it (`PUT /v1/users/self/cancel-delete`), or, with an app's token, once its workspace is scheduled for deletion.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Update my push notification preferences

**Endpoint:** `PUT /users/self/push-preferences`

Merges the supplied map into the authenticated user's push preferences. Send only the keys you want to change — omitted keys keep their current value. Setting a key to `false` stops that push for this user in every account they belong to; e-mail is not affected. Returns the full map. An unknown code, a non-boolean value, or an empty body is rejected with 400 and nothing is written. Not available to third-party OAuth applications (`403`), whatever their scopes: these are the user's personal settings. Assinafy's own apps can reach it.

**Full request body contract:**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "$ref": "#/components/schemas/PushPreferences"
      }
    }
  }
}
```

**HTTP 200:** The updated preferences

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/PushPreferences"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** One or more fields failed validation.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** A third-party OAuth application's token cannot reach it, whatever its scopes; the tokens of Assinafy's own apps can, unless the user is deactivated in the token's workspace (`InactiveWorkspaceMember`). Also once the user's deletion is scheduled, until they cancel it (`PUT /v1/users/self/cancel-delete`), or, with an app's token, once its workspace is scheduled for deletion.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Signer branding and certified copies

**Signer Document → Get Signing Theme**, **Download Signing Logo** and **Send Certified Copy** require **Signer Access Code** and send no workspace authentication. Send Certified Copy optionally accepts **Document ID** (`certifiedCopyDocumentId`) to select another document in the same envelope. **Download Certified Copy** and **Resend Certified Copy** require **Download Token** instead, with no signer code or workspace authentication. Download Certified Copy supports **PAdES**; binary operations use **Put Output In Field** (default `data`). The token never appears in binary metadata. Expired-link redirects are not followed, and HTML responses are rejected instead of being saved as PDFs/images.

After retention erasure, Send Certified Copy, Download Certified Copy (including PAdES) and Resend Certified Copy return HTTP 410.

Copy requests send to the original signing contact, not a later changed signer record. Completion links last seven days, resent links 30 minutes. Email resend is limited to once per two minutes and ten times per 24 hours; WhatsApp permits one resend per signature request. Sending requires completed signing and certification; check `certified_copy` from Get Sign Page. Protect all codes and download links as bearer credentials.

#### Workspace brand for the signing page

**Endpoint:** `GET /sign/theme`

The brand of the workspace that sent the document: its name, its colors (`primary_color` is the button background, `secondary_color` the button text, 6-digit hex without `#`) and the address of its logo, or `null` when it has none. The logo address carries no access code: append `signer-access-code` to it, as to every signer call. Available before verification and after the document is deleted, so every screen of the signing page can carry the brand. Uses the signer access code.

**Request body:** none.

**HTTP 200:** The brand

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/AccountTheme"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** The signer's step has not started yet (sequential signing).

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** The access code is missing or unknown.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Workspace logo for the signing page

**Endpoint:** `GET /sign/logo`

The logo image of the workspace that sent the document. Available before verification and after the document is deleted. Uses the signer access code.

**Request body:** none.

**HTTP 200:** The logo image

```json
{
  "image/*": {
    "schema": {
      "type": "string",
      "format": "binary"
    }
  }
}
```

**HTTP 400:** The signer's step has not started yet (sequential signing).

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** The access code is missing or unknown.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The workspace has no logo.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Send the certified copy again

**Endpoint:** `POST /sign/certified-copy`

Sends the signer their certified document again, with a download link valid for 30 minutes. It goes on the channel of the signature request (e-mail when the request used e-mail, otherwise WhatsApp) and only to the e-mail or number the signing messages went to, never to a changed signer record. Works with the signer's access code after they signed, including once the code is closed and after the workspace is deleted. E-mail: once every 2 minutes and 10 times in 24 hours. WhatsApp: once per signature request; after that the signer must ask the sender. `certified_copy` on `GET /v1/sign` says whether it is available.

**Full request body contract:**

```json
{
  "required": false,
  "content": {
    "application/json": {
      "schema": {
        "properties": {
          "document_id": {
            "description": "With the code of a document of an envelope: another document of that envelope the signer is on, whose certified copy to send, in place of the code's own. A value that is no document id (a list, or empty) answers `400`. Ignored with any other code.",
            "type": "string"
          }
        },
        "type": "object"
      }
    }
  }
}
```

**HTTP 200:** Sent

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "properties": {
                "available": {
                  "description": "Whether it can be asked for again.",
                  "type": "boolean"
                },
                "notification_method": {
                  "type": "string",
                  "enum": [
                    "Email",
                    "Whatsapp"
                  ]
                },
                "resends_left": {
                  "description": "WhatsApp re-sends left; null for e-mail.",
                  "type": [
                    "integer",
                    "null"
                  ]
                },
                "sent_to": {
                  "description": "The masked contact it went to.",
                  "type": "string"
                }
              },
              "type": "object"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** `document_id` names a document outside the code's envelope, or one the signer is not on.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 409:** The signer has not signed, the document is not certified yet, or the request has no e-mail or WhatsApp to send to (ask the sender).

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 429:** E-mail: asked again within 2 minutes or more than 10 times in 24 hours. WhatsApp: already re-sent once (ask the sender).

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** The message could not be sent; nothing was used up, so it can be asked again.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** The signer's step has not started yet (sequential signing), the signer's code or identity check is not done yet (`EmailVerificationRequired`, `WhatsappVerificationRequired`, `IdentityVerificationRequired`), a digital-certificate signer has not confirmed their data (`SignerDataUnconfirmed`) or accepted the terms (`TermsNotAccepted`), or, with the code of a document of an envelope, `document_id` is no document id.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 410:** The document's workspace retention period erased it: its files no longer exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Download the certified copy from a sent link

**Endpoint:** `GET /signers/downloads/{token}` or `GET /signers/downloads/{token}/pades`

The link in the completion and re-send messages. Valid 7 days in the completion message, 30 minutes when re-sent, and until the document is erased in the message its signers get when its workspace's retention period hides it. On a document sent with `hide_signers`, a signer's link gives their own copy, which names no other signer; an approver's or a copy receiver's gives the whole document. Add `/pades` for the PAdES version on documents that have one. An expired or unknown link is redirected (`302`) to the expired-link page; for a known link the redirect carries `?token=`, with which the page can ask for a new one (`POST /v1/signers/downloads/{token}/resend`). A link of a document its workspace's retention period erased answers `410`, expired or not.

**HTTP parameters:**

```json
[
  {
    "name": "token",
    "in": "path",
    "description": "The link token: 64 lowercase hexadecimal characters.",
    "required": true,
    "schema": {
      "type": "string",
      "pattern": "^[a-f0-9]{64}$"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The certified PDF

```json
{
  "application/pdf": {
    "schema": {
      "type": "string",
      "format": "binary"
    }
  }
}
```

**HTTP 302:** Expired or unknown link, or a document not certified yet: redirected to the expired-link page.

**HTTP 404:** The certified PDF is not in storage, or an `artifactName` query parameter names another artifact than `certificated` or `pades` (`Artifact is not available.`): the link gives only the certified copy.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 410:** The document's workspace retention period erased it: its files no longer exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 206:** The part of the file a `Range` header asked for.

```json
{
  "application/pdf": {
    "schema": {
      "type": "string",
      "format": "binary"
    }
  }
}
```

**HTTP 416:** The `Range` header names no part of the file.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            }
          }
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

#### Send the certified copy again from an expired link

**Endpoint:** `POST /signers/downloads/{token}/resend`

Used by the page an expired download link leads to. Works with the link's token even after it expired, and on the same terms as `POST /v1/sign/certified-copy`: the request's channel, only the e-mail or number of the signing, the same limits. Copy receivers' links have no signature request (`409`).

**HTTP parameters:**

```json
[
  {
    "name": "token",
    "in": "path",
    "description": "The link token: 64 lowercase hexadecimal characters.",
    "required": true,
    "schema": {
      "type": "string",
      "pattern": "^[a-f0-9]{64}$"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** Sent

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "properties": {
                "available": {
                  "type": "boolean"
                },
                "notification_method": {
                  "type": "string",
                  "enum": [
                    "Email",
                    "Whatsapp"
                  ]
                },
                "resends_left": {
                  "type": [
                    "integer",
                    "null"
                  ]
                },
                "sent_to": {
                  "type": "string"
                }
              },
              "type": "object"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** Unknown link.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            }
          }
        }
      ]
    }
  }
}
```

**HTTP 409:** Nothing can be sent from here (copy receiver, no recorded contact, or the document is not certified): ask the sender.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            }
          }
        }
      ]
    }
  }
}
```

**HTTP 410:** The document's workspace retention period erased it: its files no longer exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 429:** E-mail: asked again within 2 minutes or more than 10 times in 24 hours. WhatsApp: already re-sent once.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            }
          }
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Webhook test and secret rotation

**Webhook → Test Endpoint** requires Endpoint ID and API key or OAuth `webhooks:write`; it sends one `webhook_test` delivery and does not subscribe the endpoint to that event. **Rotate Endpoint Signing Secret** accepts **Keep Previous Secret** (`keepPreviousSecret`, default false), sent as `keep_previous`. True keeps the old key valid for 24 hours; persist the new secret and `previous_secret_expires_at` securely. The Trigger accepts any matching `v1` signature, with its documented process cache of up to 60 seconds.

#### Send a test delivery

**Endpoint:** `POST /accounts/{accountId}/webhooks/endpoints/{endpointId}/test`

Sends the endpoint one `webhook_test` event now, signed and sent like any delivery, and returns the entry of that attempt (`kind: manual`, also listed in the delivery history). It goes to this endpoint only, whatever events it subscribes to, and also while the endpoint is paused or inactive; it neither lifts a pause nor counts toward one. The endpoint has 10 seconds to answer. Its `payload` and `origin` are `null`; the endpoint object carries its id, name, url, events and status, never its secret. No endpoint can subscribe to `webhook_test`, and it is not listed in `GET /webhooks/event-types`. The event names the endpoint as its `subject` and `object` and carries nothing about the workspace beyond `account_id`: no billing and no members. Up to 10 tests per user every 10 minutes. Requires the `webhooks:write` OAuth scope.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "endpointId",
    "in": "path",
    "description": "The webhook endpoint ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The entry of the test delivery

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/WebhookDispatch"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** Not an owner, or an OAuth application's token without the scope.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The requested resource does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 429:** Rate limit exceeded.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            }
          }
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Optional fields on existing operations

- **Document → Get**: Expand can request `envelope_id` and/or `envelope`; the query joins values with commas. Omission preserves the ordinary response.
- **Assignment → Create** and **Document → Create From Template**: each signer accepts `embedded` (false is preserved). Additional Fields → Maximum Total Credits sends `max_total_credits`, including zero; omission leaves the API budget unspecified. Both expose Idempotency Key. Estimate operations do not send these creation-only fields.
- **Assignment → Get Sign Page**: Sign Page Options → Document ID sends `document_id` to select another document in the code's envelope; Expand Envelope adds `expand=envelope`. **Signer Document → Get Current** also supports Expand Envelope. A signer response contains only that signer's permitted state, never another signer's access code.
- **Signer Document → List/Search**: Envelope ID sends `envelope_id` alongside the existing filters and explicit authentication selection.
- **Workspace → Get**: Expand Signing Features sends `expand=signing_features`; the response reports method/feature entitlements.
- **Contract → Get Related**: Expand Document sends `expand=document` to include the related document details.


#### Rotate Endpoint Signing Secret payloads

`POST /accounts/{accountId}/webhooks/endpoints/{endpointId}/secret/rotate`

Replace the endpoint's signing secret and return the new one. The old secret stops working immediately, so update your receiver right away; or send `keep_previous: true` to keep it signing deliveries beside the new one for 24 hours (`previous_secret_expires_at`): during that time `webhook-signature` carries both signatures, so your receiver can switch to the new secret without failing verification. Only the secret just replaced is kept: rotating again within those 24 hours stops the one kept before. Two rotations sent at once take effect one after the other, each answering the secret it set. Returns `400` when signing is disabled or `keep_previous` is not a boolean. Requires the `webhooks:write` OAuth scope.

**Request:**

```json
{
  "required": false,
  "content": {
    "application/json": {
      "schema": {
        "properties": {
          "keep_previous": {
            "description": "`true`: the replaced secret keeps signing for 24 hours. Default `false`: it stops at once.",
            "type": "boolean"
          }
        },
        "type": "object"
      }
    }
  }
}
```

**Success response:**

```json
{
  "description": "The new secret",
  "content": {
    "application/json": {
      "schema": {
        "type": "object",
        "allOf": [
          {
            "$ref": "#/components/schemas/Envelope"
          },
          {
            "properties": {
              "data": {
                "type": "object",
                "allOf": [
                  {
                    "$ref": "#/components/schemas/WebhookEndpointSecret"
                  },
                  {
                    "properties": {
                      "previous_secret_expires_at": {
                        "description": "Only with `keep_previous: true`: until when the secret replaced keeps signing deliveries beside this one.",
                        "type": "string",
                        "format": "date-time"
                      }
                    },
                    "type": "object"
                  }
                ]
              }
            },
            "type": "object"
          }
        ]
      }
    }
  }
}
```

## Scheduled sends and signer delivery

These operations are part of the production API contract and use the configured credential environment. OAuth credentials remain fixed to Production. A missing route is surfaced as an API error, without fallback or a second send.

### Node parameters and output

| Resource / operation | Parameters | Authentication and output |
| --- | --- | --- |
| Scheduled Send / Schedule Assignment | Document; Send (JSON) (`scheduledSendBody`): complete Assignment Create body plus `send_at` | API key or OAuth `documents:write`; one `ScheduledSend` |
| Scheduled Send / Schedule Envelope | Send (JSON): complete `EnvelopeCreateRequest` plus `send_at`; Account ID from credential | API key or OAuth `documents:write`, Envelopes feature; one `ScheduledSend` |
| Scheduled Send / List | Return All or Limit; optional Filters → Document ID (`document_id`); Account ID from credential | API key or OAuth `documents:write` (including reads); one item per `ScheduledSend`, all pages with Return All |
| Scheduled Send / Cancel, Send Now | Scheduled Send ID; Account ID from credential | API key or OAuth `documents:write`; one `ScheduledSend` |
| Document / List Watchers | Document | API key only; one item per `Signer` |
| Document / Set Watchers | Document; Watcher IDs (JSON): array of workspace contact IDs with email, up to 10 distinct contacts; `[]` clears | API key only, OAuth rejected before HTTP; one `{data: Signer[]}` item |
| Document / Get Notification History | Document | API key or OAuth `documents:read`; one item per signer with full `notification_history`, including nullable `delivered_at` and `opened_at` |
| Assignment / Get Signer Capacities | Document | API key or OAuth `documents:read`; one `{signer_id,sign_as}` item per capacity |
| Envelope / Estimate Resend Cost | Envelope ID; Signer; Account ID from credential | API key or OAuth `documents:write`; one `ResendCostEstimate`, no notification sent |

Assignment, template and envelope creation and cost estimates accept **Sign As** (`sign_as`). Empty UI text omits it; an expression supplying JSON null is preserved and means ordinary signing. The capacity is fixed on creation, appears on the certificate as the sender's statement, and is read with Get Signer Capacities. Values are `Sign`, `Approve`, `Acknowledge`, `Party`, `Witness`, `Intervening`, `Receipt`, `IssuerEndorserGuarantor`, `IssuerEndorserGuarantorSurety`, `Surety`, `PartySurety`, `JointDebtor`, `PartyJointDebtor`, `ContractingParty`, `ContractedParty`, `Landlord`, `Tenant`, `Buyer`, `Seller`, `AttorneyInFact`, `LegalRepresentative`, `Employer`, `Employee`, or null. The API validates the value; the node preserves it for creation and estimates.

Creating a schedule requires an active paid plan or contract. Missing eligibility returns `403 PlanRestricted`. Upload and wait for each document, estimate the immediate creation request, then schedule with `send_at` one hour to 90 days ahead. Each expiration must be at least two hours after `send_at`. Scheduling reserves neither documents nor credits; persist the scheduled-send ID and poll List. The API checks every five minutes. On the free plan, a due send that exceeds the daily signer-email limit stays `pending` with `next_attempt_at`, in `send_at` order, for up to seven days before failing. `sent` means the assignment/envelope was created, not that invitations were delivered or signatures completed. Follow its returned assignment/envelope IDs through the ordinary signing and certified-download flow. A failed Send Now leaves the send pending; `429 FreePlanEmailLimit` includes `Retry-After`. Cancel the pending send if its future run is no longer intended. Only pending sends can be cancelled or sent now. Scheduling does not read Idempotency-Key; reconcile List after an uncertain result before creating another schedule. Preserve `max_total_credits`, including zero, to cap the eventual send.

Watchers receive only the document name, sender and ending event, with no signing link or file. Replacing watchers changes the whole list; they must be workspace contacts with email. Clear or update them before the document ends. Notification opens are hints, not proof of human reading.

Example scheduled assignment request (`application/json`):

```json
{
  "send_at": "2027-02-01T12:00:00-03:00",
  "method": "virtual",
  "signers": [{"id": "<signer-id>", "verification_method": "Email", "notification_methods": ["Email"], "sign_as": "Witness"}],
  "expires_at": null,
  "max_total_credits": 0
}
```

The full HTTP schemas below use the shared catalog; successful envelopes unwrap `data`. JSON mutations preserve explicit null/false/zero and all supplied nested fields. Requests without a listed body send none. Path IDs are encoded once. Errors retain the documented status and payload through n8n.

### Get signer capacities

**Endpoint:** `GET /documents/{documentId}/signer-capacities`

The capacity each signer of the document's assignment signs in, as the sender gave it with `sign_as` on **Create assignment** or **Create document from template**, or on **Create envelope** for every document of the envelope: `Sign` for a signer given none. In the order **Get document** lists the assignment's signers; an empty list for a document not sent yet. A contact listed twice, once per capacity, has an entry for each, one after the other, in the order of their items: as `signers` listed them for `virtual`, as their first fields came in `entries` for `collect`. Reachable with the `documents:read` OAuth scope.

**HTTP parameters:**

```json
[
  {
    "name": "documentId",
    "in": "path",
    "description": "Document ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The signers' capacities

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "type": "array",
              "items": {
                "required": [
                  "signer_id",
                  "sign_as"
                ],
                "properties": {
                  "signer_id": {
                    "type": "string"
                  },
                  "sign_as": {
                    "type": "string",
                    "enum": [
                      "Sign",
                      "Approve",
                      "Acknowledge",
                      "Party",
                      "Witness",
                      "Intervening",
                      "Receipt",
                      "IssuerEndorserGuarantor",
                      "IssuerEndorserGuarantorSurety",
                      "Surety",
                      "PartySurety",
                      "JointDebtor",
                      "PartyJointDebtor",
                      "ContractingParty",
                      "ContractedParty",
                      "Landlord",
                      "Tenant",
                      "Buyer",
                      "Seller",
                      "AttorneyInFact",
                      "LegalRepresentative",
                      "Employer",
                      "Employee"
                    ]
                  }
                },
                "type": "object"
              }
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** Authenticated but not allowed to perform this action: for example, the member's role does not reach it (an owner's route, or most changes for a `read_only` member), the membership is deactivated, or an OAuth app's token lacks the scope (`InsufficientScope`) or may not reach the route.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The document is not found: not in the workspace, or of a team the member does not see.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### List a document's watchers

**Endpoint:** `GET /documents/{documentId}/watchers`

The contacts set with **Set a document's watchers**, in the order they were set. A deleted contact is left out.

**HTTP parameters:**

```json
[
  {
    "name": "documentId",
    "in": "path",
    "description": "Document ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The document's watchers

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "type": "array",
              "items": {
                "$ref": "#/components/schemas/Signer"
              }
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth application token, a deactivated membership or a role refuses it.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The document is not in the workspace.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Set a document's watchers

**Endpoint:** `PUT /documents/{documentId}/watchers`

Replaces the document's watchers: up to 10 contacts of the workspace, each with an e-mail address, who follow the document without signing it. Each is e-mailed once the document ends: declined (naming who declined), expired or signed by all. The e-mail names the document and its sender, and nothing else of it: no link, no file. It is queued, so it goes out shortly after. The watchers of a cancelled document are e-mailed too, as it is cancelled. On the free plan, a workspace that has reached its daily limit of signer e-mails sends only the one of a document signed by all. Naming a contact here is what lets them receive it; the workspace's notification settings don't apply to them. A signer named as a watcher gets this e-mail besides their own. They can be set before the document is sent and changed until it ends; an empty list removes them all.

**HTTP parameters:**

```json
[
  {
    "name": "documentId",
    "in": "path",
    "description": "Document ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Full request body contract:**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "required": [
          "watcher_ids"
        ],
        "properties": {
          "watcher_ids": {
            "description": "Contact ids, as **Create signer** answers them; one given twice counts once.",
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            },
            "maxItems": 10
          }
        },
        "type": "object"
      }
    }
  }
}
```

**HTTP 200:** The document's watchers

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "type": "array",
              "items": {
                "$ref": "#/components/schemas/Signer"
              }
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** `watcher_ids` missing or not a list of ids; more than 10; an id that is not a contact of the workspace or a contact without an e-mail address; or the document has ended (expired, signed by all, declined, cancelled or failed).

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth application token, a deactivated membership or a role refuses it.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The document is not in the workspace.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Estimate envelope reminder cost

**Endpoint:** `POST /accounts/{accountId}/envelopes/{envelopeId}/signers/{signerId}/estimate-resend-cost`

What reminding a signer of the whole envelope would cost, sending and charging nothing. The reminder is one message per notification method for all of the envelope's documents, so it costs what one document's reminder costs, whatever the number of documents, at the workspace's reminder prices: nothing by e-mail and the WhatsApp resend price by WhatsApp, unless its plan prices them otherwise. Answers as a document's reminder estimate. It does not check whether a reminder would be accepted now: the reminder itself refuses a closed envelope (`409`), and a signer with nothing left to sign or one reminded too recently or too often (`400`).

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "envelopeId",
    "in": "path",
    "description": "The envelope ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "signerId",
    "in": "path",
    "description": "The signer ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** Cost estimate

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/ResendCostEstimate"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:write` (`InsufficientScope`). Also a `read_only` member, a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The envelope was not found, or the signer is not one of its signers.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Get notification history with delivery times

**Endpoint:** `GET /documents/{documentId}/notification-history`

Each signer of the document's assignment, in the order **Get document** lists them, with its `notification_history` as **Get document** gives it, each entry adding `delivered_at` and `opened_at`, `null` until then: an e-mail's first delivery and its first open or click; a WhatsApp message's delivery and read as WhatsApp last reported them. `opened_at` is a hint, not proof: a mail app or a link scanner can open a message before anyone reads it, and blocked images or WhatsApp read receipts turned off hide an open. An empty list for a document not sent yet. Reachable with the `documents:read` OAuth scope.

**HTTP parameters:**

```json
[
  {
    "name": "documentId",
    "in": "path",
    "description": "Document ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The signers' notification history

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "type": "array",
              "items": {
                "required": [
                  "signer_id",
                  "notification_history"
                ],
                "properties": {
                  "signer_id": {
                    "type": "string"
                  },
                  "notification_history": {
                    "type": "array",
                    "items": {
                      "required": [
                        "delivered_at",
                        "opened_at"
                      ],
                      "type": "object",
                      "allOf": [
                        {
                          "$ref": "#/components/schemas/NotificationHistoryEntry"
                        },
                        {
                          "properties": {
                            "delivered_at": {
                              "type": [
                                "string",
                                "null"
                              ],
                              "format": "date-time"
                            },
                            "opened_at": {
                              "type": [
                                "string",
                                "null"
                              ],
                              "format": "date-time"
                            }
                          },
                          "type": "object"
                        }
                      ]
                    }
                  }
                },
                "type": "object"
              }
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** Authenticated but not allowed to perform this action: for example, the member's role does not reach it (an owner's route, or most changes for a `read_only` member), the membership is deactivated, or an OAuth app's token lacks the scope (`InsufficientScope`) or may not reach the route.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The document is not in the workspace.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Schedule an assignment

**Endpoint:** `POST /documents/{documentId}/scheduled-sends`

Keeps a **Create assignment** request and makes it at `send_at`, as the member who scheduled it, through the same checks and charges as **Create assignment** then. Nothing is sent or charged now, and nothing changes for the document: it can still be sent at once, and the scheduled send then fails when it goes. A document takes one pending scheduled send at a time, counting one being sent. The request is checked now as **Estimate assignment cost** checks it (the method, each signer's methods, the plan's features), and each signer named must be a contact of the workspace; the balance is checked when it is sent. A job checks every five minutes and makes the sends that are due. On a free plan whose daily signer email limit has no room for its invitations then, it is not failed: it stays `pending` with `next_attempt_at` set to when the room is there, the workspace's other due sends waiting behind it in `send_at` order, for up to 7 days after `send_at`, after which it fails. One whose first invitations by e-mail are more than that whole daily limit fails at once. Any other send that can't be made then becomes `failed` with the reason, nothing is charged, and the member who scheduled it is e-mailed; if that member has left the workspace, it is not made as anyone else: it fails and the workspace's active owners are e-mailed. **List scheduled sends**, **Cancel a scheduled send** and **Send a scheduled send now** follow it. Only an active paid plan or a contract schedules: any other workspace gets `403 PlanRestricted` once the request passes the checks above. A send kept before the workspace left its plan still goes, and can still be listed, cancelled or sent now.

**HTTP parameters:**

```json
[
  {
    "name": "documentId",
    "in": "path",
    "description": "Document ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Full request body contract:**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "description": "A **Create assignment** body (`method`, `signers`, `entries`, `message`, `expires_at` and the rest, as that route takes them) plus `send_at`.",
        "required": [
          "send_at",
          "signers"
        ],
        "properties": {
          "send_at": {
            "description": "When to send: ISO 8601 with its offset (none means UTC), or a Unix time. From one hour to 90 days ahead.",
            "oneOf": [
              {
                "type": "string",
                "format": "date-time"
              },
              {
                "type": "integer"
              }
            ]
          },
          "method": {
            "description": "As in **Create assignment**; `virtual` when left out.",
            "type": "string",
            "enum": [
              "virtual",
              "collect"
            ]
          },
          "signers": {
            "description": "As in **Create assignment**, with their other attributes; each must be a contact of the workspace.",
            "type": "array",
            "items": {
              "properties": {
                "id": {
                  "description": "The contact's id. Each signer listed needs it; one without it is refused when the send is made.",
                  "type": "string"
                },
                "step": {
                  "description": "The signing order: signers sharing a step sign in parallel, and the next step is invited once it is done. Sent for one signer, it is needed for all, from 1 with no gaps, which is checked when the send is made.",
                  "type": "integer",
                  "minimum": 1
                }
              },
              "type": "object"
            }
          },
          "require_scroll_to_end": {
            "description": "As in **Create assignment**: a JSON boolean, or `null` or left out for none; anything else answers `400` now, when scheduling.",
            "type": [
              "boolean",
              "null"
            ]
          },
          "require_signature_image": {
            "description": "As in **Create assignment**: a JSON boolean, or `null` or left out for none; anything else answers `400` now, when scheduling.",
            "type": [
              "boolean",
              "null"
            ]
          },
          "hide_signers": {
            "description": "As in **Create assignment**, checked now, when scheduling.",
            "type": [
              "boolean",
              "null"
            ]
          },
          "hide_signer_count": {
            "description": "Only with `hide_signers: true` (`400` otherwise): the signers are not told how many they are, as in **Create assignment**.",
            "type": [
              "boolean",
              "null"
            ]
          },
          "expires_at": {
            "description": "As in **Create assignment**, an absolute time (ISO 8601 or a Unix time), or null for none; at least two hours after `send_at`, since the request must still have an hour left when it is made.",
            "oneOf": [
              {
                "type": "string",
                "format": "date-time"
              },
              {
                "type": "integer"
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "type": "object",
        "additionalProperties": true
      }
    }
  }
}
```

**HTTP 200:** The scheduled send

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/ScheduledSend"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** `send_at` missing, unreadable, less than an hour or more than 90 days ahead; an `expires_at` less than two hours after it; the document already has an assignment, or a scheduled send pending or being sent; a `reminder` other than `daily`, `weekly` or `null`; a `require_scroll_to_end` other than `true`, `false` or `null`; a `require_signature_image` other than those; a `message` that is not text or is over 65,535 bytes as stored, in `errors`; a value JSON can't hold, such as broken characters from a form (`Invalid input.`); or the request refused as **Estimate assignment cost** refuses it, or, for its signers' steps, a `null` `method` or a `virtual` signer without an `id`, as **Create assignment** does.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 403:** The free workspace exceeds its signer limit (`FreePlanSignerLimit`), the workspace is on no active paid plan or contract, or the plan lacks a verification or notification method sent, embedded signing, or automatic reminders (`PlanRestricted`), or an OAuth app's token lacks `documents:write` (`InsufficientScope`); also a deactivated membership (`InactiveWorkspaceMember`), a role, or the workspace's deletion pending.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            },
            "code": {
              "type": "string",
              "enum": [
                "PlanRestricted",
                "FreePlanSignerLimit",
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The document is not in the workspace or is filed under a team the member does not reach on their own (scheduling takes its member's own reach, regardless of the app's; once scheduled, a send goes at its time whatever changes in teams since), or a signer named is not a contact of it.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### List scheduled sends

**Endpoint:** `GET /accounts/{accountId}/scheduled-sends`

The workspace's scheduled sends, assignments and envelopes, newest first, whatever their status; one with a document of a team the member does not see is left out. Paged: 20 per page by default; the `X-Pagination-Total-Count`, `X-Pagination-Page-Count`, `X-Pagination-Current-Page` and `X-Pagination-Per-Page` headers describe the full list. An OAuth app needs `documents:write` here, not only `documents:read`: a failed send's `failure_reason` can say the workspace's balance ran out or a member left, which an app learns only from a request it can make.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "page",
    "in": "query",
    "description": "Page number.",
    "schema": {
      "type": "integer",
      "minimum": 1
    }
  },
  {
    "name": "per-page",
    "in": "query",
    "description": "Records per page: 20 by default, at most 50; a larger value answers 50 a page.",
    "schema": {
      "type": "integer",
      "default": 20,
      "maximum": 50,
      "minimum": 1
    }
  },
  {
    "name": "document_id",
    "in": "query",
    "description": "Only the sends of this document.",
    "required": false,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The workspace's scheduled sends

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "type": "array",
              "items": {
                "$ref": "#/components/schemas/ScheduledSend"
              }
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** `document_id` not text.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:read` or `documents:write` (`InsufficientScope`): listing takes both. Also a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace; a `read_only` member lists them.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The workspace does not exist.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Schedule an envelope

**Endpoint:** `POST /accounts/{accountId}/scheduled-sends`

Keeps a **Create envelope** request and makes it at `send_at`, as the member who scheduled it, through the same checks and charges as **Create envelope** then. Nothing is created, sent or charged now, and nothing changes for its documents: each can still be sent at once, and the scheduled send then fails when it goes. One of several moves to another team only with the others (moving everything its team holds), not alone. A document takes one pending scheduled send at a time, counting one being sent. The request is checked now as **Estimate envelope cost** checks it (`403 PlanRestricted` without the Envelopes feature, or automatic reminders for a `reminder` sent, `403 FreePlanSignerLimit` above the free workspace’s signer limit, `400` with `errors` on the same fields); the balance is checked when it is sent. A job checks every five minutes and makes the sends that are due; a send held back by the free plan's daily signer email limit, and a failed one, go as for **Schedule an assignment** (`pending` with `next_attempt_at`; or `failed` with the reason, nothing charged, the member who scheduled it e-mailed, or the workspace's active owners if that member has left). An `Idempotency-Key` is not read here: each call keeps one send. An assignment is scheduled on its document (**Schedule an assignment**). Only an active paid plan or a contract schedules, as for **Schedule an assignment**.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Full request body contract:**

```json
{
  "required": true,
  "content": {
    "application/json": {
      "schema": {
        "description": "A **Create envelope** body plus `send_at`; each document's `expires_at` at least two hours after `send_at`.",
        "allOf": [
          {
            "$ref": "#/components/schemas/EnvelopeCreateRequest"
          },
          {
            "required": [
              "send_at"
            ],
            "properties": {
              "send_at": {
                "description": "When to send: ISO 8601 with its offset (none means UTC), or a Unix time. From one hour to 90 days ahead.",
                "oneOf": [
                  {
                    "type": "string",
                    "format": "date-time"
                  },
                  {
                    "type": "integer"
                  }
                ]
              }
            },
            "type": "object"
          }
        ]
      }
    }
  }
}
```

**HTTP 200:** The scheduled send

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/ScheduledSend"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** `send_at` missing, unreadable, less than an hour or more than 90 days ahead; a document's `expires_at` less than two hours after it; a document already assigned or in a scheduled send pending or being sent; a value JSON can't hold, such as broken characters from a form (`Invalid input.`); or the request refused as **Estimate envelope cost** refuses it, in `errors`.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 403:** The workspace is on no active paid plan or contract, its plan lacks the Envelopes feature, or a signer's method or embedded signing the plan lacks (`PlanRestricted`); a free workspace exceeds its signer limit (`FreePlanSignerLimit`); or an OAuth app's token lacks `documents:write` (`InsufficientScope`). Also a member deactivated in the workspace (`InactiveWorkspaceMember`), a role, a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            },
            "code": {
              "type": "string",
              "enum": [
                "PlanRestricted",
                "FreePlanSignerLimit",
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The workspace does not exist, or a document is filed under a team the member does not reach on their own though the app does: scheduling takes its member's own reach, regardless of the app's. Once scheduled, a send goes at its time whatever changes in teams since.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Cancel a scheduled send

**Endpoint:** `PUT /accounts/{accountId}/scheduled-sends/{scheduledSendId}/cancel`

Cancels a `pending` scheduled send; nothing is sent or charged. A send already being sent, sent, failed or cancelled answers `409`.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "scheduledSendId",
    "in": "path",
    "description": "The scheduled send ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The cancelled scheduled send

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/ScheduledSend"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 403:** An OAuth app's token lacks `documents:write` (`InsufficientScope`). Also a `read_only` member, a member deactivated in the workspace (`InactiveWorkspaceMember`), a workspace scheduled for deletion, or an OAuth token of another workspace.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "code": {
              "type": "string",
              "enum": [
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The workspace does not exist, or the scheduled send is not the workspace's or has a document of a team the member does not see.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 409:** Only a `pending` scheduled send can be cancelled.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Send a scheduled send now

**Endpoint:** `PUT /accounts/{accountId}/scheduled-sends/{scheduledSendId}/send`

Makes a `pending` scheduled send's request now rather than at `send_at`: as **Create assignment** or **Create envelope** would make it then, as the member who scheduled it, with the same checks and charges. A refusal answers as that route would answer the member who scheduled it: no documents or credits left, a signer removed, the document already sent, the plan without Envelopes, a `max_total_credits` below the cost now (`409` `CreditCeilingExceeded`), the free plan's daily signer email limit with no room now (`429` `FreePlanEmailLimit`, with `Retry-After`) or too small for the invitations (`429` `FreePlanEmailLimitExceeded`), that member gone from the workspace (`400`) or the workspace's deletion pending (`403`); the send then stays `pending`, to go at `send_at` unless cancelled, and no one is e-mailed. A send already being sent, sent, failed or cancelled answers `409`.

**HTTP parameters:**

```json
[
  {
    "name": "accountId",
    "in": "path",
    "description": "Workspace account ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  },
  {
    "name": "scheduledSendId",
    "in": "path",
    "description": "The scheduled send ID.",
    "required": true,
    "schema": {
      "type": "string"
    }
  }
]
```

**Request body:** none.

**HTTP 200:** The scheduled send, `sent`, with the assignment or envelope it created

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/Envelope"
        },
        {
          "properties": {
            "data": {
              "$ref": "#/components/schemas/ScheduledSend"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 400:** The request refused as **Create assignment** or **Create envelope** refuses it, or the member who scheduled it has left the workspace. The send stays `pending`.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 403:** The workspace's plan lacks a feature the request uses (`PlanRestricted`), the free workspace exceeds its signer limit (`FreePlanSignerLimit`), or an OAuth app's token lacks `documents:write` (`InsufficientScope`); also a deactivated membership (`InactiveWorkspaceMember`), a role, or the workspace's deletion pending. The send stays `pending`.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            },
            "code": {
              "type": "string",
              "enum": [
                "PlanRestricted",
                "FreePlanSignerLimit",
                "InsufficientScope",
                "InactiveWorkspaceMember"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 404:** The workspace does not exist, or the scheduled send is not the workspace's or has a document of a team the member does not see; or the document an assignment sends no longer exists (`Document not found.`), and the send stays `pending`.

```json
{
  "application/json": {
    "schema": {
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        }
      ]
    }
  }
}
```

**HTTP 409:** Only a `pending` scheduled send can be sent now; or the request's `max_total_credits` is below what it costs now (`CreditCeilingExceeded`, nothing charged), and the send stays `pending`.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "code": {
              "description": "Only for the ceiling.",
              "type": "string",
              "enum": [
                "CreditCeilingExceeded"
              ]
            },
            "total_credits": {
              "description": "With `CreditCeilingExceeded`: what the request costs now.",
              "type": "number"
            },
            "max_total_credits": {
              "description": "With `CreditCeilingExceeded`: the ceiling it was scheduled with.",
              "type": "number"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 429:** The free plan's daily signer email limit has no room for its invitations now (`FreePlanEmailLimit`; `Retry-After` gives the seconds until it has), or they are more than the whole daily limit (`FreePlanEmailLimitExceeded`). Nothing is charged and the send stays `pending`.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            },
            "code": {
              "type": "string",
              "enum": [
                "FreePlanEmailLimit",
                "FreePlanEmailLimitExceeded"
              ]
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 503:** On the free plan, the daily signer email limit could not be checked just now. Nothing is charged and the send stays `pending`; try again in a moment.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 401:** Missing or invalid credentials.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

**HTTP 500:** Unexpected server error.

```json
{
  "application/json": {
    "schema": {
      "type": "object",
      "allOf": [
        {
          "$ref": "#/components/schemas/ErrorEnvelope"
        },
        {
          "properties": {
            "status": {
              "type": "integer"
            },
            "message": {
              "type": "string"
            }
          },
          "type": "object"
        }
      ]
    }
  }
}
```

### Signing refusals and invitation delivery

Signing refusals may carry `SignatureMissing` or `InitialsMissing` when a required image was not saved with **Signer → Upload Signature**, or `SignerDataUnconfirmed`, `DigitalCertificateRequired`, `EmailVerificationRequired`, `WhatsappVerificationRequired`, `IdentityVerificationRequired`, `TermsNotAccepted`, `SignatureImageInvalid` or `SignatureImageBlank`. Confirm data, complete the signer's own verification/consent, or use the hosted certificate flow as appropriate. Never substitute workspace credentials for a signer code.

**Document → Send Public Token** resends the existing signing invitation; it does not renew its link or verification code. It accepts only email and a pending signer whose turn has come, before the deadline. An HTTP 200 confirms acceptance, not delivery. It is limited to once every two minutes per signer; envelope documents share that interval. A failed delivery may still count. Do not blindly replay an uncertain send.

Document **List** and **Search** accept **Envelope ID** inside their filters, sent unchanged as the `envelope_id` query parameter.
