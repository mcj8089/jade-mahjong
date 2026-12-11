# Jade Mahjong · 云玉麻将

**在线体验 / Play online:** https://pipygames.com/games/jade-mahjong-clear-the-moonlit-table-ubos

十二月过了一半，接下来几周大概会出现在各种牌桌上的那种时刻——只不过这次是单人版：一副 144 张的牌堆叠成塔，你一张一张往外抽，抽到桌面上清空为止。

没有对家、不用背番种、不用算嘴，规则只有一条：**两张自由牌、同一花色，就能配掉**。

![poster](./poster.jpg)

## 技术上值得看的几处

### 1. "自由牌"这个判定，是整个游戏的命门

```js
/* 这是「绝对不能改」的那一层。三条规则来自原作：
 *
 *  1) 自由牌：上方没有任何活牌压住，**且**左右两侧至少有一侧没有贴着的活牌。
 *     牌占 2×2 个半格，所以「贴着」= 同一层、水平边缘相接（或交叠）、垂直区间有重叠。
 *  2) 配对：两张牌的 group 相同即可消。花牌四张同组、季牌四张同组，
 *     其余 34 种面值各自成组。
 *  3) 可配对数（Open Matches）：当前所有自由牌里，能配成对的「组合数」，
 *     顶部读数与无解判定都读它。
 *
 * 所有函数都是纯函数：只读 tiles，不改状态。
 */
```

难点全在第一句的"至少有一侧"。牌是 2×2 半格，所以"贴着"不是简单的坐标相邻，而是同层水平边缘相接或交叠、并且垂直区间有重叠——一个斜着压过来的牌也能把你锁住。

这段写成纯函数（只读 `tiles`，不改状态）带来的好处很实际：撤销、自动演示、无解判定、教程高亮，全部复用同一份逻辑，不用各写一套。

### 2. 演示是"真的在点"，不是录屏

```js
/**
 * 两个用途，都不影响真人对局：
 *   1. 菜单背景：牌桌自己慢慢消，看起来像有人在玩；
 *   2. GIF / 截图录制：喂固定步长就能得到确定的一段对局。
 *
 * 走的是真实点击路径（先点第一张 = 选中，再点第二张 = 配对），
 * 所以录出来的画面和手点完全一致，不会出现「演示专属」的画法。
 * 顺序取自 board.solution（保证可解的发牌顺序），因此永远能消到空桌。
 */
```

菜单背景里那张"自己会消的牌桌"不是视频，是 AI 在跑真实输入。发牌时 `board.solution` 已经记下了一条能清空的路径，演示只是照着走。这条设计顺手解决了三个问题：菜单不空、宣传素材不用手录、还能当自动化冒烟测试用（走到空桌 = 发牌和判定都没坏）。

### 3. 每种牌面只画一次

```js
/* 一帧的顺序：月夜背景 → 牌桌台座 → 牌（按 z→gy→gx，压盖关系与命中一致）
 * → 飞行中的牌 → 粒子 → 暗角。
 *
 * 牌本体来自 tiles.js 的离屏缓存（每种面值 × 每种尺寸只画一次），
 * 这里只负责「放在哪、抬多高、亮不亮、什么时候碎」。
 * 消除后的两张牌不会立刻消失：它们被搬进 flying 列表继续画到动画结束，
 * 所以画面和判定可以各走各的，互不等待。
 */
```

两个细节值得抄：

- 牌面走离屏 canvas 缓存，144 张牌每帧只是 drawImage，不是重画花纹；
- 消除后的牌进 `flying` 列表继续画完动画，判定立刻把它当"已消失"——**表现和逻辑解耦**，动画再花哨也不会拖慢判定，手感不会因为特效而变黏。

绘制顺序 `z→gy→gx` 和命中顺序一致，这点很关键：看得见的那张就是你点得中的那张。

### 4. 没有引擎

项目里没有 Phaser、没有 PixiJS，`src/art/renderer.js` + `scene.js` 自己管一帧的合成顺序、自己写输入拾取、自己做粒子。`src/` 二十多个文件，`rules.js` 只有 4KB——最该读懂的那部分被压到了最小。

## 技术栈 · Tech stack

- 引擎 / Engine: **原生 Canvas 2D**（无游戏框架，自写渲染管线与输入拾取）
- 语言 / Language: **JavaScript（原生 ES Modules）+ HTML + CSS**，中英双语（`src/core/i18n.js`）
- 渲染: 离屏 canvas 缓存牌面，按 `z→gy→gx` 合成，飞行牌独立图层
- 玩法: `src/game/rules.js`（纯函数判定）· `board.js` 发牌与可解性 · `autoplay.js` 真实点击演示
- 平台: `src/sdk/*`（PipySDK）、`core/save.js`（进度与统计）、`core/ads.js`、`ui/share.js`

## 目录 · Layout

```
index.html            入口
config/               game.config.js 舞台与牌面清单 · levels.js 布局 · locales.js 文案
src/main.js           启动
src/game/             rules 判定 · board 发牌 · deck 牌堆 · game 流程 · autoplay 演示 · input
src/art/              tiles 牌面 · faces 花色 · renderer 合成 · scene 场景 · fx 特效 · ui_art
src/core/             save · audio · ads · i18n · domain
src/ui/               ui · tutorial · share
assets/               背景、音效、字体
```

## 开源协议 · License

**MIT License**，见 [LICENSE](./LICENSE)。

**使用时请注明来源 / Attribution required.** 复制、分发、修改、二次发布（含商用）都必须保留版权与许可声明，并注明来源：

- 项目 / Project: Jade Mahjong
- 作者 / Author: PipyGames（mcj8089）
- 原仓库 / Source: https://github.com/mcj8089/jade-mahjong
- 在线体验 / Play: https://pipygames.com/games/jade-mahjong-clear-the-moonlit-table-ubos

去除版权声明、作者署名或来源链接的使用方式不被授权。
Removing the copyright notice, author credit or source link is not permitted.

## 本地运行 · Run locally

```bash
python -m http.server 8080
# 或 npx serve .
# 打开 http://localhost:8080
```

ES Module 必须走 http，`file://` 直接打开会被 CORS 拦住。

> 不想搭环境就去 https://pipygames.com/games/jade-mahjong-clear-the-moonlit-table-ubos 直接玩。