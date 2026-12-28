---
id: brand-identity
title: Brand identity kit
version: 3
status: active
owner: Nathaniel Houk
effective_date: 2026-12-24
supersedes: null
---

# Brand identity kit

Epsilon looks like well-made hardware: flat colour, black lines, hard shadows, and one lit panel. Every Epsilon site and app uses this kit, with the exceptions under [Scope](#scope).

Nate made the main choices (logo, neon, accents, Penpot) on 24 December 2026. Penpot is the only source of truth for design. That replaces `knowledge` shared decision 0058, which kept design in code only.

## Naming and brand architecture

**Epsilon** (10/10) is the parent and master brand. Its short name is internationally recognizable across technology and creative work.

**Made by Epsilon** (9/10) is our public brand signature and trading name. Use it when signing our work and link to [madebyepsilon.com](https://madebyepsilon.com).

### Portfolio

The Epsilon portfolio includes Made by Epsilon, CEO by Epsilon, Epsilon Code, Epsilon OS, Epsilon Records, AudioKit, LabelKit, Epsilon Chess and Epsilon Audio.

### Startup applications before incorporation

Use these exact entries while the startup is unincorporated.

| Field | Entry |
| --- | --- |
| Company | Epsilon |
| Trading name | Made by Epsilon |
| Website | https://madebyepsilon.com |
| Status | Unincorporated startup |
| Founder & CEO | Nathaniel J. Houk |

### Possible future corporate name

**Epsilon Industries** (8/10) is a prospective corporate name only. Both **Epsilon Industries B.V.** and **Epsilon Industries, Inc.** are candidates subject to name availability and trademark clearance. Do not use any of these names on current applications.

After incorporation, use the exact registered name for all legal and financial purposes.

## Scope

Nate decided this on 25 December 2026.

- The EpsilonKit app follows the kit fully.
- Offsuit uses the kit for its site, menus and pages. Only the game table may keep its own card-room look.
- The P = NP site and the Epsilon Chess book keep their own design. The kit does not apply to them.

## Penpot comes first

Brand values are edited only in Penpot. `tokens.json` is exported from Penpot and is never edited by hand. `build.mjs` generates `tokens.css` from it.

**This starts once the round trip works:** load `tokens.json` into Penpot, export it, convert it, and get an identical `tokens.css`. Until then, a value changes by pull request to `tokens.json`.

1. **Change it in Penpot.** The Epsilon brand file holds every value as a variable, plus the components and screens.
2. **Export it.** The keeper exports the variables from Penpot, and a converter writes `tokens.json`. The converter fails on a missing, extra or renamed token and on invalid CSS.
3. **Build and check.** `build.mjs` generates `tokens.css`. Its check fails on a stale file, a colour pair under 4.5:1, or two product accents that look alike.
4. **Review it.** The change goes through a pull request that links the Penpot file. If a check fails, fix the value in Penpot and export again.
5. **Ship it.** Sites and apps take the new version of the tokens.

- `tokens.json`, `build.mjs` and `tokens.css` live in `organizations/brand/`, next to these policies.
- Every site and app commits the generated `tokens.css` with `tokens.lock.json`, which records its version, source commit and SHA-256. CI runs `check-tokens.mjs` and fails if they don't match. Nobody edits the copy or copies single values by hand.
- A CSS formula, such as a colour mix, is stored in Penpot as text. If designers need the colour, it also has a colour variable, and the converter fails if the two differ.
- A colour, type size, radius, border, shadow or duration written directly in a product's CSS is a bug.
- Each product sets `data-product`. That changes its accent, and the ink on it if needed. Nothing else changes.
- If Penpot and a live site differ, Penpot is right and the site is fixed.

## Palette

- Ground is a light tint of the product's accent. Surfaces are white. Lines and text are black.
- The accent is a flat fill. It is never text or link colour on a light ground.
- Light is the default and dark is a choice on the theme switch. Afterhour is the one exception: it is dark by default.
- Text on the accent uses `--on-accent`. Text on `--accent-soft` uses `--text`.
- State always has a word or icon with its colour.

| Product                                                         | Accent                    |
| --------------------------------------------------------------- | ------------------------- |
| LabelKit, Epsilon Records, Epsilon Chess, madebyepsilon.com     | Lime `#c6f432`            |
| AudioKit                                                        | Amber `#ffb547`           |
| Plugins                                                         | Malachite `#5cc3a3`       |
| Eurorack                                                        | Azurite `#4fb3e8`         |
| Afterhour                                                       | Orange `#ff693c`          |
| EpsilonKit, EpsilonKit ID, GraphKit, BenchKit, RayKit, PokerKit | Blue `#284fff`, white ink |
| JumpThru                                                        | Violet `#ae95ff`          |
| TuneMash                                                        | Pink `#ff86dc`            |
| CreativeKit                                                     | Cyan `#5fe3ee`            |
| Offsuit                                                         | Mint `#abefae`            |

Every other product uses lime until its own accent is approved here, including the Epsilon Audio page. MusicKit, DeltaKit, HFTKit, MarkAI and Epsilon Labs will each get their own accent once Nate approves the colour. Review MusicKit before it launches.

**Made by Epsilon:** every product site carries the line "Made by Epsilon" with the Epsilon mark in black on house lime `#c6f432`, whatever the product's accent. Lime is the one colour people learn as Epsilon.

## Type

- Space Grotesk for text (500) and headings (700). JetBrains Mono for code, data labels and small uppercase kickers.
- Use the `--step-*` scale. Body text is never below 16 px. Lines are at most 68 characters.
- Numbers in tables, prices and meters use tabular figures.

## Space

- Use `--space-1` to `--space-9`, on a 4 and 8 px rhythm.
- Touch targets are at least 44 by 44 px, 8 px apart. Links inside running text need 24 px.
- Nothing scrolls sideways at 320 px wide, except a deliberate scroll area.

## Borders and shadows

- Borders are 2 px. Corners are 5 px. Shadows are 4 px right and 4 px down, solid, with no blur. Dialogs use 8 px.
- Raise only what can be pressed, plus the one or two panels a screen is about.
- A pressed button moves into its shadow.
- In dark, inputs and secondary buttons get a light border so they stay visible.

## Retro and cyberpunk accents

Neobrutalism is the building. Cyberpunk is one lit sign on it.

- Neon lime, cyan and pink appear only inside a signal panel: an element marked `data-signal`, using the `--signal-*` tokens. The colours come from the footer already live on epsilonrecords.com.
- At most one signal panel per screen, such as a player or a real terminal.
- The footer is plain by default. It may be the signal panel only on a page with no other one.
- Soft glow is allowed only on neon text and icons inside a dark signal panel. This is the only exception to "no blur".
- Retro comes from real studio gear: step sequencers, meters, patch points, mono labels. It is drawn in CSS or SVG.
- No scanlines over text, glitch text, fake terminals or stock neon cities.
- LabelKit's work screens, billing and legal pages have no signal panel.

## Logo

- The Epsilon mark is the solid E in `organizations/brand/logo.svg`. It replaces the slanted-bar and thin versions. Product marks may differ: Afterhour has its A, AudioKit its waveform.
- The mark sits on a square tile with corners at 12.5% of its width. Clear space around the tile is one bar height on every side. Minimum size is 16 px.
- Use the mark in black on the accent, or in the accent on near-black. The EpsilonKit family uses white on blue. The "Made by Epsilon" line is always black on lime.
- Do not stretch, rotate, outline, recolour, add a shadow to, or animate the mark.
- The repository's licence does not cover the Epsilon name and logo, which are protected by the Epsilon Records trademark.
- Write names exactly: Epsilon, Epsilon Records, Epsilon Audio, Epsilon Labs, Epsilon Chess, LabelKit, AudioKit, EpsilonKit, EpsilonKit ID, CreativeKit, MusicKit, PokerKit, GraphKit, DeltaKit, HFTKit, BenchKit, RayKit, MarkAI, JumpThru, TuneMash, Offsuit, Afterhour, Tunistic Capital, P = NP.

## Icons

- One set per product, drawn on a 24 px grid with 2 px strokes, in the text colour.
- An icon-only button has an accessible name and a 44 px target.
- No emoji as interface icons. No mixing of filled and outlined icons in one view.

## Motion

- Motion explains a change of state, or it doesn't ship.
- Use the four durations (100, 200, 300, 500 ms), the three easings and the 124 BPM pulse.
- One signature motion per product at most. Nothing loops in a work tool.
- With reduced motion on, every duration is zero.

## Do

- Give each screen one primary action, labelled with a verb.
- Show a visible focus ring on everything that takes focus.
- Use real product data and real screenshots.
- Allow one small joke per screen on marketing pages, empty states and 404s.

## Don't

- Use gradients, blurred shadows, glass effects or thin grey rules.
- Raise every box on a page.
- Rely on colour alone to carry meaning.
- Add a new colour, font or shadow in one product. Propose it in Penpot first.
- Put jokes or decoration where people pay, sign or lose data.

## Who keeps it

- Nate approves changes to the look. A change starts in Penpot, then reaches `tokens.json` through a reviewed pull request, with a new version.
- The Design System Keeper (EPSILON-819, not yet hired) owns the Penpot file and the export, and checks on a schedule that Penpot, `tokens.json` and the live sites match.
- How components look is set in Penpot. How they behave is described in the design canon: `shared/design/components.md` in the `knowledge` repository.
