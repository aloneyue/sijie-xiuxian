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
const 四界 = ctx.四界;
const 主控 = 四界.主控;
const 测 = 主控.新游戏('页', { 火: 60 }, 60);
测.境界阶 = 9; 测.精力 = 100;
主控.设(测);
// 直接调 页炼丹 不可达（内部），改用 渲染后取 innerHTML 的方式在 自检 里做；这里只打印可锻造数据
console.log(JSON.stringify(主控.可锻造().map(x => ({ 编: x.配方.编号, 够: x.材料够 }))));
const 清单 = 四界.数据.装备.清单.filter(e => e.Lv >= 1 && e.Lv <= 10).map(e => e.部位);
console.log('Lv1-10 部位：', [...new Set(清单)].join('/'));
