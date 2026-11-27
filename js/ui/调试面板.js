/* ============================================================
 * 调试面板.js —— F9 或点右下角；不参与正常玩法
 * ============================================================ */
(function (根) {
    'use strict';
    const 四界 = 根.四界 || (根.四界 = {});
    const 主控 = 四界.主控;

    function $(id) { return document.getElementById(id); }

    const 面板 = 四界.调试面板 = {};

    面板.初始化 = function () {
        const 开关 = $('调试开关');
        开关.addEventListener('click', 面板.切换);
        $('调试关闭').addEventListener('click', 面板.关闭);
        document.addEventListener('keydown', function (e) {
            if (e.key === 'F9') { e.preventDefault(); 面板.切换(); }
        });

        document.querySelector('.调试体').addEventListener('click', function (e) {
            const 钮 = e.target.closest('[data-调试]');
            if (!钮) return;
            执行(钮.dataset.调试);
        });

        // 事件卡下拉
        const 卡选 = $('调试事件卡');
        卡选.innerHTML = 四界.数据.事件卡.列表.map(function (卡) {
            return '<option value="' + 卡.编号 + '">' + 卡.编号 + ' ' + 卡.标题 + '</option>';
        }).join('');

        const 敌选 = $('调试敌人');
        敌选.innerHTML = 四界.数据.敌人.列表.map(function (e) {
            return '<option value="' + e.编号 + '">' + e.编号 + ' ' + e.名称 + '</option>';
        }).join('');

        // v1.1：初始就把“能改境界”的按钮按上限锁好
        刷新上限锁();
    };

    面板.切换 = function () {
        const 板 = $('调试面板');
        板.classList.toggle('隐藏');
    };
    面板.关闭 = function () { $('调试面板').classList.add('隐藏'); };

    function 输出(t) {
        const 区 = $('调试输出');
        if (区) 区.textContent = t;
    }

    /* v1.1 需求⑨：调试面板也不能突破版本上限。
     * 之前只有“突破”路径拦了，升阶/直接突破能把人直接推到 153 阶表顶（渡劫九层）。
     * 现在所有改境界的按钮都先走这里钳一下；到上限后按钮置灰并提示。
     */
    function 上限阶() { return 四界.数据.配置.开放最高阶 || 36; }
    function 在上限() { const 我 = 主控.取(); return !!(我 && 我.境界阶 >= 上限阶()); }

    /** 把阶序钳到上限；返回实际设到的阶序 */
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

    /** 刷新能改境界的按钮的 disabled 状态 */
    function 刷新上限锁() {
        const 封 = 在上限();
        ['升阶', '升九阶', '直接突破'].forEach(function (k) {
            const 钮 = document.querySelector('[data-调试="' + k + '"]');
            if (!钮) return;
            钮.disabled = 封;
            钮.title = 封 ? 主控.上限提示() : '';
        });
    }

    function 执行(命令) {
        const 我 = 主控.取();
        if (!我) { 输出('还没开局'); return; }
        let 消息 = '';

        if (命令 === '加灵石') {
            const n = parseInt($('调试灵石').value, 10) || 0;
            我.灵石 += n; 消息 = '灵石 +' + n;
        } else if (命令 === '加贡献') {
            const n = parseInt($('调试贡献').value, 10) || 0;
            我.贡献点 += n; 消息 = '贡献点 +' + n;
        } else if (命令 === '升阶') {
            消息 = 设阶(我, 我.境界阶 + 1).消息;
        } else if (命令 === '升九阶') {
            消息 = 设阶(我, 我.境界阶 + 9).消息;
        } else if (命令 === '回满') {
            四界.角色.回满(我);
            我.元气 = 四界.数据.配置.元气.上限;
            我.打坐冷却旬 = 0;
            消息 = '气血/蓝量/元气 回满，调息冷却清零';
        } else if (命令 === '加道行') {
            我.道行 += 9999; 消息 = '道行 +9999';
        } else if (命令 === '直接突破') {
            消息 = 设阶(我, 我.境界阶 + 1).消息;
        } else if (命令 === '触发事件') {
            const 编号 = $('调试事件卡').value;
            面板.关闭();
            四界.界面.触发事件(编号);
            消息 = '触发事件卡 ' + 编号;
        } else if (命令 === '打木桩') {
            const 编号 = $('调试敌人').value;
            const 数据 = 四界.数据.敌人.取(编号);
            面板.关闭();
            四界.界面.开始战斗([{ 编号: 编号, 数量: 1 }], function (胜利) {
                四界.界面.渲染();
                四界.界面.提示('调试战斗结束：' + (胜利 ? '胜' : '负') + '（对手 ' + (数据 ? 数据.名称 : 编号) + '）');
            });
            消息 = '开始战斗：' + (数据 ? 数据.名称 : 编号);
        } else if (命令 === '清空存档') {
            const ok = 四界.存档.清除();
            消息 = ok ? '存档已清空（刷新页面重新开局）' : '清空失败（浏览器禁用本地存储）';
        }

        主控.日志('[调试] ' + 消息);
        输出(消息);
        if (四界.界面) 四界.界面.渲染();
        刷新上限锁();
    }

    面板.刷新上限锁 = 刷新上限锁;
    面板.在上限 = 在上限;
    面板.设阶 = 设阶;
})(typeof window !== 'undefined' ? window : globalThis);
