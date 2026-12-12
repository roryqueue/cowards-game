# Phase 265 — UI Review

**Audited:** 2026-12-12

**Baseline:** Approved 265-UI-SPEC.md, private offline retest only (STATE.md, December 12 scope cut).

**Screenshots:** Not captured. Code-only review of the template; no private recordings opened. Browser checks are separate.

## Pillar Scores

| Pillar | Score | Key finding |
|---|---|---|
| Copywriting | 3/4 | Frame labels are complete only for assistive technology. |
| Visuals | 3/4 | The recorded choice loses contrast when selected for preview. |
| Color | 3/4 | Accent use is restrained; panel and label colors depart from the contract. |
| Typography | 3/4 | Restore inherits the large arrow style; STONE shrinks below 9px at 320px. |
| Spacing | 3/4 | Columns and breakpoint match; slider height and section spacing do not. |
| Experience Design | 3/4 | The range value is one behind the visible frame number. |

**Overall: 18/24. No BLOCKER identified in the template.** This does not certify the sample data, replay fidelity or any league requirement.

## Top 3 Priority Fixes

1. **Align frame numbers.** Set the slider’s `aria-valuetext` to the displayed one-based frame count on every render.
2. **Keep the recorded marker visible.** Use a dark underline on a pale selected button so selecting the recorded Action does not obscure its marker.
3. **Separate text controls from board glyphs.** Limit the 20px override to direction buttons, restore the 14px label style on Restore recording, and test an 11px minimum for the STONE glyph in a 24px cell.

## Detailed Findings

All line references below are to `tools/retest/board.html`.

### 1. Copywriting (3/4)

**WARNING** — Lines 81–85, 102, 117–120 and 204 match the privacy, primary CTA, restore, scope, error and empty copy. “Previous” and “Next” omit “frame” visually, while separate Action steps appear at line 111. Show the full accessible labels on screen.

### 2. Visuals (3/4)

**WARNING** — Lines 58–59, 114 and 212–215 allow recorded and pressed styles simultaneously. The white underline against #c5dbec is faint. Team shapes, stripes, facing arrows, FALLEN totals and named direction buttons otherwise provide non-color cues (37–46, 90–95, 135–140, 163–176).

### 3. Color (3/4)

**WARNING** — Four gold references cover focus, Play, changed cells and their key (27–28, 38, 52). The dark background dominates by design; exact 60/30/10 coverage was not measured. Panels use #17232e and labels #b7c7d6 (9–16, 53). Use the approved panel and text tokens or document these secondary shades.

### 4. Typography (3/4)

**WARNING** — The four text roles use 14/16/20/28px and 400/600 as specified (11–15). The broad 20px selector also enlarges Restore recording (62–63, 117). Board glyphs use bold and container sizing (40–44); at 320px minus 32px padding, 3cqw is 8.64px.

### 5. Spacing (3/4)

**WARNING** — The 12×12 grid, 528px cap, wrapping controls, 24px column gap and 768px breakpoint match (17–23, 31–32, 65–76). Increase the slider from 32px to 48px, panel separation from 16px to 32px and mobile panel padding from 8px to 16px (30, 54, 71). Recheck wrapping at 320px.

### 6. Experience Design (3/4)

**WARNING** — Lines 99–100, 194–195 and 256 expose a zero-based slider value beside a one-based label. Navigation pauses and clears previews, Restore preserves the cursor, boundaries and absent jumps disable, playback stops, and empty samples show recovery copy (197–204, 216–236, 247–276). Embedded data needs no loading request or destructive confirmation (5, 126). Four samples, legal projections, eight Soldiers per edge and in-bounds positions depend on the generated data and were not verified here.

## Files Audited

- `tools/retest/board.html` against `265-UI-SPEC.md`.
- Scope and privacy context only: `.planning/STATE.md`, `265-CONTEXT.md`, `265-16-PLAN.md`, `265-16-SUMMARY.md`.

## Follow-up

Applied all three priority fixes, visible frame labels, a 48px slider, 32px panel separation and 16px mobile padding. The secondary panel shade #17232e distinguishes containers from controls. Muted labels #b7c7d6 distinguish hints from primary text. The original audit score stands.
