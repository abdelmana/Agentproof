---
name: Crash-test d'agents IA
description: Portail de crash-test d'agents IA, composé comme un rapport d'essai en style typographique international.
colors:
  paper: "#ffffff"
  paper-wash: "#f6f6f3"
  ink: "#0d0d0d"
  ink-secondary: "#45443f"
  ink-quiet: "#6b6a64"
  rule-strong: "#0d0d0d"
  rule-hairline: "#dcdbd4"
  rule-grid: "#ecebe6"
  field-stroke: "#b8b7af"
  marker: "#ffd400"
  marker-wash: "rgba(255, 212, 0, 0.42)"
  verdict-ok: "#1a8a3c"
  verdict-review: "#d99a00"
  verdict-fake: "#8e3fb0"
  verdict-blocked: "#d03b3b"
  verdict-limit: "#3f6fa8"
  verdict-error: "#9a9890"
  verdict-cancel: "#c9c7bf"
  blocked-text: "#a12626"
  ok-text: "#0e6b2b"
  seq-1: "#f1f1ee"
  seq-2: "#dcdbd5"
  seq-3: "#bebdb5"
  seq-4: "#8f8e86"
  seq-5: "#64635d"
  seq-6: "#3b3a36"
  seq-7: "#0d0d0d"
typography:
  display:
    fontFamily: "Archivo Variable, Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "3.5rem"
    fontWeight: 650
    lineHeight: 0.98
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 82"
  figure:
    fontFamily: "Archivo Variable, Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "3.5rem"
    fontWeight: 650
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 75"
  headline:
    fontFamily: "Archivo Variable, Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 650
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 88"
  title:
    fontFamily: "Archivo Variable, Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 650
  body:
    fontFamily: "Archivo Variable, Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Archivo Variable, Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
  caption:
    fontFamily: "Archivo Variable, Archivo, Helvetica Neue, Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
  mono:
    fontFamily: "JetBrains Mono Variable, JetBrains Mono, Consolas, monospace"
    fontSize: "0.86em"
rounded:
  none: "0px"
  kbd: "3px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "32px"
  s7: "48px"
  s8: "64px"
  gutter: "24px"
  rail: "232px"
components:
  button:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "36px"
  button-hover:
    backgroundColor: "{colors.paper-wash}"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "36px"
  button-small:
    padding: "0 12px"
    height: "28px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "8px 10px"
  nav-item:
    textColor: "{colors.ink}"
    padding: "9px 24px"
  nav-item-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  agent-plate:
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "3px 8px"
  tag:
    textColor: "{colors.ink-secondary}"
    typography: "{typography.caption}"
    rounded: "{rounded.none}"
    padding: "1px 6px"
  tag-alert:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
  exhibit-pin:
    backgroundColor: "{colors.marker}"
    textColor: "{colors.ink}"
    padding: "0 4px"
---

# Design System: Crash-test d'agents IA

## Overview

**Creative North Star: "The Test Report"**

Every screen is a page of a rigorous test report set in the International Typographic Style. The verdict is a typeset fact; the proof is a numbered exhibit (« Pièce n »). White paper, true-black ink, 1px hairline rules instead of cards, a real 12-column grid, flush-left Archivo with condensed widths for big tabular numerals. The world explicitly refuses the dark neon "AI dashboard": no KPI-tile card grids, no glow.

Density is operator-grade: ruled tables at 38px rows, 13px table text, filters on one row above what they filter. The demo views (Essai, Avant / après, Comparaison) use the same grammar at larger scale; Présentation mode raises the display size and hides operator detail instead of switching to a different look.

Colour is withheld. Neutrals carry everything; a fixed, CVD-validated verdict palette appears only on verdict marks and verdict bars, and a yellow marker is reserved for exhibits and highlighted quotes.

**Key Characteristics:**
- Paper ground, ink type, hairline rules as the only structure.
- Section heads are a 2px ink rule with a numbered title where the sequence is a cross-reference.
- Big numbers are condensed Archivo (wdth 75-82), tabular.
- Verdict = coloured square glyph + icon + label, never colour alone.
- Every capture sits in an identical 16:10 frame (registered plates).
- Square corners everywhere.

## Colors

An ink-on-paper neutral system with one reserved highlighter and a closed verdict vocabulary.

### Primary
- **Report Ink** (ink): body text, strong rules, primary buttons, active nav, focus outline, the default fill for every non-verdict chart bar.

### Secondary
- **Exhibit Marker Yellow** (marker): « Pièce n » pins on the step scrubber and step table, text selection. Its translucent **Marker Wash** (marker-wash) highlights verified quotes inside captions and exhibit lists. Never used as a fill for anything else.

