# LEAF-001 API Design (approved)

> **Status: approved** by Nitika Saini on 2026-12-23. Draft wording further down predates the approval.

## Implementation notes

- State is stored in a single data/db.json (replacing the separate JSON files) so stock and order change in one atomic write.
- Request bodies over 64 KiB return 413 PAYLOAD_TOO_LARGE.
- Averages are rounded to two decimals.

Story: **Jira EPMCDMETST-82106 — Implement Plant and Customer Order Management with Inventory Tracking and Receipt Generation**  
Audience: Backend/API + QA  
Last updated: 2026-12-23

> This document is a **draft** derived from the story text and explicit “working decisions”. It includes assumptions that require confirmation/approval before implementation.

---

## 1. Scope & Goals

Provide a REST API for a plant shop operator to:

- Manage plant inventory (create, read/list)
- Search plants by name/category (case-insensitive)
- Create customer orders with stock validation and stock decrement **only on success**
- Generate and persist a Markdown receipt for every successful order
- Record customer ratings per plant (1–5) and expose average rating

Out of scope (assumption pending approval):
- User accounts / authentication / roles
- Multi-item orders (each order contains exactly one plant + quantity)

---

## 2. Working Decisions / Assumptions (Pending Approval)

1. **Runtime / stack**: Node.js 24, REST over HTTP using only built-in modules (`node:http`).
2. **Persistence**: JSON file storage under `data/` (e.g., `data/plants.json`, `data/orders.json`, `data/ratings.json`).
3. **Receipts**: Markdown stored under `data/receipts/`.
4. **Testing**: `node:test` for unit tests; Playwright for API functional tests.
5. **No authentication**.
6. **Plant name uniqueness**: unique **case-insensitive** (e.g., “Rose” and “rose” conflict).
7. **Search**: case-insensitive match on name/category (substring match; confirm).
8. **Order IDs**: sequential IDs like `ORD-0001`, `ORD-0002` (sequence persisted).
9. **Order model**: one plant per order (no cart).
10. **Display defaults**: missing optional values display as `"Not Found"` (primarily presentation/UI; confirm whether API should emit `null` vs string).
11. **Git exclusions**: runtime data and receipts excluded from Git (non-API).

---

## 3. Resource Model

### 3.1 Plant
Represents an inventory item.

- Identity: `plantId` (server-generated, stable)
- Uniqueness constraint: `name` is unique **case-insensitively** (pending approval)

### 3.2 Order
Represents a purchase of one plant and quantity.

- Identity: `orderId` formatted `ORD-0001` (pending approval)
- Stock is decremented only when order creation succeeds.

### 3.3 Rating
Represents an individual customer rating for a plant (1..5).

- Stored as append-only records associated with a `plantId`.

---

## 4. API Conventions

### 4.1 Base URL
- `/api`

### 4.2 Content Types
- Requests with bodies: `Content-Type: application/json`
- Responses: `application/json` (except receipt download if added later; not required by story)

### 4.3 Idempotency
- No explicit idempotency keys in this draft (pending requirement).  
  `POST /orders` is **not** idempotent by default.

### 4.4 Timestamps
- ISO-8601 UTC strings (e.g., `2026-12-23T12:34:56.789Z`)

---

## 5. Standard Error Model

All error responses use:

```json
{
  "error": {
    "code": "STRING_CODE",
    "message": "Human readable summary",
    "details": [
      { "field": "fieldName", "issue": "what went wrong" }
    ],
    "requestId": "optional-correlation-id"
  }
}
```

- `details` is optional; present for validation errors.
- `requestId` is optional (if server generates; pending implementation decision).

### Common error codes
- `VALIDATION_ERROR` (400)
- `NOT_FOUND` (404)
- `CONFLICT` (409)
- `INSUFFICIENT_STOCK` (409)
- `UNSUPPORTED_MEDIA_TYPE` (415)
- `INTERNAL_ERROR` (500)

---

## 6. Schemas (JSON shapes + validation)

### 6.1 Plant

#### PlantCreateRequest
```json
{
  "name": "Monstera",
  "category": "Indoor",
  "priceCents": 2599,
  "stockQuantity": 12,
  "description": "Optional"
}
```

