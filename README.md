# CodeMie

Plant and customer order management with inventory tracking and Markdown receipts (Jira EPMCDMETST-82106).

## Run

Requires Node.js 20 or later. There are no dependencies to install.

```bash
npm start   # http://127.0.0.1:3000
npm test
```

`PORT`, `HOST` and `DATA_DIR` can be set as environment variables. The API has no authentication, so it listens on `127.0.0.1` by default.

## API

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/plants` | Add a plant: `name`, `category`, `priceCents`, `stockQuantity`, optional `description` |
| GET | `/api/plants?name=&category=&limit=&offset=` | Search plants (case-insensitive, partial match) |
| GET | `/api/plants/{plantId}` | Plant detail with rating summary |
| POST | `/api/orders` | Order a plant: `plantId`, `quantity` |
| GET | `/api/orders/{orderId}` | Order detail |
| POST | `/api/plants/{plantId}/ratings` | Add a rating from 1 to 5 |
| GET | `/api/plants/{plantId}/ratings/summary` | Average rating, or "No ratings yet" |

```bash
curl -X POST http://127.0.0.1:3000/api/plants -H "Content-Type: application/json" \
  -d '{"name":"Monstera","category":"Indoor","priceCents":2599,"stockQuantity":12}'
```

## Data

State is kept in `data/db.json`, and each successful order writes `data/receipts/ORD-0001.md`. Both are excluded from Git. Run one server process per data directory.

Design notes: [implementation plan](docs/LEAF-001/impl-plan.md), [API design](docs/LEAF-001/api-design.md).
