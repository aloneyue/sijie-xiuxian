// 临时：按名字查材料编号，确认都有
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const 根目录 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function 造元素() {
    return {
        id: '', innerHTML: '', textContent: '', value: '', disabled: false, style: {}, dataset: {}, children: [],
        classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
        appendChild(c) { return c; }, addEventListener() { }, removeEventListener() { },
        closest() { return null; }, querySelector() { return 造元素(); }, querySelectorAll() { return []; }, focus() { }
    };
}
const 存 = {};
const sandbox = {
    console: { log() { }, error() { }, warn() { }, info() { } }, setTimeout() { }, clearTimeout() { },
    localStorage: { getItem(k) { return 存[k] || null; }, setItem(k, v) { 存[k] = String(v); }, removeItem(k) { delete 存[k]; } },
    document: { readyState: 'loading', body: 造元素(), getElementById() { return 造元素(); }, querySelector() { return 造元素(); }, querySelectorAll() { return []; }, createElement() { return 造元素(); }, addEventListener() { } },
    location: { href: 'file:///index.html' }, navigator: { userAgent: 'node' }, addEventListener() { }, removeEventListener() { }, dispatchEvent() { return true; }
};
const ctx = vm.createContext(sandbox);
vm.runInContext('var window = this;', ctx);
vm.runInContext('Math.random = function(){ return 0.3; };', ctx);
const html = fs.readFileSync(path.join(根目录, 'index.html'), 'utf8');
for (const m of html.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)) vm.runInContext(fs.readFileSync(path.join(根目录, m[1]), 'utf8'), ctx, { filename: m[1] });
const 材 = ctx.四界.数据.材料;
const 名们 = ['粗铁矿', '灰鼠肩胛骨', '老松木', '妖皮', '兽筋', '青石', '赤铜矿',
    '寒铁矿石', '毒棘藤芯', '紫藤木', '青金砂', '玄铁石',
    '紫金矿', '妖狼王锁骨', '雷击木', '灵蚕丝', '赤炎晶', '寒髓玉',
    '玄晶矿', '蛟龙逆鳞', '万年沉木', '星辰木', '玄铁砂', '幽泉寒玉', '地心赤金',
    '玄天玉髓', '星陨铁', '兽王头骨', '九幽寒晶'];
const 缺 = [];
名们.forEach(n => { const m = 材.按名取(n); if (!m) 缺.push(n); else console.log(n, '→', m.编号); });
console.log('缺的：', 缺.length ? 缺.join('、') : '无');
