// Draftfall — presentation layer. All rules live in logic.js (DraftfallLogic).
(function () {
  'use strict';
  const L = window.DraftfallLogic;
  const $ = id => document.getElementById(id);
  const canvas = $('game'), ctx = canvas.getContext('2d');
  const W = 960, H = 540;

  const POOL_COLORS = { vanguard: '#ffb340', arcanum: '#4da3ff', wilds: '#5fd35f', enemy: '#ff5f6b' };
  const POOL_NAMES = { vanguard: 'Vanguard', arcanum: 'Arcanum', wilds: 'Wilds' };

  let run = null, offers = [], paused = false, muted = false, rerolls = 1, speedMult = 1;
  let floaters = [], tracers = [], particles = [], shake = 0, novaFlash = 0, mendFlash = 0;
  let lastTs = 0, acc = 0;

  // ---------- Sound (WebAudio bleeps, no assets) ----------
  let audio = null;
  function beep(freq, dur, type, vol, slide) {
    if (muted) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = type || 'square'; o.frequency.value = freq;
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), audio.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.06, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
      o.connect(g); g.connect(audio.destination);
      o.start(); o.stop(audio.currentTime + dur);
    } catch (e) { /* audio unavailable */ }
  }
  const SFX = {
    pick: () => beep(660, 0.12, 'triangle', 0.09, 240),
    hit: () => beep(180 + Math.random() * 60, 0.05, 'square', 0.02),
    death: () => beep(300, 0.25, 'sawtooth', 0.05, -220),
    nova: () => beep(120, 0.4, 'sawtooth', 0.1, 500),
    mend: () => beep(520, 0.3, 'sine', 0.08, 200),
    banner: () => { beep(440, 0.15, 'triangle', 0.08); setTimeout(() => beep(660, 0.2, 'triangle', 0.08), 120); },
    win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.25, 'triangle', 0.09), i * 140)),
    lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => beep(f, 0.3, 'triangle', 0.08), i * 160)),
  };

  // ---------- Screens ----------
  function show(id) {
    ['screen-title', 'screen-tutorial', 'screen-draft', 'screen-end'].forEach(s => $(s).classList.toggle('hidden', s !== id));
    if (!id) ['screen-title', 'screen-tutorial', 'screen-draft', 'screen-end'].forEach(s => $(s).classList.add('hidden'));
  }
  function banner(text, ms) {
    const b = $('banner'); b.textContent = text; b.classList.remove('hidden');
    SFX.banner();
    setTimeout(() => b.classList.add('hidden'), ms || 1400);
  }

  function startRun() {
    run = L.createRun((Date.now() % 2147483647) >>> 0);
    floaters = []; tracers = []; particles = []; paused = false;
    updateHud();
    openDraft('Opening Draft — pick ' + run.draftsRemaining + ' cards');
  }

  function openDraft(title) {
    rerolls = 1;
    offers = L.drawOffers(run.pools, run.rng, 3, { minUnits: run.squad.length < 2 ? 2 : 0 });
    if (!offers.length) { endRun(false, 'Every pool ran dry. The draft itself defeated you.'); return; }
    $('draft-title').textContent = title || 'Draft';
    $('draft-sub').textContent = 'Picks left this phase: ' + run.draftsRemaining +
      ' · Proven pool: ' + (L.provenPool(run.pickHistory) ? POOL_NAMES[L.provenPool(run.pickHistory)] : '— (first pick sets it)');
    renderPoolBars(); renderCards(); renderSquadBar(); updateHud();
    show('screen-draft');
  }

  function renderPoolBars() {
    $('pool-bars').innerHTML = L.POOLS.map(p => {
      const pool = run.pools[p], pct = Math.round(100 * pool.depth / pool.initialDepth);
      return '<div class="poolbar' + (pool.depth <= 0 ? ' exhausted' : '') + '">' +
        '<span class="lbl" style="color:' + POOL_COLORS[p] + '">' + POOL_NAMES[p] + ' ' + pool.depth + '/' + pool.initialDepth + '</span>' +
        '<div class="track"><div class="fill" style="width:' + pct + '%;background:' + POOL_COLORS[p] + '"></div></div></div>';
    }).join('');
  }

  function cardStats(c) {
    if (c.kind === 'unit') return 'HP ' + c.hp + ' · DMG ' + c.dmg + '<br>' + (c.range >= 60 ? 'Ranged' : 'Melee') + (c.slow ? ' · slows' : '') + (c.heal ? ' · heals allies' : '') + '<br>' + c.desc;
    return c.desc;
  }
  function renderCards() {
    $('draft-cards').innerHTML = offers.map((c, i) => {
      const off = L.isOffPool(run.pickHistory, c);
      const left = run.pools[c.pool].remaining[c.id];
      return '<div class="card rarity-' + c.rarity + '" data-i="' + i + '" tabindex="0">' +
        '<div class="cname">' + (i + 1) + '. ' + c.name + '</div>' +
        '<div class="cpool" style="color:' + POOL_COLORS[c.pool] + '">' + POOL_NAMES[c.pool] + ' · ' + c.rarity + ' · ' + c.kind + '</div>' +
        '<div class="cstats">' + cardStats(c) + '</div>' +
        '<div class="ccopies">' + left + ' cop' + (left === 1 ? 'y' : 'ies') + ' left in pool</div>' +
        (off ? '<span class="offpool">OFF-POOL: -10% HP, +4% squad dmg</span>' : '') +
        triadHint(c) +
        '</div>';
    }).join('');
    $('draft-cards').innerHTML += '<button id="btn-reroll" class="card" style="text-align:center;justify-content:center" ' + (rerolls > 0 ? '' : 'disabled') + '>Reroll offers (R)<br><span style="font-size:12px;color:#8b96bd">' + rerolls + ' left this draft</span></button>';
    const rb = $('btn-reroll'); if (rb) rb.addEventListener('click', reroll);
    document.querySelectorAll('.card[data-i]').forEach(el => {
      el.addEventListener('click', () => pick(+el.dataset.i));
      el.addEventListener('mouseenter', () => el.classList.add('focused'));
      el.addEventListener('mouseleave', () => el.classList.remove('focused'));
    });
  }

  function triadHint(c) {
    if (c.kind !== 'unit') return '';
    const have = new Set(run.squad.map(u => u.pool));
    if (have.has(c.pool)) return '';
    have.add(c.pool);
    return have.size === 3 ? '<span class="offpool" style="background:#1d4a2b;color:#b7f0b1">ACTIVATES TRIAD +12% DMG</span>' : '';
  }
  function reroll() {
    if (!run || run.state !== 'draft' || rerolls <= 0) return;
    rerolls -= 1; SFX.pick();
    offers = L.drawOffers(run.pools, run.rng, 3, { minUnits: run.squad.length < 2 ? 2 : 0 });
    renderCards(); renderPoolBars();
    $('draft-sub').textContent += ' · reroll used';
  }
  function pick(i) {
    if (!run || run.state !== 'draft' || !offers[i]) return;
    const res = L.applyPick(run, offers[i].id);
    SFX.pick();
    if (L.isExhausted(run.pools, res.card.pool)) banner(POOL_NAMES[res.card.pool].toUpperCase() + ' EXHAUSTED! +10% DMG', 1600);
    updateHud(); renderSquadBar();
    if (run.draftsRemaining > 0) openDraft('Draft — ' + run.draftsRemaining + ' pick' + (run.draftsRemaining > 1 ? 's' : '') + ' left');
    else startBattle();
  }

  function startBattle() {
    show(null);
    L.spawnWave(run);
    banner(run.battle.wave === L.TOTAL_WAVES ? 'FINAL WAVE — THE DRAFTLORD' : 'WAVE ' + run.battle.wave, 1500);
    updateHud();
  }

  function endRun(won, sub) {
    show('screen-end');
    $('end-title').textContent = won ? '🏆 DRAFTLORD SLAIN' : '💀 RUN ENDED';
    $('end-sub').textContent = sub || (won ? 'Your draft outlived every pool. Mechanical exhaustion, mastered.' : 'The pools remember every pick. Draft again.');
    const syn = L.computeSynergies(run);
    $('end-stats').innerHTML =
      'Waves cleared: <b>' + run.wave + '/' + L.TOTAL_WAVES + '</b> · Kills: <b>' + run.stats.kills + '</b><br>' +
      'Picks: <b>' + run.stats.picks + '</b> (' + run.offPoolPicks + ' off-pool) · Damage dealt: <b>' + run.stats.damageDealt + '</b><br>' +
      'Final synergies: ' + (syn.active.join(' · ') || 'none') + '<br>' +
      'Pools left: ' + L.POOLS.map(p => POOL_NAMES[p] + ' ' + run.pools[p].depth).join(' · ');
    if (won) SFX.win(); else SFX.lose();
  }

  // ---------- HUD ----------
  function updateHud() {
    if (!run) return;
    $('wave-label').textContent = run.state === 'battle' ? 'Wave ' + run.battle.wave + '/' + L.TOTAL_WAVES : 'Waves cleared ' + run.wave + '/' + L.TOTAL_WAVES;
    const syn = L.computeSynergies(run);
    $('synergy-label').textContent = syn.active.length ? '⚡ ' + syn.active.join(' · ') : '';
    $('synergy-label').title = 'Damage x' + syn.dmgMult.toFixed(2);
  }
  function renderSquadBar() {
    if (!run) { $('squad-bar').innerHTML = ''; return; }
    $('squad-bar').innerHTML = run.squad.map(u =>
      '<span class="chip' + (u.alive ? '' : ' dead') + '" style="border-color:' + POOL_COLORS[u.pool] + '">' + u.name + ' ' + Math.max(0, Math.ceil(u.hp)) + '/' + u.maxHp + '</span>').join('');
  }
  function updateAbilities() {
    if (!run) return;
    [['nova', $('btn-nova')], ['mend', $('btn-mend')]].forEach(([k, btn]) => {
      const ab = run.abilities[k];
      const ready = run.state === 'battle' && ab.timer <= 0;
      btn.disabled = !ready;
      btn.classList.toggle('ready', ready);
      btn.querySelector('.cd').style.width = (ab.timer > 0 ? (100 * (1 - ab.timer / ab.cd)) : 100) + '%';
      btn.firstChild.textContent = (k === 'nova' ? 'Q' : 'W') + ' ';
      btn.childNodes[1].textContent = (k === 'nova' ? 'Nova Blast Lv' + ab.level : 'Mend Lv' + ab.level) + (ab.timer > 0 ? ' (' + ab.timer.toFixed(0) + 's)' : '');
    });
  }

  // ---------- Battle rendering ----------
  function drawUnit(u) {
    const s = (u.scale || 1) * 13;
    const bob = Math.sin(Date.now() / 280 + u.uid) * 1.6;
    ctx.save(); ctx.translate(u.x, u.y + bob);
    if (u.flash > 0) { ctx.shadowColor = '#fff'; ctx.shadowBlur = 18 * u.flash; }
    ctx.fillStyle = POOL_COLORS[u.pool] || '#ccc';
    ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 2;
    ctx.beginPath();
    if (u.side === 'enemy') { // jagged diamond
      ctx.moveTo(0, -s); ctx.lineTo(s, 0); ctx.lineTo(0, s); ctx.lineTo(-s, 0);
    } else if (u.range >= 60) { // triangle for ranged
      ctx.moveTo(s, 0); ctx.lineTo(-s, -s * 0.8); ctx.lineTo(-s, s * 0.8);
    } else { ctx.arc(0, 0, s, 0, Math.PI * 2); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (u.boss) { ctx.fillStyle = '#ffd700'; ctx.beginPath(); ctx.arc(0, -s - 8, 5, 0, Math.PI * 2); ctx.fill(); }
    if (u.offPool && u.side === 'player') { ctx.fillStyle = '#e2c6ff'; ctx.beginPath(); ctx.arc(s * 0.7, -s * 0.7, 3.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    // HP bar
    const w = 34 * (u.scale || 1);
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(u.x - w / 2, u.y - s - 12, w, 5);
    ctx.fillStyle = u.side === 'player' ? '#5fd35f' : '#ff5f6b';
    ctx.fillRect(u.x - w / 2, u.y - s - 12, w * Math.max(0, u.hp / u.maxHp), 5);
    if (u.slowTimer > 0) { ctx.fillStyle = '#9fd8ff'; ctx.font = '10px sans-serif'; ctx.fillText('❄', u.x - 4, u.y - s - 16); }
    if (u.side === 'player') { ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(u.name, u.x, u.y + s + 12); ctx.textAlign = 'left'; }
  }

  function draw() {
    // Background: arena gradient + lane grid
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#14204a'); g.addColorStop(0.5, '#10162b'); g.addColorStop(1, '#3a1420');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.05)';
    for (let x = 0; x <= W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.font = 'bold 13px sans-serif';
    ctx.fillText('YOUR SQUAD', 60, 24); ctx.fillText('THE DRAFTLORD\'S HOST', W - 210, 24);
    if (!run) return;

    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    if (novaFlash > 0) { ctx.fillStyle = 'rgba(255,160,60,' + (novaFlash * 0.35) + ')'; ctx.fillRect(0, 0, W, H); }
    if (mendFlash > 0) { ctx.fillStyle = 'rgba(95,211,95,' + (mendFlash * 0.22) + ')'; ctx.fillRect(0, 0, W, H); }

    // Tracers (ranged shots / heals)
    tracers.forEach(t => {
      ctx.strokeStyle = t.color; ctx.globalAlpha = Math.max(0, t.life / 0.18); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(t.x1, t.y1); ctx.lineTo(t.x2, t.y2); ctx.stroke(); ctx.globalAlpha = 1;
    });

    if (run.battle) {
      run.battle.enemies.filter(u => u.alive).forEach(drawUnit);
      run.squad.filter(u => u.alive).forEach(drawUnit);
      // Boss HP
      const boss = run.battle.enemies.find(u => u.boss && u.alive);
      if (boss) {
        ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(280, 34, 400, 12);
        ctx.fillStyle = '#ff5f6b'; ctx.fillRect(280, 34, 400 * Math.max(0, boss.hp / boss.maxHp), 12);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 11px sans-serif'; ctx.fillText('THE DRAFTLORD', 440, 44);
      }
    } else {
      // Idle preview of squad during draft
      run.squad.forEach((u, i) => { const ox = u.x, oy = u.y; u.x = 180 + (i % 4) * 60; u.y = 200 + Math.floor(i / 4) * 70; drawUnit(u); u.x = ox; u.y = oy; });
    }

    particles.forEach(p => { ctx.fillStyle = p.color; ctx.globalAlpha = Math.max(0, p.life / p.maxLife); ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; });
    floaters.forEach(f => {
      ctx.font = 'bold ' + (f.big ? 20 : 14) + 'px sans-serif';
      ctx.fillStyle = f.color; ctx.globalAlpha = Math.min(1, f.life / 0.4);
      ctx.fillText(f.text, f.x, f.y); ctx.globalAlpha = 1;
    });
    ctx.restore();

    if (paused) { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff'; ctx.font = 'bold 40px sans-serif'; ctx.fillText('⏸ PAUSED', W / 2 - 110, H / 2); }
  }

  function consumeEvents() {
    if (!run || !run.battle) return;
    run.battle.events.forEach(ev => {
      if (ev.type === 'hit') {
        const jx = ev.nova ? 68 : 36, jy = ev.nova ? 28 : 10;
        floaters.push({ x: ev.x - 8 + (Math.random() * jx - jx / 2), y: ev.y + (Math.random() * jy - jy / 2), text: '-' + ev.amount, color: ev.nova ? '#ffb340' : (ev.side === 'player' ? '#ffd9a0' : '#ff8f98'), life: 0.8, big: !!ev.nova });
        if (ev.ranged && ev.fromX !== undefined) tracers.push({ x1: ev.fromX, y1: ev.fromY, x2: ev.x, y2: ev.y + 18, life: 0.18, color: ev.nova ? '#ffb340' : '#cfe6ff' });
        SFX.hit();
      } else if (ev.type === 'heal') {
        floaters.push({ x: ev.x - 8 + (Math.random() * 36 - 18), y: ev.y + (Math.random() * 10 - 5), text: '+' + ev.amount, color: '#5fd35f', life: 0.8 });
        if (ev.fromX !== undefined) tracers.push({ x1: ev.fromX, y1: ev.fromY, x2: ev.x, y2: ev.y + 20, life: 0.18, color: '#5fd35f' });
      } else if (ev.type === 'death') {
        SFX.death(); if (ev.boss) shake = 14;
        for (let i = 0; i < (ev.boss ? 40 : 12); i++) particles.push({ x: ev.x, y: ev.y, vx: (Math.random() - 0.5) * 220, vy: (Math.random() - 0.5) * 220, r: 2 + Math.random() * 3, life: 0.6, maxLife: 0.6, color: ev.side === 'player' ? '#9fd8ff' : '#ff5f6b' });
      } else if (ev.type === 'nova') { SFX.nova(); novaFlash = 1; shake = 8; }
      else if (ev.type === 'mend') { SFX.mend(); mendFlash = 1; }
      else if (ev.type === 'spawn') { banner('REINFORCEMENTS!', 800); }
    });
    run.battle.events.length = 0;
  }

  // ---------- Main loop ----------
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (ts - lastTs) / 1000 || 0); lastTs = ts;
    if (run && !paused) {
      if (run.state === 'battle') {
        acc += dt * speedMult;
        const step = 1 / 30;
        while (acc >= step) { L.battleTick(run, step); acc -= step; if (run.state !== 'battle') break; }
        consumeEvents();
        if (run.state === 'draft') { banner('WAVE CLEARED!', 900); setTimeout(() => { if (run.state === 'draft') openDraft('Draft — reinforce your squad'); }, 1100); }
        else if (run.state === 'victory') endRun(true);
        else if (run.state === 'defeat') endRun(false);
        renderSquadBar();
      }
      floaters.forEach(f => { f.y -= 34 * dt; f.life -= dt; }); floaters = floaters.filter(f => f.life > 0).slice(-40);
      tracers.forEach(t => { t.life -= dt; }); tracers = tracers.filter(t => t.life > 0);
      particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }); particles = particles.filter(p => p.life > 0);
      shake = Math.max(0, shake - dt * 30); novaFlash = Math.max(0, novaFlash - dt * 2.5); mendFlash = Math.max(0, mendFlash - dt * 2);
      updateAbilities(); updateHud();
    }
    draw();
  }
  requestAnimationFrame(frame);

  // ---------- Input ----------
  function castNova() { if (run && L.castNova(run)) consumeEvents(); }
  function castMend() { if (run && L.castMend(run)) consumeEvents(); }
  $('btn-nova').addEventListener('click', castNova);
  $('btn-mend').addEventListener('click', castMend);
  $('btn-start').addEventListener('click', () => show('screen-tutorial'));
  $('btn-tutorial-go').addEventListener('click', startRun);
  $('btn-restart').addEventListener('click', startRun);
  $('btn-help').addEventListener('click', () => show('screen-tutorial'));
  $('btn-pause').addEventListener('click', togglePause);
  $('btn-mute').addEventListener('click', toggleMute);
  function togglePause() { paused = !paused; $('btn-pause').textContent = paused ? '▶' : '⏸'; }
  function toggleMute() { muted = !muted; $('btn-mute').textContent = muted ? '🔇' : '🔊'; }
  document.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'p' || k === 'escape') togglePause();
    else if (k === 'm') toggleMute();
    else if (k === 'r') reroll();
    else if (k === 'f') { speedMult = speedMult === 1 ? 2 : 1; banner(speedMult + 'x SPEED', 700); }
    else if (k === 'q') castNova();
    else if (k === 'w') castMend();
    else if (['1', '2', '3'].includes(k)) pick(+k - 1);
    else if (k === ' ' && run && run.state === 'battle') { e.preventDefault(); castNova(); }
  });

  show('screen-title');
})();
