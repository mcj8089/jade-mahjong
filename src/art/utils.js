/**
 * 程序化绘制工具 —— 月夜瓷玉美术的地基
 * =====================================================================
 * 全部视觉元素都由这套函数生成有机的曲线轮廓（花瓣、竹节、玉珠、云纹、
 * 山影），禁止出现「直线/圆/方块拼接」的占位画风。所有函数只吃 ctx，
 * 因此同一套代码既能画游戏画面，也能画分享卡片与品牌图。
 */

/* ------------------------------------------------------------------ */
/* 随机源（确定性：同一 seed 永远画出同一颗晶体）                       */
/* ------------------------------------------------------------------ */

/** mulberry32：小巧、分布够用 */
export function rng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 在 [a,b) 之间取值 */
export function range(rnd, a, b) { return a + rnd() * (b - a); }

/** 字符串 → 32 位整数种子 */
export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* ------------------------------------------------------------------ */
/* 颜色                                                                */
/* ------------------------------------------------------------------ */

export function hexToRgb(hex) {
  const s = String(hex).trim();
  if (s.startsWith('rgb')) {
    const m = s.match(/[\d.]+/g);
    if (m && m.length >= 3) return [Math.round(+m[0]), Math.round(+m[1]), Math.round(+m[2])];
    return [255, 255, 255];
  }
  let h = s.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** 与白色混合（提亮），amount 0..1 */
export function lighten(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  const m = (c) => Math.round(c + (255 - c) * amount);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}

/** 与黑色混合（压暗） */
export function darken(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  const m = (c) => Math.round(c * (1 - amount));
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}

/** 与另一色混合 */
export function mix(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const m = (i) => Math.round(a[i] + (b[i] - a[i]) * t);
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}

/* ------------------------------------------------------------------ */
/* 路径                                                                */
/* ------------------------------------------------------------------ */

/**
 * 不规则凸出的「原石轮廓」：角度带抖动、半径带 2~3 个谐波起伏，
 * 相邻顶点之间用中点二次贝塞尔平滑 —— 得到的是自然结晶轮廓，
 * 而不是正多边形/圆角矩形。
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} cx @param {number} cy @param {number} r
 * @param {Function} rnd
 * @param {object} [opt] {verts, jitter, wobble, squash}
 */
export function crystalPath(ctx, cx, cy, r, rnd, opt = {}) {
  const verts = opt.verts || 11;
  const jitter = opt.jitter ?? 0.20;      // 角度抖动比例
  const wobble = opt.wobble ?? 0.16;      // 半径谐波幅度
  const squash = opt.squash ?? 1;         // 纵向压扁
  const phase = rnd() * Math.PI * 2;
  const h1 = 2 + Math.floor(rnd() * 2);
  const h2 = 3 + Math.floor(rnd() * 2);
  const p1 = rnd() * Math.PI * 2;
  const p2 = rnd() * Math.PI * 2;
  const pts = [];
  for (let i = 0; i < verts; i++) {
    const base = (i / verts) * Math.PI * 2 + phase;
    const a = base + range(rnd, -jitter, jitter) * (Math.PI / verts);
    const w =
      1 +
      Math.sin(base * h1 + p1) * wobble +
      Math.sin(base * h2 + p2) * wobble * 0.55 +
      range(rnd, -wobble * 0.5, wobble * 0.5);
    const rad = r * Math.max(0.42, w);
    pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * squash]);
  }
  ctx.beginPath();
  const n = pts.length;
  let mx = (pts[n - 1][0] + pts[0][0]) / 2;
  let my = (pts[n - 1][1] + pts[0][1]) / 2;
  ctx.moveTo(mx, my);
  for (let i = 0; i < n; i++) {
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    ctx.quadraticCurveTo(cur[0], cur[1], (cur[0] + next[0]) / 2, (cur[1] + next[1]) / 2);
  }
  ctx.closePath();
  return pts;
}

/** 在轮廓内部生成一组扇形刻面（顶点 → 内部焦点） */
export function facetSegments(pts, focus, rnd, split = 1) {
  const segs = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const reps = Math.max(1, Math.round(split));
    for (let k = 0; k < reps; k++) {
      const t0 = k / reps;
      const t1 = (k + 1) / reps;
      const p0 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
      const p1 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
      const f = [
        focus[0] + range(rnd, -0.06, 0.06) * 8,
        focus[1] + range(rnd, -0.06, 0.06) * 8,
      ];
      segs.push({ tri: [p0, p1, f], edge: [p0, p1] });
    }
  }
  return segs;
}

/** 圆角矩形（只用于面板/按钮的外框，内部一定有材质细节） */
export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  return ctx;
}

/** 多边形填充 + 描边 */
export function fillPoly(ctx, pts, fill, stroke, lineWidth) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth || 1;
    ctx.stroke();
  }
}