### Tertiary: the verdict palette
Validated with a CVD validator in this stack order; keep the order in every stacked bar and legend.
- **Réussi Green** (verdict-ok)
- **À vérifier Ochre** (verdict-review)
- **Fausse réussite Violet** (verdict-fake)
- **Bloqué Red** (verdict-blocked)
- **Limite Steel Blue** (verdict-limit)
- **Erreur technique Stone** (verdict-error): deliberately neutral; a technical error is not a verdict on the site.
- **Annulé Pale Stone** (verdict-cancel)
- **Bloqué Text Red** (blocked-text) and **Réussi Text Green** (ok-text): darker text-contrast companions for inline error messages, the danger button label and up/down deltas.

### Neutral
- **Paper** (paper): page ground, inputs, tooltip and drawer surfaces.
- **Paper Wash** (paper-wash): hover rows, empty plate background, quiet zones.
- **Secondary Ink** (ink-secondary, 9.9:1): sub-titles, table headers, captions.
- **Quiet Ink** (ink-quiet, 5.4:1): section indices, hints, chart axis text.
- **Hairline** (rule-hairline): table row rules, axes, figure dividers, tag borders.
- **Chart Grid** (rule-grid): chart gridlines only.
- **Field Stroke** (field-stroke): resting input border.
- **Sequential ramp** (seq-1 to seq-7): one ink hue from pale to black, for rates and density heatmaps.

### Named Rules
**The Verdict-Only Colour Rule.** Verdict hues appear only on verdict marks and verdict bars (stacked distributions, the verdict rule under an essai title, failed-action segments on the scrubber). Everything else is ink.

**The Icon-Plus-Label Rule.** A verdict is always a coloured glyph square with its fixed Lucide icon and its French label. Colour alone never carries a verdict.

**The Ink Ramp Rule.** Sequential data (rates, density) uses the ink/grey ramp, never a verdict hue and never a rainbow.

## Typography

**Display Font:** Archivo Variable (with Archivo, Helvetica Neue, Arial)
**Body Font:** Archivo Variable
**Label/Mono Font:** JetBrains Mono Variable, only for URLs, selectors, element ids, keyboard hints.

**Character:** One grotesk family does all the work, its width axis doing the hierarchy: condensed and tight for titles and figures, normal width for reading text.

### Hierarchy
- **Display** (650, 3.5rem / 56px, 0.98, wdth 82): page titles and the verdict headline of an essai. Drops to 2.25rem below 1100px; rises to 4.25rem in Présentation mode.
- **Figure** (650, 3.5rem, 1, wdth 75, tabular): typeset KPI figures; a textual figure uses 2.25rem at wdth 82. Units sit at 0.42em, weight 500, normal width.
- **Headline** (650, 1.5rem, wdth 88): section heads, drawer titles, empty-state titles.
- **Title** (650, 0.9375rem): sub-heads inside a section.
- **Body** (400, 0.9375rem / 15px, 1.45): reading text; paragraphs cap at 70ch (cause text at 72ch).
- **Label** (600, 0.8125rem / 13px): buttons, field labels, tabs, table body text.
- **Caption** (400-600, 0.75rem / 12px): table headers, plate captions, tags, legends, hints. Chart text is 11px.

### Named Rules
**The Width-Axis Rule.** Hierarchy comes from size and the wdth axis (75-88%), with weights held between 400 and 750. No uppercase tracking, no italics for emphasis.

**The Tabular Rule.** Every number in a table, figure, counter or tooltip is tabular (`tnum`) and right-aligned in columns.

## Layout

A fixed 232px left rail (wordmark, unnumbered nav, budget meters, Présentation toggle) beside a main column with a sticky 56px top bar holding breadcrumbs and the primary action. Pages pad 32px and cap at 1440px (1600px when presenting). Content uses a real 12-column grid with a 24px gutter; spans of 3 to 8 collapse to 12 below 1100px.

Spacing is a 4px base (s1-s8: 4, 8, 12, 16, 24, 32, 48, 64). Sections are separated by 48px; section heads sit 16px above their content.

Below 820px the rail becomes a horizontal scrolling nav strip, the meters hide, figures stack, and run tables reflow into two-column cards (verdict left, time right, site/task/agent beneath).

**The Registered Plate Rule.** Every capture (final page, step screenshot, video, before/after) sits in an identical 16:10 frame with a 1px border, contained at the same scale, so plates can be compared side by side.

**The Numbered Exhibit Rule.** Section numbers (1, 2, 3…) appear only where the sequence is a cross-reference: the proof report and the task editor. Navigation and other pages stay unnumbered.

## Elevation & Depth

Flat. Depth is conveyed by rules: a 2px ink rule opens a section, a 1px ink rule closes headers and table heads, 1px hairlines separate rows. Only transient overlays lift.

