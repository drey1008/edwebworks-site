// FC Eddy: proceduralt stadion. Alt bygges i kode, ingen modeller eller billeder.
import * as THREE from '../vendor/three.module.min.js';

export const PAL = {
  ink: 0x0b1b3a,
  ink2: 0x1c3363,
  paper: 0xf2efe8,
  concrete: 0xe6e2d8,
  concreteDark: 0xcfcabc,
  signal: 0xff5b2e,
  free: 0x1d3a78,      // ledigt sæde
  sold: 0xb4b8c0,      // optaget sæde
  soldShades: [0xb4b8c0, 0xa4a9b3, 0xc4c7ce],
  vipSoldShades: [0x8d929c, 0x7f8590, 0x9aa0aa],
  vipFree: 0xf4efe3,
  vipSold: 0x8d929c,
  grass: 0x2c5f4a,
  grass2: 0x336a53,
};

export const G = {
  PL: 105, PW: 68,
  R0: 12, CX: 48.5, CZ: 28,        // kernerektangel + afstand til første række
  RUN: 0.85, LN: 13, UN: 12,
  LD: 11.05, UF: 10.55, YF: 7.2, YC: 10.9, BACK: 21.2, PARAPET: 19.3,
  LOGE_HALF: 24, LOGE_W: 8, LOGE_DEPTH: 6.2,
  SP: 0.56,
  VIP_UPGRADE: 450,
};
const ly = (i) => 0.7 + 0.5 * i;
const uy = (j) => 11.7 + 0.55 * j;

export const ZONES = [
  { key: 'vest',     name: 'Vesttribunen',    type: 'long',   side: +1,           base: 520, p: 1.0,  blocks: 5 },
  { key: 'nordvest', name: 'Nordvest hjørne', type: 'corner', sx: -1, sz: +1,     base: 420, p: 0.55, blocks: 2 },
  { key: 'nord',     name: 'Nordtribunen',    type: 'end',    side: -1,           base: 340, p: 0.5,  blocks: 3 },
  { key: 'nordost',  name: 'Nordøst hjørne',  type: 'corner', sx: -1, sz: -1,     base: 450, p: 0.45, blocks: 2 },
  { key: 'ost',      name: 'Østtribunen',     type: 'long',   side: -1,           base: 650, p: 0.6,  blocks: 5 },
  { key: 'sydost',   name: 'Sydøst hjørne',   type: 'corner', sx: +1, sz: -1,     base: 380, p: 0.58, blocks: 2 },
  { key: 'syd',      name: 'Sydtribunen',     type: 'end',    side: +1,           base: 260, p: 0.82, blocks: 3 },
  { key: 'sydvest',  name: 'Sydvest hjørne',  type: 'corner', sx: +1, sz: +1,     base: 340, p: 0.7,  blocks: 2 },
];

// Deterministisk "tilfældighed": samme sæder er optaget hver gang
const SEED = 20261115;
function h01(a, b, c, d) {
  let h = (Math.imul(a + 1, 374761393) + Math.imul(b + 7, 668265263) + Math.imul(c + 13, 2147483647) + Math.imul(d + 29, 1274126177) + SEED) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
function isSold(zi, tier, block, row, k, p) {
  if (p >= 1) return true;
  const bp = Math.min(0.95, Math.max(0.12, p + (h01(zi, tier, block, 99) - 0.5) * 0.3));
  const groupish = h01(zi * 3 + tier, row, Math.floor(k / 3), block);
  const single = h01(zi * 5 + tier, row, k, block + 50);
  return (0.6 * groupish + 0.4 * single) < bp;
}

// ---------- hjælpere ----------
function mergeGeos(list) {
  let vCount = 0, iCount = 0;
  for (const g of list) { vCount += g.attributes.position.count; iCount += g.index.count; }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), idx = new Uint16Array(iCount);
  let vo = 0, io = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, vo * 3);
    nor.set(g.attributes.normal.array, vo * 3);
    for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo;
    vo += g.attributes.position.count; io += g.index.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
function seatGeometry() {
  // lav sædemodel: sæde + ryg, front mod +z
  const base = new THREE.BoxGeometry(0.44, 0.34, 0.42); base.translate(0, 0.17, 0.02);
  const back = new THREE.BoxGeometry(0.44, 0.34, 0.09); back.translate(0, 0.5, -0.19);
  return mergeGeos([base, back]);
}

