import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page } from "@playwright/test";

/**
 * Fails on any serious or critical axe violation against WCAG 2.0 to 2.2 level A and AA, after the finite
 * animations ended. Colour-contrast checks axe could not decide are printed for manual review.
 */
export async function expectAccessible(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map((animation) => animation.finished),
    ),
  );
  const { violations, incomplete } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  for (const result of incomplete.filter((item) => item.id === "color-contrast")) {
    console.warn(
      `axe could not check color-contrast on ${page.url()}: ${result.nodes.map((node) => node.target.join(" ")).join(", ")}`,
    );
  }
  const blocking = violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      targets: violation.nodes.map((node) => node.target.join(" ")),
    }));
  expect(blocking).toEqual([]);
}

/** Every test that uses `page` also fails on console errors (including CSP violations), HTTP errors and failed requests outside /api/, and axe violations. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
        problems.push(message.text());
      }
    });
    page.on("response", (response) => {
      if (response.status() >= 400 && !new URL(response.url()).pathname.startsWith("/api/")) {
        problems.push(`${String(response.status())} ${response.url()}`);
      }
    });
    page.on("requestfailed", (request) => {
      const reason = request.failure()?.errorText ?? "failed";
      if (!new URL(request.url()).pathname.startsWith("/api/") && !/abort|cancel/i.test(reason)) {
        problems.push(`${reason} ${request.url()}`);
      }
    });
    page.on("pageerror", (error) => {
      problems.push(error.message);
    });
    await use(page);
    expect(problems).toEqual([]);
    await expectAccessible(page);
  },
});

export { expect };
