// Driveway gate card. The sensor only knows "closed" / "not closed", and every command is one pulse
// (open - stop - close), so movement is estimated from travel_time and shown as such.
const HOLD_MS = 600, NO_REACTION_MS = 7000;
class GateCard extends HTMLElement {
  setConfig(c) {
    if (!c.entity) throw new Error('Missing entity');
    this._c = { travel_time: 16, name: 'Gate', ...c };
    this._m = null; // local movement {dir, from, t0, until} or {stopped: dir, pos}
  }
  getCardSize() { return 4; }
  getGridOptions() { return { columns: 'full', min_columns: 6 }; }
  set hass(h) {
    const e = h.states[this._c.entity], prev = this._s;
    this._h = h; this._s = e ? e.state : 'unavailable'; this._since = e ? new Date(e.last_changed) : null;
    if (!this._root) this._build();
    const age = this._since ? Date.now() - this._since : Infinity, travel = this._c.travel_time * 1000;
    if (this._s === 'closed') this._m = this._waiting ? this._m : null;
    // Only closed -> open is a movement; unavailable -> open is just the relay coming back.
    else if (this._s === 'open' && prev === 'closed' && age < travel) this._move(1, 0, age);
    if (this._s !== prev) { this._waiting = 0; this._err = ''; }
    this._draw();
  }
  connectedCallback() { this._tick = setInterval(() => this._root && this._draw(), 1000); }
  disconnectedCallback() { clearInterval(this._tick); clearTimeout(this._hold); }
  _move(dir, from, age = 0) {
    const t = this._c.travel_time * 1000 * (dir > 0 ? 1 - from : from);
    this._m = { dir, from, t0: Date.now() - age, until: Date.now() - age + t };
  }
  _pos() {
    const m = this._m;
    if (m && m.stopped) return m.pos;
    if (m) { const p = m.from + m.dir * (Date.now() - m.t0) / (this._c.travel_time * 1000); return Math.min(1, Math.max(0, p)); }
    return this._s === 'closed' ? 0 : 1;
  }
  _fail(text) { this._err = text; this._errAt = Date.now(); }
  // What the user sees and what the button does.
  _view() {
    const s = this._s, m = this._m, now = Date.now();
    if (s !== 'open' && s !== 'closed') return { k: 'off', t: 'Unavailable', d: 'The relay at the gate is not answering. The remote still works.' };
    if (this._waiting) {
      if (now - this._waiting < NO_REACTION_MS) return { k: 'wait', t: 'Sending command', d: 'Waiting for the gate to move.' };
      this._waiting = 0; this._m = null; this._fail('The gate did not move. Try again.');
    }
    if (s === 'closed') return { k: 'closed', t: 'Closed', b: 'Open', a: 'open' };
    if (m && m.stopped) return { k: 'open', t: 'Stopped', d: 'Standing halfway.', b: m.stopped > 0 ? 'Close' : 'Open', a: 'again' };
    if (m && now < m.until + (m.dir < 0 ? 6000 : 0)) return { k: 'move', t: m.dir > 0 ? 'Opening' : 'Closing', d: 'Press to stop it.', b: 'Stop', a: 'stop' };
    if (m && m.dir < 0) { this._m = null; this._fail('The gate did not close. Check for an obstacle.'); }
    return { k: 'open', t: 'Open', b: 'Close', a: 'close' };
  }
  async _do(a) {
    const m = this._m, pos = this._pos(); this._err = '';
    if (a === 'open') this._waiting = Date.now();
    if (a === 'close') this._move(-1, 1);
    if (a === 'stop') this._m = { stopped: m.dir, pos };
    if (a === 'again') this._move(-m.stopped, m.pos);
    this._draw();
    if (navigator.vibrate) navigator.vibrate(30);
    // open_cover is only accepted when closed; every other pulse goes through close_cover.
    try { await this._h.callService('cover', a === 'open' ? 'open_cover' : 'close_cover', { entity_id: this._c.entity }); }
    catch (e) { this._waiting = 0; this._m = m; this._fail('The command could not be sent.'); this._draw(); }
  }
  _ago() {
    if (!this._since) return '';
    const min = Math.floor((Date.now() - this._since) / 60000), at = this._since.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
    if (min < 1) return 'just now';
    if (min < 60) return `${min} min, since ${at}`;
    if (min < 1440) return `${Math.floor(min / 60)} h ${min % 60} min, since ${at}`;
    return `since ${this._since.toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric' })} ${at}`;
  }
  _draw() {
    const v = this._view(), $ = this._$, p = this._pos(), sun = this._h.states['sun.sun'];
    const night = sun && sun.state === 'below_horizon';
    if (this._err && Date.now() - this._errAt > 20000) this._err = '';
    this._card.className = `${v.k} ${night ? 'night' : 'day'}`;
    const x = v.k === 'off' ? 0 : p * 296;
    if (this._x !== x) { $('gate').style.transform = `translateX(${x}px)`; this._x = x; }
    $('st').textContent = v.t;
    $('sub').textContent = this._err || v.d || this._ago();
    $('sub').classList.toggle('err', !!this._err);
    const b = $('btn'); b.hidden = !v.b; b.dataset.a = v.a || '';
    if (v.b) { $('lab').textContent = v.b; $('hint').textContent = v.a === 'stop' ? '' : 'hold'; b.setAttribute('aria-label', `${v.b} gate`); }
  }
  _build() {
    const r = this._root = this.attachShadow({ mode: 'open' });
    this._$ = id => r.getElementById(id);
    const slats = [...Array(9)].map((_, i) => `<rect x="154" y="${84 + i * 13.6}" width="272" height="10.4" rx="1.5"/>`).join('');
    r.innerHTML = `<style>
:host{display:block;container-type:inline-size}
ha-card{display:grid;overflow:hidden;--c:#8892a6;--ink:#2e3440}
.closed{--c:#a3be8c}.open{--c:#ebcb8b}.move,.wait{--c:#88c0d0}
.scene{position:relative;cursor:pointer;line-height:0}svg{width:100%;height:auto;display:block}
.sky1{stop-color:#6f9fc4}.sky2{stop-color:#c9dce6}.night .sky1{stop-color:#141a28}.night .sky2{stop-color:#35435f}
.wall{fill:#c3cad4}.cap{fill:#9aa4b3}.tree{fill:#6d8b6a}.ground{fill:#a9adb3}.road{fill:#8f949b}.house{fill:#f1ece2}.roof{fill:#a5624c}.win{fill:#7f93a8}
.night .wall{fill:#59637a}.night .cap{fill:#454e63}.night .tree{fill:#1f2c33}.night .ground{fill:#2b3344}.night .road{fill:#353e51}.night .house{fill:#47506a}.night .roof{fill:#3a3140}.night .win{fill:#ffd88a}
.star{display:none;fill:#e5e9f0}.night .star{display:block}
.frame{fill:none;stroke:#2f343d;stroke-width:6}.sl{fill:#80593f}.night .frame{stroke:#171b24}.night .sl{fill:#54402f}
#gate{transition:transform 1s linear}.off svg{filter:grayscale(1) opacity(.55)}
.lamp{fill:#c9862f}.move .lamp{animation:bl 1s steps(2) infinite}.glow{opacity:0;fill:#ffb347}.move .glow{animation:bl2 1s steps(2) infinite}
@keyframes bl{50%{fill:#ffc04d}}@keyframes bl2{50%{opacity:.55}}
.info{padding:18px 20px 20px;display:flex;flex-direction:column;gap:4px;justify-content:center;min-width:0}
.name{color:var(--secondary-text-color,#e5e9f0);font-size:15px;opacity:.8}
.row{display:flex;align-items:center;gap:12px}.dot{width:14px;height:14px;border-radius:50%;background:var(--c);flex:none}
#st{font-size:30px;line-height:1.2;color:var(--primary-text-color,#eceff4)}
#sub{font-size:16px;line-height:1.4;color:var(--secondary-text-color,#e5e9f0);min-height:1.4em}#sub.err{color:#ebcb8b}
button{position:relative;overflow:hidden;margin-top:14px;border:0;border-radius:12px;min-height:60px;padding:0 22px;font:inherit;font-size:20px;background:var(--c);color:var(--ink);cursor:pointer;display:flex;align-items:center;justify-content:space-between;touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
button[hidden]{display:none}button span{position:relative}#hint{font-size:15px;opacity:.75}
#fill{position:absolute;inset:0;background:#fff;opacity:.45;transform:scaleX(0);transform-origin:left}
.hold #fill{transform:scaleX(1);transition:transform ${HOLD_MS}ms linear}
button:focus-visible,.scene:focus-visible{outline:3px solid #eceff4;outline-offset:-5px}
@container(min-width:600px){ha-card{grid-template-columns:minmax(0,1.5fr) minmax(250px,1fr)}.info{padding:18px 28px}#st{font-size:34px}.scene{max-height:260px;overflow:hidden}}
@media(prefers-reduced-motion:reduce){#gate{transition:none}.move .lamp,.move .glow{animation:none}}
</style><ha-card><div class="scene" id="scene" tabindex="0" role="button" aria-label="Gate details"><svg viewBox="0 0 640 250" aria-hidden="true">
<defs><linearGradient id="g" x2="0" y2="1"><stop class="sky1"/><stop class="sky2" offset="1"/></linearGradient></defs>
<rect width="640" height="250" fill="url(#g)"/><g class="star"><circle cx="60" cy="30" r="1.6"/><circle cx="180" cy="22" r="1.3"/><circle cx="330" cy="34" r="1.7"/><circle cx="470" cy="18" r="1.4"/><circle cx="590" cy="42" r="1.7"/></g>
<g class="tree"><circle cx="70" cy="112" r="40"/><circle cx="118" cy="126" r="30"/><circle cx="548" cy="82" r="40"/><circle cx="604" cy="88" r="30"/></g>
<rect class="ground" y="196" width="640" height="54"/><path class="roof" d="M196 92L290 44L384 92Z"/><rect class="house" x="208" y="92" width="164" height="106"/><rect class="win" x="228" y="112" width="34" height="34"/><rect class="win" x="318" y="112" width="34" height="34"/><rect class="roof" x="274" y="124" width="32" height="74"/>
<path class="road" d="M262 197H318L446 250H134Z"/>
<g id="gate"><g class="sl">${slats}</g><rect class="frame" x="151" y="79" width="278" height="130" rx="2"/><circle cx="180" cy="213" r="5" fill="#2f343d"/><circle cx="400" cy="213" r="5" fill="#2f343d"/></g>
<rect class="wall" y="104" width="128" height="114"/><rect class="cap" y="98" width="128" height="8"/><rect class="wall" x="456" y="72" width="184" height="146"/><rect class="cap" x="456" y="66" width="184" height="8"/>
<rect class="wall" x="122" y="66" width="28" height="152"/><rect class="cap" x="118" y="60" width="36" height="8"/><rect class="wall" x="430" y="66" width="28" height="152"/><rect class="cap" x="426" y="60" width="36" height="8"/>
<circle class="glow" cx="444" cy="50" r="24"/><rect class="lamp" x="436" y="43" width="16" height="17" rx="5"/></svg></div>
<div class="info"><div class="name" id="name"></div><div class="row"><i class="dot"></i><div id="st" role="status"></div></div><div id="sub"></div>
<button id="btn"><i id="fill"></i><span id="lab"></span><span id="hint"></span></button></div></ha-card>`;
    this._card = r.querySelector('ha-card'); this._$('name').textContent = this._c.name;
    const more = () => this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: this._c.entity } }));
    this._$('scene').onclick = more; this._$('scene').onkeydown = e => { if (e.key === 'Enter') more(); };
    const b = this._$('btn'), end = () => { clearTimeout(this._hold); b.classList.remove('hold'); };
    b.onpointerdown = e => {
      if (e.button) return;
      const a = b.dataset.a;
      if (a === 'stop') return this._do(a); // stopping must be instant
      b.classList.add('hold'); this._hold = setTimeout(() => { end(); if (b.dataset.a === a) this._do(a); }, HOLD_MS);
    };
    b.onpointerup = b.onpointerleave = b.onpointercancel = end; b.oncontextmenu = e => e.preventDefault();
    b.onclick = e => { if (!e.detail && !e.pointerType) this._do(b.dataset.a); }; // keyboard and screen readers
  }
}
customElements.define('gate-card', GateCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'gate-card', name: 'Gate', description: 'Sliding gate with state and control' });
