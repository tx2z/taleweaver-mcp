# Public site

Sources: [`site/hugo.toml`](../../site/hugo.toml), [`site/content/`](../../site/content/),
[`site/i18n/`](../../site/i18n/), [`site/layouts/`](../../site/layouts/), [`site/assets/`](../../site/assets/),
[`site/static/`](../../site/static/), [`site/e2e/`](../../site/e2e/), [`site/lighthouserc.json`](../../site/lighthouserc.json),
[`site/Makefile`](../../site/Makefile), [`site/package.json`](../../site/package.json).

A static Hugo site in English and Spanish, separate from the [companion web](web-app.md). How it is published:
[deploy.md](deploy.md). Behaviour of links, controls and header brand:
[site-controls spec](../../openspec/specs/site-controls/spec.md).

## Content and languages

- `[languages]` in [`hugo.toml`](../../site/hugo.toml): English is the default and served at the root, Spanish under
  `/es/`. `[params]` holds the brand, owner name, contact email, donate URL and default description;
  `[languages.es]` overrides the title and description.
- Each page is a pair of files, `<name>.en.md` and `<name>.es.md`: `_index` (home) and `create-an-adventure`, whose
  Spanish front matter sets `slug`.
- Page text lives in `content/`. Interface strings (navigation, 404, copy button, donate link) live in
  [`i18n/en.yaml`](../../site/i18n/en.yaml) and [`i18n/es.yaml`](../../site/i18n/es.yaml), which must have the same
  keys (`check` in the Makefile compares them).

## Templates

| File | Owns |
|---|---|
| [`baseof.html`](../../site/layouts/baseof.html) | The HTML shell: head, stylesheet, skip link, header (brand with `translate="no"`, links to the translations, none on the 404), footer, the copy script |
| [`index.html`](../../site/layouts/index.html), [`page.html`](../../site/layouts/page.html) | Title and content of the home and of other pages |
| [`404.html`](../../site/layouts/404.html) | The not-found page |
| [`_partials/seo.html`](../../site/layouts/_partials/seo.html) | SEO tags (below) |
| [`_shortcodes/box.html`](../../site/layouts/_shortcodes/box.html) | `box`: a framed section; `box half` lets two share a row |
| [`_shortcodes/contact.html`](../../site/layouts/_shortcodes/contact.html) | `contact`: a mailto link from `params.contactEmail` |
| [`render-codeblock-prompt.html`](../../site/layouts/_markup/render-codeblock-prompt.html) | A `prompt` code block: the text with a copy button |
| [`render-codeblock-details.html`](../../site/layouts/_markup/render-codeblock-details.html) | A `details {summary="..."}` block: Markdown in a closed disclosure |
| [`render-image.html`](../../site/layouts/_markup/render-image.html) | Markdown images from `assets/`: raster becomes WebP up to 1000 px wide, SVG keeps its file; a missing file fails the build |

The `prompt` hook sets `copyScript` in the page store. `baseof.html` then loads
[`assets/js/copy.js`](../../site/assets/js/copy.js), so only pages with a prompt block ship JavaScript. The script
copies the element named by `data-copy` and shows the `data-copied` label for two seconds.

## Styles and static files

- [`assets/css/main.css`](../../site/assets/css/main.css) is the only stylesheet, minified and fingerprinted by
  `baseof.html`. Colours are custom properties on `:root`, redefined under `prefers-color-scheme: dark`. The focus
  outline, the `@media (hover: hover)` hover states, `touch-action` and the tap highlight implement the spec.
- [`static/`](../../site/static/) is copied as is: the pixel font and its licence, the favicon and `og-default.png`.
- The CSP and cache headers are in [`site/firebase.json`](../../site/firebase.json). `[markup.highlight]` in
  `hugo.toml` makes the highlighter emit classes, because the CSP blocks inline styles.

## SEO output

- `seo.html` writes the canonical link, `hreflang` alternates (with `x-default` for the default language), Open Graph
  and Twitter tags and a JSON-LD `WebSite` or `WebPage` object. The image is the page parameter `image`, else
  `og-default.png`.
- The 404 page and any page with `stub = true` get only `noindex`; `baseof.html` also leaves stubs out of the
  language links.
- [`layouts/robots.txt`](../../site/layouts/robots.txt) allows crawling only in a production build and points to the
  sitemap that Hugo generates. `disableKinds` turns off taxonomies and RSS.

## Gates and tests

[`site/Makefile`](../../site/Makefile) is self-contained. The root Makefile calls it (see
[build-and-test.md](build-and-test.md)).

- `check`: TypeScript, ESLint and Prettier over `e2e/`, a Hugo build under `/tmp` that fails on any warning, and the
  i18n key comparison. `verify-phase` is the same as `check`.
- `build`: the production build into `public/`.
- `verify`: `check`, `manual-check`, `build`, `e2e`, `lighthouse` and the dependency audit.
- `PREVIEW_CMD`: Playwright and Lighthouse test `public/` through the Firebase Hosting emulator, so the headers,
  clean URLs and 404 of `firebase.json` apply.
- `HUGO_VERSION` and `HUGO_SHA256` pin Hugo for `install-hugo` (Linux CI runners).

Playwright ([`playwright.config.ts`](../../site/e2e/playwright.config.ts)) runs Chromium and WebKit at four viewports:

- [`fixtures.ts`](../../site/e2e/fixtures.ts): every test using `page` also fails on console errors, HTTP errors or
  failed requests (outside `/api/`) and serious or critical axe violations (`expectAccessible`).
- [`pages.ts`](../../site/e2e/pages.ts): `builtPages()` reads every `index.html` of the build, so `404.html` is not in
  its list.
- [`head.spec.ts`](../../site/e2e/head.spec.ts): head tags and JSON-LD, alternates, dark mode, noindex pages, the 404
  answer, sitemap and `robots.txt`.
- [`controls.spec.ts`](../../site/e2e/controls.spec.ts): the scenarios of the site-controls spec.

The `lighthouse` target runs [`lighthouserc.json`](../../site/lighthouserc.json) on every built `index.html`: five
runs, median, the four categories at 0.99 or more plus LCP, CLS and TBT limits; SEO is off for noindex pages.
