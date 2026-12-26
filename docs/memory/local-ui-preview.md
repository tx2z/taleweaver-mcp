---
name: local-ui-preview
description: How to look at the web with real-looking data in the emulators and at several screen sizes
metadata:
  type: reference
---

- Data: copy a campaign from production read-only with the Firestore REST API (`CLOUDSDK_CONFIG=$PWD/.gcloud gcloud auth print-access-token`, GET `.../documents/campaigns/<id>`, `/characters`, `/events`, `/map/current`) and PATCH the same JSON `fields` into the emulator (`http://127.0.0.1:8280/v1/projects/demo-taleweaver-api/databases/(default)/documents/...` with `Authorization: Bearer owner`), setting `ownerUid` to the emulator user. Delete the copy afterwards. Test campaign in production: "Prueba automatizada 2" (id `9Hkn3HRpU88Yu8EvyB6P`).
- Owner login in the emulator: the Google popup of the auth emulator opens outside the Chrome extension's tab group, so the user has to click "Add new account" there. The user's uid: POST `http://127.0.0.1:9299/identitytoolkit.googleapis.com/v1/projects/demo-taleweaver-api/accounts:query` with `Bearer owner`.
- Screen sizes: the extension's window resize may not apply; load the page in a same-origin `<iframe>` of the target width and height (CSP `frame-ancestors 'self'` allows it) and scale it with a CSS transform.
- After `vite build`, the browser may keep the old index.html; reload with `fetch(location.href, {cache: "reload"})` first.
- Stop the emulators before `make verify`: its functions tests start their own emulators.
