// 导出「现在能获得的材料表」和「怪物列表」为 markdown
import fs from 'node:fs';

const 丹药 = fs.readFileSync('js/data/丹药.js', 'utf8');
const 敌人 = fs.readFileSync('js/data/敌人.js', 'utf8');
const 地图 = fs.readFileSync('js/data/地图.js', 'utf8');

/* --- 材料 --- */
const 材料行 = [];
for (const line of 丹药.split('\n')) {
    const m = line.match(/^\s*'(C-\d+)\|([^']+)'/);
    if (!m) continue;
    const f = line.split('|').map(s => s.replace(/^\s*'|',?\s*$/g, '').trim());
    材料行.push({ 编号: f[0], 名称: f[1], 来源: f[2] || '', 售价: f[3] || '', 稀有度: f[4] || '', 说明: f[5] || '' });
}

/* --- 地点：按类型列产出 --- */
const 矿脉 = [], 森林 = [], 妖兽巢 = [];
for (const line of 地图.split('\n')) {
    const m = line.match(/^\s*'(D\d+)\|([^']+)'/);
    if (!m) continue;
    const f = line.split('|').map(s => s.replace(/^\s*'|',?\s*$/g, '').trim());
    const 类型 = f[7] || '普通';
    const 项 = { 名称: f[1], 解锁: f[5], 产出: f[4] };
    if (类型 === '矿脉') 矿脉.push(项);
    else if (类型 === '森林') 森林.push(项);
    else if (类型 === '妖兽巢') 妖兽巢.push(项);
}

/* --- 敌人 --- */
const 敌行 = [];
for (const line of 敌人.split('\n')) {
    const m = line.match(/^\s*'(N-\d+)\|([^']+)'/);
    if (!m) continue;
    const f = line.split('|').map(s => s.replace(/^\s*'|',?\s*$/g, '').trim());
    敌行.push({ 编号: f[0], 名称: f[1], 阶: f[2], 战力: f[3], 攻击: f[4], 气血: f[5], 防御: f[7], 防御百分比: f[8], 速度: f[9], 特性: f[12] || '无', 说明: f[13] || '' });
}

let md = `# 四界 · 现在能获得的材料表\n\n> 由 data 直接导出。稀有度：普通 / 少见 / 稀有 / 传说\n\n`;
md += `## 一、矿物（矿脉开采获得）\n\n| 编号 | 名称 | 稀有度 | 售价 | 产地 | 说明 |\n|---|---|---|---|---|---|\n`;
for (const r of 材料行.filter(r => 矿脉.some(k => k.产出.includes(r.名称)))) {
    md += `| ${r.编号} | ${r.名称} | ${r.稀有度} | ${r.售价} | ${矿脉.filter(k => k.产出.includes(r.名称)).map(k => k.名称).join(' / ')} | ${r.说明} |\n`;
}
md += `\n## 二、木材（森林开采获得）\n\n| 编号 | 名称 | 稀有度 | 售价 | 产地 | 说明 |\n|---|---|---|---|---|---|\n`;
for (const r of 材料行.filter(r => 森林.some(k => k.产出.includes(r.名称)))) {
    md += `| ${r.编号} | ${r.名称} | ${r.稀有度} | ${r.售价} | ${森林.filter(k => k.产出.includes(r.名称)).map(k => k.名称).join(' / ')} | ${r.说明} |\n`;
}
md += `\n## 三、骨牙鳞（妖兽巢猎兽掉落）\n\n| 编号 | 名称 | 稀有度 | 售价 | 产地 | 说明 |\n|---|---|---|---|---|---|\n`;
for (const r of 材料行.filter(r => 妖兽巢.some(k => k.产出.includes(r.名称)))) {
    md += `| ${r.编号} | ${r.名称} | ${r.稀有度} | ${r.售价} | ${妖兽巢.filter(k => k.产出.includes(r.名称)).map(k => k.名称).join(' / ')} | ${r.说明} |\n`;
}
md += `\n## 四、全部材料一览（按编号）\n\n| 编号 | 名称 | 稀有度 | 售价 | 来源 |\n|---|---|---|---|---|\n`;
for (const r of 材料行) md += `| ${r.编号} | ${r.名称} | ${r.稀有度} | ${r.售价} | ${r.来源} |\n`;
md += `\n合计 **${材料行.length}** 种材料。\n`;

md += `\n---\n\n# 四界 · 怪物列表\n\n> 由 data 直接导出。共 ${敌行.length} 只。\n\n`;
md += `| 编号 | 名称 | 阶 | 战力 | 攻击力 | 气血 | 防御力 | 防御% | 速度 | 特性 | 说明 |\n|---|---|---|---|---|---|---|---|---|---|---|\n`;
for (const r of 敌行) md += `| ${r.编号} | ${r.名称} | ${r.阶} | ${r.战力} | ${r.攻击} | ${r.气血} | ${r.防御} | ${r.防御百分比} | ${r.速度} | ${r.特性} | ${r.说明} |\n`;

md += `\n## 妖兽巢里会遇到谁\n\n| 地点 | 解锁阶 | 会遇到的妖兽 |\n|---|---|---|\n`;
const 巢兽 = { '灰鼠洞': '蜡蚧虫群 / 偷粮灰鼠 / 赤眼野犬', '石傀谷': '石傀 / 铁甲岩蟒', '蛟脊潭': '火脉炎蛇 / 三尾妖狐', '逆鳞渊': '妖将·裂山 / 守门石像' };
for (const k of 妖兽巢) md += `| ${k.名称} | ${k.解锁} | ${巢兽[k.名称] || k.产出} |\n`;

fs.mkdirSync('docs/清单', { recursive: true });
fs.writeFileSync('docs/清单/材料表_当前版本.md', md, 'utf8');
console.log('材料', 材料行.length, '件；敌人', 敌行.length, '只；已写 docs/清单/材料表_当前版本.md');
