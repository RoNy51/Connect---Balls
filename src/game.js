// Connect the Balls - free-form line puzzle (Phaser 3)
// Drag a smooth line from one ball to its matching ball.
// Lines can't cross other lines, can't touch other balls, and can't cross themselves.
// 960x540 (16:9) canvas, scaled to fit desktop and mobile.

// Portrait on phones held upright, landscape everywhere else.
const PORTRAIT = window.innerHeight > window.innerWidth;
const W = PORTRAIT ? 540 : 960;
const H = PORTRAIT ? 960 : 540;

const LAYOUT = PORTRAIT ? {
  area: { x0: 16, y0: 130, x1: 524, y1: 920 },
  hud: { x: 16, y: 30, size: 20 },
  status: { x: 270, y: 112 },
  clear: { x: 398, y: 30, w: 76 },
  menuBtn: { x: 496, y: 30, w: 76 },
  btnFont: 16,
  slider: { x: 230, y: 84, w: 180 },
  menu: { title: [230, 300], desc: [420, 446], saved: 510, cont: 580, newg: 650, play: 600,
          volLabel: [130, H - 120], volSlider: [320, H - 120], shapes: [270, H - 50] },
} : {
  area: { x0: 16, y0: 72, x1: 944, y1: 528 },
  hud: { x: 24, y: 30, size: 22 },
  status: { x: 480, y: 512 },
  clear: { x: 770, y: 30, w: 120 },
  menuBtn: { x: 898, y: 30, w: 120 },
  btnFont: 18,
  slider: { x: 510, y: 30, w: 160 },
  menu: { title: [150, 220], desc: [280, 306], saved: 345, cont: 395, newg: 462, play: 410,
          volLabel: [130, 512], volSlider: [330, 512], shapes: [560, 512] },
};
const AREA = LAYOUT.area;   // play area
const BALL_R = 18;      // ball radius
const LINE_W = 10;      // line thickness
const GAP = 14;         // minimum clearance between different lines
const STEP = 6;         // collision-check step size along the pointer path
const MAX_PAIRS = 8;
const LEVELS_PER_AD = 3;
const SAVE_KEY = "connect-balls-level";

const BALL_COLORS = [0xff004d, 0x00e436, 0x29adff, 0xffec27, 0xff77a8, 0xffa300, 0xab5236, 0x7e2553];
const BG = 0x1d2b53;
const FIELD = 0x29366f;
const TEXT = "#ffffff";
const GOLD = "#ffec27";

// Poki SDK helpers: safe when the SDK is missing (local testing).
const Poki = {
  call(fn, ...args) {
    try {
      if (window.PokiSDK && typeof window.PokiSDK[fn] === "function") {
        return window.PokiSDK[fn](...args);
      }
    } catch (e) { /* keep the game running */ }
    return null;
  },
  init() { this.call("init"); },
  loadingFinished() { this.call("gameLoadingFinished"); },
  gameplayStart() { this.call("gameplayStart"); },
  gameplayStop() { this.call("gameplayStop"); },
  commercialBreak(onEnd) {
    const p = this.call("commercialBreak", () => {});
    if (p && p.then) { p.then(onEnd, onEnd); } else { onEnd(); }
  },
};

function loadSavedLevel() {
  try { return Number(localStorage.getItem(SAVE_KEY)) || 1; } catch (e) { return 1; }
}
function saveLevel(n) {
  try { localStorage.setItem(SAVE_KEY, String(n)); } catch (e) { /* private mode */ }
}

// ---------- settings, sound, shapes ----------

const SETTINGS_KEY = "connect-balls-settings";
const Settings = { volume: 0.7, shapes: false };
try {
  const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
  if (saved) {
    if (typeof saved.volume === "number") Settings.volume = saved.volume;
    else if (saved.sound === false) Settings.volume = 0;   // migrate the old on/off setting
    if (typeof saved.shapes === "boolean") Settings.shapes = saved.shapes;
  }
} catch (e) { /* ignore */ }
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(Settings)); } catch (e) { /* private mode */ }
}
function soundLabel() { return Settings.sound ? "Sound: On" : "Sound: Off"; }
function shapesLabel() { return Settings.shapes ? "Shapes: On" : "Shapes: Off"; }

