/* ============================================================
 * 数值.js —— 战力 / 四维 / 道行 / 格式化
 * 全部公式来自 数值校准_v1.md、四界_战力曲线.md、敌人表与控制效果表.md
 * ============================================================ */
(function (根) {
    'use strict';
    const 四界 = 根.四界 || (根.四界 = {});
    const 配置 = 四界.数据.配置;

    /* 战力：练气九层 = 100，每个大境界 ×30
     * 阶 1—45（练气—化神）：100 × 30^((阶-9)/9)
     * 阶 46—72（炼虚）：8100万 × 30^((阶-45)/27)
     * 阶 73+（合体—渡劫）：按法则计，暂用上限占位（TODO）
     */
    function 取战力(阶序) {
        const s = Math.max(1, Math.min(153, Math.round(阶序)));
        if (s <= 45) return 100 * Math.pow(30, (s - 9) / 9);
        if (s <= 72) return 8.1e7 * Math.pow(30, (s - 45) / 27);
        return 配置.战力曲线.法则境界战力;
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
    function 格式数值(n) {
        if (n === null || n === undefined || isNaN(n)) return '0';
        const 绝对值 = Math.abs(n);
        if (绝对值 >= 1e8) return (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + '亿';
        if (绝对值 >= 1e4) return (n / 1e4).toFixed(2).replace(/\.?0+$/, '') + '万';
        if (绝对值 >= 100) return Math.round(n).toString();
        if (绝对值 >= 10) return (Math.round(n * 10) / 10).toString();
        return (Math.round(n * 100) / 100).toString();
    }

    /* 一位小数（速度、防御% 用） */
    function 格式小数(n, 位) {
        const p = Math.pow(10, 位 === undefined ? 1 : 位);
        return (Math.round(n * p) / p).toString();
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
        格式小数: 格式小数,
        格式灵石: 格式灵石,
        百分比显示: 百分比显示
    };
})(typeof window !== 'undefined' ? window : globalThis);
