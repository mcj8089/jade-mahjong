/**
 * JADE MAHJONG · 云玉麻将 · 全局游戏配置
 * =====================================================================
 * 所有可调参数集中在这里：舞台尺寸、牌与堆叠的几何、规则开关、牌面清单、
 * 布局引用、特效强度、音量、资源清单、主题配色。
 * 改手感 / 改美术 / 改音量都不需要动 src/ 里的代码。
 *
 * ⚠ 玩法红线（对齐原作 Mahjongg Solitaire: Legends）：
 *   - 144 张牌 / 副，牌堆构成固定（34 种常规牌 ×4 + 4 花牌 + 4 季牌）；
 *   - 「自由牌」判定 = 上方无遮挡 且 左右至少一侧无相邻牌；
 *   - 花牌四张互配、季牌四张互配，其余必须同面值；
 *   - 顶部三读数 = 可配对数 / 得分 / 剩余牌数。
 *   以上判定写在 src/game/rules.js，本文件只提供表现层数值。
 * =====================================================================
 */

/* ------------------------------------------------------------------ */
/* 舞台（固定横屏 16:9，等比缩放适配任意窗口）                          */
/* ------------------------------------------------------------------ */

/** 逻辑舞台。原作是横屏满幅，这里同样禁止竖屏。 */
export const STAGE = { w: 1280, h: 720 };

/* ------------------------------------------------------------------ */
/* 牌的几何                                                             */
/* ------------------------------------------------------------------ */

/**
 * 一张牌在网格里占 2×2 个「半格」，所以半格 = 牌面宽/高的一半。
 * 这样既能摆出经典麻将布局里的半张错位，判定也只需要整数比较。
 *
 * - face：牌面（瓷面）尺寸；
 * - depth：牌体厚度（右下方的挤出侧面，用 jade 侧色绘制）；
 * - layerDX / layerDY：每升高一层，牌往左上偏移多少（营造立体堆叠）。
 *
 * 同层牌之间不留缝：牌与牌之间的分隔由瓷面圆角 + 描边自己完成，
 * 一旦再留缝，「被压住」的判定（整数格）和看到的边界就对不齐了。
 */
export const TILE = {
  face: { w: 54, h: 72 },
  depth: 9,
  /**
   * 层偏移：每升高一层往左上挪这么多。
   * 纵向步长远大于横向 —— 玩家靠「上层的牌在下层的牌右下方投出的那道影」
   * 来读堆叠，纵向步长太小时三层会糊成一层。
   */
  layerDX: -7,
  layerDY: -11,
  /** 半格边长 = face/2，布局坐标以它为单位 */
  get unitX() {
    return this.face.w / 2;
  },
  get unitY() {
    return this.face.h / 2;
  },
  /** 圆角半径（相对牌宽） */
  radius: 0.16,
};

/**
 * 棋盘在舞台里的锚点。
 * 原作把牌堆摆在正中偏上，顶部留给三枚读数、右侧留给三枚圆钮，
 * 所以这里用「中心 + 偏移」而不是简单居中。
 */
export const BOARD = {
  /** 布局包围盒中心相对舞台中心的偏移（x 左移让位给右侧按钮列） */
  offsetX: -26,
  offsetY: 16,
  /** 牌堆在舞台上的最小/最大缩放（窄窗口时整体缩小，判定坐标系不变） */
  scaleMin: 0.62,
  scaleMax: 1.0,
  /** 牌堆落地的软阴影 */
  shadow: { alpha: 0.34, blur: 26, dy: 10 },
};

/* ------------------------------------------------------------------ */
/* 规则（判定层读取，禁止为了「好玩」改动）                             */
/* ------------------------------------------------------------------ */

