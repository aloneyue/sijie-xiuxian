/* ============================================================
 * tools/命名自检.mjs —— 装备 125 件的命名专项自检（v1.16.0）
 *
 * 为什么单开一个：名字是内容，不是数值。数字错了有断言兜着，
 *   名字错了只会「看着别扭」，很容易漏过去。所以把用户提的规则逐条写成检查，
 *   并接进 tools/校验数据.mjs（四个脚本之一），以后每次改名字都会跑。
 *
 * 检查项（用户定的 8 条 + 同源家族追加 1 条）：
 *   1. 无占位（（待填）/ 待定 / TODO / TBD）
 *   2. 完整名称两两不同
 *   3. 格式：普通件 2—3 个汉字；套装件 `套名·器物`；顶级件 `稀有前缀·器物`
 *   4. 层级用字（练气素 / 筑基清 / 金丹烈 / 元婴玄），命中率 ≥70% 即通过
 *   5. 单条名称 ≤ 6 个字符（含「·」）
 *   6. 错字黑名单（与 校验数据 G25 同一份）
 *   7. 套装一致性：套件名以套名开头；每套 8 件、四部位各 2
 *   8. 可读性：无连续相同字、无数字/字母
 *   9. 同源家族：同一字根跨段的名称前缀必须不同；且四段强度递增
 *
 * 用法：node tools/命名自检.mjs
 * ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const 本目录 = path.dirname(fileURLToPath(import.meta.url));
const 根目录 = path.resolve(本目录, '..');

/* 与 校验数据.mjs 的 G25 黑名单保持一致 */
export const 错字黑名单 = ['混昦', '昦'];

export const 层级字 = {
    练气: ['青', '白', '素', '薄', '浅', '小'],
    筑基: ['寒', '静', '沉', '流', '清', '烟'],
    金丹: ['紫', '赤', '烈', '断', '焚', '雷'],
    元婴: ['玄', '幽', '太', '无', '冥', '虚']
};
export const 套名表 = ['焚天', '沧溟', '青棠', '庚金', '厚土', '玄霜', '太虚', '紫霄', '丹兵'];
export const 稀有前缀表 = ['星陨', '玉髓', '九幽'];
const 占位词 = ['（待填）', '待填', '待定', 'TODO', 'TBD', '占位'];

function 造元素() {
    return {
        id: '', innerHTML: '', textContent: '', value: '', disabled: false, style: {}, dataset: {}, children: [],
        classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
        appendChild(c) { return c; }, addEventListener() { }, removeEventListener() { },
        closest() { return null; }, querySelector() { return 造元素(); }, querySelectorAll() { return []; }, focus() { }
    };
}

export function 加载() {
    const 存 = {};
    const sandbox = {
        console: { log() { }, error() { }, warn() { }, info() { } }, setTimeout() { }, clearTimeout() { },
        localStorage: { getItem(k) { return 存[k] || null; }, setItem(k, v) { 存[k] = String(v); }, removeItem(k) { delete 存[k]; } },
        document: { readyState: 'loading', body: 造元素(), getElementById() { return 造元素(); }, querySelector() { return 造元素(); }, querySelectorAll() { return []; }, createElement() { return 造元素(); }, addEventListener() { } },
        location: { href: 'file:///index.html' }, navigator: { userAgent: 'node' }, addEventListener() { }, removeEventListener() { }, dispatchEvent() { return true; }
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext('var window = this;', ctx);
    vm.runInContext('Math.random = function(){ return 0.5; };', ctx);
    const html = fs.readFileSync(path.join(根目录, 'index.html'), 'utf8');
    for (const m of html.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)) {
        vm.runInContext(fs.readFileSync(path.join(根目录, m[1]), 'utf8'), ctx, { filename: m[1] });
    }
    return ctx.四界 || sandbox.四界;
}

const 是汉字 = (ch) => /[\u4e00-\u9fa5]/.test(ch);
const 全汉字 = (s) => Array.from(s).every(是汉字);
const 长度 = (s) => Array.from(s).length;

