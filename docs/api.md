# API

Requests and responses are JSON, except where noted. Errors look like this:

```json
{ "error": { "message": "Not found" } }
```

Errors that an app has to tell apart also have a `code`:

| Code                 | Status | Meaning                                                                              |
| -------------------- | ------ | ------------------------------------------------------------------------------------ |
| `OUTSIDE_CITY`       | 400    | The place of the report is outside the city                                          |
| `PHOTO_INVALID`      | 400    | The photo is missing, damaged or not a JPEG or PNG                                   |
| `PHOTO_TOO_LARGE`    | 413    | The photo is over the size limit                                                     |
| `TOO_MANY_REPORTS`   | 429    | The citizen has sent too many reports in the last hour                               |
| `ISSUE_CHANGED`      | 409    | The job or the visit that this belongs to has ended. Sending it again does not help. |
| `ISSUE_CLOSED`       | 409    | The issue was closed or repaired, so it cannot be supported any more                 |
| `ACCOUNT_DISABLED`   | 403    | The account is disabled. What waits on the phone is kept.                            |
| `SUGGESTION_CHANGED` | 409    | The suggested priority is no longer the one the Officer saw                          |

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

Creates a citizen. Body: `fullName`, `phone`, `password` and `privacyNoticeVersion`, the version of the privacy notice that the person agreed to (now `2027-01`). Its version and the time are stored. Returns 201 with `user`, or 409 if the number is already registered. It does not log the user in.

### POST /auth/login

Body: `phone`, `password`. Returns `accessToken`, `refreshToken` and `user`.

### POST /auth/refresh

Body: `refreshToken`. Returns a new `accessToken` and `user`. The refresh token stays the same and lasts 30 days from login.

### POST /auth/logout

Body: `refreshToken`. Always returns 204. Ends the login on this device only. The app must also delete its access token, which would otherwise work until it expires.

### GET /admin/users

Admin only. Returns `staff`: Officers and Admins with `id`, `role`, `fullName`, `phone`, `isActive` and `openJobs`.

### POST /admin/users

Admin only. Body: `role` (`OFFICER` or `ADMIN`), `fullName`, `phone` and `password`. Contractors have their own endpoint below. Returns 201 with `user`, or 409 if the number is already registered.

### PATCH /admin/users/:id

Admin only. Body: `isActive`, `role` (`OFFICER` or `ADMIN`), or both. Returns `user`. Returns 409 for the admin's own account, when changing the role of a citizen or contractor, when disabling a contractor here, or when no active Admin would remain. Disabling ends all sessions at once.

### POST /admin/users/:id/reset-password

Admin only. Returns `temporaryPassword` once and ends all sessions of the person at once. Returns 409 for the own account. The other Admins are notified if the person is an Admin.

### POST /admin/users/:id/hand-over

Admin only. Body: `officerId` and `reason`. Gives all open jobs of the person to another active Officer. Returns `jobs`, the number of them, or 409 if there are none.

### /admin/contractors

Admin only. A contractor is a company with one account.

- `GET` returns `contractors`, each with `id`, `companyName`, `contactPhone`, `isActive`, `openJobs` and `account` (`id`, `fullName`, `phone`).
- `POST` creates the company and its account. Body: `companyName`, `fullName`, `phone`, `password` and optional `contactPhone`. Returns 201 with `contractor`, or 409 if the number is already registered.
- `PATCH /admin/contractors/:id` changes `companyName`, `contactPhone` or `isActive`. Setting `isActive` to `false` also ends the login. Returns 409 while the company has open jobs.
- `POST /admin/contractors/:id/reset-password` returns `temporaryPassword` once and ends all sessions at once.
- `GET /admin/contractors/:id/sessions` returns `sessions`, each with `id`, `startedAt`, `lastUsedAt` and `endsAt`.
- `POST /admin/contractors/:id/sessions/end-all` ends all at once. `/sessions/:sessionId/end` ends one, whose access token can still work for up to 15 minutes. Both return the remaining `sessions`.

### /admin/calendar

Admin only. The days without road work.

- `GET` returns `periods`, each with `id`, `name`, `type`, `firstDay`, `lastDay` and `appliesToHigh`.
- `POST`, and `PUT /admin/calendar/:id`, take the same fields without `id`. `type` is `HOLIDAY` or `RESTRICTED`, days look like `2027-01-26`, and `appliesToHigh` is only for `RESTRICTED`.
- `DELETE /admin/calendar/:id` returns 204.

Deadlines that are already set do not move. A paused one uses the changed calendar when it is resumed.

## Issues

These need an access token. A citizen gets 404 for an issue they may not read, the same as for one that does not exist. `:id` is the issue id. Contractors have no access yet.

### POST /issues

Citizen only. Sent as `multipart/form-data`:

| Field                      | Required         | Notes                                                                     |
| -------------------------- | ---------------- | ------------------------------------------------------------------------- |
| `photo`                    | yes              | JPEG or PNG, checked by content, 5 MB at most                             |
| `description`              | yes              | 1000 characters at most. Can be left out if there is a `recording`.       |
| `recording`                | no               | WAV with one channel and 16 bits, checked by content, 60 seconds at most  |
| `voice_language`           | with a recording | `mr`, `hi`, `en` or `OTHER`                                               |
| `lat`, `lng`               | yes              | Where the pothole is, rounded to 6 decimals                               |
| `client_request_id`        | yes              | UUID. Use the same one when retrying the same report.                     |
| `device_lat`, `device_lng` | no               | Where the phone is, both or neither                                       |
| `device_accuracy_m`        | no               | Accuracy the phone reports                                                |
| `captured_at`              | no               | When the photo was taken, like `2027-01-04T10:15:00+05:30`                |
| `device_time`              | no               | The phone's clock when sending. Both times must be between 1970 and 2100. |

Returns 201 with `issue`, or 200 with the issue saved earlier if this citizen already used the `client_request_id`.

