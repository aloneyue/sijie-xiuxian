/* tools/截图文档.mjs —— 把一份 html 文档整页截图，用来肉眼验收排版
 * 用法：node tools/截图文档.mjs docs/四界世界观总纲.html [输出.png]
 * 只用 Node 内置 fetch + WebSocket 驱动 Chrome，无依赖。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const 目标文件 = process.argv[2];
if (!目标文件) { console.error('用法: node tools/截图文档.mjs <文件.html> [输出.png]'); process.exit(1); }
const 输出 = process.argv[3] || path.join(本目录, '_文档预览.png');
const 起 = Number(process.argv[4] || 0);
const 高参 = Number(process.argv[5] || 0);
const 端口 = 9388;
const 用户目录 = path.join(本目录, '_cdp_profile_doc');

const Chrome路径 = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].find(p => fs.existsSync(p));
if (!Chrome路径) { console.error('没找到 Chrome/Edge'); process.exit(1); }

const 页面URL = 'file:///' + path.resolve(目标文件).replace(/\\/g, '/')
    .split('/').map((s, i) => i === 0 ? s : encodeURIComponent(s)).join('/');

const 等待 = ms => new Promise(r => setTimeout(r, ms));
const 子进程 = spawn(Chrome路径, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    `--remote-debugging-port=${端口}`, `--user-data-dir=${用户目录}`,
    '--window-size=1100,1600', '--no-first-run', '--no-default-browser-check', 'about:blank'
], { stdio: 'ignore' });

let 目标 = null;
for (let i = 0; i < 60; i++) {
    await 等待(300);
    try {
        const r = await fetch(`http://127.0.0.1:${端口}/json/list`);
        const 列 = await r.json();
        目标 = 列.find(t => t.type === 'page');
        if (目标) break;
    } catch { /* 还没起来 */ }
}
if (!目标) { 子进程.kill(); console.error('连不上 Chrome'); process.exit(1); }

const ws = new WebSocket(目标.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let 序号 = 0; const 挂起 = new Map();
ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && 挂起.has(m.id)) {
        const { 成功, 失败 } = 挂起.get(m.id); 挂起.delete(m.id);
        m.error ? 失败(new Error(JSON.stringify(m.error))) : 成功(m.result);
    }
};
const 发 = (方法, 参数 = {}) => new Promise((成功, 失败) => {
    const id = ++序号; 挂起.set(id, { 成功, 失败 });
    ws.send(JSON.stringify({ id, method: 方法, params: 参数 }));
});

await 发('Page.enable');
await 发('Emulation.setDeviceMetricsOverride', { width: 1100, height: 1600, deviceScaleFactor: 2, mobile: false });
await 发('Page.navigate', { url: 页面URL });
await 等待(1200);
const 尺寸 = await 发('Runtime.evaluate', { expression: 'document.documentElement.scrollHeight' });
const 高 = 高参 || Math.min(Math.ceil(尺寸.result.value), 20000);
const shot = await 发('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 起, width: 1100, height: Math.min(高, 4000), scale: 1 } });
fs.writeFileSync(输出, Buffer.from(shot.data, 'base64'));
console.log(`已截图 ${输出}（1100 × ${Math.min(高, 4000)}，从 y=${起}；整页高 ${尺寸.result.value}）`);
ws.close(); 子进程.kill();
