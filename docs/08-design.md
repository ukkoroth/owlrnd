# 8. Design

owlrnd has two looks: the **app** (modern, blue, sans serif) and the **exam paper** (white, black ink, serif). Match the screenshots.

## Brand

- Name: **owlrnd**, always lower case. No owl imagery in the logo.
- Logo: eight squares forming an "o" on a 4 × 4 grid, deepening in colour as they go round, beside the outlined wordmark. Use the kit in `public/brand/` (guide: `docs/brand/logo-kit.md`): the on-blue version on the sidebar, sign-in panel and site header, the light version on white. About 30px tall in headers; keep one grid square of clear space.

## Type

| Use | Font | Notes |
| --- | --- | --- |
| Everything in the app | Inter, with a system sans-serif fallback | Body 15–16px; headings 600 weight |
| Exam questions, answer options and typed answers on the paper | STIX Two Text, with Times New Roman as fallback | Questions 16–17px |
| Exam top bar, buttons, page navigation, dialogs | Inter | These are app controls, not part of the paper |

Never shrink exam text below 16px to fit (rules §5).

## Colour: app screens

| Use | Colour |
| --- | --- |
| Page background | `#F3F7FF` |
| Cards, inputs, message boxes | `#FFFFFF` |
| Sidebar and dark panels | `#1E40AF` |
| Buttons, links, highlights, today's bar | `#2563EB` |
| Text | `#132C6B` |
| Secondary text | `#4A5F8A` |
| Borders and rules | `#CFDDF5` |
| Input borders | `#A9BCE0` |
| Pale fills (tags, untested topics) | `#DCE9FF`, `#E3ECFB` |
| Needs work, errors, delete | `#B3261E` border, `#FBEAE8` fill, `#8C1D18` text |
| Topic strip: mastered topic *(owner, 2026-12-18)* | `#2E7D32` (green); strong topics and the fill inside a needs-work topic (the share of its last 5 answers that were right; owner, 2027-01-02) stay `#2563EB` |
| The missing piece button (white text and bulb icon) | `#6D28D9`, hover `#5B21B6` |
| The missing piece card note | `#FFF8EE` fill, `#B86E12` left border |

Activity grid shades, fewest to most: `#E3ECFB`, `#BBD2FB`, `#7FA9F5`, `#3F7CEB`, `#1E40AF`.

**Track drawings** *(owner, 2027-01-02)*: flat shapes on the track's pale fill, 104px high across the top of a card, 48 × 36px beside a name. Dark = the track's text colour, main = its border colour, soft = a mix of border and fill, plus white and `#FFC94D` for a small accent.

## Colour: exam paper

| Use | Colour |
| --- | --- |
| Background | `#FFFFFF` |
| Text | `#111111` |
| Secondary text | `#4D4D4D` |
| Rules | `#BDBAB0` |
| Option circles | `#8A8880` |
| Selected and correct answers; Submit button | `#172F73` (dark blue) |
| Wrong answers | `#B3261E` |

## Shape and spacing

- Corners nearly square: 2px radius on cards, buttons and inputs.
- No drop shadows, gradients or emoji.
- Touch targets at least 44px high.
- Cards: 1px border, 18–24px padding.
- Content width up to about 1000px on app screens and 1240px on exam papers.

## Components

- **Sidebar** (student and parent): logo, menu items (active item white with blue text), then at the bottom the points box (students only) and the **profile button** (avatar, name, role, chevron) that opens a small menu with Profile and Sign out.
- **Buttons:** primary (filled blue), outline (dark border), danger (red border), disabled (pale border and text).
- **Exam option:** a lettered circle (A–D) and the option text. No box around options; a thin outline on hover or keyboard focus; the selected circle fills dark blue.
- **Track card** *(owner, 2027-01-02, rules §9j)*: `TrackTile`, fixed rows: drawing 104px with the score ring (68px, arc in the track's border colour) and the Ready stamp, tags, name, topic strip, Next box, button 46px, links. The same height everywhere; class `tile-rows`.
- **Charts:** 7-day bar chart and 26-week activity grid (rules §9).
- **Chat:** parent messages right-aligned in a thin box labelled "You"; AI replies left-aligned as plain text labelled "owlrnd AI"; a message box with Attach file, Take photo and Send; a track preview panel beside the chat.

## Layout

- Screenshots are drawn at 1280px wide. App pages should be fluid: the sidebar stacks above the content on narrow screens, and grids collapse to one column.
- The exam paper always fits the window (rules §5).

## Accessibility

- Real buttons, links and labelled inputs; icon-only buttons have labels.
- Text contrast at least 4.5:1.
- Colours that carry meaning also differ in shape or label (ticks and crosses, "Needs work" text), not colour alone.

## Maths *(owner, 2026-12-02)*

- Maths in questions, options, answers, explanations, flashcards and the missing piece's lesson is typeset with KaTeX, like an exam sheet: italic letters, real powers, a true minus sign. The text is stored as the AI writes it (`12x^2y^3z`) and converted when shown (`src/domain/mathText.ts`); words, lone numbers and letters, and chemical formulas (H2O) stay text. KaTeX also writes MathML for screen readers.
- A typed answer with maths reads back beside the box on wide screens ("reads as x²"), on one line so the paper never grows.

