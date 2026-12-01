/* ============================================================
 * 调试面板.js —— 只在「调试模式」下存在（v1.12.0）
 *
 * 铁律（作者 2026-11-30）：正式版 `配置.调试模式 = false` 时，页面里**根本不存在**
 *   调试按钮和调试面板 —— 不是隐藏、不是 disabled，是整个 DOM 都不插入。
 *   为此面板的 HTML 从 index.html 搬到了本文件的 面板HTML 常量，只在开关为 true 时注入。
 *   自检里有断言盯着这两件事（见 自检.mjs「v1.12.0 调试模式」段）。
 *
 * 能改什么（作者列的清单，一条不少）：
 *   灵石 / 贡献点 / 道行 / 设阶（含 +1 / +9 / 直接突破）/ 加物品（装备·丹药·材料·功法）/
 *   清冷却 / 精力回满 / 心境 / 推时间 / 解锁传送 / 秒杀敌人 / 强制抽事件卡
 * ============================================================ */
(function (根) {
    'use strict';
    const 四界 = 根.四界 || (根.四界 = {});
    const 主控 = 四界.主控;

    function $(id) { return document.getElementById(id); }

    const 面板 = 四界.调试面板 = {};

    /* ---- 开关：配置.调试模式（正式版 false；调试版 true）---- */
    function 开关开() {
        const 配 = 四界.数据 && 四界.数据.配置;
        if (!配) return false;
        return 配.调试模式 === true || (配.调试面板 && 配.调试面板.显示 === true);
    }

    const 面板HTML = function () {
        return '' +
            '<div id="调试面板" class="调试面板 隐藏">' +
            '<div class="调试头">调试面板 <span class="小字">F9 开关</span>' +
            '<button id="调试关闭" class="小按钮">×</button></div>' +
            '<div class="调试体">' +
            '<div class="调试行"><label>灵石</label><input id="调试灵石" type="number" value="100000">' +
            '<button class="小按钮" data-调试="加灵石">加</button></div>' +
            '<div class="调试行"><label>贡献点</label><input id="调试贡献" type="number" value="10000">' +
            '<button class="小按钮" data-调试="加贡献">加</button></div>' +
            '<div class="调试行"><label>道行</label><input id="调试道行" type="number" value="9999">' +
            '<button class="小按钮" data-调试="加道行">加</button></div>' +
            '<div class="调试行"><label>设阶</label><input id="调试境界阶" type="number" value="9">' +
            '<button class="小按钮" data-调试="设阶">设</button>' +
            '<button class="小按钮" data-调试="升阶">+1</button>' +
            '<button class="小按钮" data-调试="升九阶">+9</button>' +
            '<button class="小按钮" data-调试="直接突破">突破</button></div>' +
            '<div class="调试行"><label>心境</label><input id="调试心境" type="number" value="100">' +
            '<button class="小按钮" data-调试="设心境">设</button></div>' +
            '<div class="调试行"><label>状态</label>' +
            '<button class="小按钮" data-调试="回满">回满</button>' +
            '<button class="小按钮" data-调试="精力回满">精力回满</button>' +
            '<button class="小按钮" data-调试="清冷却">清冷却</button></div>' +
            '<div class="调试行"><label>时间</label><input id="调试天数" type="number" value="30">' +
            '<button class="小按钮" data-调试="推时间">推 天</button>' +
            '<button class="小按钮" data-调试="解锁传送">解锁传送</button></div>' +
            '<div class="调试行"><label>加物品</label>' +
            '<select id="调试物类型">' +
            '<option value="装备">装备</option><option value="丹药">丹药</option>' +
            '<option value="材料">材料</option><option value="功法">功法</option></select>' +
            '<select id="调试物编号"></select>' +
            '<input id="调试物数量" type="number" value="1" style="width:52px">' +
            '<button class="小按钮" data-调试="加物品">加</button></div>' +
            '<div class="调试行"><label>事件</label><select id="调试事件卡"></select>' +
            '<button class="小按钮" data-调试="触发事件">强制抽</button></div>' +
            '<div class="调试行"><label>战斗</label><select id="调试敌人"></select>' +
            '<button class="小按钮" data-调试="打木桩">打这场</button>' +
            '<button class="小按钮" data-调试="秒杀">秒杀</button></div>' +
            '<div class="调试行"><label>存档</label>' +
            '<button class="小按钮 危险" data-调试="清空存档">清空存档</button></div>' +
            '<div id="调试输出" class="调试输出 小字"></div>' +
            '</div></div>' +
            '<button id="调试开关" class="调试开关" title="调试面板 (F9)">调试</button>';
    };

    /* 物品清单：类型 → { 列表, 取 } */
    function 物品列表(类型) {
        const 数 = 四界.数据;
        if (类型 === '装备') return (数.装备.清单 || []).map(x => ({ 编号: x.编号, 名: x.名称 }));
        if (类型 === '丹药') return (数.丹药.列表 || []).map(x => ({ 编号: x.编号, 名: x.名称 }));
        if (类型 === '材料') return (数.材料.列表 || []).map(x => ({ 编号: x.编号, 名: x.名称 }));
        if (类型 === '功法') return (数.功法.列表 || []).map(x => ({ 编号: x.编号, 名: x.名称 }));
        return [];
    }

    /** 初始化：返回是否挂载（调试模式 false 时一个节点都不插，返回 false） */
    面板.初始化 = function () {
        if (!开关开()) { 面板.已挂载 = false; return false; }
        try {
            if (document.getElementById && document.getElementById('调试面板')) { 面板.已挂载 = true; return true; }
            if (!document.body) { 面板.已挂载 = false; return false; }
            if (document.body.insertAdjacentHTML) document.body.insertAdjacentHTML('beforeend', 面板HTML());
            else document.body.innerHTML = String(document.body.innerHTML || '') + 面板HTML();
        } catch (e) {
            面板.已挂载 = false;
            return false;
        }

        const 开关 = $('调试开关');
        if (!开关 || !$('调试面板')) { 面板.已挂载 = false; return false; }
        开关.addEventListener('click', 面板.切换);
        if ($('调试关闭')) $('调试关闭').addEventListener('click', 面板.关闭);
        document.addEventListener('keydown', function (e) {
            if (e.key === 'F9') { e.preventDefault(); 面板.切换(); }
        });

        document.querySelector('.调试体').addEventListener('click', function (e) {
            const 钮 = e.target.closest('[data-调试]');
            if (!钮) return;
            执行(钮.dataset.调试);
        });

        const 卡选 = $('调试事件卡');
        if (卡选) {
            卡选.innerHTML = 四界.数据.事件卡.列表.map(function (卡) {
                return '<option value="' + 卡.编号 + '">' + 卡.编号 + ' ' + 卡.标题 + '</option>';
            }).join('');
        }
        const 敌选 = $('调试敌人');
        if (敌选) {
            敌选.innerHTML = 四界.数据.敌人.列表.map(function (e) {
                return '<option value="' + e.编号 + '">' + e.编号 + ' ' + e.名称 + '</option>';
            }).join('');
        }
        const 类选 = $('调试物类型');
        if (类选) 类选.addEventListener('change', 刷新物品下拉);
        刷新物品下拉();
        刷新上限锁();
        面板.已挂载 = true;
        return true;
    };

    function 刷新物品下拉() {
        const 类 = $('调试物类型');
        const 选 = $('调试物编号');
        if (!类 || !选) return;
        选.innerHTML = 物品列表(类.value).map(function (x) {
            return '<option value="' + x.编号 + '">' + x.编号 + ' ' + x.名 + '</option>';
        }).join('');
    }

    面板.切换 = function () {
        const 板 = $('调试面板');
        if (板) 板.classList.toggle('隐藏');
    };
    面板.关闭 = function () { const 板 = $('调试面板'); if (板) 板.classList.add('隐藏'); };

    function 输出(t) {
        const 区 = $('调试输出');
        if (区) 区.textContent = t;
    }

    /* 调试面板也不能突破版本上限（v1.1 需求⑨） */
    function 上限阶() { return 四界.数据.配置.开放最高阶 || 36; }
    function 在上限() { const 我 = 主控.取(); return !!(我 && 我.境界阶 >= 上限阶()); }

    function 设阶(我, 目标) {
        const 上限 = 上限阶();
        const 新 = Math.max(1, Math.min(上限, 目标));
        我.境界阶 = 新;
        我.道行 = 0;
        我.失败累计 = 0;
        四界.角色.回满(我);
        if (新 >= 上限) {
            return { 阶: 新, 封顶: true, 消息: '境界 → ' + 四界.数据.境界.取(新).阶名 + '（' + 主控.上限提示() + '，不能再升）' };
        }
        return { 阶: 新, 封顶: false, 消息: '境界 → ' + 四界.数据.境界.取(新).阶名 };
    }

    function 刷新上限锁() {
        const 封 = 在上限();
        ['升阶', '升九阶', '直接突破'].forEach(function (k) {
            const 钮 = document.querySelector('[data-调试="' + k + '"]');
            if (!钮) return;
            钮.disabled = 封;
            钮.title = 封 ? 主控.上限提示() : '';
        });
    }

    function 数字(id, 缺省) {
        const 元 = $(id);
        const n = 元 ? parseFloat(元.value) : NaN;
        return isFinite(n) ? n : (缺省 || 0);
    }

    function 执行(命令) {
        const 我 = 主控.取();
        if (!我) { 输出('还没开局'); return; }
        const 配 = 四界.数据.配置;
        let 消息 = '';

        if (命令 === '加灵石') {
            我.灵石 += Math.round(数字('调试灵石', 0)); 消息 = '灵石 → ' + 我.灵石;
        } else if (命令 === '加贡献') {
            我.贡献点 += Math.round(数字('调试贡献', 0)); 消息 = '贡献点 → ' + 我.贡献点;
        } else if (命令 === '加道行') {
            我.道行 += Math.round(数字('调试道行', 9999));
                if (四界.主控.封顶道行) 四界.主控.封顶道行(我);
                消息 = '道行 → ' + Math.round(我.道行);
        } else if (命令 === '设阶') {
            消息 = 设阶(我, Math.round(数字('调试境界阶', 我.境界阶))).消息;
        } else if (命令 === '升阶') {
            消息 = 设阶(我, 我.境界阶 + 1).消息;
        } else if (命令 === '升九阶') {
            消息 = 设阶(我, 我.境界阶 + 9).消息;
        } else if (命令 === '直接突破') {
            消息 = 设阶(我, 我.境界阶 + 1).消息;
        } else if (命令 === '设心境') {
            const 上 = (配.心境 && 配.心境.上限) || 100;
            我.心境 = Math.max(0, Math.min(上, Math.round(数字('调试心境', 上))));
            消息 = '心境 → ' + 我.心境;
        } else if (命令 === '回满') {
            四界.角色.回满(我);
            我.精力 = 配.精力.上限;
            我.打坐冷却旬 = 0;
            消息 = '气血/蓝量/精力 回满，调息冷却清零';
        } else if (命令 === '精力回满') {
            我.精力 = 配.精力.上限; 消息 = '精力回满（' + 我.精力 + '）';
        } else if (命令 === '清冷却') {
            我.丹药冷却 = {};
            我.打坐冷却旬 = 0;
            我.事件冷却 = 0;
            消息 = '丹药冷却 / 调息冷却 / 事件冷却 全部清零';
        } else if (命令 === '推时间') {
            const n = Math.max(0, Math.round(数字('调试天数', 30)));
            我.天数 += n;
            我.年龄 = Math.round((我.年龄 || 0) + n / 365);
            消息 = '推 ' + n + ' 天（现在第 ' + 我.天数 + ' 天，' + Math.floor(我.年龄) + ' 岁）';
        } else if (命令 === '解锁传送') {
            const 名们 = (四界.数据.地图.地点 || []).map(function (d) { return d.名; });
            const 去过 = Array.isArray(我.去过) ? 我.去过.slice() : [];
            名们.forEach(function (名) { if (去过.indexOf(名) < 0) 去过.push(名); });
            我.去过 = 去过;
            消息 = '传送解锁：' + 名们.length + ' 个地点全部可去';
        } else if (命令 === '加物品') {
            const 类 = $('调试物类型') ? $('调试物类型').value : '装备';
            const 编号 = $('调试物编号') ? $('调试物编号').value : '';
            const 数 = Math.max(1, Math.round(数字('调试物数量', 1)));
            if (!编号) { 消息 = '没选物品'; }
            else {
                我.背包.push({ 类型: 类, 编号: 编号, 数量: 数 });
                消息 = '物品 +' + 类 + ' ' + 编号 + ' ×' + 数;
                if (类 === '功法' && 我.已学功法.indexOf(编号) < 0) 我.已学功法.push(编号);
            }
        } else if (命令 === '触发事件') {
            const 编号 = $('调试事件卡') ? $('调试事件卡').value : '';
            面板.关闭();
            四界.界面.触发事件(编号);
            消息 = '强制抽事件卡 ' + 编号;
        } else if (命令 === '打木桩') {
            const 编号 = $('调试敌人') ? $('调试敌人').value : '';
            const 数据 = 四界.数据.敌人.取(编号);
            面板.关闭();
            四界.界面.开始战斗([{ 编号: 编号, 数量: 1 }], function (胜利) {
                四界.界面.渲染();
                四界.界面.提示('调试战斗结束：' + (胜利 ? '胜' : '负') + '（对手 ' + (数据 ? 数据.名称 : 编号) + '）');
            });
            消息 = '开始战斗：' + (数据 ? 数据.名称 : 编号);
        } else if (命令 === '秒杀') {
            const r = 四界.界面.调试秒杀 ? 四界.界面.调试秒杀() : { 消息: '界面不支持下秒杀' };
            消息 = r.消息;
        } else if (命令 === '清空存档') {
            const ok = 四界.存档.清除();
            消息 = ok ? '存档已清空（刷新页面重新开局）' : '清空失败（浏览器禁用本地存储）';
        } else {
            消息 = '不认识的调试命令：' + 命令;
        }

        主控.日志('[调试] ' + 消息);
        输出(消息);
        if (四界.界面) 四界.界面.渲染();
        刷新上限锁();
    }

    面板.HTML = 面板HTML;
    面板.刷新上限锁 = 刷新上限锁;
    面板.在上限 = 在上限;
    面板.设阶 = 设阶;
    面板.执行 = 执行;
    面板.开关开 = 开关开;
    面板.已挂载 = false;
})(typeof window !== 'undefined' ? window : globalThis);
