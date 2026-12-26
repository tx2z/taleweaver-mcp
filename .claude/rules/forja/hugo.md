---
paths:
  - "site/**"
---
# Hugo rules

Adds to the static-web and lang-ts rules.

## Structure

- Config is `hugo.toml`. No theme: own layouts in `layouts/`.
- CSS and JS go through Hugo Pipes (`resources.Get | minify | fingerprint`) with the SRI `integrity` attribute.
  Node is only the test toolchain (`package.json` holds dev dependencies only); the site has no npm build step.
- `hugo.toml` keeps `[minify.tdewolff.html] keepQuotes = true` and `disableDefaultLanguageRedirect = true`: the tests
  and Lighthouse read the built markup, and the redirect stub Hugo writes at `/<default language>/` is not a page.
- `public/` and `resources/` are generated: never edit them, never commit them.
- Site-wide values (title, description, owner identity) live in `hugo.toml` and `[languages.<lang>]`.
  Templates read them through `site.Params`.

## Languages

- The first language in `hugo.toml` (weight 1) is the default and lives at `/`; others at `/<lang>/`.
- UI strings live in `i18n/<lang>.yaml` with the same keys in every language (`make check` compares them).
  Templates use `{{ i18n "key" }}`, never literal UI text.
- Content is `content/<page>.<lang>.md`, one file per language.
- A page without a translation yet is a stub in that language: front matter `stub: true` and
  `sitemap: { disable: true }`. A stub renders `noindex` and is left out of hreflang and the language switcher.

## Head, SEO and layout

- `layouts/baseof.html` holds the landmarks (`header` with the `nav`, `main`, `footer`), the skip link and one
  `h1` per page (a page's content must not add another). `layouts/_partials/seo.html` writes the canonical URL,
  `hreflang` alternates with `x-default` (the default language's page), Open Graph, Twitter and a JSON-LD
  `WebSite` (home) or `WebPage` block for every indexable page; the sharing image is `static/og-default.png`
  (1200x630, a placeholder to replace) unless a page sets `image` in its front matter.
- A page is not indexable when it is a stub or the 404 page: it gets `<meta name="robots" content="noindex">` and
  no canonical, alternates or structured data. Hugo's sitemap leaves the 404 page out; `layouts/robots.txt` allows
  crawling only in the production environment and points to the sitemap.
- Styles are in `assets/css/main.css`: colours are custom properties with a `prefers-color-scheme: dark` override,
  focus is visible on every link, there are no animations.

## Build and gates

- `make check` runs `tsc`, eslint and prettier on `e2e/`, then a strict Hugo build with zero warnings and the i18n
  key comparison; `make build` writes `public/`. Hugo has no unit tests, so `verify-phase` is `check`.
  `make verify` adds `manual-check`, the build, `make e2e`, `make lighthouse` and `make ts-audit`. Flags, bounds and
  pins are in the Makefile; the tests are the type's (`e2e/` in the static-web README) and read the pages found in
  `public/`.
- Not automated here, so checked by hand before publishing: heading order, visible focus, layouts down to 360px,
  image `width` and `height`, and `<time>` for dates.
