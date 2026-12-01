/* ============================================================
 * tools/体检.mjs —— 全量数据体检（只读）
 * 用法：node tools/体检.mjs
 * 不是校验（不断言对错），是把数据摊开看，供决定下一版改什么。
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const 根目录 = path.resolve(本目录, '..');

function 造元素() {
    return {
        id: '', innerHTML: '', textContent: '', value: '', disabled: false,
        style: {}, dataset: {}, children: [],
        classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
        appendChild(c) { return c; }, addEventListener() { }, removeEventListener() { },
        closest() { return null; }, querySelector() { return 造元素(); }, querySelectorAll() { return []; },
        focus() { }
    };
}
const 存 = {};
const sandbox = {
    console: { log() { }, error() { }, warn() { }, info() { } },
    setTimeout() { }, clearTimeout() { },
    localStorage: { getItem(k) { return 存[k] || null; }, setItem(k, v) { 存[k] = String(v); }, removeItem(k) { delete 存[k]; } },
    document: {
        readyState: 'loading', body: 造元素(),
        getElementById() { return 造元素(); }, querySelector() { return 造元素(); },
        querySelectorAll() { return []; }, createElement() { return 造元素(); }, addEventListener() { }
    },
    location: { href: 'file:///index.html' },
    navigator: { userAgent: 'node' },
    addEventListener() { }, removeEventListener() { }, dispatchEvent() { return true; }
};
const ctx = vm.createContext(sandbox);
vm.runInContext('var window = this;', ctx);
const html = fs.readFileSync(path.join(根目录, 'index.html'), 'utf8');
for (const m of html.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)) {
    try { vm.runInContext(fs.readFileSync(path.join(根目录, m[1]), 'utf8'), ctx, { filename: m[1] }); }
    catch (e) { console.log('加载失败 ' + m[1] + '：' + e.message); }
}
const D = ctx.四界.数据;
const 头 = (s) => console.log('\n' + '='.repeat(58) + '\n' + s + '\n' + '='.repeat(58));

/* 一、境界跨度 */
头('一、境界跨度（打坐天数 / 寿元）');
{
    const 定 = D.配置.打坐.跨度 || {};
    const 寿 = D.配置.寿元分档 || {};
    const 行 = Object.keys(定).map(境 => {
        const 跨 = 定[境];
        const 寿列 = 寿[境] || [];
        return { 境界: 境, 打坐下限: 跨[0], 上限: 跨[1], 寿元: 寿列.length ? (寿列[0] + '—' + 寿列[寿列.length - 1]) : '—' };
    });
    console.table(行);
    const 名 = Object.keys(定);
    for (let i = 1; i < 名.length; i++) {
        if (定[名[i]][0] < 定[名[i - 1]][1]) console.log('❗ ' + 名[i - 1] + ' 上限 ' + 定[名[i - 1]][1] + ' → ' + 名[i] + ' 下限 ' + 定[名[i]][0] + '（没拉长）');
    }
}

/* 二、装备梯度 */
头('二、装备（每段件数 / 主属性均值 / 跨段倍率）');
{
    const 列 = D.装备.清单 || [];
    const 段 = {};
    列.forEach(x => {
        const 档 = x.档 || x.境界档;
        const 属 = x.属性 || {};
        const 主 = (属.武器伤害 || 0) + (属.防御力 || 0) + (属.气血 || 0) * 0.15 + (属.蓝量 || 0) * 0.1;
        段[档] = 段[档] || { 件: 0, 和: 0, 品质: {} };
        段[档].件++; 段[档].和 += 主;
        段[档].品质[x.品质] = (段[档].品质[x.品质] || 0) + 1;
    });
    let 上一 = 0;
    const 行 = Object.keys(段).map(档 => {
        const 均 = 段[档].和 / 段[档].件;
        const r = { 档, 件数: 段[档].件, 主属均值: Math.round(均), 跨段倍率: 上一 ? (均 / 上一).toFixed(2) : '—', 品质: JSON.stringify(段[档].品质) };
        上一 = 均;
        return r;
    });
    console.table(行);
}