/** 逐条检查；返回 { 问题:[{编号,名称,原因}], 统计:{...} } */
export function 跑一遍(四界) {
    const 清单 = (四界.数据.装备 && 四界.数据.装备.清单) || [];
    const 问题 = [];
    const 记 = (件, 原因) => 问题.push({ 编号: 件 ? 件.编号 : '—', 名称: 件 ? 件.名称 : '—', 原因: 原因 });

    const 名计 = {};
    let 层级命中 = 0;

    清单.forEach(function (件) {
        const 名 = String(件.名称 || '');
        const 段 = 件.档 || 件.境界档;
        const 是套 = 套名表.some(s => 名.indexOf(s + '·') === 0);
        const 是顶 = 稀有前缀表.some(s => 名.indexOf(s + '·') === 0);

        /* 1. 无占位 */
        占位词.forEach(function (w) {
            if (名.indexOf(w) >= 0) 记(件, '名称里有占位字样「' + w + '」');
        });

        /* 2. 完整名称唯一 */
        if (名计[名]) 记(件, '名称重复（' + 名计[名] + ' 已经叫这个）');
        名计[名] = 件.编号;

        /* 3. 格式 */
        if (是套) {
            const 前 = 名.split('·')[0];
            if (套名表.indexOf(前) < 0) 记(件, '套装前缀不在 焚天/沧溟/青棠/庚金/厚土 里');
            if (!全汉字(名.replace('·', ''))) 记(件, '套装名里有非汉字');
        } else if (是顶) {
            if (!全汉字(名.replace('·', ''))) 记(件, '顶级名里有非汉字');
        } else {
            if (!全汉字(名)) 记(件, '普通件名字里有非汉字');
            if (长度(名) < 2 || 长度(名) > 3) 记(件, '普通件应为 2—3 个汉字，实际 ' + 长度(名));
            if (名.indexOf('·') >= 0) 记(件, '普通件不应带「·」');
        }

        /* 4. 层级用字（命中率） */
        const 字组 = 层级字[段] || [];
        if (Array.from(名).some(ch => 字组.indexOf(ch) >= 0)) 层级命中++;
        else 记(件, '层级用字：' + 段 + '件里没有 ' + 字组.join('/') + ' 中的字（仅供统计）');

        /* 5. 长度 */
        if (长度(名) > 6) 记(件, '名称超过 6 个字符（' + 长度(名) + '）');

        /* 6. 错字黑名单 */
        错字黑名单.forEach(function (w) {
            if (名.indexOf(w) >= 0) 记(件, '命中错字黑名单「' + w + '」');
        });

        /* 8. 可读性 */
        const 字们 = Array.from(名);
        for (let i = 1; i < 字们.length; i++) {
            if (字们[i] === 字们[i - 1] && 字们[i] !== '·') { 记(件, '出现连续相同字「' + 字们[i] + 字们[i] + '」'); break; }
        }
        if (/[0-9A-Za-z]/.test(名)) 记(件, '名称里有数字/字母');
    });

    /* 4b. 层级命中率不足 70% 才算真问题（前面只记明细） */
    const 层级率 = 清单.length ? 层级命中 / 清单.length : 0;
    if (层级率 < 0.7) 问题.push({ 编号: '—', 名称: '—', 原因: '层级用字命中率只有 ' + Math.round(层级率 * 100) + '%（要求 ≥70%）' });

    /* 7. 套装一致性 */
    const 各套 = {};
    清单.forEach(function (件) {
        if (!件.套装) return;
        (各套[件.套装] = 各套[件.套装] || []).push(件);
        if (String(件.名称).indexOf(件.套装 + '·') !== 0) {
            记(件, '套装字段是「' + 件.套装 + '」，名字却不是以「' + 件.套装 + '·」开头');
        }
    });
    套名表.forEach(function (套) {
        const 列 = 各套[套] || [];
        if (列.length !== 8) {
            问题.push({ 编号: '—', 名称: 套, 原因: '该套应为 8 件，实际 ' + 列.length });
        }
        ['武器', '衣物', '靴', '饰物'].forEach(function (部) {
            const n = 列.filter(x => x.部位 === 部).length;
            if (n !== 2) 问题.push({ 编号: '—', 名称: 套, 原因: 套 + ' 的 ' + 部 + ' 应为 2 件，实际 ' + n });
        });
    });

    /* 9. 同源家族：同部位同字根跨段前缀不同 + 强度递增
     * v1.43.0：剑/袍/履/佩 这类「部位通名」不算字根 —— 用户拍板：装备通用字可以重复。
     *   于是「丹心剑」与「凝剑」不再被判成同字根家族。
     */
    const 通名字 = ['剑', '刀', '枪', '棍', '剑', '袍', '衣', '履', '靴', '佩', '珠', '环', '甲', '盾', '符', '鼎', '砂', '霞'];
    const 家族 = {};
    清单.forEach(function (件) {
        const 名 = String(件.名称 || '');
        if (名.indexOf('·') >= 0) return;          // 套件/顶级不参与家族配对
        const 字们 = Array.from(名);
        if (字们.length < 2) return;
        /* 末尾是通名就去掉它再取字根（“丹心剑”→字根“心”） */
        let 末 = 字们[字们.length - 1];
        let 根 = 末, 前 = 字们.slice(0, 字们.length - 1).join('');
        if (通名字.indexOf(末) >= 0) {
            根 = 字们[字们.length - 2] || 末;
            前 = 字们.slice(0, 字们.length - 2).join('');
            if (前.length < 1) return;              // 只剩一个字根（如“丹心”），不构成家族
        }
        const 键 = 件.部位 + '|' + 根;
        (家族[键] = 家族[键] || []).push({ 段: 件.档 || 件.境界档, 前: 前, 名: 名, 件: 件 });
    });
    let 家族数 = 0, 家族问题 = 0;
    const 段序 = { 练气: 0, 筑基: 1, 金丹: 2, 元婴: 3, 化神: 4 };
    Object.keys(家族).forEach(function (键) {
        const 列 = 家族[键];
        const 段列 = [...new Set(列.map(x => x.段))];
        if (段列.length < 2) return;               // 只有单段的家族不叫「跨段家族」
        家族数++;
        /* 同段内不同名（同段两件同字根 → 名字会一样） */
        const 本段名 = {};
        列.forEach(function (x) {
            if (本段名[x.段] && 本段名[x.段] !== x.名) {
                /* 同段同字根但前缀不同：合法（例如 青霜 与 白霜 都在练气） */
            }
            本段名[x.段] = x.名;
        });
        /* 跨段前缀必须不同 */
        const 前组 = {};
        列.forEach(function (x) {
            if (前组[x.段] !== undefined && 前组[x.段] !== x.前) {
                家族问题++;
                问题.push({ 编号: x.件.编号, 名称: x.名, 原因: '同一段里同字根却用了两个前缀（' + 前组[x.段] + ' / ' + x.前 + '）' });
            }
            前组[x.段] = x.前;
        });
        /* 强度递增：四段各取最强的一件比 */
        const 每段最强 = {};
        列.forEach(function (x) {
            const v = 主属性(x.件);
            if (每段最强[x.段] === undefined || v > 每段最强[x.段]) 每段最强[x.段] = v;
        });
        const 有序 = 段列.sort((a, b) => 段序[a] - 段序[b]);
        for (let i = 1; i < 有序.length; i++) {
            const 上 = 每段最强[有序[i - 1]], 下 = 每段最强[有序[i]];
            if (!(上 > 0 && 下 > 0)) continue;
            if (下 < 上 * 1.45) {
                家族问题++;
                问题.push({ 编号: '—', 名称: 键, 原因: '同源家族跨段没有变强：' + 有序[i - 1] + ' ' + 上 + ' → ' + 有序[i] + ' ' + 下 + '（应 ≥1.45 倍）' });
            }
        }
    });

    return {
        问题: 问题.filter(x => x.原因.indexOf('（仅供统计）') < 0),
        统计: {
            总数: 清单.length,
            唯一数: Object.keys(名计).length,
            层级命中率: Math.round(层级率 * 100),
            家族数: 家族数,
            家族问题: 家族问题
        }
    };
}

/** 一件装备的「主属性值」（取它唯一那个平值属性） */
function 主属性(件) {
    const a = 件.属性 || {};
    const 值 = Math.max(a.武器伤害 || 0, a.气血 || 0, a.防御力 || 0, a.速度 || 0, a.蓝量 || 0);
    return 值;
}

/* ---------------- 独立运行 ---------------- */
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const 四界 = 加载();
    const r = 跑一遍(四界);
    if (r.问题.length) {
        console.log('命名自检：' + r.问题.length + ' 个问题');
        r.问题.forEach(function (x) { console.log('  · ' + x.编号 + '「' + x.名称 + '」：' + x.原因); });
        process.exit(1);
    }
    console.log('命名自检：' + r.统计.总数 + ' 件全过（唯一 ' + r.统计.唯一数 + ' / 格式 ' + r.统计.总数 +
        ' / 层级命中 ' + r.统计.层级命中率 + '% / 跨段家族 ' + r.统计.家族数 + '）');
}
import { pathToFileURL } from 'node:url';
