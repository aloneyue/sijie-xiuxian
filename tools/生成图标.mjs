// 生成 js/data/图标.js：把切好的 PNG 内联成 base64，供界面直接引用
// 用法: node tools/生成图标.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(本目录, '..');
const 源 = 'D:/mingyue/ComfyUI_windows_portable/ComfyUI/output/切好的';
const 目标目录 = path.join(ROOT, 'assets', '图标');

// 文件名前缀 → 游戏内装备名
const 映射 = {
    'batch_玄霜_神锋': '玄霜·神锋',
    'batch_血炼_赤霄': '血炼·赤霄',
    'batch_太虚_空冥刃': '太虚·空冥刃',
    'batch_丹心剑': '丹心剑',
    'batch_玄霜_冰魄甲': '玄霜·冰魄甲',
    'batch_丹霞袍': '丹霞袍',
    'batch_紫霄_紫电靴': '紫霄·紫电靴',
    'batch_青棠_玉笛': '青棠·玉笛'
};

fs.mkdirSync(目标目录, { recursive: true });
const 表 = {};
for (const f of fs.readdirSync(源)) {
    if (!f.endsWith('.png')) continue;
    const m = f.match(/^(batch_[^_]+_[^_]+|batch_[^_]+|v\d+_[^_]+)_00001__(\d+)\.png$/);
    if (!m) continue;
    const 前缀 = m[1];
    const 名 = 映射[前缀];
    if (!名) continue;
    if (表[名]) continue; // 取第一张
    const buf = fs.readFileSync(path.join(源, f));
    fs.writeFileSync(path.join(目标目录, 名 + '.png'), buf);
    表[名] = 'data:image/png;base64,' + buf.toString('base64');
}

const 行 = Object.entries(表).map(([k, v]) => '    ' + JSON.stringify(k) + ': ' + JSON.stringify(v));
const js = '/* 自动生成：node tools/生成图标.mjs（素材来自 ComfyUI 出的像素图标，已去底切分） */\n' +
    'window.四界 = window.四界 || {};\n四界.装备图标 = {\n' + 行.join(',\n') + '\n};\n';
fs.writeFileSync(path.join(ROOT, 'js', 'data', '图标.js'), js, 'utf8');
console.log('图标 ' + Object.keys(表).length + ' 张，js 大小 ' + (js.length / 1024).toFixed(0) + 'KB');
