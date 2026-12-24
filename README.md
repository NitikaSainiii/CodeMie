# CodeMie
CodeMie

## Plant order confirmation (EPMCDMETST-83410)

Requires Node.js 24. No runtime dependencies.

```bash
npm test
npm start   # http://127.0.0.1:3000
curl -X POST http://127.0.0.1:3000/api/orders -H "Content-Type: application/json" -d '{"lines":[{"plantId":"P001","quantity":3}]}'
```

Plants are seeded from `seed/plants.json` into `data/db.json` on first start. Receipts are written to `data/receipts/`. There is no authentication, and one server process per data directory is supported. See `docs/LEAF-001/` for requirements, plan and API design.