export const RULES = {
  /** 一副牌的总张数（34×4 + 4 花 + 4 季） */
  deckSize: 144,
  /** 花牌组 / 季牌组：组内四张互配 */
  groupMatch: true,
  /** 自由牌判定：左右两侧各允许多大的错位仍算「贴住」 */
  sideTolerance: 0,
  /** 一次撤销能回退的对数上限（0 = 不限，与原作一致） */
  undoLimit: 0,
  /** 提示次数：Zen 模式不限；Daily 模式每次对局扣一条命 */
  hintUnlimitedInZen: true,
  /** 配对得分 */
  score: {
    pair: 100,          // 每配成一对
    flowerBonus: 60,    // 花/季牌额外奖励（原作把花牌当加分项）
    streakStep: 25,     // 连击每多一步的加成
    streakWindowMs: 4200, // 连击判定窗口
    streakMax: 8,       // 连击封顶步数
    clearBonus: 1200,   // 清空牌桌
    timeBonusPerSec: 4, // 结算时按剩余时间折算（仅 Daily）
  },
  /** 每日挑战：日期种子 + 10 分钟 + 3 次机会（与原作一致） */
  daily: { minutes: 10, attempts: 3 },
  /** 无解检测：剩余牌数 > 0 且可配对数 == 0 即判死 */
  detectStuck: true,
};

/* ------------------------------------------------------------------ */
/* 牌面清单                                                             */
/* ------------------------------------------------------------------ */

/**
 * 牌的「面值」决定能不能配。group 相同即可配（花/季四张同组互配）。
 * 渲染端 src/art/faces.js 按 kind + rank 画对应图案，全部原创绘制。
 *
 * kind:
 *   dot      筒子（圆点，1-9）
 *   bam      条子（竹节，1-9，1 条是雀鸟）
 *   char     万子（汉字数字 + 萬）
 *   wind     风牌（東南西北）
 *   dragon   三元牌（中 / 發 / 白）
 *   flower   花牌（梅兰菊竹，四张互配）
 *   season   季牌（春夏秋冬，四张互配）
 */
export const SUITS = [
  { kind: 'dot', ranks: 9, copies: 4, group: (r) => `dot${r}` },
  { kind: 'bam', ranks: 9, copies: 4, group: (r) => `bam${r}` },
  { kind: 'char', ranks: 9, copies: 4, group: (r) => `char${r}` },
  { kind: 'wind', ranks: 4, copies: 4, group: (r) => `wind${r}` },
  { kind: 'dragon', ranks: 3, copies: 4, group: (r) => `dragon${r}` },
  { kind: 'flower', ranks: 4, copies: 1, group: () => 'flower' },
  { kind: 'season', ranks: 4, copies: 1, group: () => 'season' },
];

/** 风牌与三元牌的字面（渲染用，也是 i18n 之外的固定符号） */
export const WIND_GLYPHS = ['東', '南', '西', '北'];
export const DRAGON_GLYPHS = ['中', '發', ''];
export const FLOWER_GLYPHS = ['梅', '蘭', '菊', '竹'];
export const SEASON_GLYPHS = ['春', '夏', '秋', '冬'];

/* ------------------------------------------------------------------ */
/* 布局（见 config/levels.js，这里只做引用）                            */
/* ------------------------------------------------------------------ */

export { LAYOUTS, LAYOUT_COUNT, layoutById, dailyLayoutForDate } from './levels.js';
import { LAYOUTS as LAYOUT_TABLE } from './levels.js';

/* ------------------------------------------------------------------ */
/* 表现层：特效与动效                                                   */
/* ------------------------------------------------------------------ */

export const FX = {
  /** 选中反馈：牌面抬起 + 描边流光 */
  select: { lift: 6, ms: 150, ringMs: 1400 },
  /** 配对消除：两张牌相向飞起、碎裂成玉屑 */
  match: {
    flyMs: 340,
    spin: 0.5,
    shards: 16,
    shardLifeMs: 760,
    flashMs: 220,
    ringMs: 520,
  },
  /** 提示：一对牌呼吸高亮 */
  hint: { ms: 2600, pulses: 3, tint: '#7ff0d0' },
  /** 无效点击：轻晃 + 闷响 */
  reject: { shakePx: 4, ms: 220 },
  /** 连击飘字 */
  pop: { risePx: 46, ms: 900 },
  /** 胜利演出：满屏花瓣与玉光 */
  win: { petals: 90, ms: 2600 },
  /** 无解演出 */
  stuck: { dimMs: 700 },
  /** 常驻氛围：飘落花瓣、浮动光尘、灯笼呼吸 */
  ambient: { petals: 22, motes: 34, lanternPulseMs: 5200 },
};

