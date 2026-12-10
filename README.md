# Pawlaroid(-server)

Pawlaroid is a private, self-hosted photo backup designed for Apple devices. It runs as a single Docker image on your own hardware, and you connect from the iOS or iPadOS app to back up your photos safely. It comes with optional encryption, offsite backups, data verification, integration with popular tools like Immich and PhotoPrism, and much more.

![The sign-in page in dark mode: the Pawlaroid wordmark and a username and password form on a card, with the theme button in the corner](docs/sign-in.png)

Features:

* Easy mobile setup -- Connect and back up from a device with a single QR scan
* iCloud aware -- Syncs iOS photo data, including the cloud ID to avoid backing up each photo multiple times
* Stable backup -- Backups are one-way, so you never have to worry about a photo going missing
* Complete photo data -- Live Photos, RAW and HEIC formats, metadata, versions, and albums are all supported
* Local data -- You never have to worry about losing access to your data, or being locked out
* Syncing with popular apps -- Immich and PhotoPrism can be configured to be reloaded on uploads
* Custom event scripting -- Have a backup for your backup? Run your own scripts on any event

## Running it

```sh
docker build -t pawlaroid .
docker run -d --name pawlaroid --read-only -v pawlaroid-config:/config -p 7875:7875 pawlaroid
```

It listens on port 7875, with its sign-in page at `/auth/login`. `GET /` sends you there until you've signed in, and answers `hello world` after, which is where signing in lands for now. `/auth/logout` signs you out, then takes you back to sign in after 5 seconds. `/devices` is the Devices page: the address a phone pairs with, the account's devices, and Pair a device, which shows its steps and makes a one-time pairing code, shown as a QR code for the iPhone's Camera app to scan, with the address and the code beneath it to type into the app by hand, or says why it couldn't make one, with Try again. A code lasts 3 minutes, and when it runs out the page says so, strikes the code through and offers New code. Once a phone signs in with the code, Pair a device moves on to confirming in the app, and closing it shows the new device at the top of the list. `/dashboard` is the Dashboard, for now just its title, and nothing links to it yet. The container reports healthy once `GET /api/v1/info` answers. To use another port in Docker, change the host side of `-p`.

Without Docker, it needs Node 26 or newer. Install its dependencies, then start it, which builds the web UI first:

```sh
npm ci
npm start
```

In T3 Code, `t3.json` has a Run server script that does the same on a Mac, and first prints the address a phone on the same network can reach it at, like `http://192.168.1.20:7875`.

### The first account

A new Pawlaroid has no accounts. It prints a setup code in its log when it starts, and makes a new one each time until an account exists. Create the first account, which is an admin, with that code:

```sh
docker logs pawlaroid   # … setup code 7KQ2-M9XD-PL4R …
curl -X POST http://localhost:7875/api/v1/setup -H 'Content-Type: application/json' \
  -d '{"code": "7KQ2-M9XD-PL4R", "username": "alex", "password": "a long passphrase"}'
```

A username is 1 to 64 letters, digits, dots, underscores or hyphens, and a password needs at least 12 characters.

For local development, `node scripts/add-admin.ts`, which is also T3 Code's Add admin account script, adds an admin named `admin` with the password `Password$1` to the database in the config folder, whether or not Pawlaroid is running. It skips the setup code and the password rule, and does nothing if an `admin` account already exists. Don't run it against a Pawlaroid anyone else can reach.

## Settings

### Launch settings

Pawlaroid keeps its launch settings in `settings.json` in its config folder. The first time it starts, it writes the file with the defaults. A setting left out of the file uses its default, and Pawlaroid won't start if one is wrong.

The config folder is `config/` in the folder Pawlaroid runs from, or `PAWLAROID_CONFIG_DIR` if that's set. In the image it's `/config`, and a folder mounted there has to be writable by uid 1000, the image's `node` user.

| Setting | Default | What it sets |
| --- | --- | --- |
| `port` | `7875` | The port Pawlaroid listens on, and the one the image's health check asks. In Docker, change the container side of `-p` to match, like `-p 8080:8080` |
| `publicUrl` | `null` | The address people open Pawlaroid at, like `https://pawlaroid.example.com`. With `https://`, the session cookie is `Secure` and named `__Host-pawlaroid_session`. Changing it between `http` and `https`, or changing the host, signs everyone out once |
| `trustedProxies` | `[]` | The addresses of reverse proxies whose `X-Forwarded-For` Pawlaroid believes, for example Caddy's. Without it, every request through a proxy counts as coming from the proxy, so the sign-in limit would pause everyone together |

