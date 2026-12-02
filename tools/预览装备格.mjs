// 生成一张"预览页"：用真实 style.css + 真实图标数据，摆 4 个装备格
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(本目录, '..');
global.window = global;
eval(fs.readFileSync(path.join(ROOT, 'js/data/图标.js'), 'utf8'));
const 图 = window.四界.装备图标 || {};

const 样 = [
    { 部位: '衣物', 名: '玄霜·神铠', 品: '地', Lv: 12, 述: '护体 +186｜精血 +420', 词: '冰封(25%,1)' },
    { 部位: '衣物', 名: '紫霄·劫衣', 品: '地', Lv: 9, 述: '护体 +174｜暴击 +8', 词: '' },
    { 部位: '衣物', 名: '丹兵·丹霞', 品: '地', Lv: 11, 述: '护体 +162｜真元 +260', 词: '' },
    { 部位: '靴', 名: '紫霄·劫足', 品: '地', Lv: 7, 述: '身法 +34｜命中 +5', 词: '' },
    { 部位: '靴', 名: '玄霜·神履', 品: '地', Lv: 6, 述: '身法 +30', 词: '' },
    { 部位: '武器', 名: '玄霜·神锋', 品: '地', Lv: 12, 述: '攻伐 +186', 词: '' }
];

const 卡 = (x) => {
    const 有图 = 图[x.名];
    return `<button type="button" class="装备格格 品-${x.品}${有图 ? ' 有图' : ''}">
      ${有图 ? `<span class="格图" style="background-image:url(${有图})"></span>` : ''}
      <span class="格部位">${x.部位}</span>
      <span class="格名">${x.名}</span>
      <span class="格品">${x.品}品 · Lv${x.Lv}</span>
      <span class="格述">${x.述}</span>
      ${x.词 ? `<span class="格述 红">特殊：${x.词}</span>` : ''}
    </button>`;
};

const html = `<!doctype html><html lang="zh"><head><meta charset="utf-8">
<link rel="stylesheet" href="../css/style.css">
<style>body{padding:16px;background:var(--底);}
.装备格{grid-template-columns:1fr 1fr;max-width:520px;}</style></head>
<body><div class="装备格">${样.map(卡).join('')}</div></body></html>`;

fs.writeFileSync(path.join(本目录, '_预览装备格.html'), html, 'utf8');
console.log('已生成，图数', Object.keys(图).length);
