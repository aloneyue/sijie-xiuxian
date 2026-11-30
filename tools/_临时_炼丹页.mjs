import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const 根目录 = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const 元素表 = new Map();
function 造元素(键) {
    const el = {
        id: (键 || '').replace(/^#/, ''), innerHTML: '', textContent: '', value: '', disabled: false,
        style: {}, dataset: {}, children: [], className: '', _key: 键,
        classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
        appendChild(c) { el.children.push(c); return c; },
        addEventListener() { }, removeEventListener() { },
        closest() { return null; }, querySelector() { return 造元素(); }, querySelectorAll() { return []; }, focus() { },
        触发() { }
    };
    return el;
}
function 取元素(键) { if (!元素表.has(键)) 元素表.set(键, 造元素(键)); return 元素表.get(键); }
const 存 = {};
const sandbox = {
    console: { log() { }, error() { }, warn() { }, info() { } }, setTimeout() { }, clearTimeout() { },
    localStorage: { getItem(k) { return 存[k] || null; }, setItem(k, v) { 存[k] = String(v); }, removeItem(k) { delete 存[k]; } },
    document: { readyState: 'loading', body: 造元素('body'), getElementById(id) { return 取元素('#' + id); }, querySelector(s) { return 取元素(s); }, querySelectorAll() { return []; }, createElement() { return 造元素(); }, addEventListener() { } },
    location: { href: 'file:///index.html' }, navigator: { userAgent: 'node' }, addEventListener() { }, removeEventListener() { }, dispatchEvent() { return true; }
};
const ctx = vm.createContext(sandbox);
vm.runInContext('var window = this;', ctx);
vm.runInContext('Math.random = function(){ return 0.3; };', ctx);
const html = fs.readFileSync(path.join(根目录, 'index.html'), 'utf8');
for (const m of html.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)) vm.runInContext(fs.readFileSync(path.join(根目录, m[1]), 'utf8'), ctx, { filename: m[1] });
const 四界 = ctx.四界;
const 主控 = 四界.主控;
const 界面 = 四界.界面;
const 测 = 主控.新游戏('页', { 火: 60 }, 60);
测.境界阶 = 9; 测.精力 = 100;
主控.设(测);
界面.切页('炼丹');
const h = 取元素('#页-炼丹').innerHTML;
console.log('长度', h.length);
const i = h.indexOf('锻造');
console.log('锻造位置', i);
console.log(h.slice(i - 50, i + 700));
