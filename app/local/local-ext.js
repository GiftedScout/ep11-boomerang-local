// Local-edition game shell: lineup editor (humans + 26 AI programs), up to 4
// local players, gamepad + second-keyboard input, fullscreen play, pause and
// result screens. Loaded as a module after the original arena bundle; talks to
// it through window.__EP11Local (hooks patched into arena-page) and
// window.__EP11_PAGE__.

const PAGE = () => window.__EP11_PAGE__;
const LIB = () => window.__EP11_LIB__ || {};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------------------------------------------------------------------
// static tables
// ---------------------------------------------------------------------------
const HUMAN_COLORS = ['#F5A524', '#38BDF8', '#34D399', '#E879F9'];
const CHAR_LIST = [
  ['astra', 'Astra', 'astra'], ['sol', 'Sol', 'sol'], ['fable', 'Fable', 'fable'], ['opus', 'Opus', 'opus'],
  ['gemini', 'Carbon', 'carbon'], ['gemini_s', 'Hydrogen', 'hydrogen'], ['grok', 'Grok', 'grok'], ['kimi', 'Kimi', 'kimi'],
  ['deepseek', 'DeepSeek', 'deepseek'], ['doubao', '豆包', 'doubao'], ['qwen', '千问', 'qwen'], ['mimo', 'MiMo', 'mimo'], ['glm', 'GLM', 'glm'],
];
const CHAR_MAP = new Map(CHAR_LIST.map(([k, label, av]) => [k, { key: k, label, av }]));
const DEFAULT_CHARS = ['astra', 'opus', 'gemini', 'sol'];
const DEFAULT_INPUTS = ['km', 'pad:0', 'pad:1', 'pad:2'];

const MODE_META = [
  { id: 0, name: '1v1 单挑', short: '1v1', seats: 2, team: false, blurb: '一对一单挑，先倒下的输' },
  { id: 1, name: '4 人混战', short: '混战', seats: 4, team: false, blurb: '四人各自为战，按击倒排名' },
  { id: 2, name: '4v4 团队乱斗', short: '4v4', seats: 8, team: true, blurb: '两队各四人，配合团战' },
  { id: 3, name: '5v5 歼灭', short: '歼灭', seats: 10, team: true, blurb: '火山口 · 团队歼灭战' },
  { id: 4, name: '5v5 占点', short: '占点', seats: 10, team: true, blurb: '三座栈桥 · 抢占据点' },
  { id: 5, name: '5v5 刺王', short: '刺王', seats: 10, team: true, blurb: '双堡 · 团队刺王战' },
];

const DEFAULT_LINEUPS = {
  0: ['h0', 'strong'],
  1: ['h0', 'strong', 'mid', 'weak'],
  2: ['h0', 'sol', 'hydrogen', 'grok', 'fable', 'opus', 'carbon', 'glm'],
  3: ['astra-t', 'sol-t', 'hydrogen-t', 'grok-t', 'h0', 'fable-t', 'opus-t', 'carbon-t', 'glm-t', 'deepseek-t'],
  4: ['astra-t', 'sol-t', 'hydrogen-t', 'grok-t', 'h0', 'fable-t', 'opus-t', 'carbon-t', 'glm-t', 'deepseek-t'],
  5: ['astra-t', 'sol-t', 'hydrogen-t', 'grok-t', 'h0', 'fable-t', 'opus-t', 'carbon-t', 'glm-t', 'deepseek-t'],
};

const ACT_MAP = { THROW: 1, SLASH: 2, KICK: 2, DASH: 3, RECALL: 4 };
const KB2_ACT = { Numpad0: 1, Slash: 1, Numpad1: 2, Period: 2, Numpad2: 3, Comma: 3, Numpad3: 4, Semicolon: 4 };
const KB2_MOVE = { ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1 };
const cat = a => (a === 3 ? 'd' : 'x');

