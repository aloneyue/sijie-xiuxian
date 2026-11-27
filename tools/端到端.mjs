/* ============================================================
 * tools/端到端.mjs —— 真浏览器（Edge / Chrome）CDP 端到端验收
 * 用法：node tools/端到端.mjs
 *       可选：node tools/端到端.mjs <浏览器路径>
 *
 * 流程：打开 index.html → 取名 → 选 1 属性 → 掷资质 → 开始修行
 *       → 打坐 3 次 → 打开背包 → 打开坊市 → 打开地图 → 移动一次 → F9 开调试面板
 *       → 连点打坐 10 次（查重复结算 / 弹窗叠层）
 * 每步截图存 qa/e2e/，全程抓 Runtime.exceptionThrown 与 console.error
 * 检查：390×844 与 844×390 无横向滚动、按钮命中测试、文本刷出 undefined / NaN / null
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const 根目录 = path.resolve(本目录, '..');
const 图目录 = path.join(根目录, 'qa', 'e2e');
fs.mkdirSync(图目录, { recursive: true });
const 后图目录 = path.join(根目录, 'qa', 'after');
fs.mkdirSync(后图目录, { recursive: true });

const 端口 = 9222 + (process.pid % 200);
const 页面地址 = 'file:///' + path.join(根目录, 'index.html').replace(/\\/g, '/');

/* ---------------- 找浏览器 ---------------- */
function 找浏览器() {
    const 候选 = [
        process.argv[2],
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
    ].filter(Boolean);
    for (const p of 候选) if (fs.existsSync(p)) return p;
    return null;
}

/* ---------------- 极简 CDP 客户端 ---------------- */
class CDP {
    constructor(ws) {
        this.ws = ws;
        this.id = 0;
        this.待 = new Map();
        this.事件 = [];
        ws.addEventListener('message', ev => {
            const msg = JSON.parse(ev.data);
            if (msg.id && this.待.has(msg.id)) {
                const { res, rej } = this.待.get(msg.id);
                this.待.delete(msg.id);
                if (msg.error) rej(new Error(msg.error.message + ' (' + JSON.stringify(msg.error.data || '') + ')'));
                else res(msg.result);
            } else if (msg.method) {
                this.事件.push(msg);
            }
        });
    }
    发(method, params, sessionId) {
        const id = ++this.id;
        const 包 = { id, method, params: params || {} };
        if (sessionId) 包.sessionId = sessionId;
        return new Promise((res, rej) => {
            this.待.set(id, { res, rej });
            this.ws.send(JSON.stringify(包));
            setTimeout(() => {
                if (this.待.has(id)) { this.待.delete(id); rej(new Error('CDP 超时：' + method)); }
            }, 20000);
        });
    }
}

/* ---------------- 启动浏览器 ---------------- */
const 浏览器 = 找浏览器();
if (!浏览器) { console.log('❌ 没找到 Edge / Chrome，可用 node tools/端到端.mjs "<浏览器路径>" 指定'); process.exit(1); }
console.log('浏览器：' + 浏览器);
console.log('页面：' + 页面地址);

const 用户目录 = fs.mkdtempSync(path.join(os.tmpdir(), '四界e2e-'));
const 进程 = spawn(浏览器, [
    '--headless=new',
    '--remote-debugging-port=' + 端口,
    '--user-data-dir=' + 用户目录,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu',
    '--allow-file-access-from-files',
    '--hide-scrollbars=false',
    'about:blank'
], { stdio: 'ignore' });

async function 等端口() {
    for (let i = 0; i < 100; i++) {
        try {
            const r = await fetch('http://127.0.0.1:' + 端口 + '/json/version');
            if (r.ok) return await r.json();
        } catch { }
        await new Promise(r => setTimeout(r, 150));
    }
    throw new Error('浏览器调试端口没起来');
}

/* ---------------- 主流程 ---------------- */
const 记录 = { 异常: [], 控制台错误: [], 截图: [], 命中失败: [], 横向溢出: [], 文本问题: [], 步骤: [] };

function 步骤(名, 备注) {
    记录.步骤.push({ 名, 备注: 备注 || '' });
    console.log('  · ' + 名 + (备注 ? '　' + 备注 : ''));
}

