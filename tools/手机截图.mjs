import { spawn } from "node:child_process";
import fs from "node:fs";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const URL = "file:///D:/mingyue/%E5%9B%9B%E7%95%8C%E6%BC%94%E7%A4%BA%E7%89%88/dist/%E5%9B%9B%E7%95%8C.html";
const OUT = "D:\\mingyue\\四界演示版\\qa";
const PORT = 9477;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const p = spawn(EDGE, ["--headless=new", `--remote-debugging-port=${PORT}`, "--window-size=390,844", "--hide-scrollbars", URL], { stdio: "ignore" });
let t;
for (let i = 0; i < 60 && !t; i++) { try { const j = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); t = j.find((x) => x.type === "page" && x.webSocketDebuggerUrl); } catch {} if (!t) await sleep(250); }
const ws = new WebSocket(t.webSocketDebuggerUrl); let id = 0; const w = new Map();
const errs = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } if (m.method === "Runtime.exceptionThrown") errs.push(m.params.exceptionDetails?.text); };
await new Promise((r) => (ws.onopen = r));
const send = (m, pr = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: pr })); return new Promise((r) => w.set(i, r)); };
const ev = async (x) => (await send("Runtime.evaluate", { expression: x, returnByValue: true })).result?.result?.value;
const shot = async (n) => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(`${OUT}\\${n}`, Buffer.from(r.result.data, "base64")); console.log("->", n); };

await send("Page.enable"); await send("Runtime.enable"); await sleep(1200);
console.log("标题:", await ev("document.title"), "｜按钮:", await ev("document.querySelectorAll('button').length"));
console.log("横向滚动:", await ev("document.documentElement.scrollWidth > window.innerWidth"), await ev("[document.documentElement.scrollWidth, window.innerWidth]"));
await ev("localStorage.clear(); 1");
await shot("手机_单文件_开局.png");
console.log("错误:", errs.length);
ws.close(); p.kill();
