// 一次性：把化神段敌人按倍数重算（战力/攻击力/气血），用于把 1—2 回合拉到 3—4 回合
// 字段：编号|名称|阶|战力|攻击力|气血|蓝量|防御力|防御%|速度|武器伤害|招式系数%|特性|说明|属性|体质
// 用法: node tools/调化神敌人.mjs 血倍 攻倍 [写]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(本目录, '..');
const 文件 = path.join(ROOT, 'js/data/敌人.js');

const 血倍 = Number(process.argv[2] || 1);
const 攻倍 = Number(process.argv[3] || 1);
const 写 = process.argv[4] === '写';

let 文本 = fs.readFileSync(文件, 'utf8').replace(/^\uFEFF/, '');
const 行表 = 文本.split('\n');
for (let i = 0; i < 行表.length; i++) {
    const m = 行表[i].match(/^(\s*)'(N-(\d+)\|[^']*)'(,?)\s*$/);
    if (!m) continue;
    const 域 = m[2].split('|');
    const 阶 = Number(域[2]);
    if (!(阶 >= 38)) continue;
    域[3] = String(Math.round(Number(域[3]) * 攻倍));   // 战力
    域[4] = String(Math.round(Number(域[4]) * 攻倍));   // 攻击力
    域[5] = String(Math.round(Number(域[5]) * 血倍));   // 气血
    行表[i] = m[1] + "'" + 域.join('|') + "'" + m[3];
}
const 新 = 行表.join('\n');
if (写) { fs.writeFileSync(文件, 新, 'utf8'); console.log('已写入'); }
新.split('\n').filter(l => /'N-(3[2-9])\|/.test(l)).forEach(l => {
    const 域 = l.trim().replace(/^'|',?$/g, '').split('|');
    console.log(域[0], 域[1], '阶', 域[2], '战力', 域[3], '攻', 域[4], '血', 域[5]);
});
