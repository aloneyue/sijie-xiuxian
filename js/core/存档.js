/* ============================================================
 * 存档.js —— localStorage 单槽存档，带版本号
 * ============================================================ */
(function (根) {
    'use strict';
    const 四界 = 根.四界 || (根.四界 = {});
    const 配置 = 四界.数据.配置;
    const 键 = 配置.存档键;

    function 有存储() {
        try { return typeof localStorage !== 'undefined' && localStorage !== null; } catch (e) { return false; }
    }

    function 保存(角色) {
        if (!有存储()) return { 成功: false, 原因: '浏览器不允许本地存储（file:// 下部分浏览器会禁用）' };
        try {
            角色.版本 = 配置.存档版本;
            角色.保存时间 = new Date().toISOString();
            localStorage.setItem(键, JSON.stringify(角色));
            return { 成功: true };
        } catch (e) {
            return { 成功: false, 原因: '写入失败：' + e.message };
        }
    }

    function 读取() {
        if (!有存储()) return null;
        try {
            const 文本 = localStorage.getItem(键);
            if (!文本) return null;
            const 角色 = JSON.parse(文本);
            if (!角色 || !角色.姓名) return null;
            return 角色;
        } catch (e) {
            return null;
        }
    }

    function 有存档() { return !!读取(); }

    function 清除() {
        if (!有存储()) return false;
        try { localStorage.removeItem(键); return true; } catch (e) { return false; }
    }

    四界.存档 = {
        保存: 保存,
        读取: 读取,
        有存档: 有存档,
        清除: 清除,
        键: 键
    };
})(typeof window !== 'undefined' ? window : globalThis);