// Web Audio: sounds are generated in code, so no audio files are needed.
let audioCtx = null;
function getAudio() {
  if (Settings.volume <= 0) return null;
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  } catch (e) { return null; }
}
function tone(freq, dur, type = "sine", vol = 0.15, slideTo = null, delay = 0) {
  const level = vol * Settings.volume;
  if (level <= 0) return;
  const ctx = getAudio();
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(level, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}
const SFX = {
  click() { tone(600, 0.05, "square", 0.05); },
  connect() { tone(523, 0.12, "triangle", 0.2); tone(784, 0.18, "triangle", 0.2, null, 0.08); },
  blocked() { tone(170, 0.16, "sawtooth", 0.06, 110); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, "triangle", 0.18, null, i * 0.12)); },
};

// Shapes used to tell pairs apart in colorblind mode.
const SHAPE_COUNT = 8;
function shapePoints(shape, cx, cy, r) {
  const at = (pts) => pts.map(([x, y]) => ({ x: cx + x * r, y: cy + y * r }));
  const poly = (n, rot, scale) => Array.from({ length: n }, (_, i) => {
    const a = rot + (i * 2 * Math.PI) / n;
    return [Math.cos(a) * scale, Math.sin(a) * scale];
  });
  switch (shape) {
    case 1: return at(poly(4, Math.PI / 4, 1));                       // square
    case 2: return at(poly(3, -Math.PI / 2, 1.1));                    // triangle
    case 3: return at(poly(4, 0, 1.15));                              // diamond
    case 4: {                                                          // star
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const k = i % 2 === 0 ? 1.1 : 0.5;
        pts.push([Math.cos(a) * k, Math.sin(a) * k]);
      }
      return at(pts);
    }
    case 5: return at(poly(6, 0, 1));                                 // hexagon
    case 6: return at(plusPoints());                                  // plus
    case 7: return at(plusPoints().map(([x, y]) => [x * Math.SQRT1_2 - y * Math.SQRT1_2, x * Math.SQRT1_2 + y * Math.SQRT1_2])); // cross
    default: return null;                                             // circle
  }
}
function plusPoints() {
  return [[-0.4, -1], [0.4, -1], [0.4, -0.4], [1, -0.4], [1, 0.4], [0.4, 0.4], [0.4, 1], [-0.4, 1], [-0.4, 0.4], [-1, 0.4], [-1, -0.4], [-0.4, -0.4]];
}
function fillShape(g, shape, x, y, r, color, alpha = 1) {
  g.fillStyle(color, alpha);
  const pts = shapePoints(shape, x, y, r);
  if (pts) g.fillPoints(pts, true);
  else g.fillCircle(x, y, r);
}

// ---------- geometry ----------

function ptSeg(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const l2 = vx * vx + vy * vy;
  let t = l2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(ax + t * vx - px, ay + t * vy - py);
}

