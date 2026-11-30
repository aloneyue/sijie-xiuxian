import { 四界, 数值, 建玩家 } from './战斗回合统计.mjs';
console.log('先问缩放 武器=', 数值.装备缩放系数('练气', 9, '武器'));
const 我 = 建玩家(9);
const 汇 = 四界.角色.计算属性(我);
console.log('装备', JSON.stringify(我.装备));
for (const 部位 in 我.装备) {
    const e = 四界.数据.装备.取(我.装备[部位]);
    if (!e) { console.log(部位, '取不到'); continue; }
    console.log(部位, e.编号, e.名称, '档', e.档, 'Lv', e.Lv, '属性', JSON.stringify(e.属性), '缩放', 数值.装备缩放系数(e.档, 9, e.部位).toFixed(3));
}
console.log('派生', JSON.stringify(汇.派生属性));
const 手算 = 16.5 * 数值.装备缩放系数('练气', 9, '武器');
console.log('手算武器', 手算.toFixed(2), '汇.武器伤害', 汇.武器伤害.toFixed(2), '汇.派生.攻击力', 汇.派生属性.攻击力.toFixed(2));
console.log('攻击力', Math.round(汇.攻击力), '气血', Math.round(汇.气血上限), '防御', Math.round(汇.防御力), '速度', 汇.速度.toFixed(1), '武器伤害', Math.round(汇.武器伤害));


