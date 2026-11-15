import * as THREE from '../vendor/three.module.min.js';
import { buildStadium, G, PAL } from './stadium.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#c'), card = $('#card'), tipEl = $('#tip'), stepEl = $('#step'), toOverview = $('#toOverview');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const fmt = (n) => n.toLocaleString('da-DK') + ' kr.';
const OPPONENT = 'Nordbjerg BK';

// ---------- renderer ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !(coarse && devicePixelRatio >= 2), alpha: true, powerPreference: 'high-performance' });
} catch (e) {
  document.body.classList.remove('s-loading');
  $('#nogl').hidden = false; $('#loading').remove();
  throw e;
}
renderer.setClearColor(0x000000, 0);
const camera = new THREE.PerspectiveCamera(32, 1, 0.3, 1200);
const scene = new THREE.Scene();

let aspect = 1;
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.5 : 2));
  renderer.setSize(w, h, false);
  aspect = w / h; camera.aspect = aspect; camera.updateProjectionMatrix();
}
resize();
const portrait = () => aspect < 0.9;

// ---------- stadion ----------
let stadium;
requestAnimationFrame(() => setTimeout(init, 30));

// kameraets pose
const cam = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 32 };
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const DEG = Math.PI / 180;

function overviewPose(intro) {
  const por = portrait();
  const fov = por ? 44 : 32, az = por ? Math.PI / 2 : 0, elev = (por ? 48 : 35) * DEG;
  const tanV = Math.tan(fov * DEG / 2), tanH = tanV * aspect;
  const outer = G.R0 + G.BACK;
  const halfAcross = (por ? G.CZ + outer : G.CX + outer) + 12;
  const halfAlong = (por ? G.CX + outer : G.CZ + outer);
  let dist = Math.max(halfAcross / tanH, (halfAlong * Math.sin(elev) + 24) / tanV) * (por ? 1.18 : 1.56);
  if (intro) dist *= 0.93;
  const dir = v3(Math.sin(az), 0, Math.cos(az));
  const tgt = dir.clone().multiplyScalar(-dist * (por ? 0.11 : 0.14)); tgt.y = 2;
  const pos = tgt.clone().add(v3(dir.x * Math.cos(elev), Math.sin(elev), dir.z * Math.cos(elev)).multiplyScalar(dist));
  return { pos, tgt, fov };
}
function zonePose(zone, pan = 0) {
  const por = portrait(), f = por ? 1.55 : 1;
  const long = zone.type === 'long', end = zone.type === 'end';
  const Dh = (long ? 64 : end ? 56 : 50) * f, Hy = (long ? 31 : end ? 29 : 28) * f;
  const tgt = zone.center.clone().addScaledVector(zone.tangent, pan);
  const pos = tgt.clone().addScaledVector(zone.inward, Dh); pos.y += Hy;
  return { pos, tgt, fov: por ? 40 : 34 };
}
function seatWorld(ref) {
  const m = new THREE.Matrix4(); ref.mesh.getMatrixAt(ref.idx, m);
  const p = v3(0, 0, 0).setFromMatrixPosition(m);
  const f = v3(0, 0, 1).transformDirection(m).setY(0).normalize();
  return { p, f };
}
function seatPose(ref) {
  const { p, f } = seatWorld(ref), k = portrait() ? 1.3 : 1;
  const pos = p.clone().addScaledVector(f, (ref.vip ? 11 : 11.5) * k); pos.y += (ref.vip ? 5.4 : 7.2) * k;
  return { pos, tgt: p.clone().add(v3(0, 0.5, 0)), fov: 30 };
}
function povPose(ref) {
  const { p, f } = seatWorld(ref);
  const pos = p.clone().addScaledVector(f, 0.05); pos.y += ref.vip ? 1.55 : 1.0;
  const tgt = v3(p.x * 0.2, 0.7, p.z * 0.2);
  return { pos, tgt, fov: portrait() ? 72 : 62 };
}
function vipPose(loge, idx) {
  const por = portrait();
  const vx = -G.LOGE_HALF + G.LOGE_W * (idx + 0.5);
  const tgt = loge.group.localToWorld(v3(vx, por ? 6.7 : 8.4, G.LD + 2.5));
  const f = por ? 0.5 : 1;
  const pos = tgt.clone().addScaledVector(loge.inward, (por ? 23 : 33) * 1); pos.y += (por ? 7 : 9);
  return { pos, tgt, fov: por ? 50 : 34 };
}
function setPose(p) { cam.pos.copy(p.pos); cam.tgt.copy(p.tgt); cam.fov = p.fov; dirty = true; }

