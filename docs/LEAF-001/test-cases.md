# LEAF-001 Test Cases (EPMCDMETST-82106)

> **Status: approved** by Nitika Saini on 2026-12-23. Drafted by the Automation assistant.

## Feature: Plant management, search, ordering, receipts, and ratings

### Background
Given the Plant Shop API is running
And the data store is empty

---

### Scenario 1: Add a plant successfully
**Acceptance criteria:** FR1  
Given I submit a plant via `POST /api/plants` with:
| name | category | priceCents | stockQuantity | description |
| Aloe Vera | Succulent | 1299 | 10 | Easy care |
Then the response status should be 201
And the response body should include a generated `plantId`
And the plant fields should match the submitted values

---

### Scenario Outline 2: Reject invalid plant payloads (validation)
**Acceptance criteria:** FR1; Contract errors (400 VALIDATION_ERROR)  
When I submit a plant via `POST /api/plants` with payload `<payload>`
Then the response status should be 400
And the error code should be `VALIDATION_ERROR`

Examples:
| payload |
| {} |
| {"name":"","category":"Succulent","priceCents":1299,"stockQuantity":10} |
| {"name":"Aloe","category":"","priceCents":1299,"stockQuantity":10} |
| {"name":"Aloe","category":"Succulent","priceCents":-1,"stockQuantity":10} |
| {"name":"Aloe","category":"Succulent","priceCents":1299,"stockQuantity":-5} |
| {"name":"Aloe","category":"Succulent","priceCents":"1299","stockQuantity":10} |

---

### Scenario 3: Prevent duplicate plant names (case-insensitive)
**Acceptance criteria:** FR1; Contract errors (409 CONFLICT)  
Given a plant exists with name "Rose"
When I submit a plant via `POST /api/plants` with name "rOsE" and valid other fields
Then the response status should be 409
And the error code should be `CONFLICT`

---

### Scenario 4: Get plant by id returns "Not Found" for missing description
**Acceptance criteria:** FR1; Assumption A7  
Given I created a plant with no description
When I request it via `GET /api/plants/{id}`
Then the response status should be 200
And the `description` field should equal "Not Found"

---

### Scenario 5: Search plants by name (case-insensitive substring)
**Acceptance criteria:** FR2; Contract search behavior; Assumption A3  
Given the following plants exist:
| name | category |
| Snake Plant | Indoor |
| Spider Plant | Indoor |
| Rose | Outdoor |
When I call `GET /api/plants` with name filter "plaNT"
Then the response status should be 200
And the results should include "Snake Plant" and "Spider Plant"
And the results should not include "Rose"

---

### Scenario 6: Search plants by category (case-insensitive substring)
**Acceptance criteria:** FR2; Assumption A3  
Given the following plants exist:
| name | category |
| Basil | Herb |
| Mint | HERBS |
| Cactus | Desert |
When I call `GET /api/plants` with category filter "herb"
Then the response status should be 200
And the results should include "Basil" and "Mint"
And the results should not include "Cactus"

---

### Scenario 7: Create an order successfully reduces stock only after success
**Acceptance criteria:** FR3; “reduce stock only after successful order”  
Given a plant exists with stockQuantity 5
When I submit an order via `POST /api/orders` for quantity 2 for that plant
Then the response status should be 201
And the response body should include an `orderId`
And the plant stockQuantity should become 3

---

### Scenario 8: Order fails with insufficient stock and does not change stock or create receipt
**Acceptance criteria:** FR3, FR4; Expected outcome; Contract errors (409 INSUFFICIENT_STOCK)  
Given a plant exists with stockQuantity 1
When I submit an order via `POST /api/orders` for quantity 2 for that plant
Then the response status should be 409
And the error code should be `INSUFFICIENT_STOCK`
And the plant stockQuantity should remain 1
And no receipt should be generated for this failed order

---

### Scenario Outline 9: Order validation errors do not change stock or generate receipt
**Acceptance criteria:** FR3, FR4; Expected outcome; Contract errors (400 VALIDATION_ERROR)  
Given a plant exists with stockQuantity 5
When I submit an order via `POST /api/orders` with payload `<payload>`
Then the response status should be 400
And the error code should be `VALIDATION_ERROR`
And the plant stockQuantity should remain 5
And no receipt should be generated for this failed order

Examples:
| payload |
| {} |
| {"plantId":"<validPlantId>","quantity":0} |
| {"plantId":"<validPlantId>","quantity":-1} |
| {"plantId":"<validPlantId>","quantity":"2"} |

---

### Scenario 10: Unknown plantId returns NOT_FOUND and does not generate receipt
**Acceptance criteria:** FR3, FR4; Contract errors (404 NOT_FOUND)  
When I submit an order via `POST /api/orders` with plantId "unknown" and quantity 1
Then the response status should be 404
And the error code should be `NOT_FOUND`
And no receipt should be generated

---

### Scenario 11: Successful order generates a Markdown receipt stored under data/receipts
**Acceptance criteria:** FR4; Assumption A6  
Given a plant exists named "Aloe Vera" with priceCents 1299 and stockQuantity 10
When I submit an order via `POST /api/orders` for quantity 2 for that plant
Then the response status should be 201
And a receipt Markdown file should be created under `data/receipts/`
And the receipt content should include:
- the `orderId`
- plant name "Aloe Vera"
- quantity 2
- unit price 1299
- total price 2598

---

### Scenario 12: Ratings summary shows "No ratings yet" when unrated; average otherwise
**Acceptance criteria:** FR5; Contract summary behavior  
Given a plant exists
When I request `GET /api/plants/{id}/ratings/summary`
Then the response status should be 200
And the summary should be:
| average | count | display |
| null | 0 | No ratings yet |
When I submit a rating via `POST /api/plants/{id}/ratings` with value 5
And I submit a rating via `POST /api/plants/{id}/ratings` with value 3
Then each rating response status should be 201
When I request `GET /api/plants/{id}/ratings/summary`
Then the response status should be 200
And `count` should be 2
And `average` should be 4.0

---

## Acceptance Criteria → Scenario mapping
- **FR1 Plant Management**: Scenarios 1–4 (create, validation, duplicate, description default)
- **FR2 Plant Search**: Scenarios 5–6
- **FR3 Order Management**: Scenarios 7–10 (success stock decrement, insufficient stock, validation, unknown id)
- **FR4 Receipt Generation**: Scenarios 8–11 (only on success; stored under `data/receipts/`; includes order details)
- **FR5 Customer Ratings**: Scenario 12

