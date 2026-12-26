---
paths:
  - "site/**"
---
# Static web on Firebase

Sites are served by Firebase Hosting (https://firebase.google.com/docs/hosting/full-config).

- `public` in `firebase.json` is the variant's build directory. `cleanUrls` and `trailingSlash` are on, so the URLs are
  the ones the build writes (`/about/`).
- The security headers and the immutable cache of fingerprinted assets are the `hosting.headers` of `firebase.json`; the
  site publishes no `_headers` file. Header rules are matched in order, before rewrites. A new script, font or connect
  origin is a change to the CSP there and needs approval.
- Hosting serves the root `404.html` with status 404 for an unknown path; there is no per-folder 404 page.
- Analytics: none unless the operator enables one (the CSP gains its origins).
- `make e2e` and `make lighthouse` serve the built site with the Hosting emulator (`PREVIEW_CMD`); `make build` runs
  before `make deploy`.