// ---------- kamera-tween ----------
let tween = null, dirty = true;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function minY(p) {
  const dx = Math.max(Math.abs(p.x) - G.CX, 0), dz = Math.max(Math.abs(p.z) - G.CZ, 0);
  const d = Math.hypot(dx, dz) - G.R0;
  if (d < -1) return 2;
  if (d < 11) return Math.min(8, 0.7 + 0.6 * d) + 3;
  if (d < G.BACK + 3) return 22;
  return 2;
}
function flyTo(pose, { dur = 1.6, lift = 0, clamp = true } = {}) {
  return new Promise((res) => {
    if (reduce || dur <= 0) { tween = null; setPose(pose); res(); return; }
    const from = { pos: cam.pos.clone(), tgt: cam.tgt.clone(), fov: cam.fov };
    const dist = from.pos.distanceTo(pose.pos);
    tween = { t0: performance.now(), dur: dur * 1000, from, to: pose, lift: lift === 'auto' ? Math.min(40, dist * 0.16) : lift, clamp, res };
  });
}
const _p = new THREE.Vector3();
function stepTween(now) {
  if (!tween) return;
  const t = Math.min(1, (now - tween.t0) / tween.dur), e = ease(t);
  _p.lerpVectors(tween.from.pos, tween.to.pos, e);
  _p.y += tween.lift * Math.sin(Math.PI * e);
  if (tween.clamp) _p.y = Math.max(_p.y, minY(_p) * (1 - smooth(0.8, 1, e)));
  cam.pos.copy(_p);
  cam.tgt.lerpVectors(tween.from.tgt, tween.to.tgt, e);
  cam.fov = tween.from.fov + (tween.to.fov - tween.from.fov) * e;
  dirty = true;
  if (t >= 1) { const r = tween.res; setPose(tween.to); tween = null; r(); }
}

// ---------- tilstand ----------
const st = { name: 'loading', busy: false };
const ctx = { zone: null, pan: 0, seat: null, orig: null, vip: false, loge: null, logeIdx: 2, hoverZone: null, hoverSeat: null };

function currentPose() {
  switch (st.name) {
    case 'intro': return overviewPose(true);
    case 'overview': return overviewPose(false);
    case 'zone': return zonePose(ctx.zone, ctx.pan);
    case 'seat': case 'reserved': return seatPose(ctx.seat);
    case 'vip': return vipPose(ctx.loge, ctx.logeIdx);
    case 'view': case 'done': return povPose(ctx.seat);
  }
  return overviewPose(false);
}

// ---------- sæder: farver ----------
const cSignal = new THREE.Color(PAL.signal), cTmp = new THREE.Color();
function baseColor(mesh, idx) {
  const info = mesh.userData.info, sold = info.sold[idx] === 1;
  return cTmp.set(info.vip ? (sold ? PAL.vipSoldShades[info.shade[idx]] : PAL.vipFree) : (sold ? PAL.soldShades[info.shade[idx]] : PAL.free));
}
function paintSeat(mesh, idx, signal) {
  mesh.setColorAt(idx, signal ? cSignal : baseColor(mesh, idx));
  mesh.instanceColor.needsUpdate = true; dirty = true;
}
function seatRefInfo(ref) {
  const info = ref.mesh.userData.info, i = ref.idx;
  if (ref.vip) return { vip: true, block: info.block[i], row: info.row[i], seat: info.seat[i], tier: 0 };
  return { vip: false, block: info.block[i], row: info.row[i], seat: info.seat[i], tier: info.tier[i] };
}
function seatLabel(ref, short) {
  const s = seatRefInfo(ref);
  if (s.vip) return `VIP-loge ${s.block}${short ? '' : ' · '}${short ? ', ' : ''}${short ? 'række' : 'Række'} ${s.row}${short ? ', sæde' : ' · Sæde'} ${s.seat}`;
  return short ? `blok ${s.block}, række ${s.row}, sæde ${s.seat}` : `Blok ${s.block} · Række ${s.row} · Sæde ${s.seat}`;
}
function seatPrice(ref) {
  if (ref.vip) return ctx.orig.price + G.VIP_UPGRADE;
  const s = seatRefInfo(ref); return ref.zone.price(s.tier);
}