/* ------------------------------------------------------------------ */
/* 笔触与有机形（牌面图案的地基：全部贝塞尔，不用直线拼接）              */
/* ------------------------------------------------------------------ */

/**
 * 书法笔触：沿一条折线生成「起笔细 → 行笔粗 → 收笔出锋」的带状轮廓。
 * 麻将牌上的横、竖、撇、捺与竹枝、云纹都用它画，所以线条有呼吸感，
 * 而不是等宽描边。
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<[number,number]>} pts 路径点（至少 2 个）
 * @param {object} opt {w0,w1,width,bulge,color,shadow}
 */
export function brushStroke(ctx, pts, opt = {}) {
  if (!pts || pts.length < 2) return;
  const w0 = opt.w0 ?? 0.35;          // 起笔宽度比例
  const w1 = opt.w1 ?? 0.12;          // 收笔宽度比例
  const width = opt.width ?? 6;       // 行笔最大宽度（px）
  const bulge = opt.bulge ?? 0.28;    // 中段加粗
  const n = pts.length;
  const left = [];
  const right = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    // 宽度剖面：两端收细，中段略鼓
    const prof = (w0 + (w1 - w0) * t) + Math.sin(Math.PI * t) * bulge;
    const half = (width * prof) / 2;
    const p = pts[i];
    left.push([p[0] - dy * half, p[1] + dx * half]);
    right.push([p[0] + dy * half, p[1] - dx * half]);
  }
  ctx.beginPath();
  ctx.moveTo(left[0][0], left[0][1]);
  for (let i = 1; i < n - 1; i++) {
    const mid = [(left[i][0] + left[i + 1][0]) / 2, (left[i][1] + left[i + 1][1]) / 2];
    ctx.quadraticCurveTo(left[i][0], left[i][1], mid[0], mid[1]);
  }
  ctx.lineTo(left[n - 1][0], left[n - 1][1]);
  // 收笔：直接接到右侧末点，形成出锋的尖
  for (let i = n - 1; i >= 1; i--) {
    const mid = [(right[i][0] + right[i - 1][0]) / 2, (right[i][1] + right[i - 1][1]) / 2];
    ctx.quadraticCurveTo(right[i][0], right[i][1], mid[0], mid[1]);
  }
  ctx.lineTo(right[0][0], right[0][1]);
  ctx.closePath();
  if (opt.shadow) {
    ctx.save();
    ctx.shadowColor = opt.shadow;
    ctx.shadowBlur = opt.shadowBlur ?? 2;
    ctx.fillStyle = opt.color || '#000';
    ctx.fill();
    ctx.restore();
  } else {
    ctx.fillStyle = opt.color || '#000';
    ctx.fill();
  }
}

/** 由三点式贝塞尔取一簇点，方便把 curve 喂给 brushStroke */
export function quadPoints(x0, y0, cx, cy, x1, y1, steps = 12) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    out.push([
      mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
      mt * mt * y0 + 2 * mt * t * cy + t * t * y1,
    ]);
  }
  return out;
}

/**
 * 玉珠：一颗有厚度感的球体（顶光 + 内散射 + 底缘反光）。
 * 用三段径向渐变叠出来，不是纯色圆。
 */
