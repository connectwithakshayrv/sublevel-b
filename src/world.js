import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildMap, W, H, CELL, WALL_H, cellCenter, bfsPath, isFree } from './map.js';
import { makeWallTextures, makeFloorTextures, makeCeilingTextures, makeMetalTexture, makeBloodText, rng } from './textures.js';

export function buildWorld(scene) {
  const grid = buildMap();
  const rand = rng(20261218);

  // Fog + background
  scene.background = new THREE.Color(0x010203);
  scene.fog = new THREE.FogExp2(0x020406, 0.052);

  const wallTex = makeWallTextures();
  const floorTex = makeFloorTextures();
  const ceilTex = makeCeilingTextures();
  const metalTex = makeMetalTexture();

  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex.map, roughness: 0.96, metalness: 0.0 });
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex.map, roughness: 0.8, metalness: 0.06 });
  const ceilMat = new THREE.MeshStandardMaterial({ map: ceilTex.map, roughness: 1.0, metalness: 0.0, color: 0x8a8f94 });
  const metalMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.52, metalness: 0.72, color: 0x9aa4a1 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.5, metalness: 0.8, color: 0x333b3b });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x3a2c1e, roughness: 0.9, metalness: 0.0 });
  const clothMat = new THREE.MeshStandardMaterial({ color: 0x4a4a44, roughness: 1.0, metalness: 0.0 });
  const sheetMat = new THREE.MeshStandardMaterial({ color: 0x8d8d80, roughness: 0.95, metalness: 0.0 });

  const floorGeos = [], ceilGeos = [], wallGeos = [];
  const wallFaces = []; // {x,z,rotY} for placing decals
  const floorCells = [];

  const isFloor = (x, y) => x >= 0 && y >= 0 && x < W && y < H && grid[y][x] !== '#';

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!isFloor(x, y)) continue;
      floorCells.push([x, y]);
      const cx = (x + 0.5) * CELL, cz = (y + 0.5) * CELL;
      const fg = new THREE.PlaneGeometry(CELL, CELL); fg.rotateX(-Math.PI / 2); fg.translate(cx, 0, cz); floorGeos.push(fg);
      const cg = new THREE.PlaneGeometry(CELL, CELL); cg.rotateX(Math.PI / 2); cg.translate(cx, WALL_H, cz); ceilGeos.push(cg);
      const sides = [
        [x, y - 1, cx, y * CELL, 0],                 // north (faces +z)
        [x, y + 1, cx, (y + 1) * CELL, Math.PI],     // south (faces -z)
        [x - 1, y, x * CELL, cz, Math.PI / 2],       // west (faces +x)
        [x + 1, y, (x + 1) * CELL, cz, -Math.PI / 2] // east (faces -x)
      ];
      for (const [nx, ny, wx, wz, rotY] of sides) {
        if (isFloor(nx, ny)) continue;
        const wg = new THREE.PlaneGeometry(CELL, WALL_H);
        wg.rotateY(rotY);
        wg.translate(wx, WALL_H / 2, wz);
        wallGeos.push(wg);
        wallFaces.push({ cx: nx, cy: ny, fx: x, fy: y, wx, wz, rotY });
      }
    }
  }
  const floorMesh = new THREE.Mesh(mergeGeometries(floorGeos), floorMat);
  floorMesh.receiveShadow = true; scene.add(floorMesh);
  const ceilMesh = new THREE.Mesh(mergeGeometries(ceilGeos), ceilMat);
  scene.add(ceilMesh);
  const wallMesh = new THREE.Mesh(mergeGeometries(wallGeos), wallMat);
  wallMesh.receiveShadow = true; wallMesh.castShadow = true; scene.add(wallMesh);

  // ---------- ceiling lights & fixtures ----------
  const lights = [];
  const fixtureGeo = new THREE.BoxGeometry(1.0, 0.07, 0.28);
  const cageGeo = new THREE.BoxGeometry(1.12, 0.16, 0.36);
  let li = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (grid[y][x] !== 'L') continue;
    const { x: wx, z: wz } = cellCenter(x, y);
    const mat = new THREE.MeshStandardMaterial({ color: 0x151515, emissive: 0xff3b1c, emissiveIntensity: 1.2, roughness: 0.5 });
    const fixture = new THREE.Mesh(fixtureGeo, mat); fixture.position.set(wx, WALL_H - 0.14, wz); scene.add(fixture);
    const cage = new THREE.Mesh(cageGeo, darkMetalMat); cage.position.set(wx, WALL_H - 0.08, wz); scene.add(cage);
    const light = new THREE.PointLight(0xff4a24, 2.0, 11, 2); light.position.set(wx, WALL_H - 0.45, wz); scene.add(light);
    const dead = li === 3 || li === 7;
    lights.push({ x: wx, z: wz, light, mat, base: dead ? 0.25 : 1.7 + rand() * 1.1, dead, phase: rand() * 100, drop: 0, boost: 0, on: true });
    li++;
  }

  // ---------- props (solid: each gets an oriented-box collider) ----------
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(0.35, 0.35, 1, 12);
  const propSpecs = [];
  const addProp = (type, x, z, rotY = 0, s = 1) => propSpecs.push({ type, x, z, rotY, s });

  // helper: find wall direction of cell
  const wallDir = (x, y) => {
    if (!isFloor(x, y - 1)) return [0, -1];
    if (!isFloor(x, y + 1)) return [0, 1];
    if (!isFloor(x - 1, y)) return [-1, 0];
    if (!isFloor(x + 1, y)) return [1, 0];
    return null;
  };

  // hand-placed props for rooms (cell coords): lockers, crates, gurneys, barrels
  const placements = [
    // Reception
    ['locker', 1, 1], ['locker', 1, 2], ['crate', 7, 5], ['crate', 6, 5], ['gurney', 6, 3, 0],
    // Ward 3
    ['gurney', 12, 4, 0], ['gurney', 12, 1, 0], ['locker', 16, 4], ['locker', 16, 5], ['crate', 15, 1],
    // Records
    ['locker', 18, 1], ['locker', 18, 2], ['crate', 23, 5], ['crate', 23, 1], ['barrel', 22, 2],
    // Morgue
    ['gurney', 4, 9, 0], ['gurney', 5, 12, 0], ['gurney', 1, 9, 0], ['locker', 6, 13], ['barrel', 1, 12],
    // Generator
    ['barrel', 11, 13], ['barrel', 12, 13], ['crate', 15, 13], ['crate', 11, 11], ['locker', 15, 9],
    // Chapel
    ['crate', 18, 13], ['crate', 19, 13], ['locker', 23, 9], ['locker', 23, 10], ['gurney', 22, 12, 0], ['barrel', 23, 13],
    // Boiler
    ['barrel', 9, 21], ['barrel', 10, 21], ['barrel', 9, 20], ['crate', 15, 21], ['crate', 14, 21], ['locker', 15, 17],
    // Pump
    ['barrel', 5, 21], ['barrel', 1, 21], ['crate', 1, 20], ['locker', 5, 17],
    // Cold storage
    ['crate', 23, 21], ['crate', 22, 21], ['crate', 23, 20], ['locker', 19, 17], ['gurney', 22, 18, 0], ['barrel', 19, 21],
    // Hallway clutter (against walls, away from doors)
    ['gurney', 8, 7, Math.PI / 2], ['crate', 15, 7], ['barrel', 22, 7], ['crate', 2, 7], ['gurney', 10, 15, Math.PI / 2], ['barrel', 18, 15], ['crate', 4, 15]
  ];
  for (const [type, x, y, rot] of placements) {
    const dir = wallDir(x, y);
    const c = cellCenter(x, y);
    let px = c.x, pz = c.z, rotY = rot ?? 0;
    if (dir && (type === 'locker' || type === 'crate' || type === 'barrel' || type === 'gurney')) {
      const off = type === 'gurney' ? 0.86 : 0.85;
      px = c.x + dir[0] * off; pz = c.z + dir[1] * off;
      // Locker fronts (vents/handle) must face into the room, away from the wall.
      if (type === 'locker') rotY = Math.atan2(-dir[0], -dir[1]);
      else if (type === 'gurney') rotY = dir[0] !== 0 ? 0 : Math.PI / 2;
      else rotY = (rand() - 0.5) * 0.6;
    }
    addProp(type, px, pz, rotY, 0.9 + rand() * 0.25);
  }

  const propGroup = new THREE.Group(); scene.add(propGroup);
  const props = [];
  for (const p of propSpecs) {
    const g = new THREE.Group();
    if (p.type === 'locker') {
      const b = new THREE.Mesh(boxGeo, metalMat); b.scale.set(0.7, 2.0, 0.42); b.position.y = 1.0; g.add(b);
      const vent = new THREE.Mesh(boxGeo, darkMetalMat); vent.scale.set(0.44, 0.05, 0.02); vent.position.set(0, 1.62, 0.22); g.add(vent);
      const vent2 = vent.clone(); vent2.position.y = 1.5; g.add(vent2);
      const handle = new THREE.Mesh(boxGeo, darkMetalMat); handle.scale.set(0.05, 0.22, 0.05); handle.position.set(0.24, 1.05, 0.23); g.add(handle);
    } else if (p.type === 'crate') {
      const b = new THREE.Mesh(boxGeo, woodMat); b.scale.set(0.8, 0.72, 0.8); b.position.y = 0.36; g.add(b);
      const trim = new THREE.Mesh(boxGeo, darkMetalMat); trim.scale.set(0.84, 0.08, 0.84); trim.position.y = 0.7; g.add(trim);
    } else if (p.type === 'barrel') {
      const b = new THREE.Mesh(cylGeo, darkMetalMat); b.scale.set(1, 0.95, 1); b.position.y = 0.475; g.add(b);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.025, 6, 16), metalMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.8; g.add(ring);
    } else if (p.type === 'gurney') {
      const top = new THREE.Mesh(boxGeo, sheetMat); top.scale.set(0.86, 0.09, 1.95); top.position.y = 0.72; g.add(top);
      const frame = new THREE.Mesh(boxGeo, darkMetalMat); frame.scale.set(0.82, 0.06, 1.9); frame.position.y = 0.64; g.add(frame);
      for (const [lx, lz] of [[-0.38, -0.85], [0.38, -0.85], [-0.38, 0.85], [0.38, 0.85]]) {
        const leg = new THREE.Mesh(boxGeo, darkMetalMat); leg.scale.set(0.05, 0.62, 0.05); leg.position.set(lx, 0.31, lz); g.add(leg);
      }
      // stained sheet lump
      const lump = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), clothMat); lump.scale.set(0.9, 0.45, 1.5); lump.position.set(0.05, 0.84, 0.2); g.add(lump);
    }
    g.position.set(p.x, 0, p.z); g.rotation.y = p.rotY; g.scale.setScalar(p.s);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    propGroup.add(g);
    // Oriented-box footprint used by player/creature collision.
    const hx = p.type === 'gurney' ? 0.45 : p.type === 'locker' ? 0.37 : 0.41;
    const hz = p.type === 'gurney' ? 0.99 : p.type === 'locker' ? 0.23 : 0.41;
    props.push({ type: p.type, x: p.x, z: p.z, homeX: p.x, homeZ: p.z, rotY: p.rotY, s: p.s, group: g, hx: hx * p.s, hz: hz * p.s });
  }

  // ---------- room-specific set dressing ----------
  // Every room gets wall-mounted identity pieces merged into one vertex-coloured
  // mesh per room (single draw call), kept tight to the walls so gameplay space
  // and navigation are untouched.
  const dressMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.12 });
  const dressGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const dressClearMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.0, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide });
  const dressSets = { solid: new Map(), glow: new Map(), clear: new Map() };
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
  const tintGeo = (g, color) => {
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  const dressAdd = (set, room, g, color, x, y, z, rx = 0, ry = 0, rz = 0) => {
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _v.set(x, y, z);
    _m4.compose(_v, _q, _one); g.applyMatrix4(_m4);
    if (!dressSets[set].has(room)) dressSets[set].set(room, []);
    dressSets[set].get(room).push(tintGeo(g, color));
  };
  const dBox = (room, w, h, d, x, y, z, color, ry = 0, rx = 0, rz = 0) =>
    dressAdd('solid', room, new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  const dCyl = (room, rTop, rBot, h, seg, x, y, z, color, rx = 0, ry = 0, rz = 0) =>
    dressAdd('solid', room, new THREE.CylinderGeometry(rTop, rBot, h, seg), color, x, y, z, rx, ry, rz);
  const dCone = (room, r, h, seg, x, y, z, color) =>
    dressAdd('solid', room, new THREE.ConeGeometry(r, h, seg), color, x, y, z);
  const dTorus = (room, r, tube, x, y, z, color, rx = 0, ry = 0, rz = 0) =>
    dressAdd('solid', room, new THREE.TorusGeometry(r, tube, 6, 14), color, x, y, z, rx, ry, rz);
  const dGlow = (room, w, h, d, x, y, z, color) =>
    dressAdd('glow', room, new THREE.BoxGeometry(w, h, d), color, x, y, z);
  const dClear = (room, w, h, d, x, y, z, color, ry = 0, rz = 0) =>
    dressAdd('clear', room, new THREE.BoxGeometry(w, h, d), color, x, y, z, 0, ry, rz);

  // -- Reception: reception desk, shelf, waiting bench, hazard strip by elevator
  dBox('Reception', 0.55, 1.0, 3.0, 3.35, 0.5, 12.0, 0x3c4a48);
  dBox('Reception', 0.68, 0.08, 3.15, 3.38, 1.04, 12.0, 0x7a6a52);
  dBox('Reception', 0.04, 0.7, 2.8, 3.65, 0.55, 12.0, 0x24302f);
  dBox('Reception', 0.24, 0.06, 2.6, 3.16, 1.76, 12.0, 0x5a4632);
  for (let i = 0; i < 5; i++) {
    const cols = [0x7a3b32, 0x3e5468, 0x4e5e3e, 0x6c5a3a, 0x444444];
    dBox('Reception', 0.18, 0.34, 0.12, 3.18, 1.97, 11.0 + i * 0.4, cols[i]);
  }
  dBox('Reception', 0.5, 0.09, 2.4, 23.68, 0.46, 8.6, 0x4a3a2a);
  dBox('Reception', 0.08, 0.65, 2.4, 23.9, 0.8, 8.6, 0x4a3a2a);
  for (const lz of [7.6, 9.6]) dBox('Reception', 0.44, 0.42, 0.06, 23.68, 0.21, lz, 0x2c3234);
  for (let i = 0; i < 6; i++) dBox('Reception', 0.45, 0.012, 0.14, 11.72 + i * 0.72, 0.014, 3.9, 0xa8861f);
  dCyl('Reception', 0.14, 0.17, 0.34, 8, 22.9, 0.17, 15.8, 0x4a3a2c);
  dCone('Reception', 0.34, 0.85, 6, 22.9, 0.78, 15.8, 0x24382a);
  // desk lamp (practical): shade + warm bulb strip, plus a dim local pool of light
  dCyl('Reception', 0.05, 0.09, 0.05, 8, 3.9, 1.1, 10.9, 0x2c3234);
  dCyl('Reception', 0.015, 0.015, 0.34, 5, 3.9, 1.29, 10.9, 0x2c3234);
  dCone('Reception', 0.22, 0.24, 8, 3.9, 1.56, 10.9, 0x5a6e6a);
  dGlow('Reception', 0.12, 0.05, 0.12, 3.9, 1.42, 10.9, 0xa8f0e4);
  {
    const deskLight = new THREE.PointLight(0x8fe0d4, 1.15, 9, 2);
    deskLight.position.set(4.6, 1.9, 11.4); scene.add(deskLight);
  }

  // -- Ward 3: curtain rail + privacy curtains, IV stands, oxygen ports
  dCyl('Ward 3', 0.022, 0.022, 15.6, 6, 42.0, 2.94, 10.3, 0x8a9294, 0, 0, Math.PI / 2);
  for (const [cx, cc] of [[36.4, 0x4f6b5c], [39.6, 0x587564], [44.6, 0x476354], [48.2, 0x56705f]]) {
    dBox('Ward 3', 1.55, 1.95, 0.035, cx, 1.93, 10.3, cc);
    dBox('Ward 3', 1.55, 0.06, 0.07, cx, 2.87, 10.3, 0x3a4442);
  }
  for (const [ix, iz] of [[35.7, 12.5], [35.7, 5.4], [47.0, 12.6]]) {
    dCyl('Ward 3', 0.018, 0.018, 1.78, 5, ix, 0.93, iz, 0x9aa4a6);
    dCyl('Ward 3', 0.18, 0.2, 0.04, 8, ix, 0.02, iz, 0x4a5254);
    dCyl('Ward 3', 0.012, 0.012, 0.26, 5, ix, 1.78, iz + 0.11, 0x9aa4a6, Math.PI / 2, 0, 0);
    dBox('Ward 3', 0.12, 0.2, 0.04, ix, 1.66, iz + 0.2, 0x9fb7a6);
  }
  for (const oz of [7.2, 9.2, 11.2, 13.2]) {
    dBox('Ward 3', 0.07, 0.18, 0.28, 50.86, 1.55, oz, 0xa8b2b4);
    dBox('Ward 3', 0.09, 0.06, 0.1, 50.84, 1.55, oz, 0x4f8a6a);
  }
  dBox('Ward 3', 0.3, 0.012, 14.4, 42.0, 0.013, 10.5, 0x53625e);

  // -- Records: file shelving, binder boxes, toppled cabinet, scattered paper
  for (const sx0 of [57.6, 61.0, 64.4]) {
    dBox('Records', 0.08, 2.1, 0.36, sx0 - 0.86, 1.05, 3.3, 0x3c3026);
    dBox('Records', 0.08, 2.1, 0.36, sx0 + 0.86, 1.05, 3.3, 0x3c3026);
    for (let r = 0; r < 4; r++) {
      const sy = 0.46 + r * 0.5;
      dBox('Records', 1.78, 0.05, 0.36, sx0, sy, 3.3, 0x4a3a2c);
      for (let c = 0; c < 5; c++) {
        const cols = [0x8a7a5a, 0x5a4a3a, 0x4a5a4a, 0x6a4a3a, 0x7a7a6a];
        const bh = 0.26 + ((r * 5 + c) % 3) * 0.05;
        dBox('Records', 0.27, bh, 0.27, sx0 - 0.66 + c * 0.33, sy + 0.03 + bh / 2, 3.32, cols[(r + c) % 5]);
      }
    }
  }
  for (const sz of [7.8, 10.4]) {
    dBox('Records', 0.36, 1.9, 0.08, 54.3, 0.95, sz - 0.86, 0x3c3026);
    dBox('Records', 0.36, 1.9, 0.08, 54.3, 0.95, sz + 0.86, 0x3c3026);
    for (let r = 0; r < 3; r++) {
      const sy = 0.5 + r * 0.58;
      dBox('Records', 0.36, 0.05, 1.78, 54.3, sy, sz, 0x4a3a2c);
      for (let c = 0; c < 4; c++) dBox('Records', 0.28, 0.32, 0.3, 54.32, sy + 0.19, sz - 0.6 + c * 0.4, [0x7a6a4a, 0x4e5e4e, 0x6a4a3a, 0x86765c][(r + c) % 4]);
    }
  }
  dBox('Records', 0.62, 0.95, 1.35, 71.1, 0.47, 7.6, 0x5a6462, 0, 0, 0.07);
  for (const [px, pz, pr] of [[60.0, 12.6, 0.3], [62.2, 11.8, -0.5], [63.1, 13.4, 0.9], [59.2, 14.2, 1.4], [65.5, 10.6, 0.2], [66.8, 12.9, -0.8], [58.6, 10.1, 0.6], [64.0, 8.2, 1.1]]) {
    dBox('Records', 0.3, 0.01, 0.4, px, 0.016, pz, 0xc4bca4, pr);
  }

  // -- Morgue: stainless drawer bank, dissection table, sink, drain
  for (let r = 0; r < 3; r++) for (const dz of [30.0, 31.7]) {
    const dy = 0.62 + r * 0.7;
    dBox('Morgue', 0.1, 0.62, 1.32, 20.72, dy, dz, 0x8f999b);
    dBox('Morgue', 0.05, 0.05, 0.36, 20.66, dy, dz - 0.3, 0x2c3234);
    dBox('Morgue', 0.05, 0.05, 0.36, 20.66, dy, dz + 0.3, 0x2c3234);
    dBox('Morgue', 0.04, 0.14, 0.24, 20.65, dy + 0.18, dz, 0xc8c2a8);
  }
  dBox('Morgue', 0.62, 0.8, 0.5, 15.5, 0.4, 27.55, 0x40484a);
  dBox('Morgue', 1.9, 0.1, 0.72, 15.5, 0.88, 27.55, 0x9aa4a6);
  dBox('Morgue', 0.26, 0.02, 0.18, 15.2, 0.94, 27.55, 0xd4cbb0, 0.4);
  dBox('Morgue', 0.5, 0.82, 1.05, 3.42, 0.41, 31.0, 0x6a7476);
  dBox('Morgue', 0.58, 0.1, 1.15, 3.44, 0.86, 31.0, 0x9aa4a6);
  dCyl('Morgue', 0.02, 0.02, 0.3, 5, 3.6, 1.0, 31.35, 0x8a9496);
  dCyl('Morgue', 0.2, 0.2, 0.012, 10, 12.0, 0.014, 34.5, 0x202628);
  dBox('Morgue', 0.06, 0.06, 1.4, 15.5, 2.86, 28.4, 0x4a5254);
  dBox('Morgue', 0.34, 0.22, 0.34, 15.5, 2.72, 29.1, 0x6c7678);
  dGlow('Morgue', 0.26, 0.03, 0.26, 15.5, 2.6, 29.1, 0xbfe0f0);

  // -- Generator Room: generator block, exhaust, conduits, tool cart, hazard marks
  dBox('Generator Room', 1.15, 1.65, 3.8, 33.85, 0.825, 33.5, 0x3b4442);
  dBox('Generator Room', 1.25, 0.12, 3.9, 33.85, 1.68, 33.5, 0x2c3332);
  for (let i = 0; i < 7; i++) dBox('Generator Room', 0.04, 0.07, 1.7, 34.45, 0.5 + i * 0.14, 32.7, 0x14191a);
  for (let i = 0; i < 4; i++) dBox('Generator Room', 0.04, 0.14, 0.5, 34.45, 1.42, 33.4 + i * 0.62, i % 2 ? 0x161616 : 0xc29a22);
  dCyl('Generator Room', 0.1, 0.1, 1.62, 8, 33.8, 2.55, 31.9, 0x5a4a3a);
  dCyl('Generator Room', 0.1, 0.1, 0.28, 8, 33.8, 1.82, 32.04, 0x5a4a3a, Math.PI / 2, 0, 0);
  for (let i = 0; i < 3; i++) dCyl('Generator Room', 0.035, 0.035, 4.6, 6, 44.8, 2.62 + i * 0.14, 27.2, [0x6b4a34, 0x4a5254, 0x6b4a34][i], 0, 0, Math.PI / 2);
  dBox('Generator Room', 0.52, 0.92, 1.4, 47.56, 0.46, 35.0, 0x4a5456);
  dBox('Generator Room', 0.56, 0.06, 1.46, 47.56, 0.95, 35.0, 0x7a8486);
  dBox('Generator Room', 0.34, 0.22, 0.52, 47.56, 1.09, 34.7, 0x8a2f24);
  dBox('Generator Room', 0.18, 0.86, 0.62, 47.86, 1.5, 38.5, 0x2c3332);
  dGlow('Generator Room', 0.04, 0.06, 0.06, 47.75, 1.72, 38.36, 0x5aff7a);
  dGlow('Generator Room', 0.04, 0.06, 0.06, 47.75, 1.72, 38.5, 0xffb23a);
  dGlow('Generator Room', 0.04, 0.06, 0.06, 47.75, 1.72, 38.64, 0xff3a2a);
  dBox('Generator Room', 0.16, 0.014, 4.3, 35.0, 0.014, 33.5, 0xa8861f);

  // -- Chapel Storage: altar with candles, cross, pews, aisle runner
  dBox('Chapel Storage', 1.8, 0.9, 0.55, 58.2, 0.45, 27.42, 0x4a3626);
  dBox('Chapel Storage', 1.88, 0.06, 0.64, 58.2, 0.93, 27.42, 0xb8b2a2);
  dBox('Chapel Storage', 1.2, 0.52, 0.025, 58.2, 0.66, 27.72, 0xa49e8e);
  dBox('Chapel Storage', 0.12, 0.92, 0.07, 58.2, 2.22, 27.1, 0x3a2818);
  dBox('Chapel Storage', 0.56, 0.12, 0.07, 58.2, 2.36, 27.1, 0x3a2818);
  for (let i = 0; i < 5; i++) {
    const ch = 0.16 + (i % 2) * 0.08;
    dBox('Chapel Storage', 0.045, ch, 0.045, 57.5 + i * 0.36, 0.96 + ch / 2, 27.36, 0xd8c8a0);
    dGlow('Chapel Storage', 0.03, 0.05, 0.03, 57.5 + i * 0.36, 0.96 + ch + 0.03, 27.36, 0xffb04a);
  }
  for (const [px, pz] of [[54.62, 33.0], [54.62, 37.2], [71.38, 33.0], [71.38, 37.2]]) {
    const west = px < 60;
    const backX = west ? px - 0.3 : px + 0.3;
    dBox('Chapel Storage', 0.5, 0.08, 2.6, px, 0.46, pz, 0x4c3826);
    dBox('Chapel Storage', 0.08, 0.72, 2.6, backX, 0.82, pz, 0x4c3826);
    for (const lz of [pz - 1.05, pz + 1.05]) dBox('Chapel Storage', 0.42, 0.42, 0.08, px, 0.23, lz, 0x32261a);
    dBox('Chapel Storage', 0.2, 0.045, 0.28, px, 0.52, pz - 0.5, 0x6a2a22, 0.15);
  }
  dBox('Chapel Storage', 1.1, 0.012, 9.4, 63.0, 0.014, 35.2, 0x3d1b1d);
  dBox('Chapel Storage', 0.5, 0.14, 0.3, 55.6, 0.07, 35.1, 0x32261a);

  // -- Boiler Room: boiler tanks, gauges, pipe runs, valve wheels, coal heap
  dCyl('Boiler Room', 0.55, 0.58, 2.5, 14, 27.82, 1.25, 54.5, 0x4a3a30);
  for (const by of [0.45, 1.25, 2.05]) dCyl('Boiler Room', 0.6, 0.6, 0.08, 14, 27.82, by, 54.5, 0x2c2420);
  dCyl('Boiler Room', 0.3, 0.55, 0.34, 12, 27.82, 2.67, 54.5, 0x4a3a30);
  dCyl('Boiler Room', 0.16, 0.16, 0.07, 12, 28.4, 1.72, 54.5, 0xc8c0a0, 0, 0, Math.PI / 2);
  dCyl('Boiler Room', 0.04, 0.04, 0.08, 6, 28.44, 1.72, 54.5, 0x1a1a1a, 0, 0, Math.PI / 2);
  dGlow('Boiler Room', 0.04, 0.16, 0.62, 28.39, 0.86, 54.5, 0xff5a1e);
  dCyl('Boiler Room', 0.44, 0.46, 2.05, 14, 27.72, 1.02, 59.8, 0x40342c);
  for (const by of [0.45, 1.05, 1.65]) dCyl('Boiler Room', 0.48, 0.48, 0.07, 14, 27.72, by, 59.8, 0x2c2420);
  for (let i = 0; i < 2; i++) dCyl('Boiler Room', 0.06, 0.06, 8.4, 7, 33.2, 2.42 + i * 0.24, 51.2, i ? 0x5a4a3a : 0x4a5254, 0, 0, Math.PI / 2);
  dCyl('Boiler Room', 0.06, 0.06, 1.5, 7, 30.0, 1.68, 51.2, 0x4a5254);
  dCyl('Boiler Room', 0.06, 0.06, 1.5, 7, 35.6, 1.68, 51.2, 0x5a4a3a);
  dTorus('Boiler Room', 0.16, 0.025, 30.0, 1.2, 51.32, 0x8a2f24);
  dTorus('Boiler Room', 0.16, 0.025, 35.6, 1.2, 51.32, 0x8a2f24);
  dCone('Boiler Room', 0.72, 0.5, 9, 28.9, 0.25, 64.4, 0x161616);
  dBox('Boiler Room', 0.06, 0.3, 0.42, 34.0, 2.2, 51.06, 0xb08a1e);

  // -- Pump Room: pump + motor, valve wheels, pipe manifold, puddles, gauge
  dBox('Pump Room', 1.7, 0.25, 0.72, 5.5, 0.125, 51.55, 0x343c3e);
  dCyl('Pump Room', 0.28, 0.28, 0.9, 12, 5.0, 0.64, 51.55, 0x566366, 0, 0, Math.PI / 2);
  dCyl('Pump Room', 0.24, 0.24, 0.5, 12, 5.95, 0.64, 51.55, 0x6b5a44, 0, 0, Math.PI / 2);
  dCyl('Pump Room', 0.18, 0.18, 0.14, 10, 6.28, 0.64, 51.55, 0x9aa4a6, 0, 0, Math.PI / 2);
  dCyl('Pump Room', 0.07, 0.07, 0.4, 7, 6.2, 0.94, 51.55, 0x8a9496);
  dTorus('Pump Room', 0.16, 0.025, 6.2, 1.16, 51.55, 0x9a2f28, Math.PI / 2, 0, 0);
  for (const pz of [55.0, 55.7, 56.4]) dCyl('Pump Room', 0.055, 0.055, 2.6, 7, 3.3, 1.5, pz, [0x4a5a66, 0x5a4a3a, 0x4a5a66][pz === 55.0 ? 0 : pz === 55.7 ? 1 : 2]);
  dCyl('Pump Room', 0.055, 0.055, 0.9, 7, 3.3, 0.6, 56.05, 0x4a5a66, Math.PI / 2, 0, 0);
  dCyl('Pump Room', 0.22, 0.22, 0.72, 10, 16.9, 0.6, 63.9, 0x566366, Math.PI / 2, 0, 0);
  dBox('Pump Room', 1.2, 0.16, 0.7, 16.9, 0.08, 63.9, 0x343c3e);
  dBox('Pump Room', 1.7, 0.012, 1.15, 8.6, 0.014, 57.2, 0x1d3a44, 0.35);
  dBox('Pump Room', 0.9, 0.012, 1.4, 12.8, 0.016, 53.9, 0x1d3a44, -0.5);
  dBox('Pump Room', 0.28, 0.2, 0.1, 5.0, 1.72, 51.08, 0x3c4648);
  dGlow('Pump Room', 0.1, 0.05, 0.05, 5.0, 1.76, 51.14, 0x5ae0ff);
  dGlow('Pump Room', 0.1, 0.05, 0.05, 5.14, 1.76, 51.14, 0xf0c040);

  // -- Cold Storage: frost drawer banks, plastic strip curtain, chilled crates, hooks
  for (let r = 0; r < 3; r++) for (const dz of [54.4, 56.1]) {
    const dy = 0.62 + r * 0.7;
    dBox('Cold Storage', 0.1, 0.62, 1.32, 71.72, dy, dz, 0x8ea9bf);
    dBox('Cold Storage', 0.05, 0.05, 0.36, 71.66, dy, dz - 0.3, 0x33424c);
    dBox('Cold Storage', 0.05, 0.05, 0.36, 71.66, dy, dz + 0.3, 0x33424c);
  }
  for (let r = 0; r < 2; r++) for (const dz of [60.4, 62.0]) {
    const dy = 0.72 + r * 0.74;
    dBox('Cold Storage', 0.1, 0.64, 1.3, 57.28, dy, dz, 0x9db8cc);
    dBox('Cold Storage', 0.05, 0.05, 0.34, 57.34, dy, dz, 0x33424c);
  }
  for (let i = 0; i < 9; i++) {
    const sx = 63.02 + i * 0.4;
    dClear('Cold Storage', 0.3, 1.75 + (i % 3) * 0.12, 0.02, sx, 1.5 - (i % 3) * 0.06, 51.5 + (i % 2) * 0.05, 0x8fb4c8, 0.1 * (i % 3 - 1), 0.03 * (i % 2));
  }
  for (const [cx, cz, cs] of [[59.2, 65.4, 0.82], [60.2, 65.45, 0.7], [66.2, 65.3, 0.9]]) {
    dBox('Cold Storage', cs, cs, cs, cx, cs / 2, cz, 0xb4c8d4);
    dBox('Cold Storage', cs + 0.04, 0.06, cs + 0.04, cx, cs + 0.02, cz, 0x7e9cb0);
  }
  for (const [hx, hz, hl] of [[66.2, 57.8, 0.7], [67.4, 58.6, 0.9], [68.6, 57.6, 0.6], [67.9, 60.2, 0.8]]) {
    dCyl('Cold Storage', 0.012, 0.012, hl, 5, hx, 3.12 - hl / 2, hz, 0x8a9aa6);
    dTorus('Cold Storage', 0.06, 0.012, hx, 3.12 - hl, hz, 0x8a9aa6, 0, 0, 0);
  }
  dBox('Cold Storage', 1.0, 0.012, 1.5, 61.6, 0.016, 55.6, 0x5d7d92, 0.4);
  dBox('Cold Storage', 0.8, 0.012, 1.1, 68.6, 0.018, 62.4, 0x5d7d92, -0.3);
  dGlow('Cold Storage', 0.04, 0.06, 2.6, 71.9, 2.4, 55.25, 0x9fd8ff);
  dGlow('Cold Storage', 0.04, 0.06, 2.2, 57.1, 2.4, 61.2, 0x9fd8ff);

  for (const [setName, mat, shadows] of [['solid', dressMat, true], ['glow', dressGlowMat, false], ['clear', dressClearMat, false]]) {
    for (const [room, geos] of dressSets[setName]) {
      const merged = mergeGeometries(geos);
      if (!merged) { console.warn('room dressing merge failed', room); continue; }
      const mesh = new THREE.Mesh(merged, mat);
      if (shadows) { mesh.castShadow = true; mesh.receiveShadow = true; }
      mesh.name = `dress-${setName}-${room}`;
      scene.add(mesh);
      for (const g of geos) g.dispose();
    }
  }

  // ---------- doors (chokepoints in the vertical connectors) ----------
  // 'ns' = corridor runs north-south, so the door spans the X axis and slides +X.
  const doors = [];
  const doorSpecs = [
    [4, 6, 'ns'], [13, 6, 'ns'], [20, 6, 'ns'],
    [3, 8, 'ns'], [20, 8, 'ns'],
    [3, 14, 'ns'], [13, 14, 'ns'], [20, 14, 'ns'],
    [3, 16, 'ns'], [12, 16, 'ns'], [21, 16, 'ns'],
  ];
  const doorPanelMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.55, metalness: 0.7, color: 0x6c7773 });
  const doorFrameMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.5, metalness: 0.8, color: 0x272e2e });
  for (const [cx, cy, axis] of doorSpecs) {
    const c = cellCenter(cx, cy);
    const grp = new THREE.Group();
    const span = CELL - 0.3;
    // frame posts + lintel
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(boxGeo, doorFrameMat);
      if (axis === 'ns') { post.scale.set(0.16, 2.8, 0.34); post.position.set(side * (CELL / 2 - 0.08), 1.4, 0); }
      else { post.scale.set(0.34, 2.8, 0.16); post.position.set(0, 1.4, side * (CELL / 2 - 0.08)); }
      grp.add(post);
    }
    const lintel = new THREE.Mesh(boxGeo, doorFrameMat);
    if (axis === 'ns') lintel.scale.set(CELL, 0.2, 0.34); else lintel.scale.set(0.34, 0.2, CELL);
    lintel.position.y = 2.78; grp.add(lintel);
    // sliding panel (hinged/slab look: metal with a dark viewport band)
    const panel = new THREE.Mesh(boxGeo, doorPanelMat);
    if (axis === 'ns') panel.scale.set(span, 2.62, 0.11); else panel.scale.set(0.11, 2.62, span);
    panel.position.y = 1.33; panel.castShadow = true; panel.receiveShadow = true; grp.add(panel);
    const band = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0x050708, roughness: 0.25, metalness: 0.4 }));
    if (axis === 'ns') band.scale.set(0.42, 0.5, 0.13); else band.scale.set(0.13, 0.5, 0.42);
    band.position.set(axis === 'ns' ? -0.55 : 0, 1.78, axis === 'ns' ? 0 : -0.55); grp.add(band);
    const handle = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0x171b1b, roughness: 0.4, metalness: 0.7 }));
    if (axis === 'ns') handle.scale.set(0.08, 0.3, 0.16); else handle.scale.set(0.16, 0.3, 0.08);
    handle.position.set(axis === 'ns' ? 0.45 : 0, 1.12, axis === 'ns' ? 0 : 0.45); grp.add(handle);
    grp.position.set(c.x, 0, c.z);
    scene.add(grp);
    const open = !(cx === 4 && cy === 6) && rand() < 0.32;
    doors.push({
      cx, cy, x: c.x, z: c.z, axis, panel, grp, open, slide: open ? 1 : 0,
      hx: axis === 'ns' ? CELL / 2 - 0.12 : 0.11,
      hz: axis === 'ns' ? 0.11 : CELL / 2 - 0.12,
      baseX: panel.position.x, baseZ: panel.position.z,
    });
  }

  // ceiling pipes along main hallway + south corridor
  const pipeMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.45, metalness: 0.85, color: 0x6a5a4a });
  const pipeGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 8); pipeGeo.rotateX(Math.PI / 2);
  for (const [y, x1, x2] of [[7, 1, 23], [15, 3, 20]]) {
    for (const off of [-1.18, -1.05]) {
      const len = (x2 - x1 + 1) * CELL;
      const m = new THREE.Mesh(pipeGeo, pipeMat); m.scale.set(1, 1, len);
      m.position.set(((x1 + x2 + 1) / 2) * CELL, WALL_H - 0.22, (y + 0.5) * CELL + off + 0.9);
      scene.add(m);
    }
  }

  // ---------- wall writings (guidance + dread) ----------
  const writings = [
    { x: 7, y: 3, dx: 1, dy: 0, lines: ['KEEP THE BEAM', 'ON IT'], seed: 1 },
    { x: 8, y: 7, dx: 0, dy: -1, lines: ["DON'T", 'BLINK'], seed: 2 },
    { x: 16, y: 7, dx: 0, dy: -1, lines: ['IT SEES YOU'], seed: 3 },
    { x: 10, y: 7, dx: 0, dy: 1, lines: ['TURN BACK'], seed: 4 },
    { x: 12, y: 9, dx: 0, dy: -1, lines: ['FEED ME', '5 FUSES'], seed: 5 },
    { x: 12, y: 1, dx: 0, dy: -1, lines: ['SHE', 'WATCHES'], seed: 6 },
    { x: 16, y: 2, dx: 1, dy: 0, lines: ['NO EXIT'], seed: 7 },
    { x: 1, y: 10, dx: -1, dy: 0, lines: ['COLD', 'COLD', 'COLD'], seed: 8 },
    { x: 5, y: 9, dx: 0, dy: -1, lines: ['I STILL', 'HEAR IT'], seed: 9 },
    { x: 21, y: 9, dx: 0, dy: -1, lines: ['FORGIVE US'], seed: 10 },
    { x: 14, y: 17, dx: 0, dy: -1, lines: ['IT FOLLOWS'], seed: 11 },
    { x: 9, y: 19, dx: -1, dy: 0, lines: ['RUN'], seed: 12 },
    { x: 4, y: 17, dx: 0, dy: -1, lines: ["DON'T", 'LOOK BACK'], seed: 13 },
    { x: 22, y: 17, dx: 0, dy: -1, lines: ['WE ARE', 'STILL HERE'], seed: 14 },
    { x: 7, y: 15, dx: 0, dy: 1, lines: ['3:17 AM'], seed: 15 },
    { x: 16, y: 15, dx: 0, dy: -1, lines: ["IT'S CLOSER"], seed: 16 },
    { x: 7, y: 4, dx: 1, dy: 0, lines: ['5 FUSES', 'THEN THE', 'ELEVATOR'], seed: 17 },
    { x: 19, y: 3, dx: 0, dy: -1, lines: ['DO NOT', 'SCREAM'], seed: 18 },
  ];
  for (const w of writings) {
    const c = cellCenter(w.x, w.y);
    const wx = c.x + w.dx * (CELL / 2 - 0.015), wz = c.z + w.dy * (CELL / 2 - 0.015);
    const rotY = Math.atan2(-w.dx, -w.dy); // face back into the room
    const tex = makeBloodText(w.lines, { seed: w.seed });
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 1, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.25), mat);
    m.position.set(wx, 1.72, wz); m.rotation.y = rotY; m.renderOrder = 2;
    scene.add(m);
  }

  // ---------- interactables ----------
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();

  const interactables = { fuses: [], batteries: [], breaker: null, exit: null };

  // Fuses: amber glowing cylinder on a small table, with a glow sprite
  const fuseCyl = new THREE.CylinderGeometry(0.055, 0.055, 0.34, 10);
  const fuseMat = new THREE.MeshStandardMaterial({ color: 0x2b1a05, emissive: 0xffa013, emissiveIntensity: 3.2, roughness: 0.35, metalness: 0.2 });
  const fuseCapMat = new THREE.MeshStandardMaterial({ color: 0xd8c58a, roughness: 0.3, metalness: 0.9 });
  const tableMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.7, metalness: 0.4, color: 0x5c6462 });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ch = grid[y][x];
    if (ch >= '1' && ch <= '5') {
      const c = cellCenter(x, y);
      const grp = new THREE.Group();
      const table = new THREE.Mesh(boxGeo, tableMat); table.scale.set(0.72, 0.78, 0.5); table.position.y = 0.39; table.castShadow = true; grp.add(table);
      const f = new THREE.Mesh(fuseCyl, fuseMat); f.position.set(0, 0.98, 0); grp.add(f);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 10), fuseCapMat); cap.position.y = 1.18; grp.add(cap);
      const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 10), fuseCapMat); bot.position.y = 0.78; grp.add(bot);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff9a1a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
      sp.scale.setScalar(1.1); sp.position.y = 0.99; grp.add(sp);
      grp.position.set(c.x, 0, c.z);
      scene.add(grp);
      interactables.fuses.push({ id: Number(ch), x: c.x, z: c.z, grp, sprite: sp, taken: false, phase: rand() * 6 });
    }
    if (ch === 'B') {
      const c = cellCenter(x, y);
      const grp = new THREE.Group();
      const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 10), new THREE.MeshStandardMaterial({ color: 0x0c1a0f, emissive: 0x22ff62, emissiveIntensity: 2.2, roughness: 0.4 }));
      bat.position.y = 0.1; grp.add(bat);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x2cff6a, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
      sp.scale.setScalar(0.65); sp.position.y = 0.12; grp.add(sp);
      grp.position.set(c.x, 0.02, c.z); scene.add(grp);
      interactables.batteries.push({ x: c.x, z: c.z, grp, sprite: sp, taken: false, phase: rand() * 6 });
    }
  }

  // Breaker box on north wall above G cell
  {
    const [gx, gy] = (() => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (grid[y][x] === 'G') return [x, y]; })();
    const c = cellCenter(gx, gy);
    const wallZ = gy * CELL; // boundary with wall cell to north
    const grp = new THREE.Group();
    const box = new THREE.Mesh(boxGeo, darkMetalMat); box.scale.set(1.05, 1.25, 0.2); box.position.set(0, 0, 0.1); box.castShadow = true; grp.add(box);
    const panel = new THREE.Mesh(boxGeo, metalMat); panel.scale.set(0.86, 1.0, 0.03); panel.position.set(0, 0, 0.215); grp.add(panel);
    const cols = [];
    const lampGeo = new THREE.SphereGeometry(0.05, 10, 8);
    for (let i = 0; i < 5; i++) {
      const lm = new THREE.MeshStandardMaterial({ color: 0x1a0505, emissive: 0xff1a0a, emissiveIntensity: 2.2 });
      const lamp = new THREE.Mesh(lampGeo, lm); lamp.position.set(-0.26 + i * 0.13, 0.26, 0.25); grp.add(lamp); cols.push(lm);
    }
    const lever = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0x551111, roughness: 0.5, metalness: 0.5 })); lever.scale.set(0.12, 0.34, 0.08); lever.position.set(0, -0.16, 0.27); lever.rotation.x = 0.5; grp.add(lever);
    const slot = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.6 })); slot.scale.set(0.62, 0.2, 0.05); slot.position.set(0, -0.36, 0.24); grp.add(slot);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff2a14, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.setScalar(1.4); sp.position.set(0, 0.1, 0.35); grp.add(sp);
    const light = new THREE.PointLight(0xff2a14, 1.4, 5, 2); light.position.set(0, 0.1, 0.8); grp.add(light);
    grp.position.set(c.x, 1.5, wallZ + 0.02);
    scene.add(grp);
    interactables.breaker = { x: c.x, z: c.z, grp, lamps: cols, lever, sprite: sp, light, wallZ };
  }

  // Elevator exit on north wall of lobby E cell
  {
    let ex, ey;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (grid[y][x] === 'E') { ex = x; ey = y; }
    const c = cellCenter(ex, ey);
    const wallZ = ey * CELL;
    const grp = new THREE.Group();
    const frame = new THREE.Mesh(boxGeo, darkMetalMat); frame.scale.set(2.1, 2.6, 0.16); frame.position.set(0, 1.3, 0.08); grp.add(frame);
    const doorMat = new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.4, metalness: 0.85, color: 0x7c8a86 });
    for (const sx of [-0.47, 0.47]) {
      const door = new THREE.Mesh(boxGeo, doorMat); door.scale.set(0.9, 2.35, 0.08); door.position.set(sx, 1.24, 0.18); door.castShadow = true; grp.add(door);
    }
    const seam = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0x000000 })); seam.scale.set(0.035, 2.35, 0.09); seam.position.set(0, 1.24, 0.2); grp.add(seam);
    const plate = new THREE.Mesh(boxGeo, metalMat); plate.scale.set(0.9, 0.22, 0.05); plate.position.set(0, 2.62, 0.2); grp.add(plate);
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x200404, emissive: 0xff1c0c, emissiveIntensity: 2.6 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), lampMat); lamp.position.set(0, 2.86, 0.26); grp.add(lamp);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff2a14, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.setScalar(1.5); sp.position.set(0, 2.86, 0.36); grp.add(sp);
    const light = new THREE.PointLight(0xff2a14, 2.0, 7, 2); light.position.set(0, 2.7, 0.9); grp.add(light);
    // call-button panel
    const btn = new THREE.Mesh(boxGeo, darkMetalMat); btn.scale.set(0.2, 0.34, 0.07); btn.position.set(1.25, 1.35, 0.14); grp.add(btn);
    grp.position.set(c.x, 0, wallZ + 0.02);
    scene.add(grp);
    interactables.exit = { x: c.x, z: c.z, grp, lampMat, sprite: sp, light, locked: true, doorMat };
  }

  // ---------- collision & LOS ----------
  const isWallAt = (wx, wz) => {
    const cx = Math.floor(wx / CELL), cy = Math.floor(wz / CELL);
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) return true;
    return grid[cy][cx] === '#';
  };
  const circleHitsBox = (x, z, r, bx, bz, rotY, hx, hz) => {
    const dx = x - bx, dz = z - bz;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    const nx = Math.max(-hx, Math.min(lx, hx));
    const nz = Math.max(-hz, Math.min(lz, hz));
    const ddx = lx - nx, ddz = lz - nz;
    return ddx * ddx + ddz * ddz < r * r;
  };
  const circleHitsProp = (x, z, r, p) => circleHitsBox(x, z, r, p.x, p.z, p.rotY, p.hx, p.hz);
  const circleHits = (x, z, r) => {
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let cy = z0; cy <= z1; cy++) for (let cx = x0; cx <= x1; cx++) {
      if (cx < 0 || cy < 0 || cx >= W || cy >= H || grid[cy][cx] === '#') {
        // AABB vs circle test
        const minX = cx * CELL, maxX = (cx + 1) * CELL, minZ = cy * CELL, maxZ = (cy + 1) * CELL;
        const nx = Math.max(minX, Math.min(x, maxX)), nz = Math.max(minZ, Math.min(z, maxZ));
        const dx = x - nx, dz = z - nz;
        if (dx * dx + dz * dz < r * r) return true;
      }
    }
    for (let i = 0; i < props.length; i++) if (circleHitsProp(x, z, r, props[i])) return true;
    for (let i = 0; i < doors.length; i++) {
      const d = doors[i];
      if (!d.open && circleHitsBox(x, z, r, d.x, d.z, 0, d.hx, d.hz)) return true;
    }
    return false;
  };
  const tryMove = (x, z, dx, dz, r) => {
    // Sub-step long moves so neither the player nor the creature can tunnel
    // through thin colliders (closed doors) on a slow frame or a lunge.
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / 0.2));
    const sx = dx / steps, sz = dz / steps;
    let cx = x, cz = z;
    for (let i = 0; i < steps; i++) {
      let nx = cx + sx;
      if (circleHits(nx, cz, r)) nx = cx;
      let nz = cz + sz;
      if (circleHits(nx, nz, r)) nz = cz;
      if (nx === cx && nz === cz) break;
      cx = nx; cz = nz;
    }
    return { x: cx, z: cz };
  };
  const hasLOS = (x1, z1, x2, z2) => {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const steps = Math.ceil(len / 0.2);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (isWallAt(x1 + dx * t, z1 + dz * t)) return false;
    }
    return true;
  };
  const cellOf = (x, z) => [Math.floor(x / CELL), Math.floor(z / CELL)];

  // Human-readable room lookup for the Horror Director, ambience and stats.
  const roomRects = [
    ['Reception', 1, 1, 7, 5], ['Ward 3', 11, 1, 16, 5], ['Records', 18, 1, 23, 5],
    ['Morgue', 1, 9, 6, 13], ['Generator Room', 11, 9, 15, 13], ['Chapel Storage', 18, 9, 23, 13],
    ['Pump Room', 1, 17, 5, 21], ['Boiler Room', 9, 17, 15, 21], ['Cold Storage', 19, 17, 23, 21],
  ];
  const roomAt = (x, z) => {
    const cx = Math.floor(x / CELL), cy = Math.floor(z / CELL);
    for (const [name, x1, y1, x2, y2] of roomRects) {
      if (cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2) return name;
    }
    if (cy === 7) return 'Main Hallway';
    if (cy === 15) return 'South Corridor';
    // connector cells inherit the nearest room above/below
    let best = 'Main Hallway', bd = 1e9;
    for (const [name, x1, y1, x2, y2] of roomRects) {
      const dx = Math.max(x1 - cx, 0, cx - x2), dy = Math.max(y1 - cy, 0, cy - y2);
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = name; }
    }
    return best;
  };

  // Per-room ceiling-light colour so each room reads differently without adding
  // extra lights. Hallway fixtures keep the original sodium red-orange.
  const roomTint = {
    'Reception': [0x9fe0d8, 1.0], 'Ward 3': [0xa4d49c, 0.95], 'Records': [0xe0b070, 0.95],
    'Morgue': [0xc6dcf0, 1.0], 'Generator Room': [0xff8a3a, 1.08], 'Chapel Storage': [0xffb866, 0.95],
    'Pump Room': [0x78d2e6, 1.0], 'Boiler Room': [0xff5a2a, 1.05], 'Cold Storage': [0x86b8ff, 0.95],
  };
  for (const L of lights) {
    const tint = roomTint[roomAt(L.x, L.z)];
    if (tint) {
      L.light.color.setHex(tint[0]);
      L.mat.emissive.setHex(tint[0]);
      L.base *= tint[1];
      L.light.distance = Math.max(L.light.distance, 12.5);
    }
  }

  // ---------- dynamic updates ----------
  let powerOn = false;
  let blackoutT = 0;
  const update = (dt, time) => {
    for (let i = 0; i < lights.length; i++) {
      const L = lights[i];
      let target = 0;
      if (L.on && !L.dead) {
        // irregular flicker
        const ph = time * (2.2 + (i % 3) * 0.9) + L.phase;
        const n = Math.sin(ph) * Math.sin(ph * 2.7 + 1.3) * Math.sin(ph * 0.37);
        let f = 0.62 + 0.38 * n;
        if (n < -0.55) f *= 0.12;
        if (L.drop > 0) { L.drop -= dt; f *= (Math.random() < 0.5 ? 0.05 : 0.4); }
        target = L.base * f;
        if (powerOn) target *= 1.35;
      } else if (L.dead) {
        target = 0.12 + 0.1 * Math.max(0, Math.sin(time * 13 + L.phase)) * (Math.random() < 0.3 ? 1 : 0.2);
      }
      if (blackoutT > 0) target *= 0.12;
      L.light.intensity += (target - L.light.intensity) * Math.min(1, dt * 18);
      L.mat.emissiveIntensity = 0.25 + L.light.intensity * 0.65;
    }
    if (blackoutT > 0) blackoutT -= dt;
    // doors slide into their frames
    for (const d of doors) {
      const want = d.open ? 1 : 0;
      d.slide += (want - d.slide) * Math.min(1, dt * 9);
      const off = d.slide * (CELL - 0.42);
      if (d.axis === 'ns') d.panel.position.x = d.baseX + off; else d.panel.position.z = d.baseZ + off;
    }
    // pooled particles (steam / sparks)
    for (const p of fxParts) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.mesh.visible = false; continue; }
      p.vy -= p.grav * dt;
      p.mesh.position.x += p.vx * dt; p.mesh.position.y += Math.max(0.02, p.vy) * dt; p.mesh.position.z += p.vz * dt;
      const k = p.life / p.maxLife;
      p.mesh.scale.setScalar(p.size * (p.grow ? (1 + (1 - k) * 2.6) : (0.5 + k * 0.7)));
      p.mat.opacity = p.baseOp * (p.grow ? k : Math.min(1, k * 1.6));
    }
    for (const f of interactables.fuses) {
      if (f.taken) continue;
      f.sprite.material.opacity = 0.5 + 0.3 * Math.sin(time * 2.6 + f.phase);
      f.grp.rotation.y = Math.sin(time * 0.4 + f.phase) * 0.03;
    }
    for (const b of interactables.batteries) {
      if (b.taken) continue;
      b.sprite.material.opacity = 0.4 + 0.25 * Math.sin(time * 3.1 + b.phase);
    }
    const br = interactables.breaker;
    br.sprite.material.opacity = 0.35 + 0.2 * Math.sin(time * 3.3);
    const ex = interactables.exit;
    ex.sprite.material.opacity = (ex.locked ? 0.55 : 0.85) + 0.2 * Math.sin(time * (ex.locked ? 2.0 : 4.0));
    for (const n of interactables.notes) {
      if (n.taken) continue;
      n.sprite.material.opacity = 0.28 + 0.18 * Math.sin(time * 2.2 + n.phase);
    }
    for (const s of interactables.sigils) {
      if (s.taken) continue;
      s.grp.rotation.y = time * 0.6 + s.phase;
      s.sprite.material.opacity = 0.28 + 0.2 * Math.sin(time * 3.0 + s.phase);
    }
  };
  const resetCollectibles = () => {
    for (const f of interactables.fuses) { f.taken = false; f.grp.visible = true; }
    for (const b of interactables.batteries) { b.taken = false; b.grp.visible = true; }
    for (const n of interactables.notes) { n.taken = false; n.grp.visible = true; }
    for (const s of interactables.sigils) { s.taken = false; s.grp.visible = true; }
    interactables.exit.locked = true;
    interactables.exit.lampMat.emissive.setHex(0xff1c0c); interactables.exit.lampMat.color.setHex(0x200404);
    interactables.exit.light.color.setHex(0xff2a14); interactables.exit.sprite.material.color.setHex(0xff2a14);
    const br = interactables.breaker;
    br.lever.rotation.x = 0.5; br.lever.material.color.setHex(0x551111);
    br.light.color.setHex(0xff2a14); br.sprite.material.color.setHex(0xff2a14);
    powerOn = false; blackoutT = 0;
  };
  const resetWorld = () => {
    resetCollectibles(); resetDoors();
    for (const L of lights) { L.on = true; L.drop = 0; L.light.intensity = L.base; L.dead = lights.indexOf(L) === 3 || lights.indexOf(L) === 7; }
    for (const p of props) { p.x = p.homeX; p.z = p.homeZ; p.group.position.x = p.x; p.group.position.z = p.z; }
    for (const p of fxParts) { p.life = 0; p.mesh.visible = false; }
    setFusesInserted(0);
    if (typeof onPropsChanged === 'function') onPropsChanged();
  };

  const setFusesInserted = (n) => {
    const br = interactables.breaker;
    for (let i = 0; i < 5; i++) {
      const on = i < n;
      br.lamps[i].emissive.setHex(on ? 0x22ff55 : 0xff1a0a);
      br.lamps[i].emissiveIntensity = on ? 2.8 : 1.6;
    }
  };
  const setPower = (on) => {
    powerOn = on;
    if (on) {
      const br = interactables.breaker;
      br.lever.rotation.x = -0.5;
      br.lever.material.color.setHex(0x11aa33);
      br.light.color.setHex(0x33ff66);
      br.sprite.material.color.setHex(0x33ff66);
    }
  };
  const unlockExit = () => {
    const ex = interactables.exit;
    ex.locked = false;
    ex.lampMat.emissive.setHex(0x22ff55); ex.lampMat.color.setHex(0x052a0a);
    ex.light.color.setHex(0x33ff66);
    ex.sprite.material.color.setHex(0x33ff66);
  };
  const blackout = (t = 1.5) => { blackoutT = t; };

  // ---------- doors ----------
  const doorAtCell = (cx, cy) => doors.find(d => d.cx === cx && d.cy === cy) || null;
  const setDoor = (d, open) => { if (d) d.open = !!open; };
  const openDoor = (d) => setDoor(d, true);
  const toggleDoor = (d) => { if (d) d.open = !d.open; return d ? d.open : null; };
  const randomDoorAwayFrom = (x, z, minD = 5) => {
    const cands = doors.filter(d => Math.hypot(d.x - x, d.z - z) > minD);
    if (!cands.length) return null;
    return cands[Math.floor(rand() * cands.length)];
  };
  const resetDoors = () => {
    for (const d of doors) {
      d.open = !(d.cx === 4 && d.cy === 6) && rand() < 0.32;
    }
  };
  // Approach side for an interaction with a locker/hiding prop.
  const doorFront = (d) => d.axis === 'ns' ? { x: d.x, z: d.z - 0.9 } : { x: d.x - 0.9, z: d.z };

  // ---------- narrative notes & hidden sigils ----------
  const notesData = [
    [1, 2, 2, 'ADMITTING FORM — PATIENT 41', 'Name withheld at family request. Found in the east wing with no coat and no shoes.\n\nRepeats the same time aloud, over and over: 3:17 AM.\n\nDr. Ashgrove has ordered the flashlight trials to begin immediately.'],
    [2, 12, 2, 'NURSING LOG — WARD 3', 'It does not move while the light is on it. I swear to God it does not move.\n\nWhen the beam breaks it is already closer.\n\nWe lost two orderlies tonight. The lamp battery will not last forever.'],
    [3, 3, 10, 'MORGUE INVENTORY — DRAWER 9', 'Drawer 9 was empty before the body arrived. Now the body is gone too.\n\nThe drawer is warm.\n\nSomething in the basement is breathing our air.'],
    [4, 19, 4, 'RECORDS — MISSING PAGE', 'Patient 41 was never discharged. The elevator was sealed from below on the 14th.\n\nFive fuses were pulled from the breaker and hidden so it could not follow anyone up.\n\nFind all five. Restore the breaker. Come back to Reception.'],
    [5, 14, 12, 'GENERATOR MAINTENANCE', 'Subject is sensitive to the beam. Hold the light on it to freeze it, but the lamp drains fast under strain.\n\nWhen the breaker is thrown, do not stand still. It knows where you are.\n\nRun for the elevator.'],
    [6, 21, 12, 'CHAPEL LETTER', 'We prayed in the storage room. The answer came from the vents.\n\nFeed the breaker five, then run for the elevator. Do not look back. Do not let it hear you breathe.\n\nForgive us for leaving you down here.'],
    [7, 11, 18, 'BOILER INCIDENT REPORT', 'Three workers entered. Only the steam came out.\n\nThe gurneys moved without hands.\n\nThe order is clear: the light keeps it still. Nothing keeps it away for good. Keep moving.'],
    [8, 20, 20, 'COLD STORAGE MANIFEST', 'One body, unlabelled, frost on the eyes. Store below 2°C.\n\nIf the drawers open on their own, close the door and do not turn your back on it.\n\nIt remembers your name. It remembers everyone\'s name.'],
  ];
  const sigilsData = [
    [1, 4, 20, 'ECHO — THE FIRST NIGHT', 'The first subject was not a patient. It was the night porter who found the east wing open.'],
    [2, 21, 5, 'ECHO — ROOM 41', 'There was never a room 41. The number was painted on the wall the night the power failed the first time.'],
  ];
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xcfc5a8, roughness: 0.95, emissive: 0x4a3d22, emissiveIntensity: 0.55 });
  const inkMat = new THREE.MeshBasicMaterial({ color: 0x241b12 });
  interactables.notes = notesData.map(([id, cx, cy, title, body]) => {
    const c = cellCenter(cx, cy);
    const x = c.x + 0.35, z = c.z + 0.25;
    const grp = new THREE.Group();
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.6), paperMat);
    sheet.rotation.x = -Math.PI / 2; sheet.rotation.z = 0.35; sheet.position.y = 0.035; grp.add(sheet);
    for (let i = 0; i < 4; i++) {
      const line = new THREE.Mesh(boxGeo, inkMat); line.scale.set(0.26 - i * 0.03, 0.008, 0.022);
      line.position.set(0.02, 0.041, -0.14 + i * 0.085); line.rotation.y = 0.35; grp.add(line);
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xe8d49a, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.setScalar(0.9); sp.position.y = 0.16; grp.add(sp);
    grp.position.set(x, 0, z); scene.add(grp);
    return { id, title, body, x, z, grp, sprite: sp, taken: false, phase: rand() * 6 };
  });
  const sigilMat = new THREE.MeshStandardMaterial({ color: 0x2a0505, emissive: 0xff2a18, emissiveIntensity: 1.6, roughness: 0.6 });
  interactables.sigils = sigilsData.map(([id, cx, cy, name, lore]) => {
    const c = cellCenter(cx, cy);
    const x = c.x, z = c.z;
    const grp = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.028, 6, 26), sigilMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; grp.add(ring);
    const bar = new THREE.Mesh(boxGeo, sigilMat); bar.scale.set(0.05, 0.02, 0.5); bar.position.y = 0.05; bar.rotation.y = Math.PI / 4; grp.add(bar);
    const bar2 = bar.clone(); bar2.rotation.y = -Math.PI / 4; grp.add(bar2);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff3a24, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.setScalar(1.1); sp.position.y = 0.14; grp.add(sp);
    grp.position.set(x, 0, z); scene.add(grp);
    return { id, name, lore, x, z, grp, sprite: sp, taken: false, phase: rand() * 6 };
  });

  // ---------- movable props ----------
  const propFits = (p, nx, nz) => {
    const c = Math.cos(p.rotY), s = Math.sin(p.rotY);
    for (const [lx, lz] of [[-p.hx, -p.hz], [p.hx, -p.hz], [p.hx, p.hz], [-p.hx, p.hz], [0, 0]]) {
      const wx = nx + lx * c + lz * s, wz = nz - lx * s + lz * c;
      if (isWallAt(wx, wz)) return false;
    }
    for (const other of props) {
      if (other === p) continue;
      for (const [lx, lz] of [[-p.hx, -p.hz], [p.hx, -p.hz], [p.hx, p.hz], [-p.hx, p.hz], [0, 0]]) {
        const wx = nx + lx * c + lz * s, wz = nz - lx * s + lz * c;
        if (circleHitsProp(wx, wz, 0.06, other)) return false;
      }
    }
    return true;
  };
  const shiftPropNear = (x, z, minD = 4, maxD = 10) => {
    const movable = props.filter(p => (p.type === 'crate' || p.type === 'barrel' || p.type === 'gurney') && (() => {
      const d = Math.hypot(p.x - x, p.z - z);
      return d >= minD && d <= maxD;
    })());
    while (movable.length) {
      const p = movable.splice(Math.floor(rand() * movable.length), 1)[0];
      for (let k = 0; k < 12; k++) {
        const a = rand() * Math.PI * 2, dist = 0.28 + rand() * 0.34;
        const nx = p.x + Math.cos(a) * dist, nz = p.z + Math.sin(a) * dist;
        if (!propFits(p, nx, nz)) continue;
        if (Math.hypot(nx - x, nz - z) < 1.8) continue;
        if (doors.some(d => Math.hypot(d.x - nx, d.z - nz) < 2.4)) continue;
        if (interactables.fuses.some(f => !f.taken && Math.hypot(f.x - nx, f.z - nz) < 1.7)) continue;
        if (interactables.batteries.some(b => !b.taken && Math.hypot(b.x - nx, b.z - nz) < 1.5)) continue;
        p.x = nx; p.z = nz;
        p.group.position.x = nx; p.group.position.z = nz;
        if (typeof onPropsChanged === 'function') onPropsChanged();
        return { x: nx, z: nz, type: p.type };
      }
    }
    return null;
  };
  let onPropsChanged = null;

  // ---------- pooled particle effects ----------
  const fxParts = [];
  const fxGeo = new THREE.SphereGeometry(0.1, 6, 5);
  const MAX_PARTS = 60;
  const emit = (x, y, z, vx, vy, vz, life, color, size, op, grow, grav, additive) => {
    let p = fxParts.find(q => q.life <= 0);
    if (!p) {
      if (fxParts.length >= MAX_PARTS) return;
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      const mesh = new THREE.Mesh(fxGeo, mat); scene.add(mesh);
      p = { mesh, mat };
      fxParts.push(p);
    } else { p.mat.color.setHex(color); p.mat.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending; p.mesh.visible = true; }
    p.mesh.position.set(x, y, z); p.mesh.scale.setScalar(size); p.mesh.visible = true;
    p.life = p.maxLife = life; p.vx = vx; p.vy = vy; p.vz = vz; p.baseOp = op; p.size = size; p.grow = grow; p.grav = grav;
  };
  const steamBurst = (x, z) => {
    const sx = isWallAt(x, z) ? 0 : x, sz = isWallAt(x, z) ? 0 : z;
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2, sp = rand(0.15, 0.9);
      emit(sx + Math.cos(a) * 0.2, 0.3 + rand() * 0.4, sz + Math.sin(a) * 0.2, Math.cos(a) * sp, rand(0.9, 2.1), Math.sin(a) * sp,
        rand(1.1, 2.2), 0xa9b2ba, rand(0.5, 1.0), 0.32, true, 0.15, false);
    }
  };
  const sparkBurst = (x, z) => {
    const sx = isWallAt(x, z) ? 0 : x, sz = isWallAt(x, z) ? 0 : z;
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI * 2, sp = rand(1.2, 3.6);
      emit(sx, 1.2 + rand() * 0.8, sz, Math.cos(a) * sp, rand(0.6, 2.6), Math.sin(a) * sp,
        rand(0.25, 0.6), i % 3 === 0 ? 0xfff0b0 : 0xffb23a, rand(0.35, 0.7), 0.95, false, 6.5, true);
    }
    blackoutT = Math.max(blackoutT, 0.18);
  };

  const lightCell = (i) => lights[i % lights.length];

  return {
    grid, W, H, CELL, WALL_H, isFloor, isWallAt, circleHits, circleHitsProp, tryMove, hasLOS, cellOf, roomAt, bfsPath,
    lights, wallFaces, interactables, props, doors, update,
    setFusesInserted, setPower, unlockExit, blackout,
    get powerOn() { return powerOn; },
    flickerSome: () => { for (const L of lights) if (rand() < 0.5) L.drop = 0.25 + rand() * 0.5; },
    killDeadLights: () => { for (const L of lights) L.on = false; },
    reviveLights: (fraction = 1) => { for (const L of lights) L.on = (rand() <= fraction); },
    doorAtCell, openDoor, setDoor, toggleDoor, randomDoorAwayFrom, doorFront, resetDoors, resetWorld,
    shiftPropNear, steamBurst, sparkBurst, fxParts,
    set onPropsChanged(fn) { onPropsChanged = fn; },
    get onPropsChanged() { return onPropsChanged; },
  };
}
