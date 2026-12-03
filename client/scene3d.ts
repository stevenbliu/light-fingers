// 3D stage. Three.js draws the world; the inherited 2D canvas stays on top for labels, so screen layout is shared.
import * as T from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Scene, W, H, CW, CH, ROW, BY, BK, boardX, SEAT, art, ease, rr, text, still } from './scene.ts';
import type { Quality } from './settings.ts';
import { Props } from './props.ts';
import { SUITS } from '../engine/content.ts';
import { SLEEVE, BOARD, boss } from '../engine/powers.ts';
import { bossLook, type BossLook } from './bosslook.ts';
import type { Card, View } from '../engine/types.ts';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), UP = V(0, 1, 0);
const back = (u: number) => { const c = 1.9; u = Math.min(1, Math.max(0, u)); return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2; };
/** Lit material whose dark tones turn into engraved lines. */
function engraved(color: string, o: { rough?: number; metal?: number; dens?: number } = {}) {
  const m = new T.MeshStandardMaterial({ color, roughness: o.rough ?? 0.75, metalness: o.metal ?? 0 }), dens = (o.dens ?? 34).toFixed(1);
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOb = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb;').replace('#include <opaque_fragment>', `
      { float l = dot(outgoingLight, vec3(.3,.6,.1)); float w = vOb.y + .12*sin(vOb.x*5.) + .08*vOb.z; float f = w*${dens}; float e = fwidth(f)+.001;
        float k = abs(fract(f)-.5)*2.; float t = clamp(.95-l*1.5,.12,.85); float ln = mix(smoothstep(t-e, t+e, k), 1.-t, smoothstep(.5,1.4,e)); outgoingLight *= mix(.42,1.12,ln); }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'eng' + dens;
  return m;
}
const mesh = (g: T.BufferGeometry, m: T.Material, p?: T.Object3D) => { const q = new T.Mesh(g, m); q.castShadow = q.receiveShadow = true; p?.add(q); return q; };
function bone(m: T.Mesh, a: T.Vector3, b: T.Vector3) { const d = b.clone().sub(a), l = d.length() || 0.001; m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.divideScalar(l)); m.scale.set(1, l, 1); }

