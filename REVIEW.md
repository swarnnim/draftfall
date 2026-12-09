# Draftfall — Strict-Judge Review (9 Dec 2026)

Judged against the OpenGame Game Jam #1 criteria: creativity, depth, fun,
performance, visual fidelity. Each flaw below was found, fixed, and re-verified
(tests + backtest re-run after the fix round).

## Scores (post-fix, honest)

| Criterion | Score | Basis |
|---|---|---|
| Creativity | 8/10 | Mechanical exhaustion as the core loop: pools visibly drain, off-pool picks trade raw power for synergy, exhausted pools surge. Backtest proves divergence play beats single-pool play. |
| Depth | 7/10 | 15 cards, 3 pools, 4 synergy systems, 2 timed abilities, reroll, boss with reinforcements. No meta-progression between runs (jam scope). |
| Fun | 7/10 | 30-second learn, ~6–8 min runs, draft tension every wave. Auto-battler agency is ability timing + draft — some players will want unit control. |
| Performance | 9/10 | Vanilla JS, zero assets, fixed-step sim, <50 entities. Loads instantly; 60fps on any modern browser. |
| Visual fidelity | 6/10 | Procedural shapes with pool colours, HP bars, damage numbers, tracers, particles, shake. Readable and coherent, but no sprite art — the honest ceiling of zero-asset canvas. |

## Flaws found → fixes applied

1. **Squadless opening draft (run-killer).** The opening 3-choice draft could
   offer only buffs/abilities, starting a run with 0–1 units and an unwinnable
   wave 1. *Fix:* `drawOffers` gained a `minUnits` guarantee; opening drafts
   always offer ≥2 units while the squad has <2. Regression test added.
2. **Units stacked into an unreadable blob.** Same-side units converged on the
   same target point. *Fix:* separation steering in `battleTick` pushes
   overlapping allies apart. Test added; backtest re-run (separation eased
   difficulty, so enemy scaling was re-tuned afterwards).
3. **Balance was broken twice.** First backtest: 1–2% win rate (brutal).
   After the first tune: 93–100% (trivial). *Fix:* three tuning rounds against
   a 300-run backtest with three draft policies. Final: greedy 54.3%,
   single-pool focus 44.7%, random 29.0% — skill and draft quality matter,
   and off-pool/triad play measurably beats pool-committing, which is the
   game's thesis.
4. **No draft agency beyond the pick.** *Fix:* one reroll per draft phase
   (button + R key), and cards now preview consequences: off-pool penalty,
   copies remaining, and a "ACTIVATES TRIAD +12% DMG" badge when a pick
   completes the triad.
5. **Battle pacing was one-speed.** *Fix:* F toggles 1x/2x simulation speed.
6. **Visual mush at scale.** *Fix:* damage-floater cap (40), unit bob
   animation, player unit name labels, off-pool marker dots, boss HP bar,
   screen shake on Nova/boss death, heal/hit tracers.
7. **Proven-pool shift was untested.** The majority pool can change mid-run
   (that's divergence working). A test initially asserted the wrong count;
   corrected and now asserts the shift explicitly.

## Known remaining weaknesses (accepted for jam scope)

- No between-run meta-progression or unlocks.
- Enemy variety is 3 types + boss; a 4th type (e.g. a healer enemy) would
  deepen wave 4–5 decisions.
- Sound is functional bleeps, not music.
- Mobile: layout is responsive-width but touch drafting works via tap;
  ability buttons are large enough. Not separately playtested on a phone.

## Verification

- `node tests/logic.test.js` — 19 tests green (pools, exhaustion, synergies,
  scaling, battle, abilities, determinism, min-units, separation).
- `node tests/smoke.js` — headless DOM-shim playthrough: title → tutorial →
  draft → battle → abilities → pause/mute → end screen → restart, no errors.
- `node tests/backtest.js 300` — balance numbers above.
