/**
 * JADE MAHJONG · 云玉麻将 · 判定层
 * =====================================================================
 * 这是「绝对不能改」的那一层。三条规则来自原作：
 *
 *  1) 自由牌：上方没有任何活牌压住，**且**左右两侧至少有一侧没有贴着的活牌。
 *     牌占 2×2 个半格，所以「贴着」= 同一层、水平边缘相接（或交叠）、垂直区间有重叠。
 *  2) 配对：两张牌的 group 相同即可消。花牌四张同组、季牌四张同组，
 *     其余 34 种面值各自成组。
 *  3) 可配对数（Open Matches）：当前所有自由牌里，能配成对的「组合数」，
 *     顶部读数与无解判定都读它。
 *
 * 所有函数都是纯函数：只读 tiles，不改状态。
 * =====================================================================
 */

/** 两张牌的水平 2 格区间是否相接（u 在 t 左边） */
function touchesLeft(u, t) {
  return u.gx < t.gx && u.gx + 2 >= t.gx;
}

/** 两张牌的水平 2 格区间是否相接（u 在 t 右边） */
function touchesRight(u, t) {
  return u.gx > t.gx && u.gx <= t.gx + 2;
}

/** 垂直区间 [gy, gy+2) 是否有重叠 */
function overlapsY(u, t) {
  return u.gy < t.gy + 2 && t.gy < u.gy + 2;
}

/**  footprint 完全交叠判定（用于「压住」） */
function overlapsArea(u, t) {
  return u.gx < t.gx + 2 && t.gx < u.gx + 2 && u.gy < t.gy + 2 && t.gy < u.gy + 2;
}

/** 这张牌是否被上层活牌压住 */
export function isCovered(tile, tiles) {
  for (const u of tiles) {
    if (u === tile || !u.alive || u.z <= tile.z) continue;
    if (u.z === tile.z + 1 && overlapsArea(u, tile)) return true;
  }
  return false;
}

/** 左右两侧是否各被贴住（两侧都被贴 = 拿不走） */
export function sidesBlocked(tile, tiles) {
  let left = false;
  let right = false;
  for (const u of tiles) {
    if (u === tile || !u.alive || u.z !== tile.z || !overlapsY(u, tile)) continue;
    if (touchesLeft(u, tile)) left = true;
    else if (touchesRight(u, tile)) right = true;
  }
  return { left, right };
}

/** 自由牌：没被压住，且左右至少一侧空着 */
export function isFree(tile, tiles) {
  if (!tile.alive) return false;
  if (isCovered(tile, tiles)) return false;
  const s = sidesBlocked(tile, tiles);
  return !s.left || !s.right;
}

/** 当前所有自由牌（按 z→gy→gx 稳定排序，方便提示与自检） */
export function freeTiles(tiles) {
  const out = [];
  for (const t of tiles) if (isFree(t, tiles)) out.push(t);
  out.sort((a, b) => a.z - b.z || a.gy - b.gy || a.gx - b.gx);
  return out;
}

/** 两张牌能否配对 */
export function matches(a, b) {
  return a !== b && !!a.face && !!b.face && a.face.group === b.face.group;
}

/**
 * 可配对数：自由牌里所有能配成对的组合数。
 * 原作顶部那枚「Open Matches」读数的就是这个数；它为 0 且桌上还有牌 = 死局。
 */
export function openPairCount(tiles) {
  const free = freeTiles(tiles);
  let n = 0;
  for (let i = 0; i < free.length; i++) {
    for (let j = i + 1; j < free.length; j++) {
      if (matches(free[i], free[j])) n++;
    }
  }
  return n;
}

/** 列出所有可配对（提示与「全部高亮」用） */
export function openPairs(tiles) {
  const free = freeTiles(tiles);
  const out = [];
  for (let i = 0; i < free.length; i++) {
    for (let j = i + 1; j < free.length; j++) {
      if (matches(free[i], free[j])) out.push([free[i], free[j]]);
    }
  }
  return out;
}

/**
 * 取一条提示。rng 传进来是为了每日挑战里提示顺序也可复现。
 * 优先给「花/季」这类加分对，和原作一样让玩家先看见甜头。
 */
export function findHint(tiles, rng = Math.random) {
  const all = openPairs(tiles);
  if (!all.length) return null;
  const bonus = all.filter(([a]) => a.face.kind === "flower" || a.face.kind === "season");
  const pool = bonus.length && rng() < 0.5 ? bonus : all;
  return pool[Math.floor(rng() * pool.length)];
}

/** 剩余活牌数（顶部第三枚读数） */
export function aliveCount(tiles) {
  let n = 0;
  for (const t of tiles) if (t.alive) n++;
  return n;
}

export default { isFree, freeTiles, matches, openPairCount, openPairs, findHint, aliveCount };
