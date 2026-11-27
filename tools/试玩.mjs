/* ============================================================
 * tools/试玩.mjs —— 20 局固定种子自动试玩（不依赖 DOM，只驱动 core 层）
 * 用法：node tools/试玩.mjs            （默认 20 局）
 *       node tools/试玩.mjs 50         （跑 50 局）
 *       node tools/试玩.mjs 20 304     （从种子 304 开始）
 *
 * 每局策略（按任务书给的顺序）：
 *   打坐至可突破 → 突破 → 换地图（按境界解锁 + 灵气最高）
 *   → 有事件处理事件 → 气血不足休息 → 秘境在允许时进一次
 *
 * 记录：崩溃/异常（带 stack）、任何数值字段出现 NaN、负值（气血/蓝量/灵石/贡献/寿元）、
 *       境界倒退、时间倒流、卡死（连续 200 步状态无变化）
 * 统计：成功到金丹/元婴各几局、平均步数、平均游戏内年数、平均剩余寿元
 * 输出：异常清单（每类最多 10 条，带复现种子与最后 5 步操作）
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const 根目录 = path.resolve(本目录, '..');

const 局数 = parseInt(process.argv[2], 10) || 20;
const 起始种子 = parseInt(process.argv[3], 10) || 1000;
const 步数上限 = parseInt(process.argv[4], 10) || 20000;

/* ---------------- 沙箱 ---------------- */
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
const 存 = {};
const sandbox = {
    console: { log() { }, error() { }, warn() { }, info() { } },
    setTimeout() { }, clearTimeout() { },
    localStorage: {
        getItem(k) { return Object.prototype.hasOwnProperty.call(存, k) ? 存[k] : null; },
        setItem(k, v) { 存[k] = String(v); },
        removeItem(k) { delete 存[k]; }
    },
    document: {
        readyState: 'loading', body: 造元素(),
        getElementById() { return 造元素(); }, querySelector() { return 造元素(); },
        querySelectorAll() { return []; }, createElement() { return 造元素(); },
        addEventListener() { }
    },
    location: { href: 'file:///index.html' },
    navigator: { userAgent: 'node' },
    addEventListener() { }, removeEventListener() { }, dispatchEvent() { return true; }
};
const ctx = vm.createContext(sandbox);
vm.runInContext('var window = this;', ctx);
/* 沙箱内自带可控随机源：同一种子 = 完全可复现 */
vm.runInContext(`
var __rand = (function () {
    var s = 1;
    return {
        seed: function (v) { s = v >>> 0; },
        next: function () {
            s = (s + 0x6D2B79F5) | 0;
            var t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        }
    };
})();
Math.random = function () { return __rand.next(); };
`, ctx);

const html = fs.readFileSync(path.join(根目录, 'index.html'), 'utf8');
const 脚本列表 = [...html.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)].map(m => m[1]);
let 加载失败 = 0;
for (const 相对 of 脚本列表) {
    try { vm.runInContext(fs.readFileSync(path.join(根目录, 相对), 'utf8'), ctx, { filename: 相对 }); }
    catch (e) { console.log('❌ 加载失败 ' + 相对 + '：' + e.message); 加载失败++; }
}
if (加载失败) process.exit(1);

const 四界 = ctx.四界 || sandbox.四界;
const 主控 = 四界.主控, 角色模块 = 四界.角色, 事件模块 = 四界.事件, 战斗模块 = 四界.战斗, 秘境模块 = 四界.秘境;
const 数值 = 四界.数值, 配置 = 四界.数据.配置, 境界 = 四界.数据.境界, 地图 = 四界.数据.地图;

/* ---------------- 异常收集 ---------------- */
const 异常 = {
    崩溃: [], NaN: [], 负值: [], 境界倒退: [], 时间倒流: [], 卡死: [],
    秘境敌人泄漏: [], 阶满后突破: [], 其它: []
};
/* 全局：秘境遭遻战里抽到的敌人（秘境名|层|编号|名） */
const 秘境敌人统计 = new Map();
function 记异常(类, 局, 种子, 步骤, 说明, 最后操作) {
    if (异常[类].length >= 10) return;
    异常[类].push({ 局, 种子, 步骤, 说明, 最后操作: 最后操作.slice(-5).join(' → ') });
}