// ---------- UI ----------
const stepText = { intro: '', overview: 'Trin 1 af 3 · Tribune', zone: 'Trin 2 af 3 · Plads', seat: 'Trin 2 af 3 · Plads', vip: 'Trin 2 af 3 · VIP-loge', reserved: 'Trin 3 af 3 · Udsigt', view: 'Trin 3 af 3 · Udsigt', done: 'Færdig' };
function setBody() {
  document.body.className = 's-' + st.name + (ctx.hoverOk ? ' pick-ok' : '');
  stepEl.textContent = stepText[st.name] || '';
  toOverview.hidden = !['zone', 'seat', 'vip', 'reserved', 'view'].includes(st.name);
}
const hint = () => (coarse ? 'Tryk' : 'Hold musen over en tribune og klik');

function facts(ref) {
  const s = seatRefInfo(ref);
  const where = s.vip ? `VIP-loge ${s.block}` : `${ref.zone.name}, ${s.tier === 0 ? 'nedre' : 'øvre'} ring`;
  const f = s.vip
    ? `<div><span>Loge</span><b>${s.block}</b></div><div><span>Række</span><b>${s.row}</b></div><div><span>Sæde</span><b>${s.seat}</b></div>`
    : `<div><span>Blok</span><b>${s.block}</b></div><div><span>Række</span><b>${s.row}</b></div><div><span>Sæde</span><b>${s.seat}</b></div>`;
  return `<div class="facts">${f}</div><p class="small">${where}</p>`;
}

