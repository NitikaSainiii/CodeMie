> EPMCDMETST-83410. Approved by Nitika Saini on 2026-12-24 (workflow SDLC-CM).

Open questions were resolved by the defaults in api-design.md.

EPMCDMETST-83410 — Implementation Plan (Planning / SDLC-CM)
===========================================================

## Scope summary (from story)
Implement order confirmation for plant purchases with:
- Per-line quantity validation (positive and ≤ available stock).
- Stock reduced **only** after successful confirmation.
- Successful confirmations generate a **Markdown receipt** stored under `data/receipts/`.
- Invalid orders (including quantity > stock) have **no side effects**: no stock change, no receipt generation, no receipt file.

Out of scope (explicit): plant management features, search, ratings. Only the minimum needed to make plants exist for ordering is allowed.

## Acceptance Criteria (as testable statements)
- **AC-01**: Confirming an order for an existing plant with stock 10 and quantity 3 succeeds, reduces stock to 7, generates a Markdown receipt, and stores it under `data/receipts/`.
- **AC-02**: Attempting to confirm an order where requested quantity exceeds stock (stock 2, request 3) is rejected; stock remains 2; no receipt is generated; no receipt file is stored under `data/receipts/`.

## Open questions / assumptions to confirm (minimize invention)
1. **Order interface**: Should “operator confirms an order” be exercised via a CLI entrypoint, an exported function/library API, or something else? (Story doesn’t specify UI/transport.)
2. **Receipt naming**: Any required filename format/content fields beyond “Markdown receipt” and location `data/receipts/`? (Not specified.)
3. **Plant existence**: Confirm acceptable “minimum” approach to make plants exist (e.g., in-memory repository with seeded plants for tests, or JSON file persistence). Story allows minimal but doesn’t specify persistence.

If you confirm (1)-(3), the tasks below remain valid; implementation details can be finalized accordingly.

---

Dependency-ordered task list
============================

### IMPL-01 — Initialize Node.js project scaffold (Node 24, no runtime deps)
- **Priority**: P0
- **Dependencies**: None
- **Files/paths affected**:
  - `package.json` (define `type` if needed, scripts, Node engine)
  - `README.md` (update usage/commands as needed)
  - `test/` (create folder if needed for node:test)
- **Implementation details**:
  - Configure project to run on Node.js 24.
  - Add test script using built-in `node:test` (no external test frameworks).
  - Keep runtime dependencies empty (devDependencies only if absolutely required; preference: none).
- **Acceptance criteria covered**: Supporting task for AC-01, AC-02 (enables testing/validation)
- **Required tests**: None (scaffolding)
- **Validation commands**:
  - `node -v` (expect v24.x)
  - `npm test` (should execute even if initially no tests, or after IMPL-06)

---

### IMPL-02 — Define minimal domain models for plants and orders (lines)
- **Priority**: P0
- **Dependencies**: IMPL-01
- **Files/paths affected**: Not specified in story (new codebase). (Will be under a minimal `src/` structure unless you direct otherwise.)
- **Implementation details**:
  - Define minimal representations required to satisfy “each requested quantity” and stock tracking:
    - Plant with `id` and `stockQuantity` (only fields needed for validation/stock updates).
    - Order with one or more line items `{ plantId, quantity }`.
  - Keep models minimal; no plant management features beyond what’s needed for confirming orders.
- **Acceptance criteria covered**: AC-01, AC-02 (foundation)
- **Required tests**:
  - Unit tests for basic model invariants only if implemented (optional); main behavioral tests in IMPL-06.
- **Validation commands**:
  - `npm test`

---

### IMPL-03 — Implement plant inventory storage abstraction (minimum to make plants exist)
- **Priority**: P0
- **Dependencies**: IMPL-02
- **Files/paths affected**: Not specified in story (new files)
- **Implementation details**:
  - Implement a minimal repository/adapter to:
    - Fetch plant(s) by id for validation
    - Update stock quantity after successful confirmation
  - Ensure it supports the acceptance test setups (e.g., “Given a plant exists with stock quantity 10/2”).
  - Do not add CRUD management features beyond what’s necessary to support “plant exists” in tests/execution.
- **Acceptance criteria covered**: AC-01, AC-02
- **Required tests**:
  - Unit tests verifying repository supports: seed/create plant for test setup, read stock, update stock deterministically.