/* ---------------- 数值体检 ---------------- */
function 扫描数值(角色) {
    const 问题 = [];
    const 深度查 = (obj, 前缀, 层) => {
        if (层 > 2 || !obj || typeof obj !== 'object') return;
        for (const k in obj) {
            const v = obj[k];
            if (typeof v === 'number') {
                if (Number.isNaN(v)) 问题.push(`${前缀}${k} = NaN`);
                else if (!Number.isFinite(v)) 问题.push(`${前缀}${k} = ${v}`);
            } else if (v && typeof v === 'object' && !Array.isArray(v)) {
                深度查(v, 前缀 + k + '.', 层 + 1);
            }
        }
    };
    深度查(角色, '', 0);
    return 问题;
}
function 扫描负值(角色) {
    const 问题 = [];
    const 名 = {
        气血: 角色.气血, 蓝量: 角色.蓝量, 灵石: 角色.灵石, 贡献点: 角色.贡献点,
        元气: 角色.元气, 道行: 角色.道行, 心境: 角色.心境, 年龄: 角色.年龄
    };
    for (const k in 名) {
        if (typeof 名[k] === 'number' && 名[k] < 0) 问题.push(`${k} = ${名[k].toFixed(2)}`);
    }
    const 寿元 = 角色模块.当前寿元(角色);
    if (角色.年龄 > 寿元) 问题.push(`寿元已过：年龄 ${角色.年龄} > 寿元 ${寿元}`);
    return 问题;
}

/* ---------------- 单局 ---------------- */
function 快照(角色) {
    return [角色.境界阶, Math.round(角色.道行), Math.round(角色.元气),
    Math.round(角色.气血), 角色.天数, 角色.灵石, 角色.贡献点, 角色.背包.length].join('|');
}

function 选最佳地点(角色) {
    let 最佳 = null, 最佳分 = -1;
    地图.地点.forEach(d => {
        if (角色.境界阶 < d.解锁阶) return;
        const 灵气 = 地图.区域灵气[d.区域] || 1;
        const 分 = 灵气 * 1000 + d.解锁阶;      // 灵气优先，其次解锁阶高的
        if (分 > 最佳分) { 最佳分 = 分; 最佳 = d; }
    });
    return 最佳;
}

function 处理一张事件卡(角色) {
    const 抽 = 主控.抽事件();
    if (!抽.成功) return null;
    const 卡 = 抽.卡;
    if (!卡) return null;
    if (卡.类型 === '战斗') {
        const s = 战斗模块.创建(角色, 卡.敌人, {});
        战斗模块.自动战斗(s);
        主控.战斗后同步(s);
        事件模块.应用效果(角色, s.胜利 ? 卡.胜利 : 卡.失败);
        事件模块.记录使用(角色, 卡);
        return '事件·战斗卡 ' + 卡.编号 + (s.胜利 ? '（胜）' : '（负）');
    }
    const 可用 = (卡.选项 || []).filter(o => 事件模块.满足需要(角色, o.需要).满足);
    const 选 = 可用.length ? 可用[0] : null;
    if (选) 事件模块.应用效果(角色, 选.效果);
    事件模块.记录使用(角色, 卡);
    return '事件·' + 卡.编号 + '「' + (选 ? 选.文字 : '无条件可选') + '」';
}

