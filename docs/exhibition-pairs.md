# Author instructions · 2.6.0

Design an autonomous TypeScript Strategy to win against an unknown finalist on Smoke. The two fixed practice opponents are trained Cautious and Pincer. Your initial submission plays both from the same two openings, once on each side and once with each initial initiative. After feedback you have one revision. Revised practice repeats your openings. The final is against a fresh rival revision in all four side and initiative combinations. Both stages use Structured orders and Stone cover.

## Equal allowance

- Use one fresh author context. Each stage allows one response of up to 8,000 output tokens including a private note, and one UTF-8 TypeScript file up to 65,536 bytes.
- Initially read only the supplied brief, interface and example. At revision you may also read your own initial submission, note and results.json. Only local text reads and submission writes are allowed. No search, other files, tests, code execution, network, outside advice, extra prompts or live input.
- Write complete raw TypeScript without fences to initial.ts, then, when asked, revision.ts. Separately supply initial.txt and revision.txt, each a private unscored note of up to 500 characters with your intended tactic and a predicted weakness. In the revision note name one observation, your change and a tradeoff. Disclose any extra assistance separately.
- Your feedback covers four practice starts. Each gives the opponent, side and initial initiative. Losses count first departures from ACTIVE. Phase counts are taken after contraction or at Match end. Push counts are your attempts. Up to three examples show a public board and recent Actions. They do not establish causation.

## Play

Smoke is empty and spans 0–11 inclusive. Positive x goes right and positive y goes down. Blue starts facing UP at x 2–9 on y 11 and Orange faces DOWN at the same x on y 0. A win earns 1, a draw ½ and a loss 0. Practice change and final results are separate.
