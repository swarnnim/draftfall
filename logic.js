// Draftfall — pure game logic (no DOM). Runs in browser and Node.
// Core mechanic: mechanical exhaustion. Draft pools deplete as you pick;
// off-pool picks are individually weaker but build synergy; fully exhausted
// pools grant a permanent surge. Late-run divergence comes from the draft.
(function (global) {
  'use strict';

  // ---------- RNG (seeded, testable) ----------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- Card catalogue ----------
  // kind: 'unit' adds a fighter; 'buff' permanent modifier; 'ability' upgrades Nova/Mend.
  // copies: how many exist in the pool before exhaustion. rarity weights draw odds.
  const CARDS = [
    // Vanguard — frontline steel
    { id: 'shieldbearer', name: 'Shieldbearer', pool: 'vanguard', kind: 'unit', rarity: 'common', copies: 3, hp: 175, dmg: 10,  range: 26, speed: 42, atk: 1.1, desc: 'Sturdy frontline tank.' },
    { id: 'lancer',       name: 'Lancer',       pool: 'vanguard', kind: 'unit', rarity: 'common', copies: 3, hp: 115,  dmg: 16, range: 30, speed: 55, atk: 0.9, desc: 'Fast melee striker.' },
    { id: 'bulwark',      name: 'Bulwark',      pool: 'vanguard', kind: 'unit', rarity: 'epic',   copies: 1, hp: 360, dmg: 13, range: 26, speed: 30, atk: 1.4, desc: 'A walking wall.' },
    { id: 'warbanner',    name: 'War Banner',   pool: 'vanguard', kind: 'buff', rarity: 'rare',   copies: 2, buff: { dmgPct: 0.10 }, desc: '+10% squad damage, permanently.' },
    { id: 'ironwill',     name: 'Iron Will',    pool: 'vanguard', kind: 'buff', rarity: 'common', copies: 2, buff: { hpPct: 0.12 }, desc: '+12% squad max HP, permanently.' },
    // Arcanum — ranged magic
    { id: 'embermage',    name: 'Ember Mage',   pool: 'arcanum', kind: 'unit', rarity: 'common', copies: 3, hp: 75,  dmg: 18, range: 150, speed: 40, atk: 1.2, desc: 'Hurls fire from afar.' },
    { id: 'frostadept',   name: 'Frost Adept',  pool: 'arcanum', kind: 'unit', rarity: 'rare',   copies: 2, hp: 80,  dmg: 11, range: 140, speed: 40, atk: 1.3, slow: 0.35, desc: 'Chills enemies: 35% slow on hit.' },
    { id: 'stormcaller',  name: 'Stormcaller',  pool: 'arcanum', kind: 'unit', rarity: 'epic',   copies: 1, hp: 85,  dmg: 28, range: 160, speed: 42, atk: 1.5, desc: 'Lightning artillery.' },
    { id: 'novaplus',     name: 'Nova+',        pool: 'arcanum', kind: 'ability', rarity: 'rare', copies: 2, ability: 'nova', desc: 'Nova Blast: +60% damage, -2s cooldown.' },
    { id: 'manasurge',    name: 'Mana Surge',   pool: 'arcanum', kind: 'buff', rarity: 'common', copies: 2, buff: { atkPct: 0.10 }, desc: '+10% squad attack speed, permanently.' },
    // Wilds — beasts & grove
    { id: 'thornarcher',  name: 'Thorn Archer', pool: 'wilds', kind: 'unit', rarity: 'common', copies: 3, hp: 85,  dmg: 15, range: 170, speed: 48, atk: 1.0, desc: 'Long-range thorn shots.' },
    { id: 'druid',        name: 'Druid',        pool: 'wilds', kind: 'unit', rarity: 'rare',   copies: 2, hp: 95,  dmg: 7,  range: 130, speed: 44, atk: 1.4, heal: 9, desc: 'Heals the most wounded ally.' },
    { id: 'direwolf',     name: 'Dire Wolf',    pool: 'wilds', kind: 'unit', rarity: 'common', copies: 3, hp: 100,  dmg: 17, range: 24,  speed: 78, atk: 0.8, desc: 'Blisteringly fast mauler.' },
    { id: 'mendplus',     name: 'Mend+',        pool: 'wilds', kind: 'ability', rarity: 'rare', copies: 2, ability: 'mend', desc: 'Mend: +50% healing, -3s cooldown.' },
    { id: 'groveblessing',name: 'Grove Blessing',pool:'wilds', kind: 'buff', rarity: 'common', copies: 2, buff: { regen: 1.2 }, desc: 'Squad regenerates 1.2 HP/s in battle.' },
  ];
  const CARD_BY_ID = {};
  CARDS.forEach(c => { CARD_BY_ID[c.id] = c; });
  const POOLS = ['vanguard', 'arcanum', 'wilds'];
  const RARITY_WEIGHT = { common: 10, rare: 5, epic: 2 };

  function createPools() {
    const pools = {};
    POOLS.forEach(p => { pools[p] = { depth: 0, initialDepth: 0, remaining: {} }; });
    CARDS.forEach(c => {
      pools[c.pool].remaining[c.id] = c.copies;
      pools[c.pool].depth += c.copies;
      pools[c.pool].initialDepth += c.copies;
    });
    return pools;
  }

  function poolDepth(pools, pool) { return pools[pool].depth; }
  function isExhausted(pools, pool) { return pools[pool].depth <= 0; }
  function exhaustedPools(pools) { return POOLS.filter(p => isExhausted(pools, p)); }

  // Draw n distinct offers weighted by remaining copies * rarity weight.
  // Exhausted cards (0 copies) can never be offered — that is the exhaustion.
  function drawOffers(pools, rng, n, opts) {
    n = n || 3;
    const minUnits = (opts && opts.minUnits) || 0;
    const bag = [];
    CARDS.forEach(c => {
      const left = pools[c.pool].remaining[c.id] || 0;
      if (left > 0) bag.push({ card: c, weight: left * RARITY_WEIGHT[c.rarity] });
    });
    const offers = [];
    const drawOne = filter => {
      const cands = bag.filter(b => !filter || filter(b.card));
      if (!cands.length) return false;
      let total = 0; cands.forEach(b => { total += b.weight; });
      let r = rng() * total, idx = 0;
      while (idx < cands.length - 1 && r > cands[idx].weight) { r -= cands[idx].weight; idx++; }
      offers.push(cands[idx].card);
      bag.splice(bag.indexOf(cands[idx]), 1);
      return true;
    };
    // Guarantee unit offers early so a run can never draft itself squadless.
    for (let i = 0; i < minUnits && offers.length < n; i++) drawOne(c => c.kind === 'unit');
    while (offers.length < n && bag.length > 0) drawOne(null);
    // Shuffle so guaranteed units are not always in slot 1
    for (let i = offers.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = offers[i]; offers[i] = offers[j]; offers[j] = t; }
    return offers;
  }

  // The "proven pool" is the pool with the most picks so far (ties: earliest picked).
  function provenPool(pickHistory) {
    if (!pickHistory.length) return null;
    const counts = {};
    pickHistory.forEach(p => { counts[p.pool] = (counts[p.pool] || 0) + 1; });
    let best = null, bestCount = -1;
    pickHistory.forEach(p => {
      if (counts[p.pool] > bestCount) { best = p.pool; bestCount = counts[p.pool]; }
    });
    return best;
  }

  function isOffPool(pickHistory, card) {
    const proven = provenPool(pickHistory);
    return proven !== null && card.pool !== proven;
  }

  // ---------- Synergies ----------
  // Returns multipliers + human-readable active synergy list.
  function computeSynergies(run) {
    const unitPools = {};
    run.squad.forEach(u => { unitPools[u.pool] = (unitPools[u.pool] || 0) + 1; });
    const syn = { dmgMult: 1, hpMult: 1, atkMult: 1, regen: 0, active: [] };

    // Permanent buffs from drafted buff cards
    run.buffs.forEach(b => {
      if (b.dmgPct) syn.dmgMult += b.dmgPct;
      if (b.hpPct) syn.hpMult += b.hpPct;
      if (b.atkPct) syn.atkMult += b.atkPct;
      if (b.regen) syn.regen += b.regen;
    });
    if (run.buffs.length) syn.active.push('Drafted blessings x' + run.buffs.length);

    // Triad: at least one unit from every pool
    if (POOLS.every(p => unitPools[p] > 0)) { syn.dmgMult += 0.12; syn.active.push('Triad +12% dmg'); }
    // Focus: 3+ units from one pool -> that pool hits harder (per-unit, applied in battle)
    syn.focusPool = null;
    POOLS.forEach(p => { if ((unitPools[p] || 0) >= 3) syn.focusPool = p; });
    if (syn.focusPool) syn.active.push('Focus: ' + syn.focusPool + ' +20% dmg');
    // Off-pool synergy stacks: +4% each, cap 5
    const stacks = Math.min(run.offPoolPicks, 5);
    if (stacks > 0) { syn.dmgMult += 0.04 * stacks; syn.active.push('Wild synergy x' + stacks + ' (+' + (4 * stacks) + '% dmg)'); }
    // Exhaustion surge: +10% per fully depleted pool
    const ex = exhaustedPools(run.pools).length;
    if (ex > 0) { syn.dmgMult += 0.10 * ex; syn.active.push('Exhaustion surge x' + ex + ' (+' + (10 * ex) + '% dmg)'); }
    return syn;
  }

  // ---------- Run state ----------
  let nextUnitId = 1;
  function createRun(seed) {
    return {
      seed: seed, rng: mulberry32(seed),
      pools: createPools(),
      squad: [], buffs: [], pickHistory: [], offPoolPicks: 0,
      wave: 0, // waves completed
      abilities: {
        nova: { level: 1, dmg: 70, cd: 12, timer: 0 },
        mend: { level: 1, healPct: 0.30, cd: 16, timer: 0 },
      },
      state: 'draft', // draft | battle | victory | defeat
      draftsRemaining: 3, // opening draft: 3 picks before wave 1
      battle: null,
      stats: { kills: 0, damageDealt: 0, picks: 0 },
    };
  }

  function applyPick(run, cardId) {
    const card = CARD_BY_ID[cardId];
    if (!card) throw new Error('unknown card ' + cardId);
    if ((run.pools[card.pool].remaining[cardId] || 0) <= 0) throw new Error('card exhausted: ' + cardId);
    const offPool = isOffPool(run.pickHistory, card);
    run.pools[card.pool].remaining[cardId] -= 1;
    run.pools[card.pool].depth -= 1;
    run.pickHistory.push({ cardId: cardId, pool: card.pool, offPool: offPool });
    run.stats.picks += 1;
    if (offPool) run.offPoolPicks += 1;

    if (card.kind === 'unit') {
      const syn = computeSynergies(run);
      const hp = Math.round(card.hp * syn.hpMult * (offPool ? 0.9 : 1));
      run.squad.push({
        uid: nextUnitId++, cardId: card.id, name: card.name, pool: card.pool,
        side: 'player', x: 0, y: 0, hp: hp, maxHp: hp,
        baseDmg: card.dmg, range: card.range, speed: card.speed, atk: card.atk,
        slow: card.slow || 0, heal: card.heal || 0, offPool: offPool,
        atkTimer: 0, slowTimer: 0, flash: 0, alive: true,
      });
    } else if (card.kind === 'buff') {
      run.buffs.push(card.buff);
      // Retro-apply HP buffs to living squad max HP proportionally
      if (card.buff.hpPct) run.squad.forEach(u => { const add = Math.round(u.maxHp * card.buff.hpPct); u.maxHp += add; u.hp += add; });
    } else if (card.kind === 'ability') {
      const ab = run.abilities[card.ability];
      ab.level += 1;
      if (card.ability === 'nova') { ab.dmg = Math.round(ab.dmg * 1.6); ab.cd = Math.max(6, ab.cd - 2); }
      if (card.ability === 'mend') { ab.healPct = Math.min(0.6, ab.healPct * 1.5); ab.cd = Math.max(8, ab.cd - 3); }
    }
    run.draftsRemaining -= 1;
    return { card: card, offPool: offPool, synergies: computeSynergies(run) };
  }

  // ---------- Waves ----------
  const TOTAL_WAVES = 6; // 5 waves + boss
  function waveScaling(wave) {
    // wave is 1-based
    const boss = wave === TOTAL_WAVES;
    return {
      wave: wave, boss: boss,
      count: boss ? 4 : 3 + wave + Math.floor(wave / 2),                    // adds around boss / regular count
      hpMult: 1 + (wave - 1) * 0.47,
      dmgMult: 1 + (wave - 1) * 0.30,
      bossHp: boss ? 2300 : 0,
    };
  }

  const ENEMY_TYPES = [
    { id: 'skitter', name: 'Skitter', hp: 40, dmg: 6, range: 22, speed: 80, atk: 0.9 },
    { id: 'brute',   name: 'Brute',   hp: 120, dmg: 11, range: 26, speed: 47, atk: 1.3 },
    { id: 'spitter', name: 'Spitter', hp: 50, dmg: 9, range: 130, speed: 44, atk: 1.4 },
  ];

  function spawnWave(run) {
    const w = run.wave + 1;
    const sc = waveScaling(w);
    const enemies = [];
    const mk = (t, x, y, hpMult, dmgMult, scale) => ({
      uid: nextUnitId++, cardId: t.id, name: t.name, pool: 'enemy', side: 'enemy',
      x: x, y: y, hp: Math.round(t.hp * hpMult), maxHp: Math.round(t.hp * hpMult),
      baseDmg: Math.round(t.dmg * dmgMult * 10) / 10, range: t.range, speed: t.speed,
      atk: t.atk, slow: 0, heal: 0, offPool: false, atkTimer: 0, slowTimer: 0, flash: 0,
      alive: true, scale: scale || 1, boss: false,
    });
    if (sc.boss) {
      const boss = mk({ id: 'draftlord', name: 'The Draftlord', hp: sc.bossHp, dmg: 27, range: 40, speed: 26, atk: 1.6 }, 780, 270, 1, 1, 2.2);
      boss.boss = true; boss.maxHp = sc.bossHp; boss.hp = sc.bossHp;
      enemies.push(boss);
      for (let i = 0; i < sc.count; i++) enemies.push(mk(ENEMY_TYPES[i % 3], 700 + (i % 2) * 60, 140 + i * 80, sc.hpMult, sc.dmgMult));
    } else {
      for (let i = 0; i < sc.count; i++) {
        const t = ENEMY_TYPES[Math.floor(run.rng() * ENEMY_TYPES.length)];
        enemies.push(mk(t, 680 + run.rng() * 160, 90 + run.rng() * 360, sc.hpMult, sc.dmgMult));
      }
    }
    // Position squad on the left in two ranks (melee front, ranged back)
    const melee = run.squad.filter(u => u.range < 60), ranged = run.squad.filter(u => u.range >= 60);
    melee.forEach((u, i) => { u.x = 240; u.y = 140 + i * 70; u.alive = u.hp > 0; });
    ranged.forEach((u, i) => { u.x = 130; u.y = 140 + i * 70; u.alive = u.hp > 0; });
    run.battle = { wave: w, enemies: enemies, events: [], time: 0, over: false, result: null, spawnQueue: sc.boss ? 6 : 0, spawnTimer: 8 };
    run.state = 'battle';
    return run.battle;
  }

  function unitDmg(run, u, syn) {
    let d = u.baseDmg * syn.dmgMult;
    if (syn.focusPool && u.pool === syn.focusPool) d *= 1.2;
    return d;
  }

  // One battle tick. dt in seconds. Pushes visual events into battle.events.
  function battleTick(run, dt) {
    const b = run.battle;
    if (!b || b.over) return;
    b.time += dt;
    const syn = computeSynergies(run);
    const players = run.squad.filter(u => u.alive);
    const enemies = b.enemies.filter(u => u.alive);

    // Ability cooldowns
    ['nova', 'mend'].forEach(k => { run.abilities[k].timer = Math.max(0, run.abilities[k].timer - dt); });
    // Regen buff
    if (syn.regen > 0) players.forEach(u => { u.hp = Math.min(u.maxHp, u.hp + syn.regen * dt); });

    // Boss adds trickle in
    if (b.spawnQueue > 0) {
      b.spawnTimer -= dt;
      if (b.spawnTimer <= 0) {
        b.spawnTimer = 9; b.spawnQueue -= 1;
        const sc = waveScaling(b.wave);
        const t = ENEMY_TYPES[Math.floor(run.rng() * 3)];
        b.enemies.push({ uid: nextUnitId++, cardId: t.id, name: t.name, pool: 'enemy', side: 'enemy', x: 880, y: 120 + run.rng() * 300, hp: Math.round(t.hp * sc.hpMult), maxHp: Math.round(t.hp * sc.hpMult), baseDmg: Math.round(t.dmg * sc.dmgMult * 10) / 10, range: t.range, speed: t.speed, atk: t.atk, slow: 0, heal: 0, offPool: false, atkTimer: 0, slowTimer: 0, flash: 0, alive: true, scale: 1, boss: false });
        b.events.push({ type: 'spawn', x: 880, y: 270 });
      }
    }

    const act = (u, foes, allies) => {
      if (!u.alive) return;
      u.flash = Math.max(0, u.flash - dt * 6);
      u.atkTimer -= dt;
      const slowed = u.slowTimer > 0; if (slowed) u.slowTimer -= dt;
      // Druid: heal most wounded ally instead of attacking when someone is hurt
      if (u.heal > 0) {
        let target = null, worst = 0.85;
        allies.forEach(a => { if (a.alive && a.hp / a.maxHp < worst) { worst = a.hp / a.maxHp; target = a; } });
        if (target && u.atkTimer <= 0) {
          u.atkTimer = u.atk / (u.side === 'player' ? syn.atkMult : 1);
          const amt = Math.round(u.heal * (u.side === 'player' ? syn.dmgMult : 1));
          target.hp = Math.min(target.maxHp, target.hp + amt);
          b.events.push({ type: 'heal', x: target.x, y: target.y - 20, amount: amt, fromX: u.x, fromY: u.y });
          return;
        }
      }
      // Nearest foe
      let target = null, bestD = Infinity;
      foes.forEach(f => { if (!f.alive) return; const d = Math.hypot(f.x - u.x, f.y - u.y); if (d < bestD) { bestD = d; target = f; } });
      if (!target) return;
      if (bestD > u.range) {
        const sp = u.speed * (slowed ? 0.65 : 1) * dt;
        u.x += (target.x - u.x) / bestD * sp;
        u.y += (target.y - u.y) / bestD * sp;
      } else if (u.atkTimer <= 0) {
        u.atkTimer = u.atk / (u.side === 'player' ? syn.atkMult : 1);
        const dmg = Math.round((u.side === 'player' ? unitDmg(run, u, syn) : u.baseDmg) * (0.9 + run.rng() * 0.2));
        target.hp -= dmg; target.flash = 1;
        if (u.slow) target.slowTimer = 1.6;
        if (u.side === 'player') run.stats.damageDealt += dmg;
        b.events.push({ type: 'hit', x: target.x, y: target.y - 18, amount: dmg, fromX: u.x, fromY: u.y, ranged: u.range >= 60, side: u.side });
        if (target.hp <= 0 && target.alive) {
          target.alive = false; target.hp = 0;
          if (target.side === 'enemy') run.stats.kills += 1;
          b.events.push({ type: 'death', x: target.x, y: target.y, side: target.side, boss: !!target.boss });
        }
      }
    };

    players.forEach(u => act(u, enemies, players));
    enemies.forEach(u => act(u, players, enemies));
    // Separation: same-side units push apart so formations stay readable
    const separate = list => {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j]; if (!a.alive || !b.alive) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = 20 * ((a.scale || 1) + (b.scale || 1)) / 2 + 6;
        if (d > 0.01 && d < min) { const push = (min - d) / 2; a.x -= dx / d * push; a.y -= dy / d * push; b.x += dx / d * push; b.y += dy / d * push; }
        else if (d <= 0.01) { b.x += 4; b.y += 3; }
      }
    };
    separate(players); separate(enemies);

    const anyEnemy = b.enemies.some(u => u.alive) || b.spawnQueue > 0;
    const anyPlayer = run.squad.some(u => u.alive);
    if (!anyPlayer) { b.over = true; b.result = 'defeat'; run.state = 'defeat'; }
    else if (!anyEnemy) {
      b.over = true; b.result = 'clear'; run.wave += 1;
      // Post-wave recovery: revive fallen at 35%, heal survivors 25%
      run.squad.forEach(u => { if (!u.alive) { u.alive = true; u.hp = Math.round(u.maxHp * 0.4); } else u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * 0.3)); });
      if (run.wave >= TOTAL_WAVES) run.state = 'victory';
      else { run.state = 'draft'; run.draftsRemaining = 2; }
    }
  }

  function castNova(run) {
    const ab = run.abilities.nova;
    if (run.state !== 'battle' || ab.timer > 0) return false;
    ab.timer = ab.cd;
    const syn = computeSynergies(run);
    const dmg = Math.round(ab.dmg * syn.dmgMult);
    run.battle.enemies.forEach(e => {
      if (!e.alive) return;
      e.hp -= dmg; e.flash = 1;
      run.stats.damageDealt += dmg;
      run.battle.events.push({ type: 'hit', x: e.x, y: e.y - 18, amount: dmg, side: 'player', ranged: true, nova: true });
      if (e.hp <= 0 && e.alive) { e.alive = false; e.hp = 0; run.stats.kills += 1; run.battle.events.push({ type: 'death', x: e.x, y: e.y, side: 'enemy', boss: !!e.boss }); }
    });
    run.battle.events.push({ type: 'nova' });
    return true;
  }

  function castMend(run) {
    const ab = run.abilities.mend;
    if (run.state !== 'battle' || ab.timer > 0) return false;
    ab.timer = ab.cd;
    run.squad.forEach(u => {
      if (!u.alive) return;
      const amt = Math.round(u.maxHp * ab.healPct);
      u.hp = Math.min(u.maxHp, u.hp + amt);
      run.battle.events.push({ type: 'heal', x: u.x, y: u.y - 20, amount: amt });
    });
    run.battle.events.push({ type: 'mend' });
    return true;
  }

  // Headless full-run simulation with a simple draft policy (used by backtest).
  function simulateRun(seed, policy) {
    const run = createRun(seed);
    let guard = 0;
    while (run.state !== 'victory' && run.state !== 'defeat' && guard++ < 20000) {
      if (run.state === 'draft') {
        const offers = drawOffers(run.pools, run.rng, 3);
        if (!offers.length) { run.state = 'defeat'; break; }
        const pick = policy ? policy(run, offers) : offers[0];
        applyPick(run, pick.id);
        if (run.draftsRemaining <= 0) spawnWave(run);
      } else if (run.state === 'battle') {
        // Auto-cast abilities sensibly
        const hurt = run.squad.some(u => u.alive && u.hp / u.maxHp < 0.45);
        if (hurt) castMend(run);
        if (run.battle.enemies.filter(e => e.alive).length >= 3) castNova(run);
        battleTick(run, 1 / 30);
        run.battle.events.length = 0;
      }
    }
    return run;
  }

  const api = {
    mulberry32, CARDS, CARD_BY_ID, POOLS, RARITY_WEIGHT, TOTAL_WAVES,
    createPools, poolDepth, isExhausted, exhaustedPools, drawOffers,
    provenPool, isOffPool, computeSynergies, createRun, applyPick,
    waveScaling, spawnWave, battleTick, castNova, castMend, simulateRun,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.DraftfallLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