function 跑一局(局, 种子) {
    vm.runInContext('__rand.seed(' + 种子 + ');', ctx);
    const 结果 = {
        局, 种子, 崩溃: null, 步数: 0, 终境界: '', 终阶: 1,
        年数: 0, 剩余寿元: 0, 秘境进过: false, 事件数: 0, 突破成功: 0, 突破失败: 0,
        最高阶: 1, 终局原因: '', 到达: {}
    };
    const 操作历史 = [];
    let 角色 = null;

    try {
        角色 = 主控.新游戏('试玩' + 局, ['火', '水'], 30 + (种子 % 70));
        let 上阶 = 角色.境界阶, 上天数 = 角色.天数, 上年龄 = 角色.年龄;
        let 上快照 = '', 无变化计数 = 0;

        const 记录操作 = (t) => { 操作历史.push(t); if (操作历史.length > 400) 操作历史.shift(); };

        for (let 步 = 0; 步 < 步数上限; 步++) {
            结果.步数 = 步 + 1;

            if (角色.已寿终) { 结果.终局原因 = '坐化'; break; }
            const 上限阶 = 配置.开放最高阶 || 36;
            if (角色.境界阶 >= 上限阶) { 结果.终局原因 = '到版本上限（' + 境界.取(上限阶).阶名 + '）'; break; }

            /* --- 体检 --- */
            const nan列 = 扫描数值(角色);
            if (nan列.length) 记异常('NaN', 局, 种子, 步, nan列.slice(0, 3).join('；'), 操作历史);
            const 负列 = 扫描负值(角色);
            if (负列.length) 记异常('负值', 局, 种子, 步, 负列.join('；'), 操作历史);
            if (角色.境界阶 < 上阶) {
                // 大境界突破失败会「退 1 层」，这是设计内的；只抓非突破导致的倒退
                const 上一条 = 操作历史[操作历史.length - 1] || '';
                if (!/^突破/.test(上一条)) {
                    记异常('境界倒退', 局, 种子, 步, `${境界.取(上阶).阶名} → ${境界.取(角色.境界阶).阶名}（上一步：${上一条}）`, 操作历史);
                }
            }
            if (角色.天数 < 上天数) 记异常('时间倒流', 局, 种子, 步, `天数 ${上天数} → ${角色.天数}`, 操作历史);
            if (角色.年龄 < 上年龄) 记异常('时间倒流', 局, 种子, 步, `年龄 ${上年龄} → ${角色.年龄}`, 操作历史);
            上阶 = 角色.境界阶; 上天数 = 角色.天数; 上年龄 = 角色.年龄;
            结果.最高阶 = Math.max(结果.最高阶, 角色.境界阶);
            // 记录首次到达各大境界的年龄（调平衡用）
            [['筑基', 10], ['金丹', 19], ['元婴', 28]].forEach(function (x) {
                if (角色.境界阶 >= x[1] && !结果.到达[x[0]]) 结果.到达[x[0]] = 角色.年龄;
            })

            const 快照值 = 快照(角色);
            if (快照值 === 上快照) {
                无变化计数++;
                if (无变化计数 >= 200) {
                    记异常('卡死', 局, 种子, 步, `连续 ${无变化计数} 步状态完全不变`, 操作历史);
                    break;
                }
            } else { 无变化计数 = 0; 上快照 = 快照值; }

            /* --- 决策 --- */
            const 汇总 = 角色模块.计算属性(角色);
            const 需求 = 数值.道行需求(角色.境界阶);
            const 破信息 = 主控.突破信息(角色);

            // 1) 气血/蓝量不足 → 休息
            if (角色.气血 < 汇总.气血上限 * 0.35 || 角色.蓝量 < 汇总.蓝量上限 * 0.35) {
                记录操作('休息');
                主控.休息();
                continue;
            }

            // 2) 道行够 → 突破
            if (角色.道行 >= 需求) {
                let 用丹 = 0;
                if (破信息.是大境界 && 破信息.可用丹药.length) {
                    用丹 = Math.min(5, 破信息.可用丹药.reduce((a, b) => a + b.数量, 0));
                }
                const r = 主控.突破(用丹);
                记录操作('突破(' + 用丹 + '丹)');
                if (r.突破成功) 结果.突破成功++; else 结果.突破失败++;
                continue;
            }

            // 3) 换地图（按境界上限挑灵气最高的）
            const 最佳 = 选最佳地点(角色);
            if (最佳 && 最佳.名 !== 角色.地点) {
                const r = 主控.移动(最佳.名);
                记录操作('移动→' + 最佳.名);
                if (r.成功) continue;
            }

            // 4) 秘境：允许时进一次
            if (!结果.秘境进过) {
                const 可 = 秘境模块.可进入(角色).filter(x => x.可进入);
                if (可.length) {
                    结果.秘境进过 = true;
                    const 秘 = 可[可.length - 1].秘境;   // 挑开放阶最高的那个
                    const 入 = 秘境模块.开始(角色, 秘.编号);
                    记录操作('进秘境 ' + 秘.编号);
                    if (入.成功) {
                        for (let k = 0; k < 60 && 角色.秘境 && !角色.秘境.结束; k++) {
                            const 推 = 秘境模块.推进(角色);
                            if (推.类型 === '战斗') {
                                const 编 = (推.敌人 && 推.敌人[0] && 推.敌人[0].编号) || '?';
                                const 键 = 秘.名称 + '|第' + (角色.秘境 ? 角色.秘境.层 : '?') + '层|' + 编 + '|' + (推.敌名 || '?');
                                秘境敌人统计.set(键, (秘境敌人统计.get(键) || 0) + 1);
                                if (编 >= 'N-61' && 编 <= 'N-64') {
                                    记异常('秘境敌人泄漏', 局, 种子, 步,
                                        `秘境「${秘.名称}」第 ${角色.秘境 ? 角色.秘境.层 : '?'} 层抽到了事件卡专用 BOSS ${编}（${推.敌名}）——秘境.js 选敌人() 只跳过了 N-51—N-60，漏了 N-61—N-64`, 操作历史);
                                }
                                const s = 战斗模块.创建(角色, 推.敌人, {});
                                战斗模块.自动战斗(s);
                                主控.战斗后同步(s);
                                if (s.胜利) 秘境模块.战斗胜利(角色);
                                else { 秘境模块.全灭(角色); break; }
                            } else if (推.类型 === '通关') {
                                秘境模块.通关收取(角色);
                                break;
                            }
                        }
                        if (角色.秘境 && !角色.秘境.结束) 秘境模块.撤退(角色);
                        continue;
                    }
                }
            }

            // 5) 事件（每 4 步一次，别把时间全花在事件上）
            if (步 % 4 === 3) {
                const r = 处理一张事件卡(角色);
                if (r) { 结果.事件数++; 记录操作(r); continue; }
            }

            // 6) 打坐（调息冷却中就先休息把时间推过去）
            const r = 主控.打坐();
            if (r.成功) { 记录操作('打坐'); }
            else { 记录操作('休息(调息)'); 主控.休息(); }
        }
    } catch (e) {
        结果.崩溃 = e.message;
        结果.终局原因 = '崩溃';
        记异常('崩溃', 局, 种子, 结果.步数, e.message + '\n      ' + String(e.stack || '').split('\n').slice(0, 4).join('\n      '), 操作历史);
    }
    if (!结果.终局原因) 结果.终局原因 = '撞步数上限';

    if (角色) {
        结果.终阶 = 角色.境界阶;
        结果.终境界 = 境界.取(角色.境界阶).阶名;
        结果.年数 = 角色.年龄 - 配置.时间.开局年龄;
        // v1.2.1：余寿一律取 角色.剩余寿元()（内部已保证 ≥ 0，不会再出现 −12）
        结果.剩余寿元 = 角色模块.剩余寿元 ? 角色模块.剩余寿元(角色) : Math.max(0, 角色模块.当前寿元(角色) - 角色.年龄);
        结果.已坐化 = !!角色.已寿终;
        结果.享年 = 角色.享年 || 0;
    }
    return 结果;
}

