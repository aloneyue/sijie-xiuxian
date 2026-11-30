/* ============================================================
 * tools/生成敌人重配.mjs —— 按《敌人重配表_v2》重写 js/data/敌人.js
 *
 * 为什么用生成器而不是手改 46 行：
 *   ① 46 只怪的「气血/防御/攻击力/战力」都是同一条公式算出来的（四维 × 系数），
 *      手改必然手抖；生成器保证同一条公式、同一次取整。
 *   ② 以后调系数（配置.敌人重配）只要重跑一遍，不会出现「改了 30 只忘了 16 只」。
 *   ③ 每只怪的「阶」来自设计稿那一列，写死在下面的 阶表 里，可核对。
 *
 * 用法：node tools/生成敌人重配.mjs          → 重写 js/data/敌人.js
 *      node tools/生成敌人重配.mjs --看      → 只打印，不写文件
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const 根目录 = path.resolve(本目录, '..');

/* 设计稿《敌人重配表_v2》「说明」列：每只怪按几阶推 */
const 阶表 = {
    'N-01': 1, 'N-02': 3, 'N-03': 3, 'N-04': 4, 'N-05': 5, 'N-06': 5, 'N-07': 7, 'N-08': 8,
    'N-09': 10, 'N-10': 11, 'N-11': 12, 'N-12': 13, 'N-13': 14, 'N-14': 15, 'N-15': 16,
    'N-16': 17, 'N-17': 18,
    'N-18': 19, 'N-19': 20, 'N-20': 21, 'N-21': 22, 'N-22': 23, 'N-23': 24, 'N-24': 25,
    'N-25': 27, 'N-26': 28, 'N-27': 30, 'N-28': 32, 'N-29': 34, 'N-30': 36, 'N-31': 36,
    'N-51': 12, 'N-52': 13, 'N-53': 13, 'N-54': 13, 'N-55': 18, 'N-56': 18, 'N-57': 23,
    'N-58': 20, 'N-59': 25, 'N-60': 27, 'N-61': 28, 'N-62': 33, 'N-63': 34, 'N-64': 36,
    'N-99': -1      // 调试木桩：跟玩家同阶
};

/* 跨阶特例：机械套公式会把这几个 BOSS 压到跟杂鱼一个强度，人工抬一档。
 *   理由是它们的设计位置（终局 BOSS / 事件最终战 / 万兽岭之主），不是数值随意加。 */
function 取特例(编号) {
    const 表 = (配置.敌人重配 && 配置.敌人重配.特例) || {};
    return 表[编号] || { 气血: 1, 攻击: 1 };
}

/* ---------------- 沙箱加载（拿 数值.取四维 / 基础攻击 / 裸装战力） ---------------- */
function 造元素() {
    return {
        id: '', innerHTML: '', textContent: '', value: '', disabled: false,
        style: {}, dataset: {}, children: [],
        classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
        appendChild(c) { return c; }, addEventListener() { }, removeEventListener() { },
        closest() { return null; }, querySelector() { return 造元素(); }, querySelectorAll() { return []; },
        focus() { }
    };
}
function 加载() {
    const 存 = {};
    const sandbox = {
        console, setTimeout() { }, clearTimeout() { },
        localStorage: {
            getItem(k) { return Object.prototype.hasOwnProperty.call(存, k) ? 存[k] : null; },
            setItem(k, v) { 存[k] = String(v); }, removeItem(k) { delete 存[k]; }
        },
        document: {
            readyState: 'loading', body: 造元素(),
            getElementById() { return 造元素(); }, querySelector() { return 造元素(); },
            querySelectorAll() { return []; }, createElement() { return 造元素(); }, addEventListener() { }
        },
        location: { href: 'file:///index.html' }, navigator: { userAgent: 'node' },
        addEventListener() { }, removeEventListener() { }, dispatchEvent() { return true; }
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext('var window = this;', ctx);
    vm.runInContext('Math.random = function(){ return 0.5; };', ctx);
    const html = fs.readFileSync(path.join(根目录, 'index.html'), 'utf8');
    for (const m of html.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)) {
        vm.runInContext(fs.readFileSync(path.join(根目录, m[1]), 'utf8'), ctx, { filename: m[1] });
    }
    return ctx.四界 || sandbox.四界;
}

const 四界 = 加载();
const 数值 = 四界.数值;
const 配置 = 四界.数据.配置;
const 配 = 配置.敌人重配 || {};

