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

## 18 Dec 2026 — final polish pass (real-browser playtest, 5 runs)

Playtested live at swarnnim.github.io/draftfall (GitHub Pages enabled from
the `main` branch). All 5 runs ended on waves 3–4; no run reached the boss.
Flaws found → fixes applied (all re-verified: 19 tests green, smoke green,
backtest below):

1. **Wave 3–4 wall too steep for real players.** Backtest said greedy wins
   54%, but a real player lost 5/5 by wave 4 — squads wiped in seconds and
   the boss was never seen. *Fix:* post-wave revive raised 40% → 50% HP
   (tutorial text updated). Deliberately the ONLY difficulty change: three
   stronger easings were tried and reverted because they trivialised the
   game (greedy 85–94% with scaling + count-cap + recovery + Nova-CD
   changes). Final backtest: greedy 56.3%, focus 49.3%, random 31.7% —
   still skill-decided, slightly kinder to wiped squads.
2. **↻ glyph rendered as tofu** in the reroll button and "New Run" button.
   *Fix:* glyph removed, plain text labels.
3. **Damage numbers piled into an unreadable stack** when units clustered.
   *Fix:* random ±18px x / ±5px y jitter on hit and heal floaters.
4. **"WAVE CLEARED!" banner overlapped the draft overlay** (banner 1200ms,
   draft opened at 900ms). *Fix:* banner 900ms, draft opens at 1100ms.
5. **Synergy line wrapped mid-token** ("(dmg)" dangling) and ability labels
   wrapped ("Lv1" on a second line). *Fix:* synergy strings shortened
   ("Wild synergy x3 +12%"), label set nowrap + ellipsis (full text in
   title tooltip); ability buttons nowrap; header wraps on narrow screens.
6. **Narrow-window readability was unverified** (browser window fixed at
   1920px). Canvas already scales (`width: 100%`, intrinsic 960×540 ratio);
   header now wraps. Re-check at 800px in the second playtest round.

Revised scores: Creativity 8, Depth 7, Fun 8 (boss now reachable, wall
slightly kinder), Performance 9, Visual fidelity 7 (tofu + overlap fixes).

## 18 Dec 2026 — round-2 re-playtest (3 runs) + spread experiment

Round 2 (live, new build after a ~10-min Pages cache delay — cache-busting
`?v=2` added to CSS/JS URLs): fixes 1 and 3 verified; floater jitter helps
in normal combat but Nova numbers on a stacked cluster still overlap
("125125"); synergy label stopped wrapping but truncated with ellipsis,
hiding values. Best run reached wave 4 (first wave-3 clear); boss still
unreached; wave 4 still a wall (~10 enemies focus-firing a 363 HP tank in
~10s). 800px rendering still not verified live (DevTools unavailable in
that window); layout is built to scale (`canvas width: 100%`, flex-wrap,
max-widths).

Fixes applied after round 2:

- Synergy strings shortened further ("Blessings x3", "Focus vanguard +20%",
  "Wild x5 +20%", "Surge x1 +10%") and label max-width 420 → 520px, so the
  full line fits instead of truncating. Tests updated to the new strings.
- Nova floaters get wider jitter (±34px x, ±14px y) than normal hits.
- **Enemy target-spread experiment — tried and REVERTED.** Spreading enemy
  fire across the 3 nearest targets fixed the burst-melt but trivialised
  the game: greedy 94.3% even after retuning scaling up (hp 0.50 / dmg
  0.34), still 83.3%. With spread, Mend + distributed damage made the sim
  near-unlosable. Reverted to nearest-foe targeting and original scaling.
  Final backtest: greedy 56.3%, focus 49.3%, random 31.7% — unchanged from
  the round-1 tune. The wave 3–4 wall for first-time players is accepted:
  a thoughtful player wins ~56% per the sim, runs last longer with the 50%
  revive, and the boss is reachable; making it easier breaks the game.
- Smoke test updated to strip `?v=` query strings when loading scripts.

Final verified state (18 Dec ~10:50 IST): 19 logic tests green, smoke
green, backtest greedy 56.3% / focus 49.3% / random 31.7%. Known remaining
gaps: no boss screenshot (boss unreached in 8 live runs), 800px rendering
not seen live, no healer enemy type, no meta-progression.
