// What each boss wears. Parts hang on the Croupier's head (skull about 0.86 wide, eyes at x 0.36, y 0.16, z 0.62).
import * as T from 'three';
export interface BossLook { group: T.Group; update(t: number, away: boolean): void }
const metal = (c: string) => new T.MeshStandardMaterial({ color: c, metalness: 0.75, roughness: 0.28 });
const flat = (c: string) => new T.MeshStandardMaterial({ color: c, roughness: 0.6 });
export function bossLook(id: string, ink: string): BossLook {
  const g = new T.Group(); let update: BossLook['update'] = () => {};
  const add = (geo: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) => { const q = new T.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = true; g.add(q); return q; };
  const ring = (x: number, r: number, m: T.Material) => add(new T.TorusGeometry(r, 0.035, 10, 40), m, x, 0.16, 0.92);
  if (id === 'veil') {
    const m = new T.MeshStandardMaterial({ color: ink, transparent: true, opacity: 0.82, side: T.DoubleSide, depthWrite: false }), geo = new T.PlaneGeometry(1.75, 1.1, 20, 14), v = add(geo, m, 0, -0.62, 1.22), base = (geo.attributes.position as T.BufferAttribute).clone();
    update = t => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = base.getX(i), y = base.getY(i); p.setZ(i, -0.35 * x * x + 0.05 * Math.sin(t * 0.003 + x * 4 + y * 3) * (0.6 - y)); } p.needsUpdate = true; v.rotation.x = 0.08; };
  }
  if (id === 'auditor') { const m = metal('#d8d8d8'); ring(-0.36, 0.27, m); ring(0.36, 0.27, m); add(new T.CylinderGeometry(0.03, 0.03, 0.2), m, 0, 0.18, 0.95).rotation.z = Math.PI / 2; add(new T.CapsuleGeometry(0.05, 0.5, 4, 10), flat('#c9342f'), 0.98, 0.25, 0.1).rotation.set(0.5, 0, 0.2); }
  if (id === 'hawk') {
    const b = add(new T.ConeGeometry(0.22, 0.75, 20), flat('#d8892f'), 0, -0.14, 1.05); b.rotation.x = Math.PI / 2 + 0.5;
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const f = add(new T.ConeGeometry(0.1, 0.8, 8), flat(i % 2 ? '#6a4320' : '#a8692e'), s * (0.75 + i * 0.07), 0.6 - i * 0.22, 0.2 - i * 0.06); f.rotation.z = -s * (0.7 + i * 0.22); f.scale.z = 0.35; }
  }
  if (id === 'metronome') { const p = new T.Group(); p.position.set(0, 1.55, 0.5); g.add(p); const rod = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 1.3), metal('#e8c46a')); rod.position.y = 0.6; const bob = new T.Mesh(new T.SphereGeometry(0.15, 20, 14), metal(ink)); bob.position.y = 0.95; p.add(rod, bob); update = t => { p.rotation.z = 0.75 * Math.sin(t * 0.0048); }; }
  if (id === 'magpie') { for (let i = 0; i < 8; i++) { const f = add(new T.ConeGeometry(0.1, 1.1, 8), flat(['#101418', '#f0f0f0', '#1e8f8a'][i % 3]), (i < 4 ? -1.15 : 1.15) + (i < 4 ? -0.05 : 0.05) * (i % 4), 0.5 + (i % 4) * 0.22, 0.25); f.rotation.z = (i < 4 ? 1 : -1) * (1.25 - (i % 4) * 0.25); f.scale.z = 0.3; } const jewel = add(new T.OctahedronGeometry(0.15), metal('#7ff0ff'), 0, 1.0, 0.82); update = t => { jewel.rotation.y = t * 0.002; }; }
  if (id === 'whisper') { const m = flat('#26131c'), w = add(new T.CylinderGeometry(0.8, 0.72, 0.5, 40, 1, true, -1.2, 2.4), m, 0, -0.55, 0.13); (w.material as T.MeshStandardMaterial).side = T.DoubleSide; for (let i = 0; i < 5; i++) add(new T.BoxGeometry(0.03, 0.3, 0.03), flat(ink), -0.3 + i * 0.15, -0.55, 0.91 - Math.abs(i - 2) * 0.03); }
  if (id === 'juggler') { const balls = ['#ff5da2', '#ffc94a', '#45e0c8'].map(c => add(new T.SphereGeometry(0.2, 24, 18), flat(c))); update = t => balls.forEach((b, i) => { const a = t * 0.0024 + i * 2.1; b.position.set(1.7 * Math.sin(a), 0.5 + 1.25 * Math.abs(Math.cos(a * 0.5 + i)), 0.4); }); }
  if (id === 'collector') { const m = metal('#e8b54a'); ring(0.36, 0.29, m); const ch = add(new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(0.65, 0.16, 0.85), new T.Vector3(0.95, -0.4, 0.6), new T.Vector3(0.8, -1, 0.5)]), 20, 0.02, 6), m); ch.castShadow = false; for (let i = 0; i < 5; i++) add(new T.CylinderGeometry(0.06, 0.02, 0.5, 8), metal('#8d8d8d'), -0.6 + i * 0.3, 1.1, 0.78).rotation.z = (2 - i) * 0.12; }
  if (id === 'bouncer') { const m = new T.MeshStandardMaterial({ color: '#08090a', roughness: 0.08, metalness: 0.4 }); for (const s of [-1, 1]) { const l = add(new T.BoxGeometry(0.6, 0.34, 0.08), m, s * 0.36, 0.2, 0.93); l.rotation.y = s * 0.15; } add(new T.BoxGeometry(0.2, 0.06, 0.06), m, 0, 0.28, 0.97); add(new T.SphereGeometry(0.1, 12, 10), flat('#f0e9d8'), -0.9, -0.1, 0.15); update = (_t, away) => { g.children.slice(0, 2).forEach(l => { l.position.y += ((away ? -0.02 : 0.2) - l.position.y) * 0.1; }); }; }
  return { group: g, update };
}