const 气血系 = 配.气血系数 === undefined ? 0.7 : 配.气血系数;
const 攻击系 = 配.攻击系数 === undefined ? 0.6 : 配.攻击系数;
const 战力系 = 配.战力系数 === undefined ? 0.6 : 配.战力系数;

/** 取该阶所属段的系数（有 按段 覆盖就用覆盖）
 *  v1.12.0：再乘「段首加码」——同一段里，刚升进来的玩家（段首）手上只是低 Lv 装备，
 *   而敌人是按阶绝对数值的；如果不补，段首永远 100%、段末才 50%。
 *   加码 = 1 + 段首加码 × (1 − 段内进度)，到段末正好归 0。
 */
function 段内进度(阶) {
    const 起 = 阶 <= 9 ? 1 : (阶 <= 18 ? 10 : (阶 <= 27 ? 19 : 28));
    const 止 = 阶 <= 9 ? 9 : (阶 <= 18 ? 18 : (阶 <= 27 ? 27 : 36));
    return 止 > 起 ? Math.max(0, Math.min(1, (阶 - 起) / (止 - 起))) : 1;
}
function 段系数(阶) {
    const 段 = 阶 <= 9 ? '练气' : 阶 <= 18 ? '筑基' : 阶 <= 27 ? '金丹' : '元婴';
    const 覆 = (配.按段 || {})[段] || {};
    const 阶覆 = (配.按阶 || {})[String(阶)] || (配.按阶 || {})[阶] || {};
    const 加 = 1 + (Number(配.段首加码) || 0) * (1 - 段内进度(阶));
    return {
        气血: (覆.气血 === undefined ? 气血系 : 覆.气血) * 加 * (阶覆.气血 === undefined ? 1 : 阶覆.气血),
        攻击: (覆.攻击 === undefined ? 攻击系 : 覆.攻击) * 加 * (阶覆.攻击 === undefined ? 1 : 阶覆.攻击)
    };
}

function 数(v) { return Math.max(1, Math.round(v)); }

/* 直接拿「原始文本」逐列处理：特性/说明/属性这些一个字都别碰，
 * 免得重新拼装时把 受击减防(1%,5,稳压) 这种参数顺序拼错。 */
