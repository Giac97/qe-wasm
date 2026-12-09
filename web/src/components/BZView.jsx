import { useEffect, useRef, useState } from 'preact/hooks';
import * as THREE from 'three';
import { reciprocal, wignerSeitz, edgesOf, highSymmetryPoints, foldToBZ } from '../qe/bz.js';
import { createStage, clearGroup } from './three-setup.js';
import { ViewTools, textSprite } from './StructureView.jsx';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/**
 * First Brillouin zone with high-symmetry points, the irreducible k-points of the last run
 * (sphere volume ∝ weight) and, if given, the band-structure path.
 * Everything is in units of 2π/a: `cell` in units of a, k-points and path in 2π/a.
 */
export function BZView({ cell, ibrav, ca, klist, path }) {
  const host = useRef(null);
  const stage = useRef(null);
  const group = useRef(null);
  const [, setReady] = useState(false);

  useEffect(() => {
    const s = createStage(host.current, { near: 0.01, far: 100, rotateSpeed: 0.5, fog: false });
    group.current = new THREE.Group();
    s.scene.add(group.current);
    stage.current = s;
    setReady(true);
    return () => s.dispose();
  }, []);

  useEffect(() => {
    const s = stage.current, G = group.current;
    if (!s || !cell) return;
    clearGroup(G);
    const V = (p) => new THREE.Vector3(p[0], p[2], -p[1]);   // z up on screen

    const b = reciprocal(cell);
    const bz = wignerSeitz(b);
    // faces (translucent, faintly lit) and edges
    const tri = [];
    for (const f of bz.faces) for (let i = 1; i < f.length - 1; i++) tri.push(...[f[0], f[i], f[i + 1]].flatMap((j) => V(bz.vertices[j]).toArray()));
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
    fg.computeVertexNormals();
    G.add(new THREE.Mesh(fg, new THREE.MeshPhysicalMaterial({ color: css('--cyan'), transparent: true, opacity: 0.12, roughness: 0.2,
      clearcoat: 0.8, side: THREE.DoubleSide, depthWrite: false })));
    const eg = new THREE.BufferGeometry().setFromPoints(edgesOf(bz.faces).flatMap(([a, c]) => [V(bz.vertices[a]), V(bz.vertices[c])]));
    G.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: css('--muted'), transparent: true, opacity: 0.9 })));

    const R = Math.max(...bz.vertices.map((v) => Math.hypot(...v)));
    const sphere = new THREE.SphereGeometry(1, 24, 16);
    const m4 = new THREE.Matrix4();

    // reciprocal axes from Γ, faint
    const axes = new THREE.BufferGeometry().setFromPoints([0, 1, 2].flatMap((i) => [new THREE.Vector3(), V(b[i]).normalize().multiplyScalar(0.5 * R)]));
    G.add(new THREE.LineSegments(axes, new THREE.LineDashedMaterial({ color: css('--faint'), dashSize: 0.03 * R, gapSize: 0.02 * R, transparent: true, opacity: 0.7 })).computeLineDistances());

    // band path as a tube of instanced cylinders
    if (path?.kpts?.length > 1) {
      const pts = path.kpts.map(V);
      const segs = pts.slice(1).map((p, i) => [pts[i], p]).filter(([a, c]) => a.distanceTo(c) > 1e-6 && a.distanceTo(c) < 0.5 * R);
      const cyl = new THREE.CylinderGeometry(0.013 * R, 0.013 * R, 1, 10, 1, true);
      const mesh = new THREE.InstancedMesh(cyl, new THREE.MeshStandardMaterial({ color: css('--accent'), roughness: 0.35, emissive: css('--accent'), emissiveIntensity: 0.25 }), segs.length);
      const up = new THREE.Vector3(0, 1, 0);
      segs.forEach(([a, c], i) => {
        const d = c.clone().sub(a);
        m4.compose(a.clone().add(c).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize()), new THREE.Vector3(1, d.length(), 1));
        mesh.setMatrixAt(i, m4);
      });
      G.add(mesh);
    }

    // irreducible k-points, volume ∝ weight
    if (klist?.length) {
      const wmax = Math.max(...klist.map((k) => k.w));
      const mesh = new THREE.InstancedMesh(sphere, new THREE.MeshPhysicalMaterial({ color: css('--violet'), roughness: 0.3, clearcoat: 0.5 }), klist.length);
      klist.forEach(({ k, w }, i) => {
        const r = 0.024 * R * Math.cbrt(w / wmax) + 0.006 * R;
        // pw.x may print equivalent points outside the first zone
        mesh.setMatrixAt(i, m4.makeScale(r, r, r).setPosition(V(foldToBZ(k, b))));
      });
      G.add(mesh);
    }

    // high-symmetry points
    for (const [name, p] of Object.entries(highSymmetryPoints(ibrav, ca))) {
      const v = V(p);
      const dot = new THREE.Mesh(sphere, new THREE.MeshStandardMaterial({ color: css('--accent'), emissive: css('--accent'), emissiveIntensity: 0.4 }));
      dot.scale.setScalar(0.022 * R);
      dot.position.copy(v);
      G.add(dot);
      G.add(textSprite(name, css('--text'), v.clone().multiplyScalar(1.12).add(new THREE.Vector3(0, 0.06 * R, 0)), 0.32 * R));
    }

    s.frame([1.9 * R, 1.3 * R, 2.6 * R]);
  }, [JSON.stringify(cell), ibrav, ca, klist, path]);

  return (
    <div class="structure" ref={host}>
      <ViewTools stage={stage} name="brillouin-zone.png" />
    </div>
  );
}
