// Draftfall logic tests — run: node tests/logic.test.js
'use strict';
const assert = require('assert');
const L = require('../logic.js');
let passed = 0;
function t(name, fn) { fn(); passed++; console.log('ok -', name); }

// --- Pool depletion ---
t('pools start full and deplete on pick', () => {
  const run = L.createRun(42);
  const before = L.poolDepth(run.pools, 'vanguard');
  assert.strictEqual(before, 11); // 3+3+1+2+2
  L.applyPick(run, 'lancer');
  assert.strictEqual(L.poolDepth(run.pools, 'vanguard'), before - 1);
  assert.strictEqual(run.pools.vanguard.remaining.lancer, 2);
});

t('exhausted card can never be offered again', () => {
  const run = L.createRun(7);
  L.applyPick(run, 'bulwark'); // only 1 copy
  assert.strictEqual(run.pools.vanguard.remaining.bulwark, 0);
  for (let i = 0; i < 200; i++) {
    const offers = L.drawOffers(run.pools, run.rng, 3);
    assert.ok(!offers.some(c => c.id === 'bulwark'), 'bulwark offered after exhaustion');
  }
  assert.throws(() => L.applyPick(run, 'bulwark'), /exhausted/);
});

t('drawOffers returns 3 distinct cards', () => {
  const run = L.createRun(99);
  for (let i = 0; i < 100; i++) {
    const offers = L.drawOffers(run.pools, run.rng, 3);
    assert.strictEqual(offers.length, 3);
    assert.strictEqual(new Set(offers.map(c => c.id)).size, 3);
  }
});

t('fully depleted pool reports exhausted', () => {
  const run = L.createRun(3);
  // Drain arcanum completely
  ['embermage','embermage','embermage','frostadept','frostadept','stormcaller','novaplus','novaplus','manasurge','manasurge']
    .forEach(id => L.applyPick(run, id));
  assert.ok(L.isExhausted(run.pools, 'arcanum'));
  assert.deepStrictEqual(L.exhaustedPools(run.pools), ['arcanum']);
  const offers = L.drawOffers(run.pools, run.rng, 3);
  assert.ok(offers.every(c => c.pool !== 'arcanum'));
});

// --- Off-pool / proven pool ---
t('proven pool is the majority pool; off-pool detection works', () => {
  const run = L.createRun(5);
  assert.strictEqual(L.provenPool(run.pickHistory), null);
  assert.strictEqual(L.isOffPool(run.pickHistory, L.CARD_BY_ID.embermage), false); // first pick never off-pool
  L.applyPick(run, 'lancer');
  assert.strictEqual(L.provenPool(run.pickHistory), 'vanguard');
  assert.strictEqual(L.isOffPool(run.pickHistory, L.CARD_BY_ID.embermage), true);
  assert.strictEqual(L.isOffPool(run.pickHistory, L.CARD_BY_ID.shieldbearer), false);
  const res = L.applyPick(run, 'embermage');
  assert.strictEqual(res.offPool, true);
  assert.strictEqual(run.offPoolPicks, 1);
});

t('off-pool unit trades HP for synergy', () => {
  const run = L.createRun(5);
  L.applyPick(run, 'lancer');
  L.applyPick(run, 'embermage'); // off-pool
  const mage = run.squad.find(u => u.cardId === 'embermage');
  assert.strictEqual(mage.maxHp, Math.round(L.CARD_BY_ID.embermage.hp * 0.9));
  assert.strictEqual(mage.offPool, true);
});

// --- Synergies ---
t('triad synergy activates with one unit per pool', () => {
  const run = L.createRun(11);
  L.applyPick(run, 'lancer'); L.applyPick(run, 'embermage');
  assert.ok(!L.computeSynergies(run).active.some(s => s.includes('Triad')));
  L.applyPick(run, 'thornarcher');
  const syn = L.computeSynergies(run);
  assert.ok(syn.active.some(s => s.includes('Triad')));
  assert.ok(syn.dmgMult >= 1.12);
});

t('focus synergy at 3 units of one pool', () => {
  const run = L.createRun(11);
  L.applyPick(run, 'lancer'); L.applyPick(run, 'shieldbearer'); L.applyPick(run, 'lancer');
  const syn = L.computeSynergies(run);
  assert.strictEqual(syn.focusPool, 'vanguard');
});

t('off-pool stacks add +4% each, capped at 5', () => {
  const run = L.createRun(11);
  L.applyPick(run, 'lancer'); // proven = vanguard
  ['embermage','thornarcher','direwolf','embermage','thornarcher','direwolf'].forEach(id => L.applyPick(run, id));
  // Proven pool shifts to wilds mid-sequence (majority changes), so 5 of 6 count as off-pool.
  assert.strictEqual(run.offPoolPicks, 5);
  assert.strictEqual(L.provenPool(run.pickHistory), 'wilds');
  const syn = L.computeSynergies(run);
  assert.ok(syn.active.some(s => s.includes('Wild synergy x5')), syn.active.join(','));
});