const 原始文本 = String(四界.数据.原始.敌人 || '');
const 原始行们 = 原始文本.split(/\r?\n/).map(function (l) { return l.trim(); });
/* 列序按**表头**解析（不写死下标）：表头改了列也不会错位。 */
const 表头行 = 原始行们.filter(function (l) { return l.charAt(0) === '#' && l.indexOf('|') >= 0; })[0] || '';
const 列名 = 表头行.replace(/^#+\s*/, '').split('|').map(function (x) { return x.trim(); });
function 取列(段, 名) {
    const i = 列名.indexOf(名);
    return i < 0 ? '' : (段[i] === undefined ? '' : 段[i]);
}

const 行们 = [];
原始行们.filter(function (l) { return l && l.charAt(0) !== '#'; }).forEach(function (原行) {
    const 段 = 原行.split('|').map(function (x) { return x.trim(); });
    const 编号 = 取列(段, '编号');
    const 阶 = 阶表[编号];
    if (阶 === undefined) throw new Error('阶表 少了 ' + 编号 + '（' + 取列(段, '名称') + '）');
    let 气血, 防御, 攻击力, 战力;
    if (阶 < 0) {
        气血 = 0; 防御 = 0; 攻击力 = 0; 战力 = -1;      // 木桩：运行时按玩家阶生成
    } else {
        /* v1.12.0 三层结构：敌人也按「同阶裸装派生」取基准值 × 系数
         *   气血上限 × 0.7、防御力沿用、攻击力 × 0.6
         */
        const 派 = 数值.裸装派生(阶);
        const 特 = 取特例(编号);
        const 段 = 段系数(阶);
        气血 = 数((派.气血上限 || 0) * 段.气血 * 特.气血);
        防御 = 数((派.防御力 || 0) * 特.攻击);
        攻击力 = 数((派.攻击力 || 0) * 段.攻击 * 特.攻击);
        战力 = 数(数值.裸装战力(阶) * 战力系 * ((特.气血 + 特.攻击) / 2));
    }
    行们.push([
        编号, 取列(段, '名称'), String(阶), String(战力), String(攻击力),
        String(气血), 取列(段, '蓝量') || '0', String(防御),
        取列(段, '防御%'), 取列(段, '速度'),        // 防御% / 速度：原样
        '0',                                      // 武器伤害：已并入「攻击力」
        取列(段, '招式系数%'),                     // 招式系数%：原样
        取列(段, '特性'),                          // 特性：原样（一个字不改）
        取列(段, '说明'),                          // 说明：原样
        取列(段, '属性') || '无', 取列(段, '体质') || '无'
    ].join('|'));
});

const 头 = [
    '# 编号|名称|阶|战力|攻击力|气血|蓝量|防御力|防御%|速度|武器伤害|招式系数%|特性|说明|属性|体质'
];

const 文本 = `/* ============================================================
 * 敌人.js —— 一行一条（敌人表与控制效果表 v1 的 25 个 + 事件卡专用 10 个 + 秘境/终局 11 个）
 * 字段顺序（v1.12.0：新增「阶」「攻击力」两列）：
 *   编号|名称|阶|战力|攻击力|气血|蓝量|防御力|防御%|速度|武器伤害|招式系数%|特性|说明|属性|体质
 *
 * v1.12.0 为什么加这两列：
 *   · 「攻击力」——伤害公式改成 伤害 = 攻击力 × (1 + 招式系数 + 伤害加成)，
 *     旧表只有「战力」和「武器伤害」，没有攻击力，算不出伤害。
 *     本列 = 基础攻击(该怪阶) × 0.6（配置.敌人重配.攻击系数）。
 *   · 「阶」——敌人战力换成综合评分后，旧的「战力反推阶」公式（校准在境界战力上）不再准，
 *     境界压制要个准数，所以显式标阶。设计稿《敌人重配表_v2》每只怪都写了「按 N 阶推」。
 *   · 「武器伤害」列保留但一律 0：它已经并进「攻击力」，再填会重复加。
 *   · 气血 = 同阶四维气血 × 0.7、防御 = 同阶四维防御力（沿用）、战力 = 同阶裸装综合战力 × 0.6。
 *   · 敌人也穿 60% 装备，那部分**写在 战斗.js 建敌人 的地方**（按段折成比例加），不占本表列。
 *   · 本文件由 tools/生成敌人重配.mjs 生成，手改会被下一次生成覆盖。
 *
 * 特性写法（括号里按顺序填）：
 *   单次伤害上限(25%)        石肤
 *   每回合回复(3%)           不灭
 *   防御力加成(10%)          厚甲
 *   速度加成(10%)            疾行
 *   吸血(20%)                嗜血
 *   命中减速(20%,2,减速)     命中缠绕(30%,2,缠绕)    命中灼烧(3,6%,灼烧)
 *   命中流血(3,4%,流血)      命中沉默(2,沉默)        命中眩晕(20%,1,眩晕)
 *   命中冰封(25%,1,冰封)     低血增伤(30%,30%,低血增伤)   狂暴(30%,30%,15%)
 *   开局胆怯(2,胆怯)         低血求饶(20%,求饶)      非致命
 * 战力写 -1 = 与玩家同阶（调试木桩）
 * ============================================================ */
(function (根) {
    'use strict';
    const 四界 = 根.四界 = 根.四界 || {};
    四界.数据 = 四界.数据 || {};
    四界.数据.原始 = 四界.数据.原始 || {};

    四界.数据.原始.敌人 = [
${头.concat(行们).map(function (l) { return "        '" + l.replace(/'/g, "\\'") + "'"; }).join(',\n')}
    ].join('\\n');
})(typeof window !== 'undefined' ? window : globalThis);
`;

if (process.argv.indexOf('--看') >= 0) {
    console.log(行们.join('\n'));
} else {
    fs.writeFileSync(path.join(根目录, 'js', 'data', '敌人.js'), 文本, 'utf8');
    console.log('已重写 js/data/敌人.js：' + 行们.length + ' 只');
}

/* 顺带把「谁被手工抬过」打印出来，方便写变更记录 */
const 抬过 = Object.keys((配置.敌人重配 && 配置.敌人重配.特例) || {}).filter(k => 阶表[k] !== undefined);
console.log('跨阶特例（人工抬档）：' + 抬过.map(function (k) {
    const t = 配置.敌人重配.特例[k];
    return k + '（血 ×' + t.气血 + ' / 攻 ×' + t.攻击 + '）';
}).join('；'));