function orient(ax, ay, bx, by, cx, cy) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segsCross(a, b, c, d) {
  const d1 = orient(c.x, c.y, d.x, d.y, a.x, a.y);
  const d2 = orient(c.x, c.y, d.x, d.y, b.x, b.y);
  const d3 = orient(a.x, a.y, b.x, b.y, c.x, c.y);
  const d4 = orient(a.x, a.y, b.x, b.y, d.x, d.y);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

// Minimum distance between two segments (0 if they cross).
function segDist(a, b, c, d) {
  if (segsCross(a, b, c, d)) return 0;
  return Math.min(
    ptSeg(a.x, a.y, c.x, c.y, d.x, d.y),
    ptSeg(b.x, b.y, c.x, c.y, d.x, d.y),
    ptSeg(c.x, c.y, a.x, a.y, b.x, b.y),
    ptSeg(d.x, d.y, a.x, a.y, b.x, b.y)
  );
}

function inArea(p, margin = BALL_R) {
  return p.x >= AREA.x0 + margin && p.x <= AREA.x1 - margin && p.y >= AREA.y0 + margin && p.y <= AREA.y1 - margin;
}

// Shared test for placing a segment a->q.
// otherSegs: segments of lines that must keep GAP distance.
// ownSegs: this line's earlier segments (the last `skip` are exempt, they touch a).
// balls: ball centers that the segment must avoid (own balls should be excluded by caller).
function segmentClear(a, q, otherSegs, ownSegs, skip, balls, opts) {
  for (const s of otherSegs) if (segDist(a, q, s.a, s.b) < opts.otherGap) return false;
  for (let i = 0; i < ownSegs.length - skip; i++) {
    const s = ownSegs[i];
    if (segDist(a, q, s.a, s.b) < opts.ownGap) return false;
  }
  for (const b of balls) if (ptSeg(b.x, b.y, a.x, a.y, q.x, q.y) < opts.ballGap) return false;
  return true;
}

// ---------- level generation ----------

// Random non-crossing free-form lines. Their endpoints become the balls, so every level is solvable.
function generateLevel(level) {
  const n = Math.min(3 + Math.floor((level - 1) / 2), MAX_PAIRS);

  for (let attempt = 0; attempt < 300; attempt++) {
    const allSegs = [];
    const balls = [];
    const pairs = [];
    let ok = true;

    for (let c = 0; c < n && ok; c++) {
      let done = false;
      for (let t = 0; t < 80 && !done; t++) {
        const start = {
          x: AREA.x0 + BALL_R + 20 + Math.random() * (AREA.x1 - AREA.x0 - 2 * BALL_R - 40),
          y: AREA.y0 + BALL_R + 20 + Math.random() * (AREA.y1 - AREA.y0 - 2 * BALL_R - 40),
        };
        if (balls.some((b) => Math.hypot(b.x - start.x, b.y - start.y) < 2 * BALL_R + GAP)) continue;

        const pts = [start];
        const mySegs = [];
        const segCount = 2 + Math.floor(Math.random() * 3); // 2 to 4 segments
        let good = true;
        for (let k = 0; k < segCount && good; k++) {
          let placed = false;
          for (let u = 0; u < 30 && !placed; u++) {
            const last = pts[pts.length - 1];
            const ang = Math.random() * Math.PI * 2;
            const len = 90 + Math.random() * 90;
            const q = { x: last.x + Math.cos(ang) * len, y: last.y + Math.sin(ang) * len };
            if (!inArea(q)) continue;
            if (segmentClear(last, q, allSegs, mySegs, 1, balls, { otherGap: GAP, ownGap: GAP, ballGap: BALL_R + GAP })) {
              mySegs.push({ a: last, b: q });
              pts.push(q);
              placed = true;
            }
          }
          if (!placed) good = false;
        }
        if (!good) continue;

        const end = pts[pts.length - 1];
        if (balls.some((b) => Math.hypot(b.x - end.x, b.y - end.y) < 2 * BALL_R + GAP)) continue;
        if (Math.hypot(end.x - start.x, end.y - start.y) < 2 * BALL_R + GAP) continue;

        allSegs.push(...mySegs);
        balls.push(start, end);
        pairs.push([start, end]);
        done = true;
      }
      if (!done) ok = false;
    }

    if (ok && pairs.length === n) return { pairs };
  }

  // Fallback: three simple horizontal pairs.
  const y0 = (AREA.y0 + AREA.y1) / 2;
  const xa = AREA.x0 + 60, xb = AREA.x1 - 60, gap = 110;
  return {
    pairs: [
      [{ x: xa, y: y0 - gap }, { x: xb, y: y0 - gap }],
      [{ x: xa, y: y0 }, { x: xb, y: y0 }],
      [{ x: xa, y: y0 + gap }, { x: xb, y: y0 + gap }],
    ],
  };
}

// ---------- UI ----------

const FONT = "'Trebuchet MS', Verdana, 'Segoe UI', Arial, sans-serif";
const TITLE_FONT = "'Arial Black', 'Trebuchet MS', Verdana, sans-serif";

function darken(c, f = 0.6) {
  const r = ((c >> 16) & 255) * f, g = ((c >> 8) & 255) * f, b = (c & 255) * f;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

// Text with a dark outline and drop shadow so it reads clearly on any background.
function label(scene, x, y, text, size, color = "#ffffff", font = FONT) {
  const t = scene.add.text(x, y, text, { fontFamily: font, fontSize: `${size}px`, color, align: "center" });
  t.setOrigin(0.5).setStroke("#0b1230", Math.max(3, size / 8)).setShadow(0, 4, "#000000", 6, true, true);
  return t;
}

// Background gradient used on every screen.
function drawBackground(scene) {
  const g = scene.add.graphics();
  g.fillGradientStyle(0x2a3b80, 0x2a3b80, 0x111a3d, 0x111a3d, 1);
  g.fillRect(0, 0, W, H);
  return g;
}

// Rounded, shaded button with hover and press feedback.
function makeButton(scene, x, y, w, h, text, onClick, fontSize = 26, color = 0x3b6fe0) {
  const container = scene.add.container(x, y);
  const shadow = scene.add.graphics();
  shadow.fillStyle(0x000000, 0.35);
  shadow.fillRoundedRect(-w / 2 + 2, -h / 2 + 6, w, h, 16);

  const body = scene.add.graphics();
  body.fillStyle(darken(color, 0.55), 1);
  body.fillRoundedRect(-w / 2, -h / 2, w, h, 16);
  body.fillStyle(color, 1);
  body.fillRoundedRect(-w / 2, -h / 2, w, h - 6, 16);
  body.fillStyle(0xffffff, 0.18);
  body.fillRoundedRect(-w / 2 + 6, -h / 2 + 5, w - 12, h * 0.35, 12);

  const t = label(scene, 0, -2, text, fontSize);
  container.add([shadow, body, t]);
  container.labelText = t;

  const hit = scene.add.zone(0, 0, w, h).setOrigin(0.5).setInteractive({ useHandCursor: true });
  container.add(hit);
  hit.on("pointerover", () => container.setScale(1.04));
  hit.on("pointerout", () => container.setScale(1));
  hit.on("pointerdown", () => { container.setScale(0.96); });
  hit.on("pointerup", () => { container.setScale(1.04); onClick(); });
  return container;
}

// Decorative balls for the title screen.
function decorBalls(scene) {
  const g = scene.add.graphics();
  const spots = PORTRAIT
    ? [[0.14, 0.08], [0.86, 0.1], [0.1, 0.5], [0.9, 0.55], [0.2, 0.92], [0.8, 0.93]].map(([fx, fy]) => [fx * W, fy * H])
    : [[140, 130], [820, 120], [110, 420], [860, 430], [250, 470], [720, 480]];
  spots.forEach(([x, y], i) => {
    const col = BALL_COLORS[i % BALL_COLORS.length];
    g.fillStyle(0x000000, 0.3);
    g.fillCircle(x + 4, y + 6, 26);
    g.fillStyle(col, 1);
    g.fillCircle(x, y, 26);
    g.fillStyle(0xffffff, 0.5);
    g.fillCircle(x - 8, y - 8, 7);
  });
}

// Draggable volume bar. Writes to Settings.volume and saves it.
function volumeSlider(scene, x, y, w) {
  const left = x - w / 2;
  const g = scene.add.graphics();
  const pct = scene.add.text(x + w / 2 + 18, y, "", { fontFamily: FONT, fontSize: "18px", color: TEXT })
    .setOrigin(0, 0.5).setStroke("#0b1230", 3);
  const hit = scene.add.zone(x, y, w + 40, 44).setInteractive({ useHandCursor: true });

  const draw = () => {
    const v = Settings.volume;
    g.clear();
    g.fillStyle(0x0b1230, 1);
    g.fillRoundedRect(left, y - 6, w, 12, 6);
    g.fillStyle(0xffec27, 1);
    g.fillRoundedRect(left, y - 6, Math.max(6, w * v), 12, 6);
    g.fillStyle(0x000000, 0.35);
    g.fillCircle(left + w * v + 2, y + 3, 11);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(left + w * v, y, 11);
    g.lineStyle(3, 0x3b5dc9, 1);
    g.strokeCircle(left + w * v, y, 11);
    pct.setText(`${Math.round(v * 100)}%`);
  };

  let dragging = false;
  const setFrom = (px) => {
    Settings.volume = Math.max(0, Math.min(1, (px - left) / w));
    saveSettings();
    draw();
  };
  hit.on("pointerdown", (p) => { dragging = true; setFrom(p.x); });
  const move = (p) => { if (dragging) setFrom(p.x); };
  const up = () => { if (dragging) { dragging = false; SFX.click(); } };
  scene.input.on("pointermove", move);
  scene.input.on("pointerup", up);
  // Remove the listeners when this scene restarts or stops.
  scene.events.once("shutdown", () => {
    scene.input.off("pointermove", move);
    scene.input.off("pointerup", up);
  });
  draw();
  return g;
}

class MenuScene extends Phaser.Scene {
  constructor() { super("Menu"); }

  create() {
    const M = LAYOUT.menu;
    const cx = W / 2;
    drawBackground(this);
    decorBalls(this);
    label(this, cx, M.title[0], "CONNECT", 62, "#ffec27", TITLE_FONT);
    label(this, cx, M.title[1], "THE BALLS", 62, "#ffec27", TITLE_FONT);
    label(this, cx, M.desc[0], "Draw a line from each ball", 20);
    label(this, cx, M.desc[1], "to its match. Lines can't cross or touch.", 20);

    const saved = loadSavedLevel();
    if (saved > 1) {
      label(this, cx, M.saved, `Saved progress: level ${saved}`, 20, "#ffec27");
      makeButton(this, cx, M.cont, 280, 62, "CONTINUE", () => this.start(saved), 28, 0x00b543);
      makeButton(this, cx, M.newg, 240, 46, "NEW GAME", () => { saveLevel(1); this.start(1); }, 18, 0x7e2553);
    } else {
      makeButton(this, cx, M.play, 280, 66, "PLAY", () => this.start(1), 32, 0x00b543);
    }

    label(this, M.volLabel[0], M.volLabel[1], "Volume", 18);
    volumeSlider(this, M.volSlider[0], M.volSlider[1], 180);
    makeButton(this, M.shapes[0], M.shapes[1], 170, 36, shapesLabel(), () => {
      Settings.shapes = !Settings.shapes; saveSettings(); this.scene.restart();
    }, 16, 0x3b6fe0);

    Poki.loadingFinished();
    Poki.gameplayStop();
  }

  start(level) {
    Poki.gameplayStart();
    this.scene.start("Game", { level });
  }
}

// ---------- game ----------

class GameScene extends Phaser.Scene {
  constructor() { super("Game"); }

  init(data) {
    this.level = data.level || 1;
  }

  create() {
    this.cameras.main.setBackgroundColor(BG);
    drawBackground(this);
    this.gfx = this.add.graphics();
    this.hudText = this.add.text(LAYOUT.hud.x, LAYOUT.hud.y, "", { fontFamily: FONT, fontSize: `${LAYOUT.hud.size}px`, color: TEXT, fontStyle: "bold" }).setOrigin(0, 0.5).setStroke("#0b1230", 4).setShadow(0, 3, "#000", 4, true, true);
    this.statusText = this.add.text(LAYOUT.status.x, LAYOUT.status.y, "", { fontFamily: TITLE_FONT, fontSize: "26px", color: GOLD }).setOrigin(0.5).setStroke("#0b1230", 5).setShadow(0, 3, "#000", 4, true, true);
    volumeSlider(this, LAYOUT.slider.x, LAYOUT.slider.y, LAYOUT.slider.w);
    const cl = LAYOUT.clear, mn = LAYOUT.menuBtn;
    makeButton(this, cl.x, cl.y, cl.w, 40, "CLEAR", () => this.clearLines(), LAYOUT.btnFont);
    makeButton(this, mn.x, mn.y, mn.w, 40, "MENU", () => { Poki.gameplayStop(); this.scene.start("Menu"); }, LAYOUT.btnFont);

    this.input.on("pointerdown", (p) => this.onDown(p));
    this.input.on("pointermove", (p) => this.onMove(p));
    this.input.on("pointerup", () => this.onUp());
    this.particles = [];

    this.startLevel();
  }

  startLevel() {
    this.solved = false;
    this.drag = null;             // { c, pts, startBall } while the player is drawing
    this.lvl = generateLevel(this.level);
    this.count = this.lvl.pairs.length;
    this.lines = this.lvl.pairs.map(() => null); // completed lines per color
    this.particles = [];
    this.lastConnected = 0;
    this.dirty = true;
    this.statusText.setText("");
    this.updateHud();
    Poki.gameplayStart();
  }

  // Ball under the pointer: { c, i } where i is 0 or 1 within the pair, or null.
  ballAt(x, y, radius = BALL_R + 10) {
    for (let c = 0; c < this.count; c++) {
      for (let i = 0; i < 2; i++) {
        const b = this.lvl.pairs[c][i];
        if (Math.hypot(b.x - x, b.y - y) <= radius) return { c, i };
      }
    }
    return null;
  }

  onDown(p) {
    if (this.solved) return;
    // Generous start area so a press slightly off-center still starts the line.
    const hit = this.ballAt(p.x, p.y, BALL_R + 16);
    if (!hit) return;

    SFX.click();
    this.lines[hit.c] = null;   // starting from a ball replaces its old line
    const b = this.lvl.pairs[hit.c][hit.i];
    this.drag = { c: hit.c, pts: [{ x: b.x, y: b.y }], startIdx: hit.i };
    this.dirty = true;
  }

  onMove(p) {
    if (!this.drag || this.solved) return;
    const last = this.drag.pts[this.drag.pts.length - 1];
    const dist = Math.hypot(p.x - last.x, p.y - last.y);
    const n = Math.max(1, Math.ceil(dist / STEP));
    // Walk the pointer path in small steps so fast moves can't jump over obstacles.
    for (let k = 1; k <= n && this.drag; k++) {
      const t = k / n;
      this.tryExtend({ x: last.x + (p.x - last.x) * t, y: last.y + (p.y - last.y) * t });
    }
    this.dirty = true;
  }

  tryExtend(q) {
    const d = this.drag;
    const c = d.c;
    if (!inArea(q, 4)) return;

    const a = d.pts[d.pts.length - 1];
    const otherPair = this.lvl.pairs[c][1 - d.startIdx];

    // Reached the matching ball: snap the line to it and finish.
    if (Math.hypot(q.x - otherPair.x, q.y - otherPair.y) <= BALL_R + 12) {
      if (!this.segmentOkForLine(a, otherPair, c)) return this.blockedFeedback();
      d.pts.push({ x: otherPair.x, y: otherPair.y });
      this.lines[c] = d.pts;
      this.drag = null;
      SFX.connect();
      return;
    }

    if (Math.hypot(q.x - a.x, q.y - a.y) < 0.5) return;

    if (!this.segmentOkForLine(a, q, c)) return this.blockedFeedback();
    d.pts.push(q);
  }

  blockedFeedback() {
    const now = this.time.now;
    if (!this.lastBlockSound || now - this.lastBlockSound > 350) {
      this.lastBlockSound = now;
      SFX.blocked();
    }
  }

  // Checks a->q against other colors' lines, this line's own earlier segments, and balls of other pairs.
  segmentOkForLine(a, q, c) {
    const otherSegs = [];
    for (let k = 0; k < this.count; k++) {
      if (k === c) continue;
      const pts = this.lines[k];
      if (pts) for (let i = 0; i < pts.length - 1; i++) otherSegs.push({ a: pts[i], b: pts[i + 1] });
    }
    const ownPts = this.drag ? this.drag.pts : [];
    const ownSegs = [];
    for (let i = 0; i < ownPts.length - 1; i++) ownSegs.push({ a: ownPts[i], b: ownPts[i + 1] });

    const avoid = [];
    for (let k = 0; k < this.count; k++) {
      if (k === c) continue;
      avoid.push(this.lvl.pairs[k][0], this.lvl.pairs[k][1]);
    }
    // Other lines: must not overlap (line thickness). Own line: only must not cross itself.
    // Balls: the line must not run into another ball's body.
    return segmentClear(a, q, otherSegs, ownSegs, 10, avoid, {
      otherGap: LINE_W + 2,
      ownGap: 0.5,
      ballGap: BALL_R + 2,
    });
  }

  onUp() {
    // Released before reaching the matching ball: discard the unfinished line.
    if (this.drag) {
      this.drag = null;
      this.dirty = true;
    }
  }

  connectedCount() {
    let n = 0;
    for (let c = 0; c < this.count; c++) if (this.lines[c]) n++;
    return n;
  }

  // Runs once per frame: redraw only when something changed.
  update(time, delta) {
    if (this.particles.length) {
      const dt = Math.min(delta, 50) / 1000;
      this.particles.forEach((p) => {
        p.vy += 420 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
      });
      this.particles = this.particles.filter((p) => p.life > 0);
      this.dirty = true;
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.redraw();
    const now = this.connectedCount();
    if (now !== this.lastConnected) {
      this.lastConnected = now;
      this.updateHud();
    }
    if (now === this.count && !this.solved) this.onLevelWin();
  }

  burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 120,
        life: 0.9 + Math.random() * 0.8,
        max: 1.7,
        size: 3 + Math.random() * 4,
        color,
      });
    }
  }

  celebrate() {
    SFX.win();
    this.cameras.main.shake(250, 0.004);
    this.lvl.pairs.forEach((pair, c) => {
      pair.forEach((b) => this.burst(b.x, b.y, BALL_COLORS[c], 22, 260));
    });
    const cx = (AREA.x0 + AREA.x1) / 2, cy = (AREA.y0 + AREA.y1) / 2;
    [0xffec27, 0xffffff].forEach((col) => this.burst(cx, cy, col, 30, 340));
  }

  onLevelWin() {
    this.solved = true;
    this.celebrate();
    this.drag = null;
    this.dirty = true;
    this.statusText.setText("Level clear!");
    this.statusText.setScale(0.4);
    this.tweens.add({ targets: this.statusText, scale: 1, duration: 450, ease: "Back.easeOut" });
    saveLevel(this.level + 1);

    this.time.delayedCall(1200, () => {
      this.level += 1;
      if ((this.level - 1) % LEVELS_PER_AD === 0) {
        Poki.gameplayStop();
        Poki.commercialBreak(() => this.startLevel());
      } else {
        this.startLevel();
      }
    });
  }

  clearLines() {
    if (this.solved) return;
    this.lines = this.lvl.pairs.map(() => null);
    this.drag = null;
    this.dirty = true;
  }

  updateHud() {
    this.hudText.setText(`Level ${this.level}   Connected ${this.lastConnected} / ${this.count}`);
    if (!this.solved) this.statusText.setText("");
  }

  // Line with shadow, dark outline, bright core, and highlight. Round joints throughout.
  drawLine(pts, color) {
    const g = this.gfx;
    const passes = [
      { w: LINE_W + 8, c: 0x000000, a: 0.3, dx: 3, dy: 4 },
      { w: LINE_W + 3, c: darken(color, 0.55), a: 1, dx: 0, dy: 0 },
      { w: LINE_W, c: color, a: 1, dx: 0, dy: 0 },
      { w: Math.max(2, LINE_W * 0.3), c: 0xffffff, a: 0.4, dx: -1.5, dy: -1.5 },
    ];
    passes.forEach((p) => {
      g.fillStyle(p.c, p.a);
      g.lineStyle(p.w, p.c, p.a);
      for (let i = 0; i < pts.length; i++) {
        g.fillCircle(pts[i].x + p.dx, pts[i].y + p.dy, p.w / 2);
        if (i > 0) g.lineBetween(pts[i - 1].x + p.dx, pts[i - 1].y + p.dy, pts[i].x + p.dx, pts[i].y + p.dy);
      }
    });
  }

  drawField() {
    const g = this.gfx;
    const x = AREA.x0, y = AREA.y0, w = AREA.x1 - AREA.x0, h = AREA.y1 - AREA.y0;
    // Soft shadow under the field.
    g.fillStyle(0x000000, 0.35);
    g.fillRoundedRect(x + 4, y + 8, w, h, 18);
    // Field with a vertical gradient.
    g.fillGradientStyle(0x3a4d9a, 0x3a4d9a, 0x243470, 0x243470, 1);
    g.fillRoundedRect(x, y, w, h, 18);
    // Faint dot grid for texture.
    g.fillStyle(0xffffff, 0.07);
    for (let gx = x + 20; gx < x + w; gx += 32) {
      for (let gy = y + 20; gy < y + h; gy += 32) g.fillCircle(gx, gy, 1.6);
    }
    // Border highlight.
    g.lineStyle(3, 0x7f94d6, 0.8);
    g.strokeRoundedRect(x, y, w, h, 18);
  }

  redraw() {
    const g = this.gfx;
    g.clear();
    this.drawField();

    // Completed lines, then the line being drawn.
    for (let c = 0; c < this.count; c++) {
      if (this.lines[c]) this.drawLine(this.lines[c], BALL_COLORS[c]);
    }
    if (this.drag) this.drawLine(this.drag.pts, BALL_COLORS[this.drag.c]);

    // Balls: shadow, shaded body, highlight, and a gold glow when connected.
    // In colorblind mode each pair also gets its own shape.
    for (let c = 0; c < this.count; c++) {
      const connected = !!this.lines[c];
      const col = BALL_COLORS[c];
      const shape = Settings.shapes ? c % SHAPE_COUNT : 0;
      for (let i = 0; i < 2; i++) {
        const b = this.lvl.pairs[c][i];
        fillShape(g, shape, b.x + 3, b.y + 5, BALL_R, 0x000000, 0.35);
        if (connected) {
          g.lineStyle(4, 0xffec27, 0.9);
          g.strokeCircle(b.x, b.y, BALL_R + 5);
        }
        fillShape(g, shape, b.x, b.y, BALL_R, darken(col, 0.55));
        fillShape(g, shape, b.x, b.y - 1.5, BALL_R - 3, col);
        g.fillStyle(0xffffff, 0.55);
        g.fillCircle(b.x - BALL_R * 0.35, b.y - BALL_R * 0.4, BALL_R * 0.28);
      }
    }

    // Celebration particles.
    this.particles.forEach((p) => {
      g.fillStyle(p.color, Math.max(0, Math.min(1, p.life / p.max)));
      g.fillCircle(p.x, p.y, p.size);
    });
  }
}

const config = {
  type: Phaser.AUTO,
  parent: "game",
  width: W,
  height: H,
  resolution: Math.min(window.devicePixelRatio || 1, 2),
  backgroundColor: BG,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [MenuScene, GameScene],
};

window.addEventListener("load", () => {
  Poki.init();
  new Phaser.Game(config);
});

// Rotating the device changes the layout, so reload to match the new orientation.
window.addEventListener("resize", () => {
  if ((window.innerHeight > window.innerWidth) !== PORTRAIT) window.location.reload();
});
