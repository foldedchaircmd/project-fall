# Claude Session Protocol — Project Frontline

Use this protocol for every coding session.

## Session budget
- Active work window: 12–15 minutes.
- Absolute stop: 17 minutes.
- Token budget: target 6,000–7,000 generated tokens; hard ceiling 8,000 generated tokens for one session.
- Do not spend the budget on repeated repository audits, architecture essays, or progress narration.
- If a task cannot be completed safely within the budget, deliver one coherent, committed slice and record the exact next step. Never leave broken half-edits.

## One objective per session
- Read `PROJECT_MEMORY.md` and `HANDOFF.md` first.
- State one concrete objective that fits this session.
- Implement that objective directly.
- Do not add unrelated systems or expand scope mid-session.

## Required work loop
1. Inspect only the files needed for the selected task.
2. Make the smallest complete implementation that produces meaningful gameplay value.
3. Run focused tests and relevant typecheck/build checks.
4. Do not perform browser verification. The player owns all browser testing and visual approval; provide the deployed preview link and wait for the player's screenshots or feedback.
5. Fix code/test issues discovered by automated checks within the session.
6. Commit and push to the current feature branch.
7. Update `PROJECT_MEMORY.md` with implementation, automated checks, anything not verified by the player, commit SHA, and the single next task.

## Verification honesty
- Distinguish clearly between passed, failed, and blocked automated checks.
- A successful TypeScript check is not a successful production build; report them separately.
- Browser verification and visual approval belong to the player. Do not launch browser automation, inspect a gameplay session, or claim gameplay/visual/performance verification.
- Automated test results do not prove that a feature looks or feels correct in the browser; leave that judgement to the player.
- If the test runner or build environment is unavailable, explain the precise limitation and do not fabricate a result.

## Git safety
- Work only in `foldedchaircmd/project-fall` and the explicitly intended feature branch.
- Keep changes on a feature branch and use the draft PR for review.
- Never force-push, reset, clean, rewrite history, or overwrite user work.
- Never push to any legacy Project Frontline repository.
- Finish with a real commit and push. Report the commit SHA and PR link.

## Communication
End every session with only:
- what changed;
- what was actually tested and the result;
- what could not be verified;
- commit SHA and PR link;
- one exact next task.

Do not claim the game is finished. Continue one short, verifiable development slice per session.


## Player-driven design rules
- Convert the player's screenshots and specific complaints into concrete, testable design requirements before implementation.
- Map geography, map resolution, and terrain rendering are separate concepts. Do not conflate region extent with board size.
- The player explicitly wants a designed WWII operational interface, not generic dashboard/UI generator styling.
- A click-to-destination offensive must show a real route and consume troops while advancing. Never teleport ownership to the clicked destination.
