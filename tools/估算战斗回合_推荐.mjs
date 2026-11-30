// 按推荐配置实算：敌人战力 = 玩家四维战力 × 0.6，敌人气血 = 玩家四维气血 × 0.8，敌人也穿 60% 装备
import fs from 'node:fs';
import path from 'node:path';

global.window = global; global.四界 = {};
const files = [];
(function walk(d) {
    for (const f of fs.readdirSync(d)) {
        const p = path.join(d, f);
        if (fs.statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.js')) files.push(p);
    }
})('js');
files.sort((a, b) => (/js[\\/]data[\\/]/.test(a) ? 0 : 1) - (/js[\\/]data[\\/]/.test(b) ? 0 : 1));
for (const f of files) { try { eval(fs.readFileSync(f, 'utf8')); } catch { } }

const 数值 = 四界.数值, 配置 = 四界.数据.配置;
const 段末 = {
    练气: { 止: 10, 起: 1, 武器: [10, 16], 衣物: [6, 10], 靴: [3, 5], 饰物: [8, 14] },
    筑基: { 止: 20, 起: 11, 武器: [40, 66], 衣物: [30, 48], 靴: [8, 13], 饰物: [50, 80] },
    金丹: { 止: 30, 起: 21, 武器: [300, 420], 衣物: [200, 280], 靴: [20, 30], 饰物: [400, 560] },
    元婴: { 止: 40, 起: 31, 武器: [900, 1250], 衣物: [640, 880], 靴: [34, 48], 饰物: [1300, 1800] }
};
const 段名 = 阶 => 阶 <= 9 ? '练气' : 阶 <= 18 ? '筑基' : 阶 <= 27 ? '金丹' : '元婴';
function 装备(阶) {
    const d = 段末[段名(阶)], 倍 = 1 + 0.04 * (d.止 - d.起);
    const 中 = a => (a[0] + a[1]) / 2 * 倍;
    return { 武器伤害: 中(d.武器), 衣物防御: 中(d.衣物), 靴速度: 中(d.靴), 饰物气血: 中(d.饰物) };
}
const 一击 = (攻, 防) => {
    let 伤害 = 攻.战力 + 攻.武器伤害;
    const 减免 = Math.min(防.防御百分比 || 0, 配置.战斗.防御百分比封顶);
    let 实伤 = 伤害 * (1 - 减免) - 防.防御力;
    return Math.max(1, Math.round(实伤 < 0 ? 0 : 实伤));
};

const 战系数 = 0.6, 血系数 = 0.8, kE = 0.6;
console.log(`推荐配置：敌战力=玩家×${战系数}，敌气血=玩家×${血系数}，敌方装备=${kE * 100}%\n`);
console.log('段\t我战力\t我血\t敌战力\t敌血\t我伤\t敌伤\t回合\t余血%');
for (const 阶 of [5, 9, 14, 18, 23, 27, 32, 36]) {
    const 四 = 数值.取四维(阶), 装 = 装备(阶);
    const 我 = {
        战力: 四.战力, 武器伤害: 装.武器伤害,
        气血上限: 四.气血上限 + 装.饰物气血,
        防御力: 四.防御力 + 装.衣物防御, 防御百分比: 四.防御百分比,
        速度: 四.速度 + 装.靴速度
    };
    const 敌 = {
        战力: 四.战力 * 战系数, 武器伤害: 装.武器伤害 * kE,
        气血上限: 四.气血上限 * 血系数 + 装.饰物气血 * kE,
        防御力: 四.防御力 + 装.衣物防御 * kE, 防御百分比: 四.防御百分比,
        速度: 四.速度 + 装.靴速度 * kE
    };
    const 我伤 = 一击(我, 敌), 敌伤 = 一击(敌, 我);
    const 回合 = Math.ceil(敌.气血上限 / 我伤);
    const 挨打 = Math.min(回合, Math.ceil(我.气血上限 / 敌伤));
    const 余血 = Math.max(0, 1 - (回合 - 1) * 敌伤 / 我.气血上限) * 100;
    console.log(`${段名(阶)}\t${Math.round(我.战力)}\t${Math.round(我.气血上限)}\t${Math.round(敌.战力)}\t${Math.round(敌.气血上限)}\t${我伤}\t${敌伤}\t${回合}\t${余血.toFixed(0)}%`);
}