// ---------------------------------------------------------------------------
// icons (single consistent 24px stroke set)
// ---------------------------------------------------------------------------
const ICON_PATHS = {
  logo: '<path fill="currentColor" stroke="none" d="M2.6 8.3c5.8-5 13-5 18.8 0-4 .8-6.9 3-9.4 7.9-2.5-4.9-5.4-7.1-9.4-7.9Zm5.1 1.3 3.5 4.7-1.4 1.1-3.4-4.7 1.3-1.1Z"/>',
  play: '<path fill="currentColor" stroke="none" d="M8 5.2v13.6L19 12 8 5.2Z"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  restart: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4.5v4h4"/>',
  settings: '<path d="M4 7h8M17 7h3M4 17h3M11 17h9"/><circle cx="14.5" cy="7" r="2.2"/><circle cx="8.5" cy="17" r="2.2"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.4 9.3a2.7 2.7 0 1 1 3.9 2.4c-.9.5-1.3 1-1.3 1.9"/><circle cx="12" cy="16.9" r=".9" fill="currentColor" stroke="none"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  sound: '<path d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5H4Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.6a7.6 7.6 0 0 1 0 10.8"/>',
  mute: '<path d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5H4Z"/><path d="m16 9.5 5 5m0-5-5 5"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.4-3 2.8-4.8 6-4.8s5.6 1.8 6 4.8"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14.3c2.6.2 4.4 1.7 5 4.2"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h1M9.5 10h1M13 10h1M16.5 10h1M6 13.5h1M9.5 13.5h5M17.5 13.5h1"/>',
  gamepad: '<path d="M7 8h10a4.5 4.5 0 0 1 4.3 5.8l-.9 3a2.4 2.4 0 0 1-4.3.8L14.5 15h-5l-1.6 2.6a2.4 2.4 0 0 1-4.3-.8l-.9-3A4.5 4.5 0 0 1 7 8Z"/><path d="M7.5 10.5v3M6 12h3"/><circle cx="15.6" cy="11" r=".8" fill="currentColor" stroke="none"/><circle cx="17.6" cy="13" r=".8" fill="currentColor" stroke="none"/>',
  exit: '<path d="M10 4H5v16h5"/><path d="m14 8 4 4-4 4M18 12H9"/>',
  display: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8 20h8M12 16.5V20"/>',
};
function ico(name) {
  return `<svg class="g-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
}
// Keyboard hint shown normally, gamepad hint shown while a controller is the
// active input (body.epad). Keeps one markup for both input modes.
const keyHint = (kb, pad) => `<span class="hint-kb"><kbd>${kb}</kbd></span><span class="hint-pad"><kbd>${pad}</kbd></span>`;

// ---------------------------------------------------------------------------
// prefs
// ---------------------------------------------------------------------------
const PREF_KEY = 'ep11_local_prefs_v2';
let prefs = {
  mode: 0, map: 'twinlakes', delay: 0, assist: true,
  resScale: 1, shadow: true, fpsCap: 0,
  chars: DEFAULT_CHARS.slice(), inputs: DEFAULT_INPUTS.slice(), lineups: {},
};
let rawPrefs = null;
try {
  rawPrefs = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
  if (rawPrefs && typeof rawPrefs === 'object') {
    for (const k of ['mode', 'map', 'delay', 'assist', 'resScale', 'shadow', 'fpsCap', 'chars', 'inputs', 'lineups', 'quality']) if (rawPrefs[k] !== undefined) prefs[k] = rawPrefs[k];
  }
} catch { /* ignore */ }
prefs.mode = clamp(+prefs.mode || 0, 0, 5);
prefs.delay = +prefs.delay === 4 ? 4 : 0;
prefs.assist = prefs.assist !== false;
// v1.2 stored a three-step quality preset; migrate it to an explicit scale.
if (rawPrefs && rawPrefs.resScale === undefined && rawPrefs.quality !== undefined) {
  prefs.resScale = rawPrefs.quality === 'low' ? 0.5 : rawPrefs.quality === 'mid' ? 0.75 : 1;
}
prefs.resScale = [1, 0.75, 0.5].includes(+prefs.resScale) ? +prefs.resScale : 1;
prefs.shadow = prefs.shadow !== false;
prefs.fpsCap = [0, 60, 120].includes(+prefs.fpsCap) ? +prefs.fpsCap : 0;
delete prefs.quality;
if (typeof prefs.map !== 'string') prefs.map = 'twinlakes';
if (!Array.isArray(prefs.chars)) prefs.chars = DEFAULT_CHARS.slice();
prefs.chars = Array.from({ length: 4 }, (_, i) => (CHAR_MAP.has(prefs.chars[i]) ? prefs.chars[i] : DEFAULT_CHARS[i]));
if (!Array.isArray(prefs.inputs)) prefs.inputs = DEFAULT_INPUTS.slice();
prefs.inputs = Array.from({ length: 4 }, (_, i) => (isValidSource(prefs.inputs[i]) ? prefs.inputs[i] : DEFAULT_INPUTS[i]));
if (!prefs.lineups || typeof prefs.lineups !== 'object') prefs.lineups = {};

function savePrefs() {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
}
function isValidSource(s) { return /^(km|kb2|pad:[0-3])$/.test(String(s)); }
function charInfo(key) { return CHAR_MAP.get(key) || CHAR_MAP.get('astra'); }

// ---------------------------------------------------------------------------
// toast
// ---------------------------------------------------------------------------
let toastEl = null, toastTimer = 0;
function toast(msg, ms = 2600) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'local-toast';
    toastEl.setAttribute('role', 'status');
    document.body.append(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), ms);
}

// ---------------------------------------------------------------------------
// gamepad poller
// ---------------------------------------------------------------------------
const pads = {
  states: new Map(),
  timer: 0,
  connKey: '',
  onChange: null,
  onPause: null,
  start() {
    if (this.timer || !navigator.getGamepads) return;
    const kick = () => { this.poll(); if (this.onChange) this.onChange(); };
    window.addEventListener('gamepadconnected', kick);
    window.addEventListener('gamepaddisconnected', kick);
    try { navigator.getGamepads(); } catch { /* ignore */ }
    this.poll();
    this.timer = setInterval(() => this.poll(), 8);
  },
  btn(gp, i) {
    const b = gp.buttons && gp.buttons[i];
    if (!b) return false;
    return typeof b === 'object' ? !!(b.pressed || b.value > 0.5) : b > 0.5;
  },
  poll() {
    let list = [];
    try { list = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []; } catch { list = []; }
    const seen = new Set();
    const now = performance.now();
    for (const gp of list) {
      const idx = gp.index ?? 0;
      seen.add(idx);
      let st = this.states.get(idx);
      if (!st) {
        st = { idx, id: gp.id || ('手柄 ' + idx), btn: {}, latched: {}, lastActive: 0, connected: true, lx: 0, ly: 0, rx: 0, ry: 0 };
        this.states.set(idx, st);
      }
      st.id = gp.id || st.id;
      st.connected = true;
      const cur = {
        1: this.btn(gp, 7) || this.btn(gp, 0),   // RT / A : throw
        2: this.btn(gp, 2) || this.btn(gp, 5),   // X / RB : melee
        3: this.btn(gp, 1) || this.btn(gp, 4),   // B / LB : dash
        4: this.btn(gp, 3),                      // Y : recall
        pause: this.btn(gp, 9),                  // Start : pause
      };
      const prev = st.btn;
      for (const k of [1, 2, 3, 4]) {
        if (cur[k] && !prev[k]) { st.latched[k] = true; st.lastActive = now; }
      }
      if (cur.pause && !prev.pause) {
        st.pauseEdge = true;
        st.lastActive = now;
      }
      st.btn = cur;
      const ax = gp.axes || [];
      st.lx = clamp(+ax[0] || 0, -1, 1);
      st.ly = clamp(+ax[1] || 0, -1, 1);
      st.rx = clamp(+ax[2] || 0, -1, 1);
      st.ry = clamp(+ax[3] || 0, -1, 1);
      st.dpad = { up: this.btn(gp, 12), down: this.btn(gp, 13), left: this.btn(gp, 14), right: this.btn(gp, 15) };
      st.nav = {
        a: this.btn(gp, 0), b: this.btn(gp, 1), start: cur.pause,
        x: this.btn(gp, 2), y: this.btn(gp, 3), lb: this.btn(gp, 4), rb: this.btn(gp, 5),
        lt: this.btn(gp, 6), rt: this.btn(gp, 7),
        left: !!(st.dpad.left || st.lx < -0.55), right: !!(st.dpad.right || st.lx > 0.55),
        up: !!(st.dpad.up || st.ly < -0.55), down: !!(st.dpad.down || st.ly > 0.55),
      };
      if (Math.abs(st.lx) + Math.abs(st.ly) + Math.abs(st.rx) + Math.abs(st.ry) > 0.35) st.lastActive = now;
      if (st.nav.a || st.nav.b || st.nav.x || st.nav.y || st.nav.lb || st.nav.rb || st.nav.lt || st.nav.rt) st.lastActive = now;
      st.holdThrow = cur[1];
      if (st.pauseEdge) {
        st.pauseEdge = false;
        if (this.onPause) this.onPause(st);
      }
    }
    for (const [idx, st] of this.states) if (!seen.has(idx)) st.connected = false;
    const key = [...seen].sort((a, b) => a - b).join(',');
    if (key !== this.connKey) {
      this.connKey = key;
      if (this.onChange) this.onChange();
    }
    if ([...this.states.values()].some(s => s.connected && s.lastActive >= now - 30)) document.body.classList.add('epad');
    if (this.onUiTick) this.onUiTick(now);
  },
  get(idx) {
    const st = this.states.get(idx);
    return st && st.connected ? st : null;
  },
  connected() {
    return [...this.states.values()].filter(s => s.connected).sort((a, b) => a.idx - b.idx);
  },
  best() {
    const c = this.connected();
    if (!c.length) return null;
    let b = c[0];
    for (const s of c) if (s.lastActive > b.lastActive) b = s;
    return b;
  },
  resetLatches() {
    for (const st of this.states.values()) {
      st.latched = {};
      st.pauseEdge = false;
      st.lastActive = 0;
    }
  },
  short(st) {
    const n = String(st.id || '').replace(/\s*\(.*$/, '').replace(/^Xbox\s+/i, 'Xbox ');
    return (n.length > 26 ? n.slice(0, 25) + '…' : n) || ('手柄 ' + st.idx);
  },
};

let lastKm = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.movementX || e.movementY) lastKm = performance.now(); }, { capture: true, passive: true });
  window.addEventListener('pointerdown', () => { lastKm = performance.now(); }, { capture: true, passive: true });
  window.addEventListener('keydown', e => {
    if (e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA') return;
    if (!e.repeat) document.body.classList.remove('epad');
    if (!e.repeat && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyE', 'KeyQ', 'KeyF', 'KeyJ', 'KeyK', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape'].includes(e.code)) lastKm = performance.now();
  }, true);
  window.addEventListener('contextmenu', e => { if (e.target?.closest?.('#stage')) e.preventDefault(); });
}

// ---------------------------------------------------------------------------
// input hub: keyboard/mouse + gamepads (0..3) + second keyboard, up to 4 humans
// ---------------------------------------------------------------------------
class InputHub {
  constructor(C, s) {
    this.C = C;
    this.cfg = s.inputs || {};
    this.mode = s.mode;
    this.HS = s.seats.map((x, i) => (x.human ? i : -1)).filter(i => i >= 0);
    this.duo = this.HS.length > 1;
    this.assist = !!this.cfg.assist;
    this.teamOf = null;
    this.terrain = null;
    this.started = false;
    this.inMatch = false;
    this.seats = {};
    this.kb2 = null;
    this.kbState = { keys: new Set(), held: {}, latched: {}, lastAim: [1, 0] };
    const sources = Array.isArray(this.cfg.sources) ? this.cfg.sources : [];
    this.HS.forEach((seat, k) => {
      const raw = String(sources[k] || (k === 0 ? 'km' : (k === 1 ? 'pad:0' : 'pad:' + (k - 1))));
      let src = 'km', padIdx = 0;
      if (raw === 'kb2') src = 'kb2';
      else if (raw.startsWith('pad:')) { src = 'pad'; padIdx = clamp(+raw.slice(4) || 0, 0, 3); }
      this.seats[seat] = { seat, k, src, padIdx, queue: [], lastAim: [1, 0], aimUsed: false, aimStick: false, recallHold: false, lastPos: null, Wm: 0, Hm: 0 };
    });
    if (this.HS.some(seat => this.seats[seat].src === 'kb2')) this.kb2 = this.kbState;
    this._kd = e => {
      if (!this.started || !this.kb2) return;
      const code = e.code;
      if (KB2_ACT[code] != null) {
        e.preventDefault();
        if (!e.repeat) {
          const act = KB2_ACT[code];
          this.kb2.held[act] = true;
          this.kb2.latched[act] = true;
        }
      } else if (KB2_MOVE[code]) {
        e.preventDefault();
        this.kb2.keys.add(code);
      }
    };
    this._ku = e => {
      if (!this.kb2) return;
      const code = e.code;
      if (KB2_ACT[code] != null) this.kb2.held[KB2_ACT[code]] = false;
      if (KB2_MOVE[code]) this.kb2.keys.delete(code);
    };
    this._blur = () => {
      if (!this.kb2) return;
      this.kb2.keys.clear();
      this.kb2.held = {};
    };
    window.addEventListener('keydown', this._kd, true);
    window.addEventListener('keyup', this._ku, true);
    window.addEventListener('blur', this._blur);
    window.addEventListener('pointerdown', e => {
      const t = e.target;
      if (this.started && t && t.tagName === 'CANVAS' && t.closest('#view-host') && this.C.active) {
        try { document.getElementById('stage')?.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
    }, true);
  }
  get active() { return this.C.active; }
  get edgeGuard() { return this.C.edgeGuard; }
  set edgeGuard(v) { this.C.edgeGuard = v; }
  get aimAssist() { return this.C.aimAssist; }
  set aimAssist(v) { this.C.aimAssist = v; }
  hasMouse() { return this.C.hasMouse(); }
  getAimWorld() { return this.C.getAimWorld(); }
  refreshAim() { this.C.refreshAim?.(); }
  syncPointer(x, y) { this.C.syncPointer?.(x, y); }

  onMatchStart(W) {
    this.inMatch = true;
    this.started = true;
    pads.resetLatches();
    this.kb2?.keys.clear();
    if (this.kb2) { this.kb2.held = {}; this.kb2.latched = {}; this.kb2.lastAim = [1, 0]; }
    for (const seat of this.HS) {
      const ss = this.seats[seat];
      ss.queue = [];
      ss.lastAim = [1, 0];
      ss.aimUsed = false;
      ss.aimStick = false;
      ss.recallHold = false;
      ss.lastPos = W.players?.[seat] ? { x: W.players[seat].x, y: W.players[seat].y } : null;
      ss.Wm = W.Wm ?? (W.nx && W.cell ? W.nx * W.cell : 0);
      ss.Hm = W.Hm ?? (W.ny && W.cell ? W.ny * W.cell : 0);
    }
    this.frame = W;
  }
  onMatchEnd() {
    this.inMatch = false;
    this.started = false;
    for (const seat of this.HS) if (this.seats[seat]) { this.seats[seat].queue = []; this.seats[seat].recallHold = false; }
    if (this.kb2) { this.kb2.keys.clear(); this.kb2.held = {}; this.kb2.latched = {}; }
  }
  onStop() { this.onMatchEnd(); }
  setSuspended(v) {
    if (v) {
      this.kb2?.keys.clear();
      if (this.kb2) { this.kb2.held = {}; this.kb2.latched = {}; }
      pads.resetLatches();
      for (const seat of this.HS) { const ss = this.seats[seat]; if (ss) { ss.queue = []; ss.recallHold = false; } }
    }
    this.started = !v && this.inMatch;
  }

  pushAct(ss, act) {
    ss.queue = ss.queue.filter(q => cat(q.act) !== cat(act));
    ss.queue.push({ act, left: 3 });
  }
  stripArrows() {
    const keys = this.C.keys;
    if (keys && this.kb2) for (const k of ['arrowup', 'arrowdown', 'arrowleft', 'arrowright']) keys.delete(k);
  }
  currentSrc(seat) {
    const ss = this.seats[seat];
    if (!ss) return null;
    if (ss.src === 'pad') return 'pad';
    if (ss.src === 'kb2') return 'kb2';
    // a lone keyboard/mouse player seamlessly hands over to an active gamepad
    if (this.HS.length === 1) {
      const pad = pads.best();
      return pad && pad.lastActive > lastKm ? 'pad' : 'km';
    }
    return 'km';
  }
  seatInfos() {
    return this.HS.map(seat => {
      const ss = this.seats[seat];
      const src = this.currentSrc(seat);
      let padIdx = -1;
      if (src === 'pad') padIdx = ss.src === 'pad' ? ss.padIdx : (pads.best()?.idx ?? 0);
      return { seat, k: ss.k, label: 'P' + (ss.k + 1), src, padIdx, color: HUMAN_COLORS[ss.k] || '#F5A524' };
    });
  }
  sampleAction(frame, seat) {
    const ss = this.seats[seat];
    if (!ss) return '0 0 0 0 0 0';
    const pl = frame.players?.[seat];
    if (!pl || !pl.alive) { if (ss.queue) ss.queue = []; ss.lastPos = null; return '0 0 0 0 0 0'; }
    ss.lastPos = { x: pl.x, y: pl.y };
    const src = this.currentSrc(seat);
    if (src === 'km') {
      this.stripArrows();
      return this.C.sampleAction(frame, seat);
    }
    if (src === 'kb2') return this.sampleKb2(ss, seat, frame, pl);
    const pad = ss.src === 'pad' ? pads.get(ss.padIdx) : pads.best();
    if (!pad) { ss.queue = []; return '0 0 0 0 0 0'; }
    return this.samplePad(ss, seat, frame, pl, pad);
  }
  samplePad(ss, seat, frame, pl, st) {
    let recalled = false;
    for (const k of [1, 2, 3, 4]) if (st.latched[k]) { st.latched[k] = false; this.pushAct(ss, k); if (k === 4) recalled = true; }
    const dartReady = (frame.darts?.[seat]?.st ?? 0) === 0;
    if (st.holdThrow && dartReady && !ss.queue.some(q => q.act === 1)) this.pushAct(ss, 1);
    const dp = st.dpad || {};
    let lx = st.lx, ly = st.ly;
    let dx = (dp.right ? 1 : 0) - (dp.left ? 1 : 0);
    let dy = (dp.down ? 1 : 0) - (dp.up ? 1 : 0);
    // Recall needs the player to stand still for 0.6 s. Like the original
    // controller's joyHold, pressing Y while holding a direction locks the
    // stick/d-pad neutral until it is released, otherwise the held direction
    // would immediately cancel the recall and could leave the darts stuck out.
    const holding = Math.hypot(lx, ly) >= 0.12 || dx !== 0 || dy !== 0;
    if (recalled) ss.recallHold = holding;
    if (ss.recallHold) {
      if (!holding) ss.recallHold = false;
      else { lx = 0; ly = 0; dx = 0; dy = 0; }
    }
    const state = { lx, ly, rx: st.rx, ry: st.ry, dx, dy };
    return this.sampleGeneric(ss, seat, frame, pl, state);
  }
  sampleKb2(ss, seat, frame, pl) {
    const kb = this.kb2;
    let recalled = false;
    for (const k of [1, 2, 3, 4]) if (kb.latched[k]) { kb.latched[k] = false; this.pushAct(ss, k); if (k === 4) recalled = true; }
    const dartReady = (frame.darts?.[seat]?.st ?? 0) === 0;
    if (kb.held[1] && dartReady && !ss.queue.some(q => q.act === 1)) this.pushAct(ss, 1);
    let dx = (kb.keys.has('ArrowRight') ? 1 : 0) - (kb.keys.has('ArrowLeft') ? 1 : 0);
    let dy = (kb.keys.has('ArrowDown') ? 1 : 0) - (kb.keys.has('ArrowUp') ? 1 : 0);
    const holding = dx !== 0 || dy !== 0;
    if (recalled) ss.recallHold = holding;
    if (ss.recallHold) {
      if (!holding) ss.recallHold = false;
      else { dx = 0; dy = 0; }
    }
    const state = { lx: 0, ly: 0, rx: 0, ry: 0, dx, dy };
    return this.sampleGeneric(ss, seat, frame, pl, state);
  }
  sampleGeneric(ss, seat, frame, pl, st) {
    let dx = st.lx, dy = st.ly;
    if (Math.hypot(dx, dy) < 0.18) { dx = st.dx; dy = st.dy; }
    const mag = Math.hypot(dx, dy);
    let mvx = 0, mvy = 0, ndx = 0, ndy = 0;
    if (mag > 0.18) {
      ndx = dx / mag; ndy = dy / mag;
      const k = Math.min(1, mag);
      mvx = Math.round(ndx * k * 1000);
      mvy = Math.round(ndy * k * 1000);
    }
    // Aiming: right stick has a hysteresis band; once used it keeps the last
    // direction (mouse-like), so releasing the stick never snaps the reticle
    // back to the movement direction. Before any right-stick input, moving
    // steers the aim as before.
    const rm = Math.hypot(st.rx, st.ry);
    if (rm > 0.34) { ss.aimStick = true; ss.aimUsed = true; }
    else if (rm < 0.22) ss.aimStick = false;
    if (ss.aimStick && rm > 0.22) ss.lastAim = [st.rx / rm, st.ry / rm];
    else if (!ss.aimUsed && mag > 0.25) ss.lastAim = [ndx, ndy];
    let ax = Math.round(ss.lastAim[0] * 1000), ay = Math.round(ss.lastAim[1] * 1000);
    let act = 0;
    if (ss.queue.length) {
      const special = ss.queue.find(q => q.act === 2 && pl.st === 7 && pl.timer >= 3 && pl.timer <= 6);
      act = special ? special.act : ss.queue[0].act;
      if (act === 3 && mag > 0.18) { ax = Math.round(ndx * 1000); ay = Math.round(ndy * 1000); }
      for (const q of ss.queue) q.left--;
      ss.queue = ss.queue.filter(q => q.left > 0);
    }
    if (act === 4) { mvx = 0; mvy = 0; }
    if (this.assist && (act === 1 || act === 2)) {
      const snapped = this.snapAim(frame, seat, pl, ax, ay, act === 2);
      if (snapped) { ax = snapped[0]; ay = snapped[1]; }
    }
    if (this.C.edgeGuard && this.terrain && (mvx !== 0 || mvy !== 0) && act !== 3 && pl.st !== 7 && pl.st !== 8 && pl.st !== 9) {
      const qs = LIB().qs;
      if (qs) {
        const others = frame.players.filter((p, j) => j !== seat && p.alive && p.st !== 7);
        const adj = qs(this.terrain, pl, frame, mvx, mvy, others);
        mvx = adj[0]; mvy = adj[1];
      }
    }
    return `${mvx} ${mvy} ${act} ${ax} ${ay} 0`;
  }
  snapAim(frame, seat, pl, ax, ay, melee) {
    const len = Math.hypot(ax, ay) || 1, gx = ax / len, gy = ay / len;
    const team = this.teamOf ? this.teamOf(seat) : null;
    const ffa = this.mode === 1;
    let best = null, bestScore = 1e9;
    frame.players.forEach((p, j) => {
      if (j === seat || !p.alive) return;
      if (!ffa && team != null && this.teamOf && this.teamOf(j) === team) return;
      const dx = p.x - pl.x, dy = p.y - pl.y, d = Math.hypot(dx, dy);
      if (d < 0.05) return;
      const dot = (dx * gx + dy * gy) / d;
      const ok = melee ? d < 3.2 : (d < 16 && dot > 0.906);
      if (!ok) return;
      const score = melee ? d : d - dot * 3;
      if (score < bestScore) { bestScore = score; best = [Math.round(dx / d * 1000), Math.round(dy / d * 1000)]; }
    });
    return best;
  }
  // True while the only active players are gamepad / second-keyboard users,
  // so the original mouse aim line and reticle must stay hidden.
  mouseAimActive() { return this.HS.some(seat => this.currentSrc(seat) === 'km'); }
  suppressLegacyAim() { return !this.mouseAimActive(); }
  getAimDir(seat) {
    const ss = this.seats[seat];
    if (!ss) return null;
    const ax = ss.lastAim[0], ay = ss.lastAim[1], len = Math.hypot(ax, ay);
    if (!(len > 0.001)) return { x: 1, y: 0 };
    return { x: ax / len, y: ay / len };
  }
  getAimWorld(seat) {
    const ss = this.seats[seat];
    if (!ss || !ss.lastPos) return null;
    const src = this.currentSrc(seat);
    if (src === 'km') return null;
    const ax = ss.lastAim[0], ay = ss.lastAim[1];
    const len = Math.hypot(ax, ay) || 1, reach = 4.6;
    let x = ss.lastPos.x + ax / len * reach, y = ss.lastPos.y + ay / len * reach;
    if (ss.Wm) x = clamp(x, 0, ss.Wm);
    if (ss.Hm) y = clamp(y, 0, ss.Hm);
    return { x, y };
  }
  confirm(events) {
    const kmSeat = this.HS.find(seat => this.seats[seat].src === 'km');
    if (kmSeat != null) this.C.confirm?.(events, kmSeat);
    for (const ev of events) {
      const act = ACT_MAP[ev.type];
      if (!act) continue;
      const ss = this.seats[ev.a];
      if (ss && ss.queue) ss.queue = ss.queue.filter(q => cat(q.act) !== cat(act));
    }
  }
  destroy() {
    window.removeEventListener('keydown', this._kd, true);
    window.removeEventListener('keyup', this._ku, true);
    window.removeEventListener('blur', this._blur);
  }
}

// ---------------------------------------------------------------------------
// data (maps, 26 AI programs) + lineups
// ---------------------------------------------------------------------------
let DATA = null, dataLoading = null;
function loadData() {
  if (DATA) return Promise.resolve(DATA);
  if (!dataLoading) {
    dataLoading = fetch('/gen/ep11.376fabff/data.json').then(r => r.json()).then(d => { DATA = d; return d; }).catch(() => null);
  }
  return dataLoading;
}
function botsList() { return DATA?.bots || []; }
function botInfo(id) {
  return botsList().find(b => b.id === id) || { id, short: String(id || 'AI'), version: '', group: '', avatar: 'ep11/astra', color: '#888888', name: String(id || 'AI') };
}
function botTag(b) { return b.group === 'ref' ? '陪练' : b.group === 'team' ? '终版' : '海选'; }
function botIds() { return new Set(botsList().map(b => b.id)); }
function mapsForMode(mode) {
  if (!DATA) return [];
  const g = mode === 2 ? 'team4' : mode >= 3 ? 'team' : 'solo';
  return DATA.maps.filter(m => m.group === g && (!m.modes || m.modes.includes(mode)));
}
function validMap(mode, map) {
  const list = mapsForMode(mode);
  return list.some(m => m.id === map) ? map : (list[0]?.id || 'twinlakes');
}
function mapInfo(id) { return DATA?.maps.find(m => m.id === id) || { id, name: id, theme: '', desc: '' }; }
function mapName(id) { return mapInfo(id).name; }
function modeMeta(mode) { return MODE_META[clamp(+mode || 0, 0, 5)]; }
function roundPlanFor(mode) { return mode >= 3 ? { r: mode === 3 ? 2 : mode === 4 ? 4 : 6, astraPlan: '正式', fablePlan: '正式' } : undefined; }

function humanCount(mode = prefs.mode) { return lineup(mode).filter(t => /^h[0-3]$/.test(t)).length; }
function lineup(mode = prefs.mode) { return prefs.lineups[mode]; }
function normalizeLineup(mode, arr) {
  const meta = modeMeta(mode), count = meta.seats, dl = DEFAULT_LINEUPS[mode];
  let a = Array.isArray(arr) && arr.length === count ? arr.slice() : dl.slice();
  const ids = botIds();
  a = a.map((t, i) => {
    if (/^h[0-3]$/.test(t)) return t;
    if (ids.has(t)) return t;
    const d = dl[i];
    return /^h[0-3]$/.test(d) ? 'strong' : d;
  });
  const hs = a.filter(t => /^h[0-3]$/.test(t)).map(t => +t.slice(1)).sort((x, y) => x - y);
  const okHs = hs.length >= 1 && hs.length <= Math.min(4, count) && hs.every((v, i) => v === i);
  if (!okHs) a = dl.slice();
  return a;
}
function prepareAfterData() {
  prefs.mode = clamp(+prefs.mode || 0, 0, 5);
  prefs.map = validMap(prefs.mode, prefs.map);
  for (let m = 0; m < 6; m++) prefs.lineups[m] = normalizeLineup(m, prefs.lineups[m]);
  ensureInputs();
  savePrefs();
}
function ensureInputs() {
  const n = humanCount();
  const used = new Set();
  for (let k = 0; k < n; k++) {
    let s = prefs.inputs[k];
    if (!isValidSource(s) || used.has(s)) { s = freeSourceFor(k, used) || 'kb2'; prefs.inputs[k] = s; }
    used.add(s);
  }
  for (let k = n; k < 4; k++) if (!isValidSource(prefs.inputs[k])) prefs.inputs[k] = 'pad:' + Math.min(k, 3);
}
function freeSourceFor(k, used) {
  if (k === 0 && !used.has('km')) return 'km';
  for (let i = 0; i < 4; i++) { const v = 'pad:' + i; if (pads.get(i) && !used.has(v)) return v; }
  if (!used.has('kb2')) return 'kb2';
  if (!used.has('km')) return 'km';
  return null;
}
function sourceShort(s) {
  if (s === 'km') return '键鼠';
  if (s === 'kb2') return '副键盘';
  if (String(s).startsWith('pad:')) return '手柄 ' + (+String(s).slice(4) + 1);
  return String(s);
}

function makeHumanSeat(k) {
  const ck = prefs.chars[k] || 'astra';
  const ci = charInfo(ck);
  return { human: true, k, name: 'P' + (k + 1), charKey: ck, color: HUMAN_COLORS[k] || '#F5A524', avatar: 'ep11/' + ci.av };
}
function buildSeats() {
  const page = PAGE();
  return lineup(prefs.mode).map(tok => (/^h[0-3]$/.test(tok) ? makeHumanSeat(+tok.slice(1)) : page.botSeat(tok)));
}
function teamNamesFor(mode, line) {
  if (mode === 2) return ['A 队', 'B 队'];
  if (mode < 2) return ['', ''];
  const half = Math.floor(line.length / 2);
  const nameOf = (part, idx) => {
    const bots = part.filter(t => !/^h[0-3]$/.test(t));
    if (bots.some(t => String(t).startsWith('astra'))) return 'Astra 队';
    if (bots.some(t => String(t).startsWith('fable'))) return 'Fable 队';
    return idx === 0 ? 'A 队' : 'B 队';
  };
  return [nameOf(line.slice(0, half), 0), nameOf(line.slice(half), 1)];
}
function defaultBotForSeat(mode, seat) {
  const d = DEFAULT_LINEUPS[mode][seat];
  return /^h[0-3]$/.test(d) ? 'strong' : d;
}

function applyBotToSeat(seatIdx, botId) {
  const mode = prefs.mode, line = lineup(mode), tok = line[seatIdx];
  if (!/^h[0-3]$/.test(tok)) { line[seatIdx] = botId; savePrefs(); return true; }
  const k = +tok.slice(1), n = humanCount(mode);
  if (n <= 1) { toast('至少保留 1 名玩家'); return false; }
  line[seatIdx] = botId;
  for (let i = 0; i < line.length; i++) if (/^h[0-3]$/.test(line[i]) && +line[i].slice(1) > k) line[i] = 'h' + (+line[i].slice(1) - 1);
  prefs.chars.splice(k, 1); prefs.chars.push(DEFAULT_CHARS[3]);
  prefs.inputs.splice(k, 1); prefs.inputs.push('pad:3');
  ensureInputs(); savePrefs();
  return true;
}
function addHumanAt(seatIdx) {
  const mode = prefs.mode, line = lineup(mode), n = humanCount(mode);
  if (n >= 4) { toast('最多 4 名玩家'); return false; }
  if (/^h[0-3]$/.test(line[seatIdx])) { toast('该座位已经是玩家'); return false; }
  const used = new Set(prefs.inputs.slice(0, n));
  const src = freeSourceFor(n, used);
  if (!src) { toast('没有空闲的控制器：请连接手柄，或使用键盘 + 副键盘。', 3400); return false; }
  line[seatIdx] = 'h' + n;
  prefs.inputs[n] = src;
  if (!CHAR_MAP.has(prefs.chars[n])) prefs.chars[n] = DEFAULT_CHARS[n];
  savePrefs();
  return true;
}
function moveHumanTo(k, targetSeat) {
  const mode = prefs.mode, line = lineup(mode), from = line.indexOf('h' + k);
  if (from < 0 || from === targetSeat) return false;
  const tmp = line[targetSeat];
  line[targetSeat] = line[from];
  line[from] = tmp;
  savePrefs();
  return true;
}

// ---------------------------------------------------------------------------
// shell state + rendering
// ---------------------------------------------------------------------------
const state = {
  screen: 'lobby', // lobby | play | pause | result
  picker: null,    // {seat, tab}
  helpFrom: null,  // 'lobby' | 'pause'
  result: null,
  current: null,   // snapshot of the running match
  starting: false,
  startAt: 0,
  pauseAuto: false,
  endTimer: 0,
  settingsFrom: null, // where the settings page returns to: lobby | pause
  loading: null,      // active loading page state
  loadingToken: 0,
  loadingTimer: 0,
};
let shell = null, pill = null, lastPreviewKey = '', previewTimer = 0;

const $id = id => document.getElementById(id);

function soundOn() { const tt = LIB().tt; return tt ? !!tt.on : true; }
function desktopFullscreen(on) { try { window.ep11Desktop?.setFullscreen?.(!!on); } catch { /* ignore */ } }

// Native physical resolution of the display the window is on. The render
// scale in prefs multiplies the canvas backing store relative to this, so
// every option in Settings maps to a concrete pixel size (e.g. 2560 x 1600).
const STANDARD_RES = [
  [7680, 4320], [6016, 3384], [5120, 2880], [5120, 2160], [5120, 1440], [3840, 2160], [3840, 1600],
  [3440, 1440], [3200, 1800], [2880, 1800], [2880, 1620], [2560, 1600], [2560, 1440], [2560, 1080],
  [1920, 1200], [1920, 1080], [1680, 1050], [1600, 900], [1440, 900], [1366, 768], [1280, 800],
  [1280, 720], [1024, 768],
];
// Browser screen metrics are reported in CSS pixels and can pick up rounding
// noise when multiplied by the OS scale (e.g. 1441 * 1.5 = 2161.5 -> 2162).
// Snap near-standard physical modes within a few pixels, otherwise round even.
function snapResolution(w, h) {
  if (!(w > 0) || !(h > 0)) return { w: 480, h: 270 };
  let best = null, bestD = Infinity;
  for (const [cw, ch] of STANDARD_RES) {
    const d = Math.abs(cw - w) + Math.abs(ch - h);
    if (d < bestD) { bestD = d; best = [cw, ch]; }
  }
  if (best && bestD <= 6) return { w: best[0], h: best[1] };
  w -= w % 2; h -= h % 2;
  return { w: Math.max(480, w), h: Math.max(270, h) };
}
function nativeResolution() {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round((window.screen?.width || window.innerWidth) * dpr);
  const h = Math.round((window.screen?.height || window.innerHeight) * dpr);
  return snapResolution(w, h);
}
function resolutionOptions() {
  const { w, h } = nativeResolution();
  const out = [];
  const add = (scale, tag) => {
    const rw = Math.round(w * scale), rh = Math.round(h * scale);
    if (rw < 480 || rh < 270) return;
    if (out.some(o => o.w === rw && o.h === rh)) return;
    out.push({ scale, w: rw, h: rh, tag });
  };
  add(1, '原生');
  add(0.75, '75%');
  add(0.5, '50%');
  return out;
}

// Static lobby / settings backdrop. The 3D view is fully stopped while these
// screens are up, so there is nothing live rendering behind the UI.
let backdropEl = null, backdropMap = '';
function setupBackdrop() {
  if (backdropEl) return;
  backdropEl = document.createElement('div');
  backdropEl.id = 'ep11-backdrop';
  backdropEl.setAttribute('aria-hidden', 'true');
  backdropEl.innerHTML = '<div class="g-bg-img"></div><div class="g-bg-grad"></div><div class="g-bg-glow"></div>';
  document.body.append(backdropEl);
}
function updateBackdrop(mapId) {
  setupBackdrop();
  if (mapId === backdropMap) return;
  backdropMap = mapId;
  const img = backdropEl.querySelector('.g-bg-img');
  if (img) img.style.backgroundImage = `url('/img.3bb70577/ep11/maps/${mapId}.webp')`;
}
function stopView() {
  try { PAGE()?.stopLive?.(); } catch { /* ignore */ }
}

// Push the picture settings (render resolution / shadows / frame-rate cap)
// into the 3D view. Applies immediately and is kept for every new match.
// The shell is designed at 1440 x 900 logical pixels. Scale it with the real
// window so a 4K / external monitor fills the screen with larger text instead
// of a small fixed-size layout surrounded by blank space.
function computeUiScale(vw = window.innerWidth, vh = window.innerHeight) {
  return clamp(0.8, Math.min(vw / 1440, vh / 900), 2.4);
}
function updateUiScale() {
  if (!shell) return;
  const s = computeUiScale();
  shell.style.zoom = s.toFixed(4);
  document.documentElement.style.setProperty('--ep11-ui', s.toFixed(3));
}

function applyGraphics() {
  const v = PAGE()?.view;
  if (v && typeof v.setGraphics === 'function') {
    try { v.setGraphics({ resScale: prefs.resScale, shadow: prefs.shadow, fpsCap: prefs.fpsCap }); } catch { /* ignore */ }
  }
}

function srcOptions(k, cur) {
  const hc = humanCount();
  const opt = (v, label, extra = '') => `<option value="${v}"${v === cur ? ' selected' : ''}${extra}>${esc(label)}</option>`;
  let h = opt('km', hc === 1 && k === 0 ? '键鼠 · 手柄可接管' : '键鼠（鼠标瞄准）');
  h += opt('kb2', '副键盘（方向键）');
  for (let i = 0; i < 4; i++) {
    const st = pads.get(i), v = 'pad:' + i;
    h += opt(v, `手柄 ${i + 1}${st ? '' : ' · 未连接'}`, (!st && v !== cur) ? ' disabled' : '');
  }
  return h;
}

function seatButtonHtml(i, line) {
  const tok = line[i];
  const human = /^h[0-3]$/.test(tok);
  let nm, sub, av, pc, tag;
  if (human) {
    const k = +tok.slice(1), ci = charInfo(prefs.chars[k]);
    nm = 'P' + (k + 1); sub = `${ci.label} · ${sourceShort(prefs.inputs[k])}`; av = ci.av; pc = HUMAN_COLORS[k] || '#F5A524'; tag = '玩家';
  } else {
    const b = botInfo(tok);
    nm = b.short; sub = botTag(b); av = String(b.avatar || 'ep11/astra').replace(/^ep11\//, ''); pc = b.color || '#888'; tag = 'AI';
  }
  return `<button type="button" class="g-seat${human ? ' human' : ''}" data-act="seat" data-i="${i}" style="--pc:${pc}">
    <span class="g-seat-top"><span class="g-seat-no">${i + 1}</span><span class="g-seat-tag${human ? ' hm' : ''}">${tag}</span></span>
    <span class="g-seat-av"><img src="/img.3bb70577/avatars/ep11/${av}.webp" alt="" draggable="false"></span>
    <span class="g-seat-nm">${esc(nm)}</span>
    <span class="g-seat-sub">${esc(sub)}</span>
  </button>`;
}

function renderLobby() {
  const mode = prefs.mode, meta = modeMeta(mode), line = lineup(mode), hc = humanCount(mode);
  const maps = mapsForMode(mode), curMap = validMap(mode, prefs.map);
  if (curMap !== prefs.map) { prefs.map = curMap; savePrefs(); }
  const mi = mapInfo(curMap);
  const tnames = teamNamesFor(mode, line);

  const modeBtns = MODE_META.map(m => `<button type="button" class="g-mode${m.id === mode ? ' on' : ''}" data-act="mode" data-v="${m.id}" aria-pressed="${m.id === mode}">
      <span class="g-mode-ic">${m.short}</span>
      <span class="g-mode-tx"><b>${m.name}</b><small>${m.blurb}</small></span>
      <span class="g-mode-n">${m.seats} 人</span>
    </button>`).join('');

  const mapBtns = maps.map(m => `<button type="button" class="g-map${m.id === curMap ? ' on' : ''}" data-act="map" data-v="${m.id}"
      style="background-image:url('/img.3bb70577/ep11/maps/${m.id}.webp')" aria-pressed="${m.id === curMap}">
      <span class="g-map-shade"></span>
      <span class="g-map-tx"><b>${esc(m.name)}</b><small>${esc(m.theme)}</small></span>
      ${m.id === curMap ? `<span class="g-map-ck">${ico('check')}</span>` : ''}
    </button>`).join('');

  let lineupBody;
  if (meta.team) {
    const half = meta.seats / 2;
    const col = (ti) => {
      const seats = Array.from({ length: half }, (_, j) => seatButtonHtml(ti * half + j, line)).join('');
      return `<div class="g-team t${ti}"><div class="g-team-h"><i></i>${esc(tnames[ti])}<small>${half} 人</small></div><div class="g-seats cols-${half}">${seats}</div></div>`;
    };
    lineupBody = `<div class="g-teams">${col(0)}${col(1)}</div>`;
  } else {
    const seats = line.map((_, i) => seatButtonHtml(i, line)).join('');
    lineupBody = `<div class="g-seats${mode === 1 ? ' cols-4 mix' : ' duel'}">${seats}</div>`;
  }

  const humans = [];
  for (let k = 0; k < hc; k++) {
    humans.push(`<div class="g-pchip"><i style="--c:${HUMAN_COLORS[k]}"></i><b>P${k + 1}</b>
      <select data-chg="src" data-slot="${k}" aria-label="P${k + 1} 输入设备">${srcOptions(k, prefs.inputs[k])}</select></div>`);
  }
  const padChips = [0, 1, 2, 3].map(i => {
    const st = pads.get(i);
    return `<span class="g-pad${st ? ' on' : ''}" title="${st ? esc(pads.short(st)) : '未检测到手柄'}"><i></i>手柄${i + 1}${st ? '' : ' 未连接'}</span>`;
  }).join('');

  const aiCount = meta.seats - hc;
  const summary = `${meta.name} · ${mi.name}`;
  const detail = `${hc} 名玩家 + ${aiCount} 名 AI${meta.team ? ` · ${tnames[0]} vs ${tnames[1]}` : ''}`;

  return `<div class="g-lobby">
    <header class="g-top">
      <div class="g-brand"><span class="g-logo">${ico('logo')}</span><div><h1>回旋镖大作战</h1><span>6 种赛制 · 26 位对手 · 13 张地图</span></div></div>
      <div class="g-top-actions">
        <button type="button" class="g-tbtn" data-act="settings">${ico('settings')} 设置</button>
        <button type="button" class="g-tbtn" data-act="help">${ico('help')} 操作说明</button>
        <button type="button" class="g-tbtn" data-act="sound">${ico(soundOn() ? 'sound' : 'mute')} 音效 ${soundOn() ? '开' : '关'}</button>
      </div>
    </header>
    <main class="g-grid">
      <aside class="g-left">
        <section class="g-panel g-modes">
          <div class="g-ptitle">赛制 <small>${MODE_META.length} 种玩法</small></div>
          <div class="g-modelist">${modeBtns}</div>
        </section>
        <section class="g-panel g-tips">
          <div class="g-ptitle">快速上手</div>
          <div class="g-tips-kb">
            <ul class="g-tipslist">
              <li><kbd>WASD</kbd> 移动 · 鼠标瞄准</li>
              <li><kbd>左键</kbd> 扔镖 · <kbd>右键</kbd> 近战</li>
              <li><kbd>空格</kbd> 冲刺 · <kbd>E</kbd> 召回</li>
              <li><kbd>ESC</kbd> 暂停 / 重开 / 设置</li>
            </ul>
            <p class="g-tip-note">接入手柄后会自动显示手柄键位。</p>
          </div>
          <div class="g-tips-pad">
            <ul class="g-tipslist">
              <li><kbd>左摇杆</kbd> 移动 · <kbd>右摇杆</kbd> 瞄准</li>
              <li><kbd>RT</kbd> / <kbd>A</kbd> 扔镖 · <kbd>X</kbd> / <kbd>RB</kbd> 近战</li>
              <li><kbd>B</kbd> / <kbd>LB</kbd> 冲刺 · <kbd>Y</kbd> 召回</li>
              <li><kbd>Start</kbd> 暂停 · <kbd>X</kbd> 帮助 · <kbd>Y</kbd> 设置</li>
            </ul>
            <p class="g-tip-note">菜单：方向键 / 左摇杆选择 · A 确认 · B 返回 · LB / RB 切换赛制（选人时切换分类）· LT / RT 切换地图。</p>
          </div>
        </section>
      </aside>
      <section class="g-right">
        <div class="g-scroll">
          <section class="g-panel g-mappanel">
            <div class="g-phead">
              <div class="g-ptitle">地图 <small>${esc(meta.name)} · ${maps.length} 张</small></div>
              <div class="g-mapdesc"><b>${esc(mi.name)}</b>${mi.theme && mi.theme !== mi.name ? ' ' + esc(mi.theme) : ''} — ${esc(mi.desc || '')}</div>
            </div>
            <div class="g-maps cols-${Math.min(maps.length, 6)}">${mapBtns}</div>
          </section>
          <section class="g-panel g-lineup">
            <div class="g-phead">
              <div class="g-ptitle">对战阵容 <small>点击座位，安排出战选手</small></div>
              <button type="button" class="g-mini" data-act="reset-lineup">${ico('restart')} 重置阵容</button>
            </div>
            ${lineupBody}
          </section>
          <section class="g-panel g-ctl">
            <div class="g-ctl-row">
              <span class="g-ctl-label">${ico('users')} 玩家控制</span>
              <div class="g-pchips">${humans.join('')}</div>
              <div class="g-pads">${padChips}</div>
            </div>
          </section>
        </div>
        <footer class="g-actionbar">
          <div class="g-action-sum"><small>准备就绪</small><b>${esc(summary)}</b><span>${esc(detail)}</span></div>
          <button type="button" class="g-start" data-act="start" data-autofocus>${ico('play')}<span>开始对战</span></button>
        </footer>
      </section>
    </main>
    <footer class="g-credit">原作《回旋镖大作战》· 美术和制作：喵了个猫了个咪了个猫 · 角色形象设计参考：小叶子XIYZ · 开源仓库 chen-006/meow-ai-arena（MIT 许可）· 本作为非官方桌面改版</footer>
    ${state.picker ? renderPicker() : ''}
  </div>`;
}

function renderPickerInner() {
  const pk = state.picker, mode = prefs.mode, meta = modeMeta(mode), line = lineup(mode);
  const i = pk.seat, tok = line[i], isHuman = /^h[0-3]$/.test(tok);
  const k = isHuman ? +tok.slice(1) : -1, hc = humanCount(mode);
  const others = [];
  for (let j = 0; j < hc; j++) {
    const seat = line.indexOf('h' + j);
    if (seat >= 0 && seat !== i) others.push({ k: j, seat });
  }
  const used = new Set(prefs.inputs.slice(0, hc));
  const canAdd = !isHuman && hc < 4 && hc < meta.seats && !!freeSourceFor(hc, used);
  const hBtns = others.map(h => `<button type="button" class="g-pickbtn" data-act="pick-move" data-k="${h.k}">${ico('users')} P${h.k + 1} 移到本座位（与 ${h.seat + 1} 号位互换）</button>`).join('')
    + (canAdd ? `<button type="button" class="g-pickbtn add" data-act="pick-new">${ico('users')} 新增玩家 P${hc + 1}</button>` : '');
  const chars = CHAR_LIST.map(([key, label, av]) => `<button type="button" class="g-char${isHuman && prefs.chars[k] === key ? ' on' : ''}" data-act="pick-char" data-v="${key}">
      <img src="/img.3bb70577/avatars/ep11/${av}.webp" alt=""><span>${label}</span></button>`).join('');
  const tabDefs = [['solo', '海选版'], ['team', '团队终版'], ['ref', '官方陪练']].map(([g, name]) => {
    const n = botsList().filter(b => b.group === g).length;
    const on = pk.tab === g;
    return `<button type="button" class="g-ptab${on ? ' on' : ''}" data-act="picker-tab" data-v="${g}"${on ? ' data-autofocus' : ''}>${name}<small>${n}</small></button>`;
  }).join('');
  const bots = botsList().filter(b => b.group === pk.tab).map(b => `<button type="button" class="g-bot${tok === b.id ? ' on' : ''}" data-act="pick-bot" data-v="${esc(b.id)}">
      <img src="/img.3bb70577/avatars/${esc(b.avatar)}.webp" alt=""><span><b>${esc(b.short)}</b><small>${esc(b.version || b.name || '')}</small></span></button>`).join('');
  const curText = isHuman
    ? `当前：玩家 P${k + 1} · ${charInfo(prefs.chars[k]).label}`
    : `当前：AI · ${botInfo(tok).name || tok}`;
  const removeBtn = isHuman && hc > 1 ? `<button type="button" class="g-pickbtn danger" data-act="pick-remove">${ico('close')} 改回 AI（移出 P${k + 1}）</button>` : '';
  return `<div class="g-modal-h"><div><h3>${i + 1} 号位</h3><small>${esc(curText)}</small></div><button type="button" class="g-x" data-act="picker-close" aria-label="关闭">${ico('close')}</button></div>
      <div class="g-modal-b">
        ${isHuman ? `<section class="g-psec"><h4>P${k + 1} 造型 <small>13 种角色外观</small></h4><div class="g-chars">${chars}</div><div class="g-prow">${removeBtn}</div></section>` : ''}
        <section class="g-psec"><h4>换上玩家 <small>最多 4 名玩家${isHuman ? ' · 与现有玩家互换座位' : ''}</small></h4><div class="g-prow">${hBtns || `<span class="g-hint">${isHuman ? '没有其他玩家可换位' : '没有空闲的控制器，无法加入新玩家'}</span>`}</div></section>
        <section class="g-psec"><h4>换上 AI 选手 <small>26 位对手 · 自由编排</small></h4><div class="g-ptabs">${tabDefs}</div><div class="g-bots">${bots}</div></section>
      </div>`;
}

function renderPicker() {
  return `<div class="g-modal-back" id="g-picker">
    <div class="g-modal" role="dialog" aria-label="选择座位">${renderPickerInner()}</div>
  </div>`;
}

// In-place refresh of the picker contents. Used for tab switches and other
// changes that keep the dialog open, so the blurred backdrop (and its fade-in
// animation) is never rebuilt -> no full-screen flicker.
function refreshPicker() {
  if (!state.picker) return;
  const wrap = document.getElementById('g-picker');
  const modal = wrap && wrap.querySelector('.g-modal');
  if (!modal) { renderShell(); return; }
  const prevKey = focusKeyOf(document.querySelector('.pad-focus') || document.activeElement);
  modal.innerHTML = renderPickerInner();
  restorePadFocus(prevKey);
}

function setMode(v) {
  const next = clamp(+v || 0, 0, 5);
  if (next === prefs.mode) return;
  prefs.mode = next;
  prefs.map = validMap(next, prefs.map);
  ensureInputs(); savePrefs(); state.picker = null; renderShell();
}
function setMap(id) {
  if (!mapsForMode(prefs.mode).some(m => m.id === id) || id === prefs.map) return;
  prefs.map = id; savePrefs(); renderShell();
}
function setPickerTab(tab) {
  if (!state.picker || !['solo', 'team', 'ref'].includes(tab) || state.picker.tab === tab) return;
  state.picker.tab = tab; refreshPicker();
}

function settingsBack() {
  const from = state.settingsFrom;
  state.settingsFrom = null;
  if (from === 'pause' && state.current) { state.screen = 'pause'; renderShell(); }
  else { state.screen = 'lobby'; renderShell(); }
}

function renderSettings() {
  const native = nativeResolution();
  let opts = resolutionOptions();
  if (!opts.some(o => o.scale === prefs.resScale)) {
    prefs.resScale = opts[0] ? opts[0].scale : 1;
  }
  const resBtns = opts.map(o => `<button type="button" class="g-res${prefs.resScale === o.scale ? ' on' : ''}" data-act="res" data-v="${o.scale}"${prefs.resScale === o.scale ? ' data-autofocus' : ''}>
      <b>${o.w} × ${o.h}</b><small>${o.tag}</small></button>`).join('');
  const seg = (act, value, items) => `<div class="g-seg">${items.map(([v, label]) => `<button type="button" class="${value === v ? 'on' : ''}" data-act="${act}"${v === undefined ? '' : ` data-v="${v}"`}>${label}</button>`).join('')}</div>`;
  return `<div class="g-settings">
    <header class="g-top">
      <div class="g-brand"><span class="g-logo">${ico('logo')}</span><div><h1>设置</h1><span>修改立即生效并自动保存</span></div></div>
      <div class="g-top-actions">
        <button type="button" class="g-tbtn" data-act="settings-back">${ico('exit')} 返回</button>
      </div>
    </header>
    <main class="g-settings-body">
      <section class="g-panel g-set">
        <div class="g-ptitle">${ico('display')} 画面 <small>显示器物理分辨率 ${native.w} × ${native.h}</small></div>
        <div class="g-set-row">
          <div class="g-set-t"><b>分辨率</b><span>选择实际渲染像素，画面由显示器等比缩放显示</span></div>
          <div class="g-ress">${resBtns}</div>
        </div>
        <div class="g-set-row">
          <div class="g-set-t"><b>阴影</b><span>角色与场景的实时投影，关闭可提升帧率</span></div>
          ${seg('shadow', prefs.shadow ? '1' : '0', [['1', '开启'], ['0', '关闭']])}
        </div>
        <div class="g-set-row">
          <div class="g-set-t"><b>帧率上限</b><span>限制每秒渲染帧数，不限则跟随显示器刷新率</span></div>
          ${seg('fps', prefs.fpsCap, [[60, '60 帧'], [120, '120 帧'], [0, '不限']])}
        </div>
      </section>
      <section class="g-panel g-set">
        <div class="g-ptitle">${ico('settings')} 手感</div>
        <div class="g-set-row">
          <div class="g-set-t"><b>输入延迟</b><span>0 步为下一拍立即生效；4 步为原版 0.2 秒延迟</span></div>
          ${seg('delay', prefs.delay, [[0, '0 步 · 跟手'], [4, '4 步 · 原版']])}
        </div>
        <div class="g-set-row">
          <div class="g-set-t"><b>瞄准吸附</b><span>手柄 / 副键盘的飞镖与近战自动修正方向</span></div>
          ${seg('assist', prefs.assist ? '1' : '0', [['1', '开启'], ['0', '关闭']])}
        </div>
      </section>
      <section class="g-panel g-set">
        <div class="g-ptitle">${ico('sound')} 音频</div>
        <div class="g-set-row">
          <div class="g-set-t"><b>音效</b><span>攻击、命中与对局提示音</span></div>
          ${seg('sound', soundOn() ? '1' : '0', [['1', '开启'], ['0', '关闭']])}
        </div>
      </section>
      <footer class="g-set-foot">
        <button type="button" class="g-btn" data-act="settings-back">${ico('exit')} 返回</button>
      </footer>
    </main>
  </div>`;
}

function renderLoading() {
  const cur = state.current || {};
  const meta = modeMeta(cur.mode ?? prefs.mode);
  const ai = Math.max(0, meta.seats - (cur.humans ?? 0));
  const team = meta.team && cur.teamNames ? `${cur.teamNames[0]} vs ${cur.teamNames[1]}` : '';
  const bits = [];
  if (cur.humans) bits.push(`${cur.humans} 名玩家`);
  if (ai) bits.push(`${ai} 名 AI`);
  if (team) bits.push(team);
  return `<div class="g-loading">
    <div class="g-loading-in">
      <div class="g-load-brand"><span class="g-logo">${ico('logo')}</span><b>回旋镖大作战</b></div>
      <div class="g-load-mode">${esc(meta.name)}</div>
      <h2>${esc(mapName(cur.map || prefs.map))}</h2>
      <div class="g-load-sub">${esc(bits.join(' · '))}</div>
      <div class="g-load-bar"><i></i></div>
      <div class="g-load-status" id="ep11-load-status">正在准备对局…</div>
      <button type="button" class="g-load-cancel" data-act="cancel-load">取消 ${keyHint('ESC', 'B')}</button>
    </div>
  </div>`;
}

function renderHelp() {
  const dl = rows => rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  return `<div class="g-modal-back" id="g-help">
    <div class="g-modal g-help-modal" role="dialog" aria-label="操作说明">
      <div class="g-modal-h"><div><h3>操作说明</h3><small>${state.helpFrom === 'pause' ? '按 ESC / 手柄 B 返回暂停菜单' : '按 ESC / 手柄 B 或点击空白处关闭'}</small></div><button type="button" class="g-x" data-act="help-close" aria-label="关闭">${ico('close')}</button></div>
      <div class="g-modal-b g-help-b">
        <div class="g-help-grid">
          <section class="g-hcard"><h4>${ico('keyboard')} 键鼠</h4><dl>${dl([
            ['移动', '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>'], ['瞄准', '鼠标'],
            ['扔镖', '<kbd>左键</kbd>（按住连扔）'], ['近战', '<kbd>右键</kbd> / <kbd>F</kbd>'],
            ['冲刺', '<kbd>空格</kbd>'], ['召回', '<kbd>E</kbd>'],
          ])}</dl></section>
          <section class="g-hcard"><h4>${ico('gamepad')} 手柄</h4><dl>${dl([
            ['移动', '左摇杆 / 十字键'], ['瞄准', '右摇杆（不推则朝移动方向）'],
            ['扔镖', '<kbd>RT</kbd> / <kbd>A</kbd>（按住连扔）'], ['近战', '<kbd>X</kbd> / <kbd>RB</kbd>'],
            ['冲刺', '<kbd>B</kbd> / <kbd>LB</kbd>'], ['召回', '<kbd>Y</kbd>'], ['暂停', '<kbd>Start</kbd>'],
          ])}</dl></section>
          <section class="g-hcard"><h4>${ico('keyboard')} 副键盘</h4><dl>${dl([
            ['移动', '方向键（朝移动方向瞄准）'], ['扔镖', '<kbd>/</kbd> 或 <kbd>小键盘 0</kbd>'],
            ['近战', '<kbd>.</kbd> 或 <kbd>小键盘 1</kbd>'], ['冲刺', '<kbd>,</kbd> 或 <kbd>小键盘 2</kbd>'],
            ['召回', '<kbd>;</kbd> 或 <kbd>小键盘 3</kbd>'],
          ])}</dl></section>
        </div>
        <p class="g-help-foot">每名玩家可独立选择键鼠、副键盘或手柄，最多 4 名玩家。对局中按 <kbd>ESC</kbd> 或手柄 <kbd>Start</kbd> 暂停，可继续、重开或回到设置修改模式、地图与阵容。<br>
        手柄菜单快捷键：方向键 / 左摇杆移动焦点，<kbd>A</kbd> 确认，<kbd>B</kbd> 返回，<kbd>X</kbd> 操作说明，<kbd>Y</kbd> 打开设置，<kbd>LB / RB</kbd> 切换赛制（选人时切换分类），<kbd>LT / RT</kbd> 切换地图，<kbd>Start</kbd> 开始 / 暂停。</p>
        <p class="g-help-credit">原作《回旋镖大作战》（AI 算法对抗大赛 第 11–12 期）· 美术和制作：喵了个猫了个咪了个猫 · 角色形象设计参考：小叶子XIYZ（B 站）· 比赛引擎、26 位 AI 选手与场景素材来自开源仓库 chen-006/meow-ai-arena（MIT 许可），原版网页版见 arena.meowllm.top/ep11。本作由爱好者制作，为非官方桌面改版，与原作者及主办方无关。</p>
      </div>
    </div>
  </div>`;
}

function renderPause() {
  const cur = state.current || {};
  const meta = modeMeta(cur.mode ?? prefs.mode);
  const srcs = (cur.sources || []).map((s, k) => `P${k + 1} ${sourceShort(s)}`).join(' · ');
  return `<div class="g-modal-back g-pause-back">
    <div class="g-card g-pausecard">
      <div class="g-kicker">${state.pauseAuto ? '窗口失去焦点 · 已自动暂停' : '已暂停'} · ${esc(meta.name)}${cur.map ? ' · ' + esc(mapName(cur.map)) : ''}</div>
      <h2>暂停</h2>
      <p class="g-psub">${esc(srcs)} · 输入延迟 ${prefs.delay === 0 ? '0 步' : '4 步'}</p>
      <div class="g-pbtns">
        <button type="button" class="g-btn primary" data-act="resume" data-autofocus>${ico('play')} 继续游戏${keyHint('ESC', 'B')}</button>
        <button type="button" class="g-btn" data-act="restart">${ico('restart')} 重新开始<small>同一阵容与地图</small></button>
        <button type="button" class="g-btn" data-act="open-settings">${ico('settings')} 设置<small>画面 / 分辨率 / 手感</small></button>
        <button type="button" class="g-btn" data-act="to-lobby">${ico('exit')} 返回大厅<small>更换模式 / 地图 / 阵容</small></button>
        <div class="g-pause-row"><button type="button" class="g-linkbtn" data-act="help">操作说明</button><button type="button" class="g-linkbtn danger" data-act="quit">退出程序</button></div>
      </div>
    </div>
  </div>`;
}

function renderResult() {
  const r = state.result;
  if (!r) return '';
  return `<div class="g-modal-back g-result-back">
    <div class="g-card g-rescard">
      <div class="g-kicker">${esc(r.kicker)}</div>
      <h2 class="g-restitle ${r.cls}">${esc(r.title)}</h2>
      <p class="g-resline">${esc(r.line)}</p>
      ${r.chips ? `<div class="g-reschips">${r.chips}</div>` : ''}
      <div class="g-resscore">${r.table}</div>
      <div class="g-resbtns">
        <button type="button" class="g-btn primary" data-act="restart" data-autofocus>${ico('restart')} 再来一局${keyHint('Enter', 'A')}</button>
        <button type="button" class="g-btn" data-act="to-lobby">${ico('settings')} 更换阵容${keyHint('ESC', 'B')}</button>
      </div>
    </div>
  </div>`;
}

function renderHints() {
  let items = '';
  if (state.helpFrom) items = '<kbd>B</kbd> 关闭';
  else if (state.picker) items = '<kbd>方向键</kbd> 选择 · <kbd>A</kbd> 确认 · <kbd>LB / RB</kbd> 切换分类 · <kbd>B</kbd> 关闭';
  else if (state.screen === 'lobby') items = '<kbd>方向键</kbd> 选择 · <kbd>A</kbd> 确认 · <kbd>X</kbd> 操作说明 · <kbd>Y</kbd> 设置 · <kbd>LB / RB</kbd> 切换赛制 · <kbd>LT / RT</kbd> 切换地图 · <kbd>Start</kbd> 开始对战';
  else if (state.screen === 'settings') items = '<kbd>方向键</kbd> 选择 / 调整 · <kbd>A</kbd> 确认 · <kbd>B</kbd> 返回';
  else if (state.screen === 'pause') items = '<kbd>方向键</kbd> 选择 · <kbd>A</kbd> 确认 · <kbd>B / Start</kbd> 继续游戏';
  else if (state.screen === 'result') items = '<kbd>方向键</kbd> 选择 · <kbd>A</kbd> 确认 · <kbd>B</kbd> 返回大厅 · <kbd>Start</kbd> 再来一局';
  else if (state.screen === 'loading') items = '<kbd>B</kbd> 取消';
  return `<div id="ep11-hints" aria-hidden="true">${items}</div>`;
}

function renderShell() {
  if (!shell) return;
  if (!pill) createPill();
  else if (!document.body.contains(pill)) document.body.append(pill);
  const lobbyLike = state.screen === 'lobby' || state.screen === 'settings';
  document.body.classList.toggle('ep11-lobby-mode', lobbyLike);
  document.body.classList.toggle('ep11-nomouse', state.screen === 'play' && !!state.current && !(state.current.sources || []).includes('km'));
  if (lobbyLike) updateBackdrop(validMap(prefs.mode, prefs.map));
  const prevScreen = shell.dataset.screen || '';
  const padOn = document.body.classList.contains('epad');
  const prevKey = padOn ? focusKeyOf(document.querySelector('.pad-focus') || document.activeElement) : '';
  if (state.screen === 'play') {
    shell.className = 'ep11-shell off';
    shell.innerHTML = '';
    shell.dataset.screen = 'play';
    return;
  }
  let html = '';
  if (state.screen === 'lobby') html = renderLobby();
  else if (state.screen === 'settings') html = renderSettings();
  else if (state.screen === 'loading') html = renderLoading();
  else if (state.screen === 'pause') html = renderPause();
  else if (state.screen === 'result') html = renderResult();
  if (state.helpFrom) html += renderHelp();
  html += renderHints();
  shell.className = 'ep11-shell on screen-' + state.screen;
  shell.innerHTML = html;
  shell.dataset.screen = state.screen;
  // slide the new page in only when the screen actually changes, so ordinary
  // control changes inside a page never re-trigger the transition
  if (state.screen !== prevScreen && ['lobby', 'settings', 'loading'].includes(state.screen)) {
    const root = shell.firstElementChild;
    if (root) root.classList.add('g-enter');
  }
  if (padOn) restorePadFocus(prevKey);
}

// ---------------------------------------------------------------------------
// preview + match control
// ---------------------------------------------------------------------------
// The lobby/settings screens are static: no live 3D preview is rendered.
function schedulePreview() { /* intentionally empty */ }
function runPreview() { /* intentionally empty */ }

function validateStart() {
  const n = humanCount(prefs.mode);
  const seen = new Map();
  for (let k = 0; k < n; k++) {
    const s = prefs.inputs[k];
    if (!isValidSource(s)) { toast(`P${k + 1} 还没有可用的输入设备`); return false; }
    if (seen.has(s)) { toast(`P${k + 1} 与 P${seen.get(s) + 1} 共用了同一输入设备`); return false; }
    seen.set(s, k);
    if (s.startsWith('pad:') && !pads.get(+s.slice(4))) {
      toast(`P${k + 1} 需要手柄 ${+s.slice(4) + 1}，当前未检测到。请连接手柄，或在「玩家控制」中为 P${k + 1} 改选设备。`, 3600);
      return false;
    }
  }
  return true;
}

function startMatch() {
  const page = PAGE();
  if (!page || !DATA) { toast('页面尚未载入完成'); return; }
  clearTimeout(state.endTimer); state.endTimer = 0;
  const mode = prefs.mode, line = lineup(mode).slice(), meta = modeMeta(mode);
  if (!validateStart()) return;
  const map = validMap(mode, prefs.map);
  prefs.map = map; savePrefs();
  const seats = buildSeats();
  const n = humanCount(mode);
  const sources = prefs.inputs.slice(0, n);
  const tnames = teamNamesFor(mode, line);
  state.current = { mode, map, seats, sources: sources.slice(), assist: prefs.assist, delay: prefs.delay, lineup: line, teamNames: tnames, humans: n };
  state.result = null;
  state.picker = null; state.helpFrom = null;
  state.starting = true; state.startAt = performance.now();
  state.pauseAuto = false;
  state.screen = 'loading';
  const token = (state.loadingToken = (state.loadingToken || 0) + 1);
  state.loading = { token, frozen: false, leaving: false };
  lastPreviewKey = '';
  desktopFullscreen(true);
  renderShell();
  try {
    page.startLive({
      mode, map, seed: Math.floor(Math.random() * 89999) + 10001, seats, roundPlan: roundPlanFor(mode),
      engineDelay: prefs.delay === 4 ? 4 : 0, delay: false,
      title: `${meta.name} · ${mapName(map)}`, restart: startMatch,
      inputs: { sources, assist: prefs.assist, mode },
      onEnd: (P, inst) => handleMatchEnd(P, inst),
    });
  } catch (err) {
    state.starting = false; state.loading = null; state.screen = 'lobby';
    renderShell();
    toast('开始失败：' + (err?.message || err));
  }
}

// Keep the new match frozen behind the loading page until the scene and all
// AI workers are ready, then slide the page away and let the intro play.
function loadingTick(page, ses) {
  const L = state.loading;
  if (state.screen !== 'loading' || !L) return;
  const now = performance.now();
  if (ses && ses.kind === 'live' && ses.match && ses.P) {
    if (!L.frozen) {
      L.frozen = true;
      try { ses.match.paused = true; } catch { /* ignore */ }
      try { ses.input?.setSuspended?.(true); } catch { /* ignore */ }
      try { page.human?.setEnabled?.(false); } catch { /* ignore */ }
    }
    try { page.hideStartOverlay?.(); } catch { /* ignore */ }
    try { page.hideOverlays?.(); } catch { /* ignore */ }
    const ready = !!(page.view?.rp && page.view.P === ses.P && ses.P.frames && ses.P.frames.length >= 1);
    if (ready) {
      const st = $id('ep11-load-status');
      if (st && st.textContent !== '即将开始') st.textContent = '即将开始';
    }
    if (ready && !L.leaving && now - state.startAt >= 420) finishLoading();
  } else if (now - state.startAt > 25000) {
    state.starting = false; state.loading = null;
    toast('载入超时，已返回大厅');
    toLobby();
  }
}
function finishLoading() {
  const L = state.loading;
  if (!L || L.leaving) return;
  L.leaving = true;
  const root = shell && shell.querySelector('.g-loading');
  if (root) root.classList.add('g-leave');
  clearTimeout(state.loadingTimer);
  state.loadingTimer = setTimeout(() => revealPlay(L.token), 180);
}
function revealPlay(token) {
  if (state.screen !== 'loading' || !state.loading || state.loading.token !== token) return;
  const page = PAGE(), ses = page?.getSession?.();
  state.loading = null;
  state.starting = false;
  try { page.hideStartOverlay?.(); } catch { /* ignore */ }
  try { page.hideOverlays?.(); } catch { /* ignore */ }
  if (ses?.match) ses.match.paused = false;
  try { ses?.input?.setSuspended?.(false); } catch { /* ignore */ }
  try { page.human?.setEnabled?.(true); } catch { /* ignore */ }
  applyGraphics();
  state.screen = 'play';
  renderShell();
  try { page.view?.requestRender?.(); } catch { /* ignore */ }
  try { $id('stage')?.focus({ preventScroll: true }); } catch { /* ignore */ }
}
function cancelLoad() {
  if (state.screen !== 'loading') return;
  clearTimeout(state.loadingTimer);
  state.loading = null;
  state.starting = false;
  state.loadingToken = (state.loadingToken || 0) + 1;
  toLobby();
}

function handleMatchEnd(P, inst) {
  state.starting = false;
  if (state.endTimer) clearTimeout(state.endTimer);
  state.endTimer = setTimeout(() => {
    state.endTimer = 0;
    if (state.screen !== 'play' && state.screen !== 'pause') return;
    if (PAGE()?.getSession()?.P !== P) return;
    try { state.result = buildResult(P, inst); } catch (err) { state.result = null; console.error('[ep11-local] result error', err); }
    if (!state.result) return;
    state.screen = 'result';
    state.pauseAuto = false;
    renderShell();
  }, 520);
}

function openPause(auto = false) {
  const page = PAGE(), ses = page?.getSession?.();
  if (state.screen !== 'play' || !ses || ses.kind !== 'live' || !ses.match || ses.P?.end) return;
  try { page.hideStartOverlay?.(); } catch { /* ignore */ }
  ses.match.paused = true;
  ses.input?.setSuspended?.(true);
  page.human?.setEnabled?.(false);
  state.pauseAuto = !!auto;
  state.screen = 'pause';
  renderShell();
}
function resumeGame() {
  const page = PAGE(), ses = page?.getSession?.();
  if (!ses || ses.kind !== 'live' || !ses.match) return;
  try { page.hideStartOverlay?.(); } catch { /* ignore */ }
  ses.input?.setSuspended?.(false);
  ses.match.paused = false;
  page.human?.setEnabled?.(true);
  try { page.view?.requestRender?.(); } catch { /* ignore */ }
  try { $id('stage')?.focus({ preventScroll: true }); } catch { /* ignore */ }
  state.screen = 'play'; state.pauseAuto = false;
  renderShell();
}
function toLobby() {
  clearTimeout(state.endTimer); state.endTimer = 0;
  clearTimeout(state.loadingTimer);
  state.loadingToken = (state.loadingToken || 0) + 1;
  state.result = null; state.starting = false; state.pauseAuto = false;
  state.picker = null; state.helpFrom = null; state.current = null; state.loading = null; state.settingsFrom = null;
  state.screen = 'lobby';
  document.body.classList.remove('ep11-nomouse');
  stopView();
  try { PAGE()?.hideOverlays?.(); } catch { /* ignore */ }
  // Fullscreen is intentionally kept when returning to the lobby.
  lastPreviewKey = '';
  renderShell();
}
function quitApp() {
  if (window.ep11Desktop?.quit) { window.ep11Desktop.quit(); return; }
  window.close();
  toast('请关闭窗口退出游戏');
}

// ---------------------------------------------------------------------------
// result builder
// ---------------------------------------------------------------------------
function avatarUrlForSeat(s) {
  let av = s.avatar;
  if (!av) av = s.human ? 'ep11/' + charInfo(prefs.chars[s.k ?? 0]).av : botInfo(s.bot).avatar;
  return `/img.3bb70577/avatars/${av}.webp`;
}
function buildResult(P, inst) {
  const cur = state.current;
  if (!cur) return null;
  const mode = P.mode ?? cur.mode, meta = modeMeta(mode), seats = cur.seats;
  const end = P.end || {}, results = end.results || [];
  const resOf = seat => results.find(x => x.seat === seat) || {};
  const evalWin = seat => { try { return LIB().$e ? LIB().$e(P, seat) : 0; } catch { return 0; } };
  const stats = seat => ({ rank: resOf(seat).rank ?? 99, kills: resOf(seat).kills ?? 0, win: evalWin(seat) });
  const humans = [];
  seats.forEach((s, i) => { if (s.human) humans.push({ seat: i, k: s.k, name: 'P' + (s.k + 1), ...stats(i) }); });
  const winner = end.winner ?? -1;
  const teamNames = cur.teamNames || ['A 队', 'B 队'];
  const half = mode >= 2 ? seats.length / 2 : 0;
  const teamOf = seat => (P.players?.[seat]?.team ?? (mode >= 2 ? (seat < half ? 0 : 1) : 0));
  const secs = ((end.steps ?? Math.max(0, (P.frames?.length ?? 1) - 1)) / 20).toFixed(1);

  let title = '对局结束', cls = 'neutral';
  const single = humans.length === 1;
  if (mode === 1) {
    if (single) {
      const r = humans[0].rank;
      title = r === 1 ? '冠军' : `第 ${r} 名`;
      cls = r === 1 ? 'win' : 'lose';
    } else {
      const champ = humans.filter(h => h.rank === 1)[0];
      if (champ) { title = `${champ.name} 获胜`; cls = 'win'; }
      else { title = '对局结束'; cls = 'neutral'; }
    }
  } else {
    if (single) {
      const w = humans[0].win;
      title = w === 1 ? '胜利' : w === 0.5 ? '平局' : '惜败';
      cls = w === 1 ? 'win' : w === 0.5 ? 'draw' : 'lose';
    } else {
      const winners = humans.filter(h => h.win === 1);
      if (winners.length) { title = `${winners.map(h => h.name).join('、')} 获胜`; cls = 'win'; }
      else if (humans.every(h => h.win === 0.5)) { title = '平局'; cls = 'draw'; }
      else { title = '惜败'; cls = 'lose'; }
    }
  }

  const parts = [`用时 ${secs} 秒`];
  if (mode >= 2) parts.push(winner >= 0 ? `${teamNames[winner]} 获胜` : '平局');
  if (single) parts.push(`击倒 ${humans[0].kills}`);
  if (mode === 4) {
    const last = P.frames?.[P.frames.length - 1];
    const sc = last?.control?.score;
    if (Array.isArray(sc)) {
      const order = teamOrder(P);
      parts.push(`比分 ${Math.floor((sc[order[0]] || 0) / 20)} : ${Math.floor((sc[order[1]] || 0) / 20)}`);
    }
  }
  const line = parts.join(' · ');

  let chips = '';
  if (humans.length > 1) {
    chips = humans.map(h => `<span class="g-hchip" style="--c:${HUMAN_COLORS[h.k]}"><i></i><b>${h.name}</b>${mode === 1 ? `第 ${h.rank} 名` : (h.win === 1 ? '胜' : h.win === 0.5 ? '平' : '负')} · 击倒 ${h.kills}</span>`).join('');
  }

  const rowHtml = (i, showRank) => {
    const s = seats[i], isH = !!s.human, k = s.k, r = resOf(i), w = evalWin(i);
    const nm = isH ? `P${k + 1}` : esc(botInfo(s.bot).short);
    const sub = isH ? charInfo(prefs.chars[k]).label : (botInfo(s.bot).version || 'AI');
    const out = isH && mode !== 1 ? `<span class="g-rout ${w === 1 ? 'w' : w === 0.5 ? 'd' : 'l'}">${w === 1 ? '胜' : w === 0.5 ? '平' : '负'}</span>` : '';
    return `<div class="g-rrow${isH ? ' human' : ''}" style="--pc:${isH ? HUMAN_COLORS[k] : 'transparent'}">
      ${showRank ? `<span class="g-rrk">#${r.rank ?? '-'}</span>` : ''}
      <img class="g-rav" src="${avatarUrlForSeat(s)}" alt="">
      <span class="g-rnm">${nm}${isH ? '<em>玩家</em>' : ''}<small>${esc(sub)}</small></span>
      ${out}<span class="g-rk">击倒 ${r.kills ?? 0}</span>
    </div>`;
  };

  let table;
  if (mode >= 2) {
    const blocks = [0, 1].map(ti => {
      const list = seats.map((_, i) => i).filter(i => teamOf(i) === ti);
      list.sort((a, b) => (resOf(b).kills ?? 0) - (resOf(a).kills ?? 0) || (resOf(a).rank ?? 99) - (resOf(b).rank ?? 99));
      const w = winner === ti, st = winner < 0 ? '平局' : (w ? '胜利' : '落败');
      return `<div class="g-tres t${ti}"><div class="g-tres-h${w ? ' win' : ''}"><i></i>${esc(teamNames[ti])}<em>${st}</em></div>${list.map(i => rowHtml(i, false)).join('')}</div>`;
    }).join('');
    table = `<div class="g-tresgrid">${blocks}</div>`;
  } else {
    const list = seats.map((_, i) => i);
    if (mode === 1) list.sort((a, b) => (resOf(a).rank ?? 99) - (resOf(b).rank ?? 99));
    table = `<div class="g-tresgrid single">${list.map(i => rowHtml(i, mode === 1)).join('')}</div>`;
  }

  const kicker = `对局结束 · ${meta.name} · ${mapName(P.mapName || cur.map)}`;
  return { kicker, title, cls, line, chips, table };
}
function teamOrder(P) {
  const players = P.players || [];
  const has = (t, pre) => players.some(p => p.team === t && String(p.botId || p.name || '').toLowerCase().startsWith(pre));
  const flip = (has(1, 'astra') && !has(0, 'astra')) || (!has(0, 'astra') && !has(1, 'astra') && has(0, 'fable') && !has(1, 'fable'));
  return flip ? [1, 0] : [0, 1];
}

// ---------------------------------------------------------------------------
// events
// ---------------------------------------------------------------------------
function onShellClick(e) {
  const el = e.target.closest?.('[data-act]');
  if (!el || !shell.contains(el)) {
    const t = e.target;
    if (t && t.classList && t.classList.contains('g-modal-back')) {
      if (state.picker) { state.picker = null; renderShell(); }
      else if (state.helpFrom) { state.helpFrom = null; renderShell(); }
    }
    return;
  }
  const act = el.dataset.act;
  const closePicker = () => { state.picker = null; };
  if (act === 'mode') {
    setMode(+el.dataset.v);
  } else if (act === 'map') {
    setMap(el.dataset.v);
  } else if (act === 'seat') {
    state.picker = { seat: clamp(+el.dataset.i || 0, 0, modeMeta(prefs.mode).seats - 1), tab: prefs.mode >= 2 ? 'team' : 'solo' };
    renderShell();
  } else if (act === 'picker-close') {
    closePicker(); renderShell();
  } else if (act === 'picker-tab') {
    setPickerTab(el.dataset.v);
  } else if (act === 'pick-bot') {
    if (!state.picker) return;
    if (applyBotToSeat(state.picker.seat, el.dataset.v)) { closePicker(); renderShell(); schedulePreview(); } else refreshPicker();
  } else if (act === 'pick-new') {
    if (!state.picker) return;
    if (addHumanAt(state.picker.seat)) { closePicker(); renderShell(); schedulePreview(); }
  } else if (act === 'pick-move') {
    if (!state.picker) return;
    if (moveHumanTo(+el.dataset.k, state.picker.seat)) { closePicker(); renderShell(); schedulePreview(); }
  } else if (act === 'pick-char') {
    if (!state.picker) return;
    const tok = lineup(prefs.mode)[state.picker.seat];
    if (/^h[0-3]$/.test(tok) && CHAR_MAP.has(el.dataset.v)) {
      prefs.chars[+tok.slice(1)] = el.dataset.v;
      savePrefs(); closePicker(); renderShell(); schedulePreview();
    }
  } else if (act === 'pick-remove') {
    if (!state.picker) return;
    const mode = prefs.mode, seat = state.picker.seat, tok = lineup(mode)[seat];
    if (!/^h[0-3]$/.test(tok)) return;
    if (applyBotToSeat(seat, defaultBotForSeat(mode, seat))) { closePicker(); renderShell(); schedulePreview(); }
  } else if (act === 'reset-lineup') {
    prefs.lineups[prefs.mode] = DEFAULT_LINEUPS[prefs.mode].slice();
    ensureInputs(); savePrefs(); closePicker(); renderShell(); schedulePreview();
  } else if (act === 'settings') {
    state.settingsFrom = 'lobby';
    state.screen = 'settings';
    renderShell();
  } else if (act === 'open-settings') {
    state.settingsFrom = state.screen === 'pause' ? 'pause' : 'lobby';
    state.screen = 'settings';
    renderShell();
  } else if (act === 'settings-back') {
    settingsBack();
  } else if (act === 'res') {
    const v = +el.dataset.v;
    if (resolutionOptions().some(o => o.scale === v) && v !== prefs.resScale) {
      prefs.resScale = v; savePrefs(); applyGraphics(); renderShell();
    }
  } else if (act === 'shadow') {
    const v = el.dataset.v === '1';
    if (v !== prefs.shadow) {
      prefs.shadow = v; savePrefs(); applyGraphics(); renderShell();
    }
  } else if (act === 'delay') {
    prefs.delay = +el.dataset.v === 4 ? 4 : 0; savePrefs(); renderShell();
  } else if (act === 'assist') {
    const v = el.dataset.v === '1';
    if (v !== prefs.assist) { prefs.assist = v; savePrefs(); renderShell(); }
  } else if (act === 'fps') {
    const v = +el.dataset.v;
    if ([0, 60, 120].includes(v) && v !== prefs.fpsCap) {
      prefs.fpsCap = v; savePrefs(); applyGraphics(); renderShell();
    }
  } else if (act === 'sound') {
    const tt = LIB().tt;
    if (tt && tt.set) {
      const want = el.dataset.v !== undefined ? el.dataset.v === '1' : !tt.on;
      tt.set(want); renderShell();
    }
  } else if (act === 'cancel-load') {
    cancelLoad();
  } else if (act === 'help') {
    state.helpFrom = state.screen === 'pause' ? 'pause' : 'lobby';
    renderShell();
  } else if (act === 'help-close') {
    state.helpFrom = null; renderShell();
  } else if (act === 'start') {
    startMatch();
  } else if (act === 'resume') {
    resumeGame();
  } else if (act === 'restart') {
    startMatch();
  } else if (act === 'to-lobby') {
    toLobby();
  } else if (act === 'quit') {
    quitApp();
  }
}

function onShellChange(e) {
  const t = e.target;
  if (!t || !t.matches) return;
  if (t.matches('select[data-chg="src"]')) {
    const k = clamp(+t.dataset.slot || 0, 0, 3), val = t.value, n = humanCount();
    if (!isValidSource(val)) return;
    const arr = prefs.inputs, j = arr.indexOf(val);
    if (j >= 0 && j < n && j !== k) { const old = arr[k]; arr[k] = val; arr[j] = old; }
    else arr[k] = val;
    savePrefs(); renderShell();
  }
}

function installKeys() {
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    const code = e.code;
    const tag = e.target?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (state.helpFrom) {
      if (code === 'Escape') { stop(); state.helpFrom = null; renderShell(); }
      return;
    }
    if (state.picker) {
      if (code === 'Escape') { stop(); state.picker = null; renderShell(); }
      return;
    }
    if (state.screen === 'settings') {
      if (code === 'Escape') { stop(); settingsBack(); }
      return;
    }
    if (state.screen === 'loading') {
      if (code === 'Escape') { stop(); cancelLoad(); }
      return;
    }
    if (state.screen === 'play') {
      if (code === 'Escape') { stop(); openPause(false); }
      return;
    }
    if (state.screen === 'pause') {
      if (code === 'Escape' || code === 'Enter') { stop(); resumeGame(); }
      return;
    }
    if (state.screen === 'result') {
      if (code === 'Enter') { stop(); startMatch(); }
      else if (code === 'Escape') { stop(); toLobby(); }
      return;
    }
    if (state.screen === 'lobby') {
      if (typing) return;
      if (code === 'Escape') { stop(); return; }
      if (code === 'Enter') { stop(); startMatch(); return; }
      if (code === 'Space') {
        const btn = e.target?.closest?.('button');
        stop();
        if (btn && shell?.contains(btn)) btn.click();
      }
    }
  }, true);
}

// ---------------------------------------------------------------------------
// gamepad UI navigation (lobby, picker, help, pause, result)
// Every connected pad steers one shared focus; A confirms, B goes back and
// Start is handled by pads.onPause. Geometry-based focus search so it works
// for the lobby grid, seat picker, pause list and result buttons alike.
// ---------------------------------------------------------------------------
const padNavState = new Map();

function activeScope() {
  const h = document.getElementById('g-help');
  if (h) return h.querySelector('.g-modal');
  const pk = document.getElementById('g-picker');
  if (pk) return pk.querySelector('.g-modal');
  return (state.screen === 'lobby' || state.screen === 'pause' || state.screen === 'result') ? shell : null;
}
function focusables(scope) {
  if (!scope) return [];
  return [...scope.querySelectorAll('button, select, input')].filter(el =>
    !el.disabled && el.tabIndex !== -1 && el.offsetParent !== null && !el.closest('[hidden]'));
}
function focusKeyOf(el) {
  if (!el || !el.dataset) return '';
  if (el.dataset.act) return ['a', el.dataset.act, el.dataset.v || '', el.dataset.i || '', el.dataset.k || '', el.dataset.slot || ''].join('|');
  if (el.dataset.chg) return ['c', el.dataset.chg, el.dataset.slot || ''].join('|');
  return '';
}
function setPadFocus(el) {
  if (!el) return;
  document.body.classList.add('epad');
  const prev = document.querySelector('.pad-focus');
  if (prev && prev !== el) prev.classList.remove('pad-focus');
  el.classList.add('pad-focus');
  try { el.focus({ preventScroll: true }); } catch { /* ignore */ }
  try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* ignore */ }
}
function ensurePadFocus() {
  const scope = activeScope();
  if (!scope) return null;
  const cur = document.activeElement;
  if (cur && scope.contains(cur) && cur.offsetParent !== null) return cur;
  const el = scope.querySelector('[data-autofocus]') || focusables(scope)[0] || null;
  if (el) setPadFocus(el);
  return el;
}
function restorePadFocus(key) {
  if (!document.body.classList.contains('epad')) return;
  const scope = activeScope();
  if (!scope) return;
  let el = null;
  if (key) el = focusables(scope).find(x => focusKeyOf(x) === key) || null;
  if (!el) el = scope.querySelector('[data-autofocus]');
  if (!el) el = focusables(scope)[0] || null;
  if (el) setPadFocus(el);
}
function cycleSelect(el, d) {
  const opts = [...el.options].filter(o => !o.disabled);
  if (!opts.length) return;
  let i = opts.findIndex(o => o.value === el.value);
  if (i < 0) i = 0;
  i = (i + d + opts.length) % opts.length;
  el.value = opts[i].value;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
function padMoveFocus(dir) {
  const scope = activeScope();
  if (!scope) return;
  let cur = document.activeElement;
  if (!cur || !scope.contains(cur) || cur.offsetParent === null) cur = ensurePadFocus();
  if (!cur) return;
  if (cur.tagName === 'SELECT' && (dir === 'left' || dir === 'right')) { cycleSelect(cur, dir === 'right' ? 1 : -1); return; }
  const list = focusables(scope);
  if (list.length < 2) return;
  const cr = cur.getBoundingClientRect(), cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of list) {
    if (el === cur) continue;
    const r = el.getBoundingClientRect();
    const dx = (r.left + r.width / 2) - cx, dy = (r.top + r.height / 2) - cy;
    let primary, cross, minCross;
    if (dir === 'left') { if (dx > -8) continue; primary = -dx; cross = Math.abs(dy); minCross = Math.min(r.height, cr.height) * 0.5; }
    else if (dir === 'right') { if (dx < 8) continue; primary = dx; cross = Math.abs(dy); minCross = Math.min(r.height, cr.height) * 0.5; }
    else if (dir === 'up') { if (dy > -8) continue; primary = -dy; cross = Math.abs(dx); minCross = Math.min(r.width, cr.width) * 0.5; }
    else { if (dy < 8) continue; primary = dy; cross = Math.abs(dx); minCross = Math.min(r.width, cr.width) * 0.5; }
    const score = cross <= Math.max(minCross, 16) ? primary + cross * 0.8 : primary + cross * 3.2;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) setPadFocus(best);
}
function padActivate() {
  const el = ensurePadFocus();
  if (!el) return;
  if (el.tagName === 'SELECT') { cycleSelect(el, 1); return; }
  if (el.tagName === 'INPUT') {
    if (el.type === 'checkbox') { el.checked = !el.checked; el.dispatchEvent(new Event('change', { bubbles: true })); }
    else el.click();
    return;
  }
  if (el.tagName === 'BUTTON') el.click();
}
function padBack() {
  if (state.helpFrom) { state.helpFrom = null; renderShell(); return; }
  if (state.picker) { state.picker = null; renderShell(); return; }
  if (state.screen === 'settings') settingsBack();
  else if (state.screen === 'loading') cancelLoad();
  else if (state.screen === 'pause') resumeGame();
  else if (state.screen === 'result') toLobby();
}
// Direct controller shortcuts so common menu actions don't need stepping the
// focus through every control: X help, Y settings, LB/RB previous/next mode
// (or picker category), LT/RT previous/next map.
function padHotkey(kind) {
  if (state.helpFrom) return;
  if (kind === 'x') {
    if (state.picker) return;
    if (state.screen === 'lobby') { state.helpFrom = 'lobby'; renderShell(); }
    else if (state.screen === 'pause') { state.helpFrom = 'pause'; renderShell(); }
    return;
  }
  if (kind === 'y') {
    if (state.picker) return;
    if (state.screen === 'lobby' || state.screen === 'pause') {
      state.settingsFrom = state.screen;
      state.screen = 'settings';
      renderShell();
    }
    return;
  }
  if (kind === 'lb' || kind === 'rb') {
    const dir = kind === 'rb' ? 1 : -1;
    if (state.picker) {
      const tabs = ['solo', 'team', 'ref'];
      setPickerTab(tabs[(tabs.indexOf(state.picker.tab) + dir + tabs.length) % tabs.length]);
    } else if (state.screen === 'lobby') setMode((prefs.mode + dir + 6) % 6);
    return;
  }
  if (kind === 'lt' || kind === 'rt') {
    if (state.screen !== 'lobby' || state.picker) return;
    const list = mapsForMode(prefs.mode);
    if (list.length < 2) return;
    const dir = kind === 'rt' ? 1 : -1;
    const cur = Math.max(0, list.findIndex(m => m.id === validMap(prefs.mode, prefs.map)));
    setMap(list[(cur + dir + list.length) % list.length].id);
  }
}
function padUiTick(now) {
  if (state.screen === 'play' && !state.helpFrom && !state.picker) { padNavState.clear(); return; }
  for (const st of pads.connected()) {
    const nv = st.nav;
    if (!nv) continue;
    let h = padNavState.get(st.idx);
    if (!h) { h = { dir: '', next: 0, a: false, b: false, x: false, y: false, lb: false, rb: false, lt: false, rt: false }; padNavState.set(st.idx, h); }
    if (nv.a || nv.b || nv.x || nv.y || nv.lb || nv.rb || nv.lt || nv.rt) document.body.classList.add('epad');
    if (nv.x && !h.x) padHotkey('x');
    if (nv.y && !h.y) padHotkey('y');
    if (nv.lb && !h.lb) padHotkey('lb');
    if (nv.rb && !h.rb) padHotkey('rb');
    if (nv.lt && !h.lt) padHotkey('lt');
    if (nv.rt && !h.rt) padHotkey('rt');
    h.x = nv.x; h.y = nv.y; h.lb = nv.lb; h.rb = nv.rb; h.lt = nv.lt; h.rt = nv.rt;
    let dir = '';
    if (nv.left && !nv.right) dir = 'left';
    else if (nv.right && !nv.left) dir = 'right';
    else if (nv.up && !nv.down) dir = 'up';
    else if (nv.down && !nv.up) dir = 'down';
    if (dir) {
      if (dir !== h.dir) { h.dir = dir; h.next = now + 380; padMoveFocus(dir); }
      else if (now >= h.next) { h.next = now + 140; padMoveFocus(dir); }
    } else h.dir = '';
    if (nv.a && !h.a) padActivate();
    if (nv.b && !h.b) padBack();
    h.a = nv.a; h.b = nv.b;
  }
}
window.addEventListener('pointerdown', () => {
  if (!document.body.classList.contains('epad')) return;
  document.body.classList.remove('epad');
  for (const e of document.querySelectorAll('.pad-focus')) e.classList.remove('pad-focus');
}, true);

// ---------------------------------------------------------------------------
// in-game aim markers + frame watcher
// ---------------------------------------------------------------------------
let aimLayer = null;
const aimMarks = new Map();
const aimDisp = new Map();
function setupAimLayer() {
  const host = $id('view-host');
  if (!host || aimLayer) return;
  aimLayer = document.createElement('div');
  aimLayer.className = 'ep11-aims';
  aimLayer.id = 'ep11-aims';
  host.append(aimLayer);
  for (let k = 0; k < 4; k++) {
    const d = document.createElement('div');
    d.className = 'ep11-aim';
    d.id = 'ep11-aim-' + k;
    d.innerHTML = '<b></b>';
    aimLayer.append(d);
    aimMarks.set(k, d);
  }
}
function tickAim(ses, page, dt = 0.016) {
  const host = $id('view-host');
  if (!aimLayer || !host || !document.body.contains(aimLayer)) { aimLayer = null; aimMarks.clear(); aimDisp.clear(); setupAimLayer(); }
  const show = state.screen === 'play' && ses.kind === 'live' && ses.input && page.view && page.view.rp && !page.view.flat2d;
  const seen = new Set();
  if (show) {
    const poses = page.view.poses;
    for (const info of ses.input.seatInfos()) {
      if (info.src === 'km') continue;
      const mk = aimMarks.get(info.k);
      if (!mk) continue;
      const dir = ses.input.getAimDir ? ses.input.getAimDir(info.seat) : null;
      if (!dir) continue;
      // Use the smoothed pose that the renderer is actually drawing, so the
      // marker moves continuously instead of stepping at the 20 Hz logic rate.
      const pose = poses && poses[info.seat];
      let px, py;
      if (pose && isFinite(pose.x) && isFinite(pose.y)) {
        if (pose.visible === false) { aimDisp.delete(info.k); continue; }
        px = pose.x; py = pose.y;
      } else {
        const aw = ses.input.getAimWorld(info.seat);
        if (!aw) { aimDisp.delete(info.k); continue; }
        px = aw.x - dir.x * 4.6; py = aw.y - dir.y * 4.6;
      }
      const ss = ses.input.seats?.[info.seat];
      let tx = px + dir.x * 4.6, ty = py + dir.y * 4.6;
      if (ss?.Wm) tx = clamp(tx, 0, ss.Wm);
      if (ss?.Hm) ty = clamp(ty, 0, ss.Hm);
      let d = aimDisp.get(info.k);
      if (!d || d.match !== ses.match || d.seat !== info.seat) {
        d = { seat: info.seat, match: ses.match, x: tx, y: ty };
        aimDisp.set(info.k, d);
      } else {
        const a = dt > 0 ? 1 - Math.exp(-dt / 0.038) : 0.4;
        d.x += (tx - d.x) * a;
        d.y += (ty - d.y) * a;
      }
      const p = page.view.project(d.x, d.y, 0.08);
      if (!p) continue;
      mk.style.transform = `translate3d(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px,0)`;
      if (mk._color !== info.k) {
        mk._color = info.k;
        mk.style.setProperty('--c', HUMAN_COLORS[info.k] || '#F5A524');
      }
      const label = info.label + (info.src === 'pad' ? ' · 手柄' : ' · 键盘');
      if (mk._label !== label) {
        mk._label = label;
        mk.querySelector('b').textContent = label;
      }
      mk.classList.add('on');
      seen.add(info.k);
    }
  }
  for (const [k, mk] of aimMarks) if (!seen.has(k)) { mk.classList.remove('on'); aimDisp.delete(k); }
  if (aimLayer) aimLayer.classList.toggle('on', seen.size > 0);
}

let lastWatchTs = 0;
function watchLoop(ts) {
  requestAnimationFrame(watchLoop);
  const page = PAGE();
  if (!page) return;
  const now = typeof ts === 'number' ? ts : performance.now();
  const dt = lastWatchTs ? Math.min(0.08, Math.max(0, (now - lastWatchTs) / 1000)) : 1 / 60;
  lastWatchTs = now;
  const ses = page.getSession?.();
  if (!ses) return;

  // page-level auto pause (window blur / hidden tab) -> our pause screen
  if (state.screen === 'play' && ses.kind === 'live' && ses.match && ses.P && !ses.P.end && ses.match.paused) openPause(true);

  // match end (fallback for the onEnd hook)
  if ((state.screen === 'play' || state.screen === 'pause') && ses.kind === 'live' && ses.P?.end && !state.endTimer && !state.result) handleMatchEnd(ses.P, ses.match);

  // loading page: freeze the fresh match, reveal it once ready
  if (state.screen === 'loading') loadingTick(page, ses);

  if (state.screen === 'play' && ses.kind === 'live' && ses.input) {
    const kmOn = ses.input.mouseAimActive ? ses.input.mouseAimActive() : true;
    document.body.classList.toggle('ep11-nomouse', !kmOn);
  }
  if (pill) pill.classList.toggle('on', state.screen === 'play' && ses.kind === 'live' && !!ses.match && !ses.P?.end);
  tickAim(ses, page, dt);
}

function createPill() {
  if (pill) return;
  pill = document.createElement('button');
  pill.type = 'button';
  pill.id = 'ep11-ingame-pill';
  pill.innerHTML = `<span class="ep11-pill-ic">${ico('pause')}</span><span>暂停</span>${keyHint('ESC', 'Start')}`;
  pill.setAttribute('aria-label', '暂停游戏');
  pill.onclick = () => openPause(false);
  document.body.append(pill);
}

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------
function boot() {
  if (window.__EP11_LOCAL_BOOTED__) return;
  window.__EP11_LOCAL_BOOTED__ = true;
  pads.onPause = () => {
    document.body.classList.add('epad');
    if (state.helpFrom) { state.helpFrom = null; renderShell(); return; }
    if (state.picker) { state.picker = null; renderShell(); return; }
    if (state.screen === 'play') openPause(false);
    else if (state.screen === 'pause') resumeGame();
    else if (state.screen === 'settings') settingsBack();
    else if (state.screen === 'loading') cancelLoad();
    else if (state.screen === 'lobby' || state.screen === 'result') startMatch();
  };
  pads.onUiTick = padUiTick;
  pads.start();
  installKeys();
  createPill();
  setupAimLayer();
  const wait = () => {
    if (!PAGE()) { setTimeout(wait, 60); return; }
    setupBackdrop();
    try { PAGE().hideStartOverlay?.(); PAGE().hideOverlays?.(); } catch { /* ignore */ }
    stopView();
    applyGraphics();
    loadData().then(() => {
      if (!DATA) { toast('游戏数据载入失败，请重新启动'); return; }
      prepareAfterData();
      shell = document.createElement('div');
      shell.id = 'ep11-shell';
      shell.className = 'ep11-shell on screen-lobby';
      document.body.append(shell);
      document.body.classList.add('ep11-ready');
      shell.addEventListener('click', onShellClick);
      shell.addEventListener('change', onShellChange);
      pads.onChange = () => {
        if (state.screen !== 'lobby') return;
        if (state.picker) refreshPicker();
        else renderShell();
      };
      updateUiScale();
      window.addEventListener('resize', updateUiScale);
      renderShell();
      watchLoop();
    });
  };
  wait();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
else boot();

window.__EP11Local = {
  get delaySteps() { return prefs.delay === 4 ? 4 : 0; },
  createInput: (C, s) => new InputHub(C, s),
  pads,
  get prefs() { return prefs; },
  colorOfSeat(seat) {
    const s = PAGE()?.getSession?.()?.seats?.[seat];
    return s?.human ? (s.color || HUMAN_COLORS[s.k] || '#F5A524') : undefined;
  },
};
window.__EP11UI = {
  get state() { return state; },
  get prefs() { return prefs; },
  startMatch, openPause, resumeGame, toLobby, renderShell, schedulePreview,
  computeUiScale, snapResolution: (w, h) => snapResolution(w, h), nativeResolution: () => nativeResolution(),
  updateUiScale,
};