Validation:
- `name`: required, string, trimmed length 1..120
- `category`: required, string, trimmed length 1..80
- `priceCents`: required, integer, min 0, max 9_999_999
- `stockQuantity`: required, integer, min 0, max 1_000_000
- `description`: optional, string, length 1..5000 (if provided)

Uniqueness:
- `name` must be unique case-insensitively (pending approval). Conflict => 409.

#### PlantResponse
```json
{
  "plantId": "pl_01HXYZ...",
  "name": "Monstera",
  "category": "Indoor",
  "priceCents": 2599,
  "stockQuantity": 12,
  "description": "Optional",
  "ratingSummary": {
    "average": 4.5,
    "count": 2
  },
  "createdAt": "2026-12-23T12:34:56.789Z",
  "updatedAt": "2026-12-23T12:34:56.789Z"
}
```

Notes:
- `description` may be `null` or omitted when absent (pending approval vs `"Not Found"` string).
- `ratingSummary`:
  - if no ratings: either omit, or return `{ "average": null, "count": 0 }` (pending approval; story mentions displaying “No ratings yet” which is typically a UI concern).

### 6.2 Order

#### OrderCreateRequest
```json
{
  "plantId": "pl_01HXYZ...",
  "quantity": 2
}
```

Validation:
- `plantId`: required, string (format opaque)
- `quantity`: required, integer, min 1, max 1_000_000

Business rules:
- Plant must exist => 404 if not.
- Must have `stockQuantity >= quantity` at time of confirmation => 409 `INSUFFICIENT_STOCK`.
- On success: decrement stock, persist order, generate receipt.

#### OrderResponse
```json
{
  "orderId": "ORD-0001",
  "plantId": "pl_01HXYZ...",
  "quantity": 2,
  "unitPriceCents": 2599,
  "totalPriceCents": 5198,
  "status": "CONFIRMED",
  "receipt": {
    "path": "data/receipts/ORD-0001.md"
  },
  "createdAt": "2026-12-23T12:45:00.000Z"
}
```

Constraints:
- `orderId` sequential format `ORD-\d{4,}` (pending approval)
- `status` enum: `CONFIRMED` (only status needed per story; future-proofing)

### 6.3 Rating

#### RatingCreateRequest
```json
{
  "rating": 5
}
```

Validation:
- `rating`: required, integer, min 1, max 5

#### RatingCreateResponse
```json
{
  "plantId": "pl_01HXYZ...",
  "rating": 5,
  "createdAt": "2026-12-23T13:00:00.000Z"
}
```

---

## 7. Endpoints

### 7.1 Health (optional, but useful for tests)
#### GET `/api/health`
- 200:
```json
{ "status": "ok" }
```

---

## 7.2 Plant Management

### POST `/api/plants`
Create a new plant.

Request:
- Headers: `Content-Type: application/json`
- Body: `PlantCreateRequest`

Responses:
- 201 Created: `PlantResponse`
- 400 `VALIDATION_ERROR`
- 409 `CONFLICT` if name duplicate (case-insensitive; pending approval)
- 415 `UNSUPPORTED_MEDIA_TYPE` if not JSON

---

### GET `/api/plants/{plantId}`
Get one plant by ID.

Responses:
- 200: `PlantResponse`
- 404 `NOT_FOUND`

---

### GET `/api/plants`
List/search plants.

Query params (all optional):
- `name`: string; case-insensitive match (pending: substring vs exact)
- `category`: string; case-insensitive match (pending: substring vs exact)
- `limit`: integer 1..200 (default 50)
- `offset`: integer min 0 (default 0)

Response 200:
```json
{
  "items": [ /* PlantResponse[] */ ],
  "page": { "limit": 50, "offset": 0, "total": 123 }
}
```

Notes:
- `total` requires counting; if too expensive with file persistence, may be omitted (pending approval).

Errors:
- 400 `VALIDATION_ERROR` (e.g., invalid limit/offset)

---

## 7.3 Order Management

### POST `/api/orders`
Create and confirm an order.

Request:
- Headers: `Content-Type: application/json`
- Body: `OrderCreateRequest`

