/* ============================================================
 * tools/敌人系数扫描.mjs —— 找「敌人三重系数」落在 3—4 回合 / 胜率 60—90% 的组合
 *
 * 背景（v1.12.0）：
 *   三层结构落地后，玩家侧的占位权重不动；敌人数值仍按「同阶裸装派生 × 系数」生成。
 *   上一版系数（战力 0.6 / 气血 0.7 / 攻击 0.6）实测敌人太软：
 *   八档平均 2.39 回合、玩家胜率 100%、阶 36 敌直伤 5803 vs 玩家血 71.67 万。
 *   本脚本在内存里把敌人的 气血 / 攻击力 / 战力 按网格重算，跑统计，
 *   把满足目标的组合挑出来（不写任何文件）。
 *
 * 用法：
 *   node tools/敌人系数扫描.mjs                 网格扫 + 打印表格
 *   node tools/敌人系数扫描.mjs --场数=100        每档场数（默认 30，定稿后请用 战斗回合统计.mjs 跑 200）
 * ============================================================ */
import { 四界, 配置, 数值, 播种, 跑一档, 档列 } from './战斗回合统计.mjs';

function 参(名, 缺省) {
    const 前 = '--' + 名 + '=';
    const 行 = process.argv.filter(x => x.indexOf(前) === 0)[0];
    if (!行) return 缺省;
    const v = Number(行.slice(前.length));
    return isFinite(v) ? v : 缺省;
}
function 参表(名, 缺省) {
    const 前 = '--' + 名 + '=';
    const 行 = process.argv.filter(x => x.indexOf(前) === 0)[0];
    if (!行) return 缺省;
    const 列 = 行.slice(前.length).split(',').map(Number).filter(x => isFinite(x));
    return 列.length ? 列 : 缺省;
}
const 场数 = 参('场数', 30);

const 配 = 配置.敌人重配;
const 特例表 = 配.特例 || {};

/** 按系数在内存里重算全部敌人数值（与 tools/生成敌人重配.mjs 同一口径） */
function 重配敌人(战力系数, 气血系数, 攻击系数) {
    (四界.数据.敌人.列表 || []).forEach(function (e) {
        if (!(e.阶 > 0)) return;
        const 派 = 数值.裸装派生(e.阶);
        const 特 = 特例表[e.编号] || { 气血: 1, 攻击: 1 };
        e.气血 = Math.max(1, Math.round((派.气血上限 || 0) * 气血系数 * 特.气血));
        e.防御力 = Math.max(1, Math.round((派.防御力 || 0) * 特.攻击));
        e.攻击力 = Math.max(1, Math.round((派.攻击力 || 0) * 攻击系数 * 特.攻击));
        e.战力 = Math.max(1, Math.round(数值.裸装战力(e.阶) * 战力系数 * ((特.气血 + 特.攻击) / 2)));
    });
}

const 战力网格 = 参表('战力', [0.8, 1.0, 1.2, 1.4]);
const 气血网格 = 参表('气血', [0.9, 1.1, 1.3, 1.5, 1.7]);
const 攻击网格 = 参表('攻击', [0.9, 1.1, 1.3, 1.5]);

console.log('============================================================');
console.log(' 敌人三重系数扫描（每档 ' + 场数 + ' 场，固定种子）｜目标：平均 3—4 回合、胜率 60—90%');
console.log(' 固定不动：玩家侧占位权重（派生 攻击/气血/蓝/防御/速度）、装备缩放、防御力封顶 25%');
console.log('============================================================');
console.log(' 战力  气血  攻击 | 平均回合  胜率   我剩血  敌剩血  最低档胜率  零伤档');
console.log('------------------------------------------------------------');

