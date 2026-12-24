> EPMCDMETST-83410. Approved by Nitika Saini on 2026-12-24 (workflow SDLC-CM).

API Design — EPMCDMETST-83410 (Design-phase, SDLC-CM)
=====================================================

## Scope & assumptions (approved inputs + proposed defaults)
Implements *only* “confirm plant orders with stock validation + generate/stash Markdown receipt”, per story AC-01/AC-02, with these defaults you provided:
- Transport: HTTP JSON API using `node:http`
- Endpoint: `POST /api/orders`
- Request shape: `{ "lines": [{ "plantId": "...", "quantity": N }] }`
- Behavior: **all-or-nothing** (atomic): any invalid line rejects entire order
- Receipt: stored at `data/receipts/ORD-0001.md` (incrementing), containing order id, timestamp, and lines with plant id, plant name, quantity
- Plants: loaded from a JSON data file seeded at first start; **no plant management endpoints**
- No auth; server binds to `127.0.0.1`

Out of scope: any other endpoints/features (plant CRUD, search, ratings, etc.).

---

## Base URL / binding
- Server listens on `http://127.0.0.1:{port}` (port defined by runtime/config; not part of API contract).
- Content-Type: `application/json; charset=utf-8`

---

## Resource model
### Plant (read-only, internal)
Loaded from a seed JSON file on first start. Used for validation and for receipt enrichment.
- `id` (string, stable identifier)
- `name` (string, for receipt line display)
- `stockQuantity` (integer, >= 0)

### Order (created)
Represents a confirmed purchase with receipt persisted to disk.
- `orderId` (string, format `ORD-\d{4}` e.g., `ORD-0001`)
- `createdAt` (RFC3339 timestamp)
- `lines[]` (array of order lines with plant details and quantity)

---

## Endpoint summary
| Method | Path | Purpose |
|---|---|---|
| POST | `/api/orders` | Validate an order against plant existence + stock; if valid, decrement stock and write a Markdown receipt |

---

## POST /api/orders
Create/confirm an order.

### Request
**Headers**
- `Content-Type: application/json` (required)

**Body schema**
```json
{
  "lines": [
    { "plantId": "string", "quantity": 1 }
  ]
}
```

**Validation rules (reject before side effects)**
1. Body must be valid JSON object.
2. `lines`:
   - required
   - type: array
   - `minItems: 1`
3. Each line:
   - `plantId` required, type string, `minLength: 1`, `maxLength: 64`
   - `quantity` required, type number **and must be an integer**
     - `minimum: 1`
     - `maximum: 100000` (hard safety bound to prevent abuse; can be adjusted if you provide a different bound)
4. **Duplicate `plantId` lines are not allowed** (explicitly rejected).  
   - Rationale: avoids ambiguity; keeps “each requested quantity” per plant unambiguous for validation and receipt.  
   - Error: `400` with a field error pointing at the duplicate(s).
5. Plant referential checks:
   - Every `plantId` must exist in the loaded plant catalog; unknown plant => reject.
6. Stock checks:
   - For each line, `quantity` must be `<=` that plant’s `stockQuantity`; otherwise reject.

**No-side-effect guarantee on rejection**
- On any `4xx` response: **no stock changes** and **no receipt file** is created.

### Success response
**Status:** `201 Created`

**Response body**
```json
{
  "orderId": "ORD-0001",
  "createdAt": "2026-12-24T12:34:56.789Z",
  "lines": [
    {
      "plantId": "P001",
      "plantName": "Snake Plant",
      "quantity": 3
    }
  ],
  "receiptPath": "data/receipts/ORD-0001.md"
}
```

**Behavior on success (side effects)**
- Decrement stock for each plant line.
- Write receipt markdown file at `data/receipts/{orderId}.md`.

### Receipt content (Markdown)
Minimum required fields:
- Order id
- Timestamp
- Line items: plant id, plant name, quantity

Example:
```md
# Receipt ORD-0001
Timestamp: 2026-12-24T12:34:56.789Z

## Items
- P001 — Snake Plant — Qty: 3
- P002 — Pothos — Qty: 1
```

---

## Error model (consistent envelope)
All error responses use:
```json
{
  "error": {
    "code": "STRING_ENUM",
    "message": "Human-readable summary",
    "details": [
      { "field": "json.pointer.or.path", "reason": "explanation" }
    ]
  }
}
```

### Status codes & scenarios

#### 400 Bad Request — validation errors (client-fixable)
Returned when request JSON/schema/constraints are violated *including*:
- malformed JSON
- missing `lines`, `lines` not array, empty array
- missing `plantId`/`quantity`
- `quantity` not an integer (e.g., `1.5`, `"3"`, `null`)
- `quantity <= 0`
- duplicate `plantId` lines

Example (duplicate plantId):
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request",
    "details": [
      { "field": "lines[1].plantId", "reason": "duplicate plantId 'P001' not allowed" }
    ]
  }
}
```

Example (non-integer quantity):
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request",
    "details": [
      { "field": "lines[0].quantity", "reason": "must be an integer" }
    ]
  }
}
```

#### 404 Not Found — unknown plantId
If any referenced `plantId` does not exist in the plant catalog.
```json
{
  "error": {
    "code": "PLANT_NOT_FOUND",
    "message": "Unknown plantId in order lines",
    "details": [
      { "field": "lines[0].plantId", "reason": "plantId 'P999' does not exist" }
    ]
  }
}
```

#### 409 Conflict — insufficient stock
If any line quantity exceeds available stock.
```json
{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Requested quantity exceeds available stock",
    "details": [
      { "field": "lines[0].quantity", "reason": "requested 3 exceeds stock 2 for plantId 'P001'" }
    ]
  }
}
```

#### 500 Internal Server Error — persistence/receipt write failure
Used only when the server fails to complete a *valid* order due to internal issues (e.g., file write fails).

```json
{
  "error": {
    "code": "INTERNAL_ERROR",
    "message": "Unable to confirm order due to an internal error",
    "details": []
  }
}
```

No stack traces or filesystem paths beyond the documented `receiptPath` on success.

---

## Atomicity & failure handling (stock update + receipt file)
**All-or-nothing guarantee (AC-02):**
- If any validation fails: no stock decrement; no receipt file.

**When a file write fails (receipt persistence error):**
- The operation is treated as failed and responds `500`.
- **Atomicity requirement:** stock must not be left decremented if the receipt is not successfully written.
  - Contract requirement: server must either (a) write receipt first then commit stock change, or (b) apply stock change but reliably roll back on receipt write failure, or (c) use a temp receipt + rename pattern and only finalize stock after receipt is durable.
- Client-visible outcome on `500`: no order is confirmed; client may retry (see idempotency note).

---

## Idempotency
No idempotency mechanism is provided in this design (no idempotency keys, no dedupe endpoint). Therefore:
- A client retry after a network failure may create a second order **if** the first actually succeeded.
- However, because of the atomicity rule above, if the server returns `500` due to receipt write failure, it **must not** have applied stock changes or created a receipt; a retry is safe with respect to inventory/receipts.

(If you want idempotency keys, that would be an additional feature and is intentionally not added here.)

---

## Validation order (to enforce “no side effects on invalid”)
For `POST /api/orders`, server must validate in this order:
1. Parse JSON
2. Validate schema/types/required fields (`lines`, `plantId`, integer `quantity`)
3. Check duplicate `plantId`
4. Check plant existence for all lines
5. Check stock sufficiency for all lines
6. Only then perform side effects (receipt write + stock decrement) as one atomic unit
