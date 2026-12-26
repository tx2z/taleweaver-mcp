import { expect, expectAccessible, test } from "./fixtures";
import { builtPages } from "./pages";

const pages = await builtPages();
const indexable = pages.filter((page) => !page.noindex);
const noindex = pages.filter((page) => page.noindex);
const indexablePaths = new Map(indexable.map((page) => [page.path, page]));

for (const { path, lang } of indexable) {
  test(`head tags and JSON-LD of ${path}`, async ({ page }) => {
    await page.goto(path);
    const content = (selector: string) => page.locator(selector).getAttribute("content");

    expect(lang).toMatch(/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page).toHaveTitle(/\S/);
    expect(await content('meta[name="description"]')).toMatch(/\S/);
    await expect(page.locator("h1")).toHaveCount(1);
    for (const landmark of ["header", "nav", "main", "footer"]) {
      await expect(page.locator(landmark).first()).toBeVisible();
    }

    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(new URL(canonical ?? "").pathname).toBe(path);

    const alternates = await page.locator('link[rel="alternate"][hreflang]').evaluateAll((links) =>
      links.map((link) => ({
        hreflang: link.getAttribute("hreflang") ?? "",
        href: link.getAttribute("href") ?? "",
      })),
    );
    const targets = new Map(
      alternates.map(({ hreflang, href }) => [hreflang, new URL(href).pathname]),
    );
    expect(targets.size, "one alternate per hreflang").toBe(alternates.length);
    expect(targets.get(lang), "the page lists itself").toBe(path);
    expect(targets.has("x-default"), "x-default alternate").toBe(true);
    for (const [hreflang, target] of targets) {
      const alternate = indexablePaths.get(target);
      expect(
        alternate,
        `${hreflang} alternate ${target} is an indexable page of the build`,
      ).toBeDefined();
      if (hreflang !== "x-default") {
        expect(alternate?.lang, `language of ${target}`).toBe(hreflang);
      }
    }

    for (const property of [
      "og:type",
      "og:title",
      "og:description",
      "og:url",
      "og:image",
      "og:locale",
    ]) {
      expect(await content(`meta[property="${property}"]`), property).toMatch(/\S/);
    }
    expect(new URL((await content('meta[property="og:image"]')) ?? "").protocol).toBe("https:");
    expect(await content('meta[name="twitter:card"]')).toBe("summary_large_image");
    for (const name of ["twitter:title", "twitter:description", "twitter:image"]) {
      expect(await content(`meta[name="${name}"]`), name).toMatch(/\S/);
    }

    const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(scripts.length).toBeGreaterThan(0);
    for (const text of scripts) {
      const data: unknown = JSON.parse(text);
      expect(data).toMatchObject({ "@context": "https://schema.org", "@type": expect.any(String) });
    }
    await expectAccessible(page);
  });
}

for (const { path } of pages) {
  test(`${path} is accessible in dark mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto(path);
    await expectAccessible(page);
  });
}

for (const { path } of noindex) {
  test(`noindex page ${path} is excluded from search`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
    await expect(page.locator("h1")).toHaveCount(1);
  });
}

test("an unknown URL answers 404 with a noindex page", async ({ request }) => {
  const response = await request.get("/forja-missing-page");
  expect(response.status()).toBe(404);
  expect(await response.text()).toContain('<meta name="robots" content="noindex">');
});

test("sitemap lists every indexable page with its locale alternates, and robots.txt points to it", async ({
  request,
}) => {
  let sitemap = await (await request.get("/sitemap.xml")).text();
  if (sitemap.includes("<sitemapindex")) {
    const children = [...sitemap.matchAll(/<loc>https?:\/\/[^/]+(\/[^<]+)<\/loc>/g)];
    sitemap = (
      await Promise.all(children.map(async ([, path = ""]) => (await request.get(path)).text()))
    ).join("\n");
  }
  const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, body = ""]) => ({
    loc: /<loc>([^<]+)<\/loc>/.exec(body)?.[1],
    hreflangs: [...body.matchAll(/hreflang="([^"]+)"/g)].map((match) => match[1]),
  }));
  expect(entries.map((entry) => entry.loc).toSorted()).toEqual(
    indexable.map((page) => page.canonical).toSorted(),
  );
  for (const page of indexable) {
    const locales = page.hreflangs.filter((hreflang) => hreflang !== "x-default");
    if (locales.length > 1) {
      const entry = entries.find((candidate) => candidate.loc === page.canonical);
      expect(entry?.hreflangs, `sitemap alternates of ${page.path}`).toEqual(
        expect.arrayContaining(locales),
      );
    }
  }
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/^Sitemap: https:\/\/\S+\/sitemap\.xml$/m);
});