function renderCard() {
  let h = '';
  switch (st.name) {
    case 'intro':
      h = `<p class="eyebrow">Billetter · Eddy Arena</p>
        <h2>FC Eddy mod ${OPPONENT} · lørdag kl. 18.00</h2>
        <div class="row"><button class="btn btn-primary" data-act="start" type="button">Vælg din plads</button></div>
        <p class="small" style="margin:12px 0 0">Konceptdemo. Her køber du ikke rigtige billetter.</p>`;
      break;
    case 'overview': {
      const chips = stadium.zones.map((z) => `<li><button class="chip" type="button" data-act="zone" data-i="${z.index}" ${z.soldOut ? 'aria-disabled="true"' : ''}>${z.name}${z.soldOut ? ' · Udsolgt' : ''}</button></li>`).join('');
      h = `<p class="eyebrow">Trin 1 af 3</p><h2>Vælg tribune</h2>
        <p class="help">${coarse ? 'Tryk på en tribune i stadionet, eller vælg her.' : 'Hold musen over en tribune og klik på den, eller vælg her.'}</p>
        <ul class="chips">${chips}</ul>`;
      break;
    }
    case 'zone': {
      const z = ctx.zone;
      h = `<p class="eyebrow">Trin 2 af 3 · Plads</p><h2>${z.name}</h2>
        <p>Fra ${fmt(z.minPrice)} · ${z.avail.toLocaleString('da-DK')} ledige pladser</p>
        <p class="help">${coarse ? 'Tryk på et ledigt sæde.' : 'Hold musen over et sæde og klik på et ledigt.'}</p>
        <div class="legend"><span><i style="background:#1d3a78"></i>Ledig</span><span><i style="background:#b4b8c0"></i>Optaget</span></div>
        ${z.panMax > 0 && portrait() ? `<div class="pan"><button class="icon-btn" data-act="pan" data-d="-1" type="button" aria-label="Flyt til venstre">‹</button><button class="icon-btn" data-act="pan" data-d="1" type="button" aria-label="Flyt til højre">›</button><span>Flyt langs tribunen</span></div>` : ''}
        <div class="row"><button class="btn btn-ghost" data-act="auto" type="button">Find en plads til mig</button><button class="link" data-act="overview" type="button">Alle tribuner</button></div>`;
      break;
    }
    case 'seat': {
      const ref = ctx.seat, price = seatPrice(ref);
      h = `<p class="eyebrow">${ref.vip ? 'Din plads i VIP-logen' : 'Din plads'}</p>${facts(ref)}
        <p class="price"><span>${ref.vip ? `Pris inkl. VIP +${fmt(G.VIP_UPGRADE)}` : 'Pris'}</span><b>${fmt(price)}</b></p>
        <div class="col"><button class="btn btn-primary block" data-act="buy" type="button">Køb min plads</button></div>
        ${!ref.vip ? `<div class="upsell"><p>Vil du sidde i en glasloge over banen?</p><button class="btn btn-ghost block" data-act="vip" type="button">Opgrader til VIP-loge +${fmt(G.VIP_UPGRADE)}</button></div>` : ''}
        <div class="row"><button class="link" data-act="other" type="button">Vælg en anden plads</button></div>`;
      break;
    }
    case 'vip': {
      h = `<p class="eyebrow">VIP-loge</p><h2>Vælg en plads i logen</h2>
        <p class="help">${coarse ? 'Tryk på et ledigt sæde.' : 'Hold musen over et sæde og klik på et ledigt.'} Lyse sæder er ledige, grå er optaget.</p>
        <div class="pan"><button class="icon-btn" data-act="logepan" data-d="-1" type="button" aria-label="Flyt til venstre">‹</button><button class="icon-btn" data-act="logepan" data-d="1" type="button" aria-label="Flyt til højre">›</button><span>Flyt langs logerne</span></div>
        <div class="row"><button class="link" data-act="other-vip" type="button">Tilbage til min plads</button></div>`;
      break;
    }
    case 'reserved': {
      const ref = ctx.seat, price = seatPrice(ref);
      h = `<p class="eyebrow">Plads valgt</p>${facts(ref)}
        <p class="price"><span>${ref.vip ? `Pris inkl. VIP +${fmt(G.VIP_UPGRADE)}` : 'Pris'}</span><b>${fmt(price)}</b></p>
        <div class="col"><button class="btn btn-primary block" data-act="view" type="button">Se udsigten fra din plads</button></div>
        <div class="row"><button class="link" data-act="other" type="button">Vælg en anden plads</button></div>`;
      break;
    }
    case 'view': {
      const ref = ctx.seat;
      h = `<p class="eyebrow">Din udsigt</p><h2>Sådan ser du banen fra ${seatLabel(ref, true)}</h2>
        <p class="price"><span>Pris</span><b>${fmt(seatPrice(ref))}</b></p>
        <div class="col"><button class="btn btn-primary block" data-act="confirm" type="button">Bekræft billet</button><button class="btn btn-ghost block" data-act="other" type="button">Vælg en anden plads</button></div>`;
      break;
    }
    case 'done': {
      const ref = ctx.seat;
      h = `<p class="eyebrow">Demo</p><h2>Din billet er bekræftet</h2>
        <p>${seatLabel(ref)}<br>${fmt(seatPrice(ref))} · FC Eddy mod ${OPPONENT}, lørdag kl. 18.00</p>
        <p class="help">Det her er en konceptdemo. Der er ikke betalt noget, og vi har ikke gemt nogen oplysninger. FC Eddy er et opdigtet hold.</p>
        <div class="col"><button class="btn btn-primary block" data-act="overview" type="button">Tilbage til oversigten</button></div>`;
      break;
    }
  }
  card.innerHTML = h;
}

let tipTimer = 0;
function showTip(text, x, y, center) {
  tipEl.textContent = text; tipEl.classList.add('on');
  tipEl.classList.toggle('center', !!center);
  if (!center) {
    const w = tipEl.offsetWidth;
    const tx = Math.min(innerWidth - w - 10, Math.max(10, x + 16)), ty = Math.max(70, y - 44);
    tipEl.style.transform = `translate(${tx}px,${ty}px)`;
  } else tipEl.style.transform = '';
}
function hideTip() { tipEl.classList.remove('on'); }
function toast(text) { showTip(text, 0, 0, true); clearTimeout(tipTimer); tipTimer = setTimeout(hideTip, 2200); }

