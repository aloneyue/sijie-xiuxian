/* ============================================================
 * 数值.js —— 战力 / 四维 / 道行 / 格式化
 * 全部公式来自 数值校准_v1.md、四界_战力曲线.md、敌人表与控制效果表.md
 * ============================================================ */
(function (根) {
    'use strict';
    const 四界 = 根.四界 || (根.四界 = {});
    const 配置 = 四界.数据.配置;

    /* 战力：练气九层 = 100，每个大境界 ×30，全程同一条公式
     *   战力 = 100 × 30^((阶−9)/9)
     * 之前 73 阶以后写死 2.43e9（占位），导致 81 阶数值完全相同（P1-14）；
     * 现在真实外推，阶 73 以上由 UI 拦死（配置.开放最高阶）。
     */
    function 取战力(阶序) {
        const s = Math.max(1, Math.min(153, Math.round(阶序)));
        return 100 * Math.pow(30, (s - 9) / 9);
    }

    function 取四维(阶序) {
        const s = Math.max(1, Math.min(153, Math.round(阶序)));
        const 战力 = 取战力(s);
        const 四 = 配置.四维;
        // 防御% = 70 × 阶 / (阶 + 60)，公式算出的是百分点，要 /100 换成小数再比封顶
        const 防御百分点 = (四.防御百分比.分子 * s) / (s + 四.防御百分比.分母偏移);
        const 防御百分比 = Math.min(防御百分点 / 100, 四.防御百分比.封顶);
        return {
            阶序: s,
            战力: 战力,
            气血上限: 四.血量系数 * 战力,
            蓝量上限: 四.蓝量系数 * 战力,
            防御力: 四.防御力系数 * 战力,
            防御百分比: 防御百分比,
            速度: 四.速度.基数 + 四.速度.系数 * Math.sqrt(s - 1)
        };
    }

    /* 由战力反推阶序（敌人表要用） */
    function 战力转阶序(战力) {
        if (战力 <= 0) return 1;
        const 值 = 1 + Math.log(战力 / 4.9) / Math.log(1.4592);
        return Math.max(1, Math.min(153, 值));
    }

    /* 本阶突破所需道行 */
    function 道行需求(阶序) {
        const d = 配置.道行需求;
        return Math.round(d.基数 * Math.pow(Math.max(1, 阶序), d.指数));
    }

    /* 数值显示：万 / 亿 */
    /* 数值显示：一律取整（v1.4.2）
     * 为什么：之前 <10 会保留 2 位小数（气血 9.73 / 9.73），
     * 一个修仙页面上出现两位小数很跳，且各处的精度口径不一致。
     * 现在统一：<1万 → 整数；≥1万 → 万；≥1亿 → 亿（内部数值不变，只是显示）。
     * 需要小数的（速度/百分比）走 格式小数 / 百分比显示。
     */
    function 格式数值(n) {
        if (n === null || n === undefined || isNaN(n)) return '0';
        const 绝对值 = Math.abs(n);
        if (绝对值 >= 1e8) return (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + '亿';
        if (绝对值 >= 1e4) return (n / 1e4).toFixed(2).replace(/\.?0+$/, '') + '万';
        return Math.round(n).toString();
    }

    /* 一位小数（速度、防御% 用） */
    function 格式小数(n, 位) {
        const p = Math.pow(10, 位 === undefined ? 1 : 位);
        return (Math.round(n * p) / p).toString();
    }

    /* 年数（寿元 / 折寿 / 扣寿）：保留 1 位小数，整数不带 .0
     * 为什么单开一个：v1.4.2 的「一万以下一律取整」会把强行突破的 0.5 年显示成 1 年，
     * 和实扣对不上；年数这类量级小又要看小数的，走这里。 */
    function 格式年(n) {
        const 值 = Number(n);
        if (!isFinite(值)) return '0';
        const r = Math.round(值 * 10) / 10;
        return Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(1);
    }

    /* 灵石显示：满 1000 自动进位成中品 */
    function 格式灵石(下品) {
        const 值 = Math.max(0, Math.round(下品));
        const 中 = Math.floor(值 / 1000);
        const 下 = 值 % 1000;
        if (中 > 0) return 下 > 0 ? (中 + ' 中品 ' + 下 + ' 下品') : (中 + ' 中品');
        return 下 + ' 下品';
    }

    function 百分比显示(n, 位) {
        return 格式小数(n * 100, 位 === undefined ? 1 : 位) + '%';
    }

    四界.数值 = {
        取战力: 取战力,
        取四维: 取四维,
        战力转阶序: 战力转阶序,
        道行需求: 道行需求,
        格式数值: 格式数值,
        格式年: 格式年,
        格式小数: 格式小数,
        格式灵石: 格式灵石,
        百分比显示: 百分比显示
    };
})(typeof window !== 'undefined' ? window : globalThis);