These are only the settings needed to get the server running.

### Application settings

All the other settings will be set in the web UI and kept in the database. None of them are built yet; the [roadmap](docs/roadmap.md#application-settings) lists the plans.

## Data

Pawlaroid keeps its data in `pawlaroid.db`, a SQLite database beside `settings.json` in the config folder. The folder has to be writable, not just the file, because SQLite keeps `pawlaroid.db-wal` and `pawlaroid.db-shm` beside it while Pawlaroid runs.

To back it up, copy the config folder while Pawlaroid is stopped. While it runs, recent changes can still be in `pawlaroid.db-wal`.

Pawlaroid won't start on a `pawlaroid.db` from a newer version than it knows, for example after going back to an older image. Run the newer image again.

## API

The API is versioned in its path, starting at `/api/v1`. A new version comes only with a change that would break an app using the current one. New endpoints and fields go into the current version.

| Endpoint | Returns |
| --- | --- |
| `GET /api/v1/info` | `{ "version": "2026.11.3", "setupNeeded": false, "publicUrl": null }`: the server's version, from `PAWLAROID_VERSION`, or `dev` when that isn't set, whether Pawlaroid still needs its first account (`true` until one is made), and the `publicUrl` setting, or null when it isn't set |
| `POST /api/v1/setup` | Creates the first account, an admin, from `{ "code", "username", "password" }` and answers 201 with `{ "user": { "id", "username", "isAdmin", "createdAt" } }`, and signs you in by setting the session cookie, like sign-in. 403 for a wrong setup code, 400 for a username or password that breaks the rules, and 409 once an account exists |
| `POST /api/v1/sessions` | Signs in with `{ "username", "password" }`, answers 201 with `{ "user": … }` and sets the session cookie. With a `"device": { "installId", "name", "model" }` as well, it answers with `{ "user": …, "token", "device": { "id", "name" } }` and sets no cookie, and a `device` that breaks the rules gets 400. A `{ "pairingCode", "device" }` body signs in with a pairing code instead, answering the same way, and 400 if it has a `username` or no `device`. A session ends after 30 days unused. 401 for a wrong username or password, or a wrong, used or expired pairing code, and 429 once the sign-in limit below is reached |
| `DELETE /api/v1/sessions/current` | Signs out: deletes this session, clears the cookie if the request used one, and answers 204 |
| `GET /api/v1/me` | `{ "user": { "id", "username", "isAdmin", "createdAt" } }`: the account that is signed in |
| `GET /api/v1/devices` | `{ "devices": [ { "id", "name", "model", "createdAt", "lastSeenAt", "archivedAt", "current" } ] }`: the signed-in user's own devices, most recently seen first, archived ones included with `archivedAt` set. `current` is true for the device whose token made the request, and always false for a cookie |
| `POST /api/v1/pairing-codes` | Takes no body and makes a one-time code that pairs a device, replacing the signed-in user's previous one. Answers 201 with `{ "id", "code", "expiresAt" }`, like `7KQ2-M9XD-PL4R`, good for 3 minutes. Codes are kept in memory, so a restart drops them |
| `GET /api/v1/pairing-codes/{id}` | Says what has happened to the signed-in user's pairing code with that `id`: `{ "status", "device" }`, where `status` is `pending`, `used` once a device has signed in with it, or `expired`. `device` is `{ "id", "name" }` for a used code once sign-in has made the device, and null otherwise. A code that ran out, or an `id` Pawlaroid doesn't know, such as after a restart, a newer code or another user's, is `expired` |

Everything under the API needs the session cookie or a bearer token (`Authorization: Bearer <token>`, where the token is a session token like the cookie's), except `info`, setup and sign-in. A request with an `Authorization` header is judged by it alone, even if it also has a cookie, and any scheme but `Bearer` gets 401. Without a valid credential the API answers 401, and clears a cookie that no longer matches a session; a request that used a bearer token never gets `Set-Cookie`. A person who isn't an admin gets 403 from an endpoint that is for admins only.

Pawlaroid clears expired sessions when it starts.

After 10 failed sign-ins for one username from one address within 15 minutes, sign-in answers 429 with `Retry-After` until the oldest of them is 15 minutes old. Pairing codes count too: 10 wrong codes from one address within 15 minutes pause pairing from it.

An error under `/api` answers with its HTTP status and a body of `{ "error": "…" }`, where the message is a sentence that can be shown to the person.

A request that changes something (anything but `GET` or `HEAD`) is refused with a 403 when a browser sends it from another site's page. Requests with no `Sec-Fetch-Site` or `Origin` header, such as from curl, go through.

An image gets `PAWLAROID_VERSION` from the build argument of the same name: `docker build --build-arg PAWLAROID_VERSION=2026.11.3 -t pawlaroid .`

## Testing a change

```sh
npm ci
npm test
npm run typecheck
npm run lint
```

The tests use Node's built-in test runner and start the server on a free port. Node and esbuild only strip the types, so `npm run typecheck` checks them with `tsc`. `npm run lint` runs ESLint with typescript-eslint's type-checked rules, and `npm run lint -- --fix` fixes what it can. CI runs all three on every PR and every push to `main`. Components have render tests that run in happy-dom: `test/helpers/jsx.ts` compiles their JSX, each imports `test/helpers/dom.ts` first, and where a test needs them, `fetch` is stubbed and timers and the clock use `mock.timers` from `node:test`. Moving its clock fires every timer that falls due on the way, so a test of the clock jumping ahead, as it can in a hidden tab, stubs `Date.now` with `mock.method` instead. `dom.ts` swaps Node's `fetch`, timers and other globals for happy-dom's, so a test that starts the server doesn't import it.

The web UI is written in Preact, with its source in `web/`. `npm run build` bundles it with esbuild into `dist/web`, which is what Pawlaroid serves, at the same paths: `auth/login.html` at `/auth/login` and `auth/login.js` at `/auth/login.js`. `npm start` and `npm test` build it first, and `npm run dev` rebuilds on save, to run beside `npm start`. Pawlaroid lists `dist/web` when it starts and reads a file each time it's asked for, so an edit shows on reload and a new page needs a restart. A page's files go in the folder of `web/` that matches its path, like `web/auth/login.tsx` for `/auth/login`, or at the top of `web/` for a page like `web/devices.tsx` at `/devices`, and each of those folders is listed in the `build` script. The parts only one page uses go in a folder named after it, like the sign-in form and its `useSignIn` hook in `web/auth/login/`, so they aren't built as pages of their own. The `/auth` pages share their layout in `web/auth/auth.css`. The components pages share go in `web/components/`, and their styles in `web/pawlaroid.css`. `web/api/` holds the API client the pages share, which isn't a page, so it isn't listed in the `build` script. The tests check that every file a page loads is served and how the components behave, but not how anything looks, so look at a change in a browser too, at phone, tablet and laptop widths, in light and dark mode.

For a change to the Dockerfile or how the server starts, check that the image builds and goes healthy on a read-only filesystem:

```sh
docker build -t pawlaroid:check .
docker run -d --name pawlaroid-check --read-only -v pawlaroid-check-config:/config -p 127.0.0.1:17875:7875 pawlaroid:check
docker inspect -f '{{.State.Health.Status}}' pawlaroid-check   # healthy within about 10 s
curl 127.0.0.1:17875/api/v1/info                             # {"version":"dev","setupNeeded":true,"publicUrl":null}
docker stop pawlaroid-check
docker run --rm -v pawlaroid-check-config:/config --entrypoint ls pawlaroid:check /config   # lists pawlaroid.db and settings.json, with no -wal left over
docker rm -f pawlaroid-check && docker volume rm pawlaroid-check-config
```

To change the database, add a new file to `server/db/migrations/`, numbered after the last one, like `0002-what-it-does.sql`. Pawlaroid applies the new ones in order when it starts, so never edit a migration that has shipped.

## Roadmap

Uploads, jobs, database backups, encryption and offsite backups are planned, along with the settings that go with them. [docs/roadmap.md](docs/roadmap.md) describes each one.

## License

Pawlaroid is licensed under the [GNU Affero General Public License v3.0](LICENSE), version 3 only. If you run a modified version as a service other people use over a network, you have to offer them its source code.
