/* ============================================================
 * tools/战斗回合统计.mjs —— v1.12.0 的重点验收：同境界一战打几个回合
 *
 * 口径（按任务书 ⑦）：
 *   · 玩家穿「该段 Lv 段末装备」（设计稿《装备清单_v1》各段区间中值对应的那一套真实装备）
 *   · 玩家灵根/体质按「中等偏上」固定（五根共 360 点 → 灵根系数 50.4%；真体 → 体质 +25%）
 *   · 对手 = 重配后的同阶敌人（敌人表里「阶」等于该档的那一只；没有就取最近阶）
 *   · 每档跑 200 场（固定种子，可复现），输出 平均回合 / 胜负比 / 打完剩余血量%
 *
 * 目标：平均回合落在 3—4，玩家胜率 > 60%。不在区间就照实打出来，别改数。
 *
 * 用法：
 *   node tools/战斗回合统计.mjs
 *   node tools/战斗回合统计.mjs --场数=100
 *   node tools/战斗回合统计.mjs --基础攻击系数=3.5      （临时改系数看会落多少回合，不改文件）
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const 根目录 = path.resolve(本目录, '..');

function 参(名, 缺省) {
    const 前 = '--' + 名 + '=';
    const 行 = process.argv.filter(x => x.indexOf(前) === 0)[0];
    if (!行) return 缺省;
    const v = Number(行.slice(前.length));
    return isFinite(v) ? v : 缺省;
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
    for (const m of html.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)) {
        vm.runInContext(fs.readFileSync(path.join(根目录, m[1]), 'utf8'), ctx, { filename: m[1] });
    }
    const 四界 = ctx.四界 || sandbox.四界;
    return { 四界, 播种: (n) => vm.runInContext('__rand.seed(' + n + ')', ctx) };
}

const { 四界, 播种 } = 加载();
const 配置 = 四界.数据.配置;
const 数值 = 四界.数值;
const 角色模块 = 四界.角色;
const 战斗 = 四界.战斗;

const 覆盖系数 = 参('攻击力倍数', null);
if (覆盖系数 !== null) {
    /* 临时把「派生.攻击力」的权重乘一个倍数，看回合数怎么变（不写文件） */
    const d = 配置.派生.攻击力;
    Object.keys(d).forEach(function (k) { if (k !== '系数' && k !== '指数') d[k] *= 覆盖系数; });
    console.log('⚠ 临时把 派生.攻击力 权重 ×' + 覆盖系数 + '（只影响本次运行）');
}

/* ---------------- 每档穿「该阶对应 Lv 的四件装备」 ----------------
 * v1.12.0：装备表换成 125 件（带 Lv），不再手写那四件演示装备 ——
 *   直接从 数据.装备.清单 里按「境界档 = 该阶所属档」+「Lv 最接近该阶」取四个部位。
 */
const 档名 = (阶) => (阶 <= 9 ? '练气' : 阶 <= 18 ? '筑基' : 阶 <= 27 ? '金丹' : 阶 <= 36 ? '元婴' : '化神');
function 穿一套(阶) {
    const 档 = 档名(阶);
    const 列 = (四界.数据.装备.清单 || []).filter(e => e.档 === 档);
    const 部位列 = ['武器', '衣物', '靴', '饰物'];
    const 装 = {};
    部位列.forEach(function (部位) {
        const 候 = 列.filter(e => e.部位 === 部位);
        if (!候.length) { 装[部位] = ''; return; }
        候.sort((a, b) => Math.abs((a.Lv || 0) - 阶) - Math.abs((b.Lv || 0) - 阶));
        装[部位] = 候[0].编号;
    });
    return 装;
}

/* 每段首层 + 末层 */
const 档列 = [1, 9, 10, 18, 19, 27, 28, 36, 38, 39, 40, 41, 43, 45];

/* 同阶敌人：先按「阶」精确找，找不到取阶最近的（N-99 木桩不算） */
function 同阶敌人(阶) {
    const 列 = 四界.数据.敌人.列表.filter(e => e.阶 > 0);
    const 精确 = 列.filter(e => e.阶 === 阶);
    if (精确.length) return 精确[0];
    let 佳 = null, 差 = Infinity;
    列.forEach(e => {
        const d = Math.abs(e.阶 - 阶);
        if (d < 差) { 差 = d; 佳 = e; }
    });
    return 佳;
}

