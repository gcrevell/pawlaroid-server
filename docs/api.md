# API

The API is versioned in its path, starting at `/api/v1`. A new version comes only with a change that would break an app using the current one. New endpoints and fields go into the current version.

| Endpoint | Returns |
| --- | --- |
| `GET /api/v1/info` | `{ "version": "2026.11.3", "setupNeeded": false, "publicUrl": null }`: the server's version, from `PAWLAROID_VERSION`, or `dev` when that isn't set, whether Pawlaroid still needs its first account (`true` until one is made), and the `publicUrl` setting, or null when it isn't set |
| `POST /api/v1/setup` | Creates the first account, an admin, from `{ "code", "username", "password" }` and answers 201 with `{ "user": { "id", "username", "isAdmin", "createdAt" } }`, and signs you in by setting the session cookie, like sign-in. 403 for a wrong setup code, 400 for a username or password that breaks the rules, and 409 once an account exists |
| `POST /api/v1/sessions` | Signs in with `{ "username", "password" }`, answers 201 with `{ "user": … }` and sets the session cookie. With a `"device": { "installId", "name", "model" }` as well, it answers with `{ "user": …, "token", "device": { "id", "name" } }` and sets no cookie, and a `device` that breaks the rules gets 400. A `{ "pairingCode", "device" }` body signs in with a pairing code instead, answering the same way, and 400 if it has a `username` or no `device`. A session ends after 30 days unused. 401 for a wrong username or password, or a wrong, used or expired pairing code, and 429 once the [sign-in limit](#sign-in-limit) is reached |
| `DELETE /api/v1/sessions/current` | Signs out: deletes this session, clears the cookie if the request used one, and answers 204 |
| `GET /api/v1/me` | `{ "user": { "id", "username", "isAdmin", "createdAt" } }`: the account that is signed in |
| `GET /api/v1/devices` | `{ "devices": [ { "id", "name", "model", "createdAt", "lastSeenAt", "archivedAt", "current" } ] }`: the signed-in user's own devices, most recently seen first, archived ones included with `archivedAt` set. `current` is true for the device whose token made the request, and always false for a cookie |
| `GET /api/v1/settings` | `{ "settings": [ { "id", "name", "icon", "sections": [ { "id", "name", "icon", "description", "settings": [ … ] } ] } ] }`: every setting with its value for the signed-in user, in one group, Backup settings, of the sections Files, Uploads and Sync. Everyone gets the Files section, so a device knows `maxFileSizeBytes`, and it has `"adminOnly": true` because only admins can change it. A setting has `key`, `name`, `type` (`boolean`, `number`, `dropdown` or `photoPath`) and `value`, and when it has them `description`, `info`, `disabledWhen` (`{ "key", "is", "message" }`: the setting is off while the one named by `key` is `is`), `min`, `max`, `step`, `unit` for a number, and `options` (`{ "value", "name", "description", "warning" }`) for a dropdown. A key a setting doesn't have is left out. Sizes are in bytes, with `"unit": "bytes"` |
| `PUT /api/v1/settings` | Saves `{ "settings": [ { "key": "fullSyncDays", "value": 14 } ] }`: only the settings to change, from any section, each at most once. It saves all of them or none, and answers 200 with every setting as it is now, like the `GET`. An account's settings are saved for the signed-in user, and the Files settings (`photoPath` and `maxFileSizeBytes`) for the whole server. An unknown `key`, or a `value` the setting refuses (a missing `value` too), gets 400 with `code` `invalid_setting`, and its `error` says that nothing was saved and names the setting. Someone who isn't an admin gets 403 with `code` `admin_required` for a Files setting, even beside ones they can change, and that comes before a refused value. A body that isn't a non-empty list of objects that each have a string `key`, or that names a key twice, gets 400 with no `code` |
| `POST /api/v1/pairing-codes` | Takes no body and makes a one-time code that pairs a device, replacing the signed-in user's previous one. Answers 201 with `{ "id", "code", "expiresAt" }`, like `7KQ2-M9XD-PL4R`, good for 3 minutes. Codes are kept in memory, so a restart drops them |
| `GET /api/v1/pairing-codes/{id}` | Says what has happened to the signed-in user's pairing code with that `id`: `{ "status", "device" }`, where `status` is `pending`, `used` once a device has signed in with it, or `expired`. `device` is `{ "id", "name" }` for a used code once sign-in has made the device, and null otherwise. A code that ran out, or an `id` Pawlaroid doesn't know, such as after a restart, a newer code or another user's, is `expired` |

An image gets `PAWLAROID_VERSION` from the build argument of the same name: `docker build --build-arg PAWLAROID_VERSION=2026.12.1 -t pawlaroid .`

## Signing in

Everything under the API needs the session cookie or a bearer token (`Authorization: Bearer <token>`, where the token is a session token like the cookie's), except `info`, setup and sign-in. A request with an `Authorization` header is judged by it alone, even if it also has a cookie, and any scheme but `Bearer` gets 401. Without a valid credential the API answers 401, and clears a cookie that no longer matches a session; a request that used a bearer token never gets `Set-Cookie`. A person who isn't an admin gets 403 from an endpoint that is for admins only. An endpoint that is for the app only, such as a photo upload, answers 403 with the code `device_token_required` to a cookie, or to a bearer token that isn't a paired device's. It sends `Connection: close` with that 403 and with its 401. The server then reads and drops what the client is still sending for up to 2 seconds, so the client gets the answer, before it hangs up.

Pawlaroid clears expired sessions when it starts.

### Sign-in limit

After 10 failed sign-ins for one username from one address within 15 minutes, sign-in answers 429 with `Retry-After` until the oldest of them is 15 minutes old. Pairing codes count too: 10 wrong codes from one address within 15 minutes pause pairing from it.

## Errors

An error under `/api` answers with its HTTP status and a body of `{ "error": "…" }`, where the message is a sentence that can be shown to the person. An error the app may need to tell apart from others with the same status also has a `code`, a snake_case name such as `asset_not_found`, as in `{ "error": "…", "code": "asset_not_found" }`. Match on `code`, never on the message.

A request that changes something (anything but `GET` or `HEAD`) is refused with a 403 when a browser sends it from another site's page. Requests with no `Sec-Fetch-Site` or `Origin` header, such as from curl, go through.
