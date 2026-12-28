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
docker run -d --name pawlaroid --read-only -v pawlaroid-config:/config -v pawlaroid-photos:/photos -p 7875:7875 pawlaroid
```

Then create [the first account](#the-first-account) and sign in at `http://localhost:7875`. The container reports healthy once `GET /api/v1/info` answers.

Without Docker, it needs Node 26 or newer:

```sh
npm ci
npm start   # builds the web UI first
```

### The first account

A new Pawlaroid has no accounts. Until it has one, it prints a new setup code in its log each time it starts. Open `/auth/setup` and use the code to create the first account, which is Pawlaroid's owner as well as an admin. Creating it signs you in. Until it exists, the sign-in page sends you to Create account, and after that Create account sends you to sign in. Usernames are 1 to 64 letters, digits, dots, underscores or hyphens, and passwords need at least 12 characters.

![The Create account page in dark mode: the Pawlaroid wordmark and a form with Setup code, Username, Password and Confirm password on a card](docs/create-account.png)

Without a browser, read the code from the log and post it:

```sh
docker logs pawlaroid   # … setup code XXXX-XXXX-XXXX …
curl -X POST http://localhost:7875/api/v1/setup -H 'Content-Type: application/json' \
  -d '{"code": "XXXX-XXXX-XXXX", "username": "alex", "password": "a long passphrase"}'
```

For local development, `node scripts/add-admin.ts` adds an admin named `admin` with the password `Password$1`, skipping the setup code and the password rule. It does nothing if `admin` already exists. Don't run it against a Pawlaroid anyone else can reach.

## Settings

### Launch settings

Pawlaroid keeps its launch settings in `settings.json` in its config folder. The first time it starts, it writes the file with the defaults. A setting left out of the file uses its default, and Pawlaroid won't start if one is wrong.

The config folder is `config/` in the folder Pawlaroid runs from, or `PAWLAROID_CONFIG_DIR` if that's set. The photos folder is `photos/` in the folder Pawlaroid runs from, or `PAWLAROID_PHOTOS_DIR` if that's set. In the image they're `/config` and `/photos`, and a folder mounted at either has to be writable by uid 1000, the image's `node` user. Pawlaroid won't start if it can't write to them.

| Setting | Default | What it sets |
| --- | --- | --- |
| `port` | `7875` | The port Pawlaroid listens on, and the one the image's health check asks. In Docker, change the container side of `-p` to match, like `-p 8080:8080` |
| `publicUrl` | `null` | The address people open Pawlaroid at, like `https://pawlaroid.example.com`. With `https://`, the session cookie is `Secure` and named `__Host-pawlaroid_session`. Changing it between `http` and `https`, or changing the host, signs everyone out once |
| `trustedProxies` | `[]` | The addresses of reverse proxies whose `X-Forwarded-For` Pawlaroid believes, for example Caddy's. Without it, every request through a proxy counts as coming from the proxy, so the sign-in limit would pause everyone together |

These are only the settings needed to get the server running.

### Application settings

All the other settings are kept in the database and set through the [API](docs/api.md). The web UI's Settings page lists them under Backup settings, where they can be changed. Only an admin sees the Files settings there. The [roadmap](docs/roadmap.md#application-settings) lists what's built and what's planned.

## Data

Pawlaroid keeps its data in `pawlaroid.db`, a SQLite database beside `settings.json` in the config folder. The folder has to be writable, not just the file, because SQLite keeps `pawlaroid.db-wal` and `pawlaroid.db-shm` beside it while Pawlaroid runs.

Only one Pawlaroid can use a config folder at a time, and a second one refuses to start. A running Pawlaroid holds a lock on `pawlaroid.lock` in that folder, and the system releases it when Pawlaroid stops, even if it crashes, so there's nothing to clean up, but don't delete `pawlaroid.lock` while Pawlaroid runs. Give a second Pawlaroid its own config and photos folders. SQLite's locks aren't reliable on some network file systems, so keep the config folder on a local disk.