async function go(next, pose, opts, after) {
  if (st.busy) return;
  st.busy = true; clearHover();
  card.classList.add('hide');
  hideTip();
  if (next === 'overview') stadium.masts.forEach((m) => { m.visible = true; });
  await flyTo(pose, opts);
  st.name = next; st.busy = false;
  setPose(pose);
  if (after) after();
  setBody(); renderCard(); card.classList.remove('hide');
  stadium.masts.forEach((m) => { m.visible = st.name === 'intro' || st.name === 'overview'; });
  dirty = true;
}

// ---------- handlinger ----------
function clearSelected() {
  if (ctx.seat) { paintSeat(ctx.seat.mesh, ctx.seat.idx, false); }
}
function chooseZone(z) {
  if (!z) return;
  if (z.soldOut) { toast(`${z.name} er udsolgt`); return; }
  ctx.zone = z; ctx.pan = 0; ctx.vip = false;
  go('zone', zonePose(z, 0), { dur: 1.7, lift: 'auto' });
}
function chooseSeat(zone, mesh, idx, vip) {
  const sold = mesh.userData.info.sold[idx] === 1;
  if (sold) { toast('Den plads er optaget'); return; }
  const ref = { zone, mesh, idx, vip: !!vip };
  if (vip) {
    ctx.seat = ref; paintSeat(mesh, idx, true);
  } else {
    ctx.orig = { ...ref, price: zone.price(mesh.userData.info.tier[idx]) };
    ctx.seat = ref; paintSeat(mesh, idx, true);
  }
  go('seat', seatPose(ref), { dur: 1.3, lift: 'auto' });
}
function backToPicking() {
  // "Vælg en anden plads"
  clearSelected();
  if (ctx.vip) {
    ctx.seat = null;
    go('vip', vipPose(ctx.loge, ctx.logeIdx), { dur: 1.6, lift: 'auto', clamp: false });
  } else {
    ctx.seat = null;
    go('zone', zonePose(ctx.zone, ctx.pan), { dur: 1.5, lift: 'auto' });
  }
}
function toOverviewNow() {
  clearSelected(); ctx.seat = null; ctx.orig = null; ctx.vip = false;
  go('overview', overviewPose(false), { dur: 2.0, lift: 'auto' });
}
function nearestFreeSeat(zone) {
  const info = zone.info; let best = -1, bd = 1e9;
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), c = zone.center;
  for (let i = 0; i < info.sold.length; i++) {
    if (info.sold[i]) continue;
    zone.seats.getMatrixAt(i, m); p.setFromMatrixPosition(m);
    const d = p.distanceToSquared(c) + info.tier[i] * 0;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

card.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b || st.busy) return;
  const a = b.dataset.act;
  if (a === 'start') {
    go('overview', overviewPose(false), { dur: 2.2, lift: 'auto' });
  } else if (a === 'zone') {
    const z = stadium.zones[+b.dataset.i];
    if (z.soldOut) { toast(`${z.name} er udsolgt`); return; }
    chooseZone(z);
  } else if (a === 'overview') toOverviewNow();
  else if (a === 'pan') {
    const z = ctx.zone, step = 22;
    ctx.pan = Math.max(-z.panMax, Math.min(z.panMax, ctx.pan + step * +b.dataset.d));
    go('zone', zonePose(z, ctx.pan), { dur: 0.7 });
  } else if (a === 'auto') {
    const i = nearestFreeSeat(ctx.zone);
    if (i >= 0) chooseSeat(ctx.zone, ctx.zone.seats, i, false);
  } else if (a === 'buy') {
    go('reserved', seatPose(ctx.seat), { dur: 0 });
  } else if (a === 'vip') {
    const side = Math.sign(ctx.seat ? seatWorld(ctx.seat).p.z : 1) || 1;
    const loge = stadium.loges.find((l) => l.side === -side) || stadium.loges[0];
    ctx.loge = loge; ctx.vip = true; ctx.logeIdx = portrait() ? 2 : 2.5;
    paintSeat(ctx.orig.mesh, ctx.orig.idx, false);
    go('vip', vipPose(loge, ctx.logeIdx), { dur: 2.8, lift: 'auto' });
  } else if (a === 'logepan') {
    const lo = portrait() ? 0 : 1.5, hi = portrait() ? ctx.loge.blocks - 1 : ctx.loge.blocks - 2.5;
    ctx.logeIdx = Math.max(lo, Math.min(hi, ctx.logeIdx + +b.dataset.d));
    go('vip', vipPose(ctx.loge, ctx.logeIdx), { dur: 0.8, clamp: false });
  } else if (a === 'other-vip') {
    // fortryd opgraderingen og gå tilbage til den oprindelige plads
    ctx.vip = false; ctx.seat = ctx.orig; paintSeat(ctx.orig.mesh, ctx.orig.idx, true);
    go('seat', seatPose(ctx.seat), { dur: 2.4, lift: 'auto' });
  } else if (a === 'other') backToPicking();
  else if (a === 'view') go('view', povPose(ctx.seat), { dur: 1.6, clamp: false });
  else if (a === 'confirm') { st.name = 'done'; setBody(); renderCard(); }
});
card.addEventListener('pointerover', (e) => {
  const b = e.target.closest('[data-act="zone"]');
  if (b && st.name === 'overview') setHoverZone(stadium.zones[+b.dataset.i]); else if (st.name === 'overview' && !e.target.closest('.chips')) setHoverZone(null);
});
card.addEventListener('pointerleave', () => { if (st.name === 'overview') setHoverZone(null); });
toOverview.addEventListener('click', () => { if (!st.busy) toOverviewNow(); });
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || st.busy) return;
  if (['seat', 'reserved', 'view'].includes(st.name)) backToPicking();
  else if (st.name === 'zone' || st.name === 'vip') toOverviewNow();
  else if (st.name === 'done') toOverviewNow();
});

