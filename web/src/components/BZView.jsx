import { useEffect, useRef } from 'preact/hooks';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { reciprocal, wignerSeitz, edgesOf, highSymmetryPoints, foldToBZ } from '../qe/bz.js';

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

function label(text, color) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.font = '600 40px ui-sans-serif, system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, 64, 34);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(0.32, 0.16, 1);
  s.renderOrder = 10;
  return s;
}

/**
 * First Brillouin zone with high-symmetry points, the irreducible k-points of the last run
 * (sphere volume ∝ weight) and, if given, the band-structure path.
 * Everything is in units of 2π/a: `cell` in units of a, k-points and path in 2π/a.
 */
export function BZView({ cell, ibrav, ca, klist, path }) {
  const host = useRef(null);
  const ctx = useRef(null);

  useEffect(() => {
    const el = host.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.5;
    controls.addEventListener('start', () => { controls.autoRotate = false; });
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2.2));
    const group = new THREE.Group();
    scene.add(group);
    const resize = () => {
      renderer.setSize(el.clientWidth, el.clientHeight, false);
      camera.aspect = el.clientWidth / Math.max(el.clientHeight, 1);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    let raf;
    const loop = () => { controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
    loop();
    ctx.current = { group, camera, controls };
    return () => { cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); el.removeChild(renderer.domElement); };
  }, []);

  useEffect(() => {
    const c = ctx.current;
    if (!c || !cell) return;
    const { group, camera, controls } = c;
    for (const o of [...group.children]) { group.remove(o); o.geometry?.dispose(); o.material?.dispose(); }
    const V = (p) => new THREE.Vector3(p[0], p[2], -p[1]);   // z up on screen

    const b = reciprocal(cell);
    const bz = wignerSeitz(b);
    // faces (translucent) and edges
    const tri = [];
    for (const f of bz.faces) for (let i = 1; i < f.length - 1; i++) tri.push(...[f[0], f[i], f[i + 1]].flatMap((j) => V(bz.vertices[j]).toArray()));
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
    group.add(new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: css('--cyan'), transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })));
    const eg = new THREE.BufferGeometry().setFromPoints(edgesOf(bz.faces).flatMap(([a, b]) => [V(bz.vertices[a]), V(bz.vertices[b])]));
    group.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: css('--muted'), transparent: true, opacity: 0.85 })));

    const R = Math.max(...bz.vertices.map((v) => Math.hypot(...v)));
    const sphere = new THREE.SphereGeometry(1, 16, 12);
    const m4 = new THREE.Matrix4();

    // band path as a tube of instanced cylinders
    if (path?.kpts?.length > 1) {
      const pts = path.kpts.map(V);
      const segs = pts.slice(1).map((p, i) => [pts[i], p]).filter(([a, b]) => a.distanceTo(b) > 1e-6 && a.distanceTo(b) < 0.5 * R);
      const cyl = new THREE.CylinderGeometry(0.012 * R, 0.012 * R, 1, 8, 1, true);
      const mesh = new THREE.InstancedMesh(cyl, new THREE.MeshStandardMaterial({ color: css('--accent') }), segs.length);
      const up = new THREE.Vector3(0, 1, 0);
      segs.forEach(([a, b], i) => {
        const d = b.clone().sub(a);
        m4.compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize()), new THREE.Vector3(1, d.length(), 1));
        mesh.setMatrixAt(i, m4);
      });
      group.add(mesh);
    }

    // irreducible k-points, volume ∝ weight
    if (klist?.length) {
      const wmax = Math.max(...klist.map((k) => k.w));
      const mesh = new THREE.InstancedMesh(sphere, new THREE.MeshStandardMaterial({ color: css('--violet') }), klist.length);
      klist.forEach(({ k, w }, i) => {
        const r = 0.024 * R * Math.cbrt(w / wmax) + 0.006 * R;
        // pw.x may print equivalent points outside the first zone
        mesh.setMatrixAt(i, m4.makeScale(r, r, r).setPosition(V(foldToBZ(k, b))));
      });
      group.add(mesh);
    }

    // high-symmetry points
    for (const [name, p] of Object.entries(highSymmetryPoints(ibrav, ca))) {
      const v = V(p);
      const dot = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: css('--accent') }));
      dot.scale.setScalar(0.022 * R);
      dot.position.copy(v);
      group.add(dot);
      const l = label(name, css('--text'));
      l.scale.multiplyScalar(R);
      l.position.copy(v.clone().multiplyScalar(1.12).add(new THREE.Vector3(0, 0.06 * R, 0)));
      group.add(l);
    }

    camera.position.set(1.9 * R, 1.3 * R, 2.6 * R);
    controls.target.set(0, 0, 0);
    controls.update();
  }, [JSON.stringify(cell), ibrav, ca, klist, path]);

  return <div class="structure" ref={host} />;
}