To back it up, copy the config folder while Pawlaroid is stopped. While it runs, recent changes can still be in `pawlaroid.db-wal`.

Pawlaroid won't start on a `pawlaroid.db` from a newer version than it knows, for example after going back to an older image. Run the newer image again.

Photos go in the photos folder. Pawlaroid keeps unfinished uploads in `.incoming/` there and empties it each time it starts, so don't put anything of your own in it.

### Metadata files

Each photo gets an XMP file next to it, like `IMG_1234.xmp`, with its date, its location and everything else the app sent about it, so all of that can be read without Pawlaroid. With the Metadata files setting, an admin can pick JSON instead, like `IMG_1234.json`, or turn them off. When that changes, and each time Pawlaroid starts, it writes the files that are missing or out of date.

Photos with edits or Live Photo videos share one file by default, which other apps don't match to an edit like `IMG_1234_edited.HEIC`. With the Metadata file for setting on Every file, each file gets its own, like `IMG_1234.HEIC.xmp`, except the `.AAE` files. A metadata file for an edit or original that Pawlaroid deletes is deleted with it, including what other apps added to it.

When either setting changes, Pawlaroid replaces the old files, but turning metadata files off deletes nothing. The new ones start with what other apps added to the old ones, except on a change between XMP and JSON. An old file stays if another app added, changed or removed something in it that isn't the same in every new one, but it is no longer updated, and the log names it. Immich keeps looking for the old file, so after a change run its sidecar job for all photos, before you edit any of them there.

Immich and PhotoPrism read the date and location from the XMP files. Immich only notices a new or changed one when its sidecar job runs, not when it scans the library. The JSON files are for reading and scripts. Neither app uses them, and PhotoPrism logs a warning for each one.

Other apps can save to the same file. Pawlaroid keeps what they add, and stops updating a date or location that one of them has changed in an XMP file. If a file with that name isn't an XMP file, or a JSON object when JSON is picked, Pawlaroid leaves it alone and says so in its log. A new photo never takes the name of a metadata file that's already there, since that file is about another photo.

## API

The API is under `/api/v1`, and both the iOS app and the web UI use it. [docs/api.md](docs/api.md) lists its endpoints, and covers signing in, the sign-in limit and errors.

## Testing a change

```sh
npm ci
npm test            # Node's test runner, against the server on a free port
npm run typecheck   # tsc, since Node and esbuild only strip the types
npm run lint        # ESLint with typescript-eslint's type-checked rules; -- --fix fixes what it can
```

For a change to the Dockerfile or how the server starts, check that the image builds and goes healthy on a read-only filesystem:

```sh
docker build -t pawlaroid:check .
docker run -d --name pawlaroid-check --read-only -v pawlaroid-check-config:/config -v pawlaroid-check-photos:/photos -p 127.0.0.1:17875:7875 pawlaroid:check
docker inspect -f '{{.State.Health.Status}}' pawlaroid-check   # healthy within about 10 s
curl 127.0.0.1:17875/api/v1/info                             # {"version":"dev","setupNeeded":true,"publicUrl":null}
docker stop pawlaroid-check
docker run --rm -v pawlaroid-check-config:/config --entrypoint ls pawlaroid:check /config   # lists pawlaroid.db, pawlaroid.lock, pawlaroid.lock-journal and settings.json, with no -wal left over
docker rm -f pawlaroid-check && docker volume rm pawlaroid-check-config pawlaroid-check-photos
```

To change the database, add a new file to `server/db/migrations/`, numbered after the last one, like `0002-what-it-does.sql`. Pawlaroid applies the new ones in order when it starts, so never edit a migration that has shipped.

## Roadmap

Jobs, database backups, encryption and offsite backups are planned. The server already stores uploads, but uses only two of the per-account upload settings, the ones for edits. [docs/roadmap.md](docs/roadmap.md) describes each one.

## License

Pawlaroid is licensed under the [GNU Affero General Public License v3.0](LICENSE), version 3 only. If you run a modified version as a service other people use over a network, you have to offer them its source code.