function profile(cavity) {
  const p = [];
  const { RUN, LN, UN, LD, UF, YF, YC, BACK, PARAPET } = G;
  p.push([0, 0]);
  for (let i = 0; i < LN; i++) { p.push([i * RUN, ly(i)]); p.push([(i + 1) * RUN, ly(i)]); }
  if (cavity) {
    p.push([LD, YF]);
    p.push([LD + 2.8, YF]); p.push([LD + 2.8, YF + 0.5]);
    p.push([LD + G.LOGE_DEPTH, YF + 0.5]);
    p.push([LD + G.LOGE_DEPTH, YC]);
    p.push([UF, YC]);
  } else {
    p.push([LD, YC]); p.push([UF, YC]);
  }
  for (let j = 0; j < UN; j++) { p.push([UF + j * RUN, uy(j)]); p.push([UF + (j + 1) * RUN, uy(j)]); }
  p.push([BACK, uy(UN - 1)]);
  p.push([BACK, PARAPET]);
  p.push([BACK, 0]);
  return p;
}

function extrudeSegment(prof, x0, x1) {
  const shape = new THREE.Shape(prof.map(([d, y]) => new THREE.Vector2(d, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, steps: 1 });
  g.rotateY(-Math.PI / 2);   // form-x -> lokal z (dybde), ekstrudering -> lokal -x
  g.translate(x1, 0, 0);
  return g;
}
function lathePart(prof, phi0) {
  const pts = prof.map(([d, y]) => new THREE.Vector2(G.R0 + d, y));
  pts.push(pts[0].clone());
  return new THREE.LatheGeometry(pts, 14, phi0, Math.PI / 2);
}

function roundedRectShape(hx, hz, r) {
  const s = new THREE.Shape();
  s.moveTo(-hx + r, -hz);
  s.lineTo(hx - r, -hz); s.absarc(hx - r, -hz + r, r, -Math.PI / 2, 0, false);
  s.lineTo(hx, hz - r); s.absarc(hx - r, hz - r, r, 0, Math.PI / 2, false);
  s.lineTo(-hx + r, hz); s.absarc(-hx + r, hz - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-hx, -hz + r); s.absarc(-hx + r, -hz + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

function pitchTexture(renderer) {
  const S = 16, W = G.PL * S, H = G.PW * S;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const n = 15;
  for (let i = 0; i < n; i++) { x.fillStyle = i % 2 ? '#2f6650' : '#2a5c47'; x.fillRect(i * W / n, 0, W / n + 1, H); }
  // blød skygge langs kanterne
  const gl = x.createLinearGradient(0, 0, 0, H);
  gl.addColorStop(0, 'rgba(5,20,15,.28)'); gl.addColorStop(.12, 'rgba(5,20,15,0)'); gl.addColorStop(.88, 'rgba(5,20,15,0)'); gl.addColorStop(1, 'rgba(5,20,15,.28)');
  x.fillStyle = gl; x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(255,255,255,.92)'; x.fillStyle = 'rgba(255,255,255,.92)'; x.lineWidth = 0.14 * S; x.lineJoin = 'miter';
  const m = (v) => v * S;
  x.strokeRect(m(0.1), m(0.1), W - m(0.2), H - m(0.2));
  x.beginPath(); x.moveTo(W / 2, 0); x.lineTo(W / 2, H); x.stroke();
  x.beginPath(); x.arc(W / 2, H / 2, m(9.15), 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.arc(W / 2, H / 2, m(0.3), 0, Math.PI * 2); x.fill();
  for (const sd of [-1, 1]) {
    const gx = sd < 0 ? 0 : W;
    const dir = -sd;
    x.strokeRect(sd < 0 ? m(0.1) : W - m(16.5), H / 2 - m(20.16), m(16.4), m(40.32));
    x.strokeRect(sd < 0 ? m(0.1) : W - m(5.5), H / 2 - m(9.16), m(5.4), m(18.32));
    const px = sd < 0 ? m(11) : W - m(11);
    x.beginPath(); x.arc(px, H / 2, m(0.3), 0, Math.PI * 2); x.fill();
    x.beginPath();
    const a = Math.acos((16.5 - 11) / 9.15);
    if (sd < 0) x.arc(px, H / 2, m(9.15), -a, a); else x.arc(px, H / 2, m(9.15), Math.PI - a, Math.PI + a);
    x.stroke();
  }
  for (const [cx, cy, a0] of [[0, 0, 0], [W, 0, Math.PI / 2], [W, H, Math.PI], [0, H, Math.PI * 1.5]]) {
    x.beginPath(); x.arc(cx, cy, m(1), a0, a0 + Math.PI / 2); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return t;
}
function radialShadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 20, 128, 128, 128);
  g.addColorStop(0, 'rgba(11,27,58,.34)'); g.addColorStop(.55, 'rgba(11,27,58,.14)'); g.addColorStop(1, 'rgba(11,27,58,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
function floodTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = '#e9eef8'; x.fillRect(0, 0, 256, 160);
  for (let r = 0; r < 4; r++) for (let q = 0; q < 6; q++) {
    const g = x.createRadialGradient(22 + q * 42, 22 + r * 38, 1, 22 + q * 42, 22 + r * 38, 17);
    g.addColorStop(0, '#fff'); g.addColorStop(1, '#cdd9ee');
    x.fillStyle = g; x.beginPath(); x.arc(22 + q * 42, 22 + r * 38, 16, 0, Math.PI * 2); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- selve stadionet ----------
export function buildStadium(renderer) {
  const root = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: PAL.concrete, roughness: 0.95, metalness: 0, flatShading: true, side: THREE.DoubleSide });
  const seatGeo = seatGeometry();
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // underlag: plads, grønt område og bane
  const slabHx = G.CX + G.R0 + G.BACK + 9, slabHz = G.CZ + G.R0 + G.BACK + 9, slabR = G.R0 + G.BACK + 9;
  const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRectShape(slabHx, slabHz, slabR), { depth: 2.4, bevelEnabled: false, curveSegments: 18 }),
    new THREE.MeshStandardMaterial({ color: 0xdcd7ca, roughness: 1 }));
  slab.rotation.x = Math.PI / 2; slab.position.y = 0; // topflade ved y=0 (ekstruderes nedad)
  root.add(slab);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(slabHx * 2 + 90, slabHz * 2 + 90), new THREE.MeshBasicMaterial({ map: radialShadowTexture(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -2.6; root.add(shadow);

  const inner = new THREE.Mesh(new THREE.ShapeGeometry(roundedRectShape(G.CX + G.R0, G.CZ + G.R0, G.R0), 16), new THREE.MeshStandardMaterial({ color: PAL.grass, roughness: 1 }));
  inner.rotation.x = -Math.PI / 2; inner.position.y = 0.03; root.add(inner);
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(G.PL, G.PW), new THREE.MeshStandardMaterial({ map: pitchTexture(renderer), roughness: 1 }));
  pitch.rotation.x = -Math.PI / 2; pitch.position.y = 0.06; root.add(pitch);

  // reklamebander og mål
  const boardMat = new THREE.MeshStandardMaterial({ color: PAL.ink, roughness: 0.6 });
  const boardTop = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.6 });
  for (const sz of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(G.PL + 12, 0.9, 0.2), boardMat); b.position.set(0, 0.45, sz * (G.PW / 2 + 3)); root.add(b);
    const t = new THREE.Mesh(new THREE.BoxGeometry(G.PL + 12, 0.06, 0.26), boardTop); t.position.set(0, 0.92, sz * (G.PW / 2 + 3)); root.add(t);
  }
  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, G.PW + 6), boardMat); b.position.set(sx * (G.PL / 2 + 4), 0.45, 0); root.add(b);
    const goal = new THREE.Group();
    const wm = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const post = new THREE.BoxGeometry(0.12, 2.44, 0.12);
    for (const z of [-3.66, 3.66]) { const p = new THREE.Mesh(post, wm); p.position.set(0, 1.22, z); goal.add(p); }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 7.44), wm); bar.position.set(0, 2.44, 0); goal.add(bar);
    const net = new THREE.Mesh(new THREE.BoxGeometry(2, 2.44, 7.32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, depthWrite: false }));
    net.position.set(sx * 1, 1.22, 0); goal.add(net);
    goal.position.set(sx * G.PL / 2, 0.06, 0);
    root.add(goal);
  }

  const zones = [], loges = [], pickables = [];
  const counters = [0, 0];

  const overlayFree = new THREE.MeshBasicMaterial({ color: PAL.signal, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  const overlaySold = new THREE.MeshBasicMaterial({ color: 0x8b909a, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });

  function makeSeatMesh(recs, scale, vip) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true, emissive: PAL.signal, emissiveIntensity: 0 });
    const mesh = new THREE.InstancedMesh(seatGeo, mat, recs.length);
    const info = { tier: new Uint8Array(recs.length), row: new Uint8Array(recs.length), seat: new Uint16Array(recs.length), block: new Uint16Array(recs.length), sold: new Uint8Array(recs.length), shade: new Uint8Array(recs.length), vip: !!vip };
    let avail = 0;
    recs.forEach((r, i) => {
      dummy.position.set(r.x, r.y, r.z); dummy.rotation.set(0, r.ry, 0); dummy.scale.set(scale, scale, scale); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      info.tier[i] = r.tier; info.row[i] = r.row; info.seat[i] = r.k; info.block[i] = r.block; info.sold[i] = r.sold ? 1 : 0;
      info.shade[i] = Math.floor(h01(r.block, r.row, r.k, 77 + (vip ? 1 : 0)) * 3);
      mesh.setColorAt(i, col.set(r.sold ? (vip ? PAL.vipSoldShades : PAL.soldShades)[info.shade[i]] : (vip ? PAL.vipFree : PAL.free)));
      if (!r.sold) avail++;
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere(); mesh.computeBoundingBox();
    mesh.userData = { info };
    return { mesh, info, avail };
  }

  ZONES.forEach((def, zi) => {
    const z = { ...def, index: zi, group: new THREE.Group(), concrete: [], overlays: [], loge: null };
    root.add(z.group);
    const recs = [];
    const blockNos = [[], []];
    for (let t = 0; t < 2; t++) for (let b = 0; b < def.blocks; b++) { counters[t]++; blockNos[t].push((t + 1) * 100 + counters[t]); }

    if (def.type === 'long' || def.type === 'end') {
      const isLong = def.type === 'long';
      const L = isLong ? G.CX : G.CZ;
      z.group.position.set(isLong ? 0 : def.side * (G.CX + G.R0), 0, isLong ? def.side * (G.CZ + G.R0) : 0);
      z.group.rotation.y = isLong ? (def.side > 0 ? 0 : Math.PI) : (def.side > 0 ? Math.PI / 2 : -Math.PI / 2);
      z.group.updateMatrixWorld(true);
      const segs = isLong
        ? [[-L, -G.LOGE_HALF, false], [-G.LOGE_HALF, G.LOGE_HALF, true], [G.LOGE_HALF, L, false]]
        : [[-L, L, false]];
      for (const [a, b, cav] of segs) {
        const m = new THREE.Mesh(extrudeSegment(profile(cav), a, b), concreteMat);
        z.group.add(m); z.concrete.push(m);
      }
      // sæder
      const margin = 1.5, gap = 1.6, nb = def.blocks;
      const bw = (2 * L - 2 * margin - (nb - 1) * gap) / nb;
      const v = new THREE.Vector3();
      for (let t = 0; t < 2; t++) {
        const rows = t === 0 ? G.LN : G.UN;
        for (let r = 0; r < rows; r++) {
          const d = (t === 0 ? 0 : G.UF) + r * G.RUN + G.RUN * 0.55;
          const y = t === 0 ? ly(r) : uy(r);
          for (let b = 0; b < nb; b++) {
            const n = Math.floor(bw / G.SP);
            for (let k = 0; k < n; k++) {
              const xl = -L + margin + b * (bw + gap) + (bw - n * G.SP) / 2 + (k + 0.5) * G.SP;
              v.set(xl, y, d).applyMatrix4(z.group.matrixWorld);
              recs.push({ x: v.x, y: v.y, z: v.z, ry: z.group.rotation.y + Math.PI, tier: t, row: r + 1, k: k + 1, block: blockNos[t][b], sold: isSold(zi, t, blockNos[t][b], r, k, def.p) });
            }
          }
        }
      }
      // midtpunkt og "indad" retning
      const mid = new THREE.Vector3(0, 7.5, 10).applyMatrix4(z.group.matrixWorld);
      z.center = mid;
      z.inward = isLong ? new THREE.Vector3(0, 0, -def.side) : new THREE.Vector3(-def.side, 0, 0);
      z.tangent = isLong ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      z.panMax = (isLong ? G.CX : G.CZ) - 14;
      if (isLong) buildLoge(z, def.side);
    } else {
      const phi0 = def.sx > 0 ? (def.sz > 0 ? 0 : Math.PI / 2) : (def.sz < 0 ? Math.PI : Math.PI * 1.5);
      z.group.position.set(def.sx * G.CX, 0, def.sz * G.CZ);
      const m = new THREE.Mesh(lathePart(profile(false), phi0), concreteMat);
      z.group.add(m); z.concrete.push(m);
      const margin = 1.2, gap = 1.6, nb = def.blocks;
      for (let t = 0; t < 2; t++) {
        const rows = t === 0 ? G.LN : G.UN;
        for (let r = 0; r < rows; r++) {
          const d = (t === 0 ? 0 : G.UF) + r * G.RUN + G.RUN * 0.55;
          const y = t === 0 ? ly(r) : uy(r);
          const R = G.R0 + d, arc = R * Math.PI / 2;
          const bl = (arc - 2 * margin - (nb - 1) * gap) / nb;
          const n = Math.floor(bl / G.SP);
          for (let b = 0; b < nb; b++) for (let k = 0; k < n; k++) {
            const s = margin + b * (bl + gap) + (bl - n * G.SP) / 2 + (k + 0.5) * G.SP;
            const phi = phi0 + s / R;
            recs.push({ x: def.sx * G.CX + R * Math.sin(phi), y, z: def.sz * G.CZ + R * Math.cos(phi), ry: phi + Math.PI, tier: t, row: r + 1, k: k + 1, block: blockNos[t][b], sold: isSold(zi, t, blockNos[t][b], r, k, def.p) });
          }
        }
      }
      const pm = phi0 + Math.PI / 4, Rm = G.R0 + 10;
      z.center = new THREE.Vector3(def.sx * G.CX + Rm * Math.sin(pm), 7.5, def.sz * G.CZ + Rm * Math.cos(pm));
      z.inward = new THREE.Vector3(-Math.sin(pm), 0, -Math.cos(pm));
      z.tangent = new THREE.Vector3(Math.cos(pm), 0, -Math.sin(pm));
      z.panMax = 0;
    }

    const sm = makeSeatMesh(recs, 1, false);
    z.seats = sm.mesh; z.info = sm.info; z.avail = sm.avail; z.total = recs.length;
    root.add(z.seats);
    z.soldOut = z.avail === 0;
    z.minPrice = def.base;
    z.price = (tier) => def.base + (tier === 0 ? 60 : 0);
    for (const c of z.concrete) {
      const o = new THREE.Mesh(c.geometry, z.soldOut ? overlaySold : overlayFree);
      o.visible = false; o.renderOrder = 2; c.parent.add(o); z.overlays.push(o);
    }
    z.concrete.forEach((c) => { c.userData.zone = z; pickables.push(c); });
    zones.push(z);
  });

  function buildLoge(z, side) {
    const g = z.group;
    const { LD, YF, YC, LOGE_HALF: LH, LOGE_W: LW, LOGE_DEPTH: LDp } = G;
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xd4ecff, transparent: true, opacity: 0.3, roughness: 0.08, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false });
    const frameMat = new THREE.MeshStandardMaterial({ color: PAL.ink, roughness: 0.5 });
    const n = (LH * 2) / LW;
    for (let i = 0; i < n; i++) {
      const xc = -LH + LW * (i + 0.5);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(LW - 0.2, YC - YF - 0.6), glassMat);
      pane.position.set(xc, (YC + YF + 0.6) / 2 - 0.0, LD + 0.1); pane.renderOrder = 3; g.add(pane);
    }
    for (let i = 0; i <= n; i++) {
      const mull = new THREE.Mesh(new THREE.BoxGeometry(0.16, YC - YF, 0.16), frameMat); mull.position.set(-LH + LW * i, (YC + YF) / 2, LD + 0.1); g.add(mull);
      const div = new THREE.Mesh(new THREE.BoxGeometry(0.1, YC - YF - 0.05, LDp - 0.1), new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.8 }));
      div.position.set(-LH + LW * i, (YC + YF) / 2, LD + LDp / 2 + 0.05); g.add(div);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(LH * 2, 0.22, 0.2), frameMat); rail.position.set(0, YC - 0.1, LD + 0.1); g.add(rail);
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(LH * 2, 0.6, 0.2), frameMat); kerb.position.set(0, YF + 0.3, LD + 0.1); g.add(kerb);
    // indvendigt: gulv, bagvæg, lysende loft
    const floor1 = new THREE.Mesh(new THREE.PlaneGeometry(LH * 2, 2.8), new THREE.MeshStandardMaterial({ color: 0x4a6399, roughness: 0.7 }));
    floor1.rotation.x = -Math.PI / 2; floor1.position.set(0, YF + 0.02, LD + 1.4); g.add(floor1);
    const floor2 = new THREE.Mesh(new THREE.PlaneGeometry(LH * 2, LDp - 2.8), new THREE.MeshStandardMaterial({ color: 0x3d5588, roughness: 0.7 }));
    floor2.rotation.x = -Math.PI / 2; floor2.position.set(0, YF + 0.52, LD + 2.8 + (LDp - 2.8) / 2); g.add(floor2);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(LH * 2, YC - YF - 0.5), new THREE.MeshStandardMaterial({ color: 0x2a3d6e, roughness: 0.8, side: THREE.DoubleSide }));
    back.position.set(0, (YC + YF + 0.5) / 2, LD + LDp - 0.03); g.add(back);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(LH * 2, LDp), new THREE.MeshBasicMaterial({ color: 0xfff0cc, side: THREE.DoubleSide }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(0, YC - 0.03, LD + LDp / 2); g.add(ceil);

    // VIP-sæder: 2 rækker pr. loge, 9 pr. række
    const recs = [], v = new THREE.Vector3(); g.updateMatrixWorld(true);
    const per = 9, sp = 0.8;
    for (let r = 0; r < 2; r++) {
      const d = LD + (r === 0 ? 1.5 : 4.3), y = r === 0 ? YF : YF + 0.5;
      for (let b = 0; b < n; b++) for (let k = 0; k < per; k++) {
        const xl = -LH + LW * b + (LW - per * sp) / 2 + (k + 0.5) * sp;
        v.set(xl, y, d).applyMatrix4(g.matrixWorld);
        recs.push({ x: v.x, y: v.y, z: v.z, ry: g.rotation.y + Math.PI, tier: 0, row: r + 1, k: k + 1, block: b + 1, sold: h01(zi_of(z), 9, b, r * 20 + k) < 0.42 });
      }
    }
    const sm = makeSeatMesh(recs, 1.35, true);
    root.add(sm.mesh);
    const centerW = new THREE.Vector3(0, 8.6, LD + 2.5).applyMatrix4(g.matrixWorld);
    const loge = { side, name: 'VIP-loge', zone: z, group: g, seats: sm.mesh, info: sm.info, avail: sm.avail, center: centerW, inward: new THREE.Vector3(0, 0, -side), tangent: new THREE.Vector3(1, 0, 0), blocks: n, blockW: LW };
    loge.concrete = z.concrete;
    z.loge = loge; loges.push(loge);
  }
  function zi_of(z) { return z.index + 20; }

  // lysmaster
  const masts = [];
  const headTex = floodTexture();
  const headMat = new THREE.MeshBasicMaterial({ map: headTex });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.6 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const dist = G.R0 + G.BACK + 9;
    const px = sx * G.CX + sx * dist * Math.SQRT1_2, pz = sz * G.CZ + sz * dist * Math.SQRT1_2;
    const mast = new THREE.Group(); mast.position.set(px, 0, pz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.8, 44, 6), poleMat); pole.position.y = 22; mast.add(pole);
    const head = new THREE.Group(); head.position.y = 45;
    const back = new THREE.Mesh(new THREE.BoxGeometry(10, 6.4, 0.6), new THREE.MeshStandardMaterial({ color: PAL.ink, roughness: 0.6 })); head.add(back);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 5.8), headMat); face.position.z = 0.32; head.add(face);
    mast.add(head); root.add(mast); masts.push(mast);
    root.updateMatrixWorld(true);
    head.lookAt(0, 20, 0); // vend mod banen
  }

  // lys
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd8d2c2, 1.25);
  const sun = new THREE.DirectionalLight(0xfff6e6, 1.9); sun.position.set(-70, 120, 90);
  root.add(hemi, sun);

  return { root, zones, loges, pickables, setHover, masts };

  function setHover(zone, on) {
    zone.overlays.forEach((o) => { o.visible = on; });
    zone.seats.material.emissiveIntensity = on && !zone.soldOut ? 0.38 : 0;
  }
}
export { h01 };