/* 三、功法 */
头('三、功法（阶 / 属性 / 加成类型）');
{
    const 列 = D.功法.列表 || [];
    const 阶 = {}, 属 = {}, 类型 = {}, 组合 = {};
    列.forEach(g => {
        阶[g.阶] = (阶[g.阶] || 0) + 1;
        属[g.属性] = (属[g.属性] || 0) + 1;
        (g.加成 || []).forEach(b => { 类型[b.类型] = (类型[b.类型] || 0) + 1; });
        const k = (g.加成 || []).map(b => b.类型).sort().join('+') || (g.招式 ? '招式' : '空');
        组合[k] = (组合[k] || 0) + 1;
    });
    console.log('总数 ' + 列.length + '｜阶：' + JSON.stringify(阶));
    console.log('属性：' + JSON.stringify(属));
    console.log('加成类型：' + JSON.stringify(类型));
    const 排 = Object.entries(组合).sort((a, b) => b[1] - a[1]);
    console.log('最常见组合：' + 排.slice(0, 3).map(x => x[0] + ' ×' + x[1]).join('　'));
}

/* 四、材料 */
头('四、材料使用率');
{
    const 材 = D.材料.列表 || [];
    const 用到 = {};
    const 记 = (id) => { if (id) 用到[id] = (用到[id] || 0) + 1; };
    ((D.炼丹配方 && D.炼丹配方.列表) || []).forEach(f => (f.材料 || []).forEach(m => 记(m.编号 || m[0])));
    ((D.配置.锻造 && D.配置.锻造.配方) || []).forEach(f => (f.材料 || []).forEach(m => 记(m[0] || m.编号)));
    (D.地图.地点 || []).forEach(d => (d.产出 || []).forEach(m => 记(m)));
    const 孤儿 = 材.filter(m => !用到[m.编号] && !用到[m.名称]);
    console.log('材料 ' + 材.length + ' 种｜被引用 ' + (材.length - 孤儿.length) + '｜孤儿 ' + 孤儿.length);
    if (孤儿.length) console.log('孤儿：' + 孤儿.map(m => m.名称).join('、'));
}

/* 五、地点 */
头('五、地点');
{
    const 列 = D.地图.地点 || [];
    const 区 = {}, 型 = {};
    let 无产出 = 0;
    列.forEach(d => {
        区[d.区域] = (区[d.区域] || 0) + 1;
        型[d.类型] = (型[d.类型] || 0) + 1;
        if (!(d.产出 && d.产出.length)) 无产出++;
    });
    console.log('地点 ' + 列.length + '｜区域：' + JSON.stringify(区) + '｜类型：' + JSON.stringify(型) + '｜无产出：' + 无产出);
    console.log('无产出地点：' + 列.filter(d => !(d.产出 && d.产出.length)).map(d => d.名).join('、'));
}

/* 六、敌人 */
头('六、敌人');
{
    const 列 = D.敌人.列表 || [];
    const 特 = {};
    let 无 = 0;
    列.forEach(e => {
        if (!(e.特性 && e.特性.length)) 无++;
        else e.特性.forEach(t => { const k = t.类型 || t; 特[k] = (特[k] || 0) + 1; });
    });
    console.log('敌人 ' + 列.length + '｜无特性 ' + 无 + '｜特性种类 ' + Object.keys(特).length);
    console.log('无特性敌人：' + 列.filter(e => !(e.特性 && e.特性.length)).map(e => e.名称 || e.名).join('、'));
    console.log('特性：' + JSON.stringify(特));
}

/* 七、事件卡 */
头('七、事件卡');
{
    const 列 = D.事件卡.列表 || [];
    const 类 = {};
    let 无 = 0, 单 = 0;
    列.forEach(c => {
        类[c.类型 || '普通'] = (类[c.类型 || '普通'] || 0) + 1;
        const n = (c.选项 || []).length;
        if (!n) 无++; else if (n === 1) 单++;
    });
    console.log('事件 ' + 列.length + '｜类型：' + JSON.stringify(类));
    console.log('无选项 ' + 无 + '｜单选项 ' + 单 + '（单选项 = 没得选）');
}

/* 八、经济 */
头('八、经济粗算');
{
    const 委托 = D.人物.委托 || [];
    const 平 = Math.round(委托.reduce((a, c) => a + (c.灵石 || c.灵石奖励 || 0), 0) / Math.max(1, 委托.length));
    console.log('委托 ' + 委托.length + ' 条｜平均灵石 ' + 平);
    const 价 = (D.装备.清单 || []).map(x => x.价格 || 0).filter(x => x > 0).sort((a, b) => a - b);
    if (价.length) console.log('装备价 低 ' + 价[0] + '｜中 ' + 价[Math.floor(价.length / 2)] + '｜高 ' + 价[价.length - 1]);
    const 丹 = D.丹药.列表 || [];
    console.log('丹药 ' + 丹.length + ' 种｜炼丹配方 ' + ((D.炼丹配方 && D.炼丹配方.列表 || []).length));
}

console.log('\n体检完成。');
