# LEAF-001 Implementation Plan — EPMCDMETST-82106

> **Status: approved** by Nitika Saini on 2026-12-23. Draft wording further down predates the approval.

## Implementation notes

- State is stored in a single data/db.json (replacing the separate JSON files) so stock and order change in one atomic write.
- Request bodies over 64 KiB return 413 PAYLOAD_TOO_LARGE.
- Averages are rounded to two decimals.

Implement Plant and Customer Order Management with Inventory Tracking and Receipt Generation

## Reconciliation (takes precedence where the two drafts differ)

- api-design.md is the contract: routes under /api, field name stockQuantity, rating summary { average, count }.
- Search is a case-insensitive substring match.
- A missing description is stored as absent and returned as "Not Found".
- Unrated plants return average null, count 0 and the text "No ratings yet".
- Money is stored in integer cents and receipts show cents.
- No dependencies at runtime; Playwright is a dev dependency on the automation_testing branch only.

## Scope
Build a Node.js 24 REST API (built-in `node:http` only) to:
- Manage plant inventory (CRUD-lite: add + list/search + rate)
- Search plants by name/category (case-insensitive)
- Create orders for plants with stock validation and stock decrement on success only
- Generate and persist Markdown receipts for successful orders under `data/receipts/`
- Persist runtime state in JSON under `data/`
- Provide tests: `node:test` (unit) + Playwright (API-level functional)

## Assumptions Pending Approval
A1. No user accounts/authentication.
A2. Plant names must be unique case-insensitively (e.g., “Rose” == “rose”).
A3. Order IDs are sequential and formatted `ORD-0001`, `ORD-0002`, …
A4. Missing optional values display as `"Not Found"` (e.g., description).
A5. Runtime data and receipts are excluded from Git (via `.gitignore`).
A6. One order contains exactly one plant and a quantity.
A7. Ratings belong to a plant; multiple ratings allowed; average is computed from all ratings.

## Proposed API (for implementation + tests)
(Exact endpoints can be adjusted during implementation; tests will follow this contract.)
- `POST /plants` → add plant
- `GET /plants?name=...&category=...` → list/search plants
- `POST /plants/:plantId/ratings` → add rating (1–5)
- `GET /plants/:plantId` → plant detail including rating summary
- `POST /orders` → create order (plantId + qty), returns order + receipt path
- `GET /orders/:orderId` → order detail (optional, for verification)

## Data Model (JSON persistence under `data/`)
- `data/plants.json`: array of plants
  - fields: `id`, `name`, `category`, `priceCents`, `stockQty`, `description?`, `ratings[]`
- `data/orders.json`: array of orders
  - fields: `id` (ORD-xxxx), `plantId`, `quantity`, `unitPriceCents`, `totalCents`, `createdAt`, `receiptFile`
- `data/counters.json`: `{ "nextOrderNumber": 1, "nextPlantId": 1 }` (or equivalent)
- Receipts: `data/receipts/ORD-0001.md` etc.

## Critical Path
1) Define storage + atomic update strategy → 2) implement plants + search → 3) implement orders with stock safety → 4) receipt generation → 5) ratings → 6) functional tests.

---

## Task List (dependency-ordered)

### T01 — Project skeleton + scripts
**Goal/Summary:** Create runnable Node REST service scaffold and test harness placeholders.  
**Dependencies:** None  
**Files/Paths Impacted:**
- `package.json`
- `src/server.js` (or `src/index.js`)
- `src/router.js` (optional)
- `test/` (folder)
**Acceptance Criteria:**
- `npm test` runs `node --test` suite (even if minimal at first).
- `npm start` starts HTTP server and responds `200` on `/health`.
**Tests:**
- Unit: `test/health.test.js` using `node:test` + `fetch` (Node 24 global fetch).
**Blockers/Risks:**
- None.

### T02 — Git hygiene for runtime data (pending A5)
**Goal/Summary:** Ensure runtime JSON and receipt output are not committed.  
**Dependencies:** T01  
**Files/Paths Impacted:**
- `.gitignore`
- `data/.gitkeep` (optional to keep folder in repo)
**Acceptance Criteria:**
- `data/*.json` and `data/receipts/*.md` are ignored.
- Repo can run with empty `data/` directory (created on demand or pre-created).
**Tests:** N/A (reviewable via file presence)  
**Blockers/Risks:**
- Requires approval of A5.