let cdp, sid;

async function 求值(表达式) {
    const r = await cdp.发('Runtime.evaluate', {
        expression: 表达式, returnByValue: true, awaitPromise: true, userGesture: true
    }, sid);
    if (r.exceptionDetails) throw new Error('页面求值异常：' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
    return r.result ? r.result.value : undefined;
}

async function 截图(名) {
    const r = await cdp.发('Page.captureScreenshot', { format: 'png' }, sid);
    const 文件 = path.join(图目录, 名 + '.png');
    fs.writeFileSync(文件, Buffer.from(r.data, 'base64'));
    记录.截图.push('qa/e2e/' + 名 + '.png');
    return 文件;
}

async function 后图(名) {
    const r = await cdp.发('Page.captureScreenshot', { format: 'png' }, sid);
    fs.writeFileSync(path.join(后图目录, 名 + '.png'), Buffer.from(r.data, 'base64'));
    记录.截图.push('qa/after/' + 名 + '.png');
}

async function 取框(选择器) {
    const 框 = await 求值(`(()=>{
        const e = document.querySelector(${JSON.stringify(选择器)});
        if (!e) return null;
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return {零尺寸:true, x:r.x, y:r.y};
        return { x: r.x + r.width/2, y: r.y + r.height/2, left:r.left, right:r.right, top:r.top, bottom:r.bottom,
                 w:r.width, h:r.height, 文本:(e.textContent||'').trim().slice(0,30) };
    })()`);
    return 框;
}

/** 先做命中测试（elementFromPoint 是否落在这个元素或它内部），再真点 */
async function 点选(选择器, 标签) {
    const 框 = await 取框(选择器);
    if (!框) throw new Error('找不到元素：' + 选择器);
    if (框.零尺寸) { 记录.命中失败.push(`${标签 || 选择器}：尺寸为 0，点不到`); return false; }
    const 命中 = await 求值(`(()=>{
        const e = document.querySelector(${JSON.stringify(选择器)});
        e.scrollIntoView({ block: 'center', inline: 'center' });
        const r = e.getBoundingClientRect();
        const cx = Math.min(window.innerWidth - 1, Math.max(1, r.x + r.width/2));
        const cy = Math.min(window.innerHeight - 1, Math.max(1, r.y + r.height/2));
        const hit = document.elementFromPoint(cx, cy);
        if (!hit) return { ok:false, 原因:'elementFromPoint 返回 null（点落在视口外）' };
        if (hit === e || e.contains(hit) || hit.contains(e)) return { ok:true, cx, cy };
        return { ok:false, 原因:'被 ' + (hit.tagName + '.' + (hit.className||'')) + ' 挡住', cx, cy };
    })()`);
    if (!命中 || !命中.ok) {
        记录.命中失败.push(`${标签 || 选择器}：${命中 ? 命中.原因 : '求值失败'}`);
        if (!命中 || 命中.cx === undefined) return false;
    }
    await 小睡(30);
    await cdp.发('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 命中.cx, y: 命中.cy }, sid);
    await cdp.发('Input.dispatchMouseEvent', { type: 'mousePressed', x: 命中.cx, y: 命中.cy, button: 'left', clickCount: 1 }, sid);
    await cdp.发('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 命中.cx, y: 命中.cy, button: 'left', clickCount: 1 }, sid);
    await 小睡(90);
    return true;
}

const 小睡 = (ms) => new Promise(r => setTimeout(r, ms));

async function 检查横向溢出(标签) {
    const r = await 求值(`(()=>{
        const de = document.documentElement;
        const 宽 = window.innerWidth;
        const 溢出元素 = [];
        const 有滚动父级 = (e) => {
            let p = e.parentElement;
            while (p && p !== document.body) {
                const s = getComputedStyle(p);
                if (s.overflowX === 'auto' || s.overflowX === 'scroll') return true;
                p = p.parentElement;
            }
            return false;
        };
        document.querySelectorAll('*').forEach(e=>{
            const b = e.getBoundingClientRect();
            if (b.width > 0 && b.right > 宽 + 1.5 && !有滚动父级(e)) {
                溢出元素.push(e.tagName + (e.id ? '#'+e.id : '') + (e.className && typeof e.className === 'string' ? '.'+e.className.split(' ')[0] : '') + ' right=' + b.right.toFixed(0));
            }
        });
        return { 视口: 宽, docScrollWidth: de.scrollWidth, bodyScrollWidth: document.body.scrollWidth,
                 可横滚: de.scrollWidth > 宽 + 1, 溢出: 溢出元素.slice(0, 8) };
    })()`);
    if (!r) return;
    const 摘要 = `视口 ${r.视口}px／文档 scrollWidth ${r.docScrollWidth}px／body ${r.bodyScrollWidth}px`;
    if (r.可横滚 || r.溢出.length) {
        记录.横向溢出.push(`${标签}：${摘要}${r.溢出.length ? '　溢出元素：' + r.溢出.join('、') : ''}`);
        console.log('    ⚠ ' + 标签 + ' 有横向溢出：' + 摘要 + (r.溢出.length ? '　' + r.溢出.join('、') : ''));
    } else {
        console.log('    ✓ ' + 标签 + ' 页面无横向滚动（' + 摘要 + '）');
    }
}

async function 扫描文本(标签) {
    const r = await 求值(`(()=>{
        const 文本 = document.body.innerText || '';
        const 坏 = [];
        ['undefined','NaN','null','[object Object]'].forEach(w=>{
            if (文本.indexOf(w) >= 0) 坏.push(w);
        });
        return { 坏, 摘要: 文本.slice(0, 300) };
    })()`);
    if (r && r.坏.length) 记录.文本问题.push(`${标签}：页面出现「${r.坏.join('、')}」`);
}

async function 弹窗状态() {
    return await 求值(`(()=>{
        const 层 = document.getElementById('弹窗层');
        return { 可见: 层 && !层.classList.contains('隐藏'), 标题: (document.getElementById('弹窗标题')||{}).textContent || '' };
    })()`);
}

(async () => {
    try {
        const 版本 = await 等端口();
        console.log('浏览器版本：' + 版本.Browser + '\n');
        const ws = new WebSocket(版本.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
        cdp = new CDP(ws);

        const { targetId } = await cdp.发('Target.createTarget', { url: 'about:blank' });
        const att = await cdp.发('Target.attachToTarget', { targetId, flatten: true });
        sid = att.sessionId;

        await cdp.发('Page.enable', {}, sid);
        await cdp.发('Runtime.enable', {}, sid);
        await cdp.发('Log.enable', {}, sid);

        /* 竖屏 390×844 */
        await cdp.发('Emulation.setDeviceMetricsOverride', {
            width: 390, height: 844, deviceScaleFactor: 2, mobile: true
        }, sid);

        console.log('=== 1. 首屏 ===');
        await cdp.发('Page.navigate', { url: 页面地址 }, sid);
        await 小睡(900);
        await 截图('01_首屏_390x844');
        步骤('打开 index.html', await 求值('document.title'));
        await 检查横向溢出('首屏 390×844');
        await 扫描文本('首屏');

        console.log('\n=== 2. 取名 / 选属性 / 掷资质 ===');
        await 点选('#姓名输入', '姓名输入框');
        await cdp.发('Input.insertText', { text: '李四' }, sid);
        步骤('输入道号', await 求值('document.getElementById("姓名输入").value'));
        await 点选('#属性选择 .属性钮', '第一个五行属性按钮');
        步骤('选 1 个属性', await 求值('document.getElementById("属性说明").textContent'));
        await 点选('#掷资质', '掷资质按钮');
        步骤('掷资质', await 求值('document.getElementById("资质结果").textContent + "｜" + document.getElementById("资质说明").textContent'));
        await 截图('02_开局屏填好');

        const 可开局 = await 求值('!document.getElementById("开局按钮").disabled');
        if (!可开局) throw new Error('开局按钮仍是 disabled，流程走不下去');
        await 点选('#开局按钮', '开始修行');
        await 小睡(300);
        步骤('开始修行', await 求值('document.getElementById("头名").textContent + "／" + document.getElementById("头境界").textContent'));
        await 截图('03_开局完成');
        await 检查横向溢出('主界面 390×844');
        await 扫描文本('主界面');

        console.log('\n=== 3. 打坐 3 次 ===');
        for (let i = 0; i < 3; i++) {
            await 点选('.修为操作 [data-操作="打坐"]', '打坐按钮 #' + (i + 1));
            await 小睡(120);
        }
        const 打坐后 = await 求值(`(()=>{ const r=四界.主控.取(); return { 道行:r.道行, 元气:r.元气, 天数:r.天数, 日志条数: r.日志.length }; })()`);
        步骤('打坐 3 次后', JSON.stringify(打坐后));
        await 截图('04_打坐3次');

        console.log('\n=== 4. 背包 / 坊市 / 地图 / 移动 ===');
        await 点选('#页签 [data-页="背包"]', '背包页签');
        await 截图('05_背包');
        await 扫描文本('背包页');

        await 点选('#页签 [data-页="坊市"]', '坊市页签');
        await 截图('06_坊市');
        await 扫描文本('坊市页');

        await 点选('#页签 [data-页="地图"]', '地图页签');
        await 截图('07_地图');
        const 有前往 = await 求值('!!document.querySelector("#内容区 button[data-操作=\\"去\\"]")');
        if (有前往) {
            const 目标 = await 求值('document.querySelector("#内容区 button[data-操作=\\"去\\"]").dataset.地点');
            await 点选('#内容区 button[data-操作="去"]', '前往按钮');
            await 小睡(200);
            步骤('移动一次', '目标 ' + 目标 + ' → 当前位置 ' + await 求值('document.getElementById("当前位置").textContent'));
        } else {
            记录.文本问题.push('地图页：一个「前往」按钮都没有，无法移动');
        }
        await 截图('08_移动后');

        console.log('\n=== 5. F9 调试面板 ===');
        await cdp.发('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F9', code: 'F9', windowsVirtualKeyCode: 120, nativeVirtualKeyCode: 120 }, sid);
        await cdp.发('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F9', code: 'F9', windowsVirtualKeyCode: 120, nativeVirtualKeyCode: 120 }, sid);
        await 小睡(200);
        const 面板可见 = await 求值('!document.getElementById("调试面板").classList.contains("隐藏")');
        步骤('F9 开关调试面板', 面板可见 ? '已展开' : '没展开（F9 没生效）');
        if (!面板可见) 记录.命中失败.push('F9 没有打开调试面板');
        await 截图('09_调试面板');
        // 关掉，免得挡住后面的点击
        await 点选('#调试关闭', '调试面板关闭');

        console.log('\n=== 6. 连点打坐 10 次（重复结算 / 弹窗叠层）===');
        const 连点前 = await 求值('(()=>{const r=四界.主控.取(); return {道行:r.道行, 元气:r.元气, 天数:r.天数, 日志条数:r.日志.length};})()');
        for (let i = 0; i < 10; i++) await 点选('.修为操作 [data-操作="打坐"]', '连点打坐 #' + (i + 1));
        await 小睡(400);
        const 连点后 = await 求值('(()=>{const r=四界.主控.取(); return {道行:r.道行, 元气:r.元气, 天数:r.天数, 日志条数:r.日志.length};})()');
        const 增 = { 道行: 连点后.道行 - 连点前.道行, 元气: 连点后.元气 - 连点前.元气, 天数: 连点后.天数 - 连点前.天数, 日志: 连点后.日志条数 - 连点前.日志条数 };
        步骤('连点 10 次打坐', '道行 +' + 增.道行 + '，元气 ' + 增.元气 + '，天数 +' + 增.天数 + '，日志 +' + 增.日志 + ' 条');
        const 期望次数 = Math.min(10, Math.floor(连点前.元气 / 25));
        记录.连点 = { 增, 期望最多结算: 期望次数, 前: 连点前, 后: 连点后 };
        const 弹 = await 弹窗状态();
        if (弹 && 弹.可见) 记录.命中失败.push('连点打坐后弹窗被打开（应无弹窗叠加）：' + 弹.标题);
        const 弹窗数 = await 求值('document.querySelectorAll(".弹窗").length');
        步骤('弹窗叠层检查', '可见=' + (弹 ? 弹.可见 : '?') + '，.弹窗 元素数=' + 弹窗数);
        await 截图('10_连点打坐10次');

        console.log('\n=== 6.5 打坐失败时玩家看得到反馈吗 ===');
        const 前 = await 求值('(()=>{const r=四界.主控.取(); return {元气:r.元气, 道行:r.道行, 日志条数:r.日志.length, 提示:(document.getElementById("调试输出")||{}).textContent||""};})()');
        await 点选('.修为操作 [data-操作="打坐"]', '打坐按钮（元气已打干时再点一次）');
        await 小睡(300);
        const 后 = await 求值('(()=>{const r=四界.主控.取(); return {元气:r.元气, 道行:r.道行, 日志条数:r.日志.length, 提示:(document.getElementById("调试输出")||{}).textContent||""};})()');
        const 有反馈 = (后.日志条数 > 前.日志条数) || (后.提示 !== 前.提示);
        步骤('元气不足时再点打坐', 有反馈 ? '有反馈' : '无任何反馈（道行/日志/提示都没变）');
        if (!有反馈) 记录.文本问题.push('元气不足时点「打坐」：无日志、无提示、无任何变化（主控.打坐() 返回的失败消息被 界面.js 丢弃；且 界面.提示() 只写到隐藏的调试面板）');
        await 截图('13_元气不足时点打坐');

        console.log('\n=== 7. 844×390 横屏 ===');
        await cdp.发('Emulation.setDeviceMetricsOverride', {
            width: 844, height: 390, deviceScaleFactor: 2, mobile: true
        }, sid);
        await 小睡(400);
        await 检查横向溢出('主界面 844×390');
        await 截图('11_横屏_844x390');
        await 点选('#页签 [data-页="地图"]', '地图页签（横屏）');
        await 检查横向溢出('地图页 844×390');
        await 截图('12_横屏_地图');

        console.log('\n=== 9. 修复后留档截图（qa/after/）===');
        // 回到竖屏，用调试面板把境界抬到元婴，布置「开局」场景
        await cdp.发('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, sid);
        await 小睡(300);
        await 点选('#调试开关', '右下角调试按钮');
        await 小睡(150);
        for (let i = 0; i < 3; i++) await 点选('[data-调试="升九阶"]', '调试：升九阶 #' + (i + 1));
        await 点选('[data-调试="加灵石"]', '调试：加灵石');
        await 点选('[data-调试="加贡献"]', '调试：加贡献');
        await 点选('[data-调试="回满"]', '调试：回满');
        await 点选('#调试关闭', '关调试面板');
        await 点选('#页签 [data-页="修炼"]', '修炼页签');
        await 小睡(250);
        await 求值('window.scrollTo(0,0)');
        await 小睡(150);
        await 后图('开局');
        步骤('截图 qa/after/开局.png', await 求值('document.getElementById("头境界").textContent'));

        // 战斗：用调试面板指定一个强敌
        await 点选('#调试开关', '调试按钮');
        await 小睡(120);
        await 求值(`(()=>{const s=document.getElementById('调试敌人'); if(s){s.value='N-25';} return s && s.value;})()`);
        await 点选('[data-调试="打木桩"]', '调试：打这场');
        await 小睡(400);
        await 后图('战斗_第0回合');
        const 有自动 = await 求值('!!document.querySelector("#弹窗体 [data-战斗=\\"自动\\"]")');
        if (有自动) {
            await 点选('#弹窗体 [data-战斗="自动"]', '战斗：自动到底');
            await 小睡(300);
        }
        await 后图('战斗');
        步骤('截图 qa/after/战斗.png', '回合 ' + await 求值(`(()=>{const t=(document.getElementById('弹窗体')||{}).textContent||''; const m=t.match(/第 (\\d+) 回合/); return m?m[1]:'?';})()`));
        // 关掉战斗
        const 有结束 = await 求值('!!document.querySelector("#弹窗脚 button")');
        if (有结束) { await 点选('#弹窗脚 button', '结束战斗'); await 小睡(200); }

        // 秘境：先把可能残留的弹窗关掉，再进秘境截图
        for (let i = 0; i < 3; i++) {
            const 开着 = await 求值(`!document.getElementById('弹窗层').classList.contains('隐藏')`);
            if (!开着) break;
            await 点选('#弹窗关闭', '关闭残留弹窗');
            await 小睡(150);
        }
        await 点选('#页签 [data-页="秘境"]', '秘境页签');
        await 小睡(250);
        const 可进 = await 求值('(()=>{const b=document.querySelector("#内容区 button[data-操作=\\"进秘境\\"]"); return b? b.dataset.编号 : null;})()');
        if (可进) {
            await 点选('#内容区 button[data-操作="进秘境"]', '进入秘境');
            await 小睡(400);
        }
        await 求值('window.scrollTo(0,0)');
        await 小睡(150);
        await 后图('秘境');
        步骤('截图 qa/after/秘境.png', 可进 ? ('已进入 ' + 可进) : '没有可进的秘境（境界/入场费不足）');
        await 检查横向溢出('修复后 390×844');
        await 扫描文本('修复后')

        console.log('\n=== 10. 收藏诊断信息 ===');        const 页面状态 = await 求值(`(()=>{
            const r = 四界.主控.取();
            return r ? {
                姓名: r.姓名, 境界: 四界.数据.境界.取(r.境界阶).阶名,
                道行: r.道行, 元气: r.元气, 气血: r.气血, 灵石: r.灵石,
                地点: r.地点, 天数: r.天数, 日志条数: r.日志.length
            } : null;
        })()`);
        步骤('终态', JSON.stringify(页面状态));

    } catch (e) {
        记录.异常.push('主流程抛错：' + e.message + '\n' + String(e.stack || '').split('\n').slice(0, 4).join('\n'));
        console.log('\n❌ 主流程抛错：' + e.message);
    }

    /* ---- 汇总运行期错误 ---- */
    if (cdp) {
        for (const ev of cdp.事件) {
            if (ev.method === 'Runtime.exceptionThrown') {
                const d = ev.params.exceptionDetails;
                记录.异常.push('未捕获异常：' + (d.exception && (d.exception.description || d.exception.value) || d.text) +
                    '　@' + (d.url || '') + ':' + (d.lineNumber + 1));
            }
            if (ev.method === 'Runtime.consoleAPICalled' && ev.params.type === 'error') {
                记录.控制台错误.push('console.error：' + ev.params.args.map(a => a.value || a.description || '').join(' '));
            }
            if (ev.method === 'Log.entryAdded' && ev.params.entry.level === 'error') {
                记录.控制台错误.push('Log error：' + ev.params.entry.text + '　@' + (ev.params.entry.url || ''));
            }
        }
    }

    console.log('\n============================================================');
    console.log(' 【端到端结果】');
    console.log('------------------------------------------------------------');
    console.log('  截图 ' + 记录.截图.length + ' 张 → qa/e2e/');
    记录.截图.forEach(s => console.log('    · ' + s));

    const 打 = (标题, 列) => {
        console.log('\n▸ ' + 标题 + '：' + (列.length ? 列.length + ' 条' : '无'));
        列.forEach(t => console.log('  · ' + t));
    };
    打('运行时未捕获异常', 记录.异常);
    打('console.error / Log error', 记录.控制台错误);
    打('按钮命中测试失败', 记录.命中失败);
    打('横向滚动 / 溢出', 记录.横向溢出);
    打('文本刷出 undefined/NaN/null', 记录.文本问题);

    if (记录.连点) {
        console.log('\n▸ 连点打坐 10 次：');
        console.log('  · 元气 ' + 记录.连点.前.元气 + ' → ' + 记录.连点.后.元气 +
            '（减 ' + (-记录.连点.增.元气) + '，按每次 25 点，最多应结算 ' + 记录.连点.期望最多结算 + ' 次）');
        console.log('  · 道行 +' + 记录.连点.增.道行 + '，天数 +' + 记录.连点.增.天数 + '，日志 +' + 记录.连点.增.日志 + ' 条');
    }

    const 问题数 = 记录.异常.length + 记录.控制台错误.length + 记录.命中失败.length + 记录.横向溢出.length + 记录.文本问题.length;
    console.log('\n============================================================');
    console.log(' 端到端问题合计：' + 问题数 + ' 条');
    console.log('============================================================\n');

    try { 进程.kill(); } catch { }
    try { fs.rmSync(用户目录, { recursive: true, force: true }); } catch { }
    process.exit(0);
})();
