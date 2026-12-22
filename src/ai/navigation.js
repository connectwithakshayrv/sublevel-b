// Prop-aware navigation grid for the creature.
// The original game used BFS over raw wall cells; furniture was invisible to it.
// This grid also blocks cells whose centres are covered by solid props, and
// provides line-of-walk smoothing so the creature does not zig-zag on every cell.
import { CELL, cellCenter, W, H, isFree } from '../map.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class NavGrid {
  constructor(world, radius = 0.36) {
    this.world = world;
    this.radius = radius;
    this.blocked = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (world.grid[y][x] === '#') { this.blocked[y * W + x] = 1; continue; }
        const c = cellCenter(x, y);
        if (world.props.some(p => world.circleHitsProp(c.x, c.z, radius, p))) this.blocked[y * W + x] = 1;
      }
    }
    this._prev = new Int32Array(W * H);
    this._queue = new Int32Array(W * H);
  }

  key(x, y) { return y * W + x; }
  isBlocked(x, y) {
    if (x < 0 || y < 0 || x >= W || y >= H) return true;
    return this.blocked[y * W + x] === 1;
  }

  nearestFree(x, y, maxR = 3) {
    if (!this.isBlocked(x, y)) return [x, y];
    for (let r = 1; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = x + dx, ny = y + dy;
        if (!this.isBlocked(nx, ny)) return [nx, ny];
      }
    }
    return null;
  }

  path(sx, sy, tx, ty) {
    const start = this.nearestFree(sx, sy, 2);
    const goal = this.nearestFree(tx, ty, 2);
    if (!start || !goal) return [];
    const [ax, ay] = start, [bx, by] = goal;
    if (ax === bx && ay === by) return [];
    const prev = this._prev;
    prev.fill(-1);
    const q = this._queue;
    let head = 0, tail = 0;
    const sk = this.key(ax, ay), gk = this.key(bx, by);
    prev[sk] = sk; q[tail++] = sk;
    while (head < tail) {
      const cur = q[head++];
      if (cur === gk) break;
      const cx = cur % W, cy = (cur / W) | 0;
      for (let i = 0; i < 4; i++) {
        const nx = cx + DIRS[i][0], ny = cy + DIRS[i][1];
        if (this.isBlocked(nx, ny)) continue;
        const nk = ny * W + nx;
        if (prev[nk] !== -1) continue;
        prev[nk] = cur;
        q[tail++] = nk;
      }
    }
    if (prev[gk] === -1) return [];
    const out = [];
    let k = gk;
    while (k !== sk) {
      out.push([k % W, (k / W) | 0]);
      k = prev[k];
      if (k === -1) return [];
    }
    out.reverse();
    return out;
  }

  // Straight walk test that respects walls + props. Closed doors also block the
  // shortcut: otherwise path smoothing skips the door cell entirely and the
  // creature walks into a closed door it never thinks to open.
  lineWalkable(x1, z1, x2, z2, r = 0.34) {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const steps = Math.max(2, Math.ceil(len / 0.2));
    const doors = this.world.doors || [];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = x1 + dx * t, z = z1 + dz * t;
      if (this.world.isWallAt(x, z)) return false;
      for (const p of this.world.props) {
        if (this.world.circleHitsProp(x, z, r, p)) return false;
      }
      for (const d of doors) {
        if (d.open) continue;
        if (Math.abs(x - d.x) < d.hx + r && Math.abs(z - d.z) < d.hz + r) return false;
      }
    }
    return true;
  }

  // Drop redundant waypoints when a straight walk is possible.
  smooth(path, x, z, r = 0.34) {
    if (!path || path.length < 2) return path || [];
    const out = [];
    let i = 0;
    let fx = x, fz = z;
    while (i < path.length) {
      let best = i;
      for (let j = Math.min(i + 4, path.length - 1); j > i; j--) {
        const c = cellCenter(path[j][0], path[j][1]);
        if (this.lineWalkable(fx, fz, c.x, c.z, r)) { best = j; break; }
      }
      const c = cellCenter(path[best][0], path[best][1]);
      out.push(path[best]);
      fx = c.x; fz = c.z;
      i = best + 1;
    }
    return out;
  }

  // Random connected floor cell in a distance band from the player.
  randomNear(px, pz, minD, maxD, rng = Math.random, attempts = 60) {
    for (let i = 0; i < attempts; i++) {
      const x = 1 + Math.floor(rng() * (W - 2));
      const y = 1 + Math.floor(rng() * (H - 2));
      if (this.isBlocked(x, y)) continue;
      const c = cellCenter(x, y);
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d < minD || d > maxD) continue;
      return { x: c.x, z: c.z, cx: x, cy: y, d };
    }
    return null;
  }

  // Points around a location used for search behaviour.
  searchPoints(cx, cy, rng = Math.random) {
    const out = [];
    const seen = new Set();
    for (let i = 0; i < 18 && out.length < 3; i++) {
      const nx = cx + Math.round((rng() - 0.5) * 5);
      const ny = cy + Math.round((rng() - 0.5) * 5);
      if (this.isBlocked(nx, ny)) continue;
      const k = ny * W + nx;
      if (seen.has(k)) continue;
      seen.add(k);
      const c = cellCenter(nx, ny);
      out.push({ x: c.x, z: c.z, cx: nx, cy: ny });
    }
    return out;
  }
}

export { isFree };