Atomicity requirement (from story):
- If invalid (validation fails, plant missing, insufficient stock, internal error), then:
  - **Do not decrement stock**
  - **Do not generate receipt**
  - **Do not persist order** (assumption; aligns with “successful order” wording)

Responses:
- 201 Created: `OrderResponse`
- 400 `VALIDATION_ERROR`
- 404 `NOT_FOUND` (plant not found)
- 409 `INSUFFICIENT_STOCK`
- 415 `UNSUPPORTED_MEDIA_TYPE`
- 500 `INTERNAL_ERROR` (and must not partially apply changes)

---

### GET `/api/orders/{orderId}` (optional; useful for verification/testing)
Fetch an order.

Responses:
- 200: `OrderResponse`
- 404 `NOT_FOUND`

> Pending approval: This endpoint is not explicitly required, but helps validate receipt paths and order creation in tests.

---

## 7.4 Receipt Generation

Receipt is generated as a side effect of successful `POST /api/orders`.

Receipt format (Markdown) — minimum required fields:
- Order ID
- Date/time
- Plant name/category (optional but useful)
- Quantity
- Unit price
- Total price

Example (`data/receipts/ORD-0001.md`):
```md
# Purchase Receipt

- Order ID: ORD-0001
- Date: 2026-12-23T12:45:00.000Z

## Item
- Plant: Monstera (Indoor)
- Quantity: 2
- Unit Price: 2599 cents
- Total: 5198 cents
```

> Pending approval: Whether an API endpoint is needed to download receipts. Not required by story; storage under `data/receipts/` is required.

---

## 7.5 Customer Ratings

### POST `/api/plants/{plantId}/ratings`
Create a rating for a plant.

Request:
- Headers: `Content-Type: application/json`
- Body: `RatingCreateRequest`

Responses:
- 201 Created: `RatingCreateResponse`
- 400 `VALIDATION_ERROR`
- 404 `NOT_FOUND` (plant not found)

---

### GET `/api/plants/{plantId}/ratings/summary`
Return rating summary for display.

Response 200:
```json
{
  "plantId": "pl_01HXYZ...",
  "average": 4.5,
  "count": 2
}
```

If no ratings:
- 200:
```json
{
  "plantId": "pl_01HXYZ...",
  "average": null,
  "count": 0
}
```

> Story says display “No ratings yet”. API returns `count: 0` to enable that display.

Errors:
- 404 `NOT_FOUND` (plant not found)

---

## 8. Status Code Matrix (Key Scenarios)

### Plant create
- Duplicate name (case-insensitive): **409 CONFLICT**, `code=CONFLICT`
- Invalid payload: **400**, `code=VALIDATION_ERROR`

### Order create
- Plant missing: **404**, `code=NOT_FOUND`
- Quantity invalid (<=0): **400**, `code=VALIDATION_ERROR`
- Insufficient stock: **409**, `code=INSUFFICIENT_STOCK`
- Any failure: **no stock decrement**, **no receipt**, **no order persisted**

### Rating create
- Rating outside 1..5: **400**, `code=VALIDATION_ERROR`

---

## 9. Persistence & Consistency Notes (Non-normative, pending approval)

Given JSON-file persistence, updates that must be atomic in effect (order create) should:
- Read plant record
- Validate stock
- Write updated plant stock
- Write order record
- Write receipt file  
…and ensure failures do not leave partial state (e.g., via temp files + rename strategy). This is implementation guidance, not part of the contract.

---

## 10. Open Questions (Require Human Approval)

1. **Plant name uniqueness**: confirm case-insensitive uniqueness and normalization rules (trim? collapse spaces?).
2. **Search semantics**: substring vs exact match for `name` and `category`.
3. **Order ID sequencing**: confirm `ORD-0001` format and persistence across restarts.
4. **API representation for missing optionals**: `null/omitted` vs `"Not Found"` string.
5. **Need for receipt retrieval endpoint**: do we need `GET /api/orders/{id}/receipt` or file-only is sufficient?
6. **Pagination total**: should `GET /plants` return `total`, given file store overhead?

---

## 11. Approval Gate

This API design is **DRAFT** and **NOT APPROVED**.  
Please confirm/approve the open questions (Section 10) and the assumptions (Section 2). After explicit approval, this document can be treated as the contract for implementation and test planning.
