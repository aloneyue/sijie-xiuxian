/* ============================================================
 * tools/截图.mjs —— 用 Chrome DevTools Protocol 驱动真实页面
 * 用法：node tools/截图.mjs
 *
 * 做真正的端到端验证：打开 index.html → 开局 → 渲染主界面 →
 * 逐页签渲染 → 真打一场战斗并点几下招式 → 每步截图。
 * 不依赖 puppeteer，只用 Node 内置的 fetch + WebSocket。
 * ============================================================ */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const 根目录 = path.resolve(本目录, '..');
const 端口 = 9333;
const 用户目录 = path.join(本目录, '_cdp_profile');

const Chrome路径 = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].find(p => fs.existsSync(p));

if (!Chrome路径) { console.error('没找到 Chrome/Edge'); process.exit(1); }

const 页面URL = 'file:///' + path.join(根目录, 'index.html').replace(/\\/g, '/')
    .split('/').map((s, i) => i === 0 ? s : encodeURIComponent(s)).join('/');

const 等待 = ms => new Promise(r => setTimeout(r, ms));

async function 取目标列表() {
    try {
        const r = await fetch(`http://127.0.0.1:${端口}/json/list`);
        return await r.json();
    } catch { return null; }
}

const 子进程 = spawn(Chrome路径, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    `--remote-debugging-port=${端口}`,
    `--user-data-dir=${用户目录}`,
    '--window-size=900,1400',
    '--no-first-run', '--no-default-browser-check',
    'about:blank'
], { stdio: 'ignore' });

let 目标 = null;
for (let i = 0; i < 60; i++) {
    await 等待(300);
    const 列 = await 取目标列表();
    if (列 && 列.length) { 目标 = 列.find(t => t.type === 'page'); if (目标) break; }
}
if (!目标) { console.error('连不上 Chrome'); 子进程.kill(); process.exit(1); }

const ws = new WebSocket(目标.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let 序号 = 0;
const 挂起 = new Map();
ws.onmessage = ev => {
    const 消息 = JSON.parse(ev.data);
    if (消息.id && 挂起.has(消息.id)) {
        const { 成功, 失败 } = 挂起.get(消息.id);
        挂起.delete(消息.id);
        消息.error ? 失败(new Error(JSON.stringify(消息.error))) : 成功(消息.result);
    }
};
function 发(方法, 参数 = {}) {
    const id = ++序号;
    return new Promise((成功, 失败) => {
        挂起.set(id, { 成功, 失败 });
        ws.send(JSON.stringify({ id, method: 方法, params: 参数 }));
    });
}

async function 执行(表达式) {
    const r = await 发('Runtime.evaluate', {
        expression: 表达式, returnByValue: true, awaitPromise: true, userGesture: true
    });
    if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails));
    }
    return r.result?.value;
}

async function 截图(文件名) {
    const r = await 发('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    const 路径 = path.join(本目录, 文件名);
    fs.writeFileSync(路径, Buffer.from(r.data, 'base64'));
    console.log('  📷 ' + 文件名 + '（' + (fs.statSync(路径).size / 1024).toFixed(0) + ' KB）');
    return 路径;
}

/* 收集页面里的 JS 报错 */
const 页面错误 = [];
await 发('Runtime.enable');
await 发('Page.enable');
ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') {
        页面错误.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    }
});
await 发('Log.enable');

function 断言式检查(条件, 描述, 实际) {
    if (条件) console.log('  ✅ ' + 描述);
    else { console.log('  ❌ ' + 描述 + '（实际：' + 实际 + '）'); 页面错误.push(描述); }
}

console.log('\n打开页面：' + 页面URL);
await 发('Page.navigate', { url: 页面URL });
await 等待(1500);

console.log('\n=== 1. 开局屏 ===');
const 按钮数 = await 执行('document.querySelectorAll("#属性选择 .属性钮").length');
console.log('  五行属性按钮：' + 按钮数 + ' 个');
await 截图('截图_开局.png');

