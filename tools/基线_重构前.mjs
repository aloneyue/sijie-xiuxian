/* ============================================================
 * tools/基线_重构前.mjs —— v1.12.0「属性体系重构」的改前快照
 *
 * 为什么要有它：
 *   这一版要动 数值.js（攻击力/战力）、角色.js（计算属性）、战斗.js（伤害公式）、
 *   敌人.js（46 只重配）。改完之后「试玩到元婴率」「战斗回合数」一定会变，
 *   但**哪些变是预期的、哪些是误伤**，靠嘴说不清。
 *   所以在动代码之前，先把当前版本跑一遍，落盘成 json：
 *     · 20 局固定种子试玩的 到元婴率 / 坐化率 / 平均步数
 *     · 100 场固定种子战斗的 胜/负 / 回合数 / 双方剩余气血 / 战斗日志哈希
 *   改完再跑一遍，逐项对比即可。
 *
 * 用法：
 *   node tools/基线_重构前.mjs --写     生成 tools/基线_重构前.json（改代码之前跑）
 *   node tools/基线_重构前.mjs         跑一遍当前代码，与快照逐项对比（改完代码之后跑）
 *
 * 注意：对比模式**不会**因为「数变了」就退出非零 —— 这一版战斗数值本来就是故意改的，
 *   它只负责把差异列清楚（回合数变化分布 / 胜率 / 试玩三率），由人判断是不是预期内。
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const 根目录 = path.resolve(本目录, '..');
export const 基线文件 = path.join(本目录, '基线_重构前.json');
export const 战斗场数 = 100;
export const 试玩局数 = 20;
export const 试玩起始种子 = 1000;

/* 日志哈希：整场战斗日志拼起来算 32 位哈希（任何一行文字/数字变了哈希就变） */
function 哈希(串) {
    let h = 5381;
    for (let i = 0; i < 串.length; i++) h = ((h * 33) ^ 串.charCodeAt(i)) >>> 0;
    return h.toString(16);
}

/* ---------------- 100 场战斗 ----------------
 * 角色配置与 基线_无队友.mjs 完全一致（同一批种子、同一批敌人选法），
 * 这样 v1.11.0 的老快照和本快照可以互相印证。
 */
function 选敌人(四界, 目标战力) {
    let 最佳 = null, 最小差 = Infinity;
    (四界.数据.敌人.列表 || []).forEach(function (e) {
        if (e.战力 <= 0) return;
        const m = String(e.编号 || '').match(/^N-(\d+)$/);
        if (!m || parseInt(m[1], 10) >= 51) return;
        const 差 = Math.abs(e.战力 - 目标战力);
        if (差 < 最小差) { 最小差 = 差; 最佳 = e; }
    });
    return 最佳;
}

export function 跑战斗(四界, 播种) {
    const 角色模块 = 四界.角色;
    const 战斗 = 四界.战斗;
    const 功法 = 四界.数据.功法;
    const 记录 = [];

    for (let i = 0; i < 战斗场数; i++) {
        const 种子 = 90500 + i;
        播种(种子);

        const 阶 = 1 + (i % 36);
        const 灵根 = { 火: 60, 金: 40, 水: 30, 木: 20, 土: 10 };
        const 角色 = 角色模块.新建角色('基线' + i, 灵根, 40 + (i % 50), null);
        角色.境界阶 = 阶;
        const 攻功 = (功法.列表 || []).filter(function (g) {
            return g.类别 === '攻击' && (g.属性 === '无' || 角色.属性.indexOf(g.属性) >= 0);
        })[0];
        if (攻功) 角色.功法槽.攻击 = 攻功.编号;
        角色模块.回满(角色);
        四界.主控.设(角色);

        const 汇总 = 角色模块.计算属性(角色);
        const 倍 = 0.7 + 0.2 * (i % 4);
        const 敌 = 选敌人(四界, Math.max(1, 汇总.战力 * 倍));
        if (!敌) throw new Error('基线：第 ' + i + ' 场没选到敌人');

        const 状态 = 战斗.创建(角色, [{ 编号: 敌.编号 }], {});
        战斗.自动战斗(状态);

        const 敌血 = (状态.敌方 || []).reduce(function (a, e) { return a + Math.round(e.气血 || 0); }, 0);
        const 敌血上 = (状态.敌方 || []).reduce(function (a, e) { return a + Math.round(e.气血上限 || 0); }, 0);
        记录.push({
            场: i, 种子: 种子, 阶: 阶,
            敌: 敌.编号, 敌名: 敌.名称,
            我战力: Math.round(汇总.战力),
            我攻击力: Math.round(汇总.攻击力 === undefined ? -1 : 汇总.攻击力),
            我血上: Math.round(汇总.气血上限),
            敌战力: Math.round(敌.战力 || 0),
            敌血上: 敌血上,
            回合: 状态.回合数,
            结束: 状态.结束 ? 1 : 0,
            胜: 状态.胜利 ? 1 : 0,
            我血: Math.round(状态.我方.气血 || 0),
            敌血: 敌血,
            日志条数: 状态.日志.length,
            日志哈希: 哈希(状态.日志.join('\n'))
        });
    }
    return 记录;
}