t('exhaustion surge adds +10% per depleted pool', () => {
  const run = L.createRun(11);
  ['embermage','embermage','embermage','frostadept','frostadept','stormcaller','novaplus','novaplus','manasurge','manasurge']
    .forEach(id => L.applyPick(run, id));
  const syn = L.computeSynergies(run);
  assert.ok(syn.active.some(s => s.includes('Exhaustion surge x1')));
});

t('buff cards stack into multipliers and HP', () => {
  const run = L.createRun(11);
  L.applyPick(run, 'lancer');
  const hpBefore = run.squad[0].maxHp;
  L.applyPick(run, 'ironwill');
  assert.ok(run.squad[0].maxHp > hpBefore);
  L.applyPick(run, 'warbanner');
  assert.ok(L.computeSynergies(run).dmgMult >= 1.10);
});

t('ability cards upgrade Nova and Mend', () => {
  const run = L.createRun(11);
  const novaDmg = run.abilities.nova.dmg, novaCd = run.abilities.nova.cd;
  L.applyPick(run, 'novaplus');
  assert.ok(run.abilities.nova.dmg > novaDmg && run.abilities.nova.cd < novaCd);
  const mendHeal = run.abilities.mend.healPct;
  L.applyPick(run, 'mendplus');
  assert.ok(run.abilities.mend.healPct > mendHeal);
});

// --- Wave scaling ---
t('wave scaling increases monotonically; boss on final wave', () => {
  let prevHp = 0, prevDmg = 0;
  for (let w = 1; w <= L.TOTAL_WAVES; w++) {
    const sc = L.waveScaling(w);
    assert.ok(sc.hpMult >= prevHp && sc.dmgMult >= prevDmg);
    prevHp = sc.hpMult; prevDmg = sc.dmgMult;
    assert.strictEqual(sc.boss, w === L.TOTAL_WAVES);
  }
  assert.ok(L.waveScaling(L.TOTAL_WAVES).bossHp > 0);
});

// --- Battle sim ---
t('battle resolves: squad can clear wave 1 with a sane draft', () => {
  const run = L.createRun(1234);
  L.applyPick(run, 'shieldbearer'); L.applyPick(run, 'embermage'); L.applyPick(run, 'thornarcher');
  L.spawnWave(run);
  let guard = 0;
  while (run.state === 'battle' && guard++ < 30000) { L.battleTick(run, 1 / 30); run.battle.events.length = 0; }
  assert.strictEqual(run.wave, 1);
  assert.strictEqual(run.state, 'draft');
  assert.strictEqual(run.draftsRemaining, 2);
});

t('abilities respect cooldowns', () => {
  const run = L.createRun(77);
  L.applyPick(run, 'shieldbearer'); L.applyPick(run, 'embermage'); L.applyPick(run, 'thornarcher');
  L.spawnWave(run);
  assert.strictEqual(L.castNova(run), true);
  assert.strictEqual(L.castNova(run), false); // on cooldown
  assert.strictEqual(L.castMend(run), true);
  assert.strictEqual(L.castMend(run), false);
});

t('full simulated run terminates in victory or defeat', () => {
  const run = L.simulateRun(2026, (r, offers) => offers[Math.floor(r.rng() * offers.length)]);
  assert.ok(run.state === 'victory' || run.state === 'defeat', run.state);
  assert.ok(run.stats.picks >= 3);
});

t('seeded RNG is deterministic', () => {
  const a = L.mulberry32(42), b = L.mulberry32(42);
  for (let i = 0; i < 10; i++) assert.strictEqual(a(), b());
});

console.log('\n' + passed + ' tests passed');

// --- Post-review fixes ---
t('minUnits guarantee: opening offers always include 2 units', () => {
  for (let seed = 0; seed < 50; seed++) {
    const run = L.createRun(seed);
    const offers = L.drawOffers(run.pools, run.rng, 3, { minUnits: 2 });
    assert.ok(offers.filter(c => c.kind === 'unit').length >= 2, 'seed ' + seed);
  }
});

t('separation keeps same-side units from stacking', () => {
  const run = L.createRun(31);
  L.applyPick(run, 'lancer'); L.applyPick(run, 'direwolf'); L.applyPick(run, 'shieldbearer');
  L.spawnWave(run);
  run.squad.forEach(u => { u.x = 300; u.y = 270; }); // stack them all
  for (let i = 0; i < 90; i++) { L.battleTick(run, 1 / 30); run.battle.events.length = 0; }
  const alive = run.squad.filter(u => u.alive);
  for (let i = 0; i < alive.length; i++) for (let j = i + 1; j < alive.length; j++) {
    const d = Math.hypot(alive[i].x - alive[j].x, alive[i].y - alive[j].y);
    assert.ok(d > 8, 'units still stacked: ' + d);
  }
});
console.log('post-review tests passed');