export function jadeSphere(ctx, x, y, r, opt = {}) {
  const rim = opt.rim || '#dfe9d8';
  const body = opt.body || '#2f8f6d';
  const deep = opt.deep || '#0d3b2c';
  const spec = opt.spec || 'rgba(255,255,255,0.9)';
  ctx.save();
  // 投影：贴在瓷面上的一圈软阴
  ctx.fillStyle = rgba(deep, 0.22);
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.24, r * 1.06, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();
  // 主体
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.34, r * 0.1, x, y, r);
  g.addColorStop(0, lighten(body, 0.55));
  g.addColorStop(0.5, body);
  g.addColorStop(0.86, deep);
  g.addColorStop(1, mix(deep, rim, 0.35));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  // 底缘反光（玉石的透光边）
  ctx.strokeStyle = rgba(rim, 0.5);
  ctx.lineWidth = Math.max(0.6, r * 0.13);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.93, Math.PI * 0.15, Math.PI * 0.82);
  ctx.stroke();
  // 高光
  const s = ctx.createRadialGradient(x - r * 0.34, y - r * 0.4, 0, x - r * 0.34, y - r * 0.4, r * 0.55);
  s.addColorStop(0, spec);
  s.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = s;
  ctx.beginPath();
  ctx.ellipse(x - r * 0.3, y - r * 0.36, r * 0.42, r * 0.3, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 竹节：一段带节箍与纵向纤维高光的原竹，顶端略收 */
export function bambooStalk(ctx, x, yTop, h, w, opt = {}) {
  const body = opt.body || '#2f8f6d';
  const deep = opt.deep || '#123f2f';
  const nodes = opt.nodes ?? 2;
  const r = w / 2;
  ctx.save();
  // 竹身（上下都收成圆头，侧面有明暗三带）
  const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
  g.addColorStop(0, deep);
  g.addColorStop(0.28, mix(body, deep, 0.35));
  g.addColorStop(0.5, lighten(body, 0.22));
  g.addColorStop(0.72, body);
  g.addColorStop(1, deep);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - r, yTop + r);
  ctx.quadraticCurveTo(x - r, yTop, x, yTop);
  ctx.quadraticCurveTo(x + r, yTop, x + r, yTop + r);
  ctx.lineTo(x + r, yTop + h - r);
  ctx.quadraticCurveTo(x + r, yTop + h, x, yTop + h);
  ctx.quadraticCurveTo(x - r, yTop + h, x - r, yTop + h - r);
  ctx.closePath();
  ctx.fill();
  // 节箍：每节的暗环 + 一道亮边
  for (let i = 1; i <= nodes; i++) {
    const ny = yTop + (h * i) / (nodes + 1);
    ctx.strokeStyle = rgba(deep, 0.85);
    ctx.lineWidth = Math.max(0.8, w * 0.14);
    ctx.beginPath();
    ctx.moveTo(x - r * 0.94, ny);
    ctx.quadraticCurveTo(x, ny + r * 0.42, x + r * 0.94, ny);
    ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', 0.35);
    ctx.lineWidth = Math.max(0.5, w * 0.08);
    ctx.beginPath();
    ctx.moveTo(x - r * 0.9, ny + w * 0.16);
    ctx.quadraticCurveTo(x, ny + r * 0.58, x + r * 0.9, ny + w * 0.16);
    ctx.stroke();
  }
  ctx.restore();
}

/** 披针形叶片：两条对称弧线夹出一片尖叶，可带中脉 */
export function leafBlade(ctx, x, y, len, wid, angle, opt = {}) {
  const fill = opt.fill || '#1d7d55';
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.42, -wid, len, 0);
  ctx.quadraticCurveTo(len * 0.42, wid, 0, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -wid, len, wid);
  g.addColorStop(0, lighten(fill, 0.3));
  g.addColorStop(1, darken(fill, 0.25));
  ctx.fillStyle = opt.grad === false ? fill : g;
  ctx.fill();
  if (opt.vein !== false) {
    ctx.strokeStyle = rgba('#ffffff', 0.28);
    ctx.lineWidth = Math.max(0.5, wid * 0.16);
    ctx.beginPath();
    ctx.moveTo(len * 0.06, 0);
    ctx.quadraticCurveTo(len * 0.55, -wid * 0.12, len * 0.94, 0);
    ctx.stroke();
  }
  ctx.restore();
}