console.log('\n=== 2. 开局 → 主界面（练气九层）===');
await 执行(`(function(){
    const r = 四界.主控.新游戏('林砚', ['火','木'], 88);
    r.境界阶 = 9;
    r.道行 = Math.round(四界.数值.道行需求(9) * 0.42);
    r.灵石 = 1840; r.贡献点 = 128; r.心境 = 76; r.精力 = 70;
    四界.角色.加物品(r, '装备', 'E-107', 1);
    四界.角色.加物品(r, '装备', 'E-110', 1);
    四界.角色.加物品(r, '装备', 'E-111', 1);
    四界.角色.加物品(r, '丹药', 'P-01', 4);
    四界.角色.加物品(r, '丹药', 'P-06', 2);
    四界.角色.加物品(r, '材料', 'C-01', 7);
    四界.角色.加物品(r, '材料', 'C-15', 2);
    四界.主控.穿戴('E-107'); 四界.主控.穿戴('E-110'); 四界.主控.穿戴('E-111');
    四界.主控.移动('外门·药圃');
    四界.角色.回满(r);
    四界.界面.显示主界面();
    四界.界面.渲染();
    return 四界.数据.境界.取(r.境界阶).阶名;
})()`).then(v => console.log('  当前境界：' + v));
await 截图('截图_主界面.png');

console.log('\n=== 3. 逐页签渲染 ===');
for (const 页 of ['地图', '背包', '坊市', '执事堂', '任务', '秘境', '炼丹']) {
    const n = await 执行(`(function(){
        document.querySelector('[data-页="${页}"]').click();
        return document.getElementById('内容区').innerHTML.length;
    })()`);
    console.log('  · ' + 页 + '：内容 ' + n + ' 字符');
}
await 执行(`document.querySelector('[data-页="背包"]').click()`);
await 截图('截图_背包.png');
await 执行(`document.querySelector('[data-页="地图"]').click()`);
await 截图('截图_地图.png');
await 执行(`document.querySelector('[data-页="任务"]').click()`);
await 截图('截图_任务.png');
await 执行(`document.querySelector('[data-页="秘境"]').click()`);
await 截图('截图_秘境.png');

console.log('\n=== 4. 真打一场战斗（石傀）===');
await 执行(`(function(){
    document.querySelector('[data-页="修炼"]').click();
    四界.界面.开始战斗([{ 编号: 'N-08', 数量: 1 }], function(){});
    return 'ok';
})()`);
await 等待(200);
const 有战斗 = await 执行('!!document.querySelector("[data-招式]") || !!document.querySelector(".战斗日志")');
console.log('  战斗界面已打开：' + 有战斗);
await 截图('截图_战斗_第0回合.png');

// 连点 3 次第一个招式按钮
for (let i = 1; i <= 3; i++) {
    const 可 = await 执行(`(function(){
        const b = document.querySelector('[data-招式]');
        if (!b) return '没按钮';
        b.click();
        return document.querySelector('.回合头') ? document.querySelector('.回合头').textContent : '已结束';
    })()`);
    console.log('  第 ' + i + ' 次出手后：' + 可);
    await 等待(120);
}
await 截图('截图_战斗_回合后.png');

console.log('\n=== 5. 事件卡（普通卡应该出选项表格）===');
await 执行(`(function(){ 四界.界面.关闭弹窗(); 四界.界面.触发事件('Q-01'); return 'ok'; })()`);
await 等待(150);
const 选项数 = await 执行('document.querySelectorAll("#弹窗体 [data-选项]").length');
console.log('  Q-01 选项按钮：' + 选项数 + ' 个');
await 截图('截图_事件卡.png');
const 结 = await 执行(`(function(){
    const b = document.querySelector('#弹窗体 [data-选项]');
    if (!b) return '没选项';
    b.click();
    const t = document.querySelector('#弹窗体 .卡正文');
    return t ? t.textContent.slice(0, 60) : '无结果';
})()`);
console.log('  点第一个选项 → ' + 结);
await 截图('截图_事件结算.png');
断言式检查(选项数 === 3, '普通卡出了 3 个选项', 选项数);

console.log('\n=== 6. 战斗卡（应该弹开战确认）===');
await 执行(`(function(){ 四界.界面.关闭弹窗(); 四界.界面.触发事件('Q-06'); return 'ok'; })()`);
await 等待(150);
const 有开战 = await 执行('!!document.querySelector("#弹窗脚 .按钮")');
console.log('  战斗卡弹窗正常：' + 有开战);
await 截图('截图_战斗卡.png');

console.log('\n=== 7. 调试面板 ===');await 执行(`(function(){ 四界.界面.关闭弹窗(); 四界.调试面板.切换(); return 'ok'; })()`);
await 等待(150);
await 截图('截图_调试面板.png');
await 执行(`四界.调试面板.切换()`);

