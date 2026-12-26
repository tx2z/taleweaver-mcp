---
paths:
  - "site/**"
---
# Static web rules

Sites are static and private by default.

## Privacy

- No cookies, no third-party scripts, no third-party requests, no embeds that phone home.
- Fonts are self-hosted; the system font stack is the default.

## Security headers

- Every path is served with: strict CSP (`default-src 'none'`, then only the `'self'` sources used),
  `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`,
  `frame-ancestors 'none'`. Trusted Types (`require-trusted-types-for 'script'` plus a `trusted-types` allowlist)
  where the framework supports them.
- Fingerprinted assets get `Cache-Control: public, max-age=31536000, immutable`.

## Quality bar

`make verify` runs these gates (the type's Makefile and `e2e/` specs, with the variant's build); `verify-local` and CI
are owned by `kits/README.md`. A rule they do not cover is not automated and is checked by hand against the same numbers
before publishing.

- Accessibility: WCAG 2.2 AA, best effort. Automated checks gate on serious and critical violations, the rest is
  manual (see Manual tests).
- Landmarks (`header`, `nav`, `main`, `footer`), exactly one `h1` per page, ordered headings, a skip link, visible
  focus on every interactive element, AA contrast in light and dark, `<time>` for dates.
- Viewports 390x844, 820x1180, 1180x820 and 1440x900 on Chromium and WebKit: every browser test runs on all eight
  combinations. Layouts hold down to 360px.
- Lighthouse, mobile preset, median of several runs: all four categories at 99 or above on every public route.
  Core Web Vitals targets in the same run: LCP at most 2.5 s, CLS at most 0.1, total blocking time at most 200 ms
  (the lab stand-in for INP).
- Bundle budgets fail the build. Set them from the first build's real sizes with about 10% headroom; raising one
  needs the operator's approval.
- Images are optimized and carry `width` and `height`; only the LCP image is eager. No font or script from a third
  party.
- Every view that loads data has loading, empty and error states, and each one is tested and checked for
  accessibility.
- System dark mode through `prefers-color-scheme`; no toggle unless the operator asks.
- Motion: only `transform` and `opacity` animate. `prefers-reduced-motion` turns animations off and skips view
  transitions.

## SEO and sharing

- Semantic HTML first. Every route, in every locale, has its own `title` and `description`, a canonical URL,
  `hreflang` alternates for each locale plus `x-default`, Open Graph tags and Twitter card tags. The sharing image is
  1200x630, with a site default for routes that have none.
- Structured data is schema.org JSON-LD only (no microdata), typed, and only where it describes something real.
- The sitemap (with locale alternates) and `robots.txt` are generated at build. `robots.txt` disallows everything
  outside production. App screens and the 404 page are `noindex` and stay out of the sitemap.
- A test checks the head tags of every public route and that its JSON-LD parses with `@context` and `@type`.
  A route is public when it is indexable.

## Content

- Missing content is a visible `[TODO: ...]`. Never invent facts, names, quotes, numbers or testimonials.
  `make todo-scan` lists the unfinished content; run it before publishing.
- Owner identity (name, email, links) lives in one config place; templates read it from there.

## Design gate

- Before designing or restyling, read the `frontend-design` skill.
- Before publishing, run `web-design-guidelines` in full, fix the findings and re-run until clean.
- Both are fetched at use time, not installed (pinned sources in the kit's `skills.txt`).

## Dev server and manual tests

- `make dev` serves the site on the project's fixed `DEV_PORT`. Start it in the background for manual tests and stop
  it when done.
- Runner: Playwright CLI, run as `npx -y <PLAYWRIGHT_CLI>` (the pinned package in the Makefile) or the
  `playwright-cli` binary of that version.
- Run it against the dev server over HTTP (`file://` is blocked).
- `.playwright-cli/` is gitignored. Always `close` the session. Ignore the dev-server favicon 404 in the console.
- What automation cannot judge is a case in `tests-manual/`: a keyboard-only pass over every page, screen reader
  spot checks (VoiceOver on Safari for the main flows), and Google's Rich Results Test on every page with JSON-LD.
  There is no automated visual regression: before publishing, the operator reviews every public page on the four
  viewports, in light and dark.