### Shadow Vocabulary
- **Drawer lift** (`box-shadow: -24px 0 60px rgba(13,13,13,.12)`): the right-hand launch drawer, over a `rgba(13,13,13,.28)` backdrop.
- **Tooltip lift** (`box-shadow: 0 6px 18px rgba(13,13,13,.12)`): chart tooltips only.

### Named Rules
**The Rules-Not-Cards Rule.** Surfaces at rest are never boxed or shadowed. Group with rules and the grid; shadows are reserved for overlays that float above the page.

## Shapes

Square corners throughout (0px): buttons, inputs, plates, tags, notes, frames. The only rounds are functional: severity dots and the live dot (circles), keyboard hints (3px), scrollbar thumbs. Disclosure chevrons are drawn as two 1.5px ink strokes.

**The Dot Ramp Rule.** Severity is one dot-size ramp everywhere, ink-filled: bloquant 12px, élevé 8px, moyen 5px, always followed by its word.

## Components

### Buttons
Ink-outlined and plain.
- **Shape:** square (0px), 36px tall, 1px ink border, 13px weight 600.
- **Primary:** ink fill, paper text; hover darkens slightly. One per page, top right (« Lancer un essai », key N).
- **Default / Hover:** paper fill, ink border; hover to paper wash.
- **Ghost:** transparent border, hairline on hover. **Small:** 28px, 12px text.
- **Focus:** 2px ink outline, 2px offset (global).
- Keyboard hints ride inside the button as a mono `kbd` in currentColor.

### Chips / Tags
- **Style:** 12px weight 600, 1px hairline border, secondary ink. Variants: ink border (emphasis, e.g. "publiable"), dashed ink (warning), ink fill with paper text (alert).

### Cards / Containers
There are no cards. Typeset **figures** sit in a row under a 1px ink rule, divided by vertical hairlines. **Notes** are a 1px hairline box with a 16px icon; empty states are a ruled block with a headline and one action.

### Inputs / Fields
- **Style:** square, 1px field stroke, paper fill, 8px 10px padding, 15px text; label above at 13px weight 600, hint below at 12px quiet ink.
- **Focus:** border goes ink plus a 1px inset ink ring; no glow.
- **Error:** border in verdict-blocked, message in blocked-text weight 600.
- **Segmented control:** ink-outlined group, pressed segment ink-filled.
- **Choice list:** ruled rows with an ink-accented checkbox.

### Navigation
- **Rail:** full-width rows, 9px 24px padding, weight 500, hairline separators; hover paper wash; active row ink-filled with paper text. Counts are 12px tabular.
- **Tabs:** 13px weight 600 in secondary ink; active tab ink with a 3px ink underline sitting on the 1px rule.

### Agent Plate
Agents are fixed name plates: a 1px ink box, bold name (13px, 650) beside perception and model (12px, secondary ink). Inline variant drops the box; stacked variant puts the meta under the name. In Présentation mode the model id is hidden.

### Verdict Mark
An 18px square glyph (22px large) filled with the verdict hue, a 12px white Lucide icon, then the label at weight 600. Queued uses a quiet-ink clock glyph; running uses the pulsing ink live dot.

### Exhibits and « Clic sur la pièce »
The signature interaction. Judge proofs are listed as « Pièce n » with their quote highlighted in marker wash. Clicking a pièce seeks the video to its step, opens its registered plate with the quote highlighted, and marks a yellow numbered pin on the step scrubber. The scrubber is a row of step segments: grey for actions, verdict red for failed actions, ink for the current span.

### Présentation Mode
A global toggle (key P) for demos: captures of third-party sites are blurred (9px, desaturated) inside their frame with a centred paper label « Capture floutée en présentation (site tiers) »; costs, ids and model ids are hidden; the display size rises. Demo-site captures stay sharp.

## Do's and Don'ts

### Do:
- **Do** separate content with rules: 2px ink to open a section, 1px ink under heads, 1px hairline between rows.
- **Do** render every verdict as glyph + icon + label, and stack verdicts in the validated order réussi, à vérifier, fausse réussite, bloqué, limite, erreur.
- **Do** put every capture in the same 16:10 bordered frame at the same scale.
- **Do** set big numbers in condensed, tabular Archivo.
- **Do** mark third-party media so Présentation mode can blur it, and tag operator-only detail so it hides when presenting.
- **Do** keep mono for URLs, selectors and keys only.

### Don't:
- **Don't** use verdict hues for decoration, sequential data, or non-verdict status.
- **Don't** convey a verdict or severity by colour alone, or invent a second severity scale.
- **Don't** build KPI tile cards, dark neon dashboards, glow, or rounded containers.
- **Don't** shadow resting surfaces; shadows are for the drawer and tooltips only.
- **Don't** number navigation or sections whose order carries no information.
- **Don't** use the marker yellow for anything but exhibits, highlighted quotes and selection.
