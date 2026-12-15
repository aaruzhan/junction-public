// Builds the labyrinth geometry and exports it as a .glb for Blender / other 3D tools.
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildSculpture } from '../src/sculpture.js';
const { group } = buildSculpture(null);
const scene = new THREE.Scene();
group.children.filter(m => m.material && m.material.transparent).forEach(m => group.remove(m)); // drop paint layers
group.traverse(o => {
  if (o.material)
    o.material = new THREE.MeshStandardMaterial({
      color: 0x8a4422,
      roughness: 0.9,
      metalness: 0.2,
      side: THREE.DoubleSide,
      name: 'weathering_steel',
    });
});
scene.add(group);
new GLTFExporter().parse(
  scene,
  buf => {
    let s = '';
    const b = new Uint8Array(buf);
    for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    window.__glb = btoa(s);
  },
  e => {
    window.__glbError = String(e);
  },
  { binary: true },
);
