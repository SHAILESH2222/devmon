import React, { useEffect, useMemo, useRef, useState } from 'react';

const WORLD = 2400;
const ENEMY = {
  drone: { hp: 32, speed: 62, size: 13, color: '#ff4fa3' },
  runner: { hp: 24, speed: 112, size: 10, color: '#ffe54f' },
  tank: { hp: 150, speed: 36, size: 19, color: '#ad8cff' },
  splinter: { hp: 55, speed: 54, size: 15, color: '#5bffcc' },
  boss: { hp: 700, speed: 43, size: 34, color: '#ff7b5c' }
};

const weaponNames = ['Energy Bolt', 'Orbiting Knives', 'Shockwave', 'Lightning'];
const startWeapons = { bolt: 1, knives: 1, shockwave: 1, lightning: 1 };

const adSleep = (ms = 3000) => new Promise((r) => setTimeout(r, ms));

// CrazyGames SDK v2 integration points. Replace simulation with SDK calls.
const ads = {
  async interstitial(stage) {
    // await window.CrazyGames.SDK.ad.requestAd("midgame")
    console.info(`[Ad] Interstitial: ${stage}`);
    await adSleep();
  },
  async rewarded() {
    // const result = await window.CrazyGames.SDK.ad.requestAd("rewarded")
    console.info('[Ad] Rewarded');
    await adSleep();
    return true;
  }
};