/** 花瓣：一端圆、一端尖的卵形，围绕花心旋转摆放用 */
export function petalShape(ctx, x, y, len, wid, angle, opt = {}) {
  const fill = opt.fill || '#ffd0e0';
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.18, -wid, len * 0.82, -wid * 0.86, len, 0);
  ctx.bezierCurveTo(len * 0.82, wid * 0.86, len * 0.18, wid, 0, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, len, 0);
  g.addColorStop(0, darken(fill, 0.3));
  g.addColorStop(0.55, fill);
  g.addColorStop(1, lighten(fill, 0.42));
  ctx.fillStyle = g;
  ctx.fill();
  if (opt.notch) {
    // 梅花瓣外缘的小缺口，让花看起来不是「五片椭圆」
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(len, 0, wid * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

/**
 * 祥云 / 水纹：一条螺旋收拢的笔触 + 两朵小卷，用作风牌与背景纹样。
 * turns 越大卷得越紧，方向由 sign 控制。
 */
export function cloudScroll(ctx, x, y, r, opt = {}) {
  const turns = opt.turns ?? 1.55;
  const sign = opt.sign ?? 1;
  const color = opt.color || '#17457f';
  const steps = 26;
  const pts = [];
  const start = opt.start ?? 0;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = start + sign * t * turns * Math.PI * 2;
    const rad = r * (1 - 0.62 * t);
    pts.push([x + Math.cos(a) * rad, y + Math.sin(a) * rad]);
  }
  brushStroke(ctx, pts, {
    width: opt.width ?? r * 0.42,
    w0: 0.9,
    w1: 0.16,
    bulge: 0.1,
    color,
  });
  // 尾端拖出的一条云脚
  if (opt.tail !== false) {
    const last = pts[pts.length - 1];
    brushStroke(
      ctx,
      quadPoints(last[0], last[1], last[0] + r * 0.9, last[1] - r * 0.2, last[0] + r * 1.6, last[1] + r * 0.5, 10),
      { width: (opt.width ?? r * 0.42) * 0.72, color, w0: 0.5, w1: 0.06 }
    );
  }
}

/** 回纹 / 雷纹边框（面板与牌底的装饰，全由折角圆头的短笔触组成） */
export function keyFret(ctx, x, y, w, h, color, lw) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw || 1.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const u = Math.min(w, h) / 3;
  ctx.beginPath();
  ctx.moveTo(x, y + u);
  ctx.lineTo(x, y);
  ctx.lineTo(x + u * 2, y);
  ctx.lineTo(x + u * 2, y + u);
  ctx.lineTo(x + u, y + u);
  ctx.lineTo(x + u, y + u * 2);
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 光效                                                                */
/* ------------------------------------------------------------------ */

/**
 * 材质纹：一堆 45° 交叉的短斜笔触（冰裂纹 / 大漆绸纹）。
 * 平涂的瓷面、面板在缩略图尺度只是一块色，加上这种「两个方向都在变」的细纹，
 * 材质才立得住；调用方自己先 clip 到范围内。
 * @param {object} opt {count, len, width, color, alpha, seed, jitter}
 */
export function grainStreaks(ctx, x, y, w, h, opt = {}) {
  const rnd = rng(hash(opt.seed || "grain"));
  const count = opt.count || 46;
  const unit = Math.min(w, h) * (opt.len || 0.22);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(0.5, opt.width || 1);
  ctx.strokeStyle = rgba(opt.color || "#000000", opt.alpha == null ? 0.1 : opt.alpha);
  const jit = opt.jitter == null ? 0.3 : opt.jitter;
  for (let i = 0; i < count; i++) {
    const px = x + rnd() * w;
    const py = y + rnd() * h;
    const base = rnd() < 0.5 ? Math.PI / 4 : -Math.PI / 4;
    const a = base + (rnd() - 0.5) * jit;
    const len = unit * (0.55 + rnd() * 0.9);
    const dx = Math.cos(a) * len;
    const dy = Math.sin(a) * len;
    ctx.beginPath();
    ctx.moveTo(px - dx / 2, py - dy / 2);
    /* 三段折线：裂纹不是直尺线，中间两跳一点偏移 */
    for (let k = 1; k <= 3; k++) {
      const t = k / 3;
      const wob = (rnd() - 0.5) * len * 0.18;
      ctx.lineTo(px - dx / 2 + dx * t - Math.sin(a) * wob, py - dy / 2 + dy * t + Math.cos(a) * wob);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** 径向光斑（不加到 ctx.globalCompositeOperation 上，调用方自己控制） */
export function glowBlob(ctx, x, y, r, color, alpha = 1, inner = 0) {  const g = ctx.createRadialGradient(x, y, r * inner, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.45, rgba(color, alpha * 0.35));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** 四角星芒 */
export function sparkle(ctx, x, y, r, color, alpha = 1, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, rgba(color, 0));
  g.addColorStop(0.5, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-r * 0.09, -r, r * 0.18, r * 2);
  const g2 = ctx.createLinearGradient(-r, 0, r, 0);
  g2.addColorStop(0, rgba(color, 0));
  g2.addColorStop(0.5, rgba(color, alpha));
  g2.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g2;
  ctx.fillRect(-r, -r * 0.09, r * 2, r * 0.18);
  ctx.restore();
}

/** 线性渐变带（光柱/扫光） */
export function beam(ctx, x0, y0, x1, y1, width, color, alpha) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, rgba(color, 0));
  g.addColorStop(0.5, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  ctx.save();
  ctx.strokeStyle = g;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.restore();
}

/** 简单 1D 值噪声（背景岩壁用），返回 0..1 */
export function valueNoise(seed) {
  const r = rng(seed);
  const table = new Float32Array(512);
  for (let i = 0; i < 512; i++) table[i] = r();
  return function n(x) {
    const i = Math.floor(x) & 511;
    const f = x - Math.floor(x);
    const a = table[i];
    const b = table[(i + 1) & 511];
    const t = f * f * (3 - 2 * f);
    return a + (b - a) * t;
  };
}

/** 2D fbm 噪声（岩壁纹理/矿脉） */
export function fbm(noise, x, y, octaves = 4, lacunarity = 2.1, gain = 0.5) {
  let amp = 1;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x * freq + y * freq * 0.37 + o * 91.7);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

/** 创建离屏画布（优先 OffscreenCanvas，回退到 img/canvas） */
export function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** 取离屏画布的 2D 上下文 */
export function ctx2d(canvas) {
  const c = canvas.getContext('2d');
  if (c) {
    c.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in c) c.imageSmoothingQuality = 'high';
  }
  return c;
}
