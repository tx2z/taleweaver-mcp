---
name: hosting-header-scope
description: Firebase Hosting header rules override the function's own headers, so they must never match the function routes
metadata:
  type: reference
---

Hosting `headers` in `web/firebase.json` win over headers the `mcp` function sets on rewritten routes. A broad rule such as `"source": "**"` would replace `/token`'s `Cache-Control: no-store` and `/authorize`'s nonce CSP. Keep header rules scoped to the app pages (`{/,/index.html,/campaigns/**,/join,/play/**}`) and `/assets/**`.

The SPA rewrite only covers the app routes (`^/(campaigns/.+|join|play/.+)$`), so a missing `/assets/*` file is a 404 and never index.html under the year-long immutable cache. App pages are `no-cache`. Production check: `curl -sI https://taleweaver-mcp.web.app/` shows `cache-control: no-cache`. See [[production-firebase-setup]].
