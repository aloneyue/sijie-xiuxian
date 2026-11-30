/* ============================================================
 * tools/生成装备表.mjs —— 按 docs/设计稿/装备清单_v1.md 生成 js/data/装备.js（125 件）
 *
 * 为什么用生成器：125 行手抄必错，而且「百分比加成 → 平值」要按该段起点阶算一遍，
 *   以后设计稿改一个区间，重跑一次就同步。
 *
 * 字段（16 列，比旧表多一个 Lv——「按 Lv 穿装备」和「同段随 Lv 抬升」都要它）：
 *   编号|名称|部位|境界档|品质|武器伤害|气血|蓝量|防御力|防御%|速度|价格|贡献价|说明|套装|Lv
 *
 * 几个约定（都在变更记录里写了理由）：
 *   · 名称一律「（待填）」，只有练气段把旧表里有特色文案的 12 件名字/文案保留下来。
 *   · 主属性取设计稿区间中值。
 *   · 「百分比加成」没有单独列：换算成**该段起点阶裸装派生的百分比平值**，加到对应列上
 *     （例如 金丹 蓝量+7% → 蓝量上限基准 8800 × 7% = 616 点蓝量）。
 *     这样 16 列不变，加成本身又是真生效的，而不是只写在说明里。
 *   · 价格/贡献价：段基价 × 品质倍率 ×（0.6 + 0.4×段内进度），设计稿没给价，这里给一套可复算的规则。
 *
 * 用法：node tools/生成装备表.mjs [--看]
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const 根目录 = path.resolve(本目录, '..');

/* ---------------- 沙箱（只为拿 数值.裸装派生，用于百分比换算） ---------------- */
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
        console: { log() { }, error() { }, warn() { }, info() { } },
        setTimeout() { }, clearTimeout() { },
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

/* 段起点阶（百分比换算用该段的起点，而不是段末） */
const 段起阶 = {};
Object.keys(配置.装备.境界档).forEach(function (名) {
    段起阶[名] = 配置.装备.境界档[名].起阶;
});

/* 百分比加成的换算基准：该段起点阶的裸装派生 */
const 派生基准 = {};
Object.keys(段起阶).forEach(function (段) {
    派生基准[段] = 数值.裸装派生(段起阶[段]);
});

/* 五行套名（沿用现有三套命名习惯：两字 + 意象） */
const 套名 = { 火: '焚天', 水: '沧溟', 木: '青棠', 金: '庚金', 土: '厚土' };

/* 旧表里有特色文案的练气 16 件（按部位轮流套名字，让练气段不是一片「（待填）」） */
const 旧练气 = {
    武器: [
        { 名: '柴刀', 说明: '砍柴用的，刃口有豁' },
        { 名: '铁剑', 说明: '剑脊笔直，比柴刀沉' },
        { 名: '枣木棍', 说明: '硬得能敲碎石头' },
        { 名: '猎户短矛', 说明: '矛头是铁的，杆是木的' }
    ],
    衣物: [
        { 名: '粗布衣', 说明: '洗得发白，肩上有补丁' },
        { 名: '麻布短打', 说明: '夏天穿这个，冬天也穿这个' },
        { 名: '硬皮护甲', 说明: '野兽皮鞣的，硬邦邦' },
        { 名: '柳木护心', 说明: '柳木片编的，轻' }
    ],
    靴: [
        { 名: '麻绳草鞋', 说明: '走山路不滑' },
        { 名: '软底布靴', 说明: '鞋底薄，走路轻' }
    ],
    饰物: [
        { 名: '桃木符牌', 说明: '记名弟子的身份牌' },
        { 名: '粗玉环', 说明: '戴着有点凉' }
    ]
};
const 旧练气用量 = { 武器: 0, 衣物: 0, 靴: 0, 饰物: 0 };

/* ---------------- 解析设计稿表格 ---------------- */
const 稿 = fs.readFileSync(path.join(根目录, 'docs', '设计稿', '装备清单_v1.md'), 'utf8');