console.log('\n=== 7.5 v1.19.0 新交互回归 ===');
/* ⑥ 属性展开 */
await 执行(`document.querySelector('[data-页="背包"]').click()`);
const 收前 = await 执行(`(document.querySelector('.属性折')||{}).className || ''`);
await 执行(`document.querySelector('[data-操作="属性展开"]').click()`);
const 收后 = await 执行(`(document.querySelector('.属性折')||{}).className || ''`);
断言式检查(/收起/.test(收前) && !/收起/.test(收后), '属性≡ 能把大表从收起→展开', 收前 + ' → ' + 收后);
/* ⑩ 一键装备 */
await 执行(`document.querySelector('[data-页="背包"]').click()`);
await 执行(`(function(){
    const r = 四界.主控.取();
    四界.角色.加物品(r, '装备', 'E-107', 1);
    四界.角色.加物品(r, '装备', 'E-110', 1);
    四界.界面.渲染();
})()`);
await 执行(`document.querySelector('[data-操作="一键装备"]').click()`);
const 一键解果 = await 执行(`(document.getElementById('提示条')||{}).textContent || ''`);
断言式检查(/一键装备|最优/.test(一键解果), '一键装备按钮能跑完并给回话', 一键解果);
/* ④ 打坐倒计时有「结算后推进 N 天」 */
await 执行(`document.querySelector('[data-页="修炼"]').click()`);
await 执行(`document.querySelector('.修为操作 [data-操作="打坐"]').click()`);
await 等待(600);
const 运功文 = await 执行(`(document.getElementById('行动提示')||{}).textContent || ''`);
断言式检查(/推进 \d+ 天/.test(运功文), '运功中提示倒计时 + 结算后推进天数', 运功文);
await 执行(`四界.界面.结算运功若进行中()`);
const 换算文 = await 执行(`(document.getElementById('换算行')||{}).textContent || ''`);
断言式检查(/现实 .+秒.+＝.+天/.test(换算文), '行动区常驻「现实 N 秒 ＝ 推进 M 天」', 换算文);
/* ⑨ 独白气泡 */
const 独白文 = await 执行(`(document.querySelector('#页-修炼 .独白')||{}).textContent || ''`);
断言式检查(/心中所想/.test(独白文), '修炼页有角色独白气泡', 独白文);
/* ③ 分数式进度 */
const 页修文 = await 执行(`(document.getElementById('页-修炼')||{}).innerHTML || ''`);
断言式检查(/本阶已修 <b>\d+\/\d+ 次<\/b>/.test(页修文), '本阶修炼给「已修 N/M 次」', 页修文.slice(0, 0));
/* ⑦ 任务卡四件套 */
断言式检查(/任务牌|任务进度项|奖励预览|徒儿这就去/.test(页修文), '主线卡四件套（牌位/进度/奖励/口吻）', '');
/* ② 打坐按钮（v1.19.1：回到原来那排五个） */
const 行动钮数 = await 执行(`document.querySelectorAll('.修为操作 .按钮').length`);
const 有大圆钮 = await 执行(`!!document.querySelector('.主圆钮')`);
断言式检查(行动钮数 === 5 && !有大圆钮, '行动区是五个等宽按钮（不再是大圆钮）', 行动钮数 + ' 个 / 圆钮 ' + 有大圆钮);

/* ⑧ 地图牌坊 */
await 执行(`document.querySelector('[data-页="地图"]').click()`);
const 地图文 = await 执行(`(document.getElementById('页-地图')||{}).innerHTML || ''`);
断言式检查(/地图格名/.test(地图文) && /地图格小/.test(地图文), '地图是牌坊式（竖排地名 + 危险小条）', '');

console.log('\n=== 8. 页面错误检查 ===');
const 错误条 = await 执行('(document.getElementById("错误条")||{}).textContent || ""');
if (页面错误.length) { console.log('  ❌ 捕获到 JS 异常：'); 页面错误.forEach(e => console.log('     ' + e)); }
else console.log('  ✅ 全程没有未捕获异常');
if (错误条) console.log('  页面错误条内容：' + 错误条);
else console.log('  ✅ 页面上没有错误条');

ws.close();
子进程.kill();
console.log('\n完成。\n');
process.exit(页面错误.length ? 1 : 0);