### T03 — Persistence utilities (read/write JSON + basic locking strategy)
**Goal/Summary:** Implement safe JSON persistence helpers for `plants`, `orders`, `counters` with “no partial updates” behavior.  
**Dependencies:** T01  
**Files/Paths Impacted:**
- `src/storage/jsonStore.js`
- `src/storage/paths.js`
**Acceptance Criteria:**
- Read returns default structures when files missing.
- Writes are atomic (write temp then rename) OR equivalent strategy.
- Concurrent order requests do not corrupt files (single-process mutex is acceptable).
**Tests:**
- Unit: `test/storage.test.js` verifying defaults + atomic write behavior.
**Blockers/Risks:**
- Node-only environment; need a minimal in-process mutex to serialize writes.

### T04 — Domain validation utilities
**Goal/Summary:** Centralize validation for plant payloads, search params, ratings, and order payloads.  
**Dependencies:** T01  
**Files/Paths Impacted:**
- `src/domain/validate.js`
- `src/domain/errors.js`
**Acceptance Criteria:**
- Invalid inputs yield consistent error objects with HTTP status mapping (e.g., 400, 404, 409).
**Tests:**
- Unit: `test/validate.test.js` covering edge cases (negative stock, price, invalid rating, missing required fields).
**Blockers/Risks:**
- Must confirm how to represent “Not Found” display (A4) vs omitting fields in API.

### T05 — Plant creation endpoint (duplicate-name prevention; pending A2)
**Goal/Summary:** Add `POST /plants` to create plants; enforce case-insensitive unique name.  
**Dependencies:** T03, T04  
**Files/Paths Impacted:**
- `src/routes/plants.js`
- `src/services/plantsService.js`
- `src/server.js` / `src/router.js`
- `data/plants.json` (runtime)
**Acceptance Criteria:**
- Creating a plant persists it and returns created plant with `id`.
- Duplicate name (case-insensitive) returns `409 Conflict` and does not modify storage.
- Required fields: name, category, priceCents, stockQty.
- Optional description stored; if absent, returned as `"Not Found"` only if A4 is approved (otherwise omit or null—must align with approval).
**Tests:**
- Unit: `test/plants.create.test.js` (service-level)
- API (Playwright later): create + duplicate rejection
**Blockers/Risks:**
- Requires approval of A2 and A4 display semantics.

### T06 — Plant search/list endpoint (case-insensitive)
**Goal/Summary:** Implement `GET /plants?name=&category=` filtering by name/category case-insensitively.  
**Dependencies:** T03, T04, T05  
**Files/Paths Impacted:**
- `src/routes/plants.js`
- `src/services/plantsService.js`
**Acceptance Criteria:**
- Returns all plants when no filters.
- Filters by partial match or exact match must be defined (BLOCKER: confirm). Proposed: substring match for name/category.
- Case-insensitive matching.
**Tests:**
- Unit: `test/plants.search.test.js`
**Blockers/Risks:**
- Matching rule (substring vs exact) is unspecified; needs confirmation.

### T07 — Plant detail endpoint with rating summary
**Goal/Summary:** Implement `GET /plants/:plantId` returning plant including rating average or “No ratings yet”.  
**Dependencies:** T03, T04, T05  
**Files/Paths Impacted:**
- `src/routes/plants.js`
- `src/services/plantsService.js`
**Acceptance Criteria:**
- If ratings exist: include `averageRating` (number) and `ratingsCount`.
- If no ratings: include `averageRatingDisplay: "No ratings yet"` (or equivalent field—BLOCKER: exact response contract to confirm).
- 404 if plant not found.
**Tests:**
- Unit: `test/plants.detail.test.js`
**Blockers/Risks:**
- API response shape for “No ratings yet” needs to be defined.

### T08 — Ratings endpoint (1–5) and persistence
**Goal/Summary:** Implement `POST /plants/:plantId/ratings` to add a rating (1–5) and update stored ratings.  
**Dependencies:** T03, T04, T07  
**Files/Paths Impacted:**
- `src/routes/ratings.js` (or within `plants.js`)
- `src/services/ratingsService.js` (or within `plantsService.js`)
- `data/plants.json` (runtime)
**Acceptance Criteria:**
- Accepts integer 1–5 only; otherwise 400.
- Persists rating; subsequent `GET /plants/:plantId` reflects updated average/count.
**Tests:**
- Unit: `test/ratings.test.js`
**Blockers/Risks:**
- None.