/* ---------------- 跑起来 ---------------- */
console.log('============================================================');
console.log(' 四界演示版 · ' + 局数 + ' 局固定种子自动试玩');
console.log(' 种子 ' + 起始种子 + ' — ' + (起始种子 + 局数 - 1) + '（同种子可完整复现）｜每局步数上限 ' + 步数上限);
console.log('============================================================\n');

const 全部 = [];
const t0 = Date.now();
for (let i = 0; i < 局数; i++) {
    const 种子 = 起始种子 + i;
    const r = 跑一局(i + 1, 种子);
    全部.push(r);
    console.log(`第 ${String(i + 1).padStart(2)} 局  种子 ${种子}  ${String(r.终境界).padEnd(12)} 阶 ${String(r.终阶).padStart(3)}` +
        `  步 ${String(r.步数).padStart(5)}  年 ${String(r.年数).padStart(4)}  余寿 ${String(r.剩余寿元).padStart(5)}` +
        `  事件 ${String(r.事件数).padStart(2)}  突破成/败 ${r.突破成功}/${r.突破失败}` +
        `  【${r.终局原因}】` + (r.崩溃 ? '  【崩溃】' : '') +
        (r.秘境进过 ? '  秘境✚' : ''));
}
const 耗时 = ((Date.now() - t0) / 1000).toFixed(1);

/* ---------------- 统计 ---------------- */
const 平均 = (f) => (全部.reduce((a, b) => a + f(b), 0) / 全部.length);
const 到金丹 = 全部.filter(r => r.最高阶 >= 19).length;
const 到元婴 = 全部.filter(r => r.最高阶 >= 28).length;
const 到筑基 = 全部.filter(r => r.最高阶 >= 10).length;
const 坐化数 = 全部.filter(r => r.已坐化).length;
const 崩溃数 = 全部.filter(r => r.崩溃).length;

