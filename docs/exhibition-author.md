# Author instructions · 2.5.0

Use the enclosed game rules, example and TypeScript interface. Design an autonomous Strategy to win against an unknown finalist. The practice opponent is the same frozen trained Cautious for both authors.

## Equal allowance

- Work independently in one fresh author context. Each stage allows one response, up to 8,000 output tokens including a short private note, and one UTF-8 TypeScript file up to 65,536 bytes. The operator can check bytes and the number of author turns. Exact token use may be unavailable.
- Read only this packet initially. For revision use your own initial file, your note and your own results.json. No extra prompts, test runs, code execution, search, other files, outside advice, network or live input. Local text reads and writing your submission are the only permitted tool operations. Spectator replay files are for the operator.
- Write complete raw TypeScript without fences to initial.ts, then, when asked, revision.ts. A separate plain text note of up to 500 characters per stage describes your intended tactic and predicted weakness. In the revision note identify one observation, what you changed and a tradeoff. Notes are private and unscored. Disclose any extra assistance separately.
- Your revision packet has eight openings, grouped by arena. Start labels give your side and initial initiative. Losses count the first transition out of ACTIVE. Phase counts are taken after contraction or at Match end. Pushes count your attempts. Up to three exchanges show public positions and recent Actions from both sides. The examples cover selected events, with no claim about causation. No final evidence will be released before both revisions lock.

## Input details

The Round quota is `activationCount`. Each team activates that many distinct Soldiers or every ACTIVE Soldier if fewer remain. Valid orders keep their order and objectives. The engine adds unselected ACTIVE Soldiers in ascending number order to fill empty slots. Your SoldierBrain must handle a missing objective, including on automatically filled slots.

Positions use the original coordinates throughout contraction. The current bounds are inclusive. A Soldier can have a null position. Only ACTIVE Soldiers can act. The Awareness Grid is row-major with the center at index 12. Cycle indices run from 0 through 11. A successful MOVE faces its direction. For an occupied destination, compare the target’s facing to the direction of movement. Only a perpendicular target can be pushed. A pushed Soldier keeps its facing and loses its successful move history. A TURN leaves that history unchanged. Neither pushing a Soldier nor a blocked attempt gives the displaced or blocked Soldier an Advance.

Supply both memory fields on their respective returns. Each starts at null for its own player or Soldier in every Match. For example, a Soldier can count calls with `soldierMemory: (input.soldierMemory === null ? 0 : input.soldierMemory) + 1`. Return the input value to keep it across Activations or null to clear it. Use `input.startingSide === "bottom" ? "UP" : "DOWN"` to advance toward the opposite starting row.

Keep helper functions self-contained. The isolated validator rejects system APIs and certain identifiers even in comments, including process, crypto, performance and Buffer. The example illustrates the contract. You may choose any legal tactics.
