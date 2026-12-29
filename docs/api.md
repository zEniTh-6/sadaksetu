# API

Requests and responses are JSON, except where noted. Errors look like this:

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

## Issues

These need an access token. A citizen gets 404 for an issue they may not read, the same as for one that does not exist. `:id` is the issue id. Contractors have no access yet.

### POST /issues

Citizen only. Sent as `multipart/form-data`:

| Field                      | Required | Notes                                                      |
| -------------------------- | -------- | ---------------------------------------------------------- |
| `photo`                    | yes      | JPEG or PNG, checked by content, 5 MB at most              |
| `description`              | yes      | 1000 characters at most                                    |
| `lat`, `lng`               | yes      | Where the pothole is                                       |
| `client_request_id`        | yes      | UUID. Use the same one when retrying the same report.      |
| `device_lat`, `device_lng` | no       | Where the phone is, both or neither                        |
| `device_accuracy_m`        | no       | Accuracy the phone reports                                 |
| `captured_at`              | no       | When the photo was taken, like `2027-01-04T10:15:00+05:30` |
| `device_time`              | no       | The phone's clock when sending                             |

Returns 201 with `issue`, or 200 with the issue saved earlier if this citizen already used the `client_request_id`.

```json
{
  "id": 1,
  "status": "REPORTED",
  "description": "Deep pothole near the bus stand",
  "latitude": 16.8524,
  "longitude": 74.5815,
  "supportCount": 0,
  "closure": null,
  "photoUrl": "/issues/1/photo",
  "thumbnailUrl": "/issues/1/thumbnail",
  "createdAt": "2027-01-04T04:45:10.000Z",
  "timeline": [
    {
      "status": "REPORTED",
      "reason": null,
      "changedAt": "2027-01-04T04:45:10.000Z"
    }
  ]
}
```

For a rejected issue or a duplicate, `closure` holds `type` (`REJECTED` or `DUPLICATE`), `reason` and `closedAt`, and `status` stays as it was.

Refused with 400 for invalid fields, a photo that is damaged or not a JPEG or PNG, or a place outside the city. 413 means that the photo is too large and 429 that the citizen has sent too many reports in the last hour.

### GET /issues/nearby?lat=&lng=

Citizen only. Returns `issues`: active issues within 50 m, closest first, each with `id`, `distanceM`, `status`, `thumbnailUrl` and `createdAt`.

### GET /issues/mine

Citizen only. Returns `issues`, newest first, without `timeline`.

### GET /issues/:id

The reporter, an Officer or an Admin. Returns `issue`. Officers and Admins also get `reporter`, `photo` (times and phone location) and the open `flags`.

### GET /issues/:id/photo

The reporter, an Officer or an Admin. Returns the photo as it was sent. Image requests need the `Authorization` header too.

### GET /issues/:id/thumbnail

A small JPEG. Same access as the photo, and any citizen can also open it while the issue is active.

### POST /issues/:id/support

Citizen only, no body. Returns `supportCount`, with 201 the first time and 200 when repeated. Returns 409 for the citizen's own issue and 404 for one that is no longer active.
