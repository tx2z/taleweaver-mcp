# Design

## Context

All styles are in `site/assets/css/main.css`, with colours as custom properties and a dark override. Links and the toggle use `--link` with an underline, the brand uses `--fg` without one, and the copy button is `--bg` on `--gold`.

## Goals / Non-Goals

**Goals:** reuse the existing colours, so contrast is already known in both schemes.

**Non-Goals:** no new palette entries.

## Decisions

- **Links and toggle on hover:** colour `--fg` and a 3px underline. In dark, `--fg` and `--link` differ by only 1.4:1, so the underline carries the change. The same rule underlines the brand, whose colour is already `--fg`.
- **Copy button on hover:** background `--fg`, text stays `--bg`.
- **Contrast of the hover text** (computed from the tokens; AA needs 4.5:1):

  | Pair | Light | Dark |
  |---|---|---|
  | `--fg` on `--bg` (links, brand; the button is the same pair inverted) | 15.8 | 13.9 |
  | `--fg` on `--card` (links and toggle in boxes) | 17.0 | 13.4 |

- **Hover rules sit inside `@media (hover: hover)`**, so a tap does not leave a control looking hovered on a touch screen.
- **Selector order:** the toggle's rule must match the specificity of `.manual summary` and come after it.
- **Touch:** `touch-action: manipulation` on `.copy` and `.manual summary`. `-webkit-tap-highlight-color` is set once on `:root` (it is inherited) to `--link` at 30% opacity through `color-mix`, so it follows the scheme. Alternative: `transparent`; rejected, because it removes the only feedback a tap on a link gives.
- **Brand:** `translate="no"` on the `.brand` link in `baseof.html`, which every page uses.

## Risks / Trade-offs

- [Desktop WebKit may not expose the tap highlight in computed styles] → that assertion runs on Chromium only.
- [The flash of the highlight itself cannot be asserted] → the test checks the colour the browser will use, in both schemes.
