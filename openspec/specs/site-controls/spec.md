# site-controls Specification

## Purpose
The links, controls and header brand of the public site respond clearly to mouse, touch and keyboard, and automatic page translation leaves the product name alone.

## Requirements

### Requirement: Hover state

With a mouse, every link, the copy button and the manual instructions toggle SHALL change appearance while the pointer is over them, in light and dark. The change MUST be immediate, without animation, and text MUST keep a contrast of at least 4.5:1.

#### Scenario: Link or toggle

- **WHEN** the pointer moves over a link, the header brand or the toggle
- **THEN** its underline appears or becomes thicker at once, and its text keeps at least 4.5:1

#### Scenario: Copy button

- **WHEN** the pointer moves over the copy button
- **THEN** its background changes at once, and its label keeps at least 4.5:1

#### Scenario: Pointer leaves

- **WHEN** the pointer leaves the element
- **THEN** it looks as it did before

### Requirement: No hover state on touch screens

On a device whose main input cannot hover, a tap MUST NOT leave a link, the copy button or the toggle in its hover state.

#### Scenario: Tap on the copy button

- **WHEN** a visitor taps the copy button on a touch screen
- **THEN** its background is the same as before the tap

### Requirement: Focus outline

A link, the copy button and the toggle SHALL show a solid 3px outline, 3px away from the element, in the site's focus colour when they get keyboard focus, whether or not the pointer is over them.

#### Scenario: Keyboard focus

- **WHEN** a visitor reaches one of them with the keyboard
- **THEN** the outline shows

#### Scenario: Focus and hover together

- **WHEN** the focused element is also under the pointer
- **THEN** the same outline shows

### Requirement: Touch behaviour

The copy button and the toggle SHALL NOT trigger double-tap zoom, while scrolling and pinch zoom keep working from them. The tap highlight MUST use a translucent version of the site's link colour, in light and dark.

#### Scenario: Tap on a control

- **WHEN** a visitor taps the copy button or the toggle twice quickly
- **THEN** the page does not zoom

#### Scenario: Highlight colour

- **WHEN** a visitor taps a link or a control in light or dark
- **THEN** the highlight uses the link colour of that scheme

### Requirement: Protected brand name

The header brand SHALL be marked as not translatable on every page, in English and Spanish, the 404 page included.

#### Scenario: Any page

- **WHEN** a page of the site is served, in either language
- **THEN** its header brand is marked as not translatable

#### Scenario: Unknown address

- **WHEN** the 404 page is served
- **THEN** its header brand is marked as not translatable
