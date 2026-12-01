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
const 换行L = String.fromCharCode(10);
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

/** v1.4.2：页签已删除，切页统一调 界面.切页()（与 ☰ 抽屉点选走同一条路径） */
async function 切页(名) {
    await 求值(`(()=>{ 四界.界面.切页('${名}'); return 1; })()`);
    await 小睡(220);
    return 名;
}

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
        console.log(换行L + '=== 2. 一页开局（v1.7.0：道号 / 资质 / 灵根 同屏）===');

        // ---- 一页模式的基本形态 ----
        const 首 = await 求值(`(()=>{
            const 显 = function (id) { const e = document.getElementById(id); return e ? !e.classList.contains('隐藏') : null; };
            const 条 = document.getElementById('步骤条');
            return {
                步1: 显('步-1'), 步2: 显('步-2'), 步3: 显('步-3'),
                步骤条隐藏: 条 ? getComputedStyle(条).display === 'none' || 条.classList.contains('隐藏') : true,
                下一步隐藏: (function(){ const b=document.getElementById('步1下一步'); return !b || b.offsetParent === null; })(),
                开禁用: !!document.getElementById('开局按钮').disabled,
                提示: (document.getElementById('开局提示') || {}).textContent || '',
                建议数: document.querySelectorAll('#建议名 .建议钮:not(.换一批)').length,
                灵根钮数: document.querySelectorAll('#灵根选择 .灵根选择钮').length,
                可滚: document.documentElement.scrollHeight > window.innerHeight
            };
        })()`);
        步骤('一页开局首屏', JSON.stringify(首));
        if (!首.步1 || !首.步2 || !首.步3) 记录.文本问题.push('一页模式下三块没有同时显示：' + JSON.stringify(首));
        if (!首.步骤条隐藏) 记录.文本问题.push('一页模式下步骤条仍然可见');
        if (!首.下一步隐藏) 记录.文本问题.push('一页模式下还留着「下一步」按钮');
        if (!首.开禁用) 记录.文本问题.push('没定资质/灵根时「开始修行」竟然可点');
        if (首.建议数 !== 3) 记录.文本问题.push('建议道号不是 3 个，实际 ' + 首.建议数);
        if (首.灵根钮数 !== 5) 记录.文本问题.push('灵根选择钮不是 5 个，实际 ' + 首.灵根钮数);
        if (/先定资质/.test(首.提示) === false) 记录.文本问题.push('开局提示没引导先定资质：' + 首.提示);
        await 后图('开局_一页');

        // ---- 道号 ----
        await 点选('#建议名 .建议钮', '建议道号');
        const 名 = await 求值('document.getElementById("姓名输入").value');
        步骤('点建议名后输入框', 名);
        if (!名) 记录.文本问题.push('点建议名没有填进输入框');

        // ---- 资质（v1.6.5：0—100 均匀随机 + 可自定义） ----
        await 点选('#随机资质', '随机总资质');
        await 小睡(200);
        const 资质态 = await 求值(`(()=>({
            值: parseInt(document.getElementById('资质结果').textContent, 10),
            品阶: document.getElementById('资质品阶').textContent,
            有未定类: document.getElementById('资质结果').classList.contains('未定'),
            提示: document.getElementById('开局提示').textContent
        }))()`);
        步骤('掷资质后', JSON.stringify(资质态));
        if (!(资质态.值 >= 0 && 资质态.值 <= 100)) 记录.文本问题.push('资质不在 0—100：' + 资质态.值);
        if (资质态.有未定类) 记录.文本问题.push('资质已定但还挂着「未定」样式');
        if (!资质态.品阶) 记录.文本问题.push('资质品阶文案是空的');
        if (!/再掷灵根/.test(资质态.提示)) 记录.文本问题.push('定了资质后没提示去掷灵根：' + 资质态.提示);
        await 后图('开局_资质');

        // ---- 灵根（v1.6.4：自选几根 + 掷点 + 自由点） ----
        await 点选('#灵根选择 .灵根选择钮', '选第一种灵根');
        await 点选('#掷灵根', '掷灵根');
        await 小睡(300);
        const 灵根态 = await 求值(`(()=>({
            行数: document.querySelectorAll('#灵根列表 .灵根项').length,
            剩余: document.getElementById('灵根剩余').textContent,
            选中: document.querySelectorAll('#灵根选择 .灵根选择钮.选中').length,
            开禁用: !!document.getElementById('开局按钮').disabled,
            提示: document.getElementById('开局提示').textContent
        }))()`);
        步骤('掷灵根后', JSON.stringify(灵根态));
        if (灵根态.选中 < 1) 记录.文本问题.push('没有灵根被选中');
        if (!(灵根态.行数 >= 1)) 记录.文本问题.push('灵根列表没渲染出行：' + 灵根态.行数);
        if (!/点/.test(灵根态.剩余)) 记录.文本问题.push('灵根剩余点数没显示：' + 灵根态.剩余);
        // 体质预览（v1.6.5：先刷再看）
        await 点选('#刷体质', '刷体质');
        await 小睡(250);
        const 体质态 = await 求值(`(()=>({
            预览: document.getElementById('体质预览').innerText.replace(/\\n/g, ' | '),
            开禁用: !!document.getElementById('开局按钮').disabled
        }))()`);
        步骤('刷体质后', JSON.stringify(体质态));
        if (!体质态.预览) 记录.文本问题.push('体质预览是空的');
        if (体质态.开禁用) 记录.文本问题.push('资质与灵根都定了，「开始修行」仍禁用');
        await 后图('开局_灵根与体质');
        await 截图('02_开局_一页');

        // ---- 开始修行 ----
        await 点选('#开局按钮', '开始修行');
        await 小睡(600);
        const 进游戏 = await 求值(`(()=>({
            开局隐藏: document.getElementById('开局屏').classList.contains('隐藏'),
            主界面显: !document.getElementById('主界面').classList.contains('隐藏'),
            道号: (document.getElementById('头名') || {}).textContent || '',
            境界: (document.getElementById('头境界') || {}).textContent || ''
        }))()`);
        步骤('开始修行后', JSON.stringify(进游戏));
        if (!进游戏.开局隐藏 || !进游戏.主界面显) 记录.文本问题.push('点「开始修行」没进主界面：' + JSON.stringify(进游戏));
        if (进游戏.道号 !== 名) 记录.文本问题.push('进游戏后道号不对：' + 进游戏.道号 + ' ≠ ' + 名);
        if (!/练气/.test(进游戏.境界)) 记录.文本问题.push('进游戏后境界不是练气：' + 进游戏.境界);
        await 后图('进游戏');
        await 截图('03_开局完成');

        console.log('\n=== 2.5 v1.4.2：☰ 导航 / 单滚动 / 页头 / 状态条标签 ===');

        /* ---------- 0) 页签彻底删除 ---------- */
        const 页签检查 = await 求值(`(()=>({
            页签元素: !!document.querySelector('#页签'),
            页签钮: document.querySelectorAll('.页签钮').length,
            含tabh: Array.prototype.some.call(document.querySelectorAll('[class]'), function(e){ return (e.className||'').indexOf('tabh') >= 0; })
        }))()`);
        步骤('页签是否彻底删除', JSON.stringify(页签检查));
        if (页签检查.页签元素) 记录.命中失败.push('#页签 仍然存在');
        if (页签检查.页签钮 !== 0) 记录.命中失败.push('仍有 ' + 页签检查.页签钮 + ' 个 .页签钮');
        const css文本 = fs.readFileSync(path.join(根目录, 'css', 'style.css'), 'utf8');
        if (/--tabh/.test(css文本)) 记录.文本问题.push('CSS 里还有 --tabh 残留');
        if (/\.页签/.test(css文本)) 记录.文本问题.push('CSS 里还有 .页签 残留');

        /* ---------- 1) ☰ 热区与抽屉 ---------- */
        const 菜单钮 = await 求值(`(()=>{
            const b = document.getElementById('菜单按钮');
            if (!b) return null;
            const r = b.getBoundingClientRect();
            return { w: Math.round(r.width), h: Math.round(r.height), 可见: r.width > 0 && r.height > 0 };
        })()`);
        步骤('☰ 按钮', JSON.stringify(菜单钮));
        if (!菜单钮) 记录.命中失败.push('左上角没有 ☰ 按钮');
        else if (菜单钮.w < 44 || 菜单钮.h < 44) 记录.命中失败.push('☰ 热区不足 44×44：' + 菜单钮.w + '×' + 菜单钮.h);

        /* ---------- 2) 抽屉 4 入口 + 其余页用 界面.切页()（v1.7.x：抽屉只留坊市/执事堂/秘境/炼丹） ---------- */
        const 顺序 = ['修炼', '任务', '地图', '背包', '坊市', '执事堂', '秘境', '炼丹'];
        const 抽屉页 = ['坊市', '执事堂', '秘境', '炼丹'];
        const 逐页结果 = {};
        for (const 名 of 顺序) {
            if (抽屉页.indexOf(名) >= 0) {
                await 点选('#菜单按钮', '☰ 打开（' + 名 + '）');
                await 小睡(380);
                const 开 = await 求值(`(()=>{
                    const d = document.getElementById('抽屉');
                    return { 开: d.classList.contains('开'), 入口数: d.querySelectorAll('.抽屉项').length };
                })()`);
                if (!开.开) 记录.命中失败.push('点 ☰ 没打开抽屉（' + 名 + '）');
                if (开.入口数 !== 4) 记录.文本问题.push('抽屉入口不是 4 个（' + 开.入口数 + '）');
                await 求值(`(()=>{
                    const 项 = Array.prototype.filter.call(document.querySelectorAll('#抽屉列表 .抽屉项'), function(b){ return b.dataset.页 === '${名}'; })[0];
                    if (项) 项.click();
                    return 1;
                })()`);
            } else {
                await 求值(`(()=>{ 四界.界面.切页('${名}'); return 1; })()`);
            }
            await 小睡(420);
            const r = await 求值(`(()=>{
                const d = document.getElementById('抽屉');
                const 页 = document.getElementById('页-${名}');
                return {
                    抽屉开: d.classList.contains('开'),
                    本页可见: 页 ? getComputedStyle(页).display !== 'none' : false,
                    内容高: Math.round(document.getElementById('内容区').getBoundingClientRect().height),
                    滚动区高: Math.round(document.getElementById('滚动区').getBoundingClientRect().height),
                    滚动区底: Math.round(document.getElementById('滚动区').getBoundingClientRect().bottom),
                    视口: window.innerHeight,
                    页头名: (document.getElementById('页头名')||{}).textContent || '',
                    页头高: Math.round((document.getElementById('页头')||{getBoundingClientRect:function(){return {height:-1};}}).getBoundingClientRect().height),
                    横滚: document.documentElement.scrollWidth > window.innerWidth + 1
                };
            })()`);
            逐页结果[名] = r;
            if (抽屉页.indexOf(名) >= 0 && r.抽屉开) 记录.命中失败.push('选完「' + 名 + '」抽屉没关闭');
            if (!r.本页可见) 记录.命中失败.push('选「' + 名 + '」后该页没显示');
            if (r.横滚) 记录.横向溢出.push(名 + '页出现横向滚动');
            if (名 !== '修炼' && r.页头名 !== 名) 记录.文本问题.push(名 + '页页头名不对：' + r.页头名);
        }
        步骤('8 页逐一点选', JSON.stringify(Object.keys(逐页结果).map(k => k + ':' + 逐页结果[k].内容高)));
        if (逐页结果.修炼.页头高 !== 0) 记录.文本问题.push('修炼页不应显示页头（高 ' + 逐页结果.修炼.页头高 + '）');

        /* ---------- 3) 非修炼页：内容区 ≥740、内容底与屏幕底 ≤16px ---------- */
        for (const 名 of 顺序.filter(n => n !== '修炼')) {
            const r = 逐页结果[名];
            if (!(r.滚动区高 >= 740)) 记录.横向溢出.push(名 + '页可视滚动区只有 ' + r.滚动区高 + 'px（要求 ≥740）');
            const 间距 = r.视口 - r.滚动区底;
            if (!(间距 >= -1 && 间距 <= 16)) 记录.横向溢出.push(名 + '页内容底部与屏幕底间距 ' + 间距 + 'px（要求 ≤16）');
        }

        /* ---------- 4) 修炼页：两个滚动容器（整页 + 日志框）/ 日志框内滚 / 贴底跟随 ---------- */
        await 切页('修炼');
        const 滚动 = await 求值(`(()=>{
            const 主 = document.getElementById('主界面');
            const 自己滚 = [];
            主.querySelectorAll('*').forEach(function(e){
                const s = getComputedStyle(e);
                if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && e.getBoundingClientRect().height > 0) 自己滚.push(e.id || e.className);
            });
            const 滚 = document.getElementById('滚动区');
            const 日 = document.getElementById('日志列表');
            const 样 = 日 ? getComputedStyle(日) : null;
            return {
                自己滚: 自己滚,
                滚区: 滚 ? { h: Math.round(滚.clientHeight), sh: Math.round(滚.scrollHeight), top: Math.round(滚.scrollTop) } : null,
                日志: 日 ? { h: Math.round(日.clientHeight), sh: Math.round(日.scrollHeight), top: Math.round(日.scrollTop) } : null,
                日志样式: 样 ? { overflowY: 样.overflowY, maxHeight: 样.maxHeight,
                                 overscroll: 样.overscrollBehaviorY || 样.overscrollBehavior || '' } : null,
                日志条数: document.querySelectorAll('#日志列表 div').length
            };
        })()`);
        步骤('修炼页滚动容器', JSON.stringify(滚动));
        /* v1.6.2：日志回到框里滚 → 修炼页应恰好两个 overflow-y 容器 */
        if (滚动.自己滚.length !== 2) {
            记录.文本问题.push('修炼页里 overflow-y 滚动元素有 ' + 滚动.自己滚.length + ' 个（应恰好 2 个：滚动区 + 日志列表）：' + 滚动.自己滚.join('/'));
        }
        if (滚动.自己滚.indexOf('滚动区') < 0) 记录.文本问题.push('修炼页里没有 #滚动区 这个滚动容器');
        if (滚动.自己滚.indexOf('日志列表') < 0) 记录.文本问题.push('日志列表没有恢复成自己的滚动容器');
        if (滚动.日志样式 && 滚动.日志样式.overflowY !== 'auto') {
            记录.文本问题.push('日志列表 overflow-y 不是 auto：' + 滚动.日志样式.overflowY);
        }
        if (滚动.日志样式 && !(parseFloat(滚动.日志样式.maxHeight) > 0)) {
            记录.文本问题.push('日志列表没有 max-height（会把整页撑长）：' + 滚动.日志样式.maxHeight);
        }
        if (滚动.日志 && 滚动.日志.sh < 滚动.日志.h) {
            记录.文本问题.push('日志框 scrollHeight 小于 clientHeight（' + 滚动.日志.sh + ' < ' + 滚动.日志.h + '）');
        }

        /* 日志条数 5 → 40：#滚动区 的 scrollHeight 不许被日志线性撑长（增幅 ≤ max-height + 20） */
        const 增长 = await 求值(`(()=>{
            const S = 四界, r = S.主控.取();
            r.日志 = [];
            for (let i = 0; i < 5; i++) r.日志.push('压测日志 ' + i);
            S.界面.渲染();
            const 滚 = document.getElementById('滚动区');
            const 日 = document.getElementById('日志列表');
            const 前 = { 区: Math.round(滚.scrollHeight), 日: Math.round(日.clientHeight), 日志: Math.round(日.scrollHeight) };
            for (let i = 0; i < 35; i++) r.日志.push('压测日志 补 ' + i);
            S.界面.渲染();
            const 后 = { 区: Math.round(滚.scrollHeight), 日: Math.round(日.clientHeight), 日志: Math.round(日.scrollHeight) };
            const 上限 = parseFloat(getComputedStyle(日).maxHeight) || 0;
            return { 前: 前, 后: 后, 上限: Math.round(上限), 增幅: 后.区 - 前.区,
                     日增幅: 后.日 - 前.日, 日志能在框里滚: 后.日志 > 后.日 + 2,
                     条数: document.querySelectorAll('#日志列表 div').length };
        })()`);
        步骤('日志 5 条 → 40 条', JSON.stringify(增长));
        if (增长.增幅 > 增长.上限 + 20) {
            记录.文本问题.push('日志条数涨了整页也被撑长了：+ ' + 增长.增幅 + 'px（日志框上限 ' + 增长.上限 + 'px）');
        }
        if (!增长.日志能在框里滚) 记录.文本问题.push('40 条日志时日志框滚不动（scrollHeight ' + 增长.后.日志 + ' / 高 ' + 增长.后.日 + '）');
        if (增长.条数 > 60) 记录.文本问题.push('日志显示超过 60 条：' + 增长.条数);

        // 自动滚动规则（v1.6.2：跟随的是日志框，不是整页）
        // ① 原本贴在框底 → 新日志把框滚到底，整页不动
        const 贴底 = await 求值(`(()=>{
            const 日 = document.getElementById('日志列表');
            const 滚 = document.getElementById('滚动区');
            const 区前 = 滚.scrollTop;
            日.scrollTop = 日.scrollHeight;
            四界.主控.日志('v1.6.2 贴底跟随测试');
            四界.界面.渲染();
            return { 日前: Math.round(日.scrollTop), 日后: Math.round(日.scrollTop),
                     框到底: 日.scrollTop + 日.clientHeight >= 日.scrollHeight - 2,
                     区前: Math.round(区前), 区后: Math.round(滚.scrollTop) };
        })()`);
        步骤('贴在日志框底部时新增日志', JSON.stringify(贴底));
        if (!贴底.框到底) 记录.文本问题.push('原本贴在日志框底部，新增日志后框内没到底');
        if (贴底.区前 !== 贴底.区后) 记录.文本问题.push('新增日志把整页滚走了：' + 贴底.区前 + ' → ' + 贴底.区后);

        // ② 停在框上部 → 框不动、整页也不动
        const 不跳 = await 求值(`(()=>{
            const 日 = document.getElementById('日志列表');
            const 滚 = document.getElementById('滚动区');
            日.scrollTop = 0;
            滚.scrollTop = 120;
            四界.主控.日志('v1.6.2 不跟随测试');
            四界.界面.渲染();
            return { 框内: Math.round(日.scrollTop), 区: Math.round(滚.scrollTop) };
        })()`);
        步骤('停在日志框上部时新增日志', JSON.stringify(不跳));
        if (不跳.框内 > 2) 记录.文本问题.push('原本停在框上部，新增日志后框内被弹到底：' + 不跳.框内);
        if (不跳.区 !== 120) 记录.文本问题.push('原本整页停在 120，新增日志后整页动了：' + 不跳.区);

        // ③ 在日志框里上划：框内自己滚，整页纹丝不动
        const 滚动行为 = await 求值(`(()=>{
            const 日 = document.getElementById('日志列表');
            const 滚 = document.getElementById('滚动区');
            滚.scrollTop = 200;
            日.scrollTop = 日.scrollHeight;
            const 区前 = Math.round(滚.scrollTop), 日前 = Math.round(日.scrollTop);
            日.scrollTop = Math.max(0, 日前 - 40);
            return { 区前: 区前, 区后: Math.round(滚.scrollTop), 日前: 日前, 日后: Math.round(日.scrollTop) };
        })()`);
        步骤('滚动手感（框内上划）', JSON.stringify(滚动行为));
        if (!(滚动行为.日后 < 滚动行为.日前)) 记录.文本问题.push('日志框没有框内滚（' + 滚动行为.日前 + ' → ' + 滚动行为.日后 + '）');
        if (滚动行为.区前 !== 滚动行为.区后) 记录.文本问题.push('框内滚动带动了整页：' + 滚动行为.区前 + ' → ' + 滚动行为.区后);

        /* ---------- 5) 状态条：四条带标签 + 数值在条内居中 ---------- */
        const 状态条检 = await 求值(`(()=>{
            const 条 = document.getElementById('状态条');
            const 名们 = Array.prototype.map.call(条.querySelectorAll('.条名'), function(e){ return e.textContent.trim(); });
            const 每行 = [];
            条.querySelectorAll('.条').forEach(function(条体){
                const 字 = 条体.querySelector('.条字');
                const 父 = 字 ? 字.offsetParent : null;
                const br = 条体.getBoundingClientRect(), tr = 字 ? 字.getBoundingClientRect() : null;
                const 中心在条内 = tr ? (tr.left + tr.width/2 >= br.left - 1 && tr.left + tr.width/2 <= br.right + 1 &&
                                          tr.top + tr.height/2 >= br.top - 1 && tr.top + tr.height/2 <= br.bottom + 1) : false;
                每行.push({
                    文本: 字 ? 字.textContent : '',
                    在内: 父 === 条体,
                    中心在条内: 中心在条内,
                    条高: Math.round(br.height),
                    重叠标签: null
                });
            });
            const 标签宽 = Array.prototype.map.call(条.querySelectorAll('.条名'), function(e){ return Math.round(e.getBoundingClientRect().width); });
            // 标签与条是否重叠
            const 重叠 = [];
            const 行们 = Array.prototype.filter.call(条.querySelectorAll('.条行'), function(e){ return e.getBoundingClientRect().height > 0; });
            行们.forEach(function(行){
                const 名 = 行.querySelector('.条名'), 条体 = 行.querySelector('.条');
                if (!名 || !条体) return;
                const a = 名.getBoundingClientRect(), b = 条体.getBoundingClientRect();
                if (a.right > b.left + 1) 重叠.push(名.textContent.trim());
            });
            return { 名们: 名们, 标签宽: 标签宽, 每行: 每行, 重叠: 重叠,
                     正文: (document.body.innerText || '') };
        })()`);
        步骤('状态条标签', JSON.stringify({ 名们: 状态条检.名们, 标签宽: 状态条检.标签宽, 重叠: 状态条检.重叠 }));
        步骤('四条数值', JSON.stringify(状态条检.每行.map(r => r.文本)));
        ['气血', '蓝量', '道行', '精力'].forEach(function (w) {
            if (状态条检.名们.indexOf(w) < 0) 记录.文本问题.push('状态条缺少「' + w + '」标签');
            const 次 = (状态条检.正文.match(new RegExp(w, 'g')) || []).length;
            if (次 < 1) 记录.文本问题.push('页面 innerText 里找不到「' + w + '」');
        });
        状态条检.标签宽.forEach(function (w, i) {
            if (w < 48) 记录.文本问题.push('第 ' + (i + 1) + ' 个条名宽度只有 ' + w + 'px（要求 ≥48）');
        });
        if (状态条检.重叠.length) 记录.文本问题.push('条名与条重叠：' + 状态条检.重叠.join('/'));
        状态条检.每行.forEach(function (r, i) {
            if (!r.在内) 记录.文本问题.push('第 ' + (i + 1) + ' 条数值不是条的直系子元素');
            if (!r.中心在条内) 记录.文本问题.push('第 ' + (i + 1) + ' 条数值中心点不在条矩形内');
            if (r.条高 < 22) 记录.文本问题.push('第 ' + (i + 1) + ' 条高度 ' + r.条高 + 'px（要求 ≥22）');
        });
        // 道行条必须带百分比
        const 道行字 = 状态条检.每行[2] ? 状态条检.每行[2].文本 : '';
        if (!/\d+\s*\/\s*\d+（\d+\.\d%）/.test(道行字)) 记录.文本问题.push('道行条没显示百分比：' + 道行字);
        // 与「本阶修炼」百分比一致
        {
            const 区块 = await 求值(`(()=>{ const e = document.getElementById('页-修炼'); return e ? e.innerText : ''; })()`);
            const m1 = 道行字.match(/（(\d+\.\d)%）/);
            const m2 = 区块.match(/（(\d+\.\d)%）/);
            if (!m1 || !m2) 记录.文本问题.push('道行百分比两处有一处缺失：' + 道行字 + ' / ' + (m2 ? m2[0] : '无'));
            else if (m1[1] !== m2[1]) 记录.文本问题.push('道行条与「本阶修炼」百分比不一致：' + m1[1] + '% vs ' + m2[1] + '%');
        }
        步骤('道行条', 道行字);
        await 求值('document.getElementById("滚动区").scrollTop = 0');
        await 小睡(200);
        await 后图('修练页_条名与百分比');
        await 截图('02e_修练页_单滚动');

        /* ---------- 6) 无两位小数 ---------- */
        const 小数检 = await 求值(`(()=>{
            const t = document.body.innerText || '';
            const bad = t.match(/\\d+\\.\\d{2,}\\s*\\//g) || [];
            const bad2 = t.match(/\\d+\\.\\d{2,}/g) || [];
            return { 资源两位以上: bad.slice(0, 5), 全局两位以上: bad2.slice(0, 8) };
        })()`);
        步骤('两位小数扫描', JSON.stringify(小数检));
        if (小数检.资源两位以上.length) 记录.文本问题.push('页面出现两位以上小数的「当前/上限」：' + 小数检.资源两位以上.join('、'));

        /* ---------- 7) 非修炼页页头：只有页名 ---------- */
        await 切页('背包');
        const 页头检 = await 求值(`(()=>{
            const h = document.getElementById('页头');
            return {
                文本: h.innerText.trim(),
                有灵石元素: !!document.getElementById('页头灵石'),
                有贡献元素: !!document.getElementById('页头贡献'),
                高: Math.round(h.getBoundingClientRect().height)
            };
        })()`);
        步骤('背包页页头', JSON.stringify(页头检));
        if (页头检.有灵石元素 || 页头检.有贡献元素) 记录.文本问题.push('页头里仍有灵石/贡献元素');
        if (/下品|贡献/.test(页头检.文本)) 记录.文本问题.push('页头文本含「下品/贡献」：' + 页头检.文本);
        await 后图('背包页_页头只有页名');

        /* ---------- 8) 调试按钮：默认不渲染；启用后半透明 ---------- */
        const 调试默认 = await 求值(`(()=>{
            const b = document.getElementById('调试开关');
            if (!b) return { 存在: false };
            const r = b.getBoundingClientRect();
            return { 存在: true, 可显示: getComputedStyle(b).display !== 'none', 高: Math.round(r.height), opacity: getComputedStyle(b).opacity };
        })()`);
        步骤('调试按钮默认态', JSON.stringify(调试默认));
        if (调试默认.存在 && 调试默认.可显示) 记录.文本问题.push('正式包不应渲染调试按钮，但它仍然可见');
        const 调试启用 = await 求值(`(()=>{
            // v1.12.0：面板改为「开关打开时动态注入」——要先打开开关再初始化，才能拿到节点
            四界.数据.配置.调试模式 = true;
            四界.调试面板.初始化();
            四界.界面.渲染();
            const b = document.getElementById('调试开关');
            if (!b) return { display: 'none', opacity: 0, 高: 0, 缺节点: true };
            const r = b.getBoundingClientRect();
            return { display: getComputedStyle(b).display, opacity: parseFloat(getComputedStyle(b).opacity), 高: Math.round(r.height) };
        })()`);
        步骤('调试按钮启用后', JSON.stringify(调试启用));
        if (调试启用.display === 'none') 记录.文本问题.push('把 配置.调试模式 打开后按钮仍不显示');
        if (!(调试启用.opacity < 0.6)) 记录.文本问题.push('调试按钮默认不够半透明：opacity ' + 调试启用.opacity);
        // 与正文矩形相交检测
        const 相交 = await 求值(`(()=>{
            const b = document.getElementById('调试开关').getBoundingClientRect();
            const 目标 = [document.querySelector('.日志区'), document.querySelector('.行动区'), document.getElementById('内容区')].filter(Boolean);
            const 相交的 = [];
            目标.forEach(function(e){
                const r = e.getBoundingClientRect();
                if (!(b.right < r.left || b.left > r.right || b.bottom < r.top || b.top > r.bottom)) 相交的.push(e.id || e.className);
            });
            return { 相交: 相交的 };
        })()`);
        步骤('调试按钮与正文相交（启用态）', JSON.stringify(相交));
        // 正式包恢复默认
        await 求值(`(()=>{ 四界.数据.配置.调试模式 = false; 四界.界面.渲染(); return 1; })()`);
        await 切页('修炼');
        await 后图('修练页_无调试遮挡');

        console.log('\n=== 3. 打坐一次：配置时长（v1.7.14：4000ms） + 结算 ===');
        const 打坐前 = await 求值('(()=>{const r=四界.主控.取(); return {道行:r.道行, 天数:r.天数, 精力:r.精力, 冷却:r.打坐冷却旬};})()');
        const 毫秒 = await 求值('四界.主控.打坐毫秒()');
        步骤('打坐现实时长', 毫秒 + ' ms');
        if (毫秒 !== (await 求值('(()=>四界.数据.配置.打坐.现实毫秒||4000)()'))) 记录.文本问题.push('打坐现实时长应为 8000ms，实际 ' + 毫秒);

        await 点选('.修为操作 [data-操作="打坐"]', '打坐按钮');
        await 小睡(2200);
        const 进行中 = await 求值(`(()=>{
            const 钮 = {};
            document.querySelectorAll('.修为操作 [data-操作]').forEach(function(b){ 钮[b.dataset.操作] = !!b.disabled; });
            const t=(document.getElementById('行动提示')||{}).textContent||'';
            const w=(document.getElementById('行动进度')||{}).style||{};
            return { 禁用表: 钮, 提示: t, 进度宽: w.width||'' };
        })()`);
        步骤('吐纳进行中（约 2.2s）', JSON.stringify(进行中));
        // v1.2：只锁打坐，其余全可点
        if (!进行中.禁用表.打坐) 记录.命中失败.push('打坐进行中「打坐」按钮没有禁用（会重复结算）');
        /* v1.5.0：突破按钮多了一态「道行 <50% 禁用」，所以这里只查「不是被运功锁住」 */
        ['闭关', '休息', '事件'].forEach(function (k) {
            if (进行中.禁用表[k]) 记录.命中失败.push('打坐进行中「' + k + '」被禁用了（v1.2 要求可点）');
        });
        const 突破态 = await 求值(`(()=>{
            const b = document.querySelector('.修为操作 [data-操作="突破"]');
            const r = 四界.主控.取();
            const k = 四界.主控.强行突破信息(r);
            return { 禁用: !!(b && b.disabled), 文案: b ? (b.textContent || '').replace(/\s+/g, ' ') : '',
                     解锁: k.解锁, 比例: k.百分比 };
        })()`);
        if (突破态.禁用 && 突破态.解锁) {
            记录.命中失败.push('打坐进行中「突破」被禁用了（道行 ' + 突破态.比例 + '% 已过强行门槛，不该锁）');
        }
        步骤('打坐中突破按钮', JSON.stringify(突破态));
        if (!/吐纳中|闭关中/.test(进行中.提示)) 记录.文本问题.push('进行中没有显示「吐纳中…」倒计时：' + 进行中.提示);
        await 后图('打坐进行中');
        await 截图('04_打坐进行中_其他按钮可点');

        // 连点打坐 10 次：仍只结算 1 次
        for (let i = 0; i < 10; i++) await 求值(`(()=>{const b=document.querySelector('.修为操作 [data-操作="打坐"]'); if(b) b.click(); return 1;})()`);
        await 小睡(6400);
        const 打坐后 = await 求值('(()=>{const r=四界.主控.取(); return {道行:r.道行, 天数:r.天数, 精力:r.精力, 冷却:r.打坐冷却旬};})()');
        步骤('8 秒结束后的结算', JSON.stringify(打坐后) + '（中途连点 10 次）');
        const 结算次数 = await 求值(`(()=>{const r=四界.主控.取(); return (r.日志||[]).filter(function(l){return l.indexOf('打坐 ')===0;}).length;})()`);
        步骤('日志里「打坐」条数', 结算次数 + '（连点 10 次不应变成 11 条）');
        if (结算次数 !== 1) 记录.文本问题.push('连点后打坐被结算了 ' + 结算次数 + ' 次（应只 1 次）');
        if (打坐后.道行 <= 打坐前.道行) 记录.文本问题.push('打坐没有增加道行');

        /* v1.9.0：v1.6.4 起「调息冷却」已删除，行动节流改成精力——这里改断言力口径 */
        await 后图('打坐后的修炼页');
        const 精力态 = await 求值(`(()=>{
            const r = 四界.主控.取();
            const b = document.querySelector('.修为操作 [data-操作="打坐"]');
            const t = (document.getElementById('行动提示')||{}).textContent||'';
            return { 禁用: !!(b && b.disabled), 提示: t, 精力: Math.round(r.精力),
                     耗: 四界.角色.打坐精力(r), 冷却: r.打坐冷却旬,
                     要求: 四界.主控.打坐可用().可以 };
        })()`);
        步骤('打坐后（精力口径）', JSON.stringify(精力态));
        if (精力态.冷却 !== 0) 记录.文本问题.push('v1.6.4 起不该再有调息冷却，实际 ' + 精力态.冷却);
        if (!(精力态.精力 < 100)) 记录.文本问题.push('打坐后精力没有下降：' + 精力态.精力);
        if (!/精力/.test(精力态.提示)) 记录.文本问题.push('行动提示没写精力消耗口径：' + 精力态.提示);
        await 截图('05_打坐后精力');

        /* ================= v1.2 打断结算 + 页签不打断 ================= */
        console.log('\n=== 3.5 打坐走到一半点「休息」：按进度结算，再执行休息 ===');
        const 前A = await 求值('(()=>{const r=四界.主控.取(); return {道行:r.道行, 天数:r.天数, 精力:r.精力, 日志条数:(r.日志||[]).length};})()');
        await 求值('(()=>{const r=四界.主控.取(); r.精力=100; 四界.界面.渲染(); return 1;})()');
        await 点选('.修为操作 [data-操作="打坐"]', '打坐按钮（打断测试）');
        await 小睡(await 求值('(()=>Math.round((四界.主控.打坐毫秒()||4000)*0.5))()'));
        const 四秒进度 = await 求值('(()=>Math.round(四界.主控.运功进度()*100))()');
        await 点选('.修为操作 [data-操作="休息"]', '休息按钮（打断打坐）');
        await 小睡(400);
        /* v1.9.1：休息自己也走 4 秒过程 → 先只断「打坐已按进度结算」+「已换成休息在跑」 */
        const 打断后 = await 求值(`(()=>{
            const r=四界.主控.取();
            const 日志=(r.日志||[]);
            return {
                道行:r.道行, 天数:r.天数, 精力:r.精力,
                含打断: 日志.some(function(l){return l.indexOf('被打断，按进度结算')>=0;}),
                还在运功: 四界.主控.运功中(),
                种类: 四界.主控.运功种类()
            };
        })()`);
        步骤('打断打坐之后（0.4s）', JSON.stringify(打断后));
        if (!打断后.含打断) 记录.文本问题.push('点休息后日志里没有「被打断，按进度结算」');
        if (打断后.还在运功 && 打断后.种类 !== '休息') {
            记录.文本问题.push('点休息后既没结算打坐也没开始休息（种类 ' + 打断后.种类 + '）');
        }
        if (!打断后.还在运功) 记录.文本问题.push('点休息后没有开始 4 秒过程（v1.9.1 要求休息也走过程时间）');
        await 小睡(4800);
        const 后A = await 求值(`(()=>{
            const r=四界.主控.取();
            const 日志=(r.日志||[]);
            return {
                道行:r.道行, 天数:r.天数, 精力:r.精力,
                含有休息: 日志.some(function(l){return l.indexOf('休息 ')===0;}),
                还在运功: 四界.主控.运功中()
            };
        })()`);
        步骤('半程进度', 四秒进度 + '%');
        步骤('点休息之后（5s）', JSON.stringify(后A));
        if (!后A.含有休息 && !(后A.天数 > 前A.天数)) 记录.文本问题.push('点休息后休息没有执行（日志没写、天数也没动）');
        if (后A.还在运功) 记录.文本问题.push('休息 4 秒过后仍在运功（没有结算）');
        const 比例 = 四秒进度 / 100;
        const 应得 = await 求值(`(()=>{const r=四界.主控.取(); return 四界.角色.单次打坐收益(r);})()`);
        const 实得 = 后A.道行 - 前A.道行;
        步骤('打断应得/实得道行', '约 ' + Math.round(应得 * 比例) + ' / ' + 实得);
        if (!(实得 >= Math.floor(应得 * 比例 * 0.6) && 实得 <= Math.ceil(应得 * 比例 * 1.4))) {
            记录.文本问题.push('打断结算的道行不合理：进度 ' + 四秒进度 + '%，应约 ' + Math.round(应得 * 比例) + '，实际 ' + 实得);
        }
        await 后图('打坐被打断');
        await 截图('05b_打坐被打断_按进度结算');

        console.log('\n=== 3.6 打坐中切到背包页再回来：计时继续，不重置、不重复结算 ===');
        // 先把冷却清掉（v1.9.1：休息现在是 4 秒过程，等它跑完再继继）
        await 点选('.修为操作 [data-操作="休息"]', '休息按钮（清冷却）');
        await 小睡(4800);
        await 求值(`(()=>{const r=四界.主控.取(); r.打坐冷却旬=0; r.精力=100; 四界.界面.渲染(); return 1;})()`);
        const 前B = await 求值('(()=>{const r=四界.主控.取(); return {道行:r.道行, 条数:(r.日志||[]).filter(function(l){return l.indexOf("打坐 ")===0;}).length};})()');
        await 点选('.修为操作 [data-操作="打坐"]', '打坐按钮（切页签测试）');
        await 小睡(await 求值('(()=>Math.round((四界.主控.打坐毫秒()||4000)*0.2))()'));
        const 进度1 = await 求值('(()=>Math.round(四界.主控.运功进度()*100))()');
        await 切页('背包');
        await 小睡(await 求值('(()=>Math.round((四界.主控.打坐毫秒()||4000)*0.2))()'));
        const 背包页进度 = await 求值('(()=>Math.round(四界.主控.运功进度()*100))()');
        // v1.4.1：打坐中切到背包页——看不到行动按钮、也看不到日志，但计时仍在走
        const 背包侧 = await 求值(`(()=>{
            const 可见 = (e) => e && e.getBoundingClientRect().height > 0;
            return {
                行动按钮: Array.prototype.filter.call(document.querySelectorAll('.修为操作 [data-操作]'), 可见).length,
                日志高: (function(){const e=document.getElementById('日志列表'); return e?Math.round(e.getBoundingClientRect().height):-1;})(),
                进度: Math.round(四界.主控.运功进度()*100)
            };
        })()`);
        步骤('背包页上看到的（打坐中）', JSON.stringify(背包侧));
        if (背包侧.行动按钮 !== 0) 记录.文本问题.push('打坐中切到背包页仍能看到行动按钮');
        if (背包侧.日志高 !== 0) 记录.文本问题.push('打坐中切到背包页仍能看到日志');
        await 后图('打坐中切到背包页');
        await 切页('修炼');
        await 小睡(200);
        const 进度2 = await 求值('(()=>Math.round(四界.主控.运功进度()*100))()');
        const 切回态 = await 求值(`(()=>({
            进度宽: ((document.getElementById('行动进度')||{}).style||{}).width || '',
            提示: (document.getElementById('行动提示')||{}).textContent || '',
            日志高: (function(){const e=document.getElementById('日志列表'); return e?Math.round(e.getBoundingClientRect().height):-1;})()
        }))()`);
        步骤('切回修练页的进行中状态', JSON.stringify(切回态));
        if (!/吐纳中|闭关中/.test(切回态.提示)) 记录.文本问题.push('切回修练页看不到「吐纳中…」：' + 切回态.提示);
        if (!(切回态.日志高 > 0)) 记录.文本问题.push('切回修练页后日志没恢复');
        await 截图('05d_打坐中切到背包再切回');
        步骤('进度：1.5s / 切背包后 3s / 切回', 进度1 + '% → ' + 背包页进度 + '% → ' + 进度2 + '%');
        if (!(背包页进度 > 进度1 && 进度2 >= 背包页进度)) {
            记录.文本问题.push('切页签后打坐进度没有继续：' + 进度1 + '% → ' + 背包页进度 + '% → ' + 进度2 + '%');
        }
        await 小睡(await 求值('(()=>Math.round((四界.主控.打坐毫秒()||4000)*1.2))()'));
        const 后B = await 求值(`(()=>{
            const r=四界.主控.取();
            return { 道行:r.道行, 还在运功: 四界.主控.运功中(),
                     打坐条数: (r.日志||[]).filter(function(l){return l.indexOf('打坐 ')===0;}).length };
        })()`);
        步骤('走完 8 秒后', JSON.stringify(后B));
        if (后B.还在运功) 记录.文本问题.push('切页签后计时没有走完');
        if (后B.道行 <= 前B.道行) 记录.文本问题.push('切页签回来后打坐没有结算');
        if (后B.打坐条数 !== 前B.条数 + 1) {
            记录.文本问题.push('这次打坐应只结算 1 次（基线 ' + 前B.条数 + ' → ' + 后B.打坐条数 + '）');
        }
        await 截图('05c_切页签不打断');

        console.log('\n=== 3.7 打坐中切到地图并移动（只读操作也不打断）===');
        await 求值(`(()=>{const r=四界.主控.取(); r.打坐冷却旬=0; r.精力=100; 四界.界面.渲染(); return 1;})()`);
        await 切页('修炼');
        await 点选('.修为操作 [data-操作="打坐"]', '打坐按钮（移动测试）');
        await 小睡(1200);
        await 切页('地图');
        await 小睡(300);
        const 可前往 = await 求值('!!document.querySelector("#页-地图 button[data-操作=\\"去\\"]")');
        if (可前往) {
            await 点选('#页-地图 button[data-操作="去"]', '前往按钮');
            await 小睡(300);
        }
        const 移动后运功 = await 求值('(()=>四界.主控.运功中())()');
        步骤('移动后是否仍在运功', 移动后运功 ? '仍在（正确）' : '被中断了（不符）');
        if (!移动后运功) 记录.文本问题.push('地图移动把打坐打断了（v1.2 要求只读操作不打断）');
        await 小睡(6500);
        const 收尾 = await 求值('(()=>四界.主控.运功中())()');
        if (收尾) 记录.文本问题.push('移动测试后打坐没走完');
        步骤('移动后打坐收尾', 收尾 ? '仍在进行' : '已结算');

        console.log('\n=== 4. 修炼页：日志在上 + 进度百分比 + 按钮耗时 ===');
        await 切页('修炼');
        await 小睡(200);
        await 求值('window.scrollTo(0,0)');

        await 切页('修炼');
        await 小睡(200);
        await 求值('window.scrollTo(0,0)');
        const 修炼页 = await 求值(`(()=>{
            const 页=document.getElementById('#页-修炼');
            const el=document.getElementById('页-修炼') || 页;
            const 文本=(el.textContent||'');
            const 肝=document.querySelector('.修为操作 [data-操作="打坐"]');
            return {
                有百分比: /（\\d+\\.\\d%）/.test(文本) || /（\\d+%）/.test(文本),
                片段: 文本.slice(0, 160),
                打坐按钮: (肝 ? 肝.textContent : ''),
                历法: (document.getElementById('历法')||{}).textContent||'',
                距突破: (document.getElementById('距突破')||{}).textContent||''
            };
        })()`);
        步骤('历法', 修炼页.历法);
        步骤('距突破', 修炼页.距突破);
        步骤('打坐按钮文案', 修炼页.打坐按钮);
        if (!/天衡历/.test(修炼页.历法)) 记录.文本问题.push('历法没显示「天衡历 X 年 X 月 X 日 · 时辰」：' + 修炼页.历法);
        // 进度百分比（需求⑥）：在 node 侧对拿回来的文本做真正的正则，避免模板里的转义坑
        if (!/道行 [\d.万亿]+ \/ [\d.万亿]+（\d+(\.\d+)?%）/.test(修炼页.片段)) {
            记录.文本问题.push('修炼页没有显示「道行 X / Y（Z%）」形式的百分比进度：' + 修炼页.片段.slice(0, 80));
        }
        if (!/旬/.test(修炼页.打坐按钮) || !/天/.test(修炼页.打坐按钮)) 记录.文本问题.push('打坐按钮没有标注耗时：' + 修炼页.打坐按钮);
        // 两种都是正确文案：还没坐够 → 「还需 N 次打坐」；已坐够 → 「道行已足 · 可以突破」
        if (!/还需 \d+ 次打坐/.test(修炼页.距突破) && !/道行已足/.test(修炼页.距突破)) {
            记录.文本问题.push('状态条既没写「距下次突破还需 N 次打坐」也没写「道行已足」：' + 修炼页.距突破);
        }
        await 后图('修炼页');
        await 后图('修炼进度');
        await 截图('05_修炼页_日志在上');

        console.log('\n=== 5. 闭关：进行一次并截图 ===');
        // 先把调息冷却与精力拉满（前面几段测试把冷却留着了）
        await 求值(`(()=>{const r=四界.主控.取(); r.打坐冷却旬=0; r.精力=100; 四界.界面.渲染(); return 1;})()`);
        const 前闭关 = await 求值('(()=>{const r=四界.主控.取(); return {道行:r.道行, 天数:r.天数, 冷却:r.打坐冷却旬, 精力:r.精力};})()');
        await 点选('.修为操作 [data-操作="闭关"]', '闭关按钮');
        await 小睡(2600);
        const 闭关中 = await 求值(`(()=>({提示:(document.getElementById('行动提示')||{}).textContent||''}))()`);
        步骤('闭关进行中', 闭关中.提示);
        await 后图('闭关进行中');
        await 小睡(6000);
        const 闭关后 = await 求值('(()=>{const r=四界.主控.取(); return {道行:r.道行, 天数:r.天数, 冷却:r.打坐冷却旬, 精力:r.精力};})()');
        步骤('闭关结果', '道行 +' + (闭关后.道行 - 前闭关.道行) + '，天数 +' + (闭关后.天数 - 前闭关.天数) + '，冷却 ' + 闭关后.冷却 + ' 旬');
        if (闭关后.道行 <= 前闭关.道行) 记录.文本问题.push('闭关没有增加道行');
        if (!/闭关/.test(闭关中.提示)) 记录.文本问题.push('闭关进行中没有显示「闭关中…」：' + 闭关中.提示);
        await 后图('闭关结果');
        await 截图('06_闭关');

        console.log('\n=== 6. 背包 / 功法槽（v1.3）/ 地图 / 移动 ===');
        await 切页('背包');
        await 后图('背包页');
        await 截图('07_背包');
        await 扫描文本('背包页');

        // ---- 功法槽：空槽态 / 已装备态 / 升级按钮禁用态 ----
        const 糟空 = await 求值(`(()=>{
            const e = document.getElementById('页-背包');
            return {
               文本: e.innerText,
               槽数: document.querySelectorAll('#页-背包 .功法槽').length,
               未装备: (e.innerText.match(/未装备/g) || []).length,
               升级禁用: (function(){
                   const b = document.querySelector('#页-背包 [data-操作="升级功法"]');
                   return b ? !!b.disabled : null;
               })(),
               升级文案: (function(){
                   const b = document.querySelector('#页-背包 [data-操作="升级功法"]');
                   return b ? b.textContent : '';
               })()
            };
        })()`);
        步骤('功法槽（空槽态）', '槽数 ' + 糟空.槽数 + '，未装备 ' + 糟空.未装备 + '，升级按钮禁用=' + 糟空.升级禁用);
        if (糟空.槽数 !== 3) 记录.文本问题.push('功法槽不是 3 个：' + 糟空.槽数);
        if (糟空.未装备 < 2) 记录.文本问题.push('空槽没有显示「未装备」：' + 糟空.未装备 + ' 处');
        /* v1.6.0：升级按钮不再是灰桩，改成「灵石够就点得动」——这里只断言它存在且文案不再写暂未开放 */
        if (糟空.升级禁用 === null) 记录.文本问题.push('功法槽里没有「升级功法」按钮');
        if (糟空.升级文案.indexOf('暂未开放') >= 0) 记录.文本问题.push('升级按钮还写着「暂未开放」：' + 糟空.升级文案);
        await 后图('功法槽_空槽');
        await 截图('07b_功法槽_空槽');

        // 给角色发一部本属性攻击功法，再点「装到攻击槽」
        await 求值(`(()=>{
            const S = 四界, r = S.主控.取();
            /* v1.9.0：找一部「攻击」类且本属性的功法装箱，不再假设编号 F-01 */
            const 攻 = (S.数据.功法.列表 || []).filter(function (g) {
                return g.类别 === '攻击' && r.属性.indexOf(g.属性) >= 0;
            })[0];
            if (攻 && r.已学功法.indexOf(攻.编号) < 0) r.已学功法.push(攻.编号);
            if (攻) S.主控.装备功法(攻.编号);
            S.界面.渲染();
            return r.已学功法.length;
        })()`);
        await 小睡(200);
        const 有装备钮 = await 求值('!!document.querySelector(\'#页-背包 [data-操作="装备功法"]\')');
        if (有装备钮) {
            await 点选('#页-背包 [data-操作="装备功法"]', '装到攻击槽');
            await 小睡(250);
        } else {
            /* v1.9.0：v1.7.x 的已学功法区文案改过，这里只看槽位有没有真的装上 */
            const 槽装上 = await 求值('(()=>{const r=四界.主控.取(); return Object.keys(r.功法槽||{}).some(function(k){return !!r.功法槽[k];});})()');
            if (!槽装上) 记录.文本问题.push('已学功法既没有按钮、槽位也没装上');
        }
        const 糟实 = await 求值(`(()=>{
            const r = 四界.主控.取();
            return { 槽: r.功法槽, 主修: r.主修功法 };
        })()`);
        步骤('装备后', JSON.stringify(糟实));
        if (!糟实.槽 || !糟实.槽.攻击) 记录.文本问题.push('「装到攻击槽」没有生效：' + JSON.stringify(糟实));
        await 后图('功法槽_已装备');
        await 截图('07c_功法槽_已装备');
        // 升级按钮禁用态单独留一张（直接算 scrollTop，把按钮推到内容区上部）
        await 小睡(2800);
        await 求值(`(()=>{
            const 区 = document.getElementById('内容区');
            const 钮 = document.querySelector('#页-背包 [data-操作="升级功法"]');
            if (!区 || !钮) return 0;
            const a = 区.getBoundingClientRect().top, b = 钮.getBoundingClientRect().top;
            区.scrollTop += (b - a) - 30;
            return 区.scrollTop;
        })()`);
        await 小睡(300);
        const 升级态 = await 求值(`(()=>{
            const 全 = Array.from(document.querySelectorAll('#页-背包 [data-操作="升级功法"]'));
            return { 个数: 全.length, 全禁用: 全.length ? 全.every(b => b.disabled) : false,
                     文案: 全.length ? 全[0].textContent : '',
                     样式: 全.length ? getComputedStyle(全[0]).opacity : '' };
        })()`);
        步骤('升级按钮态', JSON.stringify(升级态));
        /* v1.6.0：不再要求全禁用——只要「有钱又没满层」就必须点得动 */
        {
            const 应可用 = await 求值(`(()=>{
                const S = 四界, r = S.主控.取();
                const 编号 = (r.功法槽 && (r.功法槽.攻击 || r.功法槽.心法)) || '';
                const 升 = 编号 && S.主控.功法升级信息 ? S.主控.功法升级信息(r, 编号) : null;
                const b = document.querySelector('#页-背包 [data-操作="升级功法"]');
                return { 编号: 编号, 可升级: !!(升 && 升.可升级), 价: 升 ? 升.价 : 0, 层: 升 ? 升.层 : 0,
                         灵石: r.灵石, 按钮禁用: b ? !!b.disabled : null, 按钮title: b ? (b.title || '') : '' };
            })()`);
            步骤('升级按钮可用性', JSON.stringify(应可用));
            if (应可用.可升级 && 应可用.按钮禁用) {
                记录.命中失败.push('灵石够、没满层时「升级」按钮却是禁用的：' + JSON.stringify(应可用));
            }
            if (应可用.可升级 && 应可用.按钮title.indexOf(String(应可用.价)) < 0) {
                记录.文本问题.push('升级按钮 title 没写出价格：' + 应可用.按钮title);
            }
        }
        await 后图('功法槽_升级按钮禁用');
        await 截图('07d_功法槽_升级按钮禁用');
        const 页可见 = await 求值(`(()=>{
            const 名=['修炼','地图','背包','坊市','执事堂','委托','秘境','炼丹'];
            const r={};
            名.forEach(function(n){
                const e=document.getElementById('页-'+n);
                r[n] = e ? (getComputedStyle(e).display !== 'none') : 'missing';
            });
            return r;
        })()`);
        步骤('8 页的显示状态', JSON.stringify(页可见));
        // v1.3：首屏布局自检——内容区不能被“顶部块 + 行动区 + 页签”挤没
        const 布局 = await 求值(`(()=>{
            const h = id => { const e = document.getElementById(id) || document.querySelector(id); if (!e) return 0; return Math.round(e.getBoundingClientRect().height); };
            return { 视口: window.innerHeight, 顶部块: h('.顶部块'), 日志: h('.日志区'), 行动区: h('.行动区'), 内容区: h('内容区'), 页签: h('页签') };
        })()`);
        步骤('首屏布局高度', JSON.stringify(布局));
        if (!(布局.内容区 >= 180)) {
            记录.横向溢出.push('内容区太矮（' + 布局.内容区 + 'px）：顶部块 ' + 布局.顶部块 + ' / 行动区 ' + 布局.行动区 + ' / 页签 ' + 布局.页签);
        }
        // v1.4.1：此处处于「背包」页，日志区应当已隐藏（高 0），而不是“太矮”
        if (布局.日志 !== 0) 记录.文本问题.push('非修练页的日志区高度应 0，实测 ' + 布局.日志);
        const 可见数 = Object.keys(页可见).filter(k => 页可见[k] === true).length;
        if (可见数 !== 1) 记录.文本问题.push('同一时刻应只有 1 个页可见，实际 ' + 可见数 + ' 个：' + JSON.stringify(页可见));

        /* ---- v1.4.3：身上装备四宫格 / 详情弹层 / 已穿戴不进背包列表 ---- */
        console.log('\n=== 6.5 v1.4.3：装备四宫格 / 详情弹层 / 已穿戴不进背包列表 ===');
        // 基线归零 + 发两件（练气武器一号 / 衣物一号），保证断言可复现
        const 刀名 = await 求值(`(()=>四界.数据.装备.取('E-6001').名称)()`);
        await 求值(`(()=>{
            const S = 四界, r = S.主控.取();
            r.装备 = { 武器: '', 衣物: '', 靴: '', 饰物: '' };
            r.背包 = r.背包.filter(function (x) { return x.类型 !== '装备'; });
            S.角色.加物品(r, '装备', 'E-6001', 1);
            S.角色.加物品(r, '装备', 'E-6002', 1);
            S.界面.切页('背包');
            return r.背包.length;
        })()`);
        await 小睡(260);
        await 后图('背包页_四宫格');
        await 截图('07e_装备四宫格');

        const 格态 = function () {
            return `(()=>{
                const 格 = Array.from(document.querySelectorAll('#页-背包 .装备格格'));
                return {
                    格数: 格.length,
                    部位: 格.map(function (g) { return (g.querySelector('.格部位') || {}).textContent || ''; }),
                    名: 格.map(function (g) { return (g.querySelector('.格名') || {}).textContent || ''; }),
                    空: 格.filter(function (g) { return g.classList.contains('空'); }).length,
                    方: 格.map(function (g) { const r = g.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }),
                    行内: 格.map(function (g) { return (g.closest('.装备格') ? '格内' : '格内'); }),
                    穿钮: document.querySelectorAll('#页-背包 [data-操作="穿戴"]').length,
                    列表名: Array.from(document.querySelectorAll('#页-背包 [data-操作="穿戴"]')).map(function (b) {
                        const li = b.closest('.列表项');
                        return li ? (li.querySelector('.项名') || {}).textContent || '' : '';
                    }),
                    空格钮: document.querySelectorAll('#页-背包 .装备格格 [data-操作="卖出"]').length
                };
            })()`;
        };

        let 格1 = await 求值(格态());
        步骤('四宫格（初始）', JSON.stringify(格1));
        if (格1.格数 !== 4) 记录.文本问题.push('身上装备不是 4 格：' + 格1.格数);
        if (JSON.stringify(格1.部位) !== JSON.stringify(['武器', '衣物', '靴', '饰物'])) 记录.文本问题.push('四格部位名不对：' + 格1.部位.join('/'));
        if (格1.空 !== 4) 记录.文本问题.push('归零后应有 4 个空格：' + 格1.空);
        if (格1.穿钮 !== 2) 记录.文本问题.push('背包列表应有 2 件未穿戴装备：' + 格1.穿钮);
        const 方比 = 格1.方.map(function (s) { const a = s.split('x').map(Number); return a[1] ? a[0] / a[1] : 0; });
        步骤('格子尺寸 / 宽高比', 格1.方.join(' ') + ' ｜ ' + 方比.map(function (x) { return x.toFixed(2); }).join(' '));
        if (方比.some(function (x) { return x < 0.72 || x > 1.42; })) 记录.文本问题.push('格子不够方（宽高比应在 0.72—1.42）：' + 方比.map(function (x) { return x.toFixed(2); }).join('/'));

        // 空位 → 弹层给一句提示
        await 点选('#页-背包 .装备格格[data-部位="靴"]', '靴格（空）');
        await 小睡(260);
        const 空弹 = await 求值(`(()=>{
            const 层 = document.getElementById('弹窗层');
            return { 开: !层.classList.contains('隐藏'),
                     标题: document.getElementById('弹窗标题').textContent,
                     体: document.getElementById('弹窗体').innerText };
        })()`);
        步骤('点空格子', JSON.stringify(空弹));
        if (!空弹.开) 记录.命中失败.push('点空格子没有打开弹层');
        if (空弹.体.indexOf('该部位没有装备') < 0) 记录.文本问题.push('空格子弹层没有「该部位没有装备」：' + 空弹.体);
        await 后图('装备弹层_空格');
        await 求值('(()=>{document.getElementById("弹窗关闭").click(); return 1;})()');
        await 小睡(220);
        if (await 求值('document.getElementById("弹窗层").classList.contains("隐藏")') !== true) {
            记录.命中失败.push('空格子弹层点 × 关不掉');
        }

        // 穿一件：格子有名 + 列表 −1
        await 点选('#页-背包 [data-操作="穿戴"]', '穿戴柴刀');
        await 小睡(320);
        let 格2 = await 求值(格态());
        步骤('穿戴柴刀后', JSON.stringify({ 空: 格2.空, 名: 格2.名, 穿钮: 格2.穿钮, 列表名: 格2.列表名 }));
        if (格2.空 !== 3) 记录.文本问题.push('穿戴后仍应有 1 个部位有装备（空 3）：' + 格2.空);
        if (格2.名.indexOf(刀名) < 0) 记录.文本问题.push('武器格里没有显示「' + 刀名 + '」：' + 格2.名.join('/'));
        if (格2.穿钮 !== 1) 记录.文本问题.push('穿戴后背包列表应剩 1 件（列表 −1）：' + 格2.穿钮);
        if (格2.列表名.some(function (n) { return n.indexOf(刀名) >= 0; })) {
            记录.文本问题.push('已穿戴的「' + 刀名 + '」仍出现在背包列表：' + 格2.列表名.join('/'));
        }
        if (格2.空格钮 !== 0) 记录.命中失败.push('四宫格格子里出现了「卖出」按钮（身上装备不该能直接卖）');

        // 点武器格 → 详情弹层（名称/品阶/部位/属性/说明 + 卸下/关闭）
        await 点选('#页-背包 .装备格格[data-部位="武器"]', '武器格（柴刀）');
        await 小睡(260);
        const 实弹 = await 求值(`(()=>{
            const 层 = document.getElementById('弹窗层');
            const 脚 = Array.from(document.querySelectorAll('#弹窗脚 button'));
            return { 开: !层.classList.contains('隐藏'),
                     标题: document.getElementById('弹窗标题').textContent,
                     体: document.getElementById('弹窗体').innerText,
                     钮: 脚.map(function (b) { return b.textContent; }),
                     脚高: Math.round(document.getElementById('弹窗脚').getBoundingClientRect().height) };
        })()`);
        步骤('点武器格', JSON.stringify(实弹));
        if (!实弹.开) 记录.命中失败.push('点武器格没有打开详情弹层');
        if (实弹.标题 !== 刀名) 记录.文本问题.push('详情弹层标题不是装备名：' + 实弹.标题 + '（应 ' + 刀名 + '）');
        ['练气', '凡品', '武器', '伤害'].forEach(function (w) {
            if (实弹.体.indexOf(w) < 0) 记录.文本问题.push('详情弹层缺「' + w + '」：' + 实弹.体.replace(/\n/g, ' '));
        });
        if (实弹.钮.indexOf('卸下') < 0 || 实弹.钮.indexOf('关闭') < 0) 记录.文本问题.push('详情弹层按钮不是「卸下/关闭」：' + 实弹.钮.join('/'));
        if (!(实弹.脚高 > 0 && 实弹.脚高 <= 90)) 记录.横向溢出.push('详情弹层按钮行被挤坏（高 ' + 实弹.脚高 + 'px）');
        await 后图('装备弹层_武器详情');
        await 截图('07f_装备详情弹层');

        // 弹层里点「卸下」→ 格变空 + 列表 +1 + 弹层关
        await 求值(`(()=>{
            const b = Array.from(document.querySelectorAll('#弹窗脚 button')).filter(function (x) { return x.textContent === '卸下'; })[0];
            if (b) b.click();
            return 1;
        })()`);
        await 小睡(320);
        let 格3 = await 求值(格态());
        const 弹层关 = await 求值('document.getElementById("弹窗层").classList.contains("隐藏")');
        步骤('弹层里点卸下', JSON.stringify({ 空: 格3.空, 穿钮: 格3.穿钮, 列表名: 格3.列表名, 弹层关: 弹层关 }));
        if (格3.空 !== 4) 记录.文本问题.push('卸下后武器格没变空（应 4 空）：' + 格3.空);
        if (格3.穿钮 !== 2) 记录.文本问题.push('卸下后装备没回到背包列表（应 2 件）：' + 格3.穿钮);
        if (!格3.列表名.some(function (n) { return n.indexOf(刀名) >= 0; })) 记录.文本问题.push('卸下后列表里没有「' + 刀名 + '」：' + 格3.列表名.join('/'));
        if (弹层关 !== true) 记录.文本问题.push('点「卸下」后弹层没有关闭');

        // 同名装备不会同时在四宫格和背包列表里（数据层面也确认真的移走了）
        await 点选('#页-背包 [data-操作="穿戴"]', '再次穿戴');
        await 小睡(320);
        const 双份 = await 求值(`(()=>{
            const 格名 = Array.from(document.querySelectorAll('#页-背包 .装备格格 .格名')).map(function (e) { return e.textContent; });
            const 列名 = Array.from(document.querySelectorAll('#页-背包 .列表项 .项名')).map(function (e) { return e.textContent; });
            const r = 四界.主控.取();
            const 身上 = ['武器','衣物','靴','饰物'].map(function (k) { return r.装备[k]; }).filter(Boolean);
            return { 格名: 格名, 列名: 列名, 身上: 身上,
                     重叠: 格名.filter(function (n) { return n && n !== '空' && 列名.some(function (m) { return m.indexOf(n) === 0; }); }),
                     背包里同编号: 身上.filter(function (id) {
                         return (r.背包 || []).some(function (x) { return x.类型 === '装备' && x.编号 === id; });
                     }) };
        })()`);
        步骤('同名不重叠', JSON.stringify(双份));
        if (双份.重叠.length) 记录.文本问题.push('同名装备同时出现在四宫格和背包列表：' + 双份.重叠.join('/'));
        if (双份.背包里同编号.length) 记录.文本问题.push('已穿戴的装备还留在背包数据里：' + 双份.背包里同编号.join('/'));

        /* ---- v1.5.0：强行突破三态 + 三道代价 ---- */
        console.log(换行L + '=== 6.6 v1.5.0：强行突破（三态 / 代价 / 扣寿） ===');
        await 求值('window.__origRand = Math.random; 1');
        const 设破 = function (阶, 比) {
            return `(()=>{
                const S = 四界, r = S.主控.取();
                r.境界阶 = ` + 阶 + `;
                r.道行 = S.数值.道行需求(r.境界阶) * ` + 比 + `;
                r.折寿年 = 0;
                r.已寿终 = false;
                S.角色.回满(r);
                S.界面.切页('修炼');
                S.界面.渲染();
                const b = document.querySelector('.修为操作 [data-操作="突破"]');
                const k = S.主控.强行突破信息(r);
                const 文案 = b ? (b.textContent || '').replace(/\s+/g, ' ') : '';
                return { 禁用: !!(b && b.disabled), 文案: b ? b.innerText.replace(/\\n/g, ' ') : '',
                         阶: r.境界阶, 道行: Math.round(r.道行), 需求: k.需求,
                         扣寿: k.扣寿, 成功率: k.成功率, 退层: k.退层, 解锁: k.解锁 };
            })()`;
        };

        const 态49 = await 求值(设破(2, 0.499));
        步骤('道行 49.9%', JSON.stringify(态49));
        if (!态49.禁用) 记录.命中失败.push('道行 49.9% 时突破按钮应禁用');
        /* v1.10.0：副行已恢复可见（不再 display:none），但这里仍只断主标题，
         * 避免副行文案日后微调造成误报；副行能不能看见由上面的「按钮副行可见性」专段验 */
        if (态49.解锁 !== false) 记录.文本问题.push('49.9% 时强行突破竟然已解锁');
        if (态49.禁用 !== true) 记录.命中失败.push('49.9% 时突破按钮没有禁用');
        if (态49.文案.indexOf('突破') < 0) 记录.文本问题.push('49.9% 时按钮主标题不对：' + 态49.文案);

        const 态50 = await 求值(设破(2, 0.5));
        步骤('道行 50%', JSON.stringify(态50));
        if (态50.禁用) 记录.命中失败.push('道行 50% 时突破按钮应可用');
        if (态50.文案.indexOf('强行突破') < 0) 记录.文本问题.push('50% 时按钮没有切成「强行突破」：' + 态50.文案);
        if (Math.abs(态50.成功率 - 0.6) > 1e-9) 记录.文本问题.push('50% 时强行成功率应 60%，实际 ' + 态50.成功率);
        if (态50.解锁 !== true) 记录.文本问题.push('50% 时强行突破应已解锁');
        if (!(态50.扣寿 > 0)) 记录.文本问题.push('强行突破没有预告扣寿：' + 态50.扣寿);
        {
            /* v1.6.4：强行突破失败改成固定定额折寿（配置.突破.强行突破失败折寿，默认 25 年），
             * 不再按「基准 × 道行比例」——这里跟着新版口径断言，别再写死 0.5 */
            const 定额 = await 求值('(()=>四界.数据.配置.突破.强行突破失败折寿||0)()');
            if (Math.abs(态50.扣寿 - 定额) > 1e-6) {
                记录.文本问题.push('强行突破扣寿应 = 配置定额 ' + 定额 + ' 年，实际 ' + 态50.扣寿);
            }
        }
        await 后图('强行突破_按钮三态');
        await 截图('07g_强行突破按钮');

        // 弹窗：三道代价要写清
        await 点选('.修为操作 [data-操作="突破"]', '强行突破按钮');
        await 小睡(260);
        const 破窗 = await 求值(`(()=>{
            const 层 = document.getElementById('弹窗层');
            return { 开: !层.classList.contains('隐藏'),
                     标题: document.getElementById('弹窗标题').textContent,
                     体: document.getElementById('弹窗体').innerText,
                     钮: Array.from(document.querySelectorAll('#弹窗脚 button')).map(function (b) { return b.textContent; }) };
        })()`);
        步骤('强行突破弹窗', JSON.stringify({ 开: 破窗.开, 标题: 破窗.标题, 钮: 破窗.钮 }));
        if (!破窗.开) 记录.命中失败.push('点强行突破没打开弹窗');
        ['道行清零', '不掉层', '折寿', '60%'].forEach(function (w) {
            if (破窗.体.indexOf(w) < 0) 记录.文本问题.push('强行突破弹窗缺「' + w + '」：' + 破窗.体.replace(/\n/g, ' '));
        });
        await 后图('强行突破_弹窗');
        await 截图('07h_强行突破弹窗');

        // 强制成功：境界 +1、道行清零、寿元不动
        await 求值('Math.random = function () { return 0; }; 1');
        await 求值(`(()=>{
            const b = Array.from(document.querySelectorAll('#弹窗脚 button')).filter(function (x) { return x.textContent.indexOf('就此强行') >= 0; })[0];
            if (b) b.click();
            return 1;
        })()`);
        await 小睡(320);
        const 强成 = await 求值(`(()=>{
            const r = 四界.主控.取();
            return { 阶: r.境界阶, 道行: r.道行, 折寿: r.折寿年 || 0,
                     标题: document.getElementById('弹窗标题').textContent,
                     体: document.getElementById('弹窗体').innerText.replace(/\\n/g, ' ') };
        })()`);
        步骤('强行突破成功', JSON.stringify({ 阶: 强成.阶, 道行: 强成.道行, 折寿: 强成.折寿, 标题: 强成.标题 }));
        if (强成.标题.indexOf('成功') < 0) 记录.文本问题.push('强行突破成功的结果弹窗标题不对：' + 强成.标题);
        await 求值(`(()=>{
            const b = Array.from(document.querySelectorAll('#弹窗脚 button')).filter(function (x) { return x.textContent === '好'; })[0];
            if (b) b.click();
            return 1;
        })()`);
        await 小睡(240);
        if (强成.阶 !== 3) 记录.文本问题.push('强行突破成功后境界应为 3 阶：' + 强成.阶);
        if (强成.道行 !== 0) 记录.文本问题.push('强行突破成功后道行应清零：' + 强成.道行);
        if (强成.折寿 !== 0) 记录.文本问题.push('强行突破成功不该扣寿：' + 强成.折寿);

        // 强制失败（金丹二层 80%）：退一层 + 道行清零 + 扣寿 6.4 年
        const 态丹 = await 求值(设破(20, 0.8));
        步骤('金丹 80%', JSON.stringify(态丹));
        if (!(态丹.扣寿 > 0)) 记录.文本问题.push('金丹强行突破没有预告扣寿：' + 态丹.扣寿);
        if (态丹.退层 !== 1) 记录.文本问题.push('金丹强行失败应退 1 层：' + 态丹.退层);
        await 点选('.修为操作 [data-操作="突破"]', '金丹强行突破');
        await 小睡(240);
        await 求值('Math.random = function () { return 0.999; }; 1');
        await 求值(`(()=>{
            const b = Array.from(document.querySelectorAll('#弹窗脚 button')).filter(function (x) { return x.textContent.indexOf('就此强行') >= 0; })[0];
            if (b) b.click();
            return 1;
        })()`);
        await 小睡(320);
        const 强败 = await 求值(`(()=>{
            const r = 四界.主控.取();
            return { 阶: r.境界阶, 道行: Math.round(r.道行), 折寿: Math.round((r.折寿年 || 0) * 10) / 10,
                     年龄: r.年龄, 寿元: Math.round(四界.角色.当前寿元(r)), 余寿: Math.round(四界.角色.剩余寿元(r)),
                     标题: document.getElementById('弹窗标题').textContent,
                     体: document.getElementById('弹窗体').innerText.replace(/\\n/g, ' ') };
        })()`);
        步骤('强行突破失败（金丹）', JSON.stringify(强败));
        if (强败.阶 !== 19) 记录.文本问题.push('金丹强行失败应退回 19 阶：' + 强败.阶);
        if (强败.道行 !== 0) 记录.文本问题.push('强行失败后道行应清零：' + 强败.道行);
        if (!(强败.折寿 > 0)) 记录.文本问题.push('强行失败没有扣寿：' + 强败.折寿);
        if (强败.寿元 < 强败.年龄) 记录.文本问题.push('扣寿后出现 寿元 < 年龄：' + JSON.stringify(强败));
        if (强败.余寿 < 0) 记录.文本问题.push('扣寿后余寿为负：' + 强败.余寿);
        await 后图('强行突破_失败');
        await 求值('Math.random = window.__origRand; 1');

        /* ---- v1.5.0：4 槽存档 ---- */
        console.log(换行L + '=== 6.7 v1.5.0：4 槽存档（独立 / 覆盖 / 删除 / 迁移） ===');
        await 求值('四界.界面.打开存档面板(); 1');
        await 小睡(260);
        const 面1 = await 求值(`(()=>{
            const 槽 = Array.from(document.querySelectorAll('#弹窗体 .存档槽'));
            return { 行数: 槽.length,
                     标题: document.getElementById('弹窗标题').textContent,
                     内容: 槽.map(function (s) { return s.innerText.replace(/\\n/g, ' | '); }),
                     钮: Array.from(document.querySelectorAll('#弹窗体 .存档槽 button')).map(function (b) { return b.textContent; }) };
        })()`);
        步骤('存档面板', JSON.stringify({ 行数: 面1.行数, 标题: 面1.标题, 钮: 面1.钮.slice(0, 4) }));
        if (面1.行数 !== 4) 记录.文本问题.push('存档面板不是 4 槽：' + 面1.行数);
        if (面1.钮.some(function (x) { return x.indexOf('保存到槽') !== 0; })) {
            记录.文本问题.push('全空槽时不该出现「读取/删除」：' + 面1.钮.join('/'));
        }
        await 后图('存档面板');
        await 截图('07i_存档面板4槽');

        // 存到槽②（空槽，不该要确认）
        await 点选('#弹窗体 .存档槽[data-槽="2"] [data-操作="存槽"]', '保存到槽②');
        await 小睡(300);
        const 面2 = await 求值(`(()=>{
            const 槽 = document.querySelectorAll('#弹窗体 .存档槽');
            const 二 = 槽[1] ? 槽[1].innerText.replace(/\\n/g, ' | ') : '';
            return { 行数: 槽.length, 槽二: 二,
                     存储: !!localStorage.getItem('四界_存档_2'),
                     槽一: !!localStorage.getItem('四界_存档_1') };
        })()`);
        步骤('存到槽②', JSON.stringify(面2));
        if (!面2.存储) 记录.文本问题.push('槽② 没有写进 localStorage（四界_存档_2）');
        if (面2.槽二.indexOf('删除') < 0) 记录.文本问题.push('有档的槽里没有「删除」按钮：' + 面2.槽二);
        if (面2.槽二.indexOf('空槽位') >= 0) 记录.文本问题.push('槽② 存完后面板还显示空槽位：' + 面2.槽二);

        // 覆盖确认：再点槽② 的「覆盖保存」
        await 点选('#弹窗体 .存档槽[data-槽="2"] [data-操作="存槽"]', '覆盖保存');
        await 小睡(280);
        const 确认窗 = await 求值(`(()=>{
            return { 标题: document.getElementById('弹窗标题').textContent,
                     体: document.getElementById('弹窗体').innerText.replace(/\\n/g, ' '),
                     钮: Array.from(document.querySelectorAll('#弹窗脚 button')).map(function (b) { return b.textContent; }) };
        })()`);
        步骤('覆盖确认', JSON.stringify({ 标题: 确认窗.标题, 钮: 确认窗.钮 }));
        if (确认窗.标题.indexOf('覆盖') < 0) 记录.文本问题.push('覆盖保存没有二次确认：' + 确认窗.标题);
        if (确认窗.钮.indexOf('取消') < 0) 记录.文本问题.push('覆盖确认里没有「取消」');
        await 后图('存档_覆盖确认');
        // 点取消 → 回面板
        await 求值(`(()=>{
            const b = Array.from(document.querySelectorAll('#弹窗脚 button')).filter(function (x) { return x.textContent === '取消'; })[0];
            if (b) b.click();
            return 1;
        })()`);
        await 小睡(260);
        if (await 求值('document.getElementById("弹窗标题").textContent') !== '存档') {
            记录.文本问题.push('覆盖确认点取消后没有回到存档面板');
        }

        // 删除确认
        await 点选('#弹窗体 .存档槽[data-槽="2"] [data-操作="删槽"]', '删除槽②');
        await 小睡(280);
        const 删确认 = await 求值(`(()=>({ 标题: document.getElementById('弹窗标题').textContent,
            钮: Array.from(document.querySelectorAll('#弹窗脚 button')).map(function (b) { return b.textContent; }) }))()`);
        步骤('删除确认', JSON.stringify(删确认));
        if (删确认.标题.indexOf('删除') < 0) 记录.文本问题.push('删除没有二次确认：' + 删确认.标题);
        await 求值(`(()=>{
            const b = Array.from(document.querySelectorAll('#弹窗脚 button')).filter(function (x) { return x.textContent === '删除'; })[0];
            if (b) b.click();
            return 1;
        })()`);
        await 小睡(320);
        const 删后 = await 求值(`(()=>({ 存储: !!localStorage.getItem('四界_存档_2'),
            槽二: (document.querySelectorAll('#弹窗体 .存档槽')[1] || {}).innerText || '' }))()`);
        步骤('删除槽②后', JSON.stringify(删后));
        if (删后.存储) 记录.文本问题.push('删除槽②后 localStorage 里还在');
        if (删后.槽二.indexOf('空槽位') < 0) 记录.文本问题.push('删除后槽② 没变回空槽位');

        // 读取槽①（顶栏存过槽① 才有；没有就先存一次）
        await 求值(`(()=>{
            const S = 四界, r = S.主控.取();
            S.存档.保存到槽(1, r);
            S.界面.打开存档面板();
            return 1;
        })()`);
        await 小睡(260);
        await 点选('#弹窗体 .存档槽[data-槽="1"] [data-操作="读槽"]', '读取槽①');
        await 小睡(320);
        const 读后 = await 求值(`(()=>({
            弹层: document.getElementById('弹窗层').classList.contains('隐藏'),
            提示: (document.getElementById('提示条') || {}).textContent || '',
            姓名: 四界.主控.取().姓名 }))()`);
        步骤('读取槽①', JSON.stringify(读后));
        if (读后.弹层 !== true) 记录.文本问题.push('读取槽① 后弹层没关');
        if (读后.提示.indexOf('槽①') < 0) 记录.文本问题.push('读取槽① 后提示里没有「槽①」：' + 读后.提示);

        // 旧单槽自动迁移（模拟 v1.4.x 的老档）
        const 迁 = await 求值(`(()=>{
            const S = 四界;
            S.存档.清除();
            localStorage.setItem('四界演示版_存档', JSON.stringify({ 姓名: '老档甲', 境界阶: 5, 道行: 12, 版本: '1.1.0' }));
            const 迁 = S.存档.迁移旧槽();
            const 摘 = S.存档.读槽摘要(1);
            return { 迁: !!迁.迁移, 旧键还在: !!localStorage.getItem('四界演示版_存档'),
                     姓名: 摘.姓名, 境界: 摘.境界名, 槽二: S.存档.读槽摘要(2).空 };
        })()`);
        步骤('旧单槽迁移', JSON.stringify(迁));
        if (!迁.迁) 记录.文本问题.push('旧单槽存档没有迁移');
        if (迁.旧键还在) 记录.文本问题.push('迁移后旧键没清理');
        if (迁.姓名 !== '老档甲') 记录.文本问题.push('迁移后槽① 道号不对：' + 迁.姓名);

        /* ---- v1.6.2：连续「打坐→休息」日志不刷屏 ---- */
        console.log(换行L + '=== 6.75 v1.6.2：连点「打坐→休息」日志不刷屏 ===');
        await 切页('修炼');
        const 刷屏 = await 求值(`(()=>{
            const S = 四界, r = S.主控.取();
            r.日志 = [];
            r.打坐冷却旬 = 0;
            r.精力 = 100;
            S.角色.回满(r);
            S.界面.渲染();
            const 前 = r.日志.length;
            for (let i = 0; i < 5; i++) {
                S.主控.打坐按比例(0.05, false);   // 5%：等于“点一下就换手”
                S.主控.休息();
            }
            S.界面.渲染();
            return { 前: 前, 后: r.日志.length, 新增: r.日志.length - 前,
                     有按进度: r.日志.some(function (l) { return l.indexOf('按进度结算') >= 0; }),
                     样本: r.日志.slice(0, 4), 道行: Math.round(r.道行),
                     日志条数: document.querySelectorAll('#日志列表 div').length };
        })()`);
        步骤('连点 5 次「打坐→休息」', JSON.stringify(刷屏));
        if (刷屏.新增 > 3) 记录.文本问题.push('连点 5 次打坐→休息，日志新增 ' + 刷屏.新增 + ' 条（应 ≤3）');
        if (刷屏.有按进度) 记录.文本问题.push('进度 <20% 的打断也写了「按进度结算」');
        if (!(刷屏.道行 > 0)) 记录.文本问题.push('静默结算没有给道行：' + 刷屏.道行);
        await 后图('连续休息日志不刷屏');
        await 截图('07l_连续休息不刷屏');

        /* ---- v1.6.0 A：境界压制在真战斗里生效 ---- */
        console.log(换行L + '=== 6.8 v1.6.0：境界压制（真战斗） ===');
        const 压制战 = await 求值(`(()=>{
            const S = 四界, r = S.主控.取();
            const 试 = function (我阶, 敌编号) {
                const 备份 = { 阶: r.境界阶 };
                r.境界阶 = 我阶;
                const 战 = S.战斗.创建(r, [{ 编号: 敌编号, 数量: 1 }]);
                r.境界阶 = 备份.阶;
                const e = 战.敌方[0];
                return { 我阶: 我阶, 敌: 敌编号, 差: Math.round(e.境界差 * 100) / 100,
                         系数: Math.round(e.压制系数 * 1000) / 1000,
                         基础: e.原始战力, 有效: e.战力,
                         日志: (战.日志 || []).filter(function (l) { return l.indexOf('境界压制') >= 0; })[0] || '' };
            };
            return { 低打高: 试(1, 'N-09'), 高打低: 试(24, 'N-09'),
                     /* v1.12.0：敌人表新增了显式「阶」列，不再用旧的反推公式（战力换口径后它不再准） */
                     同阶: 试(S.数据.敌人.取('N-09').阶, 'N-09') };
        })()`);
        步骤('低阶打高阶', JSON.stringify(压制战.低打高));
        步骤('高阶打低阶', JSON.stringify(压制战.高打低));
        步骤('同阶对同阶', JSON.stringify(压制战.同阶));
        if (!(压制战.低打高.系数 > 1)) 记录.文本问题.push('低阶打高阶时敌战力没被上调：' + JSON.stringify(压制战.低打高));
        if (Math.round(压制战.低打高.有效) !== Math.round(压制战.低打高.基础 * 压制战.低打高.系数)) {
            记录.文本问题.push('有效战力 ≠ 基础 × 压制系数：' + JSON.stringify(压制战.低打高));
        }
        if (!(压制战.高打低.系数 < 1)) 记录.文本问题.push('高阶打低阶时敌战力没被压倒：' + JSON.stringify(压制战.高打低));
        if (压制战.低打高.日志.indexOf('〔境界压制') < 0) 记录.文本问题.push('战斗日志没有〔境界压制…〕：' + 压制战.低打高.日志);
        if (Math.abs(压制战.同阶.系数 - 1) > 1e-9) 记录.文本问题.push('同阶对同阶系数应为 1.0：' + 压制战.同阶.系数);
        await 后图('境界压制_战斗日志');
        await 截图('07j_境界压制');

        /* 秘境：层倍率叠在压制之后（两个乘数同时在场） */
        const 秘境叠 = await 求值(`(()=>{
            const S = 四界, r = S.主控.取();
            const 备 = r.境界阶;
            r.境界阶 = 16;
            r.秘境记录 = {};          // 清「今日已进过」判定
            S.角色.回满(r);
            const 开 = S.秘境.开始(r, 'M-02');
            let 敌 = null, 层倍 = 0;
            if (开 && 开.成功) {
                层倍 = S.秘境.当前倍率(r.秘境);
                for (let i = 0; i < 24 && !敌; i++) {
                    const p = S.秘境.推进(r);
                    if (p && p.类型 === '战斗') 敌 = p.敌人;
                    else if (p && p.类型 === '全灭') break;
                }
            }
            let 结果 = null;
            if (敌) {
                const 战 = S.战斗.创建(r, 敌);
                const e = 战.敌方[0];
                结果 = { 层倍率: 层倍, 差: Math.round(e.境界差 * 100) / 100,
                         系数: Math.round(e.压制系数 * 1000) / 1000,
                         基础: e.原始战力, 有效: e.战力,
                         我战力: S.角色.计算属性(r).战力,
                         与我战力比: Math.round(e.有效 / Math.max(1, S.角色.计算属性(r).战力) * 100) / 100 };
            }
            r.境界阶 = 备;
            return { 结果: 结果, 开: 开 && 开.成功 ? 'ok' : (开 && 开.消息), 层倍率: 层倍, 查数: 敌 ? 敌.length : 0 };
        })()`);
        步骤('秘境层倍率 × 境界压制', JSON.stringify(秘境叠));
        {
            const 数据 = 秘境叠 && 秘境叠.结果;
            if (!数据) {
                记录.文本问题.push('秘境里没打出遭遇战，没法验叠加：' + JSON.stringify(秘境叠));
            } else {
                /* 第 1 层的战力倍率就是 1.0，所以只要求「取到了本层倍率」且与压制同时挂上 */
                if (!(数据.层倍率 >= 1)) 记录.文本问题.push('秘境本层倍率没取到：' + 数据.层倍率);
                if (!(数据.与我战力比 === null || 数据.与我战力比 > 0)) 记录.文本问题.push('秘境敌战力与玩家战力比异常：' + 数据.与我战力比);
                if (Math.round(数据.有效) !== Math.round(数据.基础 * 数据.系数)) {
                    记录.文本问题.push('秘境战斗里压制没叠上去（有效 ≠ 基础 × 系数）：' + JSON.stringify(数据));
                }
            }
        }

        /* ---- v1.6.0 B：功法层数（点现有按钮升一层） ---- */
        console.log(换行L + '=== 6.9 v1.6.0：功法层数（固定必成） ===');
        await 切页('背包');
        await 小睡(200);
        const 升前 = await 求值(`(()=>{
            const S = 四界, r = S.主控.取();
            r.灵石 = Math.max(r.灵石, 5000);
            S.界面.渲染();
            const 编号 = (r.功法槽 && (r.功法槽.心法 || r.功法槽.攻击)) || '';
            const 升 = 编号 ? S.主控.功法升级信息(r, 编号) : null;
            const b = document.querySelector('#页-背包 [data-操作="升级功法"]');
            return { 编号: 编号, 层: 升 ? 升.层 : 0, 价: 升 ? 升.价 : 0, 灵石: r.灵石, 天数: r.天数,
                     禁用: b ? !!b.disabled : null, title: b ? (b.title || '') : '' };
        })()`);
        步骤('升级前', JSON.stringify(升前));
        if (!升前.编号) 记录.文本问题.push('没有装到槽里的功法，没法测升级');
        if (升前.禁用) 记录.命中失败.push('灵石充足时升级按钮仍禁用：' + JSON.stringify(升前));
        if (升前.title.indexOf(String(升前.价)) < 0) 记录.文本问题.push('title 里没有价格：' + 升前.title);

        // 直接点按钮（真点击）
        await 求值('Math.random = function () { return 0.999999; }; 1');   // 固定必成：掷最大也成
        await 点选('#页-背包 [data-操作="升级功法"]', '升级功法');
        await 小睡(400);
        await 求值('Math.random = window.__origRand || Math.random; 1');
        const 升后 = await 求值(`(()=>{
            const S = 四界, r = S.主控.取();
            const 编号 = ` + JSON.stringify(升前.编号) + `;
            return { 层: S.角色.功法层数(r, 编号), 灵石: r.灵石, 天数: r.天数,
                     属性: Math.round(S.角色.计算属性(r).修炼加成 * 1000) / 1000,
                     满层按钮: (function(){ const b = document.querySelector('#页-背包 [data-操作="升级功法"]'); return b ? b.textContent : ''; })() };
        })()`);
        步骤('升级后', JSON.stringify(升后));
        if (升后.层 !== 升前.层 + 1) 记录.文本问题.push('升级后层数没 +1：' + 升前.层 + ' → ' + 升后.层);
        if (升后.灵石 !== 升前.灵石 - 升前.价) 记录.文本问题.push('升级扣灵石不对：' + 升前.灵石 + ' − ' + 升前.价 + ' ≠ ' + 升后.灵石);
        if (升后.天数 !== 升前.天数 + 10) 记录.文本问题.push('升级没有闭关 10 日：' + 升前.天数 + ' → ' + 升后.天数);
        await 后图('功法升级后');
        await 截图('07k_功法升级');

        /* ---- v1.6.0 C：按页记滚动 ---- */
        console.log(换行L + '=== 7.0 v1.6.0：按页记滚动 / 两段式重绘 ===');
        const 滚动记忆 = await 求值(`(()=>{
            const S = 四界, 滚 = document.getElementById('滚动区');
            S.界面.切页('背包');
            const 记下的 = {};
            滚.scrollTop = 260;
            记下的.背包写入 = Math.round(滚.scrollTop);
            S.界面.切页('地图');
            记下的.地图初次 = Math.round(滚.scrollTop);
            S.界面.切页('背包');
            记下的.背包还原 = Math.round(滚.scrollTop);
            S.界面.切页('地图');
            记下的.地图还原 = Math.round(滚.scrollTop);
            记下的.修炼记住 = Math.round(S.界面.页滚动位('修炼'));
            S.界面.切页('修炼');
            记下的.修炼还原 = Math.round(滚.scrollTop);
            S.界面.切页('委托');
            记下的.委托初次 = Math.round(滚.scrollTop);
            return 记下的;
        })()`);
        步骤('按页记滚动', JSON.stringify(滚动记忆));
        if (Math.abs(滚动记忆.背包还原 - 260) > 2) 记录.文本问题.push('切回背包页没还原滚动位：' + 滚动记忆.背包还原);
        if (滚动记忆.地图初次 !== 0 || 滚动记忆.地图还原 !== 0) 记录.文本问题.push('地图页的滚动位串了：' + JSON.stringify(滚动记忆));
        if (Math.abs(滚动记忆.修炼还原 - 滚动记忆.修炼记住) > 2) {
            记录.文本问题.push('修炼页没还原到自己记住的位置：' + 滚动记忆.修炼记住 + ' → ' + 滚动记忆.修炼还原);
        }
        if (滚动记忆.委托初次 !== 0) 记录.文本问题.push('第一次进的页不在顶部：委托页 ' + 滚动记忆.委托初次);

        const 重绘 = await 求值(`(()=>{
            const 区 = document.getElementById('内容区');
            四界.界面.渲染();
            const 立即 = 区.style.opacity;
            return new Promise(function (r) {
                requestAnimationFrame(function () {
                    r({ 渲染瞬间: 立即, 下一帧: 区.style.opacity });
                });
            });
        })()`);
        步骤('两段式重绘', JSON.stringify(重绘));
        if (重绘.下一帧 !== '') 记录.文本问题.push('重绘后 opacity 没有复原（会整块发灰）：' + JSON.stringify(重绘));

        await 切页('地图');
        await 后图('地图页');
        await 截图('08_地图');
        const 有前往 = await 求值('!!document.querySelector("#页-地图 button[data-操作=\\"去\\"]")');
        if (有前往) {
            const 目标 = await 求值('document.querySelector("#页-地图 button[data-操作=\\"去\\"]").dataset.地点');
            await 点选('#页-地图 button[data-操作="去"]', '前往按钮');
            await 小睡(250);
            步骤('移动一次', '目标 ' + 目标 + ' → 当前位置 ' + await 求值('document.getElementById("当前位置").textContent'));
        } else {
            记录.文本问题.push('地图页：一个「前往」按钮都没有');
        }

        console.log('\n=== 7. 调试面板：连点升阶不能突破版本上限 ===');
        await cdp.发('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F9', code: 'F9', windowsVirtualKeyCode: 120, nativeVirtualKeyCode: 120 }, sid);
        await cdp.发('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F9', code: 'F9', windowsVirtualKeyCode: 120, nativeVirtualKeyCode: 120 }, sid);
        await 小睡(200);
        // 先把境界压回 1 阶，再连点 40 次（模拟用户乱点）
        await 求值(`(()=>{const r=四界.主控.取(); r.境界阶=1; r.道行=0; 四界.角色.回满(r); 四界.界面.渲染(); return r.境界阶;})()`);
        for (let i = 0; i < 40; i++) await 求值(`(()=>{const b=document.querySelector('[data-调试="升阶"]'); if(b && !b.disabled) b.click(); return 1;})()`);
        await 小睡(200);
        const 钳制 = await 求值(`(()=>{
            const r=四界.主控.取();
            const b=document.querySelector('[data-调试="升阶"]');
            return { 阶: r.境界阶, 阶名: 四界.数据.境界.取(r.境界阶).阶名, 上限: 四界.数据.配置.开放最高阶, 禁用: !!(b && b.disabled) };
        })()`);
        步骤('连点升阶 40 次后', JSON.stringify(钳制));
        if (钳制.阶 !== 钳制.上限) 记录.文本问题.push('连点升阶后阶序 ' + 钳制.阶 + ' ≠ 上限 ' + 钳制.上限);
        if (!钳制.禁用) 记录.命中失败.push('到上限后「升阶」按钮没有禁用');
        await 后图('调试面板_上限');
        await 截图('09_调试面板');

        console.log('\n=== 8. 未开放境界字样检查 ===');
        await 点选('#调试关闭', '关调试面板');
        await 求值('window.scrollTo(0,0)');
        const 禁词 = await 求值(`(()=>{
            const 词=['合体','大乘','渡劫','炼虚','半仙'];
            const 全 = ['修炼','地图','背包','坊市','执事堂','委托','秘境','炼丹'].map(function(n){
                const e=document.getElementById('页-'+n); return e?e.innerText:'';
            }).join('\\n') + '\\n' + (document.querySelector('.顶部块')||{}).innerText || '';
            return 词.filter(function(w){ return 全.indexOf(w) >= 0; });
        })()`);
        步骤('页面内未开放境界字样', 禁词.length ? ('命中：' + 禁词.join('、')) : '无');
        if (禁词.length) 记录.文本问题.push('页面上出现了未开放境界字样：' + 禁词.join('、'));

        // v1.3.1：功法页 / 坊市 / 执事堂 不得出现「地阶」「天阶」（地/天阶功法已全部撤回）
        for (const 页名 of ['背包', '坊市', '执事堂']) {
            await 切页(页名);
            await 小睡(200);
            const 阶词 = await 求值(`(()=>{
                const e = document.getElementById('页-${页名}');
                const t = e ? e.innerText : '';
                return { 有地: t.indexOf('地阶') >= 0, 有天: t.indexOf('天阶') >= 0, 长度: t.length };
            })()`);
            步骤(页名 + '页是否出现地/天阶字样', JSON.stringify(阶词));
            if (阶词.有地 || 阶词.有天) {
                记录.文本问题.push('「' + 页名 + '」页出现了已撤回的阶位字样：' +
                    (阶词.有地 ? '地阶 ' : '') + (阶词.有天 ? '天阶' : ''));
            }
        }
        await 切页('背包');
        await 小睡(150);

        console.log('\n=== 9. 844×390 横屏 ===');
        await cdp.发('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true }, sid);
        await 小睡(400);
        await 检查横向溢出('主界面 844×390');
        await 截图('11_横屏_844x390');
        await 切页('地图');
        await 检查横向溢出('地图页 844×390');
        await 截图('12_横屏_地图');

        console.log('\n=== 9.5 v1.4 C2：事件 30 秒现实冷却 ===');
        await cdp.发('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, sid);
        await 小睡(300);
        await 切页('修炼');
        // 把冷却清掉（前面几段可能已经触发过事件），直接调 core
        await 求值(`(()=>{ 四界.主控.重置事件冷却(); 四界.界面.渲染(); return 1; })()`);
        await 小睡(200);
        const 事件前 = await 求值(`(()=>{const b=document.querySelector('.修为操作 [data-操作="事件"]'); return { 禁用: !!b.disabled, 文案: b.textContent };})()`);
        步骤('触发事件按钮（冷却前）', JSON.stringify(事件前));
        if (事件前.禁用) 记录.命中失败.push('冷却已重置，事件按钮仍是禁用');

        // 连点 5 次：只应触发 1 次
        for (let i = 0; i < 5; i++) {
            await 求值(`(()=>{const b=document.querySelector('.修为操作 [data-操作="事件"]'); if(b && !b.disabled) b.click(); return 1;})()`);
            await 小睡(80);
        }
        await 小睡(300);
        const 冷却中 = await 求值(`(()=>{
            const b = document.querySelector('.修为操作 [data-操作="事件"]');
            const 剩 = 四界.主控.事件冷却剩秒();
            return { 禁用: !!b.disabled, 文案: b.textContent, 剩秒: 剩 };
        })()`);
        步骤('连点 5 次后', JSON.stringify(冷却中));
        if (!冷却中.禁用) 记录.命中失败.push('触发事件后按钮没有禁用');
        if (冷却中.文案.indexOf('剩') < 0) 记录.文本问题.push('冷却中按钮文案不含「剩」：' + 冷却中.文案);
        if (!(冷却中.剩秒 > 0)) 记录.文本问题.push('冷却剩秒不是正数：' + 冷却中.剩秒);
        await 后图('事件冷却中');
        await 截图('10b_事件冷却中');

        // 模拟 +31 秒后恢复（用注入时钟，不真等 30 秒）
        await 求值(`(()=>{
            window.__t = Date.now() + 31000;
            四界.主控.设时钟(function(){ return window.__t; });
            四界.界面.渲染();
            return 四界.主控.事件冷却剩秒();
        })()`);
        await 小睡(200);
        const 恢复 = await 求值(`(()=>{
            const b = document.querySelector('.修为操作 [data-操作="事件"]');
            const r = { 禁用: !!b.disabled, 文案: b.textContent, 剩秒: 四界.主控.事件冷却剩秒() };
            四界.主控.设时钟(null);
            return r;
        })()`);
        步骤('模拟 +31 秒后', JSON.stringify(恢复));
        if (恢复.禁用) 记录.命中失败.push('31 秒后事件按钮没恢复可点');
        if (恢复.剩秒 !== 0) 记录.文本问题.push('31 秒后冷却没清零');

        console.log('\n=== 9.6 v1.4 C3：隐藏事件（奇遇）样式 ===');
        await 求值(`(()=>{ 四界.界面.触发事件('YH-01'); return 1; })()`);
        await 小睡(400);
        const 奇遇 = await 求值(`(()=>{
            const 窗 = document.getElementById('弹窗');
            const 标题 = (document.getElementById('弹窗标题')||{}).textContent || '';
            const 体 = (document.getElementById('弹窗体')||{}).innerText || '';
            const cs = 窗 ? getComputedStyle(窗) : null;
            return {
                可见: 窗 ? !document.getElementById('弹窗层').classList.contains('隐藏') : false,
                奇遇类: 窗 ? 窗.classList.contains('奇遇') : null,
                标题: 标题,
                有奇遇标: 体.indexOf('奇遇') >= 0,
                边框: cs ? cs.borderTopColor : ''
            };
        })()`);
        步骤('隐藏事件弹窗', JSON.stringify(奇遇));
        if (!奇遇.可见) 记录.命中失败.push('隐藏事件 YH-01 没有弹出');
        if (!奇遇.奇遇类 || !奇遇.有奇遇标) 记录.文本问题.push('隐藏事件没用「奇遇」样式：' + JSON.stringify(奇遇));
        await 后图('奇遇事件');
        await 截图('10c_奇遇事件');
        await 点选('#弹窗关闭', '关闭奇遇弹窗');
        await 小睡(150);

        /* ================= v1.9.1：③ 地图过滤 / ⑤ 休息过程 / ⑦ 属性两列 ================= */
        console.log('\n=== 11. v1.9.1 ③ 地图只显当前境界可去的地点 ===');
        await 求值(`(()=>{const r=四界.主控.取(); r.境界阶=1; r.道行=0; 四界.角色.回满(r); 四界.界面.渲染(); return 1;})()`);
        await 切页('地图');
        await 小睡(250);
        const 地图1阶 = await 求值(`(()=>{
            const 表 = 四界.数据.地图.地点;
            const h = document.getElementById('页-地图').innerHTML;
            const r = 四界.主控.取();
            const 去过 = Array.isArray(r.去过) ? r.去过 : [];
            const 渲染名 = 表.filter(function(d){ return h.indexOf('data-地点名="' + d.名 + '"') >= 0; }).map(function(d){ return d.名; });
            return {
                总数: 表.length, 渲染数: 渲染名.length,
                应显: 表.filter(function(d){ return d.解锁阶 <= r.境界阶; }).length,
                违规: 渲染名.filter(function(名){
                    const d = 表.filter(function(x){ return x.名 === 名; })[0];
                    return d.解锁阶 > r.境界阶 && 去过.indexOf(名) < 0;
                }),
                统计行: (h.match(/当前境界可去 [0-9]+ 处/) || [''])[0],
                含统计: h.indexOf('当前境界可去'),
                有需字: h.indexOf('需 练气') >= 0 || h.indexOf('需 筑基') >= 0
            };
        })()`);
        步骤('地图（1 阶）', JSON.stringify({ 总数: 地图1阶.总数, 渲染数: 地图1阶.渲染数, 应显: 地图1阶.应显, 统计行: 地图1阶.统计行, 含统计下标: 地图1阶.含统计 }));
        if (地图1阶.违规.length) 记录.文本问题.push('地图仍渲染了「境界不够且没去过」的地点：' + 地图1阶.违规.join('、'));
        if (地图1阶.渲染数 !== 地图1阶.应显) 记录.文本问题.push('地图 1 阶渲染 ' + 地图1阶.渲染数 + ' 处，应为 ' + 地图1阶.应显 + ' 处');
        if (!地图1阶.统计行) 记录.文本问题.push('地图顶部没有「当前境界可去 N 处」一行');
        if (地图1阶.有需字) 记录.文本问题.push('地图页仍出现「需 XX」的未解锁条目（应完全不渲染）');
        await 后图('地图_只显可去');
        await 截图('13_地图_只显可去');

        const 去过保持 = await 求值(`(()=>{
            const r = 四界.主控.取();
            r.境界阶 = 12; 四界.界面.渲染();
            const 移 = 四界.主控.移动('内门·藏经阁');
            const 记了 = (r.去过 || []).indexOf('内门·藏经阁') >= 0;
            r.境界阶 = 1; 四界.界面.渲染();
            const h = document.getElementById('页-地图').innerHTML;
            return { 移动: 移.消息, 记了: 记了, 仍显示: h.indexOf('data-地点名="内门·藏经阁"') >= 0 };
        })()`);
        步骤('去过地点降阶后仍显示', JSON.stringify(去过保持));
        if (!去过保持.记了) 记录.文本问题.push('移动后没记进「去过」');
        if (!去过保持.仍显示) 记录.文本问题.push('去过的地方在降阶后消失了（应保留显示）');

        console.log('\n=== 12. v1.9.1 ⑤ 休息走过程时间（4 秒 + 锁按钮）===');
        await 求值(`(()=>{
            const r = 四界.主控.取();
            r.境界阶 = 8; 四界.角色.回满(r);
            r.气血 = 1; r.蓝量 = 0; r.精力 = 100;
            四界.界面.结算运功若进行中(); 四界.界面.渲染();
            return 1;
        })()`);
        await 切页('修炼');
        await 小睡(250);
        const 休前 = await 求值('(()=>{const r=四界.主控.取(); return {天数:r.天数, 气血:r.气血, 蓝量:r.蓝量, 精力:r.精力};})()');
        await 点选('.修为操作 [data-操作="休息"]', '休息按钮');
        await 小睡(300);
        const 休中 = await 求值(`(()=>{
            const r = 四界.主控.取();
            const b = document.querySelector('.修为操作 [data-操作="休息"]');
            const 提 = (document.getElementById('行动提示') || {}).textContent || '';
            return { 运功中: 四界.主控.运功中(), 种类: 四界.主控.运功种类(), 天数: r.天数,
                     休息禁用: !!(b && b.disabled), 提示: 提, 进度: Math.round(四界.主控.运功进度()*100) };
        })()`);
        步骤('点休息后 0.3s', JSON.stringify(休中));
        if (!休中.运功中) 记录.命中失败.push('点休息后没有进入过程时间（运功中 为假）');
        if (休中.种类 !== '休息') 记录.文本问题.push('休息的种类不对：' + 休中.种类);
        if (休中.天数 !== 休前.天数) 记录.文本问题.push('休息过程中天数已推进（应在 4 秒结束后才推进）');
        if (!休中.休息禁用) 记录.命中失败.push('休息进行中「休息」按钮没有锁死');
        if (!/休息中/.test(休中.提示)) 记录.文本问题.push('休息中没有「休息中… Ns」倒计时：' + 休中.提示);
        await 后图('休息进行中');
        await 截图('14_休息_过程时间');
        await 小睡(4600);
        const 休后 = await 求值(`(()=>{
            const r = 四界.主控.取();
            const 汇总 = 四界.角色.计算属性(r);
            const b = document.querySelector('.修为操作 [data-操作="休息"]');
            return { 天数: r.天数, 气血: r.气血, 蓝量: r.蓝量,
                     血满: Math.abs(r.气血 - 汇总.气血上限) < 0.001, 蓝满: Math.abs(r.蓝量 - 汇总.蓝量上限) < 0.001,
                     运功中: 四界.主控.运功中(), 休息可用: !!(b && !b.disabled),
                     日志: (r.日志 || []).filter(function(l){ return l.indexOf('休息') >= 0; }).slice(0, 2) };
        })()`);
        步骤('休息 5 秒后', JSON.stringify(休后));
        if (休后.天数 <= 休前.天数) 记录.文本问题.push('休息结束后没有推进天数');
        if (!休后.血满 || !休后.蓝满) 记录.文本问题.push('休息结束后气血/蓝量没回满：' + 休后.气血 + ' / ' + 休后.蓝量);
        if (休后.运功中) 记录.文本问题.push('休息结束后仍在运功');
        if (!休后.休息可用) 记录.命中失败.push('休息结束后「休息」按钮仍锁着');
        await 后图('休息结束_回满');
        await 截图('15_休息结束_回满');

        console.log('\n=== 13. v1.9.1 ⑦ 属性区：一个大框 / 两列 / 三段 / 不划线 ===');
        await 切页('背包');
        /* v1.19.0 ⑥：属性大表默认收起，量列宽前先点「属性 ≡」展开（不展开就测不到两列） */
        await 求值(`(()=>{ const b = document.querySelector('#页-背包 [data-操作="属性展开"]'); if (b) b.click(); return 1; })()`);
        await 小睡(300);
        /* 背包页在前面几步被滚过；截图前强制回顶部，否则只拍到属性区最末一行 */
        await 求值('(()=>{ const 滚 = document.getElementById(\'滚动区\'); 滚.scrollTop = 0; return 1; })()');
        await 小睡(1200);
        const 属性区 = await 求值(`(()=>{
            const 板 = document.querySelector('#页-背包 .属性板');
            if (!板) return { 有: false };
            const cs = getComputedStyle(板);
            const 段 = Array.prototype.map.call(板.querySelectorAll('.属性段'), function(e){
                const t = e.querySelector('.属性段名');
                return t ? t.textContent.trim() : '';
            });
            const 行的左 = [];
            const 坏线 = [];
            Array.prototype.forEach.call(板.querySelectorAll('.属性行'), function(e){
                const s = getComputedStyle(e);
                行的左.push(Math.round(e.getBoundingClientRect().left));
                if (parseFloat(s.borderBottomWidth) > 0 || s.borderBottomStyle !== 'none') 坏线.push(s.borderBottomWidth + ' ' + s.borderBottomStyle);
            });
            const 矩形 = 板.getBoundingClientRect();
            const 列左 = 行的左.filter(function(v, i, a){ return a.indexOf(v) === i; });
            return {
                有: true, 列数: cs.columnCount, 段: 段,
                行数: 板.querySelectorAll('.属性行').length,
                坏线: 坏线, 列左: 列左,
                板宽: Math.round(矩形.width), 板底: Math.round(矩形.bottom),
                文本: (板.innerText || '').replace(/ +/g, ' ').trim()
            };
        })()`);
        步骤('属性区', JSON.stringify({ 列数: 属性区.列数, 段: 属性区.段, 行数: 属性区.行数, 列左: 属性区.列左, 板宽: 属性区.板宽 }));
        if (!属性区.有) 记录.命中失败.push('背包页找不到属性大框（.属性板）');
        else {
            if (String(属性区.列数) !== '2') 记录.文本问题.push('属性容器不是两列：column-count=' + 属性区.列数);
            if (属性区.列左.length !== 2) 记录.文本问题.push('属性行没排成两列（落到了 ' + 属性区.列左.length + ' 个不同 x 位置）');
            if (属性区.坏线.length) 记录.文本问题.push('属性行还有下线：' + 属性区.坏线.join('、'));
            if (属性区.行数 !== 20) 记录.文本问题.push('属性行数不是 20：' + 属性区.行数);
            ['基础', '战斗', '修炼'].forEach(function (名) {
                if (属性区.段.indexOf(名) < 0) 记录.文本问题.push('属性区缺「' + 名 + '」段标题');
            });
            if (属性区.文本.indexOf('%') < 0) 记录.文本问题.push('属性区看不到百分号口径：' + 属性区.文本.slice(0, 120));
        }
        await 检查横向溢出('背包页 390×844');
        await 后图('背包_属性两列');
        await 截图('16_背包_属性两列卡片');

        console.log('\n=== 14. v1.9.1 回归：底栏 5 项 / 与正文不相交 / 按钮文案 4s ===');
        const 底栏信 = await 求值(`(()=>{
            const b = document.getElementById('底栏');
            const 项 = Array.prototype.map.call(b.querySelectorAll('[data-页]'), function(e){ return e.dataset.页; });
            return { 项: 项, 项数: 项.length };
        })()`);
        步骤('底栏页项', JSON.stringify(底栏信.项));
        /* v1.14.0：委托页并入任务页，底栏回到 4 项（修练/地图/背包/任务） */
        if (底栏信.项数 !== 4) 记录.文本问题.push('底栏不是 4 项（实为 ' + 底栏信.项数 + '）：' + 底栏信.项.join('/'));
        if (底栏信.项.indexOf('委托') >= 0) 记录.文本问题.push('底栏里仍然有「委托」入口（应已并入任务页）');

        /* 逐个点击底栏项，确认都能切到对应页 */
        for (const 页名 of 底栏信.项) {
            await 求值(`(()=>{
                const b = Array.prototype.filter.call(document.querySelectorAll('#底栏 [data-页]'), function(e){ return e.dataset.页 === '${页名}'; })[0];
                if (b) b.click();
                return 1;
            })()`);
            await 小睡(320);
            const 切 = await 求值(`(()=>({
                当前: 四界.界面.当前页(),
                可见: (function(){ const e = document.getElementById('页-${页名}'); return e ? getComputedStyle(e).display !== 'none' : false; })()
            }))()`);
            步骤('底栏点「' + 页名 + '」', 切.当前 + ' / 页可见 ' + 切.可见);
            if (切.当前 !== 页名) 记录.命中失败.push('底栏点「' + 页名 + '」没切过去（当前 ' + 切.当前 + '）');
            if (!切.可见) 记录.命中失败.push('底栏点「' + 页名 + '」后 #页-' + 页名 + ' 不可见');
        }

        /* 底栏与正文矩形不相交：每页滚到底，最后一行不得跑到底栏下面 */
        const 相交表 = await 求值(`(()=>{
            const 滚 = document.getElementById('滚动区');
            const 底 = document.getElementById('底栏').getBoundingClientRect();
            const 结果 = [];
            ['修炼', '地图', '背包', '任务', '委托', '坊市', '执事堂', '秘境', '炼丹'].forEach(function(名){
                const 页 = document.getElementById('页-' + 名);
                if (!页) return;
                四界.界面.切页(名);
                滚.scrollTop = 滚.scrollHeight;
                let 最低 = 0;
                Array.prototype.forEach.call(页.querySelectorAll('button, .列表项, .项, .分区标题, .属性板, .属性段'), function(e){
                    const r = e.getBoundingClientRect();
                    if (r.height > 0 && r.width > 0) 最低 = Math.max(最低, r.bottom);
                });
                结果.push({ 页: 名, 最低: Math.round(最低), 底栏顶: Math.round(底.top), 相交: 最低 > 底.top + 0.5 });
                /* 量完把滚动位复位到顶部：否则后面切页会恢复到底部，截图只拍到末一行 */
                滚.scrollTop = 0;
            });
            return 结果;
        })()`);
        相交表.forEach(function (行) {
            步骤('底栏与正文（' + 行.页 + '）', '正文底 ' + 行.最低 + ' / 底栏顶 ' + 行.底栏顶);
            if (行.相交) 记录.文本问题.push('「' + 行.页 + '」页最后一行被底栏压住：' + 行.最低 + ' > ' + 行.底栏顶);
        });

        await 切页('修炼');
        await 小睡(200);
        const 按钮文案 = await 求值(`(()=>{
            const 取 = function(k){
                const b = document.querySelector('.修为操作 [data-操作="' + k + '"]');
                return b ? (b.textContent || '') : '';
            };
            return { 打坐: 取('打坐'), 闭关: 取('闭关'), 休息: 取('休息'), 秒: 四界.数据.配置.进度.现实秒 };
        })()`);
        步骤('行动按钮文案', JSON.stringify(按钮文案));
        ['打坐', '闭关', '休息'].forEach(function (k) {
            const 含 = 按钮文案[k].indexOf(按钮文案.秒 + 's') >= 0;
            步骤(k + ' 按钮文案', 按钮文案[k]);
            if (!含) 记录.文本问题.push('「' + k + '」按钮文案里没有「' + 按钮文案.秒 + 's」：' + 按钮文案[k]);
        });

        /* v1.10.0：光在 textContent 里有不算数——必须是「看得见」（副行没被 CSS 藏掉，
         * 且 innerText 能读到），否则就是上一版的状态：写了 4s，玩家一个字看不到。
         */
        const 可见性 = await 求值(`(()=>{
            const 取 = function(k){ return document.querySelector('.修为操作 [data-操作="' + k + '"]'); };
            const 看 = function(k){
                const b = 取(k);
                if (!b) return { 无: true };
                const 副 = b.querySelector('.按钮副');
                return {
                    副显: 副 ? getComputedStyle(副).display : 'none',
                    行高: Math.round(b.getBoundingClientRect().height),
                    可见字: String(b.innerText || '').replace(/\\s+/g, '')
                };
            };
            return { 打坐: 看('打坐'), 闭关: 看('闭关'), 休息: 看('休息') };
        })()`);
        步骤('按钮副行可见性', JSON.stringify(可见性));
        ['打坐', '闭关', '休息'].forEach(function (k) {
            const 项 = 可见性[k] || {};
            if (项.副显 === 'none' || 项.副显 === undefined) {
                记录.文本问题.push('「' + k + '」按钮的副行被隐藏（display=' + 项.副显 + '）——玩家看不到现实秒数');
            }
            const 有秒 = (项.可见字 || '').indexOf('现实' + 按钮文案.秒 + 's') >= 0;
            if (!有秒) 记录.文本问题.push('「' + k + '」按钮 innerText 里读不到「现实 ' + 按钮文案.秒 + 's」：' + 项.可见字);
            if (!(项.行高 > 0)) 记录.文本问题.push('「' + k + '」按钮高度为 0（副行没被布局进去）');
        });

        console.log('\n=== 10. 收藏诊断信息 ===');
        const 页面状态 = await 求值(`(()=>{
            const r = 四界.主控.取();
            return r ? {
                姓名: r.姓名, 境界: 四界.数据.境界.取(r.境界阶).阶名,
                道行: r.道行, 精力: r.精力, 气血: r.气血, 灵石: r.灵石,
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
        console.log('  · 精力 ' + 记录.连点.前.精力 + ' → ' + 记录.连点.后.精力 +
            '（减 ' + (-记录.连点.增.精力) + '，按每次 25 点，最多应结算 ' + 记录.连点.期望最多结算 + ' 次）');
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
