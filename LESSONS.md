# Lessons

Managed by the librarian agent (/learn)

- [hits:1 last:2026-12-30] site-e2e-404-not-in-built-pages: Add `/404.html` and `/es/404.html` explicitly to site e2e checks that must cover every page, because `builtPages()` lists only `index.html` files.
- [hits:1 last:2026-12-30] site-e2e-page-fixture-axe-cost: In site e2e tests, check static markup with the `request` fixture and loop related cases inside one test, because every test using `page` runs an axe scan in teardown.
  Fixture: site/e2e/fixtures.ts