```json
{
  "id": 1,
  "reference": "SMKC-000001",
  "status": "REPORTED",
  "description": "Deep pothole near the bus stand",
  "latitude": 16.8524,
  "longitude": 74.5815,
  "supportCount": 0,
  "voice": null,
  "closure": null,
  "isPhotoBeingChecked": true,
  "photoDoubt": null,
  "photoUrl": "/issues/1/photo",
  "thumbnailUrl": "/issues/1/thumbnail",
  "createdAt": "2027-01-04T04:45:10.000Z",
  "lastUpdateAt": "2027-01-04T04:45:10.000Z",
  "timeline": [
    {
      "status": "REPORTED",
      "reason": null,
      "changedAt": "2027-01-04T04:45:10.000Z"
    }
  ]
}
```

`voice` is `null` without a voice message. Otherwise it has `language`, `isKept` and `textState`, which says where the description comes from: `CITIZEN`, `WAITING`, `UNCHECKED`, `NOT_TRANSCRIBED` or `OFFICER`. Without a text, `description` says "Voice message, not written out yet" or "not transcribed".

`reference` is the number to show to people. `lastUpdateAt` is the time of the last status change or closure.

For a rejected issue or a duplicate, `closure` holds `type` (`REJECTED`, `DUPLICATE` or `WITHDRAWN`), `reason` and `closedAt`, and `status` stays as it was.

`isPhotoBeingChecked` is `true` until the AI check of the photo has ended or failed for good. `photoDoubt` is there if the photo may not show a road: `reason` (`PERSON`, `SCREEN`, `INDOOR`, `DOCUMENT` or `OBJECT`) and `isConfirmed`. It is `null` again once an Officer has reviewed the report.

Refused with 400 for invalid fields, a photo that is damaged or not a JPEG or PNG, or a place outside the city. 413 means that the photo is too large and 429 that the citizen has sent too many reports in the last hour. `Retry-After` then has the seconds to wait.

### POST /issues/speech-to-text

Citizen only. Writes out a recording before the report is sent. Sent as `multipart/form-data` with `recording` and `language` (`mr`, `hi` or `en`). Returns `text`, or `null` if nothing was understood. Nothing is stored.

Returns 503 with the code `SPEECH_UNAVAILABLE` when voice is switched off or the service does not answer in time. The report can then be sent with the recording only.

### GET /issues/nearby?lat=&lng=

Citizen only. Returns `issues`: active issues within 50 m, closest first, each with `id`, `distanceM`, `latitude`, `longitude`, `status`, `isOwn`, `photoUrl` and `createdAt`. REPORTED issues are only there if they are the citizen's own. `photoUrl` is `null` if no photo may be shown.

### GET /issues/around?lat=&lng=

Citizen only. For the phone to keep. Returns `issues` within about 2 km, closest first and at most 500, each with `id`, `latitude`, `longitude`, `status`, `isOwn` and `createdAt`, and `radiusM`, the distance within which an issue can be the same problem. The same issues as in `GET /issues/nearby`.

### GET /city

No login. Returns `outline`, pairs of longitude and latitude, `marginM`, how far outside a report is still accepted, and `voice` (`maxSeconds`, `waitSeconds`), which is `null` when voice messages are switched off.

### GET /issues/mine

Citizen only. Returns `issues`, newest first, without `timeline`. `isBeingChecked` is `true` for a RESOLVED issue with an open dispute.

### GET /issues/:id

The reporter, an Officer or an Admin. Returns `issue`. Officers and Admins also get `reporter`, `photo` (times and phone location) and the open `flags`. A flag has `id`, `type`, `reason`, `raisedAt`, `confirmation` and `relatedIssueId`, which is the issue with the same photo for `PHOTO_REUSED` and the repaired issue for `RECURRING`. Only staff get these:

| Field           | Meaning                                                                                                                                                                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `aiCheck`       | `state` is `PENDING`, `FAILED` or `DONE`. `DONE` has `verdict`, `reason`, `confidence`, `model` (`name`, `version`), `checkedAt`, `confirmedAt` ("Submit anyway") and `risk` (`risk`, `level`, `count`, `size`, `confidence`), which is `null` without a pothole |
| `recording`     | `null`, or `voice` with `originalText`, `checkedBy`, `checkedAt` and `deletedAt`                                                                                                                                                                                 |
| `earlierPhotos` | Photos that the citizen replaced, each with `id`, `photoUrl` and the times                                                                                                                                                                                       |
| `recurrence`    | For an open `RECURRING` flag: `issueId`, `reference`, `resolvedAt`, `contractor`, `distanceM`, `radiusM`, `cause` (null until it is recorded) and `repairCount`, the approved repairs within `radiusM`, which may be of different potholes                       |

### POST /issues/:id/photo

The reporter only, while the issue is REPORTED and `photoDoubt` is not `null`. Replaces the photo of the report. Form: `photo`, `client_request_id`, and optionally `captured_at`, `device_time`, `device_lat`, `device_lng` and `device_accuracy_m`, as for a report. Returns `issue` with 201, or 200 if this `client_request_id` was used for it before. Returns 409 if the photo cannot be replaced any more, and 429 as for a report.

### POST /issues/:id/keep-photo

The reporter only, under the same conditions. No body. Records that the report is meant as it is ("Submit anyway"). Returns `issue`.

### POST /issues/:id/details

The reporter only. Form: `details` (1000 characters), `client_request_id`, `info_request_id` to answer a question, and optionally `photo` with `captured_at`, `device_time`, `device_lat`, `device_lng` and `device_accuracy_m`. Returns `issue` with 201, or 200 when repeated. Returns 409 if the question is answered, the time is over, the report has been decided, or details were already added to this rejection.

`GET /issues/:id` has for the reporter:

| Field                | Meaning                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------ |
| `isSiteCheckPlanned` | An Officer will look at the place                                                          |
| `questions`          | Each with `id`, `question`, `askedAt`, `answer`, `answerUntil` and `canAnswer`             |
| `rejection`          | `null`, or `addUntil`, `canAdd` and `detail` with `details`, `sentAt` and `decisionReason` |

### POST /issues/:id/withdraw

The reporter only. Body: `reason` (`WRONG_PLACE`, `SENT_BY_MISTAKE`, `ALREADY_FIXED` or `OTHER`) and optional `details` (900 characters), which `OTHER` needs. Closes the report as `WITHDRAWN` and returns `issue`. Repeating it changes nothing. Returns 409 with `ISSUE_CHANGED` after the review, and 409 if the report of someone else is linked to it.