/** 渲染细节开关 */
export const RENDER = {
  /** 每张牌最多同时存在的动画数（低端机保护） */
  maxSprites: 320,
  dprMax: 2,
  vignette: 0.42,
  /** 牌面缓存分辨率倍率（1 = 直接按逻辑尺寸画，2 = 超采样后缩回） */
  faceSupersample: 2,
  /**
   * 层级可读性（纯表现层，判定一个字节都不看它）：
   * 麻将最容易看错的只有两件事 —— 「这张牌压在第几层」和「我现在拿不拿得动它」，
   * 所以给每层同时上三种线索：高度明暗梯次、上层压下来的接触硬影、鼠标悬停圈。
   *
   * - toneMax：最底层的冷压量，往上逐层变亮 → 一眼读出一摞牌的高度梯次；
   * - contact / contactAlpha：上层牌的轮廓往背光方向偏移 contact 个层步长，
   *   与下层牌露出的那截边求交后压成一道硬边暗带 → 「谁压着谁」不用猜；
   *   交叠条件与 rules.overlapsArea 完全一致，看到的压盖永远等于判定的压盖。
   * - hover：桌面鼠标悬停时圈出命中的到底是哪一张，青 = 拿得动，赭 = 还压着。
   */
  depth: {
    toneMax: 0.2,
    toneInk: '#06222c',
    /** 接触影：上层牌轮廓往背光方向挪 contact × 层步长，压在下层牌上形成暗带 */
    contact: 0.55,
    contactAlpha: 0.5,
    hover: true,
    hoverFree: '#7fe9c8',
    hoverLocked: '#d08a52',
  },
  /**
   * 瓷面冰裂纹：象牙白瓷如果只有一层渐变，缩到 54px 就是一块平涂。
   * 压一堆 45° 交叉的细纹（暗纹 + 亮纹各一遍），瓷的「开片」质感才出来。
   * - count：每遍的条纹数；alpha：暗/亮两遍的浓度。
   */
  faceGrain: {
    count: 22,
    darkAlpha: 0.07,
    lightAlpha: 0.06,
    len: 0.15,
  },
};

/* ------------------------------------------------------------------ */
/* 音量与音频                                                           */
/* ------------------------------------------------------------------ */

export const AUDIO = {
  master: 0.9,
  bgm: 0.4,
  sfx: 0.8,
  /** 与多数浏览器策略一致：首次交互前静音 */
  defaultEnabled: true,
};

/* ------------------------------------------------------------------ */
/* 资源清单                                                             */
/* ------------------------------------------------------------------ */

export const ASSETS = {
  images: {
    keyart: 'assets/images/keyart.jpg',
    ogCover: 'assets/images/og-cover.jpg',
    logo: 'assets/images/logo.png',
    thumbnail: 'assets/images/thumbnail.jpg',
    favicon: 'assets/images/favicon.png',
    appIcon: 'assets/images/app-icon.png',
    gameplay: 'assets/images/gameplay.gif',
    screenshots: [
      'assets/images/screenshot-1.png',
      'assets/images/screenshot-2.png',
      'assets/images/screenshot-3.png',
    ],
  },
  audio: {
    base: 'assets/audio/',
    sfx: [
      'ui_click', 'ui_hover', 'ui_open', 'ui_close', 'ui_back', 'ui_error',
      'tile_pick', 'tile_drop', 'match_soft', 'match_pair', 'match_flower',
      'streak', 'undo', 'hint', 'peek_on', 'peek_off',
      'win', 'lose', 'stuck', 'countdown', 'start',
    ],
    bgm: ['moonlit_theme', 'moonlit_deep', 'moonlit_menu', 'moonlit_daily'],
  },
};

