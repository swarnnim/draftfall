# Draftfall

A roguelike draft battler for **OpenGame Game Jam #1** (Strategy track), built
during the jam by Swarnnim Agnihotri.

**Core idea — mechanical exhaustion.** You draft units, buffs and ability
upgrades from three pools (Vanguard, Arcanum, Wilds) that permanently drain as
you pick. Off-pool picks start weaker but each adds +4% squad damage; fielding
one unit from every pool activates the Triad (+12%); fully exhausting a pool
grants a +10% surge. Your early picks shape what is even *available* late —
divergence is forced by the draft itself.

## Play

Open `index.html` in any modern browser (or serve the folder statically).
No build step, no dependencies, no assets, no tracking.

- **Draft:** click a card or press 1/2/3 · **R** reroll (1 per draft)
- **Battle:** **Q** Nova Blast · **W** Mend · **F** 1x/2x speed
- **P** pause · **M** mute

Survive 5 waves, then slay the Draftlord. Runs take ~6–8 minutes.

## Tech

- `logic.js` — pure, DOM-free game rules (draft pools, synergies, wave
  scaling, fixed-step battle simulation). Runs identically in browser and Node.
- `game.js` — canvas rendering, input, WebAudio sound, UI flow.
- All art is procedural canvas shapes; all sound is synthesized bleeps.

## Tests & balance backtest

```bash
node tests/logic.test.js   # 19 unit tests
node tests/smoke.js        # headless full playthrough via DOM shim
node tests/backtest.js 300 # balance simulation, 3 draft policies
```

Backtest (300 runs/policy): synergy-chasing play wins 54.3%, single-pool
focus 44.7%, random drafting 29.0% — draft quality decides runs, as designed.
See `REVIEW.md` for the strict-judge review and fix log.
