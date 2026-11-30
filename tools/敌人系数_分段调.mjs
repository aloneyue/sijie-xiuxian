/* ============================================================
 * tools/敌人系数_分段调.mjs —— 逐段扫「敌气血 / 敌攻击」，把每一段压到 50—90% 胜率
 *
 * 为什么分段：八档里「段首」与「段末」的强弱完全不一样（段首刚换上本段装备，段末对手到本段峰值）。
 *   一套全局系数必然出现「段首全胜 / 段末全败」，所以按 练气 / 筑基 / 金丹 / 元婴 各调一组。
 *
 * 用法：node tools/敌人系数_分段调.mjs --段=筑基 [--场数=100]
 * ============================================================ */
import { 四界, 配置, 数值, 播种, 跑一档, 档列 } from './战斗回合统计.mjs';

function 参(名, 缺省) {
    const 前 = '--' + 名 + '=';
    const 行 = process.argv.filter(x => x.indexOf(前) === 0)[0];
    if (!行) return 缺省;
    const v = Number(行.slice(前.length));
    return isFinite(v) ? v : 缺省;
}
function 参字(名, 缺省) {
    const 前 = '--' + 名 + '=';
    const 行 = process.argv.filter(x => x.indexOf(前) === 0)[0];
    return 行 ? 行.slice(前.length) : 缺省;
}

const 场数 = 参('场数', 60);
const 段 = 参字('段', '筑基');
const 配 = 配置.敌人重配;
const 特例表 = 配.特例 || {};
const 档名 = (阶) => (阶 <= 9 ? '练气' : 阶 <= 18 ? '筑基' : 阶 <= 27 ? '金丹' : '元婴');

const 段内档 = 档列.filter(阶 => 档名(阶) === 段);
if (!段内档.length) { console.log('段名不对：' + 段); process.exit(1); }

function 重配敌人() {
    (四界.数据.敌人.列表 || []).forEach(function (e) {
        if (!(e.阶 > 0)) return;
        const d = 档名(e.阶);
        const 覆 = (配.按段 || {})[d] || {};
        const 血 = 覆.气血 === undefined ? 配.气血系数 : 覆.气血;
        const 攻 = 覆.攻击 === undefined ? 配.攻击系数 : 覆.攻击;
        const 派 = 数值.裸装派生(e.阶);
        const 特 = 特例表[e.编号] || { 气血: 1, 攻击: 1 };
        e.气血 = Math.max(1, Math.round((派.气血上限 || 0) * 血 * 特.气血));
        e.防御力 = Math.max(1, Math.round((派.防御力 || 0) * 特.攻击));
        e.攻击力 = Math.max(1, Math.round((派.攻击力 || 0) * 攻 * 特.攻击));
        e.战力 = Math.max(1, Math.round(数值.裸装战力(e.阶) * 配.战力系数 * ((特.气血 + 特.攻击) / 2)));
    });
}

console.log('============================================================');
console.log(' ' + 段 + '段扫参（档 ' + 段内档.join('/') + '，每档 ' + 场数 + ' 场）');
console.log(' 目标：每档胜率 50—90%、平均回合 3—4');
console.log('============================================================');
console.log(' 气血  攻击 | ' + 段内档.map(s => '阶' + s + ' 回合/胜率').join('  ') + '  段平均回合  段平均胜率');
console.log('------------------------------------------------------------');

const 结果 = [];
const 血网 = (() => {
    const a = 参字('气血', '');
    return a ? a.split(',').map(Number).filter(x => isFinite(x)) : [1.8, 2.2, 2.6, 3.0, 3.2];
})();
const 攻网 = (() => {
    const a = 参字('攻击', '');
    return a ? a.split(',').map(Number).filter(x => isFinite(x)) : [1.8, 2.2, 2.6, 3.0, 3.4];
})();
for (const 血 of 血网) {
    for (const 攻 of 攻网) {
        配.按段[段] = { 气血: 血, 攻击: 攻 };
        重配敌人();
        const 行 = 段内档.map(阶 => 跑一档(阶, 场数, 播种));
        const 回合 = 行.reduce((a, r) => a + r.平均回合, 0) / 行.length;
        const 胜率 = 行.reduce((a, r) => a + r.胜率, 0) / 行.length;
        const 最低 = Math.min.apply(null, 行.map(r => r.胜率));
        const 达标 = 回合 >= 3 && 回合 <= 4 && 最低 >= 50 && 胜率 >= 50 && 胜率 <= 90;
        结果.push({ 血, 攻, 回合, 胜率, 最低, 达标 });
        console.log(' ' + String(血).padStart(4) + '  ' + String(攻).padStart(4) + ' | ' +
            行.map(r => (r.平均回合 + '/' + Math.round(r.胜率) + '%').padStart(9)).join('  ') +
            '   ' + String(Math.round(回合 * 100) / 100).padStart(8) + '    ' + String(Math.round(胜率)).padStart(4) + '%' +
            (达标 ? '  ★' : ''));
    }
}
console.log('------------------------------------------------------------');
const 佳 = 结果.filter(r => r.达标).sort((a, b) => Math.abs(a.回合 - 3.5) - Math.abs(b.回合 - 3.5));
if (佳.length) {
    console.log(' 推荐（离 3.5 回合最近）：气血 ×' + 佳[0].血 + ' / 攻击 ×' + 佳[0].攻 +
        ' → ' + 佳[0].回合 + ' 回合 / ' + Math.round(佳[0].胜率) + '%（最低档 ' + Math.round(佳[0].最低) + '%）');
} else {
    const 近 = 结果.slice().sort((a, b) => Math.abs(a.回合 - 3.5) - Math.abs(b.回合 - 3.5)).slice(0, 3);
    console.log(' 没有完全达标的组合，最接近：');
    近.forEach(r => console.log('   气血 ×' + r.血 + ' 攻击 ×' + r.攻 + ' → ' + Math.round(r.回合 * 100) / 100 +
        ' 回合 / ' + Math.round(r.胜率) + '%（最低档 ' + Math.round(r.最低) + '%）'));
}
console.log(' 说明：只改内存，不写文件。定稿后把四段系数写进 配置.敌人重配.按段 再跑 生成敌人重配.mjs。');
