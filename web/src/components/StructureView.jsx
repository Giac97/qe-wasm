import { useEffect, useRef, useState } from 'preact/hooks';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { color, radius, elementOf } from '../qe/elements.js';

function replicate(st, n) {
  const out = [];
  const [a, b, c] = st.cell;
  const r = st.periodic ? n : [1, 1, 1];
  for (let i = 0; i < r[0]; i++)
    for (let j = 0; j < r[1]; j++)
      for (let k = 0; k < r[2]; k++)
        for (const at of st.atoms)
          out.push({
            s: at.s,
            p: new THREE.Vector3(
              at.x + i * a[0] + j * b[0] + k * c[0],
              at.y + i * a[1] + j * b[1] + k * c[1],
              at.z + i * a[2] + j * b[2] + k * c[2]),
          });
  return out;
}

function bonds(atoms) {
  const out = [];
  for (let i = 0; i < atoms.length; i++)
    for (let j = i + 1; j < atoms.length; j++) {
      const d = atoms[i].p.distanceTo(atoms[j].p);
      if (d > 0.4 && d < 1.18 * (radius(atoms[i].s) + radius(atoms[j].s))) out.push([i, j]);
    }
  return out;
}

const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function StructureView({ structure, repeat = [2, 2, 2], showCell = true }) {
  const host = useRef(null);
  const ctx = useRef(null);
  const [hover, setHover] = useState(null);

  // one-time three.js setup
  useEffect(() => {
    const el = host.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 1000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.6;
    controls.addEventListener('start', () => { controls.autoRotate = false; });
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    camera.add(key);
    key.position.set(4, 6, 8);
    scene.add(camera);
    const group = new THREE.Group();
    scene.add(group);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    let raf;
    const loop = () => { controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); };
    loop();

    const ray = new THREE.Raycaster();
    const onMove = (ev) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const p = new THREE.Vector2(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(p, camera);
      const hit = ray.intersectObjects(group.children.filter((o) => o.isInstancedMesh && o.userData.atoms), false)[0];
      if (hit) {
        const a = hit.object.userData.atoms[hit.instanceId];
        setHover({ s: a.s, x: a.p.x, y: a.p.y, z: a.p.z });
      } else setHover(null);
    };
    renderer.domElement.addEventListener('pointermove', onMove);

    ctx.current = { renderer, scene, camera, controls, group, framed: null };
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  // rebuild the scene whenever the structure changes
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    const { group, camera, controls } = c;
    for (const o of [...group.children]) { group.remove(o); o.geometry?.dispose(); o.material?.dispose(); }
    if (!structure) return;

    const atoms = replicate(structure, repeat);
    const sphere = new THREE.SphereGeometry(1, 32, 20);
    const bySpecies = new Map();
    atoms.forEach((a) => { const e = elementOf(a.s); if (!bySpecies.has(e)) bySpecies.set(e, []); bySpecies.get(e).push(a); });
    const m4 = new THREE.Matrix4();
    for (const [el, list] of bySpecies) {
      const mat = new THREE.MeshStandardMaterial({ color: color(el), roughness: 0.35, metalness: 0.08 });
      const mesh = new THREE.InstancedMesh(sphere, mat, list.length);
      const r = 0.42 * radius(el) + 0.12;
      list.forEach((a, i) => mesh.setMatrixAt(i, m4.makeScale(r, r, r).setPosition(a.p)));
      mesh.userData.atoms = list;
      group.add(mesh);
    }

    const bl = bonds(atoms);
    if (bl.length) {
      const cyl = new THREE.CylinderGeometry(0.11, 0.11, 1, 12, 1, true);
      const mat = new THREE.MeshStandardMaterial({ color: cssVar('--bond') || '#9aa4b2', roughness: 0.5 });
      const mesh = new THREE.InstancedMesh(cyl, mat, bl.length);
      const up = new THREE.Vector3(0, 1, 0);
      bl.forEach(([i, j], n) => {
        const a = atoms[i].p, b = atoms[j].p;
        const mid = a.clone().add(b).multiplyScalar(0.5);
        const dir = b.clone().sub(a);
        const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
        m4.compose(mid, q, new THREE.Vector3(1, dir.length(), 1));
        mesh.setMatrixAt(n, m4);
      });
      group.add(mesh);
    }

    if (showCell && structure.periodic) {
      const [a, b, cc] = structure.cell.map((v) => new THREE.Vector3(...v));
      const o = new THREE.Vector3();
      const corners = [o, a, b, cc, a.clone().add(b), a.clone().add(cc), b.clone().add(cc), a.clone().add(b).add(cc)];
      const edges = [[0, 1], [0, 2], [0, 3], [1, 4], [1, 5], [2, 4], [2, 6], [3, 5], [3, 6], [4, 7], [5, 7], [6, 7]];
      const g = new THREE.BufferGeometry().setFromPoints(edges.flatMap(([i, j]) => [corners[i], corners[j]]));
      group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: cssVar('--accent') || '#f0a050', transparent: true, opacity: 0.8 })));
    }

    // centre and frame (only re-frame when the system changes, not for every relaxation step)
    const box = new THREE.Box3();
    atoms.forEach((a) => box.expandByPoint(a.p));
    const center = box.getCenter(new THREE.Vector3());
    group.position.copy(center).multiplyScalar(-1);
    const sig = `${structure.atoms.length}:${repeat.join('x')}:${structure.cell.flat().map((x) => x.toFixed(1)).join(',')}`;
    if (c.framed !== sig) {
      const size = box.getSize(new THREE.Vector3()).length() + 3;
      camera.position.set(size * 0.9, size * 0.6, size * 1.3);
      controls.target.set(0, 0, 0);
      controls.update();
      c.framed = sig;
    }
  }, [structure, repeat.join(','), showCell]);

  return (
    <div class="structure" ref={host}>
      {!structure && <div class="structure-empty">Structure preview appears here</div>}
      {hover && (
        <div class="structure-hover">
          <b>{hover.s}</b> {hover.x.toFixed(3)} {hover.y.toFixed(3)} {hover.z.toFixed(3)} Å
        </div>
      )}
    </div>
  );
}