const rnd = (a, b) => Math.random() * (b - a) + a;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function App() {
  const canvasRef = useRef(null);
  const miniRef = useRef(null);
  const audioRef = useRef(null);
  const [state, setState] = useState('menu');
  const [waveLabel, setWaveLabel] = useState('');
  const [adBusy, setAdBusy] = useState(false);
  const [tickUi, setTickUi] = useState(0);
  const reducedMotion = useMemo(
    () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  const g = useRef({
    t: 0,
    last: 0,
    player: { x: WORLD / 2, y: WORLD / 2, hp: 100, maxHp: 100, level: 1, xp: 0 },
    input: { x: 0, y: 0, k: {} },
    joy: { active: false, x: 0, y: 0 },
    shake: 0,
    enemies: [],
    projs: [],
    rings: [],
    sparks: [],
    nums: [],
    wave: 1,
    waveTimer: 0,
    sinceMid: 0,
    revived: false,
    prePlayed: false,
    score: 0,
    weapons: { ...startWeapons },
    knivesAngle: 0,
    nextShot: 0,
    nextShock: 0,
    nextLightning: 0
  });

  const playBeep = (freq, len = 0.06, type = 'sine') => {
    if (!audioRef.current) return;
    const ctx = audioRef.current;
    const o = ctx.createOscillator();
    const gain = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    gain.gain.value = 0.05;
    o.connect(gain);
    gain.connect(ctx.destination);
    o.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + len);
    o.stop(ctx.currentTime + len);
  };

  const spawnEnemy = (kind) => {
    const side = Math.floor(Math.random() * 4);
    const pad = 50;
    const base = ENEMY[kind];
    let x = 0;
    let y = 0;
    if (side === 0) { x = rnd(0, WORLD); y = -pad; }
    if (side === 1) { x = WORLD + pad; y = rnd(0, WORLD); }
    if (side === 2) { x = rnd(0, WORLD); y = WORLD + pad; }
    if (side === 3) { x = -pad; y = rnd(0, WORLD); }
    g.current.enemies.push({ id: crypto.randomUUID(), kind, x, y, hp: base.hp, maxHp: base.hp, t: 0 });
  };

  const spawnWave = () => {
    const gg = g.current;
    setWaveLabel(`Wave ${gg.wave}`);
    setTimeout(() => setWaveLabel(''), 1100);
    const amt = 7 + gg.wave * 2;
    for (let i = 0; i < amt; i += 1) {
      const pick = Math.random();
      let kind = 'drone';
      if (pick > 0.72) kind = 'runner';
      if (pick > 0.88) kind = 'tank';
      if (pick > 0.95) kind = 'splinter';
      spawnEnemy(kind);
    }
    if (gg.wave % 10 === 0) spawnEnemy('boss');
  };

  const damageEnemy = (e, d) => {
    e.hp -= d;
    g.current.nums.push({ x: e.x, y: e.y, t: 0, v: `${Math.floor(d)}` });
    if (e.hp <= 0) {
      g.current.score += 10;
      g.current.player.xp += 8;
      if (e.kind === 'splinter') {
        for (let i = 0; i < 3; i += 1) {
          const s = ENEMY.drone;
          g.current.enemies.push({
            id: crypto.randomUUID(),
            kind: 'drone',
            x: e.x + rnd(-10, 10),
            y: e.y + rnd(-10, 10),
            hp: s.hp,
            maxHp: s.hp,
            t: 0
          });
        }
      }
      for (let i = 0; i < 6; i += 1) g.current.sparks.push({ x: e.x, y: e.y, vx: rnd(-90, 90), vy: rnd(-90, 90), t: 0 });
      playBeep(250 + Math.random() * 100, 0.05, 'triangle');
      return true;
    }
    return false;
  };

  const update = (dt) => {
    const gg = g.current;
    if (state !== 'running' || adBusy) return;
    gg.t += dt;
    gg.sinceMid += dt;
    gg.waveTimer += dt;
    if (gg.waveTimer > 20) {
      gg.wave += 1;
      gg.waveTimer = 0;
      if (gg.wave <= 5) {
        const w = Object.keys(gg.weapons)[(gg.wave - 1) % 4];
        gg.weapons[w] = Math.min(5, gg.weapons[w] + 1);
      }
      spawnWave();
    }
    if (gg.sinceMid > 180) {
      gg.sinceMid = 0;
      setAdBusy(true);
      ads.interstitial('mid-game').finally(() => setAdBusy(false));
    }

    const moveX = gg.joy.active ? gg.joy.x : ((gg.input.k.ArrowRight || gg.input.k.d ? 1 : 0) - (gg.input.k.ArrowLeft || gg.input.k.a ? 1 : 0));
    const moveY = gg.joy.active ? gg.joy.y : ((gg.input.k.ArrowDown || gg.input.k.s ? 1 : 0) - (gg.input.k.ArrowUp || gg.input.k.w ? 1 : 0));
    const m = Math.hypot(moveX, moveY) || 1;
    gg.player.x = Math.max(0, Math.min(WORLD, gg.player.x + (moveX / m) * 180 * dt));
    gg.player.y = Math.max(0, Math.min(WORLD, gg.player.y + (moveY / m) * 180 * dt));

    gg.knivesAngle += dt * (1.4 + gg.weapons.knives * 0.35);

    if (gg.t > gg.nextShot && gg.weapons.bolt > 0) {
      gg.nextShot = gg.t + Math.max(0.16, 0.68 - gg.weapons.bolt * 0.1);
      const c = gg.weapons.bolt >= 4 ? 3 : 1;
      for (let i = 0; i < c; i += 1) {
        gg.projs.push({ x: gg.player.x, y: gg.player.y, vx: rnd(-40, 40), vy: rnd(-40, 40), life: 1.2, pierce: gg.weapons.bolt >= 5 ? 2 : 1 });
      }
      playBeep(760, 0.03, 'square');
    }
    if (gg.t > gg.nextShock && gg.weapons.shockwave > 0) {
      gg.nextShock = gg.t + (4.3 - gg.weapons.shockwave * 0.4);
      gg.rings.push({ x: gg.player.x, y: gg.player.y, r: 8, max: 120 + gg.weapons.shockwave * 26 });
      playBeep(140, 0.11, 'sawtooth');
    }
    if (gg.t > gg.nextLightning && gg.weapons.lightning > 0 && gg.enemies.length) {
      gg.nextLightning = gg.t + (2.8 - gg.weapons.lightning * 0.3);
      const jumps = 1 + gg.weapons.lightning;
      let target = gg.enemies.sort((a, b) => dist(a, gg.player) - dist(b, gg.player))[0];
      for (let j = 0; j < jumps && target; j += 1) {
        const previousTarget = target;
        damageEnemy(target, 20 + gg.weapons.lightning * 8);
        gg.sparks.push({ x: target.x, y: target.y, vx: 0, vy: 0, t: -0.4 });
        target = gg.enemies.find((e) => e.id !== previousTarget.id && dist(e, previousTarget) < 180);
      }
      gg.enemies = gg.enemies.filter((e) => e.hp > 0);
      playBeep(900, 0.04, 'triangle');
    }

    gg.projs.forEach((p) => {
      const near = gg.enemies.sort((a, b) => dist(a, p) - dist(b, p))[0];
      if (near) {
        const dx = near.x - p.x;
        const dy = near.y - p.y;
        const mm = Math.hypot(dx, dy) || 1;
        p.vx += (dx / mm) * 180 * dt;
        p.vy += (dy / mm) * 180 * dt;
      }
      const mm = Math.hypot(p.vx, p.vy) || 1;
      p.x += (p.vx / mm) * 340 * dt;
      p.y += (p.vy / mm) * 340 * dt;
      p.life -= dt;
      gg.enemies.forEach((e) => {
        if (p.life > 0 && dist(p, e) < ENEMY[e.kind].size + 5) {
          if (damageEnemy(e, 16 + gg.weapons.bolt * 7)) p.pierce -= 1;
          else p.pierce -= 1;
          if (p.pierce <= 0) p.life = -1;
        }
      });
    });
    gg.projs = gg.projs.filter((p) => p.life > 0);

    gg.rings.forEach((r) => {
      r.r += dt * (240 + gg.weapons.shockwave * 26);
      gg.enemies.forEach((e) => {
        const d = dist(r, e);
        if (Math.abs(d - r.r) < 8) {
          const dx = e.x - gg.player.x;
          const dy = e.y - gg.player.y;
          const m2 = Math.hypot(dx, dy) || 1;
          e.x += (dx / m2) * (26 + gg.weapons.shockwave * 6);
          e.y += (dy / m2) * (26 + gg.weapons.shockwave * 6);
          damageEnemy(e, 10 + gg.weapons.shockwave * 6);
        }
      });
    });
    gg.rings = gg.rings.filter((r) => r.r < r.max);

    gg.enemies.forEach((e) => {
      e.t += dt;
      const dx = gg.player.x - e.x;
      const dy = gg.player.y - e.y;
      const mm = Math.hypot(dx, dy) || 1;
      e.x += (dx / mm) * ENEMY[e.kind].speed * dt;
      e.y += (dy / mm) * ENEMY[e.kind].speed * dt;

      for (let i = 0; i < gg.weapons.knives + 1; i += 1) {
        const a = gg.knivesAngle + (i / (gg.weapons.knives + 1)) * Math.PI * 2;
        const kx = gg.player.x + Math.cos(a) * 55;
        const ky = gg.player.y + Math.sin(a) * 55;
        if (Math.hypot(kx - e.x, ky - e.y) < ENEMY[e.kind].size + 9) damageEnemy(e, (8 + gg.weapons.knives * 2) * dt * 14);
      }

      if (dist(e, gg.player) < ENEMY[e.kind].size + 13) {
        gg.player.hp -= dt * (e.kind === 'tank' ? 17 : 12);
        if (!reducedMotion) gg.shake = 8;
      }
    });
    gg.enemies = gg.enemies.filter((e) => e.hp > 0);

    gg.sparks.forEach((s) => {
      s.t += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    });
    gg.sparks = gg.sparks.filter((s) => s.t < 0.45);

    gg.nums.forEach((n) => { n.t += dt; n.y -= dt * 24; });
    gg.nums = gg.nums.filter((n) => n.t < 0.8);
    gg.shake = Math.max(0, gg.shake - dt * 24);

    if (gg.player.hp <= 0) setState('dead');
    setTickUi((v) => (v + 1) % 10000);
  };

  const draw = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    const { width, height } = c;
    const gg = g.current;
    const camX = gg.player.x - width / 2;
    const camY = gg.player.y - height / 2;
    const sx = reducedMotion ? 0 : (Math.random() - 0.5) * gg.shake;
    const sy = reducedMotion ? 0 : (Math.random() - 0.5) * gg.shake;

    ctx.fillStyle = '#050812';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(-camX + sx, -camY + sy);

    ctx.strokeStyle = 'rgba(48,85,138,0.2)';
    for (let i = 0; i < WORLD; i += 80) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i, WORLD);
      ctx.moveTo(0, i); ctx.lineTo(WORLD, i);
      ctx.stroke();
    }

    gg.rings.forEach((r) => {
      ctx.strokeStyle = 'rgba(75,211,255,0.44)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    });

    gg.projs.forEach((p) => {
      ctx.fillStyle = '#38f7ff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    });

    gg.enemies.forEach((e) => {
      const ec = ENEMY[e.kind];
      ctx.fillStyle = ec.color;
      ctx.beginPath();
      ctx.arc(e.x, e.y, ec.size, 0, Math.PI * 2);
      ctx.fill();
      if (e.kind === 'tank' || e.kind === 'boss') {
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(e.x - 20, e.y - ec.size - 12, 40, 5);
        ctx.fillStyle = '#7bff8f';
        ctx.fillRect(e.x - 20, e.y - ec.size - 12, 40 * (e.hp / e.maxHp), 5);
      }
    });

    for (let i = 0; i < gg.weapons.knives + 1; i += 1) {
      const a = gg.knivesAngle + (i / (gg.weapons.knives + 1)) * Math.PI * 2;
      const kx = gg.player.x + Math.cos(a) * 55;
      const ky = gg.player.y + Math.sin(a) * 55;
      ctx.fillStyle = '#d8fbff';
      ctx.fillRect(kx - 5, ky - 5, 10, 10);
    }

    ctx.fillStyle = '#61f5ff';
    ctx.beginPath();
    ctx.arc(gg.player.x, gg.player.y, 14, 0, Math.PI * 2);
    ctx.fill();

    gg.sparks.forEach((s) => {
      ctx.fillStyle = `rgba(255,120,240,${1 - Math.max(0, s.t / 0.45)})`;
      ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
    });

    gg.nums.forEach((n) => {
      ctx.fillStyle = `rgba(255,255,255,${1 - n.t / 0.8})`;
      ctx.fillText(n.v, n.x, n.y);
    });

    ctx.restore();

    const m = miniRef.current?.getContext('2d');
    if (m) {
      m.clearRect(0, 0, 140, 140);
      m.strokeStyle = '#275b7f';
      m.strokeRect(0, 0, 140, 140);
      const px = (gg.player.x / WORLD) * 140;
      const py = (gg.player.y / WORLD) * 140;
      m.fillStyle = '#56f7ff';
      m.fillRect(px - 2, py - 2, 4, 4);
      m.fillStyle = '#ff6ab4';
      gg.enemies.slice(0, 100).forEach((e) => m.fillRect((e.x / WORLD) * 140, (e.y / WORLD) * 140, 2, 2));
    }
  };

  useEffect(() => {
    const fit = () => {
      const c = canvasRef.current;
      if (!c) return;
      c.width = window.innerWidth;
      c.height = window.innerHeight;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    let raf = 0;
    const loop = (ts) => {
      if (!g.current.last) g.current.last = ts;
      const dt = Math.min(0.033, (ts - g.current.last) / 1000);
      g.current.last = ts;
      update(dt);
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });

  useEffect(() => {
    const down = (e) => { g.current.input.k[e.key] = true; };
    const up = (e) => { g.current.input.k[e.key] = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const start = async () => {
    if (!audioRef.current) audioRef.current = new AudioContext();
    const gg = g.current;
    gg.enemies = [];
    gg.projs = [];
    gg.rings = [];
    gg.sparks = [];
    gg.nums = [];
    gg.player = { x: WORLD / 2, y: WORLD / 2, hp: 100, maxHp: 100, level: 1, xp: 0 };
    gg.wave = 1;
    gg.waveTimer = 0;
    gg.sinceMid = 0;
    gg.revived = false;
    gg.score = 0;
    gg.weapons = { ...startWeapons };
    if (!gg.prePlayed) {
      setAdBusy(true);
      await ads.interstitial('pre-game');
      setAdBusy(false);
      gg.prePlayed = true;
    }
    spawnWave();
    setState('running');
  };

  const playAgain = async () => {
    setAdBusy(true);
    await ads.interstitial('death-play-again');
    setAdBusy(false);
    start();
  };

  const revive = async () => {
    const gg = g.current;
    if (gg.revived) return;
    setAdBusy(true);
    const ok = await ads.rewarded();
    setAdBusy(false);
    if (!ok) return;
    gg.revived = true;
    gg.player.hp = gg.player.maxHp * 0.5;
    gg.enemies = gg.enemies.filter((e) => dist(e, gg.player) > 250);
    setState('running');
  };

  const player = g.current.player;
  const isMobile = window.matchMedia('(pointer: coarse)').matches;

  return (
    <div className="app">
      <canvas ref={canvasRef} className="game-canvas" aria-label="Neon arena canvas" />
      <div className="ui-layer">
        <div className="top-bar">
          <div className="panel" aria-live="polite">
            <div>HP {Math.ceil(player.hp)}/{player.maxHp} · Wave {g.current.wave} · Score {g.current.score}</div>
            <div className="hp"><span style={{ width: `${Math.max(0, (player.hp / player.maxHp) * 100)}%` }} /></div>
          </div>
          <div className="panel">Enemies {g.current.enemies.length}</div>
          <div className="panel">{adBusy ? 'Ad break…' : waveLabel || 'Survive'}</div>
        </div>

        <div className="bottom-bar">
          <canvas ref={miniRef} className="minimap" width={140} height={140} aria-label="Minimap" />
          <div className="panel weapon-grid">
            {weaponNames.map((w, i) => {
              const key = ['bolt', 'knives', 'shockwave', 'lightning'][i];
              return <div key={w}>{w}: {'★'.repeat(g.current.weapons[key])}{'☆'.repeat(5 - g.current.weapons[key])}</div>;
            })}
          </div>
          {isMobile && (
            <Joystick
              onMove={(x, y) => {
                g.current.joy = { active: true, x, y };
              }}
              onStop={() => {
                g.current.joy = { active: false, x: 0, y: 0 };
              }}
            />
          )}
        </div>

        {(state === 'menu' || state === 'dead' || adBusy) && (
          <div className="center-overlay">
            <div className="card">
              {state === 'menu' && <><h2>Neon Arena Survival</h2><p>Move with WASD/Arrows or joystick. Auto-attacks trigger by weapon cadence.</p></>}
              {state === 'dead' && <><h2>System Failure</h2><p>You reached wave {g.current.wave}, score {g.current.score}.</p></>}
              {adBusy && <p>Simulated ad (3s). Replace with CrazyGames SDK v2 calls in marked functions.</p>}
              {!adBusy && state === 'menu' && <button onClick={start}>Start Run</button>}
              {!adBusy && state === 'dead' && (
                <>
                  <button onClick={playAgain}>Play Again</button>
                  <button onClick={revive} disabled={g.current.revived}>Watch Ad to Revive</button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      {tickUi && null}
    </div>
  );
}

function Joystick({ onMove, onStop }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const onPointerMove = (e) => {
    if (!(e.buttons || e.pressure)) return;
    const r = ref.current.getBoundingClientRect();
    let x = e.clientX - (r.left + r.width / 2);
    let y = e.clientY - (r.top + r.height / 2);
    const m = Math.hypot(x, y);
    const max = 38;
    if (m > max) {
      x = (x / m) * max;
      y = (y / m) * max;
    }
    setPos({ x, y });
    onMove(x / max, y / max);
  };

  return (
    <div
      ref={ref}
      className="joystick"
      role="application"
      aria-label="Virtual joystick"
      onPointerDown={onPointerMove}
      onPointerMove={onPointerMove}
      onPointerUp={() => { setPos({ x: 0, y: 0 }); onStop(); }}
      onPointerCancel={() => { setPos({ x: 0, y: 0 }); onStop(); }}
    >
      <div className="stick" style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }} />
    </div>
  );
}

export default App;