// ---------- markør, hover, klik ----------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const ptr = { x: 0, y: 0, in: false, dirty: false, type: 'mouse' };
function setNdc(x, y) { ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); }

function pickAt(x, y) {
  if (!stadium || st.busy || tween) return null;
  setNdc(x, y);
  if (st.name === 'overview' || st.name === 'intro') {
    if (st.name === 'intro') return null;
    const h = ray.intersectObjects(stadium.pickables, false)[0];
    return h ? { kind: 'zone', zone: h.object.userData.zone } : null;
  }
  if (st.name === 'zone') {
    const z = ctx.zone;
    const hits = ray.intersectObjects([z.seats, ...z.concrete], false);
    const h = hits[0];
    if (h && h.object === z.seats && h.instanceId != null) return { kind: 'seat', zone: z, mesh: z.seats, idx: h.instanceId, vip: false };
    return null;
  }
  if (st.name === 'vip') {
    const l = ctx.loge;
    const hits = ray.intersectObjects([l.seats, ...l.concrete], false);
    const h = hits[0];
    if (h && h.object === l.seats && h.instanceId != null) return { kind: 'seat', zone: l.zone, mesh: l.seats, idx: h.instanceId, vip: true };
    return null;
  }
  return null;
}
function setHoverZone(z) {
  if (ctx.hoverZone === z) return;
  if (ctx.hoverZone) stadium.setHover(ctx.hoverZone, false);
  ctx.hoverZone = z;
  if (z) stadium.setHover(z, true);
  dirty = true;
}
function setHoverSeat(h) {
  const prev = ctx.hoverSeat;
  if (prev && h && prev.mesh === h.mesh && prev.idx === h.idx) return;
  if (prev && !(ctx.seat && ctx.seat.mesh === prev.mesh && ctx.seat.idx === prev.idx)) paintSeat(prev.mesh, prev.idx, false);
  ctx.hoverSeat = h;
  if (h && h.mesh.userData.info.sold[h.idx] === 0) paintSeat(h.mesh, h.idx, true);
}
function clearHover() { setHoverZone(null); setHoverSeat(null); ctx.hoverOk = false; document.body.classList.remove('pick-ok'); hideTip(); }