/* ---------------- 建玩家（固定灵根/体质，按档换装备与境界） ---------------- */
const 灵根 = { 火: 100, 水: 80, 木: 70, 金: 60, 土: 50 };     // 共 360 点
function 建玩家(阶) {
    const 体 = 角色模块.体质按名('朱雀体') || null;                  // 真体 → 体质系数 25%、火伤 +60%
    const 角色 = 角色模块.新建角色('验收', 灵根, 85, 体);
    角色.境界阶 = 阶;
    角色.已学功法 = ['X-F-05', 'X-F-01', 'F-36'];
    角色.功法槽 = { 心法: 'X-F-05', 攻击: 'X-F-01', 身法: 'F-36' };
    角色.主修功法 = 'X-F-05';
    角色.装备 = 穿一套(阶) || {};
    /* v1.34.0：支持环境变量指定命格，用来算不同命格的八档胜率：
     *   $env:命格='绝命孤煞'; node tools\战斗回合统计.mjs */
    if (process.env.SJ_MINGE) 角色.命格 = process.env.SJ_MINGE;
    角色模块.回满(角色);
    四界.主控.设(角色);
    return 角色;
}

/* 一档：跑 N 场，返回汇总（供 扫描 脚本复用） */
function 跑一档(阶, 场数, 播种) {
    const 敌 = 同阶敌人(阶);
    const 角色 = 建玩家(阶);
    const 汇总 = 角色模块.计算属性(角色);
    let 回合合 = 0, 胜 = 0, 我血比 = 0, 敌血比 = 0, 未结束 = 0;
    let 敌攻 = 0, 敌血 = 0, 我实伤 = 0, 敌实伤 = 0;
    for (let i = 0; i < 场数; i++) {
        播种(70000 + 阶 * 1000 + i);
        const s = 战斗.创建(角色, [{ 编号: 敌.编号 }], {});
        战斗.自动战斗(s);
        回合合 += s.回合数;
        if (s.胜利) 胜++;
        if (!s.结束) 未结束++;
        我血比 += Math.max(0, s.我方.气血 / s.我方.气血上限);
        const 敌们 = s.敌方 || [];
        敌血比 += 敌们.length ? 敌们.reduce((a, e) => a + Math.max(0, e.气血 / e.气血上限), 0) / 敌们.length : 0;
        if (i === 0) {
            敌攻 = (敌们[0] && 敌们[0].原始攻击力 !== undefined) ? 敌们[0].原始攻击力 : 0;
            敌血 = (敌们[0] && 敌们[0].气血上限) || 0;
            /* 一击实伤（双方都取招式里最强的一下，不含 buff）——用来看「直伤到底能不能破防」 */
            const 招 = s.我方.招式[1] || s.我方.招式[0];
            我实伤 = 战斗.计算伤害(s.我方, 敌们[0], 招).实伤;
            敌实伤 = 战斗.计算伤害(敌们[0], s.我方, 敌们[0].招式[0]).实伤;
        }
    }
    return {
        阶, 段: 档名(阶), 敌: 敌.编号 + ' ' + 敌.名称,
        平均回合: Math.round(回合合 / 场数 * 100) / 100,
        胜率: Math.round(胜 / 场数 * 1000) / 10,
        我剩余血比: Math.round(我血比 / 场数 * 1000) / 10,
        敌剩余血比: Math.round(敌血比 / 场数 * 1000) / 10,
        未结束: 未结束,
        我攻击力: Math.round(汇总.攻击力), 我气血: Math.round(汇总.气血上限), 我战力: Math.round(汇总.战力),
        敌攻击力: Math.round(敌攻), 敌气血: Math.round(敌血), 敌战力: Math.round(敌.战力),
        我实伤: Math.round(我实伤), 敌实伤: Math.round(敌实伤)
    };
}


/* ---------------- 跑 ---------------- */
const 场数 = 参('场数', 200);

