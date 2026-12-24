# Test cases: EPMCDMETST-83410

Drafted by the CodeMie Automation assistant, approved by Nitika Saini on 2026-12-24. Stock has no read endpoint, so it is verified through follow-up orders.

```gherkin
Feature: Confirm plant orders with stock validation and receipt persistence
  Background:
    Given the API is running
    And plant "P001" exists with name "Snake Plant" and stockQuantity 10
    And plant "P002" exists with name "Pothos" and stockQuantity 2
    And the receipts directory "data/receipts" is accessible for verification

  # AC-01
  Scenario: SC-1 Successful single-line order reduces stock and stores receipt
    When I POST "/api/orders" with JSON:
      """
      { "lines": [ { "plantId": "P001", "quantity": 3 } ] }
      """
    Then the response status should be 201
    And the response body should contain "orderId" matching "ORD-\\d{4}"
    And the response body "lines" should include:
      | plantId | plantName    | quantity |
      | P001    | Snake Plant  | 3        |
    And the response body should contain "receiptPath" under "data/receipts/"
    And a markdown receipt file should exist at the returned "receiptPath"
    And the receipt content should include:
      | text                   |
      | "# Receipt"            |
      | "P001"                 |
      | "Snake Plant"          |
      | "Qty: 3"               |
    And a follow-up order of quantity 8 for plant "P001" should be rejected due to insufficient stock

  # AC-02
  Scenario: SC-2 Order exceeding stock is rejected with no receipt and no stock decrement
    When I POST "/api/orders" with JSON:
      """
      { "lines": [ { "plantId": "P002", "quantity": 3 } ] }
      """
    Then the response status should be 409
    And the response body error code should be "INSUFFICIENT_STOCK"
    And no new receipt file should be created under "data/receipts/"
    And a follow-up order for plant "P002" with quantity 2 should succeed

  Scenario: SC-3 Quantity boundary: minimum quantity 1 is accepted
    When I POST "/api/orders" with JSON:
      """
      { "lines": [ { "plantId": "P002", "quantity": 1 } ] }
      """
    Then the response status should be 201
    And a markdown receipt file should exist at the returned "receiptPath"
    And a follow-up order for plant "P002" with quantity 2 should be rejected due to insufficient stock

  Scenario: SC-4 Quantity boundary: maximum quantity 100000 is rejected by stock (not validation) when stock is lower
    When I POST "/api/orders" with JSON:
      """
      { "lines": [ { "plantId": "P001", "quantity": 100000 } ] }
      """
    Then the response status should be 409
    And the response body error code should be "INSUFFICIENT_STOCK"
    And no new receipt file should be created under "data/receipts/"

  Scenario: SC-5 Validation: quantity must be an integer (reject decimal)
    When I POST "/api/orders" with JSON:
      """
      { "lines": [ { "plantId": "P001", "quantity": 1.5 } ] }
      """
    Then the response status should be 400
    And the response body error code should be "VALIDATION_ERROR"
    And no new receipt file should be created under "data/receipts/"

  Scenario: SC-6 Validation: quantity must be >= 1 (reject 0)
    When I POST "/api/orders" with JSON:
      """
      { "lines": [ { "plantId": "P001", "quantity": 0 } ] }
      """
    Then the response status should be 400
    And the response body error code should be "VALIDATION_ERROR"
    And no new receipt file should be created under "data/receipts/"

  Scenario: SC-7 Validation: duplicate plantId lines are rejected atomically
    When I POST "/api/orders" with JSON:
      """
      { "lines": [
          { "plantId": "P001", "quantity": 1 },
          { "plantId": "P001", "quantity": 1 }
        ] }
      """
    Then the response status should be 400
    And the response body error code should be "VALIDATION_ERROR"
    And no new receipt file should be created under "data/receipts/"
    And a follow-up order for plant "P001" with quantity 10 should still succeed

  Scenario: SC-8 Unknown plantId is rejected with no receipt and no stock impact
    When I POST "/api/orders" with JSON:
      """
      { "lines": [ { "plantId": "P999", "quantity": 1 } ] }
      """
    Then the response status should be 404
    And the response body error code should be "PLANT_NOT_FOUND"
    And no new receipt file should be created under "data/receipts/"
    And a follow-up order for plant "P001" with quantity 10 should still succeed

  Scenario: SC-9 Validation: lines is required and must have at least 1 item
    When I POST "/api/orders" with JSON:
      """
      { "lines": [] }
      """
    Then the response status should be 400
    And the response body error code should be "VALIDATION_ERROR"
    And no new receipt file should be created under "data/receipts/"
```
