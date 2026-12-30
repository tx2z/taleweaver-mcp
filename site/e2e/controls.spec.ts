import type { Locator, Page } from "@playwright/test";
import { expect, expectAccessible, test } from "./fixtures";
import { builtPages } from "./pages";

const pages = await builtPages();
const copyButton = "button.copy";
const toggle = ".manual summary";
const skipLink = ".skip-link";
// The skip link shows only while focused and then covers the brand on narrow screens: it goes last, without an axe scan.
const controls = [".brand", "nav ul a", "main a", toggle, "footer a", copyButton, skipLink];

function look(locator: Locator) {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      color: style.color,
      background: style.backgroundColor,
      line: style.textDecorationLine,
      thickness: style.textDecorationThickness,
      transition: style.transitionDuration,
    };
  });
}

/** The computed form of a CSS colour, with the custom properties of the page. */
function resolveColor(page: Page, value: string): Promise<string> {
  return page.evaluate((color) => {
    const probe = document.createElement("i");
    probe.style.color = color;
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return resolved;
  }, value);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`controls in ${colorScheme}`, () => {
    test.use({ colorScheme });

    test("every control changes on hover and back", async ({ page }) => {
      await page.goto("/");
      const text = await resolveColor(page, "var(--fg)");
      for (const selector of controls) {
        await test.step(selector, async () => {
          const target = page.locator(selector).first();
          if (selector === skipLink) {
            await target.focus();
          }
          const before = await look(target);
          const hovered =
            selector === copyButton
              ? { background: text, transition: "0s" }
              : { color: text, line: "underline", thickness: "3px", transition: "0s" };
          expect(before).not.toMatchObject(hovered);

          await target.hover();
          await expect.poll(() => look(target)).toMatchObject(hovered);
          if (selector !== skipLink) {
            await expectAccessible(page);
          }

          await page.mouse.move(0, 0);
          await expect.poll(() => look(target)).toEqual(before);
        });
      }
      await page.locator(skipLink).blur();
    });

    test("the focus outline is the same with and without hover", async ({ page }) => {
      await page.goto("/");
      const focusColor = await resolveColor(page, "var(--focus)");
      for (const selector of controls) {
        const target = page.locator(selector).first();
        await target.focus();
        for (const hover of [false, true]) {
          if (hover) {
            await target.hover();
          } else {
            await page.mouse.move(0, 0);
          }
          await expect
            .poll(() => target.evaluate((element) => element.matches(":hover")))
            .toBe(hover);
          await expect(target).toHaveCSS("outline-style", "solid");
          await expect(target).toHaveCSS("outline-width", "3px");
          await expect(target).toHaveCSS("outline-offset", "3px");
          await expect(target).toHaveCSS("outline-color", focusColor);
        }
      }
      await page.locator(skipLink).blur();
    });

    test("touch behaviour of the controls", async ({ page, browserName }) => {
      await page.goto("/");
      for (const selector of [copyButton, toggle]) {
        await expect(page.locator(selector).first()).toHaveCSS("touch-action", "manipulation");
      }
      // Desktop WebKit does not expose the tap highlight.
      if (browserName === "chromium") {
        const highlight = await resolveColor(
          page,
          "color-mix(in oklab, var(--link) 30%, transparent)",
        );
        for (const selector of controls) {
          await expect(page.locator(selector).first()).toHaveCSS(
            "-webkit-tap-highlight-color",
            highlight,
          );
        }
      }
    });
  });
}

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("a tap leaves no hover state", async ({ page, context, browserName }) => {
    // Headless Chromium denies clipboard writes when it emulates a phone.
    if (browserName === "chromium") {
      await context.grantPermissions(["clipboard-write"]);
    }
    await page.goto("/");
    expect(await page.evaluate(() => matchMedia("(hover: hover)").matches)).toBe(false);

    const button = page.locator(copyButton).first();
    const buttonBefore = await look(button);
    await button.tap();
    await expect(button).toHaveText((await button.getAttribute("data-copied")) ?? "");
    expect(await look(button)).toEqual(buttonBefore);

    const summary = page.locator(toggle).first();
    const summaryBefore = await look(summary);
    await summary.tap();
    await expect(page.locator(".manual").first()).toHaveAttribute("open");
    expect(await look(summary)).toEqual(summaryBefore);
  });
});

test("the header brand of every page is not translatable", async ({ request }) => {
  for (const path of [...pages.map((page) => page.path), "/404.html", "/es/404.html"]) {
    const html = await (await request.get(path)).text();
    expect(html, path).toMatch(/<a class="brand"[^>]* translate="no"/);
  }
});