function 跑全档(每档场数) {
    return 档列.map(阶 => 跑一档(阶, 每档场数, 播种));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const 行 = 跑全档(场数);
    const 配 = 四界.数据.配置;
    console.log('============================================================');
    console.log(' 四界 v1.12.0 · 同阶战斗回合统计（每档 ' + 场数 + ' 场，固定种子）');
    console.log(' 三层结构：基础属性(气血/精神/心气) ' + 配.基础属性.基准阶 + ' 阶各 ' + 配.基础属性.气血 +
        '｜派生权重：' + Object.keys(配.派生).map(k => k + '=' + JSON.stringify(配.派生[k])).join(' '));
    console.log(' 灵根只作用于本系专精（根 100 → +30%），不进基础属性；体质幅档 ' +
        (角色模块.体质系数(建玩家(9)) * 100).toFixed(0) + '%（资质 ' + 建玩家(9).资质 + '）');
    console.log('============================================================');
    console.log(' 阶  段    对手              我 攻/血              敌 攻/血              直伤(我/敌)        平均回合 胜率  我剩血 敌剩血');
    console.log('---------------------------------------------------------------------------------------------------------');
    行.forEach(r => {
        console.log(' ' + String(r.阶).padStart(2) + '  ' + r.段 + '  ' + String(r.敌.split(' ')[1]).padEnd(14, ' ') + '  ' +
            (数值.格式数值(r.我攻击力) + '/' + 数值.格式数值(r.我气血)).padEnd(20) + '  ' +
            (数值.格式数值(r.敌攻击力) + '/' + 数值.格式数值(r.敌气血)).padEnd(20) + '  ' +
            (数值.格式数值(r.我实伤) + '/' + 数值.格式数值(r.敌实伤)).padEnd(16) + '  ' +
            String(r.平均回合).padStart(6) + '  ' + String(Math.round(r.胜率)).padStart(3) + '%  ' +
            String(Math.round(r.我剩余血比)).padStart(4) + '%  ' + String(Math.round(r.敌剩余血比)).padStart(4) + '%' +
            (r.未结束 ? '（' + r.未结束 + ' 场没打完）' : ''));
    });
    const 总回合 = 行.reduce((a, r) => a + r.平均回合, 0) / 行.length;
    const 总胜率 = 行.reduce((a, r) => a + r.胜率, 0) / 行.length;
    const 未结束 = 行.reduce((a, r) => a + r.未结束, 0);
    const 零伤档 = 行.filter(r => r.我实伤 === 0 || r.敌实伤 === 0).map(r => r.阶);
    console.log('---------------------------------------------------------------------------------------------------------');
    console.log(' 八档平均回合：' + (Math.round(总回合 * 100) / 100) + '（目标 3—4）｜平均胜率：' + (Math.round(总胜率 * 10) / 10) + '%（目标 > 60%）' +
        (未结束 ? '｜没打完 ' + 未结束 + ' 场' : ''));
    if (零伤档.length) console.log(' ⚠ 直伤打不穿的档：' + 零伤档.join('、') + ' 阶（这些档只能靠灼烧/流血这类按比例掉血收尾）');
    const 达标 = 总回合 >= 3 && 总回合 <= 4 && 总胜率 > 60 && 未结束 === 0 && 零伤档.length === 0;
    console.log(达标 ? ' ✅ 落在目标区间' : ' ❌ 不在目标区间（照实报，不改数）');

    fs.writeFileSync(path.join(本目录, '战斗回合统计结果.json'), JSON.stringify({
        生成于: new Date().toISOString().slice(0, 16),
        层级: '三层结构（基础属性 → 派生 → 战力统计）',
        派生权重: 配.派生,
        每档场数: 场数,
        平均回合: Math.round(总回合 * 100) / 100,
        平均胜率: Math.round(总胜率 * 10) / 10,
        未结束场次: 未结束,
        直伤打不穿的档: 零伤档,
        明细: 行
    }, null, 1), 'utf8');
    console.log(' 明细已写入 tools/战斗回合统计结果.json');
}

export { 四界, 配置, 数值, 播种, 跑一档, 跑全档, 档列, 建玩家, 同阶敌人 };
export const 是主程序 = import.meta.url === pathToFileURL(process.argv[1] || '').href;