### GET /issues/:id/recording

Officer or Admin. The voice message as WAV, with `Cache-Control: no-store`. Returns 404 when there is none or it was deleted.

### GET /issues/:id/photo

The reporter, an Officer or an Admin. Returns the photo as it was sent. Image requests need the `Authorization` header too.

### GET /issues/:id/thumbnail

A small JPEG. Same access as the photo.

### POST /issues/:id/support

Citizen only, no body. Returns `supportCount` and `issueId`, with 201 the first time and 200 when repeated. `issueId` is the main issue if this one was linked as a duplicate. Returns 409 for the citizen's own issue, 409 with `ISSUE_CLOSED` if the issue is closed or repaired, and 404 for one that was never public.

### GET /issues/:id/feedback

Citizen only. Gives 404 to everyone who was not asked when the issue was resolved. Returns `feedback`:

| Field                                              | Meaning                                                                                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `issueId`, `reference`, `reportedAt`, `verifiedAt` | The repair. `verifiedAt` is when an Admin approved it.                                                                               |
| `answerUntil`, `canAnswer`                         | `answerUntil` is `null` after a reopening                                                                                            |
| `photos`                                           | `before` and `after`, each an address below this one or `null` if the photo may not be shown                                         |
| `answer`                                           | The latest own answer with `answer`, `reason`, `sentAt` and `hasPhoto`, or `null`                                                    |
| `hasOpenDispute`                                   | The person disputed the repair, and no Admin has decided yet                                                                         |
| `nextDispute`                                      | What another `NOT_FIXED` does: `ALWAYS` opens a dispute, `IF_CHANGED` only with another reason or a new photo, `NEVER` is only saved |
| `replies`                                          | What an Admin wrote, oldest first: `type` (`REINSPECTION`, `DISMISSED`, `REOPENED`), `reason` and `sentAt`                           |

### POST /issues/:id/feedback

A form with these fields. Returns the same `feedback`, with 201 if the answer was saved and 200 if nothing changed.

| Field                                                          | Required        | Meaning                                       |
| -------------------------------------------------------------- | --------------- | --------------------------------------------- |
| `client_request_id`                                            | yes             | As for a report                               |
| `answer`                                                       | yes             | `YES_FIXED` or `NOT_FIXED`                    |
| `reason`                                                       | for `NOT_FIXED` | `STILL_THERE`, `BROKE_AGAIN` or `WRONG_PLACE` |
| `photo`, `captured_at`                                         | no              | Only for `NOT_FIXED`, and both together       |
| `device_time`, `device_lat`, `device_lng`, `device_accuracy_m` | no              | As for a report                               |

Returns 409 when the time to answer is over or the issue is no longer RESOLVED.

## Home and the map

