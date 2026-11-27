// 四界演示版：真实浏览器加载，抓 JS 报错 + 截图
import { spawn } from "node:child_process";
import fs from "node:fs";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const URL = "file:///D:/mingyue/%E5%9B%9B%E7%95%8C%E6%BC%94%E7%A4%BA%E7%89%88/index.html";
const OUT = "D:\\mingyue\\四界演示版\\qa";
const PORT = 9466;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUT, { recursive: true });
const p = spawn(EDGE, ["--headless=new", `--remote-debugging-port=${PORT}`, "--window-size=390,1200", "--hide-scrollbars", URL], { stdio: "ignore" });
let t;
for (let i = 0; i < 60 && !t; i++) { try { const j = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); t = j.find((x) => x.type === "page" && x.webSocketDebuggerUrl); } catch {} if (!t) await sleep(250); }
const ws = new WebSocket(t.webSocketDebuggerUrl); let id = 0; const w = new Map();
const errors = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push((m.params.args || []).map(a => a.value || a.description).join(" "));
};
await new Promise((r) => (ws.onopen = r));
const send = (m, pr = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: pr })); return new Promise((r) => w.set(i, r)); };
const ev = async (x) => (await send("Runtime.evaluate", { expression: x, returnByValue: true })).result?.result?.value;
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(`${OUT}\\${name}`, Buffer.from(r.result.data, "base64")); console.log("->", name); };

await send("Page.enable"); await send("Runtime.enable"); await sleep(1500);
console.log("标题:", await ev("document.title"));
console.log("body 字数:", await ev("document.body.innerText.length"));
console.log("按钮数:", await ev("document.querySelectorAll('button').length"));
await shot("01_首屏.png");

// 尝试走一遍开局
const 点 = (s) => ev(`(function(){var b=[].slice.call(document.querySelectorAll("button")).filter(function(x){return x.textContent.trim().indexOf(${JSON.stringify(s)})>=0;})[0]; if(b){b.click();return 1;} return 0;})()`);
console.log("点「开始」:", await 点("开始"));
await sleep(600);
await shot("02_开局.png");
console.log("页面文本片段:", (await ev("document.body.innerText")).slice(0, 120).replace(/\n/g, " | "));
console.log("\nJS 错误数:", errors.length);
errors.slice(0, 5).forEach((e) => console.log("  !", String(e).slice(0, 200)));
ws.close(); p.kill();
