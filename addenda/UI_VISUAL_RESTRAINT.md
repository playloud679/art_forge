# UI Visual Restraint Standard

**Specification Addendum:** `STD-ADD-UI-RESTRAINT-V1.1`

Rules that keep a user interface looking designed rather than generated. AI-written styling converges on the same look: glowing gradients, blue-tinted slate grays, the accent color everywhere, animated calls to action. Apply this addendum to any user-facing UI. Each project records its concrete tokens and a regression scan in its own style guide.

---

> **antirez style reminder:** minimalism, near-zero dependencies, efficiency, zero complexity. Visual minimalism is the antirez style applied to pixels: fewer colors, fewer effects, less noise.

## 1. Color

- **One accent**, reserved for the primary action of a view, keyboard focus, the selected/checked state and data series. Titles, metric values, counts, badges, tab labels and selected menu items stay neutral.
- **One neutral gray ramp**, defined as tokens (CSS variables). Do not use the blue-tinted slate grays that ship as framework defaults (for example `#94a3b8`, `#cbd5e1`, `#e2e8f0`, `#f8fafc`) unless the brand calls for them.
- Components reference tokens, not literal hex values. Keep the framework theme (for example `.streamlit/config.toml`) on the same values.
- Logo and illustration colors are artwork, not UI colors.

## 2. Effects

Do not add, and remove when found:

- gradients on buttons, cards, banners or active tabs;
- colored glows (blurred `box-shadow`), `text-shadow`, sheen sweeps, pulsing or looping animations;
- hover lift or zoom (`translateY`, `scale`);
- `backdrop-filter` blur on bars and panels.

Allowed: a thin, unblurred focus ring; color or border changes on hover; motion that conveys a state change (opening a panel), not decoration.

## 3. Copy and controls

- Commercial calls to action (upgrade, subscribe) are ordinary primary buttons. Urgency is a flat tinted message, never an animation.
- No hype banners or status theatre ("NETWORK ONLINE", "TECH VIEW").
- No decorative arrows or emoji appended to action labels.
- Uppercase with letter-spacing only for tiny labels, never for buttons or headings.
- Active states are a flat outline or underline, not a gradient or a thick inset bar.
- Each fact appears once per screen, where it is used.
- On a working screen a note takes one line; its explanation goes to a tooltip. A multi-line note costs the chart its room and can make the page scroll.
- Onboarding tips on a working screen are one line; a multi-point card belongs to an empty state, not above results.

## 4. Responsive first screen

- On a phone, the first screen shows what the product is and its primary entry points; navigation drawers start collapsed on small viewports.
- A collapsed drawer leaves no visible strip and returns its width to the content. Re-check the framework's collapse behavior whenever custom CSS changes drawer widths.

## 5. Verification

- Unit tests and headless app tests do not see CSS. Inspect visual changes in a real headless browser at a desktop width (for example 1440×900) and a phone width (for example 390×844), with drawers both open and closed.
- Keep a grep-able regression scan for the forbidden patterns in the project style guide, and list known residuals with their location instead of hiding them.