function hoverTip(h) {
  if (h.kind === 'zone') {
    const z = h.zone;
    return `${z.name} · ${z.soldOut ? 'Udsolgt' : 'fra ' + fmt(z.minPrice)}`;
  }
  const ref = { zone: h.zone, mesh: h.mesh, idx: h.idx, vip: h.vip };
  const sold = h.mesh.userData.info.sold[h.idx] === 1;
  const s = seatRefInfo(ref);
  const base = h.vip ? `VIP-loge ${s.block} · Række ${s.row} · Sæde ${s.seat}` : `Blok ${s.block} · Række ${s.row} · Sæde ${s.seat}`;
  if (sold) return `${base} · Optaget`;
  const price = h.vip ? ctx.orig.price + G.VIP_UPGRADE : h.zone.price(s.tier);
  return `${base} · ${fmt(price)}`;
}
function updateHover() {
  ptr.dirty = false;
  if (!ptr.in || ptr.type === 'touch') return;
  const h = pickAt(ptr.x, ptr.y);
  if (!h) { setHoverZone(null); setHoverSeat(null); document.body.classList.remove('pick-ok'); hideTip(); return; }
  if (h.kind === 'zone') {
    setHoverZone(h.zone); setHoverSeat(null);
    document.body.classList.toggle('pick-ok', !h.zone.soldOut);
  } else {
    setHoverSeat(h);
    document.body.classList.toggle('pick-ok', h.mesh.userData.info.sold[h.idx] === 0);
  }
  showTip(hoverTip(h), ptr.x, ptr.y);
}
canvas.addEventListener('pointermove', (e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.in = true; ptr.type = e.pointerType; ptr.dirty = true; });
canvas.addEventListener('pointerleave', () => { ptr.in = false; if (!st.busy) clearHover(); });
canvas.addEventListener('click', (e) => {
  if (!stadium || st.busy) return;
  const h = pickAt(e.clientX, e.clientY);
  if (!h) return;
  if (h.kind === 'zone') chooseZone(h.zone);
  else chooseSeat(h.zone, h.mesh, h.idx, h.vip);
});

// ---------- løkke ----------
let introBase = null;
function frame(now) {
  requestAnimationFrame(frame);
  stepTween(now);
  if (st.name === 'intro' && !st.busy && !tween && !reduce && introBase) {
    const a = Math.sin(now * 0.00022) * 0.16;
    const off = introBase.pos.clone().sub(introBase.tgt);
    off.applyAxisAngle(v3(0, 1, 0), a);
    cam.pos.copy(introBase.tgt).add(off); cam.tgt.copy(introBase.tgt); cam.fov = introBase.fov; dirty = true;
  }
  if (ptr.dirty) updateHover();
  if (!dirty) return;
  dirty = false;
  camera.fov = cam.fov; camera.updateProjectionMatrix();
  camera.position.copy(cam.pos); camera.lookAt(cam.tgt);
  renderer.render(scene, camera);
}

function init() {
  stadium = buildStadium(renderer);
  scene.add(stadium.root);
  st.name = 'intro';
  introBase = overviewPose(true);
  setPose(introBase);
  setBody(); renderCard();
  document.body.classList.remove('s-loading'); document.body.classList.add('s-intro');
  $('#loading').remove();
  requestAnimationFrame(frame);
  window.__fceddy = { st, ctx, stadium, cam, go, chooseZone, chooseSeat, camera, THREE, renderer, pickAt };
  const q = new URLSearchParams(location.search);
  if (q.has('start')) go('overview', overviewPose(false), { dur: 0 });
}

addEventListener('resize', () => {
  resize();
  if (!stadium) return;
  if (st.name === 'intro') introBase = overviewPose(true);
  if (!tween) setPose(st.name === 'intro' ? introBase : currentPose());
  if (st.name === 'zone' || st.name === 'vip') renderCard();
  dirty = true;
});
