// Draftfall balance backtest — run: node tests/backtest.js [runs]
// Simulates full runs under three draft policies and reports win rates.
// Target: sensible play wins ~45-65%; random play should struggle.
'use strict';
const L = require('../logic.js');
const RUNS = parseInt(process.argv[2] || '300', 10);

const policies = {
  random: (run, offers) => offers[Math.floor(run.rng() * offers.length)],
  greedy: (run, offers) => {
    // Prefer units early, epics always, buffs mid, chase triad
    const poolsHave = new Set(run.squad.map(u => u.pool));
    const score = c => {
      let s = c.rarity === 'epic' ? 50 : c.rarity === 'rare' ? 25 : 10;
      if (c.kind === 'unit') s += run.squad.length < 5 ? 30 : 12;
      if (c.kind === 'unit' && !poolsHave.has(c.pool)) s += 18; // triad chase
      if (c.kind === 'buff') s += 14;
      if (c.kind === 'ability') s += 16;
      if (c.id === 'druid') s += 8;
      return s;
    };
    return offers.slice().sort((a, b) => score(b) - score(a))[0];
  },
  focus: (run, offers) => {
    // Commit to the first pool picked; take off-pool only when forced
    const proven = L.provenPool(run.pickHistory);
    const inPool = offers.filter(c => !proven || c.pool === proven);
    const pool = inPool.length ? inPool : offers;
    return pool.slice().sort((a, b) => (b.dmg || 0) - (a.dmg || 0))[0];
  },
};

Object.keys(policies).forEach(name => {
  let wins = 0, waves = 0, picks = 0, offPool = 0, kills = 0;
  const waveDeaths = {};
  for (let i = 0; i < RUNS; i++) {
    const run = L.simulateRun(1000 + i * 17, policies[name]);
    if (run.state === 'victory') wins++;
    else waveDeaths[run.wave + 1] = (waveDeaths[run.wave + 1] || 0) + 1;
    waves += run.wave; picks += run.stats.picks; offPool += run.offPoolPicks; kills += run.stats.kills;
  }
  console.log(name.padEnd(8),
    'win%', (100 * wins / RUNS).toFixed(1),
    '| avg waves cleared', (waves / RUNS).toFixed(2),
    '| avg picks', (picks / RUNS).toFixed(1),
    '| avg off-pool picks', (offPool / RUNS).toFixed(1),
    '| avg kills', (kills / RUNS).toFixed(1),
    '| deaths by wave', JSON.stringify(waveDeaths));
});
