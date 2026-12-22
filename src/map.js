// Facility layout for SUBLEVEL B.
// Grid symbols: '#' wall, '.' floor, 'S' spawn, 'E' elevator exit, 'G' breaker,
// '1'..'5' fuses, 'B' battery, 'A' entity spawn, 'L' ceiling light.
export const W = 25, H = 23, CELL = 3.0, WALL_H = 3.3;

export function buildMap() {
  const g = Array.from({ length: H }, () => Array(W).fill('#'));
  const room = (x1, y1, x2, y2, ch = '.') => {
    for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) g[y][x] = ch;
  };
  const hcorr = (y, x1, x2) => { for (let x = x1; x <= x2; x++) g[y][x] = '.'; };
  const vcorr = (x, y1, y2) => { for (let y = y1; y <= y2; y++) g[y][x] = '.'; };

  // Rooms
  room(1, 1, 7, 5);      // Reception / lobby (start + elevator)
  room(11, 1, 16, 5);    // Ward 3 (fuse 1)
  room(18, 1, 23, 5);    // Records (fuse 4)
  room(1, 9, 6, 13);     // Morgue (fuse 2)
  room(11, 9, 15, 13);   // Generator room (breaker)
  room(18, 9, 23, 13);   // Chapel storage (fuse 3)
  room(9, 17, 15, 21);   // Boiler room (fuse 5)
  room(1, 17, 5, 21);    // Pump room (battery)
  room(19, 17, 23, 21);  // Cold storage (battery)

  // Corridors
  hcorr(7, 1, 23);       // Main east-west hallway
  vcorr(4, 5, 7);        // Lobby -> hallway
  vcorr(13, 5, 7);       // Ward -> hallway
  vcorr(20, 5, 7);       // Records -> hallway
  vcorr(3, 7, 9);        // Hallway -> Morgue
  vcorr(20, 7, 9);       // Hallway -> Chapel
  vcorr(13, 13, 15);     // Generator -> south corridor
  vcorr(3, 13, 15);      // Morgue -> south corridor
  vcorr(20, 13, 15);     // Chapel -> south corridor
  hcorr(15, 3, 20);      // South corridor
  vcorr(12, 15, 17);     // South corridor -> Boiler
  vcorr(3, 15, 17);      // South corridor -> Pump
  vcorr(21, 15, 17);     // South corridor -> Cold storage

  const put = (x, y, ch) => { g[y][x] = ch; };

  put(4, 3, 'S');        // player spawn
  put(4, 1, 'E');        // elevator (north wall of lobby)
  put(13, 7, 'A');       // entity start (down the hall)
  put(14, 3, '1');       // Ward 3
  put(2, 11, '2');       // Morgue
  put(21, 11, '3');      // Chapel
  put(20, 3, '4');       // Records
  put(12, 19, '5');      // Boiler room
  put(13, 9, 'G');       // breaker, against the north wall of the generator room

  // Batteries
  put(22, 4, 'B');
  put(10, 19, 'B');
  put(2, 19, 'B');
  put(21, 19, 'B');
  put(1, 13, 'B');

  // Ceiling lights (dim, flickering)
  for (const [x, y] of [[4, 7], [11, 7], [17, 7], [22, 7], [13, 11], [14, 2], [3, 11], [19, 12], [11, 15], [12, 20], [20, 2]]) put(x, y, 'L');

  return g;
}

export function cellCenter(x, y) {
  // world coordinates; grid y maps to world z
  return { x: (x + 0.5) * CELL, z: (y + 0.5) * CELL };
}

export function isFree(g, x, y) {
  return x >= 0 && y >= 0 && x < W && y < H && g[y][x] !== '#';
}

// BFS shortest path on 4-neighbour grid. Returns array of [x,y] from start (exclusive) to goal (inclusive).
export function bfsPath(g, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [];
  const key = (x, y) => y * W + x;
  const prev = new Int32Array(W * H).fill(-1);
  const q = [key(sx, sy)];
  prev[key(sx, sy)] = key(sx, sy);
  let head = 0;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (head < q.length) {
    const cur = q[head++];
    const cx = cur % W, cy = (cur / W) | 0;
    if (cx === tx && cy === ty) {
      const path = [];
      let k = cur;
      while (k !== key(sx, sy)) { path.push([k % W, (k / W) | 0]); k = prev[k]; }
      return path.reverse();
    }
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (!isFree(g, nx, ny)) continue;
      const nk = key(nx, ny);
      if (prev[nk] !== -1) continue;
      prev[nk] = cur;
      q.push(nk);
    }
  }
  return null;
}

export function wallPointFor(g, x, y, dx, dy) {
  // Returns {x,z,rotY} of a wall-mounted item (writing/breaker) adjacent to floor cell (x,y) in direction (dx,dy).
  const c = cellCenter(x, y);
  return { x: c.x + dx * (CELL * 0.5 - 0.03), z: c.z + dy * (CELL * 0.5 - 0.03), nx: dx, nz: dy };
}
