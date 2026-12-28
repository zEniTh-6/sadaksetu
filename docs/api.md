# API

Requests and responses are JSON. Errors look like this:

```json
{ "error": { "message": "Not found" } }
```

Outside production, unexpected errors also include a `stack` field.

## GET /health

No login needed. If the database has not answered after 3 seconds, it counts as down.

| Status | Body                                  |
| ------ | ------------------------------------- |
| 200    | `{ "ok": true, "database": "up" }`    |
| 503    | `{ "ok": false, "database": "down" }` |
