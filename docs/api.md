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

## Accounts

Send the access token as `Authorization: Bearer <token>`. It lasts 15 minutes. When the API answers 401, get a new one from `/auth/refresh`, or ask the user to log in again if that also fails.

A mobile number is 10 digits without a country code. A password has at least 8 characters, with a letter and a digit. Fields that are not listed here are refused with 400.

A user looks like this. `contractorId` is `null` for everyone except contractors.

```json
{
  "id": 1,
  "role": "CITIZEN",
  "fullName": "Asha Patil",
  "phone": "9876543210",
  "contractorId": null,
  "isActive": true
}
```

| Status | Meaning for all endpoints below                        |
| ------ | ------------------------------------------------------ |
| 400    | Invalid input                                          |
| 401    | Wrong password, or a missing, invalid or expired token |
| 403    | The account is disabled or has the wrong role          |
| 429    | Too many attempts, see the `Retry-After` header        |

### POST /auth/register

Creates a citizen. Body: `fullName`, `phone`, `password`. Returns 201 with `user`, or 409 if the number is already registered. It does not log the user in.

### POST /auth/login

Body: `phone`, `password`. Returns `accessToken`, `refreshToken` and `user`.

### POST /auth/refresh

Body: `refreshToken`. Returns a new `accessToken`. The refresh token stays the same and lasts 30 days from login.

### POST /auth/logout

Body: `refreshToken`. Always returns 204. Ends the login on this device only. The app must also delete its access token, which would otherwise work until it expires.

### POST /admin/users

Admin only. Body: `role` (`OFFICER`, `CONTRACTOR` or `ADMIN`), `fullName`, `phone`, `password`, and `companyName` for a contractor. Returns 201 with `user`, or 409 if the number is already registered.

### PATCH /admin/users/:id

Admin only. Body: `isActive`, `role` (`OFFICER` or `ADMIN`), or both. Returns `user`. Returns 409 for the admin's own account, or when changing the role of a citizen or contractor.
