> EPMCDMETST-83410. Approved by Nitika Saini on 2026-12-24 (workflow SDLC-CM).

## Functional Requirements (FR) — traced to Acceptance Criteria

**FR-1 (AC-01)** — Confirm order when plant exists and requested quantity is valid and in stock  
- The system shall allow an operator to confirm an order for an existing plant when the requested quantity is positive and does not exceed available stock.  
- Expected outcome: order is confirmed successfully.

**FR-2 (AC-01)** — Reduce stock only after successful order confirmation  
- The system shall reduce the plant stock quantity only after an order has been confirmed successfully.  
- Expected outcome: stock decreases by the ordered quantity (e.g., 10 → 7 for quantity 3).

**FR-3 (AC-01)** — Generate and store Markdown receipt for every successful order  
- The system shall generate a Markdown receipt for every successful order.  
- The system shall store the receipt under `data/receipts/`.

**FR-4 (AC-02)** — Reject order when requested quantity exceeds available stock  
- The system shall reject an attempted order confirmation when the requested quantity exceeds the plant’s available stock.  
- Expected outcome: order is rejected.

**FR-5 (AC-02)** — Invalid orders have no side effects (no stock change, no receipt)  
- The system shall not reduce stock for a rejected order.  
- The system shall not generate a receipt for a rejected order.  
- The system shall not store any receipt file under `data/receipts/` for a rejected order.

**FR-6 (AC-01, AC-02)** — Validate “each requested quantity” per order line  
- The system shall validate each requested quantity in an order (per line item): it must be positive and must not exceed available stock for that plant.  
- If any line item is invalid, the order confirmation shall be rejected and must have no side effects (as in FR-5).

**Default proposal for “each requested quantity” (order lines):**  
- **Default order model:** an order contains **one or more line items**, each line item = `{plantId, quantity}`.  
- **Default confirmation rule:** order confirmation is **all-or-nothing**; if any line fails validation (non-positive or exceeds stock), reject the entire order with no stock reductions and no receipt generation.

---

## Non-Functional Requirements (NFR)

**NFR-1** — Receipt storage location constraint  
- Successful order receipts must be stored under the filesystem path `data/receipts/` as Markdown.

**NFR-2** — Technology constraint  
- Implementation must be in **Node.js**.

**NFR-3** — Scope constraint  
- Out of scope: plant management features, search, ratings. Only the minimum needed to make plants exist for ordering is allowed.

---

## Valid Test Scenarios (explicitly supported by story)

| ID | Title | Condition/Behavior | Expected Result | Traces to |
|---|---|---|---|---|
| TS-01 | Confirm order succeeds when stock sufficient | Plant exists with stock 10; operator confirms order quantity 3 | Order confirmed; stock becomes 7; Markdown receipt generated and stored under `data/receipts/` | AC-01 |
| TS-02 | Confirm order rejected when quantity exceeds stock | Plant exists with stock 2; operator attempts order quantity 3 | Order rejected; stock remains 2; no receipt generated; no receipt file stored under `data/receipts/` | AC-02 |

---

## Clean Architecture Outline (Node.js) — minimal to satisfy story

**Domain layer**
- **Entities**
  - `Plant { id, name?, stockQuantity }` (only fields required for ordering/stock validation)
  - `Order { id, createdAt, lines: [OrderLine] }`
  - `OrderLine { plantId, quantity }`
- **Domain rules**
  - Quantity validation: positive; quantity ≤ plant stock.
  - Stock decrement occurs only upon successful confirmation.

**Application layer (use cases)**
- `ConfirmOrderUseCase`
  - Input: `{ lines: [{ plantId, quantity }] }`
  - Steps:
    1. Load plants for all plantIds.
    2. Validate each line quantity (positive and ≤ stock).
    3. If valid: persist stock updates; persist order (if needed); generate Markdown receipt; stash receipt file under `data/receipts/`.
    4. If invalid: reject without side effects.

**Interface adapters**
- **Controllers/Handlers** (e.g., HTTP or CLI handler) for operator “confirm order”.
- **Presenters/DTO mapping** to return “confirmed successfully” vs “rejected”.

**Infrastructure layer**
- **Repositories**
  - `PlantRepository` (persistence for plants/stock; minimal implementation allowed so plants can exist)
  - `OrderRepository` (optional unless needed to support receipts; not required explicitly beyond confirmation outcome)
- **Receipt Writer**
  - `ReceiptService` to generate Markdown content.
  - `ReceiptStorage` to write files into `data/receipts/`.

---

## Assumptions (explicitly implied / necessary defaults, without adding new scope)

1. An “order” can contain multiple line items; validation applies per line item (“each requested quantity”).  
2. Order confirmation is atomic (all-or-nothing) to satisfy “invalid orders must not reduce stock and must not generate any receipt.”  
3. A minimal way to make plants exist (storage/seed) is permitted, but full plant management is out of scope.

---

## Risks (within provided constraints)

1. **Atomicity risk:** If stock is updated and receipt writing fails (or vice versa), side effects could partially occur; needs careful sequencing to ensure rejected/failed confirmations do not reduce stock or produce receipts.  
2. **Filesystem risk:** `data/receipts/` path availability/permissions could prevent storing receipts, impacting AC-01 compliance.  
3. **New codebase risk:** With no existing inventory/persistence, the “minimum needed to make plants exist” must be implemented carefully to avoid unintentionally expanding into plant management features.
