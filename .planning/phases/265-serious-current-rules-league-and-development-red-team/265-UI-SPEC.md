---
phase: 265
slug: serious-current-rules-league-and-development-red-team
status: approved
shadcn_initialized: false
preset: none
created: 2026-12-12
---

# Phase 265 — Private offline retest

## Design System

Tool: none. Preset, component and icon libraries: none. Standalone HTML in an ignored directory; native controls, inline CSS and system-ui. Use only embedded replay and projection data. No network, private file reads, Strategy code, memory, objectives or production integration (CONTEXT D-03/D-04/D-28; retest scope).

## Spacing Scale

Defaults: 4px inline gaps, 8px between controls, 16px padding, 24px columns, 32px sections, 48px control height, 64px outer margin maximum. No exceptions.

## Typography

Default size / weight / line height:

| Role | Size | Weight | Line height |
|---|---|---|---|
| Body | 16px | 400 | 1.5 |
| Label | 14px | 600 | 1.5 |
| Heading | 20px | 600 | 1.2 |
| Display | 28px | 600 | 1.2 |

## Color

Defaults: 60% #101820 background, 30% #243240 board and controls, 10% #FFD166 accent reserved for Play, focus outlines and changed cells. Text #F8FAFC. No destructive color.

## Board and controls

Always show “Private · Current rules · Incomplete sample set”. Select one of four replays; start paused. Fit the square 12×12 board within 528px, with controls alongside or stacked below at widths under 768px. Wrap controls. Keep every cell visible at 320px.

Start with eight Soldiers on each opposing edge. Show facing arrows, distinct team shapes, labeled STONE markers, shaded contracted cells and FALLEN totals per side. Keep terrain and Soldiers in bounds.

Provide keyboard-accessible Play/Pause, Previous/Next, labeled frame slider and First Push, First Backstab, First contraction jumps. Pause on navigation; disable unavailable jumps and boundary steps. Stop at sample end.

At a recorded Action, pause and preview one engine-projected MOVE, TURN or STONE from the same starting position. Compare “Recorded” and “Preview” changes, including the Cycle-end scan. Explain: “Only this Action is tested. No later turns are simulated.” Reset restores the recording at that frame. Changing sample clears preview. Never create a Match.

## Copywriting Contract

- Primary CTA: “Play replay”.
- Empty: “No preview here.” “Choose a recorded Action.”
- Error: “Replay unavailable. Select another sample.”
- Destructive confirmation: none; Reset changes only the view.

## Registry Safety

No registry or blocks. Safety gate not applicable.

## Checker Sign-Off

Reviewed 2026-12-12. All six dimensions approved with one copy recommendation adopted. Use “Restore recording”, “Previous frame” and “Next frame”. The generated page reads no local files. A separate offline builder projects only board data and single-action choices from four sampled recordings.
