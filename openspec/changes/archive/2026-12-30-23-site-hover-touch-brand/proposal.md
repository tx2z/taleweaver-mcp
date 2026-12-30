Issue: tx2z/taleweaver-mcp#23
Approved: 2026-12-30

# Proposal

## Why

The design review for v0.2.0 found that the public site's links and controls do not react to the mouse, leave touch behaviour to browser defaults, and let automatic translation change the product name in the header.

## What Changes

- Links, the copy button and the "Show manual instructions" toggle get a hover state, in light and dark, without animation.
- The copy button and the toggle respond to taps without the double-tap zoom wait, and the tap highlight uses the site's own colour.
- The header brand is excluded from automatic translation on every page, the 404 page included.

## Capabilities

### New Capabilities

- `site-controls`: how the links, controls and header brand of the public site respond to mouse, touch, keyboard and automatic translation.

### Modified Capabilities

None.

## Impact

- `site/assets/css/main.css`, `site/layouts/baseof.html` and the browser tests in `site/e2e/`.

## Out of scope

- The companion web (`web/`).
- The product name outside the header (page titles, body text).
- Pressed (`:active`) styles, animations and any change to the focus outline.

## Compatibility impact

None: no URL, content or API changes.