Citizen only. The rules are in [backend-plan.md](backend-plan.md#home-and-the-map). Nothing here says who reported, checked or repaired an issue.

### GET /feed?tab=

`tab` is `near`, `ward` or `fixed`. Optional: `lat` and `lng` together, `page`, and `pageSize` (20 by default, 50 at most). Returns `issues`, `page`, `pageSize` and `total`, and for `ward` also `ward` as in `GET /me/ward`.

| Field                                    | Meaning                                                                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`, `reference`, `status`, `createdAt` | The issue                                                                                                                                              |
| `isBeingChecked`                         | RESOLVED, but with an open dispute                                                                                                                     |
| `wardNumber`                             | The ward of the place, or `null` if it is not known                                                                                                    |
| `latitude`, `longitude`, `distanceM`     | `distanceM` is `null` without `lat` and `lng`                                                                                                          |
| `resolvedAt`                             | `null` if it is not RESOLVED                                                                                                                           |
| `peopleAffected`                         | Each person once, with linked duplicates                                                                                                               |
| `photos`                                 | `before` and `after`, each an address or `null` if no photo is marked as safe                                                                          |
| `update`                                 | `at` and `type`: `REPORTED`, `ACCEPTED`, `PLANNED`, `REPAIR_STARTED`, `REPAIR_SENT`, `REOPENED`, `RESOLVED` or `CHECKED_AGAIN`. The app has the texts. |
| `isOwn`, `isSupported`, `canAnswer`      | About the citizen who asks. `canAnswer` means "Is it fixed?"                                                                                           |

### GET /feed/map?minLat=&minLng=&maxLat=&maxLng=

`show` is `active` (default), `fixed` or `mine`. Returns `pins`, at most 200, each with `id`, `latitude`, `longitude`, `status` and `isBeingChecked`, and `hasMore` if there are more in this area.

### GET /feed/issues/:id

Optional `lat` and `lng`. Returns `issue` with the same fields, and 404 if it is not public. The reporter can also open their own REPORTED issue.

### GET /feed/issues/:id/photos/:photoId

A JPEG without hidden data, never cached. Returns 404 as soon as the photo is not marked as safe any more.

### GET and PUT /me/ward

Returns `wards`, the numbers that can be chosen, and `wardNumber`, the chosen one or `null`. `wards` is empty until the ward file exists. `PUT` takes `wardNumber`.

## Officer review

Officer only. Except for the queue, the priorities and the assignments, every endpoint returns `issue` as described under `GET /officer/issues/:id`. A change that does not fit the current status gets 409.

Paginated lists take `page` (from 1) and `pageSize` (20 by default, 100 at most) and return `page`, `pageSize` and `total` next to the list.

### GET /officer/queue

Returns `issues`: REPORTED issues that are not closed, oldest first, paginated. Each has the fields of `GET /issues/mine`, the open `flags`, and `supportCount`, `distinctSupporters`, `firstSupportAt` and `lastSupportAt`. The two counts are equal, because a citizen can support an issue only once.

`reviewState` says what an Officer has to know first: `NEW`, `CHECK_WAITING`, `CHECK_DONE`, `ANSWER_WAITING`, `ANSWERED` or `NO_ANSWER`.

### GET /officer/issues/:id

The same as `GET /issues/:id` for staff, plus:

| Field                                                   | Meaning                                                                                                                                                                                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `deviceDistanceM`                                       | From the chosen place to the phone, or `null` if the phone sent no location                                                                                                                                                    |
| `possibleDuplicates`                                    | Suggested duplicates among the active issues within 50 m, the most similar first. Each has `distanceM`, `textSimilarity` (0 to 1, or `null` if not compared), `photoDifference` (0 to 64 bits, or `null`) and `isPhotoSimilar` |
| `otherNearby`                                           | The other active issues within 50 m, closest first, with the same fields                                                                                                                                                       |
| `duplicateOf`, `duplicates`                             | The id of the main issue, and the ids of the reports linked to this one                                                                                                                                                        |
| `siteChecks`                                            | Each with `reason`, `note`, `requestedBy`, `state`, `cancelReason` and `visits`                                                                                                                                                |
| `rejectionDetails`                                      | What the citizen added after a rejection, with the `decision` of an Admin                                                                                                                                                      |
| `infoRequests`                                          | Questions to the citizen, each with `question`, `answer` and times                                                                                                                                                             |
| `distinctSupporters`, `firstSupportAt`, `lastSupportAt` | As in the queue                                                                                                                                                                                                                |

`photo.id` and `photo.isPublic` say whether the photo is marked as safe to publish. The phone location and its accuracy are in `photo`. `photo.accuracyM` belongs next to `deviceDistanceM`: 80 m apart means little if the accuracy is 100 m.

### POST /officer/issues/:id/accept

No body. REPORTED becomes ACKNOWLEDGED.

### POST /officer/issues/:id/reject

Closes a REPORTED or ACKNOWLEDGED issue. An open job of a contractor ends, and the contractor is notified. Body: `reason` and optional `details` (900 characters). The citizen reads both, in English: `The photo is not clear enough: Too dark`.

`reason` is one of `NOT_A_POTHOLE`, `UNCLEAR_PHOTO`, `WRONG_LOCATION`, `NOT_CITY_ROAD`, `ALREADY_REPAIRED` and `OTHER`. `OTHER` needs `details`.

### POST /officer/issues/:id/link-duplicate

Closes a REPORTED or ACKNOWLEDGED issue as a duplicate, and ends an open job in the same way. Body: `mainIssueId` and `reason`. Its reporter and supporters become supporters of the main issue, once per person. Returns 409 if the main issue is not active, or if other reports are linked to the issue being closed.

### POST /officer/issues/:id/request-info

Body: `message` and `clientRequestId` (UUID). Sends a question to the reporter and raises `PENDING_REVIEW`. The status stays REPORTED. Returns 201, or 200 if the `clientRequestId` was already used. The reporter answers with `POST /issues/:id/details`.

### POST /officer/issues/:id/description

Confirms or corrects the text of a voice message. Body: `description`. Returns `issue`, or 409 if the citizen wrote or read the description, or if the report is closed.

### POST /officer/issues/:id/site-check

Body: `reason` (`SUSPICIOUS`, `PHOTO_UNSURE`, `HIGH_RISK`, `LARGE_JOB` or `OTHER`) and `note` (1000 characters), which `OTHER` needs. Returns 201 with the `issue`. Returns 409 if the report is not REPORTED, or already waits for a check.

### GET /officer/site-checks

The open checks, longest wait first. Returns `siteChecks`: the fields of the issue, `siteCheckId`, `reason`, `note`, `requestedAt`, `hasOwnVisit`, `isHighRisk`, `isWaitingLong` and `otherStartedAt`.

### GET /officer/site-checks/:id

Returns `siteCheck` with the same fields and `state` (`OPEN`, `FINISHED` or `CANCELLED`), `cancelReason`, `maxSitePhotos`, `visits`, and `reporterPhone`: `latitude`, `longitude`, `accuracyM` and `distanceM` to the pin, or `null`.

### POST /officer/site-checks/:id/photos and /finding

The photo as for the visit of a submitted repair. The finding is JSON: `clientRequestId`, `finding` (`CONFIRMED` or `NOT_FOUND`), `size` (`SMALL`, `MEDIUM` or `LARGE`, only and always for `CONFIRMED`) and `notes`, which `NOT_FOUND` needs. Both return 409 with `ISSUE_CHANGED` when the check has ended.

### POST /officer/issues/:id/flags/:flagId/clear

Body: `reason`. Closes the flag. Returns 404 if it is not open, and 403 for `ESCALATED`, `DISPUTED`, `REPAIR_MISMATCH` and `DAMAGE_VISIBLE`. The last two close when an Admin decides about the repair.

### POST /officer/issues/:id/flags/:flagId/confirm

Body: `reason`. Records that the flag is right. It stays open, with `confirmation` filled in. Returns 409 if it is already confirmed, or for `VALIDATION_PENDING`.

### GET /officer/priorities

Returns `issues`: ACKNOWLEDGED issues that are not closed, those without a priority first, then oldest first, paginated. `priorityNames` has the name to show for `HIGH`, `NORMAL` and `LOW`. Each issue has the fields of `GET /issues/mine`, its `priority` or `null`, and `suggestion`:

| Field               | Meaning                                                     |
| ------------------- | ----------------------------------------------------------- |
| `priority`          | `HIGH`, `NORMAL` or `LOW`                                   |
| `score`             | The sum of the points of all factors                        |
| `factors`           | Each with `type`, `value`, `points` and `maxPoints`         |
| `isWithoutAiRisk`   | There is no AI risk, so that factor has 0 points            |
| `isRaisedToMinimum` | The points gave less than the minimum near sensitive places |
| `usesPlaceholder`   | The sensitive place is made up                              |

| Factor `type`     | `value`                                                    |
| ----------------- | ---------------------------------------------------------- |
| `AI_RISK`         | 0 to 1, or `null` if not available                         |
| `SUPPORTERS`      | `people`, `newAccounts`, `counted` and `isLowDiversity`    |
| `TIME_SPREAD`     | `days`                                                     |
| `SENSITIVE_PLACE` | `name`, `type`, `distanceM` and `isPlaceholder`, or `null` |
| `RECURRING`       | `true` or `false`                                          |

How the points are calculated is in [backend-plan.md](backend-plan.md#priority).

### GET /officer/issues/:id/priority

Returns one `issue` with the same fields. Returns 404 if it is not in the list above.

### POST /officer/issues/:id/priority

Body: `priority`, `suggestedPriority` (the level the Officer saw) and `reason` (1000 characters). The reason is needed if the priority differs from the suggestion or changes one that was already set. Returns the same `issue`.

Returns 409 if the issue is not ACKNOWLEDGED, is closed or already has this priority, and 409 with the code `SUGGESTION_CHANGED` if the suggested level is now another one.

If the issue is assigned, `job` has the open job as described below. `job.suggestedDeadline` is the default deadline of the new priority. It is not applied.

### GET /officer/assignments

Returns `issues` and `priorityNames`, paginated: ACKNOWLEDGED issues with a priority, and assigned IN_PROGRESS issues. Unassigned issues come first, then jobs past their deadline, then by priority, then the oldest. Each has the fields of `GET /issues/mine`, `priority` and `job`, which is `null` or:

| Field                                     | Meaning                                                      |
| ----------------------------------------- | ------------------------------------------------------------ |
| `contractor`                              | `id`, `companyName` and `contactPhone`                       |
| `instructions`, `assignedAt`, `startedAt` | `startedAt` is when the server received the start, or `null` |
| `phoneStartedAt`                          | When the button was pressed, by the phone's clock, or `null` |
| `deadline`                                | A date such as `2027-01-26`, until the end of that day       |
| `remainingDays`, `isOverdue`, `isPaused`  | Working days after today. They stand still during a pause    |
| `isStartedLate`                           | Work started after the deadline as it is now                 |
| `suggestedDeadline`                       | After a change of the priority, or `null`                    |
| `events`                                  | Each with `type`, `at`, `deadline` and `reason`              |

### GET /officer/contractors

Returns the active `contractors` by name, with `id`, `companyName`, `contactPhone`, `openJobs` and the `figures` of their track record.

### GET /officer/contractors/:id/record and /admin/contractors/:id/record

Returns `record`: `contractor`, `months`, `minCases`, `recurrenceDays`, `figures` and the jobs behind them.

- `figures` has `onTime`, `sentBack`, `held`, `disputes`, `openJobs` and `takenAwayLate`. The first four have `total` and `isEnough`, which is false with fewer than `minCases` cases.
- `approved`: `issueId`, `reference`, `approvedAt`, `completedAt`, `deadline`, `isOnTime`, `isExtended`, `rejections`, `outcome` (`HELD`, `POOR`, `OTHER`, `UNKNOWN`, `EARLY`) and `returns`. A return has `type` (`RECURRENCE` or `DISPUTE`), `cause`, `reason`, `at`, `newReference` and `aboutId`, the id for correcting the cause.
- `open`: `issueId`, `reference`, `deadline` and `isOverdue`.
- `takenAwayLate`: `issueId`, `reference`, `deadline`, `endedAt` and `reason`.

### POST /officer/issues/:id/recurrence-cause

Records why the repair came back. Body: `cause` (`POOR_REPAIR`, `UTILITY_WORK`, `DRAINAGE`, `HEAVY_TRAFFIC`, `DIFFERENT_POTHOLE`, `NOT_KNOWN`) and `reason`, which the contractor reads. Returns 201 with the `issue`, or 409 if the report is closed or not marked as recurring, or if the cause is already recorded.

### POST /admin/causes/recurrence/:issueId and /admin/causes/dispute/:disputeId

Admin only. Adds or corrects a cause, with the same body. Returns 204.

### GET /officer/issues/:id/assignment

Returns `priorityNames` and `issue`, with the same fields as in the list and:

| Field               | Meaning                                                                                 |
| ------------------- | --------------------------------------------------------------------------------------- |
| `today`             | The date in India                                                                       |
| `defaultDeadline`   | `deadline`, `workingDays` and the `skipped` periods, or `null` before a priority is set |
| `restrictedPeriods` | Restricted periods that have not ended                                                  |
| `earlierJobs`       | Jobs that were reassigned, with `endedAt` and `endReason`                               |

`job` and each of the `earlierJobs` also have the `progressUpdates` and `submissions` of the contractor, with `isLocationMissing`. Each photo has `capturedAt`, `deviceTime`, `receivedAt`, `latitude`, `longitude` and `accuracyM`, and is served at `GET /officer/issues/:id/photos/:photoId` and `/thumbnail`. A repair that is still hidden from this Officer has only `id`, `state`, `receivedAt` and `isHidden`, see below. `pausedBy` lists `OFFICER` and `SUBMISSION`. While a repair waits, reassigning, moving the deadline and resuming it give 409.

Returns 404 for an issue that is closed, REPORTED or RESOLVED. The endpoints below return the same.

### POST /officer/issues/:id/assign

Body: `contractorId`, `deadline` and optional `instructions` (1000 characters). Returns 201. Returns 409 if the issue is not ACKNOWLEDGED, has no priority or is already assigned, or if the contractor is not active. The status stays ACKNOWLEDGED.

### POST /officer/issues/:id/reassign

The same body and `reason`. Ends the current job and starts a new one for another contractor. The status stays as it is.

### POST /officer/issues/:id/deadline

Body: `deadline` and `reason`. Moves the deadline later or earlier. Returns 409 during a pause.

### POST /officer/issues/:id/deadline/pause and /deadline/resume

Body: `reason`.

## Repair verification

Officers visit the place, and Admins decide. While a repair waits for a decision, an Officer without a site photo for it sees only its `id`, `state` and `receivedAt`, with `isHidden` set to `true`. This is the same in every endpoint. Flags about the repair are left out, and its photos give 403.

### GET /officer/visits

Returns `visits`: the repairs that wait for a decision, highest priority first and then earliest deadline. Each has the fields of `GET /issues/mine`, `priority`, `priorityName`, `deadline`, `remainingDays`, `isPaused`, `isOverdue`, `submissionId`, `submittedAt`, `ownVisit`, `waitingFor` (`VISIT` or `DECISION`), `waitingSince` and `revisitReason`, the reason if an Admin asked for another visit. `ownVisit` is `NONE`, `STARTED` (there is a photo, but no finding) or `FINISHED`. `isWaitingLong` says that it waits for a visit longer than its limit, and `otherStartedAt` when another Officer started a visit today that has no finding yet, or `null`. `route` has the limits for the location of the phone: `maxAgeMinutes` and `maxErrorM`. Visits from before the last request of an Admin do not count.

With `ASSIGNER_MAY_VERIFY=false`, the jobs this Officer assigned are left out, and the endpoints below give 403 for them.

### GET /officer/issues/:id/repairs

Returns `issue` with every submitted repair, also after the issue is RESOLVED. Returns 404 if nothing was submitted.

| Field           | Meaning                                                                                 |
| --------------- | --------------------------------------------------------------------------------------- |
| `reportPhoto`   | The original photo                                                                      |
| `flags`         | Open flags that are not about one repair                                                |
| `waiting`       | `waitingFor`, `waitingSince` and `revisitReason` as above, or `null` after the decision |
| `mayVerify`     | `false` if another Officer has to check the repair                                      |
| `maxSitePhotos` | Photos in one visit                                                                     |
| `submissions`   | The repairs, oldest first                                                               |

Each submission that is not hidden has `contractor`, `note`, `photos`, `flags`, `decidedAt`, `decisionReason`, `decidedFinding`, and for an approved one `completedAt` and `isOnTime`. Its `visits` have `officer`, `isOwn`, `finding`, `differenceReason`, `notes`, `isFarAway`, `isLocationMissing`, `flags`, `startedAt`, `finishedAt`, `revisitAskedAt`, `revisitReason` and `photos`. Flags about a visit are in that visit only, not in the `flags` of the repair. Its `decision` has `visitId` and `finding` of the latest finished visit, `isRevisitAsked` and `needsApprovalReason`.

Each photo has `id`, the three times, the location, `accuracyM`, and `distanceM` to the place of the report. `isPublic` is `null` for a photo that can never be public. The `POST` endpoints below return the same `issue`.

### POST /officer/submissions/:id/photos

Multipart, with the same fields as `POST /contractor/jobs/:issueId/progress` but without `note`. The first photo starts a visit, and more photos belong to it until the finding is saved. Returns 201, or 200 for a repeated `client_request_id`. Returns 409 if the repair is already decided or the visit has all its photos.

`revisit_id` is `waiting.revisitId` of `GET /officer/issues/:id/repairs` or `GET /officer/visits`, if there is one. Returns 409 with `ISSUE_CHANGED` if an Admin has asked for another visit since, or if the repair was decided.

### POST /officer/submissions/:id/finding

Ends the own visit for this repair. Needs a site photo first.

| Field              | Required                                                 | Meaning                                                     |
| ------------------ | -------------------------------------------------------- | ----------------------------------------------------------- |
| `clientRequestId`  | yes                                                      | UUID. Use the same one when sending the same finding again. |
| `revisitId`        | after a request of an Admin                              | As for a site photo                                         |
| `finding`          | yes                                                      | `REPAIRED`, `PARTLY_REPAIRED` or `NOT_REPAIRED`             |
| `notes`            | no                                                       | Up to 1000 characters                                       |
| `differenceReason` | if an earlier visit for this repair found something else | Why the finding differs                                     |

Returns 409 without an open visit, and 409 with `ISSUE_CHANGED` as for a site photo. Every active Admin gets one notification. `NOT_REPAIRED` also raises `REPAIR_MISMATCH`.

### POST /officer/issues/:id/photos/:photoId/publish and /unpublish

Marks a photo as safe to publish, or undoes it. `unpublish` needs a `reason`. Returns `photo` with `id` and `isPublic`. Returns 403 before the own site photo of a waiting repair, 404 for a photo of another kind, and 409 for a closed report, a rejected repair or a visit that did not find it repaired. Repeating it changes nothing.

### GET /officer/public-photos

Returns `photos`, paginated, newest first: every photo that citizens can see now, with `id`, `issueId`, `reference`, `description`, `thumbnailUrl` and `kind` (`REPORT`, `REPAIR` or `INSPECTION`).

### GET /officer/repairs-to-publish

Returns `issues`, paginated: RESOLVED issues without a public photo of the repair.

### GET /officer/reinspections

Disputed repairs that an Admin wants to have checked again, longest wait first. Returns `reinspections`: the issue with `reinspectionId`, the `reason` of the Admin, `waitingSince`, `priority`, `priorityName`, `hasOwnVisit`, `isWaitingLong` and `otherStartedAt`. Like `GET /officer/visits`, it leaves out repairs that this Officer may not visit.

### GET /officer/reinspections/:id

Returns `reinspection`: the same fields with `state` (`OPEN`, `FINISHED`, `CANCELLED`), `isOwnVerification`, `maxSitePhotos`, `reportPhoto`, `repairPhotos`, `visits` and `answers`. Each of the `answers` has `reason`, `sentAt` and `photos`, without the name of the citizen.

### POST /officer/reinspections/:id/photos and /finding

As for the visit of a submitted repair, but the finding takes only `clientRequestId`, `finding` and `notes`. The first finding ends the check. Both return 409 when it is finished or was cancelled, and a finding also without a site photo.

### GET /admin/repairs

Admin only, as all endpoints below. Returns `repairs`: those that wait for a decision, in the same order and with the same fields as `GET /officer/visits`, but with `finding` instead of `ownVisit`. `lateArrival` is there if the repair was photographed in time and received after the deadline: `takenAt`, `receivedAt` and `deadline`. `GET /admin/repairs/:issueId` and `/admin/escalations` have it too.

### GET /admin/repairs/:issueId

Returns the same `issue` as `GET /officer/issues/:id/repairs`, with nothing hidden. The photos are at `/photos/:photoId` and `/photos/:photoId/thumbnail` below this address.

### POST /admin/repairs/:issueId/approve

| Field     | Required                           | Meaning                                         |
| --------- | ---------------------------------- | ----------------------------------------------- |
| `visitId` | yes                                | `decision.visitId` of the finding that was seen |
| `reason`  | if `needsApprovalReason` is `true` | Up to 1000 characters                           |

The repair becomes APPROVED and the issue RESOLVED. The reporter, the supporters, the contractor and the Officer are notified.

This endpoint and the two below return 409 if no visit is finished, if there is a newer finding, if another visit was asked for, or if the repair is already decided. This one also returns 409 if the finding is not `REPAIRED`.

### POST /admin/repairs/:issueId/reject

Body: `visitId` and `reason`, which the contractor reads. The repair becomes REJECTED, the issue stays IN_PROGRESS, and the deadline continues. After the finding `PARTLY_REPAIRED`, the contractor is asked to finish the work and also sees the site photos.

### POST /admin/repairs/:issueId/ask-visit

Body: `visitId` and `reason`, which the Officers read. The repair waits for a visit again, and the deadline stays paused.

### GET /admin/disputes

Returns the open `disputes`, longest wait first: the issue with `openedAt`, `waitingFor` (`VISIT` or `DECISION`), `waitingSince` and `counts` (`fixed`, `notFixed`, `noResponse`, `notYet`). `GET /admin/disputes/decided?page=` returns the decided ones in pages, with `decision`, `decidedAt` and `hasLaterAnswer`.

### GET /admin/disputes/:issueId

Returns the same `issue` as `GET /admin/repairs/:issueId`, with the last `dispute`: `people` with all their answers, `decisions` with every dispute of this issue and its checks, `waiting`, `answerUntil`, `isOwnApproval`, and `latest` with `answerId` and `visitId`. If `isOwnApproval` is `true`, the first time is written to the audit log.

### POST /admin/disputes/:issueId/reopen, /reinspect and /dismiss

| Field                 | Required      | Meaning                                                                     |
| --------------------- | ------------- | --------------------------------------------------------------------------- |
| `answerId`, `visitId` | yes           | The values of `latest` that were seen. `visitId` can be `null`.             |
| `reason`              | yes           | Up to 1000 characters. Citizens read it.                                    |
| `decision`            | for `/reopen` | `SAME_CONTRACTOR` or `NEW_ASSIGNMENT`                                       |
| `cause`               | for `/reopen` | Why the repair came back, as in `POST /officer/issues/:id/recurrence-cause` |
| `causeReason`         | for `/reopen` | The reason for the cause. The contractor reads it, and citizens do not.     |

Returns 409 if there is a newer answer or finding, if the dispute is already decided, if the contractor is no longer active, or if a check is pending, except for `/reopen`, which cancels it.

### GET /admin/rejections

Rejected reports whose citizen added details, longest wait first. Returns `rejections`: the fields of the issue, `details` and `waitingSince`.

### GET /admin/rejections/:issueId

Returns `issue` with `rejectedBy`, `questions`, `siteChecks` and `detail`. 404 if nothing was added after a rejection.

### POST /admin/rejections/:issueId/undo and /keep

Body: `detailId`, which the Admin has seen, and `reason`, which the citizen reads. Returns the same `issue`, and 409 if it is already decided.

## Supervision

Admin only. The lists are read-only.

### GET /admin/overview

Returns counts. Their meaning is in `backend-plan.md` under Supervision.

- `statuses`: `REPORTED`, `ACKNOWLEDGED`, `IN_PROGRESS`, `RESOLVED` and `CLOSED`.
- `queues`: `REPORTED`, `TO_PRIORITISE`, `TO_ASSIGN`, `WAITING_VISIT` and `WAITING_RECHECK`, each with `count` and `oldest`, the time since which the oldest one waits. `decisions` and `disputes` look the same.
- `jobs`: `OPEN`, `NOT_STARTED`, `OVERDUE`, `OVERDUE_PAUSED`, `SUBMITTED` and `NO_OFFICER`. `officers` and `contractors` have the same `jobs` for each of them.

### GET /admin/issues

Query: `list` (a name from `statuses` or `queues`), `page` and `pageSize`. Returns `issues` with the fields of `GET /issues/mine`, `priorityName` and `since`, and `total`, `page` and `pageSize`.

### GET /admin/jobs

Query: `list` (a name from `jobs`, `OPEN` if empty), `officer` and `contractor` (ids). Returns `jobs`, earliest deadline first, each with the fields of `GET /issues/mine`, `jobId`, `priorityName`, `contractor`, the responsible `officer` (`id`, `fullName`, `isActive`), the deadline clock, `startedAt`, `isStartedLate` and `escalatedAt`.

### GET /admin/escalations

Returns `overdue` and `paused`, with the fields of `GET /admin/jobs`.

### GET /admin/escalations/:issueId

Returns `issue`: the same fields and `assignedBy`, `assignedAt`, `instructions`, `isOpen`, `clockEvents` and `history` (audit entries, newest first). `change` is `null` unless `ADMIN_MAY_CHANGE_JOBS` is on. It has `today`, `defaultDeadline` and `contractors`.

### POST /admin/escalations/:issueId/...

Each body has a `reason` and `seen`, what the page showed: `jobId`, `officerId`, `deadline` and `isPaused`. Returns the new `issue`. Returns 409 if the job changed or is not past its deadline.

| Address           | Also in the body                                    | Effect                                                        |
| ----------------- | --------------------------------------------------- | ------------------------------------------------------------- |
| `/request-action` |                                                     | Notifies the responsible Officer. 409 if they are not active. |
| `/interventions`  |                                                     | An audit entry only                                           |
| `/deadline`       | `deadline`, a later day                             | 403 unless `ADMIN_MAY_CHANGE_JOBS` is on, 409 during a pause  |
| `/reassign`       | `contractorId`, `deadline`, optional `instructions` | 403 unless `ADMIN_MAY_CHANGE_JOBS` is on                      |

### GET /admin/audit-log

Query, all optional: `from` and `to` (days in India, both included), `person` (account id of staff or a contractor), `citizen` (number), `role`, `action`, `issue` (id), `page` and `pageSize`. Returns `entries`, newest first, and `total`. The name of a citizen is always `null`. Nothing can change or delete an entry.

### POST /admin/audit-log/export

Body: the same filters. Returns a CSV file. Returns 409 for more than 10,000 entries.

## Contractor jobs

Contractor only. Another company's job, or one that was reassigned or closed, gives 404. No endpoint here can resolve an issue.

### GET /contractor/jobs

Returns `jobs`, the open jobs of the own company, earliest deadline first.

| Field                                                                                  | Meaning                                                                                                                                            |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `issueId`, `reference`, `status`, `description`, `reportedAt`, `latitude`, `longitude` | The issue                                                                                                                                          |
| `priority`, `priorityName`                                                             | The level and the name to show                                                                                                                     |
| `photoUrl`, `thumbnailUrl`                                                             | The photo of the report                                                                                                                            |
| `instructions`, `assignedAt`, `startedAt`                                              | The job. `startedAt` is `null` until this contractor starts.                                                                                       |
| `reopening`                                                                            | `null`, or why a disputed repair has to be done again: the `reason` of the Admin and `answers` with `reason`, `sentAt` and `photos`, without names |
| `deadline`, `remainingDays`, `isPaused`, `pausedBy`, `isOverdue`, `events`             | The deadline clock, see `job` above                                                                                                                |
| `isMultiDay`, `hasPhotoToday`                                                          | Whether daily photos are expected, and whether one arrived today                                                                                   |
| `progressUpdates`                                                                      | `id`, `workDate`, `note`, `receivedAt` and `photos`, oldest first                                                                                  |
| `submissions`                                                                          | The same, with `state` (`SUBMITTED`, `APPROVED`, `REJECTED`), `decidedAt`, `decisionReason`, `isPartlyRepaired` and `sitePhotos`                   |

`isPartlyRepaired` is `true` for a repair that was sent back to be finished. Only then `sitePhotos` has the photos of the Officer.

### GET /contractor/record

Returns the own `record` like `GET /officer/contractors/:id/record`, but without `issueId`, and a return has only `type`, `cause` and `reason`.

### GET /contractor/jobs/:issueId

Returns one `job`, and `maxRepairPhotos`. The three endpoints below return the same.

The photos are at `/photo`, `/thumbnail`, `/photos/:photoId` and `/photos/:photoId/thumbnail` below this address.

### POST /contractor/jobs/:issueId/start

Optional: `jobId`, and by the phone's clock `startedAt`, when the button was pressed, and `deviceTime`, the time of sending. The issue becomes IN_PROGRESS, and the work starts when the server receives this. Calling it again changes nothing.

With a `jobId` (here) or `job_id` (below) of an own job that has ended, the answer is 409 with `ISSUE_CHANGED` and what happened to it.

### POST /contractor/jobs/:issueId/progress

Multipart. Never changes the status. Returns 201, or 200 for a repeated `client_request_id`, where `job` is `null` if the job has ended since. Returns 409 before the start and while a repair waits.

| Field                                                          | Required | Meaning                           |
| -------------------------------------------------------------- | -------- | --------------------------------- |
| `photo`                                                        | yes      | JPEG or PNG                       |
| `client_request_id`                                            | yes      | UUID                              |
| `captured_at`                                                  | yes      | When the photo was taken          |
| `note`                                                         | no       | Up to 1000 characters             |
| `job_id`                                                       | no       | The `jobId` that the phone showed |
| `device_time`, `device_lat`, `device_lng`, `device_accuracy_m` | no       | As in `POST /issues`              |

### POST /contractor/jobs/:issueId/submissions

The same fields, but with one or more `photos` and a `captured_at` for each of them in the same order. Creates a submission that is `SUBMITTED`, pauses the deadline and notifies the Officer. The issue stays IN_PROGRESS.

## Notifications

For any role, and only the own ones.

### GET /me/notifications

Query: `show` (`all` or `unread`, `all` if empty), `page` and `pageSize`. Returns `notifications`, newest first, with `page`, `pageSize`, `total` and `unread`, the number of unread ones:

```json
{
  "id": 1,
  "issueId": 1,
  "eventType": "ISSUE_REJECTED",
  "message": "The photo is not clear enough: Too dark",
  "isRead": false,
  "lateCounts": null,
  "jobCount": null,
  "createdAt": "2027-01-04T04:45:10.000Z",
  "issue": {
    "reference": "SMKC-000001",
    "status": "REPORTED",
    "closureType": "REJECTED",
    "isOwnReport": true,
    "isOwnOpenJob": false
  }
}
```

`eventType` is `ISSUE_ACCEPTED`, `ISSUE_REJECTED`, `ISSUE_DUPLICATE`, `INFO_REQUESTED`, `ISSUE_REOPENED`, `DISPUTE_DISMISSED` or `REINSPECTION_PLANNED` for a citizen, and `JOB_ASSIGNED`, `JOB_TAKEN_AWAY`, `JOB_CANCELLED`, `JOB_PRIORITY_CHANGED`, `DEADLINE_CHANGED`, `DEADLINE_PAUSED`, `DEADLINE_RESUMED`, `REPAIR_APPROVED`, `REPAIR_REJECTED` `REPAIR_UNFINISHED` (sent back to finish) or `JOB_REOPENED` for a contractor, and `REPAIR_SUBMITTED`, `MISSED_PROGRESS`, `VISIT_ASKED`, `VISIT_LATE`, `JOB_REOPENED`, `REINSPECTION_ASKED` or `REINSPECTION_CANCELLED` for an Officer. The Officer who made the visit also gets the result of the repair. `REPAIR_CHECKED` goes to the Admins with the finding, `DECISION_LATE`, `DISPUTE_OPENED`, `REINSPECTION_DONE` and `OFFICER_NEEDED` to the Admins, `DEADLINE_MISSED` to the Officer and the Admins, `ISSUE_RESOLVED` to the reporter and the supporters, and `WORK_STARTED` to the reporter and the Officer. If work started after the deadline, the Admins get `WORK_STARTED` too. `message` holds the reason, the question or the instructions, and is `null` if there is none.

`isOwnOpenJob` tells whether the contractor has this job now. Ended jobs cannot be opened.

A `REMINDER` sums up what is late for an Officer or an Admin. It has `lateCounts` with `overdue`, `visits`, `decisions`, `disputes` and `reinspections`, and `issueId` and `issue` are `null`.

Officers also get `ACTION_REQUESTED`, `ADMIN_MOVED_DEADLINE`, `ADMIN_REASSIGNED` and `JOBS_HANDED_OVER`, which has the number of jobs in `jobCount` and no issue. `ADMIN_PASSWORD_RESET` goes to the Admins.

### GET /me/notifications/unread-count

Returns `unread`.

### POST /me/notifications/read

Body: `lastId`, the newest notification the person has seen. Marks this one and all older ones as read, so one that arrives in the meantime stays unread. Returns `unread`.

### POST /me/notifications/:id/read

Returns `unread`, and 404 for a notification of someone else.