- **Validation commands**:
  - `npm test`

---

### IMPL-04 — Implement receipt generation (Markdown content) and storage under `data/receipts/`
- **Priority**: P0
- **Dependencies**: IMPL-01, IMPL-02
- **Files/paths affected**:
  - `data/receipts/` (directory path must be used per story/NFR-1)
  - New receipt generator/writer code (path not specified in story)
- **Implementation details**:
  - Generate a Markdown receipt for a successful order (content not specified; keep minimal but clearly Markdown).
  - Persist receipt as a `.md` file under `data/receipts/`.
  - Ensure receipt writing can be asserted in tests (file exists / not exists).
- **Acceptance criteria covered**: AC-01 (receipt generated + stored), AC-02 (no receipt stored on rejection)
- **Required tests**:
  - Unit test: receipt writer stores a markdown file under `data/receipts/` when invoked.
  - Unit test: receipt writer not invoked in reject path will be asserted in IMPL-06 integration tests.
- **Validation commands**:
  - `ls data/receipts` (after success-path test run should show receipt files, if tests don’t clean up)
  - `npm test`

---

### IMPL-05 — Implement Confirm Order behavior (validation, atomicity, side-effect control)
- **Priority**: P0
- **Dependencies**: IMPL-02, IMPL-03, IMPL-04
- **Files/paths affected**: Not specified in story (new code)
- **Implementation details**:
  - Implement “confirm order” use case/service that:
    - Loads all plants referenced by order lines.
    - Validates **each** line: quantity is positive and does not exceed that plant’s stock.
    - If **any** line invalid: reject the order and ensure **no side effects** (no stock update, no receipt generation/storage).
    - If all valid: reduce stock accordingly and generate/store one receipt for the successful order.
  - Sequence must preserve side-effect constraints from story (invalid orders must not reduce stock and must not generate any receipt).
- **Acceptance criteria covered**: AC-01, AC-02
- **Required tests**: Main integration tests in IMPL-06; optionally unit-test validation logic for quantity rules.
- **Validation commands**:
  - `npm test`

---

### IMPL-06 — End-to-end/integration tests for AC-01 and AC-02 using `node:test`
- **Priority**: P0
- **Dependencies**: IMPL-03, IMPL-04, IMPL-05
- **Files/paths affected**:
  - `test/**` (or equivalent test folder)
  - `data/receipts/` (tests should manage cleanup to keep runs repeatable)
- **Implementation details**:
  - **TS-01 / AC-01 test**:
    - Arrange: plant exists with stock 10.
    - Act: confirm order quantity 3.
    - Assert: confirmation succeeds; stock becomes 7; receipt file exists under `data/receipts/` and is Markdown.
  - **TS-02 / AC-02 test**:
    - Arrange: plant exists with stock 2.
    - Act: confirm order quantity 3.
    - Assert: rejected; stock remains 2; no new receipt generated; no receipt file stored under `data/receipts/`.
- **Acceptance criteria covered**: AC-01, AC-02 (full verification)
- **Required tests**:
  - Integration tests for TS-01 and TS-02 using `node:test` and built-in assertions.
- **Validation commands**:
  - `npm test`
  - Optional: `node --test` (if you prefer direct Node invocation)

---

## Coverage matrix (AC → tasks)
- **AC-01** → IMPL-02, IMPL-03, IMPL-04, IMPL-05, IMPL-06
- **AC-02** → IMPL-02, IMPL-03, IMPL-04, IMPL-05, IMPL-06

## Validation commands (overall)
- `node -v` (confirm Node 24)
- `npm test` (runs node:test suite)
- `find data/receipts -maxdepth 1 -type f` (verify receipts created only on success-path)

## Risks (within provided constraints)
1. **Atomicity/side-effects risk**: If stock update happens before validation completes (or receipt writing is triggered too early), AC-02 can be violated. Mitigation: validate all lines first; only then perform stock updates and receipt write.
2. **Filesystem risk**: `data/receipts/` may not exist or may be unwritable in some environments, causing AC-01 failure. Mitigation: ensure directory creation or clearly handle/report errors (exact behavior not specified—needs confirmation if required).
3. **Minimal “plants exist” ambiguity**: Without specified persistence/entrypoint, there’s risk of overbuilding. Mitigation: keep plant storage strictly minimal and primarily test-driven.