/** Articulated hand: fingers point to -z, palm faces down. */
class Hand {
  root = new T.Group(); fingers: T.Group[][] = []; upper: T.Mesh; lower: T.Mesh; cuff: T.Mesh; at = V(); curl = 0.4; yaw = 0;
  constructor(scene: T.Scene, skin: T.Material, cloth: T.Material, cuff: T.Material, k = 1) {
    const palm = mesh(new T.SphereGeometry(0.3, 18, 14), skin, this.root); palm.scale.set(1, 0.42, 1.05);
    for (let f = 0; f < 5; f++) {
      const th = f === 4, j: T.Group[] = []; let p: T.Object3D = this.root;
      for (let s = 0; s < (th ? 2 : 3); s++) {
        const g = new T.Group(), L = th ? 0.17 : [0.23, 0.18, 0.13][s], r = 0.072 - s * 0.009;
        if (s === 0) { g.position.set(th ? -0.24 : -0.2 + f * 0.135, 0.02, th ? -0.02 : -0.25 + Math.abs(f - 1.4) * 0.03); g.rotation.y = th ? 0.85 : (1.5 - f) * 0.1; } else g.position.z = -(th ? 0.17 : [0.23, 0.18][s - 1]);
        const c = mesh(new T.CapsuleGeometry(r, L, 4, 9), skin, g); c.rotation.x = Math.PI / 2; c.position.z = -L / 2; p.add(g); j.push(g); p = g;
      }
      this.fingers.push(j);
    }
    this.root.scale.setScalar(k); this.cuff = mesh(new T.CylinderGeometry(0.2 * k, 0.24 * k, 1, 20), cuff); this.lower = mesh(new T.CylinderGeometry(0.22 * k, 0.32 * k, 1, 18), cloth); this.upper = mesh(new T.CylinderGeometry(0.34 * k, 0.42 * k, 1, 18), cloth);
    scene.add(this.root, this.cuff, this.lower, this.upper);
  }
  show(v: boolean) { for (const o of [this.root, this.cuff, this.lower, this.upper]) o.visible = v; }
  pose(shoulder: T.Vector3, bend: T.Vector3) {
    const wrist = this.at.clone(); this.root.position.copy(this.at); this.root.rotation.set(0.15, this.yaw, 0, 'YXZ');
    this.fingers.forEach((j, f) => j.forEach((g, s) => { g.rotation.x = -(this.curl * (s ? 0.85 : 0.55) + (f === 4 ? 0.1 : 0.03 * f)); }));
    wrist.addScaledVector(V(Math.sin(this.yaw), 0.12, Math.cos(this.yaw)), 0.3 * this.root.scale.x);
    const mid = wrist.clone().lerp(shoulder, 0.5).add(bend); bone(this.cuff, wrist, wrist.clone().lerp(mid, 0.2)); bone(this.lower, mid, wrist.clone().lerp(mid, 0.12)); bone(this.upper, shoulder, mid);
  }
}
const texs = new Map<HTMLCanvasElement, T.Texture>();
function tex(c: Card | null) { const cv = art(c); let t = texs.get(cv); if (!t) { t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; texs.set(cv, t); } return t; }
class CardMesh {
  g = new T.Group(); f: T.Mesh; b: T.Mesh; bend = { value: 0 }; flip = 0; target = 0; delay = 0; face: Card | null = null; inner = new T.Group(); fm: T.MeshStandardMaterial;
  constructor(w: number, h: number) {
    const geo = new T.PlaneGeometry(w, h, 12, 16);
    const mk = (sign: string) => { const m = new T.MeshStandardMaterial({ map: tex(null), roughness: 0.48, alphaTest: 0.4 }); m.onBeforeCompile = s => { s.uniforms.uB = this.bend; s.vertexShader = 'uniform float uB;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position; transformed.z += ${sign} * uB * (position.x*position.x*.55 + position.y*position.y*.28);`); }; m.customProgramCacheKey = () => 'card' + sign; return m; };
    this.fm = mk('1.'); this.f = mesh(geo, this.fm, this.inner); this.b = mesh(geo, mk('-1.'), this.inner); this.b.rotation.y = Math.PI; this.f.position.z = 0.008; this.b.position.z = -0.008;
    const lay = new T.Group(); lay.rotation.x = -Math.PI / 2; lay.add(this.inner); this.g.add(lay);
  }
  setFace(c: Card | null) { if (!c || c === this.face) return; this.face = c; const m = this.fm; m.map = tex(c); m.metalness = c.fx === 'gilt' ? 0.35 : 0; m.roughness = c.fx ? 0.3 : 0.48; m.emissive.set(c.fx === 'gilt' ? '#3a2200' : c.fx === 'echo' ? '#06382f' : c.fx === 'curse' ? '#34062f' : '#000'); }
  /** Re-read the card art (after the suit colours change). */
  refresh() { const c = this.face; if (c) { this.face = null; this.setFace(c); } }
  update(dt: number) { if (this.delay > 0) this.delay -= dt; else this.flip += (this.target - this.flip) * (1 - 0.84 ** dt); const k = Math.sin(Math.PI * Math.min(1, Math.max(0, this.flip))); this.inner.rotation.y = Math.PI * (1 - this.flip); this.inner.position.z = 0.03 + k * 0.75; this.bend.value += (k * 0.5 - this.bend.value) * 0.25; }
  free() { this.f.geometry.dispose(); this.fm.dispose(); (this.b.material as T.Material).dispose(); }
}
const CHIPS = 220, TRAY_TILT = 0.15;
export class Scene3D extends Scene {
  private gl: T.WebGLRenderer; private s3 = new T.Scene(); private cam = new T.PerspectiveCamera(22, W / H, 1, 70); private comp: EffectComposer; private bloom: UnrealBloomPass; private ray = new T.Raycaster();
  private deck: CardMesh[] = []; private cw = 1; private ch = 1.4; private deal: Hand[] = []; private crew: Hand[] = []; private head = new T.Group(); private body = new T.Group(); private eyes: T.Group[] = []; private lids: T.Mesh[][] = []; private brows: T.Mesh[] = []; private iris: T.MeshStandardMaterial[] = []; private mouth = new T.Group(); private look = V(0, 0, 1);
  private spot = new T.SpotLight('#ffe2ac', 165, 26, 0.72, 0.55, 1.7); private gazeL = new T.SpotLight('#ff4d60', 0, 24, 0.2, 0.6, 1.2); private coneM!: T.ShaderMaterial; private coneMesh!: T.Mesh; private cloth!: T.Mesh; private smoke: T.Sprite[] = []; private dust!: T.Points;
  private chipM!: T.InstancedMesh; private chip = Array.from({ length: CHIPS }, () => ({ p: V(0, -9, 0), v: V(), r: V(), w: V(), on: false, rest: 0 })); private chipN = 0; private fl: { m: CardMesh; a: T.Vector3; b: T.Vector3; t: number }[] = [];
  private rims: T.PointLight[] = []; private look3: BossLook | null = null; private bossId: string | null = null; private suit!: T.MeshStandardMaterial;
  private props!: Props; private evN = -1; private rif: T.Mesh[] = []; private clothP!: T.BufferAttribute; private mood = 0; private recoil = 0; private blink = 2; private slow = 16; private level = 0; private lastT = 0; private prev = ''; private gw = 0; private lidV = [0.3, 0.3]; private phaseT = 0; private slK = 0;
  private brd: CardMesh[] = []; private tray: { g: T.Group; face: T.Mesh<T.PlaneGeometry>; tex: T.CanvasTexture; k: number } | null = null; private palmCard!: CardMesh; private palmFly!: CardMesh; palmInfo = { u: -1, fly: false, fx: 0, fy: 0, fz: 0, slot: true, sx: 0, sz: 0, curl: 0, hx: 0, hy: 0, hz: 0 }; private tl = { n: -1, t: 0, ms: 1, kind: '', at: -1 };
  constructor(cv: HTMLCanvasElement) {
    super(cv); const glc = document.createElement('canvas'); glc.id = 'gl'; glc.style.cssText = 'position:absolute;inset:0;width:1280px;height:720px;pointer-events:none';
    this.gl = new T.WebGLRenderer({ canvas: glc, antialias: false, powerPreference: 'high-performance' }); cv.before(glc);
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = T.PCFShadowMap; this.gl.toneMapping = T.ACESFilmicToneMapping; this.gl.toneMappingExposure = 1.4;
    this.s3.background = new T.Color('#050b09'); this.s3.fog = new T.Fog('#050b09', 22, 38); this.cam.position.set(0, 12.9, 15.2); this.cam.lookAt(0, 0.35, -1.5); this.cam.updateMatrixWorld(true);
    const a = this.px(W / 2 - CW / 2, ROW), b = this.px(W / 2 + CW / 2, ROW), c = this.px(W / 2, ROW - CH / 2), d = this.px(W / 2, ROW + CH / 2); this.cw = a.distanceTo(b); this.ch = c.distanceTo(d);
    this.comp = new EffectComposer(this.gl, new T.WebGLRenderTarget(16, 16, { type: T.HalfFloatType, samples: 4 })); this.comp.addPass(new RenderPass(this.s3, this.cam)); this.bloom = new UnrealBloomPass(new T.Vector2(640, 360), 0.32, 0.5, 1.15); this.comp.addPass(this.bloom); this.comp.addPass(new OutputPass());
    this.build(); this.props = new Props(this.s3, (x, y, h) => this.px(x, y, h), engraved, this.head.position, (p, n, u) => this.toss(p, n, u)); if (new URLSearchParams(location.search).get('q') === 'low') { this.lower(); this.lower(); this.lower(); }
  }
  /** Screen layout point to a world point on a horizontal plane. */
  private px(x: number, y: number, h = 0) { this.ray.setFromCamera(new T.Vector2(x / W * 2 - 1, 1 - y / H * 2), this.cam); const o = this.ray.ray; return o.origin.clone().addScaledVector(o.direction, (h - o.origin.y) / o.direction.y); }
  private pz(x: number, y: number, z: number) { this.ray.setFromCamera(new T.Vector2(x / W * 2 - 1, 1 - y / H * 2), this.cam); const o = this.ray.ray; return o.origin.clone().addScaledVector(o.direction, (z - o.origin.z) / o.direction.z); }
  private build() {
    const s = this.s3; s.add(new T.HemisphereLight('#8fc7b2', '#0a1511', 0.65)); const sp = this.spot; sp.position.set(0, 11, 2.5); sp.target.position.set(0, 0, -1.2); sp.castShadow = true; sp.shadow.mapSize.set(2048, 2048); sp.shadow.bias = -0.0004; sp.shadow.radius = 5; s.add(sp, sp.target);
    const rim = new T.PointLight('#2fe0b8', 26, 12); rim.position.set(-5, 4, -6); const rim2 = new T.PointLight('#ff9a4d', 22, 12); rim2.position.set(5, 4, -6); s.add(rim, rim2); this.rims = [rim, rim2]; const key = new T.PointLight('#ffd9a0', 22, 14); key.position.set(0, 4.2, -2.6); s.add(key);
    const fc = document.createElement('canvas'); fc.width = fc.height = 1024; const c = fc.getContext('2d')!; c.fillStyle = '#135742'; c.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 16500; i++) { c.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,.09)' : 'rgba(170,255,215,.05)'; c.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 1 + Math.random() * 3); }
    c.strokeStyle = 'rgba(232,200,120,.5)'; c.lineWidth = 2; for (let l = 0; l < 7; l++) { c.beginPath(); for (let i = 0; i <= 720; i++) { const q = i / 720 * Math.PI * 2, r = 440 - l * 5 + 13 * Math.cos(q * 48 + l); c.lineTo(512 + r * Math.cos(q), 512 + r * Math.sin(q)); } c.stroke(); }
    const ft = new T.CanvasTexture(fc); ft.colorSpace = T.SRGBColorSpace; ft.anisotropy = 8; const mid = this.px(W / 2, 400), rx = this.px(W / 2 + 640, 400).x * 1.02, rz = this.px(W / 2, 660).z - mid.z + 0.4;
    const felt = mesh(new T.CircleGeometry(1, 96), new T.MeshStandardMaterial({ map: ft, roughness: 0.95 }), s); felt.rotation.x = -Math.PI / 2; felt.scale.set(rx, rz, 1); felt.position.set(0, -0.02, mid.z); felt.castShadow = false;
    const rimM = mesh(new T.TorusGeometry(1, 0.045, 14, 120), engraved('#5a2b18', { rough: 0.35, dens: 60 }), s); rimM.rotation.x = Math.PI / 2; rimM.scale.set(rx, rz, 5); rimM.position.set(0, -0.08, mid.z);
    const inlay = mesh(new T.TorusGeometry(0.972, 0.006, 8, 120), new T.MeshStandardMaterial({ color: '#e8b54a', metalness: 0.7, roughness: 0.3 }), s); inlay.rotation.x = Math.PI / 2; inlay.scale.set(rx, rz, 3); inlay.position.set(0, 0, mid.z);
    const wall = mesh(new T.PlaneGeometry(50, 26), engraved('#16342a', { dens: 3 }), s); wall.position.set(0, 5, -11); const floor = mesh(new T.PlaneGeometry(60, 40), new T.MeshStandardMaterial({ color: '#08130f' }), s); floor.rotation.x = -Math.PI / 2; floor.position.y = -3;
    for (const x of [-7.5, 7.5]) { const cur = mesh(new T.CylinderGeometry(2.6, 2.9, 18, 90, 1, true), engraved('#5b1524', { dens: 5 }), s); const p = cur.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const q = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.07 * Math.sin(q * 15); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } cur.geometry.computeVertexNormals(); cur.position.set(x, 4, -9); }
    // croupier
    const skin = engraved('#dcd2b4', { dens: 20 }), cloth = engraved('#1d2f3a', { dens: 15 }), white = engraved('#f1ecd9', { dens: 26 }), dark = engraved('#12191a', { dens: 22, rough: 0.5 }), hair = engraved('#2a1a12', { dens: 40 }), red = engraved('#b4233f', { dens: 30, rough: 0.4 }), gold = new T.MeshStandardMaterial({ color: '#e8b54a', metalness: 0.7, roughness: 0.3 });
    const hz = mid.z - rz - 0.45, hp = this.pz(W / 2, 84, hz), k = this.pz(W / 2 + 74, 84, hz).distanceTo(hp); this.head.position.copy(hp); this.head.scale.setScalar(k * 0.98); this.body.position.copy(hp); this.body.scale.setScalar(k); s.add(this.head, this.body);
    const sk = mesh(new T.SphereGeometry(1, 40, 32), skin, this.head); sk.scale.set(0.86, 1.02, 0.82); const jaw = mesh(new T.SphereGeometry(0.62, 30, 22), skin, this.head); jaw.position.set(0, -0.55, 0.14); jaw.scale.set(1, 0.8, 0.9);
    const nose = mesh(new T.CapsuleGeometry(0.13, 0.28, 6, 14), skin, this.head); nose.position.set(0, -0.12, 0.86); nose.rotation.x = -0.35;
    for (const x of [-1, 1]) {
      const ear = mesh(new T.SphereGeometry(0.19, 16, 12), skin, this.head); ear.position.set(0.86 * x, -0.05, 0); ear.scale.z = 0.5; const ck = mesh(new T.SphereGeometry(0.2, 14, 12), engraved('#d9a88c', { dens: 20 }), this.head); ck.position.set(0.42 * x, -0.3, 0.6);
      const g = new T.Group(); g.position.set(0.36 * x, 0.16, 0.62); this.head.add(g); const ball = new T.Group(); g.add(ball); mesh(new T.SphereGeometry(0.25, 26, 20), new T.MeshStandardMaterial({ color: '#f6f1e0', roughness: 0.18 }), ball);
      const im = new T.MeshStandardMaterial({ color: '#ffc94a', emissive: '#ffc94a', emissiveIntensity: 0.45, roughness: 0.2 }); const ir = mesh(new T.SphereGeometry(0.135, 20, 14), im, ball); ir.position.z = 0.15; const pu = mesh(new T.SphereGeometry(0.075, 14, 12), new T.MeshBasicMaterial({ color: '#050505' }), ball); pu.position.z = 0.235; this.iris.push(im); this.eyes.push(ball);
      const up = mesh(new T.SphereGeometry(0.285, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2), skin, g), lo = mesh(new T.SphereGeometry(0.28, 26, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin, g); this.lids.push([up, lo]);
      const br = mesh(new T.CapsuleGeometry(0.065, 0.36, 6, 10), hair, this.head); br.rotation.z = Math.PI / 2; br.position.set(0.36 * x, 0.52, 0.86); this.brows.push(br);
      mesh(new T.TubeGeometry(new T.CatmullRomCurve3([V(0, -0.4, 0.93), V(0.22 * x, -0.42, 0.93), V(0.5 * x, -0.45, 0.76), V(0.72 * x, -0.3, 0.6), V(0.7 * x, -0.16, 0.58)]), 24, 0.065, 10), hair, this.head);
    }
    this.head.add(this.mouth); this.mouth.position.set(0, -0.6, 0.68); mesh(new T.CapsuleGeometry(0.045, 0.22, 5, 10), engraved('#7c2a2a'), this.mouth).rotation.z = Math.PI / 2;
    const brim = mesh(new T.CylinderGeometry(1.12, 1.16, 0.07, 48), dark, this.head); brim.position.y = 0.76; const hat = mesh(new T.CylinderGeometry(0.82, 0.74, 0.9, 40), dark, this.head); hat.position.y = 1.2; const band = mesh(new T.CylinderGeometry(0.765, 0.755, 0.17, 40), red, this.head); band.position.y = 0.88;
    const torso = mesh(new T.LatheGeometry([[0.3, -0.75], [0.55, -0.95], [1.5, -1.15], [1.95, -1.6], [1.75, -3]].map(q => new T.Vector2(q[0], q[1])), 48), cloth, this.body); torso.scale.z = 0.5; (torso.material as T.Material).side = T.DoubleSide; const shirt = mesh(new T.SphereGeometry(0.62, 24, 20), white, this.body); shirt.position.set(0, -1.6, 0.42); shirt.scale.set(0.8, 1.3, 0.8); for (const x of [-1, 1]) { const w = mesh(new T.ConeGeometry(0.2, 0.42, 4), red, this.body); w.rotation.z = Math.PI / 2 * x; w.position.set(0.2 * x, -0.98, 0.82); } const kn = mesh(new T.SphereGeometry(0.1, 12, 10), gold, this.body); kn.position.set(0, -0.98, 0.86);
    this.suit = cloth; for (let i = 0; i < 2; i++) this.deal.push(new Hand(s, white, cloth, gold, 0.95));
    for (let i = 0; i < 4; i++) { const h = new Hand(s, engraved('#e3c3a0', { dens: 24 }), engraved(SEAT[i], { dens: 16 }), white, 0.9); h.show(false); this.crew.push(h); }
    const cg = new T.PlaneGeometry(1, 1, 48, 20), cm = engraved('#2b4453', { dens: 46 }); cm.side = T.DoubleSide; this.cloth = mesh(cg, cm, s); this.cloth.rotation.x = -Math.PI / 2; this.clothP = cg.attributes.position as T.BufferAttribute; this.cloth.visible = false; const trim = mesh(new T.CylinderGeometry(0.2, 0.2, 1, 20, 1, true), gold, this.cloth); trim.name = 'trim'; trim.visible = false;
    for (let i = 0; i < 22; i++) this.rif.push(mesh(new T.BoxGeometry(this.cw * 0.62, 0.016, this.ch * 0.5), new T.MeshStandardMaterial({ map: tex(null), roughness: 0.5 }), s));
    s.add(this.gazeL, this.gazeL.target); this.coneM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { c: { value: new T.Color() }, a: { value: 0 }, t: { value: 0 } }, vertexShader: 'varying float y; varying vec3 n, v; void main(){ y=uv.y; vec4 p=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-p.xyz); gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform vec3 c; uniform float a,t; varying float y; varying vec3 n,v; void main(){ float e=pow(abs(dot(n,v)),1.6); gl_FragColor=vec4(c, a*e*(.25+.75*y)*(.9+.1*sin(y*30.-t*4.))); }' });
    this.coneMesh = new T.Mesh(new T.CylinderGeometry(0.1, 1, 1, 48, 1, true), this.coneM); s.add(this.coneMesh);
    const sc = document.createElement('canvas'); sc.width = sc.height = 128; const q = sc.getContext('2d')!, gr = q.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(190,220,205,.5)'); gr.addColorStop(1, 'rgba(190,220,205,0)'); q.fillStyle = gr; q.fillRect(0, 0, 128, 128); const st = new T.CanvasTexture(sc);
    for (let i = 0; i < 16; i++) { const m = new T.Sprite(new T.SpriteMaterial({ map: st, transparent: true, opacity: 0.06, depthWrite: false })); m.position.set((Math.random() - 0.5) * 16, 2 + Math.random() * 4, -6 + Math.random() * 7); m.scale.setScalar(3 + Math.random() * 4); this.smoke.push(m); s.add(m); }
    const dp = new Float32Array(900); for (let i = 0; i < 900; i += 3) { dp[i] = (Math.random() - 0.5) * 14; dp[i + 1] = Math.random() * 6; dp[i + 2] = -5 + Math.random() * 9; } const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(dp, 3)); this.dust = new T.Points(dg, new T.PointsMaterial({ color: '#ffe9b8', size: 0.025, transparent: true, opacity: 0.5, depthWrite: false })); s.add(this.dust);
    this.chipM = new T.InstancedMesh(new T.CylinderGeometry(0.19, 0.19, 0.06, 26), new T.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }), CHIPS); this.chipM.castShadow = true; this.chipM.frustumCulled = false; const cols = ['#ffc94a', '#e0335a', '#1fbf9f', '#f1ecd9']; for (let i = 0; i < CHIPS; i++) this.chipM.setColorAt(i, new T.Color(cols[i % 4])); s.add(this.chipM);
    for (let i = 0; i < 5; i++) { const m = new CardMesh(this.cw * BK, this.ch * BK); m.g.visible = false; this.brd.push(m); s.add(m.g); }
    this.palmCard = new CardMesh(this.cw * 0.5, this.ch * 0.5); this.palmCard.g.visible = false; s.add(this.palmCard.g); this.palmFly = new CardMesh(this.cw, this.ch); this.palmFly.g.visible = false; s.add(this.palmFly.g);
  }
  /** Automatic step-down: bloom, then shadows, then resolution. */
  /** 0 full, 1 no bloom, 2 no shadows, 3 also 60% resolution. Auto starts at 0 and steps down when frames run slow. */
  private apply(n: number) { this.level = n; this.bloom.enabled = n < 1; this.spot.castShadow = n < 2; this.gw = 0; }
  private lower() { this.apply(this.level + 1); }
  private auto = true;
  override setQuality(q: Quality) { this.auto = q === 'auto'; this.apply({ auto: Math.min(this.level, 0), high: 0, medium: 1, low: 3 }[q]); this.slow = 16; }
  override refreshCards() { for (const m of [...this.deck, ...this.brd, this.palmCard]) m?.refresh(); }
  override set(v: View) {
    const ph = v.phase, old = this.prev; super.set(v); this.prev = ph;
    while (this.deck.length < v.slots.length) { const m = new CardMesh(this.cw, this.ch); this.deck.push(m); this.s3.add(m.g); }
    this.deck.forEach((m, i) => { const s = v.slots[i]; m.g.visible = !!s && !s.taken; if (!s) { m.flip = m.target = 0; m.face = null; return; } m.fm.color.set((ph === 'reveal' || ph === 'showdown') && s.his === false ? '#6f6f6f' : '#ffffff'); const f = s.face ?? (v.peek?.slot === i ? v.peek.card : null); m.setFace(f); const tg = f ? 1 : 0; if (tg !== m.target) { m.target = tg; m.delay = ph === 'live' ? 0 : i * 7; } });
    this.dressUp(v.boss ?? null);
    const bOn = (ph === 'live' || ph === 'showdown') && v.board.length > 0;
    this.brd.forEach((m, i) => { m.g.visible = bOn; if (!bOn) { m.flip = m.target = 0; return; } const c = v.board[i] ?? null; m.setFace(c); const tg = c ? 1 : 0; if (tg !== m.target) { m.target = tg; m.delay = ph === 'live' ? i * 5 : 0; } });
    if (v.tell && v.tell.n !== this.tl.n) this.tl = { n: v.tell.n, t: performance.now(), ms: v.tell.ms, kind: v.tell.kind, at: v.tell.at }; else if (!v.tell) this.tl.t = 0;
    if (ph !== old) { this.phaseT = performance.now(); if (ph !== 'live' && !(old === 'bar' && ph === 'reveal')) this.props.clear(); }
    // vices that work all round show again at the owner's seat when the round goes live (cigar, parrot and a peeling mustache have their own moments)
    if (ph === 'live' && old === 'shuffle') v.seats.forEach((q, i) => { if (q.vice && ['whiskey', 'friend', 'espresso', 'shades', 'steak', 'mustache'].includes(q.vice)) { const id = q.vice; setTimeout(() => { if (this.v?.phase === 'live') this.props.play(id, i, this.seatX(i), false); }, 250 + i * 450); } });
    const last = v.ev.at(-1)?.n ?? 0; if (this.evN < 0 || last < this.evN) this.evN = last;
    for (const e of v.ev) if (e.n > this.evN) { this.evN = e.n; if (e.t === 'mg' && e.s) this.props.play(e.s, e.seat, this.seatX(e.seat), true); else if (e.t === 'trick' && e.s) { if (v.seats[e.seat]?.mg || this.props.list.some(p => p.seat === e.seat && p.id === e.s && p.hold)) this.props.stop(e.seat); else if (e.v === undefined) this.props.play(e.s, e.seat, this.seatX(e.seat), false); } else if (e.t === 'pull' && e.seat === v.you) this.props.pull(e.v ?? 0); else if (e.t === 'reach') this.props.stop(e.seat); else if (e.t === 'order' && e.s) this.props.play(e.s, e.seat, this.seatX(e.seat), false); else if (e.t === 'puff') this.props.play('cigar', e.seat, this.seatX(e.seat), false); else if (e.t === 'squawk') this.props.play('parrot', e.seat, this.seatX(e.seat), false); else if (e.t === 'peel') this.props.play('mustache', e.seat, this.seatX(e.seat), false); }
  }
  private dressUp(id: string | null) {
    if (id === this.bossId) return; this.bossId = id; if (this.look3) { this.head.remove(this.look3.group); this.look3.group.traverse(o => { if (o instanceof T.Mesh) { o.geometry.dispose(); (o.material as T.Material).dispose(); } }); this.look3 = null; }
    const b = boss(id); this.rims[0].color.set(b ? b.ink : '#2fe0b8'); this.rims[1].color.set(b ? b.ink : '#ff9a4d'); this.rims.forEach(r => { r.intensity = b ? 48 : 24; }); this.suit.color.set(b ? b.ink : '#1d2f3a').multiplyScalar(b ? 0.35 : 1);
    if (b) { this.look3 = bossLook(b.id, b.ink); this.head.add(this.look3.group); }
  }
  /** The minigame lives on a brass-rimmed baize tray propped on the felt in front of you. */
  override mgAttach(cv: HTMLCanvasElement) {
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    const a = this.px(340, 670), b = this.px(940, 670), w = a.distanceTo(b), h = w * 150 / 620, g = new T.Group();
    const face = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.55, roughness: 0.9 })); face.receiveShadow = true; g.add(face);
    const brass = new T.MeshStandardMaterial({ color: '#e8b54a', metalness: 0.7, roughness: 0.3 }), wood = engraved('#5a2b18', { rough: 0.35, dens: 60 });
    mesh(new T.BoxGeometry(w + 0.22, h + 0.22, 0.08), wood, g).position.z = -0.05; for (const y of [-1, 1]) { const r = mesh(new T.CylinderGeometry(0.035, 0.035, w + 0.22, 12), brass, g); r.rotation.z = Math.PI / 2; r.position.set(0, y * (h / 2 + 0.11), 0.01); }
    const tilt = TRAY_TILT; g.rotation.x = -Math.PI / 2 + tilt; g.position.copy(this.px(640, 670)).add(V(0, Math.sin(tilt) * h / 2 + 0.06, 0)); g.visible = false; this.s3.add(g);
    this.tray = { g, face, tex, k: 0 }; return true;
  }
  override mgHit(x: number, y: number) {
    const tr = this.tray; if (!tr || !tr.g.visible) return null; this.ray.setFromCamera(new T.Vector2(x / W * 2 - 1, 1 - y / H * 2), this.cam);
    const hit = this.ray.intersectObject(tr.face, false)[0]; return hit?.uv ? { u: hit.uv.x, v: 1 - hit.uv.y } : null;
  }
  /** Screen-layout point of a spot on the tray (for tests and hints). */
  mgScreen(u: number, v: number) { const tr = this.tray!, p = tr.face.geometry.parameters as { width: number; height: number }; tr.g.updateMatrixWorld(true); const q = tr.face.localToWorld(V((u - 0.5) * p.width, (0.5 - v) * p.height, 0)).project(this.cam); return { x: (q.x + 1) * W / 2, y: (1 - q.y) * H / 2 }; }
  private stepTray(t: number, dt: number) {
    const tr = this.tray; if (!tr) return; const on = !!this.v?.mg && this.v.phase === 'live'; tr.k += ((on ? 1 : 0) - tr.k) * (1 - 0.8 ** dt); if (!on && tr.k < 0.02) tr.k = 0;
    tr.g.visible = tr.k > 0.01; if (!tr.g.visible) return; tr.tex.needsUpdate = true; const k = still ? Math.min(1, tr.k * 1.2) : back(tr.k); tr.g.scale.setScalar(Math.max(0.001, k)); tr.g.position.y = 0.06 + Math.sin(TRAY_TILT) * tr.face.geometry.parameters.height / 2 + (1 - tr.k) * 0.6 + (still ? 0 : 0.01 * Math.sin(t * 0.003));
  }
  override hit(c: string, k: number) { super.hit(c, k); this.recoil = Math.min(1, k / 16); }
  override fly(slot: number, seat: number, card: Card | null) { const m = new CardMesh(this.cw, this.ch); m.setFace(card); m.target = card ? 1 : 0; this.s3.add(m.g); this.fl.push({ m, a: this.px(this.slotX(slot), ROW), b: this.px(this.seatX(seat), 520, 0.2), t: performance.now() }); this.toss(this.px(this.slotX(slot), ROW), 6, 2.5); }
  override burst(x: number, y: number, _c: string, n: number, up = 5) { if (!still) this.toss(this.px(x, y), n, up * 0.55); }
  override chips(n: number) { if (still) return; for (let i = 0; i < n * 4; i++) setTimeout(() => this.toss(V((Math.random() - 0.5) * 9, 5 + Math.random() * 2, -1.5 + Math.random() * 2), 1, -0.5), i * 16); }
  private toss(p: T.Vector3, n: number, up: number) { for (let i = 0; i < n; i++) { const c = this.chip[this.chipN++ % CHIPS]; c.on = true; c.rest = 0; c.p.copy(p); c.p.y += 0.2; c.v.set((Math.random() - 0.5) * 3, up * (0.6 + Math.random() * 0.6), (Math.random() - 0.5) * 3); c.w.set(Math.random() * 9, Math.random() * 4, Math.random() * 9); } }
  private stepChips(d: number) {
    const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), one = V(1, 1, 1), keep = this.v?.phase === 'showdown';
    this.chip.forEach((c, i) => {
      if (c.on) {
        c.v.y -= 11 * d; c.p.addScaledVector(c.v, d); c.r.addScaledVector(c.w, d); const on = (c.p.x / 8) ** 2 + ((c.p.z + 0.3) / 4.4) ** 2 < 1;
        if (on && c.p.y < 0.04 && c.p.y > -0.6) { c.p.y = 0.04; c.v.y = Math.abs(c.v.y) > 0.7 ? -c.v.y * 0.42 : 0; c.v.x *= 0.82; c.v.z *= 0.82; c.w.multiplyScalar(0.6); c.r.x += (Math.round(c.r.x / Math.PI) * Math.PI - c.r.x) * 0.25; c.r.z += (Math.round(c.r.z / Math.PI) * Math.PI - c.r.z) * 0.25; c.rest += d; if (!keep && c.rest > 1.2) c.p.y = -0.7; }
        if (c.p.y < -3) { c.on = false; c.p.y = -9; }
      }
      m.compose(c.p, q.setFromEuler(e.setFromVector3(c.r)), one); this.chipM.setMatrixAt(i, m);
    }); this.chipM.instanceMatrix.needsUpdate = true;
  }
  override frame(t: number) {
    const raw = t - this.lastT; this.lastT = t; const dt = Math.max(0.01, Math.min(50, raw) / 16.7), d = dt / 60, cv = this.cv;
    if (!document.hidden && raw < 250) { this.slow = this.slow * 0.98 + raw * 0.02; if (this.auto && this.slow > 30 && this.level < 3 && t > 6000) { this.lower(); this.slow = 16; } }
    if (cv.width !== this.gw) { this.gw = cv.width; const s = this.level > 2 ? 0.6 : 1; this.gl.setSize(cv.width * s, cv.height * s, false); this.comp.setSize(cv.width * s, cv.height * s); }
    this.shake *= 0.86 ** dt; this.flash *= 0.9 ** dt; this.dark *= 0.985 ** dt; this.recoil *= 0.93 ** dt;
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake; this.cam.clearViewOffset(); this.countStep(t); this.world(t, dt, d); if (this.shake > 0.1) this.cam.setViewOffset(W, H, -sx, -sy, W, H); this.comp.render(d);
    const c = this.c, k = cv.width / W; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.setTransform(k, 0, 0, k, sx * k, sy * k);
    const g = c.createRadialGradient(W / 2, 330, 330, W / 2, 360, 800); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.6)'); c.fillStyle = g; c.fillRect(-30, -30, W + 60, H + 60);
    if (this.v) { this.labels(c, t); this.secret(c, t); this.seats(c); this.rings(c); this.flags2d(c, t); this.countFx(c, t); } this.talk(c, t);
    if (this.flash > 0.03) { c.globalAlpha = this.flash * (still ? 0.08 : 0.2); c.fillStyle = this.flashC; c.fillRect(-30, -30, W + 60, H + 60); c.globalAlpha = 1; }
  }
  private world(t: number, dt: number, d: number) {
    const v = this.v, live = v?.phase === 'live', g = v?.gaze, lure = live && g!.kind === 'lure', away = live && g!.kind === 'away', looking = live && g!.kind === 'look', heat = v?.heat ?? 0, tg = this.target();
    this.spot.intensity = 165 * (1 - this.dark * 0.92) * (still ? 1 : 1 + 0.02 * Math.sin(t * 0.011) * Math.sin(t * 0.0037)); this.mood += (Math.min(1, heat / 14) - this.mood) * 0.02; this.spot.color.set('#ffe2ac').lerp(new T.Color('#ff7a5c'), this.mood * 0.6);
    if (v) {
            this.deck.forEach((m, i) => {
        const s = v.slots[i]; if (!s || s.taken) return; const p = this.pos(i, t), w = this.px(p.x, p.y), mv = Math.abs(p.y - ROW) / 62; m.update(dt); const pu = this.palmU(t, i); m.g.visible = pu < 0.22 || pu >= 0.66; let y = (pu >= 0.66 && pu < 0.86 ? 0.55 * (1 - ease((pu - 0.66) / 0.16)) + 0.06 * Math.sin(Math.min(1, Math.max(0, (pu - 0.8) / 0.06)) * Math.PI) : 0) + mv * (p.z === 2 ? 0.42 : 0.16) + (live && this.hover === i ? 0.16 : 0); m.g.rotation.y = 0;
        if (mv > 0.01) { m.g.rotation.y = (p.z === 2 ? 1 : -1) * mv * 0.22; m.bend.value = mv * 0.35; }
        if (s.face) y += this.lift3(s.face.id, t, i);
        m.g.position.set(w.x, y, w.z);
      });
    }
    if (v) { this.brd.forEach((m, i) => { if (!m.g.visible) return; m.update(dt); const c = v.board[i], w = this.px(boardX(i), v.phase === 'showdown' ? 206 : BY); let y = live && this.hover === BOARD + i ? 0.14 : 0; if (c) y += this.lift3(c.id, t, i) * 0.7; if (v.seats.some(q => q.reach?.slot === BOARD + i)) y += 0.04 * Math.sin(t * 0.03); m.g.position.set(w.x, y, w.z); }); }
    this.fl = this.fl.filter(f => { const u = (t - f.t) / 720; if (u >= 1) { this.s3.remove(f.m.g); f.m.free(); return false; } f.m.update(dt); f.m.g.position.lerpVectors(f.a, f.b, ease(u)); f.m.g.position.y += Math.sin(Math.max(0, u) * Math.PI) * 1.8; f.m.g.rotation.y = u * Math.PI * 2; f.m.g.scale.setScalar(1 - u * 0.4); return true; });
    // face
    const tw = live ? (tg.y > 400 ? this.px(tg.x, 560, 0.6) : this.px(tg.x, ROW)) : this.sw ? this.px((this.slotX(this.sw.a) + this.slotX(this.sw.b)) / 2, ROW) : V(Math.sin(t * 0.0004) * 2, 0.5, 2); this.look.lerp(tw, 1 - (looking ? 0.8 : 0.88) ** dt);
    const hp = this.head.position, dx = this.look.x - hp.x, dz = this.look.z - hp.z, dy = this.look.y - hp.y, yaw = Math.atan2(dx, dz), pitch = -Math.atan2(dy, Math.hypot(dx, dz));
    this.head.rotation.y += (yaw * (lure ? 0.75 : 0.6) - this.head.rotation.y) * Math.min(1, 0.1 * dt); this.head.rotation.x += (Math.max(-0.2, pitch * 0.45 - 0.15 - this.recoil * 0.5) - this.head.rotation.x) * Math.min(1, 0.1 * dt); this.head.rotation.z = (away ? 0.1 : 0.03) * Math.sin(t * (away ? 0.005 : 0.0012)); this.body.rotation.y = this.head.rotation.y * 0.25; this.body.scale.y = this.body.scale.x * (1 + 0.012 * Math.sin(t * 0.0018));
    const ry = yaw - this.head.rotation.y, rp = pitch - this.head.rotation.x, tell = lure ? Math.sin(t * 0.045) * (Math.sin(t * 0.006) > 0.1 ? 0.28 : 0.03) : 0;
    this.blink -= d; if (this.blink < -0.13) this.blink = 1.5 + Math.random() * 3.5; const open = this.blink < 0 ? 0 : away || lure ? 1.15 : looking ? 0.6 - this.mood * 0.12 : 0.8, ic = live ? (looking ? '#ff3348' : g!.kind === 'moving' ? '#e9e4d0' : '#2fe6c4') : '#ffb52e';
    this.eyes.forEach((e, i) => { e.rotation.set(T.MathUtils.clamp(rp, -0.4, 0.45), T.MathUtils.clamp(ry + tell, -0.6, 0.6), 0, 'YXZ'); this.iris[i].color.set(ic); this.iris[i].emissive.set(ic); this.lidV[i] += (open - this.lidV[i]) * Math.min(1, 0.35 * dt); const o = this.lidV[i]; this.lids[i][0].rotation.x = 0.1 - o * 1.1; this.lids[i][1].rotation.x = -0.05 + o * 0.6; const x = i ? 1 : -1, b = this.brows[i]; b.position.y += ((away || lure ? 0.66 : looking ? 0.48 : 0.55) - b.position.y) * 0.2; b.rotation.z = Math.PI / 2 + x * (away || lure ? -0.2 : 0.12 + this.mood * 0.4 + (looking ? 0.2 : 0)); });
    const talk = t - this.lineT < 1500 && this.line ? Math.abs(Math.sin(t * 0.02)) : 0; this.mouth.scale.set(1 - talk * 0.2, 1 + talk * 3 + (away ? 1.5 : 0), 1);
    this.look3?.update(t, !!away);
    // his hands
    const s = this.sw, u = s ? (t - s.t) / s.ms : 2, on = !!s && u < 1, goal = [this.px(400, 212, 0.25), this.px(880, 212, 0.25)]; this.palmFly.g.visible = false; this.palmInfo.u = -1; let fast = 0.82; const curl = [0.5 + 0.1 * Math.sin(t * 0.004), 0.5 + 0.1 * Math.sin(t * 0.004 + 1)];
    goal.forEach((q, i) => { q.y += 0.05 * Math.max(0, Math.sin(t * 0.005 + i * 2)); });
    if (on && this.moving()) { const a = this.pos(s!.a, t), b = this.pos(s!.b, t), L = a.x < b.x ? [a, b] : [b, a]; const gr = Math.min(1, Math.min(u, 1 - u) / 0.1); L.forEach((p, i) => { goal[i].copy(this.px(p.x, p.y - CH / 2 + 4)); goal[i].y = 0.2 + (1 - gr) * 0.3 + Math.abs(p.y - ROW) / 62 * (p.z === 2 ? 0.42 : 0.16); }); curl[0] = curl[1] = 0.25 + gr * 0.85; fast = 0.3; }
    else if (on && s!.kind === 'sleeve') { const k = this.slK = u < 0.18 ? back(u / 0.18) : u > 0.82 ? ease((1 - u) / 0.18) : 1, a = this.px(this.slotX(s!.a) - CW / 2, ROW), b = this.px(this.slotX(s!.b) + CW / 2, ROW), right = (this.slotX(s!.a) + this.slotX(s!.b)) / 2 > W / 2, h = right ? 1 : 0, w = b.x - a.x + 0.5, end = right ? a.x - 0.35 : b.x + 0.35, st = right ? b.x + 0.35 : a.x - 0.35; this.cloth.scale.set(w, this.ch + 0.75, 1); this.cloth.position.set((a.x + b.x) / 2 + (right ? 1 : -1) * (1 - k) * 2.5, 0, a.z - (1 - k) * 2.6); goal[h].set(st + (end - st) * k, 0.4, a.z - 0.1); curl[h] = 0.35 + 0.15 * Math.sin(t * 0.02); fast = 0.6; }
    else if (on && s!.kind === 'palm') fast = this.palm(u, goal, curl, t);
    else if (on) { const x = this.slotX(s!.a), k = x > W / 2 ? 1 : 0; goal[k].copy(this.px(x + Math.sin(u * 12) * 8, ROW - 26)); goal[k].y = 0.75 - 0.5 * Math.sin(u * Math.PI); curl[k] = 0.3 + 0.9 * Math.sin(u * Math.PI); fast = 0.6; }
    else if (away) { goal.forEach((q, i) => { q.y = 1.1 + 0.1 * Math.sin(t * 0.01 + i); q.x *= 0.8; q.z -= 0.3; }); curl[0] = curl[1] = 0.05; }
    const cov = v?.phase === 'reveal' ? v.slots.flatMap((q, i) => q.covered ? [i] : []) : []; cov.slice(0, 2).forEach((q, n) => { const k = cov.length === 1 ? (this.slotX(q) > W / 2 ? 1 : 0) : n; goal[k].copy(this.px(this.slotX(q), ROW - 12)); goal[k].y = 0.24; curl[k] = 0.05; });
    // his cheating tells. Every one starts the same: a hand lifts and his shoulders roll. Then a real cheat dips into the other cuff
    // (the other wrist turns up to meet it), pauses, and slides low to its target with a card; an itch goes up to his nose instead.
    const tu = this.tl.t && live ? (t - this.tl.t) / this.tl.ms : 2; this.palmCard.g.visible = false;
    if (tu < 1) {
      const K = this.tl.kind, at = this.tl.at, x0 = K === 'cuff' ? this.slotX(at) : K === 'board' ? boardX(at) : K === 'muck' ? this.seatX(at) : this.tl.n % 2 ? 900 : 380, k = x0 > W / 2 ? 1 : 0, o = 1 - k, hs = this.head.scale.x;
      const lift = this.deal[k].at.clone(); lift.y = 0.95; lift.z += 0.25; const meet = this.px(W / 2 + (k ? -60 : 60), 205, 0.55);
      if (tu < 0.18) { goal[k].copy(lift); curl[k] = 0.4; }
      else if (K === 'itch') { const nose = hp.clone().add(V(k ? 0.16 : -0.16, -0.32, 0.95).multiplyScalar(hs)); const q = ease((tu - 0.18) / 0.3); goal[k].copy(lift.clone().lerp(nose, q)); if (q >= 1) { goal[k].x += 0.07 * Math.sin(t * 0.08); goal[k].y += 0.05 * Math.sin(t * 0.11); } curl[k] = 0.95; }
      else {
        const dest = K === 'cuff' ? this.px(x0, ROW - 6, 0.15) : K === 'board' ? this.px(x0, BY, 0.12) : this.px(x0, 492, 0.2);
        goal[o].copy(meet).add(V(k ? -0.45 : 0.45, -0.1, 0)); curl[o] = 0.5;
        if (tu < 0.44) { const q = ease((tu - 0.18) / 0.14); goal[k].copy(lift.clone().lerp(meet, q)); goal[k].y -= 0.12 * Math.sin(Math.min(1, (tu - 0.32) / 0.12) * Math.PI) * (tu > 0.32 ? 1 : 0); curl[k] = 1.05; }
        else { const q = ease((tu - 0.44) / 0.4); goal[k].copy(meet.clone().lerp(dest, q)); goal[k].y = dest.y + 0.05 + 0.25 * Math.sin(q * Math.PI); curl[k] = 0.75; if (q < 0.97) { const pc = this.palmCard.g; pc.visible = true; pc.position.copy(this.deal[k].root.position).add(V(0, -0.06, 0.12)); pc.rotation.y = this.deal[k].yaw; } }
      }
      fast = 0.42;
    }
    if (v && ['stake', 'intro', 'shop', 'capsule'].includes(v.phase)) { goal[0].set(-0.95 - 0.35 * this.rk, 1.25, -2.9); goal[1].set(0.95 + 0.35 * this.rk, 1.25, -2.9); curl[0] = curl[1] = 0.7 + 0.3 * this.rk; }
    if (this.recoil > 0.3) goal.forEach(q => { q.y = 0.1; q.z += 1.2; });
    this.cloth.visible = !!on && s!.kind === 'sleeve';
    this.deal.forEach((h, i) => { h.at.lerp(goal[i], 1 - fast ** dt); h.curl += (curl[i] - h.curl) * 0.25; h.yaw = Math.PI + (i ? -0.15 : 0.15) - h.at.x * 0.05; const k = this.body.scale.x; h.pose(this.body.position.clone().add(V((i ? 1.45 : -1.45) * k, -1.4 * k, 0.15)), V((i ? 1 : -1) * 0.75, 0.2, 0)); });
    if (this.cloth.visible) { const p = this.clothP, k = this.slK; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, 0.1 + 0.42 * Math.exp(-((y - 0.08) ** 2) * 16) + 0.035 * Math.sin(x * 26 + t * 0.004) * (0.4 - y) + 0.03 * Math.sin(x * 9 - y * 12 + t * 0.006) + (Math.abs(x) > 0.47 || y < -0.46 ? -0.07 : 0)); } p.needsUpdate = true; this.cloth.geometry.computeVertexNormals(); this.cloth.position.y = (1 - k) * 1.2; }
    this.crew.forEach((h, i) => {
      const r = v?.seats[i]?.reach, watch = live && !!v?.seats[i]?.watch; h.show(!!r || watch);
      if (!r && watch) { h.at.lerp(this.px(this.seatX(i) + 30, 452, 0.75), 1 - 0.8 ** dt); h.curl += (1.05 - h.curl) * 0.2; h.yaw = Math.PI * 0.85 + 0.04 * Math.sin(t * 0.003 + i); h.pose(this.px(this.seatX(i), 640, 0.6), V(0.2, 0.3, 0)); return; }
      if (!r) { if (v && i < v.seats.length) h.at.copy(this.px(this.seatX(i), 470, 0.4)); return; }
      const sp = this.spotAt(r.slot), a = this.px(this.seatX(i), 470), b = this.px(sp.x, r.slot === SLEEVE ? ROW + 80 : sp.y + 34 * (r.slot >= BOARD ? BK : 1)), p = 0.25 + 0.75 * ease(r.p); h.at.lerp(a.clone().lerp(b, p).add(V((r.exposed > 0.4 ? 0.05 : 0.015) * Math.sin(t * 0.05), 0.5 - 0.22 * p, 0)), 1 - 0.7 ** dt); h.curl = 0.15 + 0.9 * Math.max(0, r.p - 0.7) / 0.3; h.yaw = Math.atan2(a.x - b.x, a.z - b.z); h.pose(this.px(this.seatX(i), 640, 0.6), V(0.2, 0.2, 0));
    });
    const beam = live && g!.kind !== 'moving' ? (lure && Math.sin(t * 0.05) > 0.6 ? 0.3 : 1) : 0, cu = this.coneM.uniforms; cu.a.value += (beam * 0.16 - cu.a.value) * 0.15; cu.c.value.set(looking ? '#ff3348' : '#2fe6c4'); cu.t.value = t / 1000;
    const from = hp.clone().add(V(0, 0.35, 0.7)), to = this.look.clone(), wide = live && g!.to < 0 ? 3.6 : 1.1; bone(this.coneMesh, to, from); const len = this.coneMesh.scale.y; this.coneMesh.scale.set(wide, len, wide * (g?.to === -1 ? 0.35 : 1)); this.gazeL.position.copy(from); this.gazeL.target.position.copy(to); this.gazeL.color.copy(cu.c.value); this.gazeL.intensity = beam * 30; this.gazeL.angle = Math.min(0.7, Math.atan(wide / len));
    this.smoke.forEach((m, i) => { m.position.x += d * (0.12 + i * 0.008); if (m.position.x > 9) m.position.x = -9; m.material.rotation = t * 0.00004 * (i % 2 ? 1 : -1); m.material.opacity = 0.05 + this.mood * 0.05; }); this.dust.rotation.y = Math.sin(t * 0.00005) * 0.3; this.dust.position.y = Math.sin(t * 0.0002) * 0.2;
    this.props.frame(t, d, v?.phase === 'capsule'); if (this.props.flicker) this.spot.intensity *= 1 - this.props.flicker; if (this.props.alarm) this.spot.color.lerp(new T.Color('#ff2030'), this.props.alarm * 0.7);
    this.riffle(t, dt); this.stepChips(d); this.stepTray(t, dt);
  }
  /** 3D hop for a counted card: up fast, a little tilt toward the camera, then a gentle hover. */
  private lift3(id: number, t: number, i: number) { const a = this.beatAge(id); if (a < 0) return 0; const u = a / 520; return (u < 0.35 ? back(u / 0.35) * 0.75 : 0.14 + 0.61 * (1 - ease((u - 0.35) / 0.65))) + (still ? 0 : 0.03 * Math.sin(t * 0.004 + i)); }
  /** How far through a palm the card at slot i is (0..1), or -1. */
  private palmU(t: number, i: number) { const s = this.sw; if (!s || s.kind !== 'palm' || s.a !== i) return -1; const u = (t - s.t) / s.ms; return u >= 0 && u < 1 ? u : -1; }
  /** A palm, as only its witness sees it: his hand lies flat on the card, the card slides under his palm, the hand closes round it
   *  and carries it up into his cuff while the other hand drops a low card in its place. A plain touch never hides or moves a card. */
  private palm(u: number, goal: T.Vector3[], curl: number[], t: number) {
    const s = this.sw!, x = this.slotX(s.a), k = x > W / 2 ? 1 : 0, o = 1 - k, S = this.px(x, ROW), cuff = this.px(W / 2 + (k ? 175 : -175), 168, 1.25), f = this.palmFly, h = this.deal[k];
    const over = S.clone().add(V(0, 0.22, -0.5));
    if (u < 0.22) { const q = ease(u / 0.22); goal[k].copy(over).add(V(0, 0.35 * (1 - q), 0)); curl[k] = 0.1; }
    else if (u < 0.55) { goal[k].copy(over); goal[k].x += 0.04 * Math.sin(t * 0.02); curl[k] = u < 0.38 ? 0.1 : 0.1 + 1.05 * ease((u - 0.38) / 0.12); }
    else { const q = ease((u - 0.55) / 0.27); goal[k].copy(over.clone().lerp(cuff, q)); goal[k].y += 0.25 * Math.sin(q * Math.PI); curl[k] = 1.15; }
    if (u > 0.6) { const q = Math.min(1, (u - 0.6) / 0.22); goal[o].copy(this.px(x + (k ? -40 : 40), ROW - 10, 0.75 - 0.4 * ease(q))); curl[o] = 0.6; if (u > 0.82) goal[o].y += 0.3 * ease((u - 0.82) / 0.18); }
    const hand = h.root.position, under = hand.clone().add(V(0, -0.12, 0.12));
    if (u >= 0.22 && u < 0.82) {
      f.g.visible = true; f.update(1); let p: T.Vector3, sc: number;
      if (u < 0.4) { const q = ease((u - 0.22) / 0.18); p = S.clone().lerp(under, q); sc = 1 - 0.25 * q; f.bend.value = 0.25 * q; }
      else if (u < 0.55) { const q = ease((u - 0.4) / 0.15); p = under; sc = 0.75 - 0.15 * q; f.bend.value = 0.25 + 0.3 * q; }
      else { const q = ease((u - 0.7) / 0.12); p = under.clone().lerp(cuff, q); sc = 0.6 * (1 - q); }
      f.g.position.copy(p); f.g.rotation.set(0, h.yaw + Math.PI, 0); f.g.scale.setScalar(Math.max(0.001, sc));
    }
    const fp = f.g.position, sp = S; Object.assign(this.palmInfo, { u, fly: f.g.visible, fx: fp.x, fy: fp.y, fz: fp.z, slot: !(u >= 0.22 && u < 0.66), sx: sp.x, sz: sp.z, curl: h.curl, hx: hand.x, hy: hand.y, hz: hand.z });
    return 0.55;
  }
  private rk = 0;
  /** Idle flourish: split, riffle, bridge, square. */
  private riffle(t: number, dt: number) {
    const v = this.v, on = !!v && ['stake', 'intro', 'shop', 'capsule'].includes(v.phase), u = (t % 3200) / 3200, n = this.rif.length, split = ease(u / 0.18) * (1 - ease((u - 0.62) / 0.16)); this.rk = split;
    this.rif.forEach((m, i) => { m.visible = on; if (!on) return; const side = i % 2 ? 1 : -1, f = ease((u - 0.24 - i / n * 0.3) / 0.07), air = split * (1 - f), br = Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.62) / 0.2))); m.position.set(side * (0.62 * split * (1 - f * 0.55)), 1.05 + i * 0.018 + air * 0.35 + br * 0.3 * Math.sin(i / n * Math.PI), -2.75); m.rotation.set(0.5, side * 0.12 * split, side * (air * 0.7 + split * f * 0.1) + br * (i / n - 0.5) * 0.5); });
    void dt;
  }
  /** Screen corners of a card as it is really drawn. */
  private quad(c: CanvasRenderingContext2D, i: number, pad: number) { const m = this.deck[i]; c.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = V(a * (this.cw / 2 + pad), 0.03, b * (this.ch / 2 + pad)).applyEuler(m.g.rotation).add(m.g.position).project(this.cam); c.lineTo((q.x + 1) * W / 2, (1 - q.y) * H / 2); } c.closePath(); c.stroke(); }
  private labels(c: CanvasRenderingContext2D, t: number) {
    const v = this.v!, tl = this.tally;
    v.slots.forEach((s, i) => {
      const { x, y } = this.pos(i, t); if (s.taken) { c.strokeStyle = '#9fd0ba'; c.lineWidth = 1; c.setLineDash([4, 5]); if (this.deck[i]) this.quad(c, i, 0); c.setLineDash([]); return; }
      if (v.phase === 'reveal' && s.his && this.deck[i]) { c.strokeStyle = '#ffc94a'; c.lineWidth = 3 + Math.sin(t * 0.006); c.lineJoin = 'round'; this.quad(c, i, 0.07); }
      const win = s.face && this.counted(s.face.id); if (win || s.only || (v.phase === 'live' && this.hover === i)) { c.strokeStyle = win ? '#ffc94a' : s.only ? SEAT[v.you] : '#fff'; c.lineWidth = 2.5; c.lineJoin = 'round'; if (this.deck[i]) this.quad(c, i, 0.05); }
      if (s.only) text(c, 'only you', x, y - CH / 2 - 16, 15, SEAT[v.you]); if (s.covered) text(c, 'covered', x, y + 48, 14, '#ffc94a'); if (v.phase === 'live') text(c, String(i + 1), x, y + CH / 2 + 14, 14, '#cfe3d8');
      v.pings.filter(p => p.slot === i).forEach((p, k, ps) => { const px = x + (k - (ps.length - 1) / 2) * 27, py = y - CH / 2 + 4; c.fillStyle = SEAT[p.seat]; c.beginPath(); c.arc(px, py, 13, 0, 7); c.fill(); text(c, p.mark === 1 ? '★' : p.mark === 2 ? '✕' : SUITS[p.mark - 3], px, py + 1, 17, '#0b1411', 'center', 'Arial, sans-serif'); });
    });
    if (this.canPick()) { const hot = this.hover === SLEEVE; c.strokeStyle = hot ? '#fff' : '#c9b77b'; c.lineWidth = hot ? 3 : 1.5; c.fillStyle = 'rgba(26,41,35,.85)'; rr(c, 1140, ROW + 14, 104, 92, 14); c.fill(); c.stroke(); text(c, 'his sleeve', 1192, ROW + 60, 17, '#ffc94a'); text(c, 'hold to pick', 1192, ROW + 122, 14, '#cfe3d8'); }
    if (this.armed && v.phase === 'live') v.slots.forEach((q, i) => { if (q.taken) return; const p = this.pos(i, t); c.strokeStyle = '#ffc94a'; c.lineWidth = 2 + Math.sin(t * 0.01); rr(c, p.x - CW / 2 - 5, p.y - CH / 2 - 5, CW + 10, CH + 10, 11); c.stroke(); });
    if (v.sleeve.length) { text(c, 'up his sleeve', 1180, ROW - 78, 15, '#ffc94a'); v.sleeve.forEach((q, k) => c.drawImage(art(q), 1180 - CW / 2 + k * 14, ROW - CH / 2 + k * 10, CW, CH)); }
    const s = this.sw; if (s?.kind === 'sleeve' && t - s.t < s.ms) text(c, `his sleeve hides ${s.a + 1} and ${s.b + 1}`, (this.slotX(s.a) + this.slotX(s.b)) / 2, ROW + CH / 2 + 18, 18, '#ffc94a');
    if (v.phase === 'live' && v.gaze.kind === 'away') { c.fillStyle = '#45e0c8'; c.fillRect(W / 2 - 150, 187, 300 * Math.min(1, v.away / 4500), 5); }
    if (v.phase === 'showdown' && tl && this.cnt) { const age = (side: 0 | 1) => { const b = this.cnt!.beats.find(q => q.side === side && q.kind === 'bonus'); return b && b.at <= this.cnt!.t ? this.cnt!.t - b.at : -1; }; const ha = age(1), ca = age(0); if (v.house && ha >= 0) text(c, v.house.hand, 1110, 424, 28 * back(ha / 400), '#ffc94a'); if (v.crew && ca >= 0) text(c, v.crew.hand, 170, 424, 28 * back(ca / 400), '#7cf0dc'); }
  }
  private rings(c: CanvasRenderingContext2D) { this.v!.seats.forEach((s, i) => { if (!s.reach) return; const sp = this.spotAt(s.reach.slot), x = sp.x, ROW_ = sp.y, rad = s.reach.slot >= BOARD ? 0.65 : 1; c.lineWidth = 5; c.strokeStyle = SEAT[i]; c.beginPath(); c.arc(x, ROW_, 72 * rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * s.reach.p); c.stroke(); if (s.reach.exposed > 0.02) { c.strokeStyle = '#ff3b50'; c.beginPath(); c.arc(x, ROW_, 80 * rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, s.reach.exposed)); c.stroke(); if (i === this.v!.you) text(c, s.reach.exposed > 0.5 ? 'Let go' : 'He sees you', x, ROW_ + CH / 2 + 34, 18 + s.reach.exposed * 6, '#ff8a98'); } }); }
}
export function createScene(cv: HTMLCanvasElement): Scene { try { return new Scene3D(cv); } catch (e) { console.warn('3D unavailable, using the flat table', e); document.querySelector('#gl')?.remove(); return new Scene(cv); } }