const 结果 = [];
for (const 战 of 战力网格) {
    for (const 血 of 气血网格) {
        for (const 攻 of 攻击网格) {
            重配敌人(战, 血, 攻);
            const 行 = 档列.map(阶 => 跑一档(阶, 场数, 播种));
            const 回合 = 行.reduce((a, r) => a + r.平均回合, 0) / 行.length;
            const 胜率 = 行.reduce((a, r) => a + r.胜率, 0) / 行.length;
            const 我血 = 行.reduce((a, r) => a + r.我剩余血比, 0) / 行.length;
            const 敌血 = 行.reduce((a, r) => a + r.敌剩余血比, 0) / 行.length;
            const 零伤 = 行.filter(r => r.我实伤 === 0 || r.敌实伤 === 0).map(r => r.阶);
            const 最低胜率 = Math.min.apply(null, 行.map(r => r.胜率));
            const 最低档 = 行.filter(r => r.胜率 === 最低胜率).map(r => r.阶).join('、');
            /* 达标口径：平均 3—4 回合、平均胜率 60—90%、双方直伤都 > 0、
             * 且**每一档**胜率 ≥ 40%（不允许「靠平均值盖住 0% 的档」） */
            const 达标 = 回合 >= 3 && 回合 <= 4 && 胜率 >= 60 && 胜率 <= 90 &&
                零伤.length === 0 && 最低胜率 >= 40;
            const 记录 = {
                战力: 战, 气血: 血, 攻击: 攻,
                平均回合: Math.round(回合 * 100) / 100,
                胜率: Math.round(胜率 * 10) / 10,
                最低胜率: Math.round(最低胜率 * 10) / 10,
                最低档: 最低档,
                我剩血: Math.round(我血 * 10) / 10,
                敌剩血: Math.round(敌血 * 10) / 10,
                零伤档: 零伤, 达标
            };
            结果.push(记录);
            console.log(' ' + String(战).padStart(4) + '  ' + String(血).padStart(4) + '  ' + String(攻).padStart(4) +
                ' | ' + String(记录.平均回合).padStart(8) + '  ' + String(Math.round(胜率)).padStart(4) + '%' +
                '  ' + String(Math.round(我血)).padStart(5) + '%' + '  ' + String(Math.round(敌血)).padStart(5) + '%' +
                '  最低 ' + String(Math.round(最低胜率)).padStart(4) + '%(' + 最低档 + ')' +
                (零伤.length ? '  零伤 ' + 零伤.join('、') : '') + (达标 ? '   ★' : ''));
        }
    }
}

console.log('------------------------------------------------------------');
const 候选 = 结果.filter(r => r.达标)
    .sort((a, b) => Math.abs(a.平均回合 - 3.5) - Math.abs(b.平均回合 - 3.5));
if (!候选.length) {
    console.log(' ❌ 本次网格里没有同时满足「3—4 回合 + 胜率 60—90% + 双方都打得穿」的组合');
    const 近似 = 结果.slice().sort((a, b) => Math.abs(a.平均回合 - 3.5) - Math.abs(b.平均回合 - 3.5)).slice(0, 5);
    console.log(' 最接近的 5 组：');
    近似.forEach(r => console.log('   战力×' + r.战力 + ' 气血×' + r.气血 + ' 攻击×' + r.攻击 +
        ' → ' + r.平均回合 + ' 回合 / 胜率 ' + r.胜率 + '% / 零伤档 ' + (r.零伤档.join('、') || '无')));
} else {
    console.log(' ✅ 达标组合 ' + 候选.length + ' 个（按离 3.5 回合最近排序，前 8）：');
    候选.slice(0, 8).forEach(r => console.log('   战力×' + r.战力 + ' 气血×' + r.气血 + ' 攻击×' + r.攻击 +
        ' → ' + r.平均回合 + ' 回合 / 胜率 ' + r.胜率 + '% / 我剩血 ' + r.我剩血 + '% / 敌剩血 ' + r.敌剩血 + '%'));
}
console.log(' 说明：本脚本只改内存，不写文件。定稿后把三个系数写进 配置.敌人重配 再跑 生成敌人重配.mjs。');