console.log('\n============================================================');
console.log(' 【统计】' + 局数 + ' 局，耗时 ' + 耗时 + ' 秒');
console.log('------------------------------------------------------------');
console.log('  至少到筑基：' + 到筑基 + ' / ' + 局数);
console.log('  至少到金丹：' + 到金丹 + ' / ' + 局数);
console.log('  至少到元婴：' + 到元婴 + ' / ' + 局数);
console.log('  坐化（寿元耗尽）：' + 坐化数 + ' / ' + 局数);
console.log('  到版本上限（' + (配置.开放最高阶 || 72) + ' 阶）：' + 全部.filter(r => r.终局原因.indexOf('版本上限') >= 0).length + ' / ' + 局数);
console.log('  撞步数上限（' + 步数上限 + ' 步没自然结束）：' + 全部.filter(r => r.终局原因 === '撞步数上限').length + ' / ' + 局数);
console.log('  ★ 目标区间：到元婴 60%—85%｜坐化 10%—30%');
console.log('  ★ 实测：到元婴 ' + Math.round(到元婴 / 局数 * 100) + '%｜坐化 ' + Math.round(坐化数 / 局数 * 100) + '%');
console.log('  平均步数：' + 平均(r => r.步数).toFixed(1));
const 到达平均 = {};
['筑基', '金丹', '元婴'].forEach(k => {
    const 列 = 全部.filter(r => r.到达[k]).map(r => r.到达[k]);
    到达平均[k] = 列.length ? (列.reduce((a, b) => a + b, 0) / 列.length).toFixed(1) : '—';
});
console.log('  首次到达年龄（平均）：筑基 ' + 到达平均.筑基 + '｜金丹 ' + 到达平均.金丹 + '｜元婴 ' + 到达平均.元婴);
console.log('  平均游戏内年数：' + 平均(r => r.年数).toFixed(1) + ' 年');
console.log('  平均剩余寿元：' + 平均(r => r.剩余寿元).toFixed(1) + ' 年');
console.log('  平均终局境界阶：' + 平均(r => r.终阶).toFixed(1));
console.log('  崩溃局数：' + 崩溃数);

/* ---------------- 边界探针：阶满（153）后再突破 ---------------- */
{
    vm.runInContext('__rand.seed(' + 起始种子 + ');', ctx);
    const 探 = 主控.新游戏('阶满探针', ['金'], 80);
    const 上限阶 = 配置.开放最高阶 || 36;
    探.境界阶 = 上限阶;
    探.道行 = 数值.道行需求(上限阶) + 100;
    探.失败累计 = 0;
    const 前阶 = 探.境界阶, 前道行 = 探.道行;
    const r = 主控.突破(0);
    const 后阶 = 探.境界阶, 后道行 = 探.道行;
    if (r.成功 || 后阶 !== 前阶 || 后道行 !== 前道行) {
        记异常('阶满后突破', 0, '探针', 0,
            `${上限阶} 阶再突破应被拒绝且不动道行，实际：成功=${r.成功} 阶 ${前阶}→${后阶} 道行 ${前道行}→${后道行} 消息「${r.消息}」`, []);
    }
}

/* ---------------- 异常清单 ---------------- */
console.log('\n============================================================');
console.log(' 【异常清单】（每类最多 10 条，含复现种子与最后 5 步）');
console.log('------------------------------------------------------------');
let 异常总数 = 0;
for (const 类 in 异常) {
    const 列 = 异常[类];
    异常总数 += 列.length;
    console.log('\n▸ ' + 类 + '：' + (列.length === 0 ? '0 条' : 列.length + ' 条'));
    列.forEach(a => {
        console.log('  · 第 ' + a.局 + ' 局｜种子 ' + a.种子 + '｜第 ' + a.步骤 + ' 步');
        console.log('    ' + a.说明);
        console.log('    最后 5 步：' + (a.最后操作 || '（无）'));
    });
}
console.log('\n▸ 秘境遭遻战抽到的敌人（去重，看事件卡专用 BOSS 会不会混进秘境）');
if (!秘境敌人统计.size) console.log('  （没遇到秘境战斗）');
[...秘境敌人统计.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).forEach(([k, v]) => console.log('  · ' + k + '　×' + v));

console.log('\n============================================================');
console.log(' 异常合计：' + 异常总数 + ' 条（' + 局数 + ' 局 / ' + 全部.reduce((a, b) => a + b.步数, 0) + ' 步）');
if (异常总数 === 0) console.log(' 本次没有抓到崩溃 / NaN / 负值 / 倒退 / 卡死。');
console.log(' 复现方法：node tools/试玩.mjs 1 <种子>');
console.log('============================================================\n');