function 取中值(区间文本, 关键字) {
    /* 「攻击 10—16」→ 13 */
    const m = String(区间文本 || '').match(/(\d+(?:\.\d+)?)\s*[—\-~]\s*(\d+(?:\.\d+)?)/);
    if (!m) return 0;
    return Math.round((Number(m[1]) + Number(m[2])) / 2 * 100) / 100;
}
function 主属性名(区间文本) {
    const t = String(区间文本 || '');
    if (t.indexOf('攻击') >= 0) return '武器伤害';
    if (t.indexOf('防御力') >= 0) return '防御力';
    if (t.indexOf('速度') >= 0) return '速度';
    if (t.indexOf('气血') >= 0) return '气血';
    if (t.indexOf('蓝量') >= 0) return '蓝量';
    return '';
}
/* 「蓝量 +4%—10%」→ { 名:'蓝量', 百分比: 0.07 } */
function 解析百分比(文本) {
    const t = String(文本 || '').trim();
    if (!t || t === '—') return null;
    const 名 = 主属性名(t);
    const m = t.match(/(\d+(?:\.\d+)?)\s*%\s*[—\-~]\s*(\d+(?:\.\d+)?)\s*%/);
    if (!名 || !m) return null;
    return { 名: 名, 百分比: (Number(m[1]) + Number(m[2])) / 200 };
}

const 行们 = [];
let 解析失败 = 0;
稿.split(/\r?\n/).forEach(function (原行) {
    const t = 原行.trim();
    if (!t.startsWith('| E-')) return;
    const 段 = t.split('|').map(function (x) { return x.trim(); });
    /* | 编号 | 名称 | 部位 | 境界 | 品阶 | LV | 主属性区间 | 百分比加成 | 特殊加成 | 五行套 | 通用 | */
    const 编号 = 段[1], 部位 = 段[3], 境界档 = 段[4], 品质 = 段[5], Lv = Number(段[6]);
    const 主区 = 段[7], 百分比 = 段[8], 特殊 = 段[9], 五行 = 段[10];
    const 主名 = 主属性名(主区);
    const 主值 = 取中值(主区);
    if (!编号 || !部位 || !主名 || !Lv) { 解析失败++; return; }
    行们.push({ 编号, 部位, 境界档, 品质, Lv, 主名, 主值, 百分比文本: 百分比, 特殊, 五行 });
});

/* ---------------- 生成 16 列 ---------------- */
const 段基价 = { 练气: 40, 筑基: 900, 金丹: 12000, 元婴: 160000 };
const 段止阶 = {};
Object.keys(配置.装备.境界档).forEach(function (名) { 段止阶[名] = 配置.装备.境界档[名].止阶; });

const 输出 = [];
行们.forEach(function (项) {
    const 数值列 = { 武器伤害: 0, 气血: 0, 蓝量: 0, 防御力: 0, 防御百分比: 0, 速度: 0 };
    数值列[项.主名] = 项.主值;

    /* 百分比加成 → 该段起点阶裸装派生的平值 */
    let 说明后缀 = '';
    const 百 = 解析百分比(项.百分比文本);
    if (百) {
        const 基准 = 派生基准[项.境界档] || {};
        const 对应 = {
            武器伤害: 基准.攻击力,
            气血: 基准.气血上限,
            蓝量: 基准.蓝量上限,
            防御力: 基准.防御力,
            速度: 基准.速度
        }[百.名] || 0;
        const 平值 = Math.round(对应 * 百.百分比);
        const 列名 = 百.名 === '武器伤害' ? '武器伤害' : 百.名;
        数值列[百.名] += 平值;
        说明后缀 += '百分比 ' + 百.名 + '+' + Math.round(百.百分比 * 100) + '%（合 ' + 平值 + '）';
    }
    if (项.特殊 && 项.特殊 !== '—') 说明后缀 += (说明后缀 ? '｜' : '') + '特殊：' + 项.特殊 + '（待实现）';

    /* 名称 / 说明：练气段套旧文案，其余（待填） */
    let 名 = '（待填）', 说明 = 'Lv ' + 项.Lv + (说明后缀 ? '｜' + 说明后缀 : '');
    if (项.境界档 === '练气') {
        const 旧 = 旧练气[项.部位] || [];
        const i = 旧练气用量[项.部位] || 0;
        if (旧[i]) {
            名 = 旧[i].名;
            说明 = 旧[i].说明 + '｜' + 说明;
            旧练气用量[项.部位] = i + 1;
        }
    }

    /* 价格：段基价 × 品质倍率 ×（0.6 + 0.4×段内进度） */
    const 品质倍 = { 凡: 1, 玄: 3, 地: 9, 天: 24, 半仙: 60, 仙: 150 }[项.品质] || 1;
    const 起 = 段起阶[项.境界档] || 1, 止 = 段止阶[项.境界档] || 9;
    const 进度 = 止 > 起 ? Math.max(0, Math.min(1, (项.Lv - 起) / (止 - 起))) : 1;
    const 价格 = Math.max(1, Math.round((段基价[项.境界档] || 40) * 品质倍 * (0.6 + 0.4 * 进度)));
    const 贡献价 = Math.max(1, Math.round(价格 * 0.15));

    const 套装 = 项.五行 && 项.五行 !== '—' ? (套名[项.五行] || '') : '无';

    输出.push([
        项.编号, 名, 项.部位, 项.境界档, 项.品质,
        数值列.武器伤害, 数值列.气血, 数值列.蓝量, 数值列.防御力, 数值列.防御百分比, 数值列.速度,
        价格, 贡献价, 说明.replace(/\|/g, '／'), 套装, 项.Lv
    ].map(function (x) { return String(x); }).join('|'));
});