### T09 — Order ID generator and counter persistence (pending A3)
**Goal/Summary:** Generate sequential `ORD-0001` IDs and persist counter.  
**Dependencies:** T03  
**Files/Paths Impacted:**
- `src/services/orderId.js`
- `data/counters.json` (runtime)
**Acceptance Criteria:**
- First order is `ORD-0001`; increments by 1 with zero-padding width 4 (or configurable).
- Counter persistence survives restart.
**Tests:**
- Unit: `test/orderId.test.js`
**Blockers/Risks:**
- Requires approval of A3 format and sequencing guarantees.

### T10 — Order creation endpoint with stock validation and atomic stock decrement
**Goal/Summary:** Implement `POST /orders` to create an order for a plant + quantity; validate stock; decrement stock only on success.  
**Dependencies:** T03, T04, T05, T09  
**Files/Paths Impacted:**
- `src/routes/orders.js`
- `src/services/ordersService.js`
- `data/plants.json`, `data/orders.json`, `data/counters.json` (runtime)
**Acceptance Criteria:**
- Reject if plant not found (404).
- Reject if quantity <= 0 or not integer (400).
- Reject if insufficient stock (409 or 400—must be consistent; propose 409).
- On success: create order record and decrement plant stock in the same critical section (serialized via mutex).
- **Expected outcome:** failed validations do not change stock and do not create order record.
**Tests:**
- Unit: `test/orders.create.test.js`:
  - insufficient stock does not change stored stock
  - success decrements stock exactly
  - order persisted with correct totals
**Blockers/Risks:**
- Must ensure atomic multi-file update; prefer single “transaction” function that writes all affected files under one lock.

### T11 — Receipt generation (Markdown) for successful orders only
**Goal/Summary:** Generate a Markdown receipt per successful order under `data/receipts/`.  
**Dependencies:** T10  
**Files/Paths Impacted:**
- `src/services/receiptService.js`
- `data/receipts/` (runtime)
**Acceptance Criteria:**
- Receipt is created only after order is validated and persisted.
- Receipt filename matches order id (e.g., `ORD-0001.md`).
- Receipt content includes: order id, timestamp, plant name/category, quantity, unit price, total (in cents or formatted dollars—BLOCKER).
- Failed order creates no receipt.
**Tests:**
- Unit: `test/receipt.test.js` (verify content includes required fields)
- Integration-ish unit: order success results in receipt file existence; order failure does not.
**Blockers/Risks:**
- Currency formatting requirement not specified; confirm whether cents-only is acceptable.

### T12 — End-to-end API functional tests (Playwright)
**Goal/Summary:** Validate functional requirements via HTTP against running server.  
**Dependencies:** T05, T06, T08, T10, T11  
**Files/Paths Impacted:**
- `playwright.config.*`
- `tests/api/*.spec.js` (or `e2e/*.spec.js`)
- `package.json` scripts for `npm run test:e2e`
**Acceptance Criteria:**
- Test flow:
  1. Create plant
  2. Search plant by name/category (case-insensitive)
  3. Create valid order → stock reduced and receipt exists
  4. Attempt invalid order (exceeds stock) → stock unchanged and no receipt
  5. Add ratings; verify average changes; verify “No ratings yet” for unrated plant
- Tests are hermetic: clean `data/` before run (handled in test setup).
**Tests:**
- Playwright API tests using `request.newContext()`
**Blockers/Risks:**
- Need decision on test-time cleanup strategy (delete `data/` or use temp dir).

### T13 — Documentation (minimal)
**Goal/Summary:** Update README with run/test instructions and API examples.  
**Dependencies:** T12  
**Files/Paths Impacted:**
- `README.md`
**Acceptance Criteria:**
- README includes:
  - how to start server
  - endpoints and sample requests
  - how to run unit + e2e tests
  - note about `data/` persistence and ignored files (if A5 approved)
**Tests:** N/A  
**Blockers/Risks:** None.

---

## Open Questions / Approvals Needed
1. (A2) Confirm duplicate plant name rule is case-insensitive uniqueness.
2. Search matching: substring vs exact for name/category.
3. (A3) Confirm sequential order IDs and exact format `ORD-0001`.
4. (A4) Confirm optional “Not Found” display rule and where it applies (API vs UI only).
5. Receipt formatting: cents-only vs human currency formatting; required fields.
6. HTTP status codes for insufficient stock and duplicates (proposed: 409).

## Completion Definition
- All functional requirements implemented.
- Unit tests pass (`node --test`).
- Playwright API tests pass and verify: invalid orders do not decrement stock and do not generate receipts.
- Data persistence works across restarts; runtime artifacts ignored by Git (if approved).
