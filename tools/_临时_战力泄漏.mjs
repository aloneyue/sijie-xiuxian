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
vm.runInContext(`
var __rand = (function(){ var s=1; return { seed:function(v){s=v>>>0;}, next:function(){ s=(s+0x6D2B79F5)|0; var t=Math.imul(s^(s>>>15),1|s); t=(t+Math.imul(t^(t>>>7),61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; } }; })();
Math.random = function(){ return __rand.next(); };
`, ctx);
const html = fs.readFileSync(path.join(根目录, 'index.html'), 'utf8');
for (const m of html.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)) vm.runInContext(fs.readFileSync(path.join(根目录, m[1]), 'utf8'), ctx, { filename: m[1] });
const 四界 = ctx.四界;
const 配置 = 四界.数据.配置;
const 测 = 四界.主控.新游戏('伤害', { 火: 60 }, 60);
测.境界阶 = 20;
const 打 = function () {
    vm.runInContext('__rand.seed(20260101);', ctx);
    四界.角色.回满(测);
    const s = 四界.战斗.创建(测, [{ 编号: 'N-18' }], {});
    四界.战斗.自动战斗(s);
    return s.日志.join('\n');
};
const a = 打();
const 备 = JSON.parse(JSON.stringify(配置.战力.权重));
Object.keys(配置.战力.权重).forEach(k => { 配置.战力.权重[k] = 0; });
const b = 打();
配置.战力.权重 = 备;
const 行a = a.split('\n'), 行b = b.split('\n');
console.log('行数', 行a.length, 行b.length);
for (let i = 0; i < Math.max(行a.length, 行b.length); i++) {
    if (行a[i] !== 行b[i]) { console.log('第', i, '行不同：\n A:', 行a[i], '\n B:', 行b[i]); }
}
