# The web UI

The web UI is written in Preact, with its source in `web/`. `npm run build` bundles it with esbuild into `dist/web`, which Pawlaroid serves at the same paths, like `auth/login.html` at `/auth/login`. `npm start` and `npm test` build it first, and `npm run dev` rebuilds on save, to run beside `npm start`. An edit shows on reload, but a new page needs a restart, because Pawlaroid lists `dist/web` when it starts.

## Where files go

- **A page** goes in the folder of `web/` that matches its path, like `web/auth/login.tsx` for `/auth/login`, or at the top of `web/`, like `web/devices.tsx` for `/devices`. Each of those folders is listed in the `build` script.
- **Parts only one page uses** go in a folder named after it, like the sign-in form and its `useSignIn` hook in `web/auth/login/`, so they aren't built as pages of their own.
- **Shared components** go in `web/components/`, with their styles in `web/pawlaroid.css`. The `/auth` pages share their layout in `web/auth/auth.css`.
- **The API client** the pages share is in `web/api/`. It isn't a page, so the `build` script doesn't list it.

## Render tests

Components have render tests that run in happy-dom. `test/helpers/jsx.ts` compiles their JSX, and each test imports `test/helpers/dom.ts` first. `dom.ts` swaps Node's `fetch`, timers and other globals for happy-dom's, so a test that starts the server doesn't import it.

Where a test needs them, `fetch` is stubbed, and timers and the clock use `mock.timers` from `node:test`. Moving that clock fires every timer that falls due on the way, so a test of the clock jumping ahead, as it can in a hidden tab, stubs `Date.now` with `mock.method` instead.

The tests check that every file a page loads is served and how components behave, but not how anything looks.
