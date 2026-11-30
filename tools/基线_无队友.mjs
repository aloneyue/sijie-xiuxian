/* ============================================================
 * tools/基线_无队友.mjs —— 「不带队友时行为不变」的回归基线
 *
 * 为什么要有它（v1.11.0 ⑬）：
 *   这一版要改战斗.js（加队友、改出手顺序）。任务书要求：
 *   **不带队友时，行为必须与 v1.10.0 逐字节一致**。
 *   靠人眼看不出区别，所以先在改代码之前把 100 场固定种子的战斗
 *   记成快照（回合数 / 胜负 / 双方气血 / 战斗日志哈希），
 *   改完代码后逐场比对；任何一场不一致就说明碰坏了原有战斗。
 *
 * 用法：
 *   node tools/基线_无队友.mjs --写     重新生成 tools/基线_无队友.json（只有在明确要更新基线时才用）
 *   node tools/基线_无队友.mjs         跑一遍并与快照比对，全一致返回 0
 *   自检.mjs 里也 import 本文件的「跑一遍」，作为一条断言。
 *
 * 注意：快照是 v1.11.0 时生成的。
 *   v1.12.0「属性三层结构」**故意**改了战斗数值（攻击力从精神/心气派生、防御力封顶减免 25%、
 *   敌人46 只重配），旧快照必然不一致，所以那一版重定过一次基准（生成于 字段会写清）。
 *   除这种「整版改数值」的版本外，不要为了让测试变绿而 -写。
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const 根目录 = path.resolve(本目录, '..');
export const 基线文件 = path.join(本目录, '基线_无队友.json');
export const 场数 = 100;

/* 日志哈希：把整场战斗的日志拼起来算一个 32 位哈希。
 * 只要任何一行文字/数字变了，哈希就变——这就是「逐字节一致」的证据。 */
function 哈希(串) {
    let h = 5381;
    for (let i = 0; i < 串.length; i++) h = ((h * 33) ^ 串.charCodeAt(i)) >>> 0;
    return h.toString(16);
}

/* 选敌人：照 秘境.js 的 选敌人 规则（N-01—N-50 才是常规敌人），
 * 但那是内部函数没导出，这里自己抄一份，免得为了测试去动业务代码。 */
function 选敌人(四界, 目标战力, 我阶) {
    /* v1.12.0：直接调 秘境.选敌人（阶优先、战力次之），基线跟真玩法同一口径 */
    if (四界.秘境 && 四界.秘境.选敌人) return 四界.秘境.选敌人(目标战力, 我阶, 1);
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

/* ---------------- 100 场战斗（纯函数，只吃 四界 + 播种函数） ---------------- */
export function 跑一遍(四界, 播种) {
    const 角色模块 = 四界.角色;
    const 战斗 = 四界.战斗;
    const 功法 = 四界.数据.功法;
    const 记录 = [];

    for (let i = 0; i < 场数; i++) {
        const 种子 = 90500 + i;
        播种(种子);

        /* 角色：固定灵根、固定资质、指定无体质（不吃随机），阶序 1—36 轮一遍 */
        const 阶 = 1 + (i % 36);
        const 灵根 = { 火: 60, 金: 40, 水: 30, 木: 20, 土: 10 };
        const 角色 = 角色模块.新建角色('基线' + i, 灵根, 40 + (i % 50), null);
        角色.境界阶 = 阶;
        /* 攻击槽：取第一部属性合适的攻击功法（练气期就有，不依赖境界门槛） */
        const 攻功 = (功法.列表 || []).filter(function (g) {
            return g.类别 === '攻击' && (g.属性 === '无' || 角色.属性.indexOf(g.属性) >= 0);
        })[0];
        if (攻功) 角色.功法槽.攻击 = 攻功.编号;
        角色模块.回满(角色);
        /* 战斗.结算 里会读 主控.取()（师父保命），没有当前角色会直接抛错 */
        四界.主控.设(角色);

        const 汇总 = 角色模块.计算属性(角色);
        /* 敌人：和秘境同一个选法，倍率 0.7 / 0.9 / 1.1 / 1.3 轮一遍 */
        const 倍 = 0.7 + 0.2 * (i % 4);
        const 敌 = 选敌人(四界, Math.max(1, 汇总.战力 * 倍), 阶);
        if (!敌) throw new Error('基线：第 ' + i + ' 场没选到敌人');

        const 状态 = 战斗.创建(角色, [{ 编号: 敌.编号 }], {});
        战斗.自动战斗(状态);

        const 敌血 = (状态.敌方 || []).reduce(function (a, e) { return a + Math.round(e.气血 || 0); }, 0);
        记录.push({
            场: i, 种子: 种子, 阶: 阶,
            敌: 敌.编号, 敌名: 敌.名称,
            回合: 状态.回合数,
            胜: 状态.胜利 ? 1 : 0,
            我血: Math.round(状态.我方.气血 || 0),
            敌血: 敌血,
            日志条数: 状态.日志.length,
            日志哈希: 哈希(状态.日志.join('\n'))
        });
    }
    return 记录;
}

/* ---------------- 独立运行：自己搭沙箱 ---------------- */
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

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const 写 = process.argv.indexOf('--写') >= 0;
    const { 四界, 播种 } = 加载();
    const 本次 = 跑一遍(四界, 播种);

    if (写) {
        fs.writeFileSync(基线文件, JSON.stringify({
            生成于: 'v1.12.0 三层属性结构（v1.10.0 快照已作废：那一版的数值故意换了）',
            说明: '不带队友的战斗基线：100 场固定种子。同一版本内改战斗代码必须逐场一致。',
            记录: 本次
        }, null, 1), 'utf8');
        const 胜 = 本次.filter(x => x.胜).length;
        console.log('已写入 ' + 基线文件);
        console.log('100 场：胜 ' + 胜 + ' / 负 ' + (100 - 胜) + '，回合合计 ' +
            本次.reduce((a, x) => a + x.回合, 0));
        process.exit(0);
    }

    if (!fs.existsSync(基线文件)) {
        console.log('❌ 没有基线快照：' + 基线文件);
        process.exit(1);
    }
    const 旧 = JSON.parse(fs.readFileSync(基线文件, 'utf8')).记录;
    let 差异 = 0;
    for (let i = 0; i < Math.max(旧.length, 本次.length); i++) {
        const a = 旧[i], b = 本次[i];
        if (JSON.stringify(a) !== JSON.stringify(b)) {
            差异++;
            if (差异 <= 10) {
                console.log('❌ 第 ' + i + ' 场不一致');
                console.log('   旧：' + JSON.stringify(a));
                console.log('   新：' + JSON.stringify(b));
            }
        }
    }
    console.log('============================================');
    console.log(' 无队友基线：' + 场数 + ' 场，不一致 ' + 差异 + ' 场');
    console.log('============================================');
    process.exit(差异 === 0 ? 0 : 1);
}