/* ---------------- 20 局试玩（直接调 tools/试玩.mjs，抓它的统计行） ---------------- */
function 跑试玩() {
    let 输出 = '';
    try {
        输出 = execFileSync(process.execPath,
            [path.join(本目录, '试玩.mjs'), String(试玩局数), String(试玩起始种子)],
            { cwd: 根目录, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    } catch (e) {
        输出 = String((e && e.stdout) || '') + '\n' + String((e && e.stderr) || '');
    }
    const 取 = (re) => {
        const m = 输出.match(re);
        return m ? m[1] : '';
    };
    const 元婴 = parseInt(取(/★ 实测：到元婴 (\d+)%/), 10);
    const 坐化 = parseInt(取(/坐化 (\d+)%/), 10);
    const 步数 = parseFloat(取(/平均步数：([\d.]+)/));
    const 异常合计 = parseInt(取(/异常合计：(\d+) 条/), 10);
    const 崩溃 = parseInt(取(/崩溃局数：(\d+)/), 10);
    const 到筑基 = 取(/至少到筑基：(\d+) \/ \d+/);
    const 到金丹 = 取(/至少到金丹：(\d+) \/ \d+/);
    const 到元婴数 = 取(/至少到元婴：(\d+) \/ \d+/);
    return {
        局数: 试玩局数, 起始种子: 试玩起始种子,
        到元婴率: isNaN(元婴) ? null : 元婴,
        坐化率: isNaN(坐化) ? null : 坐化,
        平均步数: isNaN(步数) ? null : 步数,
        异常合计: isNaN(异常合计) ? null : 异常合计,
        崩溃局数: isNaN(崩溃) ? null : 崩溃,
        到筑基: 到筑基 ? parseInt(到筑基, 10) : null,
        到金丹: 到金丹 ? parseInt(到金丹, 10) : null,
        到元婴数: 到元婴数 ? parseInt(到元婴数, 10) : null,
        原始输出哈希: 哈希(输出),
        原始输出行数: 输出.split('\n').length
    };
}

/* ---------------- 汇总（对比时要看的几个数） ---------------- */
function 汇总(战斗) {
    const 胜 = 战斗.filter(x => x.胜).length;
    const 回合 = 战斗.map(x => x.回合).sort((a, b) => a - b);
    const 未结束 = 战斗.filter(x => !x.结束).length;
    return {
        场数: 战斗.length,
        胜: 胜,
        负: 战斗.length - 胜,
        胜率: Math.round(胜 / 战斗.length * 1000) / 10,
        平均回合: Math.round(回合.reduce((a, b) => a + b, 0) / 回合.length * 100) / 100,
        中位回合: 回合[Math.floor(回合.length / 2)],
        最长回合: 回合[回合.length - 1],
        未结束: 未结束,
        日志哈希去重数: new Set(战斗.map(x => x.日志哈希)).size
    };
}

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

function 加载() {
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
    for (const 相对 of 脚本列表) {
        vm.runInContext(fs.readFileSync(path.join(根目录, 相对), 'utf8'), ctx, { filename: 相对 });
    }
    const 四界 = ctx.四界 || sandbox.四界;
    const 播种 = function (n) { vm.runInContext('__rand.seed(' + n + ')', ctx); };
    return { 四界, 播种 };
}

/* ---------------- 独立运行 ---------------- */
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const 写 = process.argv.indexOf('--写') >= 0;
    const 只战斗 = process.argv.indexOf('--只战斗') >= 0;
    const { 四界, 播种 } = 加载();
    const 战斗 = 跑战斗(四界, 播种);
    const 战斗汇总 = 汇总(战斗);
    const 试玩 = 只战斗 ? null : 跑试玩();

    console.log('============================================');
    console.log(' 战斗 ' + 战斗.length + ' 场：胜 ' + 战斗汇总.胜 + ' / 负 ' + 战斗汇总.负 +
        '，平均 ' + 战斗汇总.平均回合 + ' 回合，中位 ' + 战斗汇总.中位回合 +
        '，最长 ' + 战斗汇总.最长回合 + '，未结束 ' + 战斗汇总.未结束);
    if (试玩) {
        console.log(' 试玩 ' + 试玩.局数 + ' 局：到元婴 ' + 试玩.到元婴率 + '%，坐化 ' + 试玩.坐化率 +
            '%，平均步数 ' + 试玩.平均步数 + '，异常 ' + 试玩.异常合计 + ' 条');
    }

    if (写) {
        fs.writeFileSync(基线文件, JSON.stringify({
            生成于: 'v1.11.0 基线 bf8e86a（属性体系重构之前）',
            说明: 'v1.12.0 属性重构的改前快照：100 场固定种子战斗 + 20 局固定种子试玩。',
            战斗汇总: 战斗汇总,
            试玩汇总: 试玩,
            战斗: 战斗
        }, null, 1), 'utf8');
        console.log(' 已写入 ' + 基线文件);
        process.exit(0);
    }

    if (!fs.existsSync(基线文件)) {
        console.log('❌ 没有基线快照：' + 基线文件);
        process.exit(1);
    }
    const 旧 = JSON.parse(fs.readFileSync(基线文件, 'utf8'));
    console.log('============================================');
    console.log(' 【对比】旧（' + 旧.生成于 + '）→ 新');
    const 旧汇 = 旧.战斗汇总;
    console.log(' 胜率        ' + 旧汇.胜率 + '%  →  ' + 战斗汇总.胜率 + '%');
    console.log(' 平均回合    ' + 旧汇.平均回合 + '  →  ' + 战斗汇总.平均回合);
    console.log(' 中位回合    ' + 旧汇.中位回合 + '  →  ' + 战斗汇总.中位回合);
    console.log(' 未结束      ' + 旧汇.未结束 + '  →  ' + 战斗汇总.未结束);
    if (旧.试玩汇总 && 试玩) {
        console.log(' 到元婴率    ' + 旧.试玩汇总.到元婴率 + '%  →  ' + 试玩.到元婴率 + '%');
        console.log(' 坐化率      ' + 旧.试玩汇总.坐化率 + '%  →  ' + 试玩.坐化率 + '%');
        console.log(' 平均步数    ' + 旧.试玩汇总.平均步数 + '  →  ' + 试玩.平均步数);
        console.log(' 异常        ' + 旧.试玩汇总.异常合计 + ' 条  →  ' + 试玩.异常合计 + ' 条');
    }
    /* 逐场：胜/负翻转 + 回合数变化 */
    let 翻转 = 0, 回合变 = 0;
    const 变化分布 = {};
    for (let i = 0; i < Math.min(旧.战斗.length, 战斗.length); i++) {
        const a = 旧.战斗[i], b = 战斗[i];
        if (a.胜 !== b.胜) 翻转++;
        if (a.回合 !== b.回合) {
            回合变++;
            const 键 = a.回合 + '→' + b.回合;
            变化分布[键] = (变化分布[键] || 0) + 1;
        }
    }
    console.log(' 逐场：胜负变化 ' + 翻转 + ' 场，回合数变化 ' + 回合变 + ' 场');
    fs.writeFileSync(path.join(本目录, '基线_对比结果.json'), JSON.stringify({
        时间: new Date().toISOString().slice(0, 16),
        旧: 旧.战斗汇总, 新: 战斗汇总,
        旧试玩: 旧.试玩汇总, 新试玩: 试玩,
        胜负变化场次: 翻转, 回合变化场次: 回合变, 回合变化分布: 变化分布,
        战斗: 战斗
    }, null, 1), 'utf8');
    console.log(' 逐场明细已写入 tools/基线_对比结果.json');
    process.exit(0);
}