/* ---------------- 写文件 ---------------- */
const 头 = '# 编号|名称|部位|境界档|品质|武器伤害|气血|蓝量|防御力|防御%|速度|价格|贡献价|说明|套装|Lv';

const 文本 = `/* ============================================================
 * 装备.js —— 按 docs/设计稿/装备清单_v1.md 生成（125 件）
 *
 * 字段顺序（16 列；v1.12.0 在旧 15 列后面加了 Lv）：
 *   编号|名称|部位|境界档|品质|武器伤害|气血|蓝量|防御力|防御%|速度|价格|贡献价|说明|套装|Lv
 *
 * 规则（详见 tools/生成装备表.mjs 的头注释）：
 *   · 名称一律「（待填）」，只有练气段 12 件沿用了旧表的特色文案（柴刀 / 粗布衣 / 桃木符牌 …）
 *   · 主属性取设计稿区间中值；同段内随 Lv 抬升（数值本身就是斜的）
 *   · 百分比加成换算成「该段起点阶裸装派生 × 百分比」的平值，加进对应列（16 列不变，加成真生效）
 *   · 五行套 40 件：火 焚天 / 水 沧溟 / 木 青棠 / 金 庚金 / 土 厚土（2 件 / 4 件 加成见 配置.套装）
 *   · 本文件由 tools/生成装备表.mjs 生成，手改会被覆盖
 * ============================================================ */
(function (根) {
    'use strict';
    const 四界 = 根.四界 = 根.四界 || {};
    四界.数据 = 四界.数据 || {};
    四界.数据.原始 = 四界.数据.原始 || {};

    四界.数据.原始.装备 = [
        '${头}',
${输出.map(function (l) { return "        '" + l.replace(/'/g, "\\'") + "'"; }).join(',\n')}
    ].join('\\n');
})(typeof window !== 'undefined' ? window : globalThis);
`;

if (process.argv.indexOf('--看') >= 0) {
    console.log(头);
    console.log(输出.join('\n'));
} else {
    fs.writeFileSync(path.join(根目录, 'js', 'data', '装备.js'), 文本, 'utf8');
    console.log('已重写 js/data/装备.js：' + 输出.length + ' 件（解析失败 ' + 解析失败 + ' 行）');
    const 计 = {};
    行们.forEach(function (x) { 计[x.境界档] = (计[x.境界档] || 0) + 1; });
    console.log('按段：' + JSON.stringify(计));
    const 套 = {};
    行们.forEach(function (x) { if (x.五行 && x.五行 !== '—') 套[x.五行] = (套[x.五行] || 0) + 1; });
    console.log('五行套：' + JSON.stringify(套));
}
