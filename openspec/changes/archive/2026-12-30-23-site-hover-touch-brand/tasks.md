# Tasks

Tests go in `site/e2e/controls.spec.ts` and run through `make -C site e2e`.

## 1. Mouse and keyboard

- [x] 1.1 Add the hover styles; tests on the home page in light and dark: link, brand, toggle and copy button change and change back, no transition, and axe finds no contrast violation while hovering (R: Hover state)
- [x] 1.2 Test with an emulated touch device that a tap leaves the copy button's background unchanged (R: No hover state on touch screens)
- [x] 1.3 Test the outline of a link, the copy button and the toggle on keyboard focus, with and without hover; it must also pass on the current CSS (R: Focus outline)

## 2. Touch

- [x] 2.1 Set `touch-action` and the tap highlight; test the computed values in light and dark, the highlight on Chromium only (R: Touch behaviour)

## 3. Brand

- [x] 3.1 Add `translate="no"` to the brand; test every built page and the 404 page (R: Protected brand name)

## 4. Integration

- [x] 4.1 Run the pinned `web-design-guidelines` on `site/layouts` and `site/assets/css/main.css`; verify it reports none of the points of issue #23
- [x] 4.2 Run `make verify`; it passes
