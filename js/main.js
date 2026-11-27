/* ============================================================
 * main.js —— 启动
 * ============================================================ */
(function () {
    'use strict';
    const 四界 = window.四界;

    /* 兜底：任何未捕获的错误都直接显示在页面上，方便调试，
       不要让玩家只看到白屏 */
    function 显示错误(文本) {
        let 条 = document.getElementById('错误条');
        if (!条) {
            条 = document.createElement('div');
            条.id = '错误条';
            条.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:999;' +
                'background:#7a2a22;color:#ffe6e1;padding:8px 12px;font-size:12px;' +
                'font-family:monospace;white-space:pre-wrap;max-height:40vh;overflow:auto';
            document.body.appendChild(条);
        }
        条.textContent = '出错了（把这段发给开发者）：\n' + 文本;
    }
    window.addEventListener('error', function (e) {
        显示错误(e.message + '\n' + (e.filename || '') + ':' + (e.lineno || '') + '\n' + (e.error && e.error.stack || ''));
    });

    function 启动() {
        // 数据自检：缺表就直接报出来，别让玩家看到白屏
        const 必需 = ['五行属性', '装备', '丹药', '材料', '地图', '敌人', '功法', '体质', '事件卡', '人物'];
        const 缺 = 必需.filter(function (k) { return !四界.数据[k]; });
        if (缺.length) {
            显示错误('数据装配失败，缺少：' + 缺.join('、'));
            return;
        }

        try {
            四界.界面.初始化();
        } catch (e) {
            显示错误('界面初始化失败：' + e.message + '\n' + e.stack);
            return;
        }

        const 存档 = 四界.存档.读取();
        if (存档) {
            四界.主控.设(存档);
            四界.界面.显示主界面();
            try { 四界.界面.渲染(); } catch (e) { 显示错误('渲染失败：' + e.message + '\n' + e.stack); }
            // 存档迁移/兼容提示（P0-3）
            const 迁 = 存档.__迁移;
            if (迁 && 迁.警告) {
                四界.界面.提示(迁.警告, { 警告: true, 时长: 6000 });
            } else if (迁 && 迁.从版本 && 迁.从版本 !== 四界.数据.配置.存档版本) {
                四界.界面.提示('存档已从 ' + 迁.从版本 + ' 迁移到 ' + 四界.数据.配置.存档版本 +
                    (迁.补全字段.length ? ('（补全 ' + 迁.补全字段.length + ' 个字段）') : ''), { 时长: 4000 });
            }
        } else {
            四界.界面.显示开局();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', 启动);
    } else {
        启动();
    }
})();