/* ------------------------------------------------------------------ */
/* 主题（材质与配色 —— 全部原创，与原作「宝蓝 + 赤金 + 橙边牌」区分）    */
/* ------------------------------------------------------------------ */

export const PALETTE = {
  /** 夜空：月华青 → 暮紫 */
  sky: ['#071a24', '#0e2b39', '#241435'],
  moon: '#f6f0d8',
  mist: '#8fd8d0',
  /** 牌：瓷面白 → 玉绿侧 → 紫檀底 */
  tileFace: ['#fdfaf1', '#f0e9d8', '#dcd2bd'],
  tileRim: '#a8e6c8',
  tileSide: '#2f8f6d',
  tileSideDeep: '#175443',
  tileShadow: '#08131a',
  /** 墨色：牌面图案用的三色墨 */
  inkRed: '#b7263c',
  inkGreen: '#12734a',
  inkBlue: '#17457f',
  inkGold: '#b8862c',
  /** UI：大漆面板 + 贝母描边 + 铜饰 */
  panel: ['#123039', '#0a1f27'],
  panelEdge: '#d9b45c',
  inlay: '#cfeee6',
  bronze: '#c98f3a',
  accent: '#5fe3b7',
  accent2: '#ffd479',
  danger: '#e0596b',
  text: '#f3ece0',
  textDim: '#9fb6b8',
};

/** 布局选择页 / 牌桌页的氛围差异（仅表现层） */
export const THEMES = {
  default: { sky: PALETTE.sky, tint: PALETTE.accent, deep: '#071a24' },
  tiers: [
    { name: 'dusk', from: 0, tint: '#5fe3b7', deep: '#071a24', labelKey: 'tier_dusk' },
    { name: 'moonrise', from: 1, tint: '#9ecbff', deep: '#0b1c33', labelKey: 'tier_moonrise' },
    { name: 'plum', from: 2, tint: '#ff9fc4', deep: '#241435', labelKey: 'tier_plum' },
  ],
};

/* ------------------------------------------------------------------ */
/* 输入（桌面鼠标为主，移动端点击；麻将没有键盘操作，保留快捷键）        */
/* ------------------------------------------------------------------ */

export const INPUT = {
  /** 双击同一张牌 = 取消选中 */
  tapToggle: true,
  /** 误点非自由牌时给一次轻晃反馈 */
  rejectFeedback: true,
  /** 触控目标放大半径（逻辑像素）：牌只有 54×72，手指需要更宽容的命中框
      小屏放热区由 styles.css 的 @media (max-width: 900px) 负责（圆钮 56→66px）。 */
  touchPadPx: 6,
};

/* ------------------------------------------------------------------ */
/* 汇总导出                                                             */
/* ------------------------------------------------------------------ */

export const GAME_CONFIG = {
  meta: {
    id: 'jade-mahjong',
    saveKey: 'jademahjong.save.v1',
    title: 'JADE MAHJONG',
    titleZh: '云玉麻将',
    subtitle: 'Moonlit Mahjong Solitaire',
    subtitleZh: '月夜对牌',
    studio: 'Pipy Games',
    site: 'https://pipygames.com',
    canonical: 'https://pipygames.com/games/jade-mahjong/',
    shareBase: 'https://pipygames.com/games/jade-mahjong/',
    version: '1.0.0',
    category: 'board',
  },
  stage: STAGE,
  tile: TILE,
  board: BOARD,
  rules: RULES,
  suits: SUITS,
  layouts: LAYOUT_TABLE,
  fx: FX,
  render: RENDER,
  audio: AUDIO,
  assets: ASSETS,
  palette: PALETTE,
  themes: THEMES,
  input: INPUT,
};

export default GAME_CONFIG;
