/* ============================================================
 * 界面.js —— 所有 DOM 渲染与交互
 * ============================================================ */
(function (根) {
    'use strict';
    const 四界 = 根.四界 || (根.四界 = {});
    const 数值 = 四界.数值;
    const 主控 = 四界.主控;
    const 界面 = 四界.界面 = {};

    let 当前页 = '修炼';
    let 灵根初点 = null;      // v1.6.4：掷出来的初始灵根点数 {火:n,…}
    let 灵根自由 = {};        // v1.6.4：40 点自由分配
    let 灵根重掷剩 = 3;
    let 灵根选择 = ['火', '水', '木', '金', '土'];   // v1.6.5：玩家自选几根灵根
    let 装备筛选 = '全部';   // v1.8.4：背包部位标签页
    let 预览体质 = null;      // v1.6.5：刷体质的结果（开始修行时直接用）
    let 已刷次数 = 0;         // v1.6.5：刷了几次
    let 最好体质 = null;      // v1.6.5：刷到过的最好档位
    let 刷历史 = [];          // v1.6.5：近 10 次刷体质记录 [{次, 体质}]
    let 一页模式 = true;      // v1.6.5：默认一页（道号/资质/灵根/体质同屏）
    let 资质 = null;
    let 资质方式 = '';      // '' | '掷' | '随机'（两个按钮互斥）
    let 重掷剩 = 5;         // 「掷资质」首掷之后还能重掷几次（不写存档，只管开局）
    let 开局步 = 1;
    let 战斗状态 = null;
    let 战斗回调 = null;
    let 战前已用药 = {};
    let 待抉择 = null;

    function $(id) { return document.getElementById(id); }
    function 转义(s) {
        return String(s === undefined || s === null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    /* v1.21.0 · 名字改造（只改显示，不动任何内部键名）
     * 气血→精血、蓝量→真元、防御→护体、攻击力→攻伐、速度→身法、减伤→卸力
     * 做法：在「已经拼好的 HTML / 文案」上做逐词替换，这样几百处硬编码文案
     * 都能一次生效，而且碰不到 数据里的 属性: { 气血: … } 这种键名。
     */
    const 改名表 = [
        [/防御力/g, '护体'],
        [/防御/g, '护体'],
        [/攻击力/g, '攻伐'],
        [/气血/g, '精血'],
        [/蓝量/g, '真元'],
        [/减伤/g, '卸力'],
        [/速度/g, '身法']
    ];
    function 改名(s) {
        let t = String(s === undefined || s === null ? '' : s);
        for (let i = 0; i < 改名表.length; i++) t = t.replace(改名表[i][0], 改名表[i][1]);
        return t;
    }

    /* ==================================================
     * 初始化
     * ================================================== */
    界面.初始化 = function () {
        /* ============ 开局：三步向导（v1.2） ============
         * 为什么改成三步：以前一屏塞了“道号 + 五行 + 资质 + 开始”，手机上全是字；
         * 拆成同一页内的三个隐藏/显示块（不是三条路由），每步只做一件事，一屏放得下。
         */

        // ---- 第 1 步：道号 + 3 个建议名（可换一批） ----
        const 建议框 = $('建议名');
        掷建议名();
        $('姓名输入').addEventListener('input', 刷新步按钮);

        // ---- 第 2 步：资质（两种方式互斥；不展示任何概率/条件） ----
        $('步1下一步').addEventListener('click', function () { 跳步(2); });
        $('步2上一步').addEventListener('click', function () { 跳步(1); });
        $('步2下一步').addEventListener('click', function () { 跳步(3); });
        $('步3上一步').addEventListener('click', function () { 跳步(2); });

        // ---- 第 3 步：灵根（五根各自掷点 + 40 点自由分配） ----
        $('掷灵根').addEventListener('click', function () { 掷灵根开局(true); });
        $('刷体质').addEventListener('click', 刷体质);
        $('全随机刷').addEventListener('click', 全随机刷);
        渲染灵根选择();
        // 自定义资质（v1.6.5）：直接填 0—100，按「用这个」落定
        $('确定资质').addEventListener('click', function () {
            const 输 = $('自定义资质');
            const 值 = parseInt((输 && 输.value) || '', 10);
            if (isNaN(值) || 值 < 0 || 值 > 100) {
                $('开局提示').textContent = '资质要填 0—100 的整数';
                return;
            }
            资质方式 = '自定义';
            重掷剩 = 5;
            资质 = 值;
            资质变了();
        });
        渲染灵根();

        // ---- 第 2 步：资质（两种方式互斥；不展示任何概率/条件） ----
        $('掷资质').addEventListener('click', function () {
            if (资质方式 !== '掷') { 资质方式 = '掷'; 重掷剩 = 5; }
            else if (重掷剩 <= 0) return;
            else 重掷剩--;
            资质 = Math.floor(Math.random() * 101);
            资质变了();
        });
        $('随机资质').addEventListener('click', function () {
            资质方式 = '随机';
            重掷剩 = 5;
            资质 = 四界.角色.掷总资质();
            资质变了();
        });

        $('开局按钮').addEventListener('click', function () {
            const 名 = ($('姓名输入').value || '').trim() || '无名';
            主控.新游戏(名, 灵根总值(), 资质, 已刷次数 ? 预览体质 : undefined);
            /* v1.29.0：命格写进角色 */
            const 我 = 主控.取();
            if (我) { 我.命格 = 已选命格; 四界.角色.回满(我); if (初始灵石加成) { 我.灵石 = (我.灵石 || 0) + 初始灵石加成; 初始灵石加成 = 0; } }
            界面.显示主界面();
            界面.渲染();
        });

        /* v1.5.0：开局也能读任一槽（在面板里点「读取」） */
        $('读档按钮').addEventListener('click', function () {
            if (!四界.存档.有存档()) { $('开局提示').textContent = '四个槽都是空的'; return; }
            打开存档面板();
        });

        /* v1.4：☰ 抽屉导航 */
        const 抽屉项名单 = ['坊市', '执事堂', '秘境', '炼丹', '图鉴'];
        const 抽屉图标 = { 坊市: '🏪', 执事堂: '📜', 秘境: '🗝', 炼丹: '⚗', 图鉴: '📖' };
        const 列表 = $('抽屉列表');
        if (列表) {
            列表.innerHTML = '';
            抽屉项名单.forEach(function (名, i) {
                const 项 = document.createElement('button');
                项.className = '抽屉项';
                项.type = 'button';
                项.dataset.页 = 名;
                项.innerHTML = '<span class="抽屉图标">' + (抽屉图标[名] || '●') + '</span><span class="抽屉文字">' + 名 + '</span>';
                项.addEventListener('click', function () {
                    切换页(名);
                    关抽屉();
                });
                列表.appendChild(项);
            });
        }
        $('菜单按钮').addEventListener('click', 切换抽屉);
        /* v1.7.7：底部导航 */
        const 底栏 = $('底栏');
        if (底栏 && 底栏.addEventListener) {
            底栏.addEventListener('click', function (e) {
                const 钮 = e.target && e.target.closest ? e.target.closest('.底栏项') : null;
                if (钮 && 钮.dataset && 钮.dataset.页) 切换页(钮.dataset.页);
            });
        }
        $('抽屉遮罩').addEventListener('click', 关抽屉);
        if (typeof document !== 'undefined' && document.addEventListener) {
            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && 抽屉开着()) 关抽屉();
            });
        }
        /* v1.5.0：抽屉里「存档」「读档」都进 4 槽面板（面板里存/读/删都在一处） */
        $('抽屉存档').addEventListener('click', function () {
            关抽屉();
            打开存档面板();
        });
        $('抽屉读档').addEventListener('click', function () {
            关抽屉();
            打开存档面板();
        });
        $('抽屉关于').addEventListener('click', function () {
            关抽屉();
            关于弹窗();
        });
        /* v1.6.4：重开一局（不动存档槽，只放弃当前这一世） */
        $('抽屉重开').addEventListener('click', function () {
            关抽屉();
            重开确认();
        });

        /* v1.7.3：主线推进按钮（修炼页卡片） */
        const 内容容器 = $('内容区');
        if (内容容器 && 内容容器.addEventListener) {
            内容容器.addEventListener('click', function (e) {
                const 跳 = (e.target && e.target.closest) ? e.target.closest('[data-页]') : null;
                if (跳) { 界面.切页(跳.dataset.页); return; }
                const 刷 = (e.target && e.target.closest) ? e.target.closest('[data-操作="刷新委托"]') : null;
                if (刷) {
                    const r = 主控.刷新委托(true);
                    界面.提示(r.消息, { 警告: !r.成功 });
                    界面.渲染();
                    return;
                }
                const 看支 = (e.target && e.target.closest) ? e.target.closest('[data-操作="看支线"]') : null;
                if (看支) {
                    const 名 = 看支.dataset.名;
                    const s = (四界.数据.配置.支线 || []).filter(function (x) { return x.名称 === 名; })[0];
                    if (s) {
                        const 已 = (主控.取().标记 || []).indexOf(s.触发标记) >= 0;
                        打开弹窗(名, '<div class="卡正文">' + 转义(已 ? s.说明 : '（尚未遇到）') + '</div>' +
                            '<div class="列表项"><div class="项说">触发：' + 转义(s.触发标记) + '</div>' +
                            '<div class="项说">完成：' + 转义(s.完成标记 || '—') + '</div></div>',
                            [{ 文字: '关闭', 主: true, 点击: 关闭弹窗 }]);
                    }
                    return;
                }
                const 地格 = (e.target && e.target.closest) ? e.target.closest('[data-地点]') : null;
                if (地格) { 打开地点详情(地格.dataset.地点); return; }
                const 筛 = (e.target && e.target.closest) ? e.target.closest('[data-装备筛选]') : null;
                if (筛) { 装备筛选 = 筛.dataset.装备筛选; 界面.渲染(); return; }
                const 详 = (e.target && e.target.closest) ? e.target.closest('[data-操作="装备详情"]') : null;
                if (详) { 打开背包装备详情(详.dataset.编号); return; }
                const 拜 = (e.target && e.target.closest) ? e.target.closest('[data-操作="拜师"]') : null;
                if (拜) {
                    const r = 主控.拜师(拜.dataset.编号);
                    界面.提示(r.消息, { 警告: !r.成功 });
                    界面.渲染();
                    return;
                }
                const 听 = (e.target && e.target.closest) ? e.target.closest('[data-操作="听道"]') : null;
                if (听) {
                    const r = 主控.听道();
                    界面.提示(r.消息, { 警告: !r.成功 });
                    界面.渲染();
                    return;
                }
                const 黑刷 = (e.target && e.target.closest) ? e.target.closest('[data-操作="刷新黑市"]') : null;
                if (黑刷) {
                    const r = 主控.刷新黑市(true);
                    界面.提示(r.消息 || '黑市已换货', { 警告: !r.成功 });
                    界面.渲染();
                    return;
                }
                const 黑买 = (e.target && e.target.closest) ? e.target.closest('[data-操作="黑市买"]') : null;
                if (黑买) {
                    const r = 主控.黑市买入(黑买.dataset.编号);
                    界面.提示(r.消息, { 警告: !r.成功 });
                    界面.渲染();
                    return;
                }
                const 交支 = (e.target && e.target.closest) ? e.target.closest('[data-操作="交付支线"]') : null;
                if (交支) {
                    const r = 主控.交付支线(交支.dataset.编号);
                    界面.提示(r.消息, { 警告: !r.成功 });
                    界面.渲染();
                    return;
                }
                const 兑材 = (e.target && e.target.closest) ? e.target.closest('[data-操作="兑换材料"]') : null;
                if (兑材) {
                    const r = 主控.兑换材料(兑材.dataset.编号);
                    界面.提示(r.消息, { 警告: !r.成功 });
                    界面.渲染();
                    return;
                }
                const 看 = (e.target && e.target.closest) ? e.target.closest('[data-操作="看委托"]') : null;
                if (看) {
                    打开委托详情(看.dataset.编号);
                    return;
                }
                const 做 = (e.target && e.target.closest) ? e.target.closest('[data-操作="做委托"]') : null;
                if (做) {
                    const r = 主控.完成委托(做.dataset.编号);
                    界面.提示(r.消息, { 警告: !r.成功 });
                    界面.渲染();
                    return;
                }
                const 炼 = (e.target && e.target.closest) ? e.target.closest('[data-操作="炼功"]') : null;
                if (炼) {
                    const r = 主控.炼功(炼.dataset.编号);
                    界面.提示(r.消息, { 警告: !r.成功 });
                    界面.渲染();
                    return;
                }
                const 采 = (e.target && e.target.closest) ? e.target.closest('[data-操作="采集"]') : null;
                if (采) {
                    const r = 主控.采集();
                    界面.提示(r.消息, { 警告: !r.成功 });
                    界面.渲染();
                    return;
                }
                const 探 = (e.target && e.target.closest) ? e.target.closest('[data-操作="探险"]') : null;
                if (探) {
                    const r = 主控.探险();
                    if (r.成功 && r.战斗) {
                        界面.开始战斗(r.战斗, function () { 界面.渲染(); });
                    } else {
                        界面.提示(r.消息, { 警告: !r.成功 });
                        界面.渲染();
                    }
                    return;
                }
                const 钮 = e.target && e.target.closest ? e.target.closest('[data-操作="主线"]') : null;
                if (!钮) return;
                const r = 主控.推进主线();
                界面.提示(r.消息, { 警告: !r.成功 });
                界面.渲染();
            });
        }

        // 修为操作（v1.2：只锁当前正在跑的那个按钮，其余全可点；点就按进度结算再执行）
        document.querySelector('.修为操作').addEventListener('click', function (e) {
            const 钮 = e.target.closest('[data-操作]');
            if (!钮) return;
            const 操作 = 钮.dataset.操作;
            const 我 = 主控.取();
            if (我 && 我.已寿终) { 界面.提示('你已坐化，只能重开一局', { 警告: true }); return; }

            // v1.9.1：正在跑的那一个 = 锁死；点另一个（打坐 / 闭关 / 休息）则先结再开
            const 运类 = 主控.运功种类();
            if (操作 === '打坐' || 操作 === '闭关' || 操作 === '休息') {
                if (运类 === 操作) return;      // 同一种：已经锁了，忽略
                结算运功若进行中();             // 另一种在跑：先按进度结算
                开始运功(操作);
                return;
            }
            // 其他行动：先按进度结算当前这一坐，再执行
            结算运功若进行中();
            if (操作 === '突破') { 界面.打开突破(); }
            else if (操作 === '事件') { 界面.触发事件(); }        });

        // 存档（v1.2：不打断吐纳，存的只是已结算部分；v1.5.0：顶栏按钮固定写槽①）
        $('存档按钮').addEventListener('click', function () {
            存到槽(1, true);
        });
        $('清日志').addEventListener('click', function () {
            const 我 = 主控.取();
            if (我) { 我.日志 = []; 界面.渲染(); }
        });

        $('弹窗关闭').addEventListener('click', 关闭弹窗);
        $('弹窗层').addEventListener('click', function (e) {
            if (e.target === $('弹窗层')) 关闭弹窗();
        });

        // 内容区事件委托
        $('内容区').addEventListener('click', 处理内容点击);

        /* v1.5.0：旧单槽存档自动迁到槽①（幂等，槽① 有档就不动） */
        try {
            const 迁 = 四界.存档.迁移旧槽();
            if (迁.迁移) 界面.提示('旧存档已自动迁到槽①（☰ → 存档 可看 4 个槽）', { 时长: 5200 });
        } catch (e) { }

        if (四界.调试面板) 四界.调试面板.初始化();

        // 开局向导首屏：第 1 步 + 按钮可用性
        步骤显示();
        刷新步按钮();

        // 关页面/切到后台：把吐纳按比例结算并存档（这不是只读操作，不能白等）
        const 离开 = function () {
            const 我 = 主控.取();
            if (!我) return;
            if (主控.运功中()) {
                结算运功若进行中();
            }
            try { 四界.存档.保存(我); } catch (e) { }
        };
        if (typeof document !== 'undefined' && document.addEventListener) {
            document.addEventListener('visibilitychange', function () {
                if (document.visibilityState === 'hidden') 离开();
            });
        }
        if (typeof window !== 'undefined' && window.addEventListener) {
            window.addEventListener('pagehide', 离开);
            window.addEventListener('beforeunload', 离开);
        }
    };

    /* ---------------- 运功（现实秒数读 配置.进度.现实秒，现 4 秒）----------------
     * 为什么放在 UI 层：几秒是“给玩家看”的节奏，core 不需要知道秒；
     * core 只提供 运功开始/运功进度/运功结算（可注入假时钟，方便脚本断言）。
     * v1.9.1：休息也走这条管线（打坐 / 闭关 / 休息 三种）。
     */
    let 运功定时 = null;
    const 运功中文字 = { 打坐: '吐纳中… ', 闭关: '闭关中… ', 休息: '休息中… ' };

    function 停止运功定时() {
        if (运功定时) { clearInterval(运功定时); 运功定时 = null; }
        const 填 = $('行动进度');
        if (填) 填.style.width = '0%';
    }

    function 开始运功(种类) {
        const 名 = (种类 === true) ? '闭关' : ((种类 === false || 种类 === undefined) ? '打坐' : 种类);
        const 我 = 主控.取();
        if (!我) return;
        const r = 主控.运功开始(名);
        if (!r.成功) { 界面.提示(r.消息, { 警告: true }); 界面.渲染(); return; }

        const 填 = $('行动进度');
        const 提 = $('行动提示');
        if (填) { 填.classList.remove('跑'); 填.style.width = '0%'; }
        刷新行动按钮(我);       // 此时 disabled 已置上

        if (运功定时) { clearInterval(运功定时); 运功定时 = null; }
        const 总 = r.毫秒;
        const 前缀 = 运功中文字[名] || '运功中… ';
        /* v1.19.0 ④：倒计时旁边直接写出「结算后推进多少天」 */
        const 本次天 = (名 === '闭关')
            ? (四界.角色.闭关旬数(我) * (四界.数据.配置.打坐.每旬天数 || 10))
            : ((名 === '休息')
                ? ((四界.数据.配置.精力.休息旬数 || 1) * (四界.数据.配置.打坐.每旬天数 || 10))
                : 四界.角色.打坐天数(我));
        const 刷 = function () {
            const p = 主控.运功进度();
            if (填) 填.style.width = (p * 100).toFixed(1) + '%';
            if (提) {
                const 剩秒 = Math.max(0, (总 * (1 - p)) / 1000);
                提.textContent = 前缀 + 剩秒.toFixed(1) + 's（完成后推进 ' + 本次天 + ' 天）';
                提.classList.remove('警告');
            }
            if (p >= 1) {
                clearInterval(运功定时); 运功定时 = null;
                const 结 = 主控.运功结算();
                if (填) 填.style.width = '0%';
                if (结 && 结.成功 && 结.消息) 界面.提示(结.消息);
                界面.渲染();
            }
        };
        运功定时 = setInterval(刷, 100);
        刷();
    }

    /** 若正在运功：立刻按已过比例结算（切页签/关页面/点其他按钮时用） */
    function 结算运功若进行中() {
        if (!主控.运功中()) return null;
        if (运功定时) { clearInterval(运功定时); 运功定时 = null; }
        const 结 = 主控.运功结算();
        const 填 = $('行动进度');
        if (填) 填.style.width = '0%';
        if (结 && 结.成功) 界面.提示(结.消息);
        return 结;
    }

    界面.开始运功 = 开始运功;
    界面.结算运功若进行中 = 结算运功若进行中;

    /* ---------------- 开局向导（v1.2） ----------------
     * 三步在**同一页内的三个块**之间隐藏/显示，不建路由，也不重渲染整个开局屏；
     * 这样“上一步”回来时已选的属性/已输入的名字都还在。
     */

    const 步数 = 3;

    function 跳步(n) {
        开局步 = Math.max(1, Math.min(步数, n));
        步骤显示();
        // 进第 3 步（灵根）前先把点数掷出来
        if (开局步 === 3 && !灵根初点) 掷灵根开局(false);
        刷新步按钮();
    }

    function 步骤显示() {
        const 一页 = 一页模式;
        for (let i = 1; i <= 步数; i++) {
            const 块 = $('步-' + i);
            if (块) 块.classList.toggle('隐藏', 一页 ? false : (i !== 开局步));
        }
        const 条 = $('步骤条');
        if (条) {
            条.classList.toggle('隐藏', 一页);
            Array.prototype.forEach.call(条.querySelectorAll('.步骤点'), function (点) {
                const 本 = parseInt(点.dataset.步, 10) === 开局步;
                点.classList.toggle('当前', 本);
                点.classList.toggle('已过', parseInt(点.dataset.步, 10) < 开局步);
            });
        }
        // 一页模式下“上一步/下一步”没意义，直接隐藏
        ['步1下一步', '步2上一步', '步2下一步', '步3上一步'].forEach(function (id) {
            const b = $(id);
            if (b) b.classList.toggle('隐藏', 一页);
        });
    }

    /** v1.6.5：刷属性模式——道号/资质/灵根/体质全在一屏，三个“掷”各自独立 */
    function 设置一页模式(开) {
        一页模式 = !!开;
        if (一页模式) {
            开局步 = 3;                 // 让“开始修行”等逻辑仍然可用
            if (资质 !== null && !灵根初点) 掷灵根开局(false);
        }
        const 进 = $('一页模式'), 退 = $('三页模式');
        if (进) 进.classList.toggle('隐藏', 一页模式);
        if (退) 退.classList.toggle('隐藏', !一页模式);        步骤显示();
        渲染体质预览();
        刷新步按钮();
    }

    /** 建议道号：随机抽 3 个（不重复），点一下填进输入框 */
    function 掷建议名() {
        const 框 = $('建议名');
        if (!框) return;
        const 池 = (四界.数据.配置.姓名建议 || ['无名']).slice();
        const 抽 = [];
        while (抽.length < 3 && 池.length) {
            抽.push(池.splice(Math.floor(Math.random() * 池.length), 1)[0]);
        }
        框.innerHTML = '';
        抽.forEach(function (名) {
            const b = document.createElement('button');
            b.className = '建议钮';
            b.type = 'button';
            b.textContent = 名;
            b.addEventListener('click', function () {
                $('姓名输入').value = 名;
                Array.prototype.forEach.call(框.children, function (x) { x.classList.toggle('选中', x === b); });
                刷新步按钮();
            });
            框.appendChild(b);
        });
        const 换 = document.createElement('button');
        换.className = '建议钮 换一批';
        换.type = 'button';
        换.textContent = '换一批';
        换.addEventListener('click', 掷建议名);
        框.appendChild(换);
    }

    /** 每一步的“下一步/开始修行”能不能点（需求①） */
    function 刷新步按钮() {
        const 名 = (($('姓名输入') || {}).value || '').trim();
        const 步1 = $('步1下一步');
        if (步1) 步1.disabled = !名;
        const 步2 = $('步2下一步');
        if (步2) 步2.disabled = 资质 === null;             // 第 2 步：先定资质
        const 开 = $('开局按钮');
        if (开) 开.disabled = 资质 === null || !灵根初点 || 灵根选择.length < 1;
        // 互斥：随机总资质一定一次性锁死；掷资质可以重掷 5 次，用完才锁
        const 掷 = $('掷资质');
        const 随 = $('随机资质');
        if (掷) 掷.disabled = (资质方式 === '掷' && 重掷剩 <= 0);
        if (随) 随.disabled = false;
        const 提示 = $('开局提示');
        if (提示) {
            if (一页模式) {
                if (资质 === null) 提示.textContent = '先定资质（掷 / 随机 / 自定义）';
                else if (!灵根初点) 提示.textContent = '再掷灵根';
                else 提示.textContent = '';
            } else if (开局步 === 2 && 资质 === null) 提示.textContent = '先确定资质（掷资质或随机总资质）';
            else if (开局步 === 3 && !灵根初点) 提示.textContent = '先掷灵根';
            else 提示.textContent = '';
        }
    }

    /* ---------------- 灵根（v1.6.4） ---------------- */
    function 灵根总值() {
        const 表 = {};
        ((四界.数据.配置.五行 && 四界.数据.配置.五行.列表) || []).forEach(function (名) {
            表[名] = Math.max(0, (灵根初点 ? (灵根初点[名] || 0) : 0) + (灵根自由[名] || 0));
        });
        return 表;
    }

    function 自由已用() {
        let n = 0;
        for (const k in 灵根自由) n += 灵根自由[k] || 0;
        return n;
    }

    /* ---------------- 刷体质（v1.6.5） ---------------- */
    const 档位序 = { '隐藏': 5, '合体': 4, '道体': 3, '真体': 2, '灵体': 1, '凡体': 0 };

    function 刷体质() {
        if (资质 === null || !灵根初点) return;
        const 根 = 灵根总值();
        预览体质 = 四界.角色.掷体质(根, 资质);
        已刷次数++;
        if (预览体质) {
            const 序 = 档位序[预览体质.档位] === undefined ? 0 : 档位序[预览体质.档位];
            const 旧 = 最好体质 ? (档位序[最好体质.档位] || 0) : -1;
            if (序 > 旧) 最好体质 = 预览体质;
        }
        刷历史.unshift({ 次: 已刷次数, 体质: 预览体质 });
        if (刷历史.length > 10) 刷历史.length = 10;
        渲染体质预览();
    }

    /** 一键全随机：资质、灵根、体质全重掷 */
    function 全随机刷() {
        资质方式 = '随机';
        重掷剩 = 5;
        资质 = 四界.角色.掷总资质();
        资质变了();          // 会重置灵根并在第 3 步重掷
        刷体质();
    }

    function 渲染体质预览() {
        const 框 = $('体质预览');
        if (!框) return;
        let 现;
        if (!已刷次数) {
            现 = '点「刷体质」预览这次会觉醒什么（开始修行时以此为准）';
        } else if (!预览体质) {
            现 = '第 ' + 已刷次数 + ' 次：没觉醒体质';
        } else {
            const 加 = 预览体质.加成.map(function (b) {
                return b.类型 + ' +' + Math.round(b.值 * 100) + '%';
            }).join(' · ');
            现 = '第 ' + 已刷次数 + ' 次：' + 预览体质.名称 + '（' + 预览体质.档位 + '）' + (加 ? '｜' + 加 : '');
        }
        let html = '<div class="体质现次">' + 转义(现) + '</div>';
        if (刷历史.length > 1) {
            html += '<div class="体质历史">' + 刷历史.map(function (h) {
                const 文 = h.体质 ? (h.体质.名称 + '（' + h.体质.档位 + '）') : '无体质';
                const 好 = h.体质 && (档位序[h.体质.档位] || 0) >= 3 ? ' 好' : '';
                return '<div class="体质历史行' + 好 + '"><span class="序">' + h.次 + '</span>' + 转义(文) + '</div>';
            }).join('') + '</div>';
        }
        框.innerHTML = html;
        if ($('刷统计')) $('刷统计').textContent = 最好体质 ? ('最好：' + 最好体质.名称 + '（' + 最好体质.档位 + '）') : '';
    }

    /** 资质变了 → 旧灵根点数作废，重新掷 */
    function 资质变了() {
        灵根初点 = null;
        灵根自由 = {};
        灵根重掷剩 = (四界.数据.配置.灵根 && 四界.数据.配置.灵根.重掷次数 !== undefined) ? 四界.数据.配置.灵根.重掷次数 : 3;
        渲染资质();
        if (开局步 === 3) 掷灵根开局(false);
        else 渲染灵根();
    }

    /** v1.6.5：灵根选择条（自选几根，至少 1 根） */
    function 渲染灵根选择() {
        const 框 = $('灵根选择');
        if (!框) return;
        const 列表 = (四界.数据.配置.五行 && 四界.数据.配置.五行.列表) || [];
        框.innerHTML = '';
        列表.forEach(function (名) {
            const 选 = 灵根选择.indexOf(名) >= 0;
            const 钮 = document.createElement('button');
            钮.type = 'button';
            钮.className = '灵根选择钮' + (选 ? ' 选中' : '');
            钮.textContent = 名;
            钮.dataset.属性 = 名;
            钮.addEventListener('click', function () {
                const i = 灵根选择.indexOf(名);
                if (i >= 0) {
                    if (灵根选择.length <= 1) return;      // 至少留一根
                    灵根选择.splice(i, 1);
                } else {
                    灵根选择.push(名);
                }
                灵根选择.sort(function (a, b) { return 列表.indexOf(a) - 列表.indexOf(b); });
                渲染灵根选择();
                if (灵根初点) 掷灵根开局(false, true);   // v1.6.5：切换选择不重置已掷的根
                else 渲染灵根();
            });
            框.appendChild(钮);
        });
    }

    /** 掷灵根：扣次数的入口（扣次数=true 为重掷按钮）；只掷已选的根
     *  保留=true：已掷过的根不动（切换灵根选择时用，不重置已有成果）
     */
    function 掷灵根开局(扣次数, 保留) {
        if (资质 === null) return;
        if (扣次数) {
            if (灵根重掷剩 > 0) 灵根重掷剩--;   // v1.6.5：0 = 不限次
        }
        const 全 = 四界.角色.掷灵根(资质);
        const 表 = {};
        ((四界.数据.配置.五行 && 四界.数据.配置.五行.列表) || []).forEach(function (名) {
            if (灵根选择.indexOf(名) < 0) { 表[名] = 0; return; }
            const 旧 = 灵根初点 ? (灵根初点[名] || 0) : 0;
            表[名] = (保留 && 旧 > 0) ? 旧 : (全[名] || 0);
        });
        灵根初点 = 表;
        // 保留时不清自由点，只把“超出 120 的部分”收回来
        const 上 = (四界.数据.配置.灵根 && 四界.数据.配置.灵根.上限) || 120;
        ((四界.数据.配置.五行 && 四界.数据.配置.五行.列表) || []).forEach(function (名) {
            if (灵根选择.indexOf(名) < 0) { delete 灵根自由[名]; return; }
            const 基 = 表[名] || 0;
            const 自 = 灵根自由[名] || 0;
            if (基 + 自 > 上) 灵根自由[名] = Math.max(0, 上 - 基);
        });
        if (!保留) {
            const 剩 = (四界.数据.配置.灵根 && 四界.数据.配置.灵根.自由点数) || 40;
            let 用 = 自由已用();
            // 重掷后自由点超过总量时，从点数最高的开始削
            if (用 > 剩) {
                ((四界.数据.配置.五行 && 四界.数据.配置.五行.列表) || []).forEach(function (名) {
                    if (用 <= 剩) return;
                    const 减 = Math.min(灵根自由[名] || 0, 用 - 剩);
                    灵根自由[名] = (灵根自由[名] || 0) - 减;
                    用 -= 减;
                });
            }
        }
        渲染灵根();
    }

    function 渲染灵根() {
        const 框 = $('灵根列表');
        if (!框) return;
        const 配置 = 四界.数据.配置;
        const 上限 = (配置.灵根 && 配置.灵根.自由点数) || 40;
        const 值 = 灵根总值();
        const 余 = 上限 - 自由已用();
        框.innerHTML = '';
        ((配置.五行 && 配置.五行.列表) || []).forEach(function (名) {
            if (灵根选择.indexOf(名) < 0) return;      // v1.6.5：只显示选了的那几根
            const 总 = 值[名] || 0;
            const 品 = 四界.角色.灵根品阶(总);
            const 行 = document.createElement('div');
            行.className = '灵根项';
            行.innerHTML = '<span class="灵根名">' + 名 + '</span>' +
                '<span class="灵根初">' + (灵根初点 ? (灵根初点[名] || 0) : 0) + '</span>' +
                '<input class="灵根加" type="number" min="0" max="' + 上限 + '" value="' + (灵根自由[名] || 0) + '">' +
                '<span class="灵根总">' + 总 + '</span>' +
                '<span class="灵根品">' + 品.名.replace('灵根', '') + ' · ×' + (1 + 品.加成).toFixed(2) + '</span>';
            const 输 = 行.querySelector('input');
            const 只有一根 = 灵根选择.length <= 1;
            输.disabled = 只有一根;      // 只有一根时不需分配
            输.addEventListener('input', function () {
                let 本 = Math.max(0, Math.min(上限, parseInt(输.value, 10) || 0));
                const 其他 = 自由已用() - (灵根自由[名] || 0);
                if (本 + 其他 > 上限) 本 = Math.max(0, 上限 - 其他);
                灵根自由[名] = 本;
                输.value = 本;
                渲染灵根();
            });
            框.appendChild(行);
        });
        if ($('灵根剩余')) $('灵根剩余').textContent = '自由点 剩 ' + 余 + ' / ' + 上限;
        if ($('掷灵根')) {
            $('掷灵根').textContent = 灵根重掷剩 > 0 ? ('重掷灵根（剩 ' + 灵根重掷剩 + ' 次）') : '重掷灵根';
            $('掷灵根').disabled = 资质 === null;
        }
        const 说明 = $('灵根说明');
        if (说明) {
            const 有 = 四界.角色.有效灵根(值);
            const 倍 = 四界.角色.灵根经验倍率({ 灵根: 值 });
            const 主 = 有[0];
            const 主率 = 主 ? (1 + 四界.角色.灵根品阶(值[主]).加成) : 1;
            说明.textContent = '有灵根 ' + 有.length + ' 种 · 经验 ×' + 倍 +
                ' · 主修' + (主 || '—') + ' 修炼 ×' + 主率.toFixed(2);
        }
        刷新步按钮();
    }

    /* v1.36.0：标准模式（随机三张，重抽 3 次）/ 自定义模式（九张全给） */
    let 本局命格列 = [];
    let 已选命格 = '';
    let 命格自定义 = false;
    let 命格重抽剩 = 3;
    function 抽三个命格() {
        const 全 = (四界.数据.配置.命格 || []).slice();
        const 出 = [];
        while (出.length < 3 && 全.length) {
            let 总 = 0;
            全.forEach(function (x) { 总 += (x.权重 === undefined ? 100 : x.权重); });
            let 投 = Math.random() * 总, 取 = 全[0];
            for (let i = 0; i < 全.length; i++) {
                投 -= (全[i].权重 === undefined ? 100 : 全[i].权重);
                if (投 <= 0) { 取 = 全[i]; break; }
            }
            出.push(取);
            全.splice(全.indexOf(取), 1);
        }
        return 出;
    }
    function 渲染命格(重抽) {
        const 框 = $('命格选择');
        if (!框) return;
        const 全列 = 四界.数据.配置.命格 || [];
        if (命格自定义) {
            本局命格列 = 全列.slice();
            if (!已选命格) 已选命格 = 本局命格列[0] ? 本局命格列[0].名 : '';
        } else if (重抽 || !本局命格列.length) {
            if (重抽) {
                if (命格重抽剩 <= 0) return;
                命格重抽剩--;
            }
            本局命格列 = 抽三个命格();
            if (!已选命格 || 本局命格列.every(function (x) { return x.名 !== 已选命格; })) {
                已选命格 = 本局命格列.length ? 本局命格列[0].名 : '';
            }
        }
        const 剩 = $('重抽剩');
        if (剩) 剩.textContent = 命格自定义 ? '自定义模式：九张全开' : ('本局可重抽 ' + 命格重抽剩 + ' / 3 次');
        const 模 = $('命格模式钮');
        if (模) 模.textContent = 命格自定义 ? '切换：标准模式' : '切换：自定义模式';
        const 列 = 四界.数据.配置.命格 || [];
        框.innerHTML = 本局命格列.map(function (x) {
            const 益 = (x.加成 || []).filter(function (b) { return b.值 > 0; }).map(function (b) {
                const 单位 = (b.类型 === '破防') ? '' : '%';
                return '<i class="益">' + 转义(b.类型) + ' +' + Math.round(b.值 * (单位 ? 100 : 1)) + 单位 + '</i>';
            }).join(' ');
            const 损 = (x.加成 || []).filter(function (b) { return b.值 < 0; }).map(function (b) {
                const 单位 = (b.类型 === '破防') ? '' : '%';
                return '<i class="损">' + 转义(b.类型) + ' ' + Math.round(b.值 * (单位 ? 100 : 1)) + 单位 + '</i>';
            }).join(' ');
            return '<button type="button" class="命格钮' + (x.名 === 已选命格 ? ' 选中' : '') + '" data-命格="' + 转义(x.名) + '">' +
                '<span class="命格名">' + 转义(x.名) + '</span>' +
                (益 ? '<span class="命格小字">' + 益 + '</span>' : '') +
                (损 ? '<span class="命格小字">' + 损 + '</span>' : '') + '</button>';
        }).join('');
        const 说 = $('命格说明');
        if (说) {
            const 当 = 本局命格列.filter(function (x) { return x.名 === 已选命格; })[0];
            说.innerHTML = (当 ? ('已选：<b>' + 转义(当.名) + '</b>　' + 转义(当.说明)) : '') +
                (命格自定义 ? '' : '　<a href="javascript:void 0" data-重抽="1">重抽（剩 ' + 命格重抽剩 + ' 次）</a>');
        }
    }
    /* 命格卡片点击 / 重抽 / 切换模式 */
    document.addEventListener('click', function (e) {
        if (!e.target || !e.target.closest) return;
        if (e.target.closest('[data-重抽]')) { e.preventDefault(); 渲染命格(true); return; }
        if (e.target.closest('#命格模式钮')) { 命格自定义 = !命格自定义; 渲染命格(); return; }
        const b = e.target.closest('[data-命格]');
        if (!b) return;
        已选命格 = b.dataset.命格;
        渲染命格();
    });

    /* v1.29.0：多周目传承 —— 坐化后结传承点，下一世开局可用 */
    let 初始灵石加成 = 0;
    const 传承键 = '四界演示版_传承';
    function 取传承() {
        try { return Math.max(0, parseInt(localStorage.getItem(传承键) || '0', 10) || 0); } catch (e) { return 0; }
    }
    function 存传承(n) {
        try { localStorage.setItem(传承键, String(Math.max(0, Math.round(n)))); } catch (e) { }
    }
    function 结算传承(我) {
        if (!我 || !我.已寿终 || 我.传承已结算) return 0;
        我.传承已结算 = true;
        const 阶 = 我.境界阶 || 1;
        const 主线数 = ((我.主线 && 我.主线.完成) || []).length;
        const 得 = Math.floor(阶 / 3) + 主线数 * 2;
        存传承(取传承() + 得);
        return 得;
    }
    function 渲染传承() {
        const 行 = $('传承行');
        if (!行) return;
        const 点 = 取传承();
        行.innerHTML = '<div class="小字">传承点 <b class="金">' + 点 + '</b>' +
            '（每一世坐化按境界与主线结算，下一世开局可用）</div>' +
            '<div class="传承钮行">' +
            '<button type="button" class="小按钮" data-传承="资质"' + (点 >= 10 ? '' : ' disabled') + '>资质 +10（10 点）</button>' +
            '<button type="button" class="小按钮" data-传承="灵石"' + (点 >= 20 ? '' : ' disabled') + '>初始灵石 +2000（20 点）</button>' +
            '</div>';
    }
    document.addEventListener('click', function (e) {
        const b = e.target && e.target.closest ? e.target.closest('[data-传承]') : null;
        if (!b) return;
        const 点 = 取传承();
        if (b.dataset.传承 === '资质' && 点 >= 10) {
            资质 = Math.min(100, (资质 || 0) + 10);
            存传承(点 - 10);
            渲染资质(); 刷新步按钮();
        } else if (b.dataset.传承 === '灵石' && 点 >= 20) {
            初始灵石加成 = (初始灵石加成 || 0) + 2000;
            存传承(点 - 20);
        }
        渲染传承();
    });

    /** 资质结果渲染：只给「数值 + 品阶短评」，**不展示概率/条件**（专求：不要告诉玩家觉醒条件） */
    function 渲染资质() {
        const 值 = $('资质结果');
        const 品 = $('资质品阶');
        const 说 = $('资质说明');
        const 掷 = $('掷资质');
        const 随 = $('随机资质');
        if (值) {
            // v1.2.1：未掷时不要拿 26px 金字渲染「—」（会变成一根金色短线），改用灰字「未定」
            值.textContent = (资质 === null ? '未定' : 资质);
            值.classList.toggle('未定', 资质 === null);
        }
        if (品) 品.textContent = (资质 === null ? '' : (四界.角色.资质品阶(资质).名 + '资质'));
        if (说) 说.textContent = (资质 === null ? '' : 四界.角色.资质品阶(资质).评);
        // 按钮文案：掷资质显示剩余重掷次数；随机总资质落定后变成「已随机：XX」
        if (掷) {
            掷.disabled = (资质方式 === '掷' && 重掷剩 <= 0);
            掷.textContent = 资质方式 === '掷'
                ? (重掷剩 > 0 ? ('重掷（剩 ' + 重掷剩 + ' 次）') : '重掷已用完（5/5）')
                : '掷资质';
        }
        if (随) {
            随.disabled = false;
            随.textContent = 资质方式 === '随机' ? ('已随机：' + 资质 + '（再点重掷）') : '随机 0—100';
        }
        const 定 = $('确定资质');
        if (定) {
            定.disabled = false;
            定.textContent = 资质方式 === '自定义' ? ('已自定义：' + 资质) : '用这个';
        }
        const 自输 = $('自定义资质');
        if (自输) 自输.disabled = false;
        刷新步按钮();
    }

    /** 兼容旧调用：开局属性页已经取消（v1.6.4 改成灵根），保留空壳 */
    function 更新属性说明() { 渲染灵根(); }

    /** 兼容旧调用（自检/旧代码会调）：只刷新按钮可用性 */
    function 检查开局条件() { 刷新步按钮(); }

    界面.跳步 = 跳步;
    界面.渲染资质 = 渲染资质;
    界面.更新属性说明 = 更新属性说明;
    界面.刷新步按钮 = 刷新步按钮;
    界面.当前步 = function () { return 开局步; };
    界面.资质方式 = function () { return 资质方式; };
    界面.重掷剩 = function () { return 重掷剩; };
    界面.灵根重掷剩 = function () { return 灵根重掷剩; };
    界面.__灵根总值 = 灵根总值;
    界面.__灵根选择 = function () { return 灵根选择.slice(); };
    界面.__预览体质 = function () { return 预览体质; };
    界面.__刷历史 = function () { return 刷历史.slice(); };
    界面.刷体质 = 刷体质;

    /** 重置开局向导的全部临时状态（资质、灵根、重掷次数都不入存档，只活在开局阶段） */
    function 重置开局() {
        灵根初点 = null;
        灵根自由 = {};
        灵根选择 = ['火', '水', '木', '金', '土'];
        预览体质 = null;
        已刷次数 = 0;
        最好体质 = null;
        刷历史 = [];
        灵根重掷剩 = (四界.数据.配置.灵根 && 四界.数据.配置.灵根.重掷次数 !== undefined) ? 四界.数据.配置.灵根.重掷次数 : 3;
        资质 = null;
        资质方式 = '';
        重掷剩 = 5;
        开局步 = 1;
        const 名 = $('姓名输入');
        if (名) 名.value = '';
        const 自输 = $('自定义资质');
        if (自输) 自输.value = '';
        渲染灵根选择();
        渲染灵根();
        渲染体质预览();
        渲染资质();
        渲染命格();
        渲染传承();
        掷建议名();
    }

    界面.重置开局 = 重置开局;
    界面.显示开局 = function () {
        $('开局屏').classList.remove('隐藏');
        $('主界面').classList.add('隐藏');
        重置开局();
        步骤显示();
        刷新步按钮();
        $('读档按钮').style.display = 四界.存档.有存档() ? '' : 'none';
    };

    界面.显示主界面 = function () {
        $('开局屏').classList.add('隐藏');
        $('主界面').classList.remove('隐藏');
    };

    /* ==================================================
     * 渲染
     * ================================================== */
    界面.渲染 = function () {
        const 我 = 主控.取();
        if (!我) return;
        if (主控.检查弟子等级) 主控.检查弟子等级();     // 贡献变化也能及时晋升（P1-13 的健康工程）
        const 汇总 = 四界.角色.计算属性(我);
        const 境界 = 四界.数据.境界.取(我.境界阶);
        const 寿元 = 四界.角色.当前寿元(我);
        const 超上限 = 我.境界阶 >= (四界.数据.配置.开放最高阶 || 72);

        $('头名').textContent = 我.姓名;
        $('头境界').textContent = 境界.阶名;
        $('头弟子').textContent = 我.弟子等级;
        $('头灵石').textContent = 数值.格式灵石(我.灵石);
        $('头贡献').textContent = 我.贡献点 + ' 贡献';

        设条('气血', 我.气血, 汇总.气血上限);
        设条('蓝量', 我.蓝量, 汇总.蓝量上限);
        设条('道行', 我.道行, 数值.道行需求(我.境界阶), true);
        设条('精力', 我.精力, 四界.数据.配置.精力.上限);

        const 格 = [
            ['攻击力', 数值.格式数值(汇总.攻击力)],
            ['战力', 数值.格式数值(汇总.战力)],
            ['防御力', 数值.格式数值(汇总.防御力)],
            ['防御%', 数值.百分比显示(汇总.防御百分比)],
            ['速度', 数值.格式小数(汇总.速度, 1)],
            ['心境', 数值.格式小数(我.心境, 1) + ' / 100'],
            ['资质', 我.资质],
            ['体质', 我.体质 ? 我.体质.名称 : '无'],
            ['年龄／寿元', 我.年龄 + ' / ' + 寿元],
            ['剩余寿元', Math.max(0, 寿元 - 我.年龄) + ' 年'],
            ['负面', (四界.角色.负面总层数(我) || 0) + ' 层']
        ];
        const 格HTML = 格.map(function (对) {
            return '<div class="格项"><span class="格名">' + 对[0] + '</span><span class="格值">' + 转义(对[1]) + '</span></div>';
        }).join('');
        // 属性格从顶部搬到修炼页，给日志腾首屏空间（v1.1）
        属性格HTML = 格HTML;

        $('头年龄').textContent = 我.年龄 + ' 岁';
        /* v1.27.0：战力提到顶栏，当作「当前战斗力」的标准口径 */
        if ($('头战力')) {
            const 汇0 = (四界.角色 && 四界.角色.计算属性) ? 四界.角色.计算属性(我) : null;
            $('头战力').textContent = '战力 ' + (汇0 ? 数值.格式数值(汇0.战力) : '—');
        }
        $('当前位置').textContent = 我.地点;

        // v1.4：整块状态条只属于「修练」页；其他 7 页换成细窄页头（页名 + 灵石·贡献）
        const 是修练 = (当前页 === '修炼');
        const 状态条 = $('状态条');
        if (状态条) {
            状态条.classList.toggle('隐藏', !是修练);
            状态条.style.display = 是修练 ? '' : 'none';
        }
        // v1.4.1：日志块 / 行动区（打坐·闭关·休息·突破·触发事件）/ 精力行
        //         也只在修练页渲染——其他页只剩页头 + 自己的内容
        ['日志块', '行动块'].forEach(function (id) {
            const 块 = $(id);
            if (!块) return;
            块.classList.toggle('隐藏', !是修练);
            块.style.display = 是修练 ? '' : 'none';
        });
        const 页头 = $('页头');
        if (页头) {
            页头.classList.toggle('隐藏', 是修练);
            if (!是修练 && $('页头名')) $('页头名').textContent = 当前页;
        }
        // v1.4.2：修炼页在顶栏显示当前页名；其他页有页头，就不再重复
        const 头页名 = $('头页名');
        if (头页名) {
            头页名.textContent = 当前页;
            头页名.classList.toggle('隐藏', !是修练);
        }
        // v1.4.2 / v1.12.0：调试悬浮按钮由 配置.调试模式 控制（正式包不渲染，连节点都不注入）
        const 调试钮 = $('调试开关');
        if (调试钮) {
            const 开 = !!(四界.调试面板 && 四界.调试面板.开关开 && 四界.调试面板.开关开());
            调试钮.style.display = 开 ? '' : 'none';
        }
        刷新抽屉高亮();
        const 地点 = 四界.数据.地图.按名取(我.地点);
        $('当前灵气').textContent = 地点 ? ('灵气 ×' + 四界.数据.地图.区域灵气[地点.区域] + '　危险 ' + 地点.危险) : '';

        // 历法：时间必须有流动性（需求③）
        $('历法').textContent = 四界.角色.日期文本(我.天数);

        // 距下次突破还需 X 旬 + 还需 N 次打坐（需求③⑧）
        const 需求 = 数值.道行需求(我.境界阶);
        const 单次 = Math.max(1, 四界.角色.单次打坐收益(我));
        const 缺 = Math.max(0, 需求 - 我.道行);
        const 还需次 = Math.ceil(缺 / 单次);
        const 旬每次 = 四界.角色.打坐旬数(我);
        $('距突破').textContent = 缺 <= 0
            ? '道行已足 · 可以突破'
            : ('距下次突破还需 ' + 还需次 + ' 次打坐（约 ' + (还需次 * 旬每次) + ' 旬 / ' + (还需次 * 旬每次 * (四界.数据.配置.打坐.每旬天数 || 10)) + ' 天）');

        刷新行动按钮(我);
        渲染内容(我, 汇总);
        渲染日志(我);
        // v1.1 需求⑨：到版本上限后，调试面板的改境界按钮同步置灰
        if (四界.调试面板 && 四界.调试面板.刷新上限锁) 四界.调试面板.刷新上限锁();
    };

    /* 属性格 HTML（修炼页用） */
    let 属性格HTML = '';
    /* v1.19.0 ⑥：背包页属性大表默认收起，点「属性 ≡」才展开 */
    let 属性展开 = false;

    /* ---------------- 行动按钮：文案带耗时 + 冷却锁 ---------------- */
    function 刷新行动按钮(我) {
        const 每旬天 = 四界.数据.配置.打坐.每旬天数 || 10;
        /* v1.10.0：现实秒数只从 配置.进度.现实秒 走（主控.打坐毫秒 已改成读那里），
         * 这里不再出现任何硬编码的 4 */
        const 现实秒 = 主控.打坐毫秒() / 1000;
        const 打坐计划 = 主控.打坐计划(我);
        const 闭关计划 = 主控.闭关计划(我);
        const 可用 = 主控.打坐可用(我);
        const 运类 = 主控.运功种类();          // '打坐' | '闭关' | null
        const 休息旬 = 四界.数据.配置.精力.休息旬数;

        const 钮打坐 = document.querySelector('.修为操作 [data-操作="打坐"]');
        const 钮闭关 = document.querySelector('.修为操作 [data-操作="闭关"]');
        const 钮休息 = document.querySelector('.修为操作 [data-操作="休息"]');
        const 钮突破 = document.querySelector('.修为操作 [data-操作="突破"]');
        const 钮事件 = document.querySelector('.修为操作 [data-操作="事件"]');

        if (钮打坐) {
            // v1.2：**只锁正在跑的那一个**；打坐进行中时闭关/休息/突破/事件全可点
            钮打坐.disabled = !可用.可以 || 运类 === '打坐';
            钮打坐.innerHTML = '打坐<span class="按钮副">' + 打坐计划.旬 + ' 旬 · ' + 四界.数值.格式时长(打坐计划.天) + '<br>现实 ' + 现实秒 + 's</span>';
        }
        if (钮闭关) {
            钮闭关.disabled = !可用.可以 || 运类 === '闭关';
            钮闭关.innerHTML = '闭关<span class="按钮副">' + 闭关计划.旬 + ' 旬 · ' + 四界.数值.格式时长(闭关计划.天) + '<br>道行 ×' + 四界.角色.闭关收益系数() + ' · 现实 ' + 现实秒 + 's</span>';
        }
        if (钮休息) {
            /* v1.9.1：休息也走过程时间，正在休息时锁死自己；打坐中可点（会先按进度结算） */
            钮休息.disabled = 运类 === '休息';
            钮休息.innerHTML = '休息<span class="按钮副">' + 休息旬 + ' 旬 · ' + 四界.数值.格式时长(休息旬 * 每旬天) + '<br>现实 ' + 现实秒 + 's</span>';
        }
        if (钮突破) {
            const 破 = 主控.突破信息(我);
            const 强 = 主控.强行突破信息(我);
            /* v1.5.0 三态：道行 ≥100% → 突破 ｜ 50—99% → 强行突破 ｜ <50% → 禁用 */
            if (破.已到上限) {
                钮突破.disabled = true;
                钮突破.innerHTML = '突破<span class="按钮副">已至上限</span>';
            } else if (破.是否够道行) {
                const 副 = '成功率 ' + 数值.百分比显示(破.基础成功率 + 破.失败累计) +
                    (破.是大境界 && 破.可用丹药.length ? ' · 丹 ×' + Math.min(5, 破.可用丹药.reduce(function (a, b) { return a + b.数量; }, 0)) : '') +
                    (破.是大境界 ? ' · 失败退 ' + 破.失败退层 + ' 层' + (破.失败折寿 ? '·折寿 ' + 破.失败折寿 + ' 年' : '') : ' · 失败不掉层');
                钮突破.disabled = false;
                钮突破.innerHTML = '突破<span class="按钮副">' + 副 + '</span>';
            } else if (强.解锁) {
                钮突破.disabled = false;
                钮突破.innerHTML = '强行突破<span class="按钮副">成功率 ' + 数值.百分比显示(强.成功率, 0) +
                    ' · 失败扣寿 ' + 数值.格式年(强.扣寿) + ' 年</span>';
            } else {
                钮突破.disabled = true;
                钮突破.innerHTML = '突破<span class="按钮副">道行不足 ' + Math.round(强.解锁比例 * 100) +
                    '%（现 ' + 强.百分比 + '%）</span>';
            }
        }
        if (钮事件) {
            const 剩 = 主控.事件冷却剩秒 ? 主控.事件冷却剩秒() : 0;
            钮事件.disabled = 剩 > 0;
            钮事件.innerHTML = '触发事件<span class="按钮副">' +
                (剩 > 0 ? ('冷却中 · 剩 ' + 剩 + 's') : ((四界.数据.配置.事件.触发耗时天数 || 10) + ' 天')) + '</span>';
        }

        /* v1.19.0 ④：时间换算常驻一行——游戏里的一天到底等于现实多久，一眼能看见 */
        const 换算行 = $('换算行');
        if (换算行) {
            换算行.innerHTML = '现实 <b>' + 现实秒 + ' 秒</b> ＝ 打坐 <b>' + 打坐计划.旬 + ' 旬 · ' +
                打坐计划.天 + ' 天</b>（闭关同理）';
        }

        // 行动提示：运功中由动画循环接管；否则写调息/精力状态
        const 提 = $('行动提示');
        if (!提) return;
        if (运类) return;
        if (!可用.可以) {
            提.textContent = 可用.消息;
            提.classList.add('警告');
        } else {
            // v1.6.4：调息冷却已删除，提示改成「可以打坐 + 其他行动的精力价」
            const 耗 = 四界.角色.打坐精力(我);
            const 消 = 四界.数据.配置.精力.消耗 || {};
            提.textContent = '可打坐（精力 −' + 耗 + '）｜事件 −' + (消.事件 || 0) +
                ' · 移动 −' + (消.移动 || 0) + ' · 委托 −' + (消.委托 || 0) + ' · 炼丹 −' + (消.炼丹 || 0) +
                '｜打坐 闭关 休息 各 ' + 现实秒 + ' 秒';
            提.classList.remove('警告');
        }
    }

    function 设条(名, 值, 上限, 带百分比) {
        const 比 = 上限 > 0 ? Math.max(0, Math.min(1, 值 / 上限)) : 0;   // 条宽封顶 100%
        const 实比 = 上限 > 0 ? 值 / 上限 : 0;                            // 百分比按实际算（可 >100%）
        $(名 + '填').style.width = (比 * 100).toFixed(1) + '%';
        const 文本 = 数值.格式数值(值) + ' / ' + 数值.格式数值(上限);
        // v1.4.2：道行条直接显示百分比，口径与「本阶修炼」完全一致
        $(名 + '字').textContent = 带百分比 ? (文本 + '（' + 百分比文本(实比) + '）') : 文本;
    }

    /** 修炼进度百分比：1 位小数，全站只此一处口径 */
    function 百分比文本(比) {
        const v = (比 || 0) * 100;
        return (Math.round(v * 10) / 10).toFixed(1) + '%';
    }

    /* ---------------- v1.4：☰ 抽屉 / 页头 / 切页 ---------------- */
    function 抽屉开着() { const d = $('抽屉'); return !!(d && d.classList.contains('开')); }

    function 开抽屉() {
        const d = $('抽屉'), 遮 = $('抽屉遮罩');
        if (遮) 遮.classList.remove('隐藏');
        if (d) { d.classList.add('开'); d.setAttribute('aria-hidden', 'false'); }
        刷新抽屉高亮();
    }

    function 关抽屉() {
        const d = $('抽屉'), 遮 = $('抽屉遮罩');
        if (d) { d.classList.remove('开'); d.setAttribute('aria-hidden', 'true'); }
        /** 等滑出动画结束再隐藏遮罩（320ms），否则遮罩会提前消失、画面闪一下 */
        const 收 = function () { if (遮 && !抽屉开着()) 遮.classList.add('隐藏'); };
        if (typeof setTimeout === 'function') setTimeout(收, 330); else 收();
    }

    function 切换抽屉() { if (抽屉开着()) 关抽屉(); else 开抽屉(); }

    function 刷新抽屉高亮() {
        const d = $('抽屉');
        const 我 = 主控.取();
        if (我) {
            if ($('抽屉名')) $('抽屉名').textContent = 我.姓名;
            if ($('抽屉境界')) $('抽屉境界').textContent = 四界.数据.境界.取(我.境界阶).阶名;
            if ($('抽屉弟子')) $('抽屉弟子').textContent = 我.弟子等级 || '';
            if ($('抽屉灵石')) $('抽屉灵石').textContent = 数值.格式灵石(我.灵石);
            if ($('抽屉贡献')) $('抽屉贡献').textContent = 我.贡献点 + ' 贡献';
        }
        const 列表 = $('抽屉列表');
        if (列表 && 列表.children) {
            Array.prototype.forEach.call(列表.children, function (b) {
                b.classList.toggle('选中', b.dataset.页 === 当前页);
            });
        }
        if (d) d.dataset.当前 = 当前页;
    }

    /** 切页（唯一入口是 ☰ 抽屉）；v1.2：切页不打断吐纳；v1.4.2：删掉页签
     *  v1.6.0：按页记滚动位置——离开时存、回来时还原；第一次进的页仍在顶部（0）。
     *  只改行为，不动任何尺寸/样式。 */
    const 页滚动位 = {};
    /** v1.7.7：底部导航选中态 */
    function 更新底栏选中() {
        const 栏 = $('底栏');
        if (!栏 || !栏.querySelectorAll) return;
        Array.prototype.forEach.call(栏.querySelectorAll('.底栏项'), function (b) {
            b.classList.toggle('当前', b.dataset && b.dataset.页 === 当前页);
        });
    }

    function 切换页(名) {
        if (!名) return;
        const 滚 = $('滚动区');
        if (滚 && 当前页) 页滚动位[当前页] = 滚.scrollTop || 0;
        当前页 = 名;
        更新底栏选中();
        界面.渲染();
        if (滚) {
            const 目标 = 页滚动位[名];
            滚.scrollTop = (typeof 目标 === 'number' && 目标 > 0) ? 目标 : 0;
        }
    }
    /** 读某页记住的滚动位（给测试/调试看，不渲染） */
    界面.页滚动位 = function (名) {
        return (名 ? 页滚动位[名] : Object.assign({}, 页滚动位)) || 0;
    };

    function 读档并渲染(槽) {
        const 存档 = 四界.存档.读取槽(槽 || 1);
        if (!存档) { 界面.提示('槽' + (槽 || 1) + ' 是空的', { 警告: true }); return; }
        const 槽标 = ['①', '②', '③', '④'][((槽 || 1) - 1)] || String(槽 || 1);
        主控.运功丢弃();
        停止运功定时();
        主控.设(存档);
        界面.显示主界面();
        界面.渲染();
        const 迁 = 存档.__迁移;
        if (迁 && 迁.警告) 界面.提示(迁.警告, { 警告: true, 时长: 6000 });
        else 界面.提示('已读取槽' + 槽标 + '：' + 存档.姓名);
    }

    /* ==================================================
     * 4 槽存档面板（v1.5.0）
     * ================================================== */
    const 槽号 = ['①', '②', '③', '④'];

    function 槽行HTML(s) {
        const 号 = 槽号[s.槽 - 1] || String(s.槽);
        if (s.空) {
            return '<div class="存档槽 空" data-槽="' + s.槽 + '">' +
                '<div class="槽头"><span class="槽名">槽' + 号 + '</span>' +
                '<span class="小字">空槽位</span></div>' +
                '<div class="槽操作">' +
                '<button class="小按钮" data-操作="存槽" data-槽="' + s.槽 + '">保存到槽' + 号 + '</button>' +
                '</div></div>';
        }
        return '<div class="存档槽" data-槽="' + s.槽 + '">' +
            '<div class="槽头"><span class="槽名">槽' + 号 + ' · ' + 转义(s.姓名) + '</span>' +
            '<span class="小字">' + 转义(s.境界名) + ' · ' + s.年龄 + ' 岁（余寿 ' + 数值.格式数值(s.余寿) + ' 年）</span></div>' +
            '<div class="项说">' + 转义(s.日期) + '　灵石 ' + 数值.格式灵石(s.灵石) + '</div>' +
            '<div class="项说">存于 ' + (s.保存时间 || '—') + '</div>' +
            '<div class="槽操作">' +
            '<button class="小按钮" data-操作="读槽" data-槽="' + s.槽 + '">读取</button>' +
            '<button class="小按钮" data-操作="存槽" data-槽="' + s.槽 + '">覆盖保存</button>' +
            '<button class="小按钮 危险" data-操作="删槽" data-槽="' + s.槽 + '">删除</button>' +
            '</div></div>';
    }

    function 打开存档面板() {
        const 表 = 四界.存档.槽列表();
        let html = '<div class="卡正文">4 个槽互相独立；顶栏的「存档」固定写槽①。\n' +
            '保存/覆盖只写已结算的部分，正在吐纳的那一坐不入档。</div>';
        html += '<div class="存档槽列表">';
        表.forEach(function (s) { html += 槽行HTML(s); });
        html += '</div>';
        打开弹窗('存档', html, [
            { 文字: '重开', 点击: function () {
                打开弹窗('重开', '<div class="卡正文">重开会清空当前这一局，确定？</div>', [
                    { 文字: '取消', 点击: 打开存档面板 },
                    { 文字: '确定重开', 主: true, 点击: 重开 }
                ]);
            } },
            { 文字: '关闭', 主: true, 点击: 关闭弹窗 }
        ]);
        const 体 = $('弹窗体');
        体.onclick = function (e) {
            const 钮 = e.target && e.target.closest ? e.target.closest('[data-操作]') : null;
            if (!钮) return;
            const 槽 = parseInt(钮.dataset.槽, 10) || 1;
            const 动 = 钮.dataset.操作;
            if (动 === '存槽') 存到槽(槽, true, 打开存档面板);
            else if (动 === '读槽') { 关闭弹窗(); 读档并渲染(槽); }
            else if (动 === '删槽') 确认删槽(槽);
        };
    }
    界面.打开存档面板 = 打开存档面板;

    /** 二次确认（取消后回到存档面板） */
    function 确认框(标题, 正文, 确认文字, 做, 取消做) {
        打开弹窗(标题, '<div class="卡正文">' + 正文 + '</div>', [
            { 文字: '取消', 点击: 取消做 || 打开存档面板 },
            { 文字: 确认文字, 主: true, 点击: 做 }
        ]);
    }

    function 存到槽(槽, 要确认, 取消做) {
        const 我 = 主控.取();
        if (!我) return;
        const 摘要 = 四界.存档.读槽摘要(槽);
        const 做 = function () {
            const r = 四界.存档.保存到槽(槽, 我);
            界面.提示(r.成功
                ? ('已存到槽' + (槽号[槽 - 1] || 槽) + '（未结算的吐纳不入档）')
                : ('存档失败：' + r.原因));
            /* 面板开着就重画一遍，玩家能立刻看到槽里多了档 */
            if ($('弹窗标题') && $('弹窗标题').textContent === '存档') 打开存档面板();
        };
        if (要确认 && !摘要.空) {
            确认框('覆盖存档',
                '槽' + (槽号[槽 - 1] || 槽) + ' 里已有「' + 转义(摘要.姓名) + ' · ' + 转义(摘要.境界名) +
                ' · ' + 摘要.年龄 + ' 岁」。\n覆盖后原档不可恢复。',
                '覆盖', 做, 取消做 || 关闭弹窗);
            return;
        }
        做();
    }
    界面.存到槽 = 存到槽;

    function 确认删槽(槽) {
        确认框('删除存档',
            '确定删除槽' + (槽号[槽 - 1] || 槽) + ' 的存档？\n删了就找不回来了。',
            '删除', function () {
                四界.存档.删除槽(槽);
                界面.提示('槽' + (槽号[槽 - 1] || 槽) + ' 已删除');
                打开存档面板();
            });
    }

    function 关于弹窗() {
        const 版 = 四界.数据.配置.存档版本 || '—';
        const html = '<div class="卡正文">四界 · 人界 · 万法宗外门\n\n' +
            '· 人界篇：练气 → 化神九层\n' +
            '· 纯原生 HTML/CSS/JS，零依赖、零网络\n' +
            '· 存档在浏览器 localStorage（4 个槽）\n' +
            '· F9 开调试面板；左上角 ☰ 开导航\n</div>';
        打开弹窗('关于', html, [{ 文字: '知道了', 主: true, 点击: 关闭弹窗 }]);
    }

    界面.开抽屉 = 开抽屉;
    界面.关抽屉 = 关抽屉;
    界面.切页 = 切换页;
    界面.当前页 = function () { return 当前页; };
    界面.抽屉开着 = 抽屉开着;

    /** v1.7.14：「休息」也要有一个现实过渡（与打坐同长） */
    /* v1.9.1：休息已接进 运功 管线（开始运功('休息')），这里的独立计时器已删除 */

    /* ---------------- 日志 ----------------
     * v1.1：最新在下（最多 60 条）
     * v1.6.1：只有在“原本就贴底”时才跟随滚动（别把人页子弹到底部）
     * v1.6.2：日志改成框内滚动——跟随的是「日志框」自己的 scrollTop，整页一动不动
     */
    function 渲染日志(我) {
        const 列 = 我.日志 || [];
        // 主控.日志() 用的是 unshift（最新在前），显示上反过来：最新在下
        const 显示 = 列.slice(0, 60).slice().reverse();
        const 框 = $('日志列表');

        // 先量“更新前”框里是否贴底：贴底说明玩家正盯着最新一条，那就把框滚到底；
        // 停在上面（正在翻旧日志）就一律不动。
        const 距底 = 框 ? (框.scrollHeight - 框.scrollTop - 框.clientHeight) : 0;
        const 原本贴底 = 距底 <= 48;

        const 末条 = 显示.length ? 显示[显示.length - 1] : '';
        const 有新增 = (末条 !== 上次末条);

        框.innerHTML = 显示.map(function (l) {
            return '<div>' + 转义(改名(l)) + '</div>';
        }).join('') || '<div class="小字">还没有记录</div>';

        上次日志条数 = 显示.length;
        上次末条 = 末条;

        /* v1.6.2：只滚日志框，绝不碰 #滚动区（整页位置由玩家自己掌握） */
        if (有新增 && 原本贴底 && 框) 框.scrollTop = 框.scrollHeight;
    }
    let 上次日志条数 = 0;
    let 上次末条 = '';

    /* ---------------- 内容区：八个页签各自一个容器（v1.1 需求②） ----------------
     * 为什么改成 8 个容器而不是往一个块里堆：切页签时只要切 display，
     * 页面不会重排、滚动位置也不会丢；同时满足“只渲染当前页、其他 display:none”。
     */
    const 页名单 = ['修炼', '任务', '地图', '背包', '坊市', '执事堂', '秘境', '炼丹', '图鉴'];

    function 渲染内容(我, 汇总) {
        if (我 && 四界.主控 && 四界.主控.封顶道行) 四界.主控.封顶道行(我);   // v1.8.7：渲染前兜底封顶
        /* v1.6.0：两段式重绘——整块重建前先把内容区压到 opacity 0，
         * 在 requestAnimationFrame 里恢复，消掉整块换 DOM 时的那一下白闪。
         * 只碰 style.opacity，不动任何尺寸/颜色/间距。 */
        const 区 = $('内容区');
        if (区 && 区.style) 区.style.opacity = '0';
        const 恢复 = function () {
            const e = $('内容区');
            if (e && e.style) e.style.opacity = '';
        };
        const 生成 = {
            修炼: function () { return 页修炼(我, 汇总); },
            任务: function () { return 页任务(我, 汇总); },
            地图: function () { return 页地图(我); },
            背包: function () { return 页背包(我, 汇总); },
            坊市: function () { return 页坊市(我); },
            执事堂: function () { return 页执事堂(我); },
            秘境: function () { return 页秘境(我, 汇总); },
            炼丹: function () { return 页炼丹(我); },
            图鉴: function () { return 页图鉴(我); }
        };
        页名单.forEach(function (名) {
            const 容器 = $('页-' + 名);
            if (!容器) return;
            if (名 !== 当前页) {
                容器.classList.remove('当前');
                return;                     // 非当前页不渲染，只隐藏
            }
            try { 容器.innerHTML = 改名(生成[名]()); }
            catch (e) { 容器.innerHTML = '<div class="列表项"><div class="项说 红">这一页渲染出错：' + 转义(e.message) + '</div></div>'; }
            容器.classList.add('当前');
        });
        检查结局(我);
        /* v1.6.0 两段式重绘：DOM 换完后在下一帧把 opacity 复原（无 rAF 环境直接复原） */
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(恢复);
        else 恢复();
    }

    /* ---------------- 坐化结局 ---------------- */
    function 检查结局(我) {
        if (!我 || !我.已寿终 || 我.结局已看) return;
        我.结局已看 = true;
        /* v1.29.0：先结传承点，再弹结局 */
        const 得点 = 结算传承(我);
        const 结 = 主控.结局();
        if (!结) return;
        const html = '<div class="卡正文">' + 转义(结.文案) + '</div>' +
            '<div class="列表项">' +
            '<div class="项头"><span class="项名">' + 转义(结.姓名) + '</span><span class="小字">' + 转义(结.类型) + '</span></div>' +
            '<div class="项说">终老境界：' + 转义(结.终老境界) + '</div>' +
            '<div class="项说">享年：' + 结.享年 + ' 岁（寿元 ' + 结.寿元 + '）</div>' +
            '<div class="项说">地点：' + 转义(结.地点) + '</div>' +
            '</div>';
        打开弹窗(结.类型, html + (得点 ? '<div class="项说 金">传承点 +' + 得点 + '（共 ' + 取传承() + '，下一世开局可用）</div>' : ''),
            [{ 文字: '重开一局', 主: true, 点击: 重开新局 }]);
    }

    /** v1.6.4：重开 = 放弃当前这一世，回到开局向导（四个存档槽一律不动） */
    function 重开新局() {
        战斗状态 = null;
        战斗回调 = null;
        待抉择 = null;
        主控.设(null);
        关闭弹窗();
        界面.显示开局();
        界面.提示('已重开一局，存档槽里的旧档还在', { 时长: 2400 });
    }

    /** 二次确认，防误触 */
    function 重开确认() {
        打开弹窗('重开一局',
            '<div class="卡正文">重开会放弃当前这一世的进度：境界、道行、背包、好感全部清零。<br><br>' +
            '四个存档槽里的旧档不会被删，随时可以读回来。</div>',
            [
                { 文字: '取消', 点击: 关闭弹窗 },
                { 文字: '确认重开', 主: true, 点击: 重开新局 }
            ]);
    }

    /** 旧调用（自检/旧代码）保留：现在只是弹确认 */
    function 重开() { 重开确认(); }

    界面.重开新局 = 重开新局;
    界面.重开确认 = 重开确认;

    /* ---------------- 修炼页 ---------------- */
    /* v1.19.0 ⑨：角色内心独白——用一句人话告诉玩家现在该干什么 */
    function 取独白(我) {
        if (!我) return null;
        const 需求 = 数值.道行需求(我.境界阶);
        const 精力 = 我.精力 || 0;
        const 耗 = 四界.角色.打坐精力(我);
        const 主节 = 主控.主线当前 ? 主控.主线当前(我) : null;
        const 主状 = 主控.主线可推进 ? 主控.主线可推进(我) : { 可以: false };
        if (我.已寿终) return { 静: true, 话: '……' };
        if (主节 && 主状.可以) return { 话: '师父交代的「' + 主节.标题 + '」，该去办了。' };
        if (我.道行 >= 需求) return { 话: '道行已足——这道关，该闯了。' };
        if (精力 < 耗) return { 静: true, 话: '气力见底了，先歇一歇罢。' };
        const 剩 = Math.max(0, Math.ceil((需求 - 我.道行) / Math.max(1, 四界.角色.单次打坐收益(我))));
        if (剩 <= 3) return { 话: '只差 ' + 剩 + ' 口气了，再坐一会儿。' };
        return { 静: true, 话: '气沉丹田，再吐纳 ' + 剩 + ' 次，当有进境。' };
    }

    function 页修炼(我, 汇总) {
        const 境界 = 四界.数据.境界.取(我.境界阶);
        const 系 = 四界.角色.灵力系数(我);
        const 收益 = 四界.角色.单次打坐收益(我);
        const 主修 = 我.主修功法 ? 四界.数据.功法.取(我.主修功法) : null;
        const 体质 = 我.体质;
        const 属性文本 = 我.属性.map(function (a) {
            const 点 = (我.灵根 || {})[a] || 0;
            const 品 = 四界.角色.灵根品阶(点);
            return a + ' ' + 点 + '（' + 品.名 + '）';
        }).join('、');

        let 破 = 主控.突破信息(我);

        // 本阶修炼进度（需求⑥）：道行 / 需求 + 百分比 + 进度条
        const 需求 = 数值.道行需求(我.境界阶);
        const 比 = 需求 > 0 ? Math.max(0, Math.min(1, 我.道行 / 需求)) : 0;
        const 单次 = Math.max(1, 四界.角色.单次打坐收益(我));
        const 还需次 = Math.max(0, Math.ceil((需求 - 我.道行) / 单次));
        const 旬每次 = 四界.角色.打坐旬数(我);
        const 每旬天 = 四界.数据.配置.打坐.每旬天数 || 10;
        const 进度块 = [
            '<div class="列表项 进度卡">',
            '<div class="项头"><span class="项名">本阶修炼</span>',
            '<span class="小字">' + 境界.阶名 + ' · 第 ' + 我.境界阶 + ' 阶</span></div>',
            '<div class="进度条"><div class="进度条填" style="width:' + (比 * 100).toFixed(1) + '%"></div></div>',
            '<div class="项说">道行 ' + 数值.格式数值(我.道行) + ' / ' + 数值.格式数值(需求) +
            '（' + (比 * 100).toFixed(1) + '%）</div>',
            /* v1.19.0 ③：分数式进度——「已修 7/13 次」比百分比更好数 */
            (function () {
                const 总次 = Math.max(1, Math.ceil(需求 / 单次));
                const 已次 = Math.min(总次, Math.floor(我.道行 / 单次));
                const 余次 = Math.max(0, 总次 - 已次);
                return '<div class="项说">本阶已修 <b>' + 已次 + '/' + 总次 + ' 次</b>' +
                    (余次 > 0 ? ('，还差 <b>' + 余次 + ' 次</b>') : '，已满') + '</div>';
            })(),
            '<div class="项说">' + (还需次 <= 0
                ? '道行已足，去点「突破」'
                : ('距下次突破还需 ' + 还需次 + ' 次打坐（约 ' + 四界.数值.格式时长(还需次 * 旬每次 * 每旬天) + '）')) + '</div>',
            '<div class="项说">一次打坐：' + 四界.角色.打坐天数(我) + ' 天（' + 旬每次.toFixed(1) + ' 旬），道行 +' + 单次 +
            '，精力 −' + 四界.角色.打坐精力(我) + '，现实 ' + (主控.打坐毫秒() / 1000) + ' 秒</div>',
            (function () {
                const 天 = (四界.数据.配置.天时 || []).filter(function (x) { return x.名 === 我.天时; })[0];
                return 天 ? ('<div class="项说 天时行">天时：<b class="金">' + 转义(天.名) + '</b>　' + 转义(天.说明) + '</div>') : '';
            })(),
            '</div>'
        ].join('');

        // v1.19.0 ⑦：任务卡四件套——章节立绘位 / 一句话 / 进度 (0/1) / 奖励预览 / 角色口吻按钮
        const 主节 = 主控.主线当前(我);
        const 主状 = 主控.主线可推进(我);
        let 主线块;
        if (主节) {
            const 章字 = String(主节.章节 || '道').slice(-1);
            const 进度行 = [];
            const 阶成 = (我.境界阶 || 1) >= 主节.阶下限;
            进度行.push('<div class="任务进度项 ' + (阶成 ? '成' : '缺') + '"><span>境界</span><span>' +
                '需 ' + 转义(四界.数据.境界.取(主节.阶下限).阶名) +
                (阶成 ? ' ✓' : ('（现 ' + 转义(四界.数据.境界.取(我.境界阶).阶名) + '）')) + '</span></div>');
            if (主节.道行比 > 0) {
                const 备 = 数值.道行需求(我.境界阶);
                const 现比 = 备 > 0 ? (我.道行 || 0) / 备 : 0;
                const 够 = 现比 >= 主节.道行比;
                进度行.push('<div class="任务进度项 ' + (够 ? '成' : '缺') + '"><span>本阶道行</span><span>' +
                    Math.floor(Math.min(1, 现比) * 100) + '% / ' + Math.round(主节.道行比 * 100) + '%' +
                    (够 ? ' ✓' : '') + '</span></div>');
            }
            (主节.需要物品 || []).forEach(function (x) {
                const 类 = x.类型 || '材料';
                const 要 = x.数量 || 1;
                const 有 = Math.min(要, 四界.角色.查物品数量(我, 类, x.编号));
                进度行.push('<div class="任务进度项 ' + (有 >= 要 ? '成' : '缺') + '"><span>' +
                    转义(四界.角色.物品名称(类, x.编号)) + '</span><span>' + 有 + '/' + 要 +
                    (有 >= 要 ? ' ✓' : '') + '</span></div>');
            });
            (主节.需要标记 || []).forEach(function (m) {
                const 有 = (我.标记 || []).indexOf(m) >= 0;
                进度行.push('<div class="任务进度项 ' + (有 ? '成' : '缺') + '"><span>' + 转义(m) + '</span><span>' +
                    (有 ? '已办 ✓' : '未办') + '</span></div>');
            });
            const 奖串 = String(主节.奖励文本 || '').split(/\s+/).filter(function (x) {
                return x && x.indexOf('标记:') !== 0 && x.indexOf('标记：') !== 0;
            });
            主线块 = [
                '<div class="列表项 主线卡">',
                '<div class="任务卡头">',
                '<div class="任务牌">' + 转义(章字) + '</div>',
                '<div class="任务头文"><div class="项名">道途 · ' + 转义(主节.章节) + '</div>',
                '<span class="小字">' + (主节.镇口纪 ? ('镇口纪 ' + 转义(主节.镇口纪) + '｜') : '') +
                '第 ' + (主节.编号 || '?') + ' 段 · ' + 转义(主节.标题) + '</span></div>',
                '</div>',
                '<div class="任务话">' + 转义(主节.正文) + '</div>',
                (主节.分支组 ? '<div class="项说 分支行">世界线分歧：这一步会选一条支线，选过的不会被另一条覆盖。</div>' : ''),
                '<div class="任务进度表">' + 进度行.join('') + '</div>',
                (奖串.length ? '<div class="小字 奖励头">奖励预览</div><div class="奖励预览">' + 奖串.map(function (x) {
                    return '<span class="奖片">' + 转义(x) + '</span>';
                }).join('') + '</div>' : ''),
                '<div class="项操作"><button class="小按钮" data-操作="主线"' + (主状.可以 ? '' : ' disabled') + '>' +
                '推进主线<span class="按钮副">' +
                (主状.可以 ? '徒儿这就去' : 转义((主状.原因 || [])[0] || '条件不足')) + '</span></button></div>',
                '</div>'
            ].join('');
        } else {
            主线块 = '<div class="列表项 主线卡"><div class="项说">主线已追平（本版只到金丹）</div></div>';
        }

        /* v1.10.0：听道间隔改读 配置.听道.间隔天数（30 → 45），不再写死 30 */
        const 听道配 = 四界.数据.配置.听道 || { 间隔天数: 45 };
        const 听道间隔 = 听道配.间隔天数 || 45;
        const 听道差 = (我.天数 || 0) - (我.听道日 === undefined ? -99999 : 我.听道日);
        const 听道可 = 听道差 >= 听道间隔;
        const 听道块 = '<div class="列表项"><div class="项头"><span class="项名">听道</span>' +
            '<span class="小字">' + (听道可 ? '可听' : ('还要 ' + Math.ceil(听道间隔 - 听道差) + ' 天')) + '</span></div>' +
            '<div class="项说">执事或长老讲道，听一场道行与心境都有长进（每 ' + 听道间隔 + ' 天一次）</div>' +
            '<div class="项操作"><button class="小按钮" data-操作="听道"' + (听道可 ? '' : ' disabled') + '>听道（1 天）</button></div></div>';

        const 独白 = 取独白(我);
        return [
            (独白 ? ('<div class="独白' + (独白.静 ? ' 静' : '') + '"><span class="独白名">' + 转义(我.姓名 || '无名') +
                ' · 心中所想</span>' + 转义(独白.话) + '</div>') : ''),
            进度块,
            主线块,
            听道块,
            '<div class="状态格">' + 属性格HTML + '</div>',
            '<div class="列表项">',
            '<div class="项头"><span class="项名">' + 境界.阶名 + '</span>',
            '<span class="小字">' + 境界.大境界 + '｜第 ' + 我.境界阶 + ' / ' + (四界.数据.配置.开放最高阶 || 36) + ' 阶（当前版本上限）</span></div>',
            '<div class="项说">灵根：' + 属性文本 + '</div>',
            '<div class="项说">修炼 ×' + 系.灵根倍率.toFixed(2) + ' ÷ 经验 ×' + 系.经验倍率 +
            ' = ×' + 系.五行系数.toFixed(2) + '｜资质 ×' + 系.资质系数.toFixed(2) + '</div>',
            '<div class="项说">打坐一次（' + 四界.角色.打坐天数(我) + ' 天）道行 +' + 收益 + '，精力 −' + 四界.角色.打坐精力(我) + '</div>',
            '</div>',

            '<div class="列表项">',
            '<div class="项头"><span class="项名">主修功法</span></div>',
            主修 ? ('<div class="项说">' + 主修.名称 + '（' + 主修.属性 + '·' + 主修.类别 + '·' + 主修.阶 + '阶）</div>' +
                '<div class="项说">' + 主修.文本 + '</div>') : '<div class="项说">当前没有主修功法</div>',
            '<div class="项说">加成：伤害 +' + 数值.百分比显示(汇总.伤害加成) +
            '｜修炼 +' + 数值.百分比显示(汇总.修炼加成) +
            '｜减伤 +' + 数值.百分比显示(汇总.减伤) + '</div>',
            '</div>',

            '<div class="列表项">',
            '<div class="项头"><span class="项名">体质</span></div>',
            '<div class="项说">' + (体质 ? (体质.名称 + '（' + 体质.档位 + (体质.属性 ? '·' + (Array.isArray(体质.属性) ? 体质.属性.join('+') : 体质.属性) : '') + '）') : '未觉醒体质（凡体）') + '</div>',
            '<div class="项说">' + (体质 ? 体质.加成.map(function (b) {
                return b.类型 + ' +' + 数值.百分比显示(b.值);
            }).join('｜') : '按资质掷骰决定，资质越高越容易觉醒高体质') + '</div>',
            '</div>',

            '<div class="列表项">',
            '<div class="项头"><span class="项名">突破</span></div>',
            '<div class="项说">' + (破.已到上限 ? ('★ ' + 主控.上限提示()) :
                (破.是大境界 ? ('★ 大境界突破（砦颈）：' + 破.初阶名 + ' → ' + 破.下一阶名 + '——不豫丹硬冲成功率只有三四成')
                    : ('小境界升层：' + 破.初阶名 + ' → ' + 破.下一阶名))) + '</div>',
            '<div class="项说">基础成功率 ' + 数值.百分比显示(破.基础成功率) +
            (破.是大境界 ? ('＋心境修正 ' + (破.心境修正 >= 0 ? '+' : '') + 数值.百分比显示(破.心境修正)) : '') +
            '｜失败累计 +' + 数值.百分比显示(破.失败累计) +
            (破.是大境界 ? ('｜丹药 +' + 数值.百分比显示(破.单颗丹药) + '/颗（最多 ' + 破.丹药上限 + ' 颗）') : '｜小境界不能用突破丹') + '</div>',
            '<div class="项说">道行 ' + 数值.格式数值(我.道行) + ' / ' + 数值.格式数值(破.需求) +
            (破.是否够道行 ? '' : '（不足）') + '</div>',
            '</div>'
        ].join('');
    }

    /* ---------------- 地图页 ----------------
     * v1.9.1（需求③）：只渲染「境界够」或「去过」的地点——未解锁的完全不渲染（不是灰掉）。
     * 数据表一个字节不动，只做渲染前过滤；去过 = 角色.去过（防突破失败退层后旧地消失）。
     */
    function 页地图(我) {
        const 列 = 四界.数据.地图.地点;
        const 去过表 = {};
        (Array.isArray(我.去过) ? 我.去过 : []).forEach(function (名) { 去过表[名] = true; });
        const 可去 = function (d) { return 我.境界阶 >= d.解锁阶 || 去过表[d.名] === true || 我.地点 === d.名; };
        const 显列 = 列.filter(可去);
        const 境界可去数 = 列.filter(function (d) { return 我.境界阶 >= d.解锁阶; }).length;

        let html = '';
        const 当前地 = 四界.数据.地图.按名取(我.地点);
        const 产 = (当前地 && 当前地.产出) || [];
        const 类型 = (当前地 && 当前地.类型) || '普通';
        const 探险配 = 主控.探险配置 ? 主控.探险配置() : { 冷却天数: 15, 天数: 3 };
        const 探险剩 = 主控.探险冷却剩 ? 主控.探险冷却剩(我) : 0;
        const 采 = 主控.可开采 ? 主控.可开采(我) : { 可以: false };
        const 采剩 = 主控.开采冷却剩 ? 主控.开采冷却剩(我) : 0;
        const 能采 = (类型 === '矿脉' || 类型 === '森林');

        html += '<div class="分区标题">当前地点 · ' + 转义(我.地点) + '</div>';
        html += '<div class="列表项">' +
            '<div class="项说">可采集：' + (产.length ? 转义(产.join('、')) : '无') +
            (能采 ? '｜本处是' + 类型 + '，可开采' : '') + '</div>' +
            '<div class="项说 小字">采集 1 天 / 精力 10；探险 ' + 探险配.天数 + ' 天 / 精力 15（' + 探险配.冷却天数 + ' 天一趟' +
            (探险剩 > 0 ? '，还要 ' + 探险剩 + ' 天' : '') + '）' +
            (能采 ? '；开采 2 天 / 精力 12（' + (四界.数据.配置.开采.冷却天数 || 3) + ' 天一趟' + (采剩 > 0 ? '，还要 ' + 采剩 + ' 天' : '') + '）' : '') +
            '</div>' +
            '<div class="项操作">' +
            '<button class="小按钮" data-操作="采集"' + (产.length ? '' : ' disabled') + '>采集</button>' +
            (能采 ? '<button class="小按钮" data-操作="开采"' + (采.可以 ? '' : ' disabled') + '>' +
                (采剩 > 0 ? ('开采（还要 ' + 采剩 + ' 天）') : '开采') + '</button>' : '') +
            '<button class="小按钮" data-操作="探险"' + (探险剩 > 0 ? ' disabled' : '') + '>' +
            (探险剩 > 0 ? ('探险（还要 ' + 探险剩 + ' 天）') : (类型 === '妖兽巢' ? '猎兽（必遇妖兽）' : '探险')) + '</button>' +
            '</div></div>';

        html += '<div class="项说 小字 地图统计">当前境界可去 ' + 境界可去数 + ' 处</div>';

        const 格分区 = {};
        显列.forEach(function (d) { (格分区[d.区域] = 格分区[d.区域] || []).push(d); });
        ['外门', '内门', '外域'].forEach(function (区名) {
            if (!格分区[区名]) return;
            html += '<div class="地图块"><div class="地图块头">' + 区名 +
                '<span class="小字">灵气 ×' + 四界.数据.地图.区域灵气[区名] + '</span></div><div class="地图格网">';
            格分区[区名].forEach(function (d) {
                const 可 = 我.境界阶 >= d.解锁阶;
                const 在 = 我.地点 === d.名;
                html += '<button class="地图格' + (在 ? ' 当前' : '') + (可 ? '' : ' 锁定') + '" data-地点="' + 转义(d.名) + '">' +
                    '<span class="地图格名">' + 转义(d.名.replace(/^[^·]+·/, '')) + '</span>' +
                    '<span class="地图格小">' + (可 ? ('危 ' + d.危险) : '🔒') + '</span>' +
                    '</button>';
            });
            html += '</div></div>';
        });
        html += '<div class="列表项"><div class="项说 小字">点格子看介绍；「前往」即可过去。</div></div>';
        return html;
    }

    /* ---------------- 背包页 ---------------- */
        /* v1.4.3：身上装备固定四部位，做成 2×2 方格（点格子看详情） */
    
        /** 品质 → 色系类名：凡=灰 / 玄=蓝 / 地=紫 / 天=金 / 半仙·仙=红 */

    /** v1.8.10：地点详情弹窗（介绍 / 相邻 / 往后 4 站 / 前往） */
    function 打开地点详情(名) {
        const 我 = 主控.取();
        const d = 四界.数据.地图.按名取(名);
        if (!d || !我) return;
        const 可 = 我.境界阶 >= d.解锁阶;
        const 同区 = (四界.数据.地图.地点 || []).filter(function (x) { return x.区域 === d.区域; });
        const i = 同区.indexOf(d);
        const 邻 = [];
        if (同区[i - 1]) 邻.push(同区[i - 1].名);
        if (同区[i + 1]) 邻.push(同区[i + 1].名);
        const 排序 = (四界.数据.地图.地点 || []).slice().sort(function (a, b) { return a.解锁阶 - b.解锁阶; });
        const 位 = 排序.indexOf(d);
        const 往后 = 排序.slice(位 + 1, 位 + 5);
        const html = '<div class="卡正文">' + 转义(d.说明 || '') + '</div>' +
            '<div class="列表项">' +
            '<div class="项说">' + 转义(d.区域 + ' · 灵气 ×' + 四界.数据.地图.区域灵气[d.区域] + ' · 危险 ' + d.危险) + '</div>' +
            '<div class="项说">产出：' + 转义((d.产出 && d.产出.length) ? d.产出.join('、') : '无') + '</div>' +
            '<div class="项说">解锁：' + 转义(四界.数据.境界.取(d.解锁阶).阶名) + (可 ? '（已解锁）' : '（未解锁）') + '</div>' +
            (邻.length ? '<div class="项说">相邻：' + 转义(邻.join(' / ')) + '</div>' : '') +
            (往后.length ? '<div class="项说">往后：' + 往后.map(function (x) {
                return 转义(x.名) + '（' + 四界.数据.境界.取(x.解锁阶).阶名 + '）';
            }).join(' → ') + '</div>' : '') +
            '</div>';
        const 脚 = [{ 文字: '关闭', 点击: 关闭弹窗 }];
        if (可) 脚.push({ 文字: '前往', 主: true, 点击: function () {
            关闭弹窗();
            const r = 主控.移动(名);
            界面.提示(r.消息, { 警告: !r.成功 });
            界面.渲染();
        } });
        打开弹窗(名, html, 脚);
    }

    const 装备部位 = ['武器', '衣物', '靴', '饰物'];

    function 品质类(品质) {
        if (品质 === '玄') return '玄';
        if (品质 === '地') return '地';
        if (品质 === '天') return '天';
        if (品质 === '半仙' || 品质 === '仙') return '仙';
        return '凡';
    }

    /** 当前穿戴着的实例表：{ 实例id: true }（四宫格 + 背包过滤共用） */
    function 已穿编号表(我) {
        const 表 = {};
        装备部位.forEach(function (部位) {
            const id = 我.装备 && 我.装备[部位];
            if (id) 表[id] = true;
        });
        return 表;
    }

    /** v1.53.1：取该件装备的美术图（内联 base64）；没有图就返回空串，界面自然退回纯文字 */
    function 装备美术(装) {
        const 表 = (四界.装备图标 || {});
        const 名 = 装 && 装.名称 ? String(装.名称) : '';
        if (!名) return '';
        if (表[名]) return 表[名];
        /* 兼容“玄霜·神锋 Lv12”这种带后缀的实例名 */
        const 基 = 名.replace(/\s*[｜|]?\s*Lv\s*\d+\s*$/i, '').trim();
        return 表[基] || '';
    }

    /** 身上装备 2×2 四宫格：空位虚线灰框，有装备按品阶上色 */
    function 身上装备格HTML(我) {        let html = '<div class="分区标题">身上装备</div>';
        html += '<div class="装备格">';
        装备部位.forEach(function (部位) {
            const id = 我.装备 ? 我.装备[部位] : '';
            const 装 = id ? 四界.角色.装备表项(我, id) : null;
            /* v1.53.2：有美术图的装备，右侧摆一张完整不透明的图标（原底色当卡面），文字区给它让位 */
            const 图 = 装 ? 装备美术(装) : '';
            const 类 = '装备格格' + (装 ? (' 品-' + 品质类(装.品质)) : ' 空') + (图 ? ' 有图' : '');
            html += '<button type="button" class="' + 类 + '" data-操作="看装备" data-部位="' + 部位 + '">';
            if (图) {
                html += '<span class="格图" style="background-image:url(' + 图 + ')"></span>';
            }
            html += '<span class="格部位">' + 部位 + '</span>';
            html += '<span class="格名">' + (装 ? 转义(装.名称) : '空') + '</span>';
            if (装) {
                /* v1.20.1：把格子右边那一大片空处用起来——写属性的、写词条的 */
                html += '<span class="格品">' + 转义(装.品质) + '品' +
                    (装.品质 ? ' · Lv' + (装.Lv || 1) : '') +
                    (装.词条 && 装.词条.length ? ' · 特殊' : '') + '</span>';
                html += '<span class="格述">' + 属性文本(装.属性) +
                    ((装.百分比 && 装.百分比.length) ? '｜' + 装.百分比.map(function (p) {
                        return 转义(p.类型) + '+' + 数值.百分比显示(p.值, 0);
                    }).join('、') : '') + '</span>';
                if (装.主词条 && 装.主词条.类型) {
                    html += '<span class="格述 主词条">主词条：' + 转义(装.主词条.类型) + ' +' + 数值.格式数值(装.主词条.值) + '</span>';
                }
                if (装.副词条 && 装.副词条.length) {
                    html += '<span class="格述 副词条">副词条：' + 装.副词条.map(function (x) {
                        return 转义(x.名 || x.类型) + ' +' + (x.固定 ? 数值.格式数值(x.值) : 数值.百分比显示(x.值, 1));
                    }).join('｜') + '</span>';
                }
                if (装.词条 && 装.词条.length) {
                    html += '<span class="格述 红">特殊：' + 装.词条.map(function (t) { return 转义(t.类型); }).join('、') + '</span>';
                } else if (装.说明) {
                    html += '<span class="格述 淡">' + 转义(String(装.说明).replace(/\s*[｜|]\s*Lv\s*\d+\s*$/, '')) + '</span>';
                }
            } else {
                html += '<span class="格述 淡">这一格还空着 —— 去坊市买、去锻造做，或打怪掉一件</span>';
            }
            html += '</button>';
        });
        html += '</div>';
        /* v1.19.0 ⑩：一键装备——按战力自动挑四件最优（只换比现在好的） */
        html += '<div class="一键装备行"><button class="小按钮" data-操作="一键装备">一键装备</button>' +
            '<span class="小字">按战力自动挑四个部位的最优解（锻造/拾获的装备换了记得点一下）</span></div>';
        return html;
    }

    /** v1.19.0 ⑩：一键装备——四个部位各自试算，只换比当前「综合战力」高的那件 */
    function 执行一键装备() {
        const 我 = 主控.取();
        if (!我) return { 消息: '没有角色' };
        const 部位列 = ['武器', '衣物', '靴', '饰物'];
        const 档表 = (四界.数据.配置.装备 && 四界.数据.配置.装备.境界档) || {};
        const 列 = 四界.角色.背包装备(我).filter(function (x) { return !!x.表项; });
        const 评 = function (表) {
            const 仿 = Object.assign({}, 我, { 装备: 表 });
            const 汇 = 四界.角色.计算属性(仿);
            return (汇.战力 || 0) + (汇.攻击力 || 0) * 0.001;
        };
        const 现表 = Object.assign({}, 我.装备 || {});
        let 现分 = 评(现表);
        const 选 = [];
        部位列.forEach(function (部位) {
            const 候 = 列.filter(function (行) {
                const 装 = 行.表项;
                if (装.部位 !== 部位) return false;
                const 档 = 档表[装.档];
                return !档 || (我.境界阶 >= (档.起阶 || 1));
            });
            let 最优 = null, 最优分 = 现分;
            候.forEach(function (行) {
                const id = 行.实例 ? 行.实例.id : (行.项 ? (行.项.实例Id || 行.项.编号) : '');
                if (!id) return;
                const 试表 = Object.assign({}, 现表);
                试表[部位] = id;
                const s = 评(试表);
                if (s > 最优分 + 1e-6) { 最优分 = s; 最优 = { id: id, 名: (行.表项.名称 || id) }; }
            });
            if (最优) { 现表[部位] = 最优.id; 现分 = 最优分; 选.push(最优); }
        });
        if (!选.length) return { 消息: '已经是最优配置，没有更合适的可换' };
        const 名 = [];
        选.forEach(function (x) {
            const r = 主控.穿戴(x.id);
            if (r && r.成功) 名.push(x.名);
        });
        return { 消息: 名.length ? ('一键装备：' + 名.join('、')) : '没能换上（境界或背包状态变了）' };
    }

    /** 装备详情弹层：有装备 → 名称/品阶/部位/属性/词条 + 卸下；空位 → 一句提示 */
    function 打开装备详情(部位) {
        const 我 = 主控.取();
        const id = 我.装备 ? 我.装备[部位] : '';
        const 装 = id ? 四界.角色.装备表项(我, id) : null;
        if (!装) {
            打开弹窗(部位 + ' · 空', '<div class="卡正文">该部位没有装备</div>',
                [{ 文字: '关闭', 主: true, 点击: 关闭弹窗 }]);
            return;
        }
        let 体 = '<div class="卡正文">';
        体 += '<div class="详情行"><span>品阶</span><b class="品-' + 品质类(装.品质) + '">' + 转义(装.档) + '境 · ' + 转义(装.品质) + '品 · Lv' + (装.Lv || 1) + '</b></div>';
        体 += '<div class="详情行"><span>部位</span><b>' + 转义(装.部位) + '</b></div>';
        体 += '<div class="详情行"><span>属性</span><b>' + 属性文本(装.属性) + '</b></div>';
        if (装.主词条 && 装.主词条.类型) {
            体 += '<div class="详情行"><span>主词条</span><b class="品-' + 品质类(装.品质) + '">' +
                转义(装.主词条.类型) + ' +' + 数值.格式数值(装.主词条.值) +
                ' <span class="小字">（同类装备里固定强化这一条，数值已含在属性里）</span></b></div>';
        }
        if (装.百分比 && 装.百分比.length) {
            体 += '<div class="详情行"><span>百分比</span><b>' + 装.百分比.map(function (p) {
                return 转义(p.类型) + '+' + 数值.百分比显示(p.值, 0);
            }).join('、') + '</b></div>';
        }
        if (装.副词条 && 装.副词条.length) {
            体 += '<div class="详情行"><span>副词条</span><b>' + 装.副词条.map(function (x) {
                return 转义(x.名 || x.类型) + ' +' + (x.固定 ? 数值.格式数值(x.值) : 数值.百分比显示(x.值, 1));
            }).join('、') + '</b></div>';
        }
        if (装.词条 && 装.词条.length) {
            体 += '<div class="详情行"><span>特殊</span><b class="红">' + 装.词条.map(function (t) {
            return 转义(t.类型) + (t.稀有度 ? '（' + 转义(t.稀有度) + '·' + (t.档 || 1) + '阶）' : '');
        }).join('、') + '</b></div>';
        /* v1.23.0：每条词条写清楚它到底干什么 */
        装.词条.forEach(function (t) {
            if (!t.说明) return;
            体 += '<div class="项说 词条说明">· ' + 转义(t.类型) + '：' + 转义(t.说明) + '</div>';
        });
        }
        体 += '</div>';
        if (装.说明) 体 += '<div class="项说">' + 转义(装.说明) + '</div>';
        /* v1.22.0：每件装备都给出「该等级的区间」与地位置 — 玩家一眼知道这件是好是坏 */
        try {
            const 清单项 = 四界.数据.装备.取(装.编号);
            const 区间 = (四界.角色.装备区间 && 清单项) ? 四界.角色.装备区间(清单项) : {};
            const 键 = Object.keys(区间);
            if (键.length) {
                体 += '<div class="小字 区间标题">本件在「' + 转义(装.档) + '·Lv' + (装.Lv || 1) + '」的区间</div>';
                键.forEach(function (k) {
                    const 低 = 区间[k][0], 高 = 区间[k][1], 本 = (装.属性 || {})[k] || 0;
                    const 比 = 高 > 低 ? Math.max(0, Math.min(1, (本 - 低) / (高 - 低))) : 0;
                    const 档 = 比 >= 0.85 ? '极品' : (比 >= 0.6 ? '上品' : (比 >= 0.35 ? '中品' : '下品'));
                    体 += '<div class="详情行"><span>' + 转义(k) + '</span><b>' +
                        数值.格式数值(本) + '　<span class="小字">' + 数值.格式数值(低) + '—' + 数值.格式数值(高) +
                        '（' + Math.round(比 * 100) + '%，' + 档 + '）</span></b></div>';
                });
            }
        } catch (e) { }
        if (装.价格) 体 += '<div class="项说">市价 ' + 数值.格式灵石(装.价格) + '｜回收 ' + 数值.格式灵石(主控.卖出价('装备', id)) + '</div>';
        打开弹窗(装.名称, 体, [
            { 文字: '升阶（吃 2 件）', 点击: function () {
                const r = 主控.升级装备(id);
                关闭弹窗(); 界面.渲染(); 界面.提示(r.消息, { 警告: !r.成功 });
            } },
            (装.副词条 && 装.副词条.length ? { 文字: '重铸词条', 点击: function () {
                const r = 主控.重铸副词条(id, -1);
                关闭弹窗(); 界面.渲染(); 界面.提示(r.消息, { 警告: !r.成功 });
            } } : null),
            (装.副词条 && 装.副词条.length >= 2 ? { 文字: '重铸·锁第1条', 点击: function () {
                const r = 主控.重铸副词条(id, 0);
                关闭弹窗(); 界面.渲染(); 界面.提示(r.消息, { 警告: !r.成功 });
            } } : null),
            { 文字: '卸下', 点击: function () {
                const r = 主控.卸下(部位);
                关闭弹窗();
                界面.渲染();
                界面.提示(r.消息);
            } },
            { 文字: '关闭', 主: true, 点击: 关闭弹窗 }
        ].filter(Boolean));
    }
    界面.打开装备详情 = 打开装备详情;

    function 页背包(我, 汇总) {
        /* v1.9.1（需求⑦）：属性区重做——一个卡片框、不划线、两列纵向流式、分三段。
         * 数值口径一个都没动，只是排版变了（百分号/正负号依旧跟原样）。
         */
        const 段表 = [
            { 名: '根基', 项: [                                   // v1.21.0：精神并入悟性，不再单列
                ['精血', 数值.格式数值(汇总.基础属性.气血)],
                ['悟性', 数值.格式数值(汇总.基础属性.悟性)],
                ['根骨', 数值.格式数值(汇总.基础属性.根骨)]
            ] },
            { 名: '基础', 项: [
                ['攻伐', 数值.格式数值(汇总.攻击力)],
                ['精血', 数值.格式数值(汇总.气血上限)],
                ['真元', 数值.格式数值(汇总.蓝量上限)],
                /* v1.21.0：护体（防御力）与防御%合成一行，玩家不用再比两个数 */
                ['护体', 数值.格式数值(汇总.防御力) + '（减免 ' + 数值.百分比显示(汇总.防御百分比) + '）'],
                ['身法', 数值.格式小数(汇总.速度, 1)],
                /* v1.22.0：五行抗性已经算好了（灵根抗性表），以前一直没露出来 */
                ['五行抗性', (function () {
                    const 表 = 汇总.属性抗性 || {};
                    const 有 = (我.属性 || []).filter(function (a) { return 表[a]; });
                    if (!有.length) return '—';
                    return 有.map(function (a) { return a + ' ' + 数值.百分比显示(表[a], 0); }).join('｜');
                })()]
            ] },
            { 名: '战斗', 项: [
                ['命中', 数值.百分比显示((汇总.命中 || 0.9) - 0.9, 1) + '（基础 90%）'],
                ['闪避', 数值.百分比显示(汇总.闪避 || 0)],
                ['破防', 数值.格式数值(汇总.破防 || 0)],
                ['反伤', 数值.百分比显示(汇总.反伤 || 0, 1)],
                ['吸血', 数值.百分比显示(汇总.吸血 || 0, 1)],
                ['暴击抵抗', 数值.百分比显示(汇总.暴击抵抗 || 0, 1)],
                ['韧性', 数值.百分比显示(汇总.韧性 || 0, 1)],
                ['卸力', 数值.百分比显示(汇总.减伤)],
                ['伤害加成', '+' + 数值.百分比显示(汇总.伤害加成)],
                /* v1.21.0：暴击率与暴伤合成一行 */
                ['暴击', 数值.百分比显示(汇总.暴击率 || 0) + '（×' +
                    Math.round((1.5 + (汇总.暴击效果 || 0)) * 100) + '% 伤害）'],
                ['武器伤害', 数值.格式数值(汇总.武器伤害)]
            ] },
            { 名: '修炼', 项: [
                ['修炼', '+' + 数值.百分比显示(汇总.修炼加成)]
            ] }
        ];
        let html = '<div class="分区标题">属性</div>';
        /* v1.19.0 ⑥：默认只露 4 条（攻/防/血/蓝），其余收进「属性≡」下钻；
         * 注：折叠类放在外层包装上，内层仍保留 class="属性板" 原样（自检断言要求它存在）。 */
        html += '<div class="属性速览">' +
            '<div class="速览项"><span class="速览名">攻伐</span><b class="速览值">' + 数值.格式数值(汇总.攻击力) + '</b></div>' +
            '<div class="速览项"><span class="速览名">防御</span><b class="速览值">' + 数值.格式数值(汇总.防御力) + '</b></div>' +
            '<div class="速览项"><span class="速览名">气血</span><b class="速览值">' + 数值.格式数值(汇总.气血上限) + '</b></div>' +
            '<div class="速览项"><span class="速览名">蓝量</span><b class="速览值">' + 数值.格式数值(汇总.蓝量上限) + '</b></div>' +
            '</div>';
        html += '<div class="速览行"><span class="小字">战力 ' + 数值.格式数值(汇总.战力) +
            '　·　灵根 / 功法 / 评分这些细则都在「属性 ≡」里</span>' +
            '<button class="小按钮" data-操作="属性展开">' + (属性展开 ? '收起 ▴' : '属性 ≡') + '</button></div>';
        html += '<div class="属性折' + (属性展开 ? '' : ' 收起') + '"><div class="属性板">';
        {
            const 盘 = 数值.评分({ 武器伤害: 汇总.攻击力 || 汇总.武器伤害, 蓝量: 汇总.蓝量上限, 速度: 汇总.速度, 气血: 汇总.气血上限, 防御力: 汇总.防御力, 防御百分比: 汇总.防御百分比 });
            html += '<div class="属性段"><div class="属性段名">评分</div>' +
                '<div class="属性行"><span class="属性行名">攻击评分</span><b class="属性行值">' + 盘.攻 + '</b></div>' +
                '<div class="属性行"><span class="属性行名">生存评分</span><b class="属性行值">' + 盘.生 + '</b></div></div>';
        }
        段表.forEach(function (段) {
            html += '<div class="属性段"><div class="属性段名">' + 段.名 + '</div>';
            段.项.forEach(function (x) {
                html += '<div class="属性行"><span class="属性行名">' + x[0] + '</span><b class="属性行值">' + x[1] + '</b></div>';
            });
            html += '</div>';
        });
        html += '</div></div>';   // 属性板 / 属性折
        html += 身上装备格HTML(我);

        /* v1.27.0：套装——以前只在计算里生效，玩家看不到；现在把 2件/4件 摆出来 */
        {
            const 套列 = (汇总.套装 || []).slice().sort(function (a, b) { return b.件数 - a.件数; });
            html += '<div class="分区标题">套装</div>';
            if (!套列.length) {
                html += '<div class="小字">暂时没有穿套装（同名同源装备凑 2 件起生效）</div>';
            } else {
                套列.forEach(function (s) {
                    const 二成 = s.件数 >= 2, 四成 = s.件数 >= 4;
                    const 文 = function (列) {
                        return 列.map(function (b) { return 转义(b.类型) + ' +' + 数值.百分比显示(b.值); }).join('、');
                    };
                    html += '<div class="列表项 套装卡">';
                    html += '<div class="项头"><span class="项名">' + 转义(s.显示名) + '</span>' +
                        '<span class="小字">' + s.件数 + ' / 4 件' + (s.属性 ? '｜' + 转义(s.属性) + '系' : '') + '</span></div>';
                    if (s.二件.length) {
                        html += '<div class="任务进度项 ' + (二成 ? '成' : '缺') + '"><span>二件套：' + 文(s.二件) + '</span><span>' +
                            (二成 ? '已激活 ✓' : ('还差 ' + (2 - s.件数) + ' 件')) + '</span></div>';
                    }
                    if (s.四件.length) {
                        html += '<div class="任务进度项 ' + (四成 ? '成' : '缺') + '"><span>四件套：' + 文(s.四件) + '</span><span>' +
                            (四成 ? '已激活 ✓' : ('还差 ' + (4 - s.件数) + ' 件')) + '</span></div>';
                    }
                    html += '</div>';
                });
            }
        }

        /* v1.4.3：已穿戴的装备不再出现在背包列表（展示层过滤）
         * v1.14.0：改成按实例列，一件一行 */
        const 装备列 = 四界.角色.背包装备(我).filter(function (x) { return !!x.表项; });
        html += '<div class="分区标题">背包装备</div>';
        if (!装备列.length) html += '<div class="小字">没有未穿戴的装备</div>';
        // v1.7.21：按部位→品质排序并分组
        const 部序 = { 武器: 0, 衣物: 1, 靴: 2, 饰物: 3 };
        const 品序 = { 凡: 0, 玄: 1, 地: 2, 天: 3 };
        装备列.sort(function (a, b) {
            const A = a.表项 || {}, B = b.表项 || {};
            return ((部序[A.部位] === undefined ? 9 : 部序[A.部位]) - (部序[B.部位] === undefined ? 9 : 部序[B.部位])) ||
                ((品序[B.品质] || 0) - (品序[A.品质] || 0));
        });
        let 上部位 = '';
        装备列.forEach(function (行) {
                const 装 = 行.表项;
                const id = 行.实例 ? 行.实例.id : (行.项.实例Id || 行.项.编号);
                if (装.部位 !== 上部位) {
                    上部位 = 装.部位;
                    html += '<div class="小字 部位头">' + 转义(上部位) + '</div>';
                }
                const 可穿 = 我.境界阶 >= 四界.数据.配置.装备.境界档[装.档].起阶;
                html += '<div class="列表项' + (可穿 ? '' : ' 不可用') + '">';
                html += '<div class="项头"><span class="项名">' + 转义(装.名称) + '（Lv' + (装.Lv || 1) + '）</span>';
                html += '<span class="项价">卖 ' + 数值.格式灵石(主控.卖出价('装备', id)) + '</span></div>';
                html += '<div class="项说">' + 装.档 + '境·' + 装.品质 + '品·' + 装.部位 + '｜' + 属性文本(装.属性) + '</div>';
                {
                    const 清单项 = 四界.数据.装备.取(装.编号);
        const 区间 = (四界.角色.装备区间 && 清单项) ? 四界.角色.装备区间(清单项) : {};
        const 区间行 = Object.keys(区间).map(function (k) {
            return k + ' ' + 数值.格式数值(区间[k][0]) + '–' + 数值.格式数值(区间[k][1]) +
                '（本件 ' + 数值.格式数值((装.属性 || {})[k] || 0) + '）';
        }).join('｜');
        const 本分 = 数值.评分(装.属性 || {});
                    const 已穿id = 我.装备 && 我.装备[装.部位];
                    const 已穿装 = 已穿id ? 四界.角色.装备表项(我, 已穿id) : null;
                    const 旧分 = 已穿装 ? 数值.评分(已穿装.属性 || {}) : { 攻: 0, 生: 0 };
                    const 箭 = function (a, b) {
                        if (!已穿装) return '';
                        const d = a - b;
                        if (!d) return '';
                        return '<span class="标签 ' + (d > 0 ? '好' : '坏') + '">' + (d > 0 ? '↑' : '↓') + Math.abs(d) + '</span>';
                    };
                    html += '<div class="项说 小字">攻击评分 ' + 本分.攻 + 箭(本分.攻, 旧分.攻) +
                        '　生存评分 ' + 本分.生 + 箭(本分.生, 旧分.生) + '</div>';
                }
                if (装.百分比 && 装.百分比.length) {
                    html += '<div class="项说">百分比：' + 装.百分比.map(function (p) {
                        return 转义(p.类型) + '+' + 数值.百分比显示(p.值, 0);
                    }).join('、') + '</div>';
                }
                if (装.词条 && 装.词条.length) {
                    html += '<div class="项说 红">特殊：' + 装.词条.map(function (t) { return 转义(t.类型); }).join('、') + '</div>';
                }
                html += '<div class="项操作">';
                if (可穿) html += '<button class="小按钮" data-操作="穿戴" data-编号="' + id + '">穿戴</button>';
                html += '<button class="小按钮" data-操作="卖出" data-类型="装备" data-编号="' + id + '">卖出</button>';
                html += '</div></div>';
        });

        const 丹列 = 我.背包.filter(function (x) { return x.类型 === '丹药'; });
        html += '<div class="分区标题">丹药</div>';
        if (!丹列.length) html += '<div class="小字">没有丹药</div>';
        丹列.forEach(function (项) {
            const 丹 = 四界.数据.丹药.取(项.编号);
            if (!丹) return;
            const 冷却 = 主控.丹药冷却中 ? 主控.丹药冷却中(我, 丹) : 0;
            const 卖价 = 主控.卖出价('丹药', 项.编号);
            html += '<div class="列表项">';
            html += '<div class="项头"><span class="项名">' + 转义(丹.名称) + ' ×' + 项.数量 + '</span>';
            html += '<span class="项价">' + (卖价 > 0 ? ('卖 ' + 数值.格式灵石(卖价)) : '不可出售') + '</span></div>';
            html += '<div class="项说">' + 转义(丹.说明) + '</div>';
            if (丹.清除负面) html += '<div class="项说">可清除 ' + 丹.清除负面 + ' 层负面（你现在 ' + 四界.角色.负面总层数(我) + ' 层）</div>';
            if (冷却 > 0) html += '<div class="项说 红">药力未散，还需 ' + Math.ceil(冷却) + ' 天才能重服</div>';
            html += '<div class="项操作">';
            if (!丹.突破丹) html += '<button class="小按钮" data-操作="服用" data-编号="' + 项.编号 + '"' + (冷却 > 0 ? ' disabled' : '') + '>服用</button>';
            html += '<button class="小按钮" data-操作="卖出" data-类型="丹药" data-编号="' + 项.编号 + '"' + (卖价 > 0 ? '' : ' disabled') + '>卖出</button>';
            html += '</div></div>';
        });

        const 材列 = 我.背包.filter(function (x) { return x.类型 === '材料'; });
        html += '<div class="分区标题">材料' + (function () {
            const 内 = (四界.角色.内丹加成) ? 四界.角色.内丹加成(我) : null;
            return (内 && 内.总次数) ? ('　炼化 ' + 内.阶 + ' 阶 · 累计 ' + 内.总次数 + ' 颗') : '';
        })() + '</div>';
        if (!材列.length) html += '<div class="小字">没有材料</div>';
        材列.forEach(function (项) {
            const 材 = 四界.数据.材料.取(项.编号);
            if (!材) return;
            const 卖价 = 主控.卖出价('材料', 项.编号);
            html += '<div class="列表项">';
            html += '<div class="项头"><span class="项名">' + 转义(材.名称) + ' ×' + 项.数量 + '</span>';
            html += '<span class="项价">' + 材.稀有度 + '｜' + (卖价 > 0 ? ('卖 ' + 数值.格式灵石(卖价)) : '不可出售') + '</span></div>';
            html += '<div class="项说">产地 ' + 转义(材.产地) + '｜' + 转义(材.说明) + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-操作="卖出" data-类型="材料" data-编号="' + 项.编号 + '"' + (卖价 > 0 ? '' : ' disabled') + '>卖出</button>' +
                (/^(凡|灵|妖|王)品·[金木水火土]内丹$/.test(材.名称) ? '<button class="小按钮" data-操作="炼化内丹" data-编号="' + 项.编号 + '">炼化（ +' +
                    Math.round(((四界.数据.配置.内丹炼化 || {}).品幅度 || {})[材.名称.charAt(0)] * 1000) / 10 + '% ）</button>' : '') +
                '</div>';
            html += '</div>';
        });

        /* ---------------- 功法槽（v1.3） ----------------
         * 心法 ×1（主修，唯一）/ 攻击 ×1 / 身法 ×1，三槽同时生效；已学不限数量。
         * 升级按钮只给可升级功法展位（本版均「暂未开放」）。
         */
        const 槽 = 我.功法槽 || {};
        const 灵根率 = 四界.角色.灵根倍率(我);
        html += '<div class="分区标题">功法槽（三槽同时生效 · 主修灵根修炼 ×' + 灵根率.toFixed(2) + '）</div>';
        ['心法', '攻击', '身法'].forEach(function (类别) {
            const 编号 = 槽[类别] || '';
            const 功 = 编号 ? 四界.数据.功法.取(编号) : null;
            html += '<div class="列表项 功法槽" data-槽="' + 类别 + '">';
            html += '<div class="项头"><span class="项名">' + 类别 + '槽</span>';
            html += '<span class="小字">' + (功 ? (功.属性 + '·' + 功.阶 + '阶') : '未装备') + '</span></div>';
            if (功) {
                const 本属率 = 四界.角色.灵根倍率(我, 功.属性);
                const 吃点 = (我.灵根 || {})[功.属性] > 0;
                html += '<div class="项说">' + 转义(功.名称) + (类别 === '心法' ? '　★主修' : '') +
                    (吃点 ? '　<span class="标签 好">本属灵根 ×' + 本属率.toFixed(2) + '</span>' : '') + '</div>';
                /* v1.8.4（用户方案 A）：卡面数值按当前境界倍率重算，不再显示原文 */
                {
                    const 倍0 = 四界.角色.功法倍率(我, 编号);
                    const 条列 = (功.加成 || []).map(function (b) {
                        return b.类型 + ' +' + (b.值 * 倍0 * 100).toFixed(1) + '%';
                    });
                    if (功.类别 === '攻击' && 功.招式) {
                        条列.unshift('招式系数 +' + (功.招式 * 倍0 * 100).toFixed(0) + '%');
                    }
                    html += '<div class="项说">' + 转义(功.属性 + '属性' + 功.类别) +
                        (条列.length ? '；' + 条列.join('，') : '') + '</div>';
                }
                // v1.7.10：功法境界与经验
                const 熟 = 四界.角色.功法熟练(我, 编号);
                const 境名 = 四界.角色.功法境界名(我, 编号);
                const 阈 = (四界.数据.配置.功法境界 && 四界.数据.配置.功法境界.经验) || [0, 100, 300, 900, 2700];
                const 上限经 = 阈[Math.min(阈.length - 1, (熟.境界 || 0) + 1)];
                const 倍率 = 四界.角色.功法倍率(我, 编号);
                html += '<div class="项说">境界：<b>' + 境名 + '</b>　经验 ' + 熟.经验 + ' / ' + 上限经 +
                    '　<span class="标签 好">加成 ×' + 倍率.toFixed(2) + '</span></div>';
                const 层 = 四界.角色.功法层数(我, 编号);
                const 升 = 主控.功法升级信息 ? 主控.功法升级信息(我, 编号) : null;
                html += '<div class="项操作">';
                html += '<button class="小按钮" data-操作="卸下功法" data-槽="' + 类别 + '">卸下</button>';
                html += '<button class="小按钮" data-操作="炼功" data-编号="' + 编号 + '">炼功（10 天 / 精力 20）</button>';
                /* v1.6.0：功法升级开放——还是这一个按钮，只切 disabled 与 title（不动样式/布局） */
                if (升 && 升.满) {
                    html += '<button class="小按钮" data-操作="升级功法" data-编号="' + 编号 + '" disabled title="已满 ' + 升.上限 + ' 层">已满层（' + 层 + '/' + 升.上限 + '）</button>';
                } else {
                    html += '<button class="小按钮" data-操作="升级功法" data-编号="' + 编号 + '"' + (升 && 升.可升级 ? '' : ' disabled') +
                        ' title="' + (升 ? ('修习到第 ' + 升.目标层 + ' 层：' + 升.价 + ' 灵石 · 闭关 ' + 升.天数 + ' 日 · 必成') : '暂不可升级') + '">升级（第 ' + 层 + ' 层）</button>';
                }
                html += '</div>';
            } else {
                html += '<div class="项说 小字">空槽——在下方「已学功法」里点「装到' + 类别 + '槽」</div>';
            }
            html += '</div>';
        });

        html += '<div class="分区标题">已学功法（' + 我.已学功法.length + ' 部，可分别装到对应槽）</div>';
        if (!我.已学功法.length) html += '<div class="小字">还没有功法</div>';
        我.已学功法.forEach(function (编号) {
            const 功 = 四界.数据.功法.取(编号);
            if (!功) return;
            const 已装 = (槽[功.类别] === 编号);
            const 可用 = 四界.主控.功法可用 ? 四界.主控.功法可用(我, 功) : { 可以: true };
            html += '<div class="列表项' + (可用.可以 ? '' : ' 不可用') + '">';
            html += '<div class="项头"><span class="项名">' + 转义(功.名称) + (已装 ? ' ★已装备' : '') + '</span>';
            html += '<span class="小字">' + 功.属性 + '·' + 功.类别 + '·' + 功.阶 + '阶</span></div>';
            html += '<div class="项说">' + 转义(功.文本) + '</div>';
            html += '<div class="项操作">';
            if (!已装 && 可用.可以) {
                html += '<button class="小按钮" data-操作="装备功法" data-编号="' + 编号 + '">装到' + 功.类别 + '槽</button>';
            } else if (!可用.可以) {
                html += '<span class="小字">' + 转义(可用.原因) + '</span>';
            }
            html += '</div></div>';
        });

        if (我.标记.length) {
            html += '<div class="分区标题">标记</div>';
            html += '<div class="列表项"><div class="项说">' + 我.标记.map(function (m) {
                return '<span class="标签">' + 转义(m) + '</span>';
            }).join('') + '</div></div>';
        }

        // 负面状态（P1-3：丹药的「清除负面」终于有东西可清）
        const 负面 = 我.负面 || [];
        if (负面.length) {
            html += '<div class="分区标题">负面状态（拖慢修炼，可用丹药清除）</div>';
            html += '<div class="列表项"><div class="项说">' + 负面.map(function (x) {
                return '<span class="标签">' + 转义(x.类型) + ' ×' + x.层数 + '</span>';
            }).join('') + '</div>';
            html += '<div class="项说">共 ' + 四界.角色.负面总层数(我) + ' 层，修炼速度 −' + Math.round(Math.min(40, 5 * 四界.角色.负面总层数(我))) + '%</div></div>';
        }
        return html;
    }

    function 属性文本(属性) {
        const 名 = { 武器伤害: '伤害', 气血: '气血', 蓝量: '蓝量', 防御力: '防御力', 防御百分比: '防御%', 速度: '速度' };
        const 段 = [];
        Object.keys(属性 || {}).forEach(function (k) {
            const v = 属性[k];
            if (!v) return;
            if (k === '防御百分比') 段.push(名[k] + ' +' + 数值.百分比显示(v));
            else if (k === '速度') 段.push('速度 +' + v);
            else 段.push(名[k] + ' +' + 数值.格式数值(v));
        });
        return 段.join('、') || '—';
    }

    /* ---------------- 坊市页 ---------------- */
    function 页坊市(我) {
        const 开放品质 = 四界.数据.装备.开放品质(我.境界阶);
        let html = '<div class="分区标题">装备·凡品（灵石买）</div>';
        html += '<div class="列表项"><div class="项说">凡品按标价；玄品也有货但贵得多（贡献价的 400 倍灵石）；地品以上不上架</div></div>';
        四界.数据.装备.清单.forEach(function (装) {
            const 档 = 四界.数据.配置.装备.境界档[装.档];
            if (!档 || 我.境界阶 < 档.起阶) return;
            if (开放品质.indexOf(装.品质) < 0) return;
            /* v1.9.0 品质下限：坊市只到玄品，地/天不上架 */
            if (['凡', '玄'].indexOf(装.品质) < 0) return;
            // v1.7.25：凡品按标价；玄品以上也能买，但贵（贡献价 ×400 灵石）
            const 价 = 装.品质 === '凡' ? 装.价格 : Math.round((装.贡献价 || 0) * 400);
            const 可买 = 我.灵石 >= 价;
            html += '<div class="列表项' + (可买 ? '' : ' 不可用') + '">';
            html += '<div class="项头"><span class="项名">' + 转义(装.名称) + '</span>';
            html += '<span class="项价">' + 数值.格式灵石(价) + '</span></div>';
            html += '<div class="项说">' + 装.档 + '境·' + 装.品质 + '品·' + 装.部位 + '｜' + 属性文本(装.属性) + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-操作="买入" data-类型="装备" data-编号="' + 装.编号 + '" data-价="' + 价 + '">买入</button></div>';
            html += '</div>';
        });

        html += '<div class="分区标题">丹药</div>';
        四界.数据.丹药.列表.forEach(function (丹) {
            if (丹.贡献价 > 0 && 丹.价格 > 1e7) return;
            if (丹.突破丹) return;   // v1.7.26：破境丹不在坊市卖，只在黑市
            const 可买 = 我.灵石 >= 丹.价格;
            html += '<div class="列表项' + (可买 ? '' : ' 不可用') + '">';
            html += '<div class="项头"><span class="项名">' + 转义(丹.名称) + '</span>';
            html += '<span class="项价">' + 数值.格式灵石(丹.价格) + '</span></div>';
            html += '<div class="项说">' + 转义(丹.说明) + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-操作="买入" data-类型="丹药" data-编号="' + 丹.编号 + '">买入</button></div>';
            html += '</div>';
        });

        html += '<div class="分区标题">功法（只有本属性可买 · 凡阶）</div>';
        四界.数据.功法.列表.forEach(function (功) {
            if (我.属性.indexOf(功.属性) < 0) return;
            /* v1.9.0 品质下限：坊市只卖凡阶功法；玄阶及以上要走执事堂贡献点 */
            if (功.阶 !== '凡') return;
            const 是我境界 = 我.境界阶 <= 18;
            if (!是我境界) return;
            const 可买 = 我.灵石 >= 功.价格;
            html += '<div class="列表项' + (可买 ? '' : ' 不可用') + '">';
            html += '<div class="项头"><span class="项名">' + 转义(功.名称) + '</span>';
            html += '<span class="项价">' + 数值.格式灵石(功.价格) + '</span></div>';
            html += '<div class="项说">' + 功.属性 + '·' + 功.类别 + '·' + 功.阶 + '阶｜' + 转义(功.文本) + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-操作="买入" data-类型="功法" data-编号="' + 功.编号 + '">买入</button></div>';
            html += '</div>';
        });
        // v1.7.26：黑市
        主控.刷新黑市(false);
        const 黑 = 我.黑市 || { 当前: [], 手动剩: 0 };
        html += '<div class="分区标题">黑市（今日货）</div>';
        html += '<div class="列表项"><div class="项说">本月剩 ' + (黑.手动剩 || 0) + ' 次刷新｜每月自动换货</div>' +
            '<div class="项操作"><button class="小按钮" data-操作="刷新黑市"' + ((黑.手动剩 || 0) > 0 ? '' : ' disabled') + '>刷新黑市</button></div></div>';
        (黑.当前 || []).forEach(function (id) {
            const 货 = 主控.黑市物品(id);
            if (!货) return;
            const 价 = Math.round(货.价);
            const 可买 = (我.灵石 || 0) >= 价;
            html += '<div class="列表项' + (可买 ? '' : ' 不可用') + '">' +
                '<div class="项头"><span class="项名">' + 转义(货.名) + '</span><span class="项价">' + 数值.格式灵石(价) + '</span></div>' +
                '<div class="项说">' + 转义(货.项.说明 || '') + '</div>' +
                '<div class="项操作"><button class="小按钮" data-操作="黑市买" data-编号="' + id + '">买入</button></div></div>';
        });

        return html;
    }

    /* ---------------- 执事堂页 ---------------- */
    /* ---------------- 任务页（v1.7.5：主线 / 支线 / 委托 分开） ---------------- */
    function 页任务(我, 汇总) {
        // 主线
        const 节 = 主控.主线当前(我);
        const 状 = 主控.主线可推进(我);
        const 完 = (我.主线 && 我.主线.完成) || [];
        const 总节 = (四界.数据.主线 && 四界.数据.主线.列表.length) || 0;
        const 主线段 = [
            '<div class="分区标题">主线 · 道途</div>',
            节 ? [
                '<div class="列表项 主线卡">',
                '<div class="项头"><span class="项名">' + 转义(节.章节) + '</span><span class="小字">' + 转义(节.镇口纪 ? ('镇口纪 ' + 节.镇口纪) : '') + '｜' + 转义(节.标题) + '</span></div>',
                '<div class="项说">' + 转义(节.正文) + '</div>',
                (节.分支组 ? '<div class="项说 分支行">世界线分歧：这一步会选一条支线</div>' : ''),
                '<div class="项说">' + (状.可以 ? '条件已满足' : '条件：' + 转义((状.原因 || []).join('；'))) + '</div>',
                '<div class="项操作"><button class="小按钮" data-操作="主线"' + (状.可以 ? '' : ' disabled') + '>推进主线</button></div>',
                '</div>'
            ].join('') : '<div class="列表项"><div class="项说">主线已追平（本版只到金丹）</div></div>',
            '<div class="列表项"><div class="项说">已完成 ' + 完.length + ' / ' + 总节 + ' 节</div></div>'
        ].join('');

        // 师门（v1.8.1）
        const 师段 = ['<div class="分区标题">师门</div>'];
        if (我.师父) {
            师段.push('<div class="列表项"><div class="项头"><span class="项名">' + 转义(我.师父) + '</span><span class="小字">' + 转义(我.师门 || '') + '</span></div><div class="项说">已拜入门下</div></div>');
            /* v1.9.0：师门权益（月例 / 讲道 / 升亲传）——全是权益，不加任何面板属性 */
            {
                const 门 = 主控.拜师信息(我);
                const 月配 = 门.月例 || {};
                const 月差 = (我.天数 || 0) - (我.月例日 === undefined ? -99999 : 我.月例日);
                const 月可领 = 月差 >= 门.月例间隔;
                const 讲差 = (我.天数 || 0) - (我.讲道日 === undefined ? -99999 : 我.讲道日);
                师段.push('<div class="列表项"><div class="项头"><span class="项名">师门权益</span>' +
                    '<span class="小字">' + (我.亲传 ? '亲传弟子' : '门下弟子') + '</span></div>' +
                    '<div class="项说">月例：灵石 ' + (月配.灵石 || 0) + (我.亲传 ? '（亲传 ×2）' : '') + ' + ' + (月配.件数 || 0) + ' 件' + (月配.材料 || '普通') + '材料</div>' +
                    '<div class="项说">讲道：道行 ' + 数值.百分比显示(门.讲道道行比, 0) + ' + 心境 ' + 门.讲道心境 + '（' + 门.讲道间隔 + ' 天一次，另给一条见闻）</div>' +
                    '<div class="项说">护法：突破 +' + 数值.百分比显示(门.护法加成, 0) + '（耗 ' + 门.护法贡献 + ' 贡献，冷却 ' + 门.护法冷却 + ' 天）</div>' +
                    (我.亲传 ? '<div class="项说">保命：一局一次，气血归 0 时师父把你捞出来</div>' : '') +
                    '<div class="项操作">' +
                    '<button class="小按钮" data-操作="领月例"' + (月可领 ? '' : ' disabled') + '>' + (月可领 ? '领月例' : '月例 ' + Math.ceil(门.月例间隔 - 月差) + ' 天后再来') + '</button>' +
                    '<button class="小按钮" data-操作="听讲道"' + (讲差 >= 门.讲道间隔 ? '' : ' disabled') + '>听师父讲道</button>' +
                    (门.可升亲传 ? '<button class="小按钮" data-操作="升亲传">升亲传（' + 门.升亲传贡献 + ' 贡献）</button>' : '') +
                    '</div></div>');
            }
        } else {
            const 候 = 主控.可拜师父(我);
            if (!候.length) {
                师段.push('<div class="列表项"><div class="项说">筑基五层后可去执事堂拜访长老</div></div>');
            } else {
                候.forEach(function (s) {
                    师段.push('<div class="列表项"><div class="项头"><span class="项名">' + 转义(s.名号) + '</span><span class="小字">' + 转义(s.身份) + '</span></div>' +
                        '<div class="项说">「' + 转义(s.评语) + '」</div>' +
                        '<div class="项操作"><button class="小按钮" data-操作="拜师" data-编号="' + s.编号 + '">拜师</button></div></div>');
                });
            }
        }

        // 支线（v1.7.20：每境界 3 条，同段串联，未做的堆积在一起）
        const 支完 = (我.支线完成 || []);
        const 支段 = [];
        ['练气', '筑基', '金丹', '元婴'].forEach(function (阶段) {
            const 列 = (四界.数据.配置.支线 || []).filter(function (s) { return s.阶段 === 阶段; });
            if (!列.length) return;
            支段.push('<div class="分区标题">支线 · ' + 阶段 + '</div>');
            列.forEach(function (s) {
                const 已完 = 支完.indexOf(s.编号) >= 0;
                const 解锁 = !s.前置 || s.前置 === '无' || 支完.indexOf(s.前置) >= 0;
                const 需 = s.需要;
                const 有 = !需 || 四界.角色.查物品数量(我, 需.类型, 需.编号) >= 需.数量;
                const 文 = 需 ? (四界.角色.物品名称(需.类型, 需.编号) + '×' + 需.数量) : '无';
                const 态 = 已完 ? '已完成' : (!解锁 ? '未解锁' : (有 ? '可交付' : '缺材料'));
                const 标 = 已完 ? '好' : (!解锁 ? '坏' : (有 ? '属' : '坏'));
                支段.push('<div class="列表项 支线卡' + (已完 || !解锁 ? ' 不可用' : '') + '">' +
                    '<div class="项头"><span class="项名">' + 转义(s.名称) + '</span>' +
                    '<span class="标签 ' + 标 + '">' + 态 + '</span></div>' +
                    '<div class="项说">' + (解锁 ? 转义(s.说明) : '（需先完成上一环）') + '</div>' +
                    '<div class="项说 小字">需要：' + 转义(文) + '　奖励：' + 转义(s.奖励) + '</div>' +
                    (已完 ? '' : '<div class="项操作"><button class="小按钮" data-操作="交付支线" data-编号="' + s.编号 + '"' + (解锁 && 有 ? '' : ' disabled') + '>交付</button></div>') +
                    '</div>');
            });
        });

        // 委托（v1.7.6：刷出 3 个，只列已解锁）
        主控.刷新委托(false);
        const 池 = 我.委托池 || { 当前: [], 手动剩: 0 };
        const 当前列 = (池.当前 || []).map(function (id) { return 四界.数据.人物.取委托(id); }).filter(Boolean);
        const 今日 = 主控.今日委托数();
        const 上限 = (四界.数据.配置.委托 && 四界.数据.配置.委托.每日最多接取) || 1;
        const 手动剩 = 池.手动剩 || 0;
        const 委段 = ['<div class="分区标题">委托 · 今日可接</div>'];
        委段.push('<div class="列表项"><div class="项说">今日已接 ' + 今日 + ' / ' + 上限 +
            '｜手动刷新剩 ' + 手动剩 + ' 次（每 ' + ((四界.数据.配置.委托 && 四界.数据.配置.委托.自动刷新天数) || 30) + ' 天自动换）</div>');
        委段.push('<div class="项操作"><button class="小按钮" data-操作="刷新委托"' + (手动剩 > 0 ? '' : ' disabled') + '>刷新委托</button></div></div>');
        // v1.7.17：已接待交付
        const 进行列 = (我.委托进行 || []).map(function (id) { return 四界.数据.人物.取委托(id); }).filter(Boolean);
        if (进行列.length) {
            委段.push('<div class="分区标题">已接 · 待交付</div>');
            进行列.forEach(function (c) {
                const 缺 = (c.需要物品 || []).filter(function (p) {
                    return 四界.角色.查物品数量(我, p.类型, p.编号) < p.数量;
                });
                委段.push('<div class="列表项 委托卡" data-操作="看委托" data-编号="' + c.编号 + '">' +
                    '<div class="项头"><span class="项名">' + 转义(c.标题) + '</span>' +
                    '<span class="小字">' + (缺.length ? '缺材料' : '可交付') + '</span></div>' +
                    '<div class="项说">' + (缺.length
                        ? '还差：' + 转义(缺.map(function (p) { return 四界.角色.物品名称(p.类型, p.编号) + '×' + p.数量; }).join('、'))
                        : '东西齐了，点开交付') + '</div></div>');
            });
        }
        if (!当前列.length) 委段.push('<div class="列表项"><div class="项说">当前没有可接的委托（换一批或提升境界）</div></div>');
        当前列.forEach(function (c) {
            const 可接 = 今日 < 上限 && (我.境界阶 || 1) >= c.门槛阶;
            委段.push('<div class="列表项 委托卡' + (可接 ? '' : ' 不可用') + '" data-操作="看委托" data-编号="' + c.编号 + '">' +
                '<div class="项头"><span class="项名">' + 转义(c.标题) + (c.隐藏 ? '　<span class="标签 好">隐</span>' : '') + '</span>' +
                '<span class="小字">' + 转义(c.境界门槛) + '｜' + c.耗时 + ' 天</span></div>' +
                '<div class="项说">' + 转义(c.发布方) + '</div>' +
                '<div class="项说">' + 转义((c.备注 || '').slice(0, 30)) + (c.备注 && c.备注.length > 30 ? '…' : '') + '</div>' +
                '<div class="项说 小字">点开查看详情</div>' +
                '</div>');
        });

        return 主线段 + 师段.join('') + 支段.join('') + 委段.join('');
    }

    /** v1.8.4：背包装备详情（方案 B） */
    function 打开背包装备详情(id) {
        const 我 = 主控.取();
        if (!我) return;
        const 装 = 四界.角色.装备表项(我, id);
        if (!装) return;
        const 汇总 = 四界.角色.计算属性(我);
        const 属 = 装.属性 || {};
        const 行 = [];
        const 名 = { 武器伤害: '攻击力', 气血: '气血', 蓝量: '蓝量', 防御力: '防御力', 防御百分比: '防御%', 速度: '速度' };
        Object.keys(名).forEach(function (k) {
            const v = 属[k] || 0;
            if (!v) return;
            const 前 = 汇总[名[k]] !== undefined ? 汇总[名[k]] : 0;
            const 后 = k === '武器伤害' ? 前 : 前;
            const 实 = k === '防御百分比' ? (v * 100).toFixed(1) + '%' : 数值.格式数值(v);
            行.push(名[k] + ' +' + 实);
        });
        const 百分比 = (装.百分比 || []).map(function (b) {
            return b.类型 + ' +' + (b.值 * 100).toFixed(1) + '%';
        });
        const 本分 = 数值.评分(装.属性 || {});
        let 对比行 = '';
        {
            const 已穿id = 我.装备 && 我.装备[装.部位];
            const 已穿装 = 已穿id ? 四界.角色.装备表项(我, 已穿id) : null;
            const 旧分 = 已穿装 ? 数值.评分(已穿装.属性 || {}) : { 攻: 0, 生: 0 };
            const 差 = function (a, b) {
                const d = a - b;
                return d === 0 ? '不变' : (d > 0 ? '+' + d : String(d));
            };
            if (已穿装 && 已穿id !== id) {
                对比行 = '换上后：攻击评分 ' + 差(本分.攻, 旧分.攻) + '　生存评分 ' + 差(本分.生, 旧分.生);
            } else if (!已穿装) {
                对比行 = '该部位为空：攻击评分 +' + 本分.攻 + '　生存评分 +' + 本分.生;
            }
        }
        const 套装说明 = 装.套装 && 四界.数据.配置.套装 && 四界.数据.配置.套装[装.套装]
            ? (function (d) {
                return '套装「' + (d.名 || 装.套装) + '」：2 件 ' +
                    (d.二件 || []).map(function (b) { return b.类型 + ' +' + (b.值 * 100).toFixed(0) + '%'; }).join('、') +
                    '；4 件 ' + (d.四件 || []).map(function (b) { return b.类型 + ' +' + (b.值 * 100).toFixed(0) + '%'; }).join('、');
            })(四界.数据.配置.套装[装.套装])
            : '';
        const html = '<div class="项头"><span class="项名">' + 转义(装.名称) + '（Lv' + (装.Lv || 1) + '）</span>' +
            '<span class="小字">' + 转义(装.档 + '境·' + 装.品质 + '品·' + 装.部位) + '</span></div>' +
            '<div class="项说">攻击评分 <b>' + 本分.攻 + '</b>　生存评分 <b>' + 本分.生 + '</b></div>' +
            (区间行 ? '<div class="项说 小字">区间：' + 转义(区间行) + '</div>' : '') +
            (对比行 ? '<div class="项说 标签行">' + 转义(对比行) + '</div>' : '') +
            '<div class="项说">' + (行.length ? 行.join('｜') : '无基础属性') + '</div>' +
            (百分比.length ? '<div class="项说">百分比：' + 转义(百分比.join('｜')) + '</div>' : '') +
            (套装说明 ? '<div class="项说 标签行">' + 转义(套装说明) + '</div>' : '') +
            '<div class="项说 小字">卖出可得 ' + 数值.格式灵石(主控.卖出价('装备', id)) + '</div>';
        const 脚 = [{ 文字: '关闭', 点击: 关闭弹窗 }];
        const 可穿 = (我.境界阶 || 1) >= ((四界.数据.配置.装备.境界档[装.档] || {}).起阶 || 1);
        if (可穿) 脚.push({ 文字: '穿戴', 主: true, 点击: function () {
            关闭弹窗();
            const r = 主控.穿戴(id);
            界面.提示(r.消息, { 警告: !r.成功 });
            界面.渲染();
        } });
        if (装.实例) 脚.push({ 文字: '洗练（洗练石 1 + 500 灵石）', 点击: function () {
            关闭弹窗();
            const r = 主控.洗练(id);
            界面.提示(r.消息, { 警告: !r.成功 });
            界面.渲染();
        } });
        脚.push({ 文字: '卖出', 点击: function () {
            关闭弹窗();
            const r = 主控.卖出('装备', id, 1);
            界面.提示(r.消息, { 警告: !r.成功 });
            界面.渲染();
        } });
        打开弹窗('装备详情', html, 脚);
    }

    /** v1.7.15：委托详情弹窗（右上角 × 关闭） */
    function 打开委托详情(编号) {
        const c = 四界.数据.人物.取委托(编号);
        if (!c) return;
        const 我 = 主控.取() || {};
        const 今日 = 主控.今日委托数();
        const 上限 = (四界.数据.配置.委托 && 四界.数据.配置.委托.每日最多接取) || 1;
        const 可接 = 今日 < 上限 && ((我.境界阶 || 1) >= c.门槛阶);
        const 奖励 = '灵石 ' + c.灵石 + '｜贡献 ' + c.贡献点 +
            ((c.物品奖励 && c.物品奖励.length) ? '｜' + c.物品奖励.map(function (x) { return x.名称 + '×' + x.数量; }).join('、') : '');
        const html = '<div class="卡正文">' + 转义(c.备注 || '') + '</div>' +
            '<div class="列表项">' +
            '<div class="项说">发布方：' + 转义(c.发布方) + '</div>' +
            '<div class="项说">要求：' + 转义(c.境界门槛) + '｜耗时 ' + c.耗时 + ' 天' +
            ((c.需要物品 && c.需要物品.length) ? '｜需 ' + 转义(c.需要物品.map(function (x) { return x.名称 + '×' + x.数量; }).join('、')) : '') + '</div>' +
            '<div class="项说">奖励：' + 转义(奖励) + '</div>' +
            '<div class="项说 红">失败：' + 转义(c.失败惩罚) + '</div>' +
            (c.隐藏 ? '<div class="项说">前置：' + 转义((c.前置标记 || []).join('、')) + '</div>' : '') +
            '<div class="项说">今日已接 ' + 今日 + ' / ' + 上限 + '</div>' +
            '</div>';
        const 脚 = [{ 文字: '取消', 点击: 关闭弹窗 }];
        const 已接 = ((我.委托进行 || []).indexOf(编号) >= 0);
        const 缺 = (c.需要物品 || []).filter(function (p) {
            return 四界.角色.查物品数量(我, p.类型, p.编号) < p.数量;
        });
        if (!已接) {
            脚.push({ 文字: 可接 ? '接取' : '境界不足', 主: 可接, 点击: 可接 ? function () {
                关闭弹窗();
                const r = 主控.接委托(编号);
                界面.提示(r.消息, { 警告: !r.成功 });
                界面.渲染();
            } : 关闭弹窗 });
        } else if (缺.length) {
            脚.push({ 文字: '缺 ' + 缺.map(function (p) { return 四界.角色.物品名称(p.类型, p.编号) + '×' + p.数量; }).join('、'), 点击: 关闭弹窗 });
        } else {
            脚.push({ 文字: '交付', 主: true, 点击: function () {
                关闭弹窗();
                const r = 主控.完成委托(编号);
                界面.提示(r.消息, { 警告: !r.成功 });
                界面.渲染();
            } });
        }
        打开弹窗(c.标题, html, 脚);
    }

    /* ---------------- 图鉴（v1.8.4） ---------------- */
    function 页图鉴(我) {
        const 已得 = {};
        (我.背包 || []).forEach(function (x) { if (x.类型 === '装备') 已得[x.编号] = true; });
        Object.keys(我.实例 || {}).forEach(function (id) { const s = 我.实例[id]; if (s) 已得[s.编号] = true; });
        Object.keys(我.装备 || {}).forEach(function (部) {
            const id = 我.装备[部];
            const s = 我.实例 && 我.实例[id];
            if (s) 已得[s.编号] = true; else if (id) 已得[id] = true;
        });
        const 名表 = { 武器伤害: '攻击', 气血: '气血', 蓝量: '蓝量', 防御力: '防御', 防御百分比: '防御%', 速度: '速度' };
        const 装备行 = function (x) {
            const 有 = !!已得[x.编号];
            const 区 = 四界.角色.装备区间 ? 四界.角色.装备区间(x) : {};
            const 区间文 = Object.keys(区).map(function (k) {
                return (名表[k] || k) + ' ' + 数值.格式数值(区[k][0]) + '–' + 数值.格式数值(区[k][1]);
            }).join('｜');
            const 分 = 数值.评分(x.属性 || {});
            return '<div class="列表项' + (有 ? '' : ' 不可用') + '">' +
                '<div class="项头"><span class="项名">' + 转义(x.名称) + '</span>' +
                '<span class="标签 ' + (有 ? '好' : '坏') + '">' + (有 ? '已获得' : '未获得') + '</span></div>' +
                '<div class="项说">' + 转义(x.品质 + '品·' + x.部位) + (x.套装 ? '｜' + 转义(x.套装 + '套') : '') + '</div>' +
                '<div class="项说 小字">' + 转义(区间文 || '无基础属性') + '</div>' +
                '<div class="项说 小字">攻击评分 ' + 分.攻 + '　生存评分 ' + 分.生 + '</div></div>';
        };

        const 档序 = ['练气', '筑基', '金丹', '元婴'];
        let 装组 = '';
        档序.forEach(function (档) {
            const 列 = (四界.数据.装备.清单 || []).filter(function (x) { return x.档 === 档; });
            if (!列.length) return;
            列.sort(function (a, b) {
                const 部 = { 武器: 0, 衣物: 1, 靴: 2, 饰物: 3 };
                return ((部[a.部位] === undefined ? 9 : 部[a.部位]) - (部[b.部位] === undefined ? 9 : 部[b.部位])) || (b.价格 - a.价格);
            });
            装组 += '<details class="图鉴组"><summary>' + 档 + '境 · ' + 列.length + ' 件</summary>' + 列.map(装备行).join('') + '</details>';
        });

        const 属列 = ['火', '水', '木', '金', '土', '混沌'];
        let 功组 = '';
        属列.forEach(function (属) {
            const 列 = (四界.数据.功法.列表 || []).filter(function (g) { return g.属性 === 属; });
            if (!列.length) return;
            列.sort(function (a, b) {
                const 类 = { 心法: 0, 攻击: 1, 身法: 2 };
                return ((类[a.类别] === undefined ? 9 : 类[a.类别]) - (类[b.类别] === undefined ? 9 : 类[b.类别])) || String(a.阶).localeCompare(String(b.阶));
            });
            功组 += '<details class="图鉴组"><summary>' + 属 + '属性 · ' + 列.length + ' 部</summary>' +
                列.map(function (g) {
                    const 学 = (我.已学功法 || []).indexOf(g.编号) >= 0;
                    return '<div class="列表项' + (学 ? '' : ' 不可用') + '">' +
                        '<div class="项头"><span class="项名">' + 转义(g.名称) + '</span>' +
                        '<span class="标签 ' + (学 ? '好' : '坏') + '">' + (学 ? '已学' : '未学') + '</span></div>' +
                        '<div class="项说 小字">' + 转义((g.类别 || '') + '·' + (g.阶 || '') + '阶') +
                        (学 ? '｜境界 ' + 四界.角色.功法境界名(我, g.编号) : '') + '</div></div>';
                }).join('') + '</details>';
        });

        return '<div class="分区标题">装备图鉴</div>' + 装组 +
            '<div class="分区标题">功法图鉴</div>' + 功组;
    }

    function 页执事堂(我) {
        let html = '<div class="列表项"><div class="项头"><span class="项名">贡献点：' + 我.贡献点 + '</span>';
        html += '<span class="小字">弟子等级：' + 我.弟子等级 + '</span></div>';
        html += '<div class="项说">宗门价用贡献点换，比散市便宜，但只能用贡献点</div></div>';

        // v1.7.24：贡献点兑换破境药草
        const 兑 = 四界.数据.配置.兑换 || {};
        if (Object.keys(兑).length) {
            html += '<div class="分区标题">材料兑换（贡献点）</div>';
            Object.keys(兑).forEach(function (id) {
                const 材 = 四界.数据.材料.取(id);
                if (!材) return;
                const 价 = 兑[id];
                html += '<div class="列表项' + ((我.贡献点 || 0) >= 价 ? '' : ' 不可用') + '">';
                html += '<div class="项头"><span class="项名">' + 转义(材.名称) + '</span>';
                html += '<span class="项价">' + 价 + ' 贡献</span></div>';
                html += '<div class="项说">' + 转义(材.说明) + '</div>';
                html += '<div class="项操作"><button class="小按钮" data-操作="兑换材料" data-编号="' + id + '">兑换</button></div>';
                html += '</div>';
            });
        }

        html += '<div class="分区标题">功法</div>';
        html += '<div class="列表项"><div class="项说">凡品不入执事堂——这里只有玄阶以上，凡阶去坊市用灵石买</div></div>';
        四界.数据.功法.列表.forEach(function (功) {
            if (我.属性.indexOf(功.属性) < 0) return;
            if (功.阶 === '凡') return;
            html += '<div class="列表项' + (我.贡献点 >= 功.贡献价 ? '' : ' 不可用') + '">';
            html += '<div class="项头"><span class="项名">' + 转义(功.名称) + '</span>';
            html += '<span class="项价">' + 功.贡献价 + ' 贡献</span></div>';
            html += '<div class="项说">' + 功.属性 + '·' + 功.类别 + '·' + 功.阶 + '阶｜' + 转义(功.文本) + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-操作="兑换" data-类型="功法" data-编号="' + 功.编号 + '">兑换</button></div>';
            html += '</div>';
        });

        html += '<div class="分区标题">丹药 / 装备</div>';
        const 可换丹 = 四界.数据.丹药.列表.filter(function (d) { return d.贡献价 > 0; });
        可换丹.forEach(function (丹) {
            html += '<div class="列表项' + (我.贡献点 >= 丹.贡献价 ? '' : ' 不可用') + '">';
            html += '<div class="项头"><span class="项名">' + 转义(丹.名称) + '</span>';
            html += '<span class="项价">' + 丹.贡献价 + ' 贡献</span></div>';
            html += '<div class="项说">' + 转义(丹.说明) + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-操作="兑换" data-类型="丹药" data-编号="' + 丹.编号 + '">兑换</button></div>';
            html += '</div>';
        });
        const 开放 = 四界.数据.装备.开放品质(我.境界阶);
        四界.数据.装备.清单.forEach(function (装) {
            if (!装.贡献价) return;
            if (装.品质 === '凡') return;
            const 档 = 四界.数据.配置.装备.境界档[装.档];
            if (!档 || 我.境界阶 < 档.起阶) return;
            if (开放.indexOf(装.品质) < 0) return;
            html += '<div class="列表项' + (我.贡献点 >= 装.贡献价 ? '' : ' 不可用') + '">';
            html += '<div class="项头"><span class="项名">' + 转义(装.名称) + '</span>';
            html += '<span class="项价">' + 装.贡献价 + ' 贡献</span></div>';
            html += '<div class="项说">' + 装.档 + '境·' + 装.品质 + '品·' + 装.部位 + '｜' + 属性文本(装.属性) + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-操作="兑换" data-类型="装备" data-编号="' + 装.编号 + '">兑换</button></div>';
            html += '</div>';
        });
        return html;
    }

    /* ---------------- 委托页 ---------------- */
    /* ---------------- 秘境页 ---------------- */
    function 页秘境(我) {
        const 状态 = 我.秘境;
        let html = '';

        if (状态 && !状态.结束) {
            const 秘 = 四界.秘境.取(状态.编号);
            html += '<div class="列表项">';
            html += '<div class="项头"><span class="项名">' + 转义(状态.名称) + '</span>';
            html += '<span class="小字">第 ' + 状态.层 + ' / ' + 状态.总层数 + ' 层</span></div>';
            html += '<div class="项说">本层进度：' + 状态.格位 + ' / ' + 状态.格列表.length +
                '　当前掉落倍率 ×' + 四界.秘境.当前倍率(状态) + '</div>';
            html += '<div class="项说">已结算收获：' + 收获文本(状态.已得) + '</div>';
            html += '<div class="项说">本层待入账：' + 收获文本(状态.本层收获) + '</div>';
            if (状态.队友) html += '<div class="项说">同行：' + 转义(状态.队友) + '（只参战，不给面板加成）</div>';
            if (状态.类型 === '野外') html += '<div class="项说 小字">野外秘境：撞见的那一次机会，进过一次就没了</div>';
            if (秘 && 秘.说明) html += '<div class="项说">' + 转义(秘.说明) + '</div>';
            html += '<div class="项操作">';
            html += '<button class="小按钮" data-操作="秘境推进">' + (状态.格位 >= 状态.格列表.length ? '进入下一层' : '推进一格') + '</button>';
            html += '<button class="小按钮" data-操作="秘境撤退">撤退（保留全部收获）</button>';
            html += '</div>';
            html += '<div class="项说 小字">' + 状态.日志.slice(-6).map(转义).join('　') + '</div>';
            html += '</div>';
            return html;
        }

        if (状态 && 状态.结束 && 状态.结果 === '通关') {
            html += '<div class="列表项">';
            html += '<div class="项头"><span class="项名">已通关 ' + 转义(状态.名称) + '</span></div>';
            html += '<div class="项说">收获：' + 收获文本(状态.已得) + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-操作="秘境收取">收取全部收获</button></div>';
            html += '</div>';
            return html;
        }

        html += '<div class="列表项"><div class="项说">秘境是独立状态：每层 3—5 格（遭遇战 40%／事件 25%／宝箱 20%／空地 10%／休整 5%）。' +
            '撤退永远安全；气血归 0 = 全灭，丢本层收获。</div></div>';

        /* v1.11.0 ⑩：分两类列。宗门 = 常驻可进；野外 = 只有撞见过（有进入许可）才在这里出现 */
        const 全部 = 四界.秘境.可进入(我);
        const 宗门 = 全部.filter(function (项) { return 项.秘境.类型 !== '野外'; });
        const 野外 = 全部.filter(function (项) { return 项.秘境.类型 === '野外'; });
        const 同行 = 我.同行队友 || '';

        html += '<div class="分区标题">宗门秘境</div>';
        if (!四界.秘境.本门弟子(我)) {
            html += '<div class="列表项"><div class="项说">你不是本门弟子（十无道人门下），宗门秘境不对你开。</div></div>';
        }
        宗门.forEach(function (项) {
            const 秘 = 项.秘境;
            html += '<div class="列表项' + (项.可进入 ? '' : ' 不可用') + '">';
            html += '<div class="项头"><span class="项名">' + 转义(秘.名称) + '</span>';
            html += '<span class="小字">' + 秘.层数 + ' 层｜' + 四界.数据.境界.取(秘.开放阶).阶名 + '起</span></div>';
            html += '<div class="项说">入场：' + (秘.入场物品 !== '无' ? 四界.角色.物品名称('材料', 秘.入场物品) + '×' + 秘.入场数量 : '免费') +
                (秘.入场贡献 ? ('／' + 秘.入场贡献 + ' 贡献' + (我.师门 === '内门峰主' ? '（峰主门下 −50%）' : '')) : '') +
                '｜精力 −' + 秘.精力消耗 + '</div>';
            html += '<div class="项说">' + 转义(秘.说明) + '</div>';
            /* ⑫：入场前的同行选择（只列同门、好感够的人；「无」总有一个） */
            const 候选人 = 四界.秘境.可选队友(我);
            if (候选人.length) {
                html += '<div class="项说 小字">同行：' + (同行 ? 转义(同行) : '无') +
                    '（同门、好感 ≥' + ((四界.数据.配置.秘境 || {}).队友 || {}).好感门槛 + '，最多 1 人；队友不出面板加成）</div>';
                html += '<div class="项操作">';
                html += '<button class="小按钮" data-操作="选队友" data-姓名=""' + (同行 ? '' : ' disabled') + '>不带</button>';
                候选人.forEach(function (p) {
                    html += '<button class="小按钮" data-操作="选队友" data-姓名="' + 转义(p.姓名) + '"' +
                        (同行 === p.姓名 ? ' disabled' : '') + '>' + 转义(p.姓名) + '（好感 ' + p.好感 + '）</button>';
                });
                html += '</div>';
            } else {
                html += '<div class="项说 小字">同行：无（本门里没有好感 ≥' +
                    (((四界.数据.配置.秘境 || {}).队友 || {}).好感门槛) + ' 的人）</div>';
            }
            html += '<div class="项操作"><button class="小按钮" data-操作="进秘境" data-编号="' + 秘.编号 + '"' +
                (项.可进入 ? '' : ' disabled') + '>进入</button>' +
                (项.可进入 ? '' : '<span class="小字">' + 转义(项.原因) + '</span>') + '</div>';
            html += '</div>';
        });

        html += '<div class="分区标题">野外秘境</div>';
        if (!野外.length) {
            const 冷 = 四界.秘境.野外发现冷却剩(我);
            html += '<div class="列表项"><div class="项说">荒野里还有些没被人标上地图的地方。在地图上走动时偶尔会撞见' +
                '（发现后 ' + (((四界.数据.配置.秘境 || {}).野外发现 || {}).冷却天 || 60) + ' 天内不会再碰见第二处）。' +
                (冷 > 0 ? ('<br>刚刚才碰见过，这 ' + 冷 + ' 天里不会再有。') : '') + '</div></div>';
        }
        野外.forEach(function (项) {
            const 秘 = 项.秘境;
            html += '<div class="列表项' + (项.可进入 ? '' : ' 不可用') + '">';
            html += '<div class="项头"><span class="项名">' + 转义(秘.名称) + '</span>';
            html += '<span class="小字">' + 秘.编号 + '｜' + 秘.层数 + ' 层｜' + 四界.数据.境界.取(秘.开放阶).阶名 + '起</span></div>';
            html += '<div class="项说">野外秘境不吃峰主折扣；撞见只得一次进门机会。</div>';
            html += '<div class="项说">' + 转义(秘.说明) + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-操作="进秘境" data-编号="' + 秘.编号 + '"' +
                (项.可进入 ? '' : ' disabled') + '>进入</button>' +
                (项.可进入 ? '' : '<span class="小字">' + 转义(项.原因) + '</span>') + '</div>';
            html += '</div>';
        });
        return html;
    }

    function 收获文本(集) {
        const 段 = [];
        Object.keys(集 || {}).forEach(function (k) {
            段.push(四界.角色.物品名称('材料', k) + '×' + 集[k]);
        });
        return 段.length ? 段.join('、') : '无';
    }

    /* ---------------- 炼丹页 ---------------- */
    function 页炼丹(我) {
        if (!四界.数据.配置.炼丹.开放) return '<div class="列表项"><div class="项说">炼丹暂未开放</div></div>';
        let html = '<div class="列表项"><div class="项说">失败材料全损、丹药产出归零。突破丹不进配方，只能买或用贡献点换。</div></div>';
        主控.可炼丹().forEach(function (项) {
            const 方 = 项.配方;
            const 成品 = 四界.数据.丹药.取(方.成品);
            html += '<div class="列表项' + (项.材料够 ? '' : ' 不可用') + '">';
            html += '<div class="项头"><span class="项名">' + (成品 ? 转义(成品.名称) : 方.成品) + ' ×' + 方.产出数量 + '</span>';
            html += '<span class="项价">成功率 ' + 数值.百分比显示(方.成功率, 0) + '</span></div>';
            html += '<div class="项说">材料：' + 方.材料.map(function (m) {
                const 有 = 四界.角色.查物品数量(我, '材料', m.编号);
                return 四界.角色.物品名称('材料', m.编号) + '×' + m.数量 + '（有 ' + 有 + '）';
            }).join('、') + '</div>';
            html += '<div class="项说">' + 转义(方.说明) + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-操作="炼丹" data-编号="' + 方.编号 + '"' + (项.材料够 ? '' : ' disabled') + '>开炉</button></div>';
            html += '</div>';
        });
        /* v1.13.0：锻造（复用炼丹页，不新增页签）
         * v1.14.0：文案改成玩家能看懂的（标题写 Lv 段 + 成功率，材料不够写去哪拿）
         * v1.15.0：按部位拆配方 —— 按「段」分组，每组 4 张卡（武器/衣物/靴/饰物）
         */
        html += '<div class="分区标题">锻造</div>';
        html += '<div class="列表项"><div class="项说">失败材料全损。每个部位有自己的配方，做武器就出武器。</div></div>';
        const 锻造列 = 主控.可锻造 ? 主控.可锻造() : [];
        const 段名 = function (低) { return 低 <= 10 ? '练气' : (低 <= 20 ? '筑基' : (低 <= 30 ? '金丹' : '元婴')); };
        let 上段 = '';
        锻造列.forEach(function (项) {
            const 方 = 项.配方;
            const 段 = 段名(方.Lv低) + (方.强力 ? ' · 强力' : '');
            if (段 !== 上段) {
                上段 = 段;
                html += '<div class="小字 部位头">' + 段 + ' · Lv ' + 方.Lv低 + '—' + 方.Lv高 + '</div>';
            }
            html += '<div class="列表项' + (项.材料够 ? '' : ' 不可用') + '">';
            html += '<div class="项头"><span class="项名">锻造 · ' + 转义(方.部位) + '（Lv ' + 方.Lv低 + '—' + 方.Lv高 + '）</span>';
            html += '<span class="项价">成功率 ' + 数值.百分比显示(方.成功率, 0) + '</span></div>';
            html += '<div class="项说">可产出：' + 转义(方.部位) +
                '（属性在设计稿区间内随机' + (方.强力 ? '，必带一条特殊词条' : '') + '）</div>';
            html += '<div class="项说">材料：' + 方.材料.map(function (m) {
                const 有 = 四界.角色.查物品数量(我, '材料', m[0]);
                const 材 = 四界.数据.材料.取(m[0]);
                const 名 = 材 ? 材.名称 : m[0];
                return 名 + '（有 ' + 有 + '/' + m[1] + '）' + (有 >= m[1] ? '' : '→ ' + 转义((材 && 材.产地) || '?') + '获取');
            }).join('、') + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-操作="锻造" data-编号="' + 方.编号 + '"' + (项.材料够 ? '' : ' disabled') + '>' +
                (项.材料够 ? '开炉锻造' : '材料不足') + '</button></div>';
            html += '</div>';
        });
        return html;
    }

    /* ==================================================
     * 内容区点击
     * ================================================== */
    function 处理内容点击(e) {
        const 钮 = e.target.closest('[data-操作]');
        if (!钮) return;
        const 我 = 主控.取();
        const 操作 = 钮.dataset.操作;
        let r;

        if (操作 === '看装备') { 打开装备详情(钮.dataset.部位); return; }
        if (操作 === '属性展开') { 属性展开 = !属性展开; 界面.渲染(); return; }
        if (操作 === '炼化内丹') { r = 主控.炼化内丹(钮.dataset.编号); }
        if (操作 === '一键装备') { r = 执行一键装备(); }
        else if (操作 === '去') r = 主控.移动(钮.dataset.地点);
        else if (操作 === '穿戴') r = 主控.穿戴(钮.dataset.编号);
        else if (操作 === '卸下') r = 主控.卸下(钮.dataset.部位);
        else if (操作 === '主修') r = 主控.主修功法(钮.dataset.编号);
        else if (操作 === '装备功法') r = 主控.装备功法(钮.dataset.编号);
        else if (操作 === '卸下功法') r = 主控.卸下功法(钮.dataset.槽);
        else if (操作 === '升级功法') r = 主控.升级功法(钮.dataset.编号);
        else if (操作 === '服用') r = 主控.服用丹药(钮.dataset.编号);
        else if (操作 === '卖出') r = 主控.卖出(钮.dataset.类型, 钮.dataset.编号);
        else if (操作 === '买入') r = 主控.买入(钮.dataset.类型, 钮.dataset.编号, 钮.dataset.价 ? Number(钮.dataset.价) : undefined);
        else if (操作 === '兑换') r = 主控.兑换(钮.dataset.类型, 钮.dataset.编号);
        else if (操作 === '领月例') r = 主控.领月例();
        else if (操作 === '听讲道') r = 主控.讲道();
        else if (操作 === '升亲传') r = 主控.升亲传();
        else if (操作 === '请护法') r = 主控.请护法();
        else if (操作 === '炼丹') r = 主控.炼丹(钮.dataset.编号);
        else if (操作 === '开采') r = 主控.开采();
        else if (操作 === '锻造') r = 主控.锻造(钮.dataset.编号);
        else if (操作 === '交委托') r = 主控.完成委托(钮.dataset.编号);
        else if (操作 === '进秘境') r = 进秘境(钮.dataset.编号);
        else if (操作 === '选队友') { 我.同行队友 = 钮.dataset.姓名 || ''; r = { 消息: 我.同行队友 ? ('同行：' + 我.同行队友) : '这次不带人' }; }
        else if (操作 === '秘境推进') { 秘境推进(); return; }
        else if (操作 === '秘境撤退') { r = 四界.秘境.撤退(我); }
        else if (操作 === '秘境收取') { r = 四界.秘境.通关收取(我); }
        if (r) 界面.提示(r.消息);
        界面.渲染();
    }

    /* ------------- 秘境流程 ------------- */
    function 进秘境(编号) {
        const 我 = 主控.取();
        const r = 四界.秘境.开始(我, 编号, { 队友: 我.同行队友 || '' });
        if (r.成功) 界面.渲染();
        return r;
    }

    function 秘境推进() {
        const 我 = 主控.取();
        const r = 四界.秘境.推进(我);
        if (r.类型 === '战斗') {
            界面.渲染();
            /* v1.11.0 ⑬：把秘境里选的同行队友带进战斗（没选就是 null，行为与旧版一致） */
            开始战斗(r.敌人, function (胜利) {
                if (胜利) {
                    四界.秘境.战斗胜利(我);
                    界面.渲染();
                    界面.提示('击败' + (r.敌名 || '对手'));
                } else {
                    const m = 四界.秘境.全灭(我);
                    界面.渲染();
                    打开弹窗('秘境 · 全灭', '<div class="卡正文">' + 转义(m.消息) + '</div>',
                        [{ 文字: '好', 主: true, 点击: 关闭弹窗 }]);
                }
            });
            return;
        }
        界面.渲染();
        if (r.类型 === '通关') 界面.提示('通关！点击「收取全部收获」拿走东西');
    }

    /* ==================================================
     * 弹窗
     * ================================================== */
    function 打开弹窗(标题, 体HTML, 脚按钮) {
        $('弹窗标题').textContent = 标题;
        // v1.4 C3：奇遇（隐藏事件）的金框样式
        const 窗 = $('弹窗');
        if (窗 && 窗.classList) 窗.classList.toggle('奇遇', /^奇遇/.test(String(标题 || '')));
        $('弹窗体').innerHTML = 改名(体HTML);
        $('弹窗体').onclick = null;      // P2-5：不再让上一个弹窗的处理器残留下来
        const 脚 = $('弹窗脚');
        脚.innerHTML = '';
        (脚按钮 || []).forEach(function (b) {
            const 钮 = document.createElement('button');
            钮.className = '按钮' + (b.主 ? ' 主按钮' : '');
            钮.textContent = b.文字;
            钮.addEventListener('click', b.点击);
            脚.appendChild(钮);
        });
        $('弹窗层').classList.remove('隐藏');
    }

    function 关闭弹窗() {
        $('弹窗层').classList.add('隐藏');
    }
    界面.关闭弹窗 = 关闭弹窗;

    界面.提示 = function (文本, 选项) {
        if (!文本) return;
        const 条 = $('提示条');
        if (条) {
            条.textContent = 改名(文本);
            条.classList.remove('隐藏');
            条.classList.toggle('警告', !!(选项 && 选项.警告));
            if (界面._提示定时) clearTimeout(界面._提示定时);
            界面._提示定时 = setTimeout(function () { 条.classList.add('隐藏'); }, (选项 && 选项.时长) || 2600);
        }
        // 注：不再写 主控.日志 —— 之前每条操作会在日志里出现两遍（P2-3）
    };

    /* ==================================================
     * 突破界面
     * ================================================== */
        界面.打开突破 = function () {
        const 我 = 主控.取();
        const 破 = 主控.突破信息(我);
        if (破.已到上限) {
            打开弹窗('突破', '<div class="卡正文">' + 主控.上限提示() + '</div>',
                [{ 文字: '知道了', 主: true, 点击: 关闭弹窗 }]);
            return;
        }
        // v1.5.0：道行没满但过 50% → 走强行突破
        if (!破.是否够道行) {
            界面.打开强行突破();
            return;
        }
        let html = '<div class="卡正文">';
        html += (破.是大境界 ? '大境界突破（砦颈）：' : '小境界升层：') + 破.初阶名 + ' → ' + 破.下一阶名 + '\n';
        html += '基础成功率 ' + 数值.百分比显示(破.基础成功率) + '\n';
        if (破.是大境界) {
            html += '└ 已含心境修正 ' + (破.心境修正 >= 0 ? '+' : '') + 数值.百分比显示(破.心境修正) + '（心境 100 → +20%，心境 0 → −20%）\n';
        } else {
            html += '（95% − 9% × 已跨大境界数）\n';
        }
        html += '失败累计 +' + 数值.百分比显示(破.失败累计) + '（同一境界内永久叠加）\n';
        html += '道行 ' + 数值.格式数值(我.道行) + ' / ' + 数值.格式数值(破.需求) + '\n';
        /* v1.9.0：护法（拜师专属，只在突破时生效，不改面板） */
        {
            const 护 = 主控.护法信息 ? 主控.护法信息(我) : null;
            if (护 && 护.加成) {
                html += '护法：' + (护.可请
                    ? ('可请师父护法 +' + 数值.百分比显示(护.加成, 0) + '（耗 ' + 护.贡献 + ' 贡献，冷却 ' + 护.冷却天 + ' 天）')
                    : ('请不了（' + (护.原因 || '') + '）')) +
                    (我.护法待用 ? ' ★ 本次已请，成功率 +' + 数值.百分比显示(护.加成, 0) : '') + '\n';
            }
        }
        if (破.是大境界) {
            html += '\n突破丹：单颗 +' + 数值.百分比显示(破.单颗丹药) + '，单次最多 ' + 破.丹药上限 + ' 颗；加到上限后再吃无效、不消耗。\n';
            html += '不豫丹硬冲大境界，成功率只有三四成，失败退一层、本层道行清零。\n';
            if (!破.可用丹药.length) html += '（你身上没有突破丹）\n';
        } else {
            html += '\n小境界不能用突破丹。\n';
        }
        html += '</div>';

        const 按钮 = [{ 文字: '直接突破', 主: true, 点击: function () { 执行突破(0); } }];
        if (破.是大境界 && 破.可用丹药.length) {
            const 每个 = 破.可用丹药.map(function (x) { return x.数量; }).reduce(function (a, b) { return a + b; }, 0);
            const 建议 = Math.min(每个, 破.丹药上限);
            按钮.unshift({
                文字: '吃 ' + 建议 + ' 颗再突破', 点击: function () { 执行突破(建议); }
            });
        }
        按钮.unshift({ 文字: '取消', 点击: 关闭弹窗 });

        打开弹窗('突破', html, 按钮);
    };

    const 换行 = '\n';

    /* v1.5.0：强行突破弹窗——把三道代价按当前道行实时算给你看 */
    界面.打开强行突破 = function () {
        const 我 = 主控.取();
        const 强 = 主控.强行突破信息(我);
        if (强.已到上限) {
            打开弹窗('强行突破', '<div class="卡正文">' + 主控.上限提示() + '</div>',
                [{ 文字: '知道了', 主: true, 点击: 关闭弹窗 }]);
            return;
        }
        if (!强.解锁) {
            打开弹窗('强行突破',
                '<div class="卡正文">道行要过 ' + Math.round(强.解锁比例 * 100) + '% 才能强行突破。' + 换行 +
                '你现在 ' + 数值.格式数值(强.道行) + ' / ' + 数值.格式数值(强.需求) + '（' + 强.百分比 + '%）。</div>',
                [{ 文字: '知道了', 主: true, 点击: 关闭弹窗 }]);
            return;
        }
        const 行 = function (s) { return s + 换行; };
        let html = '<div class="卡正文">';
        html += 行('强行突破：' + 强.初阶名 + ' → ' + 强.下一阶名);
        html += 行('道行 ' + 数值.格式数值(强.道行) + ' / ' + 数值.格式数值(强.需求) + '（' + 强.百分比 + '%，门槛 ' + Math.round(强.解锁比例 * 100) + '%）');
        html += 行('成功率 ' + 数值.百分比显示(强.成功率, 0) + '（固定，不看心境与失败累计）');
        html += 换行 + 行('失败的三道代价（同时生效）：');
        html += 行('① 道行清零（' + 数值.格式数值(强.道行) + ' 点白扔）');
        html += 行('② ' + (强.退层 > 0
            ? ('退 ' + 强.退层 + ' 层（' + 强.大境界 + ' · 大境界关口' + (强.是大境界 ? '' : '（金丹起）') + '）')
            : ('不掉层（仍在 ' + 强.初阶名 + '）')));
        html += 行('③ 折寿 ' + 数值.格式年(强.扣寿) + ' 年（基准 ' + 数值.格式年(强.扣寿基准) + ' 年 × ' +
            数值.格式数值(强.道行) + '/' + 数值.格式数值(强.需求) + '）');
        if (强.是大境界) {
            html += 行(强.可吃丹
                ? ('吃「不豫丹」可以把成功率抬到 ' + 数值.百分比显示(四界.数据.配置.突破.强行.成功率.大境界带丹, 0) + '（最多 ' + Math.min(强.丹数, 5) + ' 颗）')
                : ('你身上没有不豫丹，只能硬冲 ' + 数值.百分比显示(强.成功率, 0)));
        }
        html += '</div>';

        const 按钮 = [
            { 文字: '再等等', 点击: 关闭弹窗 },
            { 文字: '就此强行（' + 数值.百分比显示(强.成功率, 0) + '）', 主: true, 点击: function () { 执行强行突破(0); } }
        ];
        if (强.是大境界 && 强.可吃丹) {
            按钮.unshift({
                文字: '吃不豫丹冲（' + 数值.百分比显示(四界.数据.配置.突破.强行.成功率.大境界带丹, 0) + '）',
                点击: function () { 执行强行突破(1); }
            });
        }
        打开弹窗('强行突破', html, 按钮);
    };
    function 执行强行突破(吃丹) {
        const r = 主控.强行突破(吃丹);
        关闭弹窗();
        界面.渲染();
        if (!r.成功) {
            打开弹窗('强行突破', '<div class="卡正文">' + 转义(r.消息) + '</div>', [{ 文字: '知道了', 主: true, 点击: 关闭弹窗 }]);
            return;
        }
        打开弹窗(r.突破成功 ? '强行突破成功' : '强行突破失败',
            '<div class="卡正文">' + 转义(r.消息) + '</div>',
            [{ 文字: '好', 主: true, 点击: 关闭弹窗 }]);
    }

    function 执行突破(用丹数) {
        const r = 主控.突破(用丹数);
        关闭弹窗();
        界面.渲染();
        if (!r.成功) {
            打开弹窗('突破', '<div class="卡正文">' + 转义(r.消息) + '</div>', [{ 文字: '知道了', 主: true, 点击: 关闭弹窗 }]);
            return;
        }
        打开弹窗(r.突破成功 ? '突破成功' : '突破失败',
            '<div class="卡正文">' + 转义(r.消息) + '</div>',
            [{ 文字: '好', 主: true, 点击: 关闭弹窗 }]);
    }

    /* ==================================================
     * 事件流程
     * ================================================== */
    界面.触发事件 = function (指定编号) {
        const 我 = 主控.取();
        const 抽 = 主控.抽事件(指定编号);
        if (!抽.成功) {
            界面.提示(抽.消息, { 警告: true });
            界面.渲染();
            启动事件冷却计时();
            return;
        }
        const 卡 = 抽.卡;
        if (!卡) {
            打开弹窗('事件', '<div class="卡正文">当前这个地点、这个境界，没有可触发的事件卡了。</div>',
                [{ 文字: '知道了', 主: true, 点击: 关闭弹窗 }]);
            return;
        }
        显示事件卡(卡);
        启动事件冷却计时();
    };

    /* v1.4 C2：事件冷却每秒刷一次按钮文案，到点自动恢复 */
    let 事件冷却定时 = null;
    function 启动事件冷却计时() {
        if (typeof setInterval !== 'function') return;
        if (事件冷却定时) { clearInterval(事件冷却定时); 事件冷却定时 = null; }
        const 刷 = function () {
            const 剩 = 主控.事件冷却剩秒 ? 主控.事件冷却剩秒() : 0;
            const 我 = 主控.取();
            if (我) 刷新行动按钮(我);
            if (剩 <= 0) { clearInterval(事件冷却定时); 事件冷却定时 = null; }
        };
        刷();
        事件冷却定时 = setInterval(刷, 1000);
    }

    function 显示事件卡(卡) {
        const 我 = 主控.取();
        let html = '<div class="小字">' + 转义(卡.类型) + '｜' + 转义(卡.段) + '段' + (卡.限次 ? '｜一局限一次' : '') + '</div>';
        // v1.4 C3：隐藏事件用不同样式（顶部「奇遇」金标 + 弹窗金框）
        if (卡.隐藏) html = '<div class="奇遇标">奇遇</div>' + html;
        html += '<div class="卡正文">' + 转义(卡.正文 || '') + '</div>';
        const 标题 = (卡.隐藏 ? '奇遇 · ' : '') + 卡.标题;

        if (卡.类型 === '战斗') {
            const 敌列 = 卡.敌人.map(function (e) {
                const 数据 = 四界.数据.敌人.取(e.编号);
                const 属 = 数据 && 数据.属性 && 数据.属性.length ? '（' + 数据.属性.join('·') + '）' : '';
                const 体 = 数据 && 数据.体质 ? '｜' + 数据.体质 : '';
                return (数据 ? 数据.名称 : e.编号) + 属 + 体 + (e.数量 > 1 ? '×' + e.数量 : '');
            }).join('、');
            html += '<div class="项说">敌人：' + 转义(敌列) + '</div>';
            打开弹窗(标题, html, [
                { 文字: '取消', 点击: 关闭弹窗 },
                { 文字: '开战', 主: true, 点击: function () { 战前准备(卡); } }
            ]);
        } else {
            const 选项 = 卡.选项 || [];
            html += '<div class="选项列表">';
            选项.forEach(function (项, i) {
                const 判定 = 四界.事件.满足需要(主控.取(), 项.需要);
                html += '<button class="选钮" data-选项="' + i + '"' + (判定.满足 ? '' : ' disabled') + '>';
                html += 转义(项.文字);
                if (!判定.满足) html += '<span class="需求">需要：' + 转义(判定.缺.join('、')) + '</span>';
                html += '</button>';
            });
            html += '</div>';
            打开弹窗(标题, html, [{ 文字: '离开', 点击: 关闭弹窗 }]);
            $('弹窗体').onclick = function (e) {
                const 钮 = e.target.closest('[data-选项]');
                if (!钮) return;
                const i = parseInt(钮.dataset.选项, 10);
                选择事件选项(卡, i);
            };
        }
    }

    function 选择事件选项(卡, i, 已确认) {
        const 我 = 主控.取();
        const 项 = 卡.选项[i];
        const 判定 = 四界.事件.满足需要(我, 项.需要);
        const 效果 = 判定.满足 ? 项.效果 : (项.失败效果 || {});
        /* v1.10.0：缘分卡「无字碑前」——已有师父时先弹二次确认，绝不直接抹掉师门 */
        if (卡.换师 && 判定.满足 && 我.师父 && !已确认) {
            const 旧师 = 我.师父 || '';
            const 旧门 = 我.师门 || '';
            确认框('另投他人',
                '（待填）\n你已拜入「' + 转义(旧师) + '」（' + 转义(旧门) + '）门下。\n' +
                '若在此碑前另拜他人，师门、亲传身份、月例与讲道一并失去，不可恢复。',
                '另投他门',
                function () { 选择事件选项(卡, i, true); },
                function () { 关闭弹窗(); });
            return;
        }
        const 日志 = 四界.事件.应用效果(我, 效果);
        四界.事件.记录使用(我, 卡);
        /* 换师卡：标记已经落好，这里补「另投十无」（可行动检查在 主控.拜十无 里） */
        if (卡.换师 && 判定.满足) {
            const r换 = 主控.遇见十无(我, true);
            if (r换 && r换.消息) 日志.push(r换.消息);
        }

        // 概率战斗
        if (项.概率战斗 && Math.random() < 项.概率战斗.概率) {
            关闭弹窗();
            界面.渲染();
            开始战斗(项.概率战斗.敌人, function (胜利) {
                界面.渲染();
                打开弹窗('遭遇战', '<div class="卡正文">' + (胜利 ? '你赢了这场遭遇战。' : '你输了这场遭遇战，被人拖了回来。') + '</div>',
                    [{ 文字: '好', 主: true, 点击: 关闭弹窗 }]);
            });
            return;
        }

        // 战斗卡（不走这里）；普通卡结算
        const 文本 = (日志.length ? 日志.join('；') : '（没有变化）') +
            (判定.满足 ? '' : '　（条件不足，按失败处理）');
        关闭弹窗();
        界面.渲染();
        打开弹窗(卡.标题, '<div class="卡正文">' + 转义(文本) + '</div>',
            [{ 文字: '继续', 主: true, 点击: 关闭弹窗 }]);
    }

    /* ==================================================
     * 战斗
     * ================================================== */
    function 战前准备(卡) {
        const 我 = 主控.取();
        战前已用药 = {};
        const 可用 = 我.背包.filter(function (x) { return x.类型 === '丹药'; })
            .map(function (x) { return { 项: x, 丹: 四界.数据.丹药.取(x.编号) }; })
            .filter(function (x) { return x.丹 && !x.丹.突破丹; });

        let html = '<div class="小字">战斗开局服丹不占回合，每场按「每战次数」限次。</div>';
        if (!可用.length) html += '<div class="项说">身上没有可以吃的丹药。</div>';
        可用.forEach(function (x) {
            html += '<div class="列表项"><div class="项头"><span class="项名">' + 转义(x.丹.名称) + ' ×' + x.项.数量 + '</span>';
            html += '<span class="小字">每战 ' + (x.丹.每战次数 || 0) + ' 次</span></div>';
            html += '<div class="项说">' + 转义(x.丹.说明) + '</div>';
            html += '<div class="项操作"><button class="小按钮" data-服丹="' + x.项.编号 + '">战前服下</button></div></div>';
        });
        打开弹窗('开战前 · ' + 卡.标题, html, [
            { 文字: '取消', 点击: 关闭弹窗 },
            { 文字: '开战', 主: true, 点击: function () { 关闭弹窗(); 开始战斗(卡.敌人, 战斗结束回调(卡)); } }
        ]);
        $('弹窗体').onclick = function (e) {
            const 钮 = e.target.closest('[data-服丹]');
            if (!钮) return;
            const r = 主控.战前服丹(钮.dataset.服丹, 战前已用药);
            界面.提示(r.消息);
            界面.渲染();
            战前准备(卡); // 刷新面板
        };
    }

    function 战斗结束回调(卡) {
        return function (胜利) {
            const 我 = 主控.取();
            const 效果 = 胜利 ? 卡.胜利 : 卡.失败;
            const 日志 = 四界.事件.应用效果(我, 效果);
            四界.事件.记录使用(我, 卡);

            let 文本 = (胜利 ? '战斗胜利。' : '战斗失败。') + (日志.length ? '\n' + 日志.join('；') : '');

            // P2-14：抉择之前只在「胜利」后出现，输了就再也看不到卡面写的选项。
            // 现在胜利全给；失败时只给不依赖胜势的那些（「补刀/杀/抱走/一头不留」这类跳过）。
            const 需胜势 = ['补刀', '杀', '抱走', '一头不留', '刻名字'];
            const 抉择列 = [];
            (卡.胜利后抉择 || []).forEach(function (项, i) {
                if (!胜利 && 需胜势.some(function (w) { return 项.文字.indexOf(w) >= 0; })) return;
                抉择列.push({ 项: 项, 索引: i });
            });
            if (抉择列.length) {
                关闭弹窗();
                界面.渲染();
                let html = '<div class="卡正文">' + 转义(文本) + '\n\n最后一步：</div><div class="选项列表">';
                抉择列.forEach(function (x) {
                    html += '<button class="选钮" data-抉择="' + x.索引 + '">' + 转义(x.项.文字) + '</button>';
                });
                html += '</div>';
                打开弹窗(卡.标题, html, []);
                $('弹窗体').onclick = function (e) {
                    const 钮 = e.target.closest('[data-抉择]');
                    if (!钮) return;
                    const 项 = 卡.胜利后抉择[parseInt(钮.dataset.抉择, 10)];
                    const l2 = 四界.事件.应用效果(我, 项.效果);
                    关闭弹窗();
                    界面.渲染();
                    打开弹窗(卡.标题, '<div class="卡正文">' + 转义(l2.join('；') || '（没有变化）') + '</div>',
                        [{ 文字: '继续', 主: true, 点击: 关闭弹窗 }]);
                };
                return;
            }

            关闭弹窗();
            界面.渲染();
            打开弹窗(卡.标题, '<div class="卡正文">' + 转义(文本) + '</div>',
                [{ 文字: '继续', 主: true, 点击: 关闭弹窗 }]);
        };
    }

    /* 通用开战：敌人列表 = [{编号, 数量}]；选项.队友 = 同行队友姓名（不传 = 单打，与旧版完全一致） */
    function 开始战斗(敌人列表, 回调, 选项) {
        const 我 = 主控.取();
        const 展开 = [];
        敌人列表.forEach(function (e) {
             const n = e.数量 || 1;
             for (let i = 0; i < n; i++) 展开.push({ 编号: e.编号 });
        });
        /* v1.11.0 ⑬：传了队友才建队友单位；不传就是 null，走原来那条分支 */
        战斗状态 = 四界.战斗.创建(我, 展开, { 队友: (选项 && 选项.队友) || '' });
        战斗回调 = 回调;
        渲染战斗();
    }
    界面.开始战斗 = 开始战斗;
    界面.打开委托详情 = 打开委托详情;
    界面.选择事件选项 = 选择事件选项;      // v1.10.0：自检要验「换师先弹确认」
    界面.显示事件卡 = 显示事件卡;

    function 渲染战斗() {
        const s = 战斗状态;
        if (!s) return;
        const 我 = s.我方;
        const 目标 = 四界.战斗.当前目标(s);

        let html = '<div class="战斗区">';
        html += '<div class="回合头">第 ' + s.回合数 + ' 回合</div>';
        html += '<div class="战斗双方' + (s.队友 ? ' 三人' : '') + '">';
        html += 战斗卡HTML(我, '我');
        /* v1.11.0 ⑬：带了队友就把队友也画成一张卡（气血 0 时标「重伤退出」） */
        if (s.队友) html += 战斗卡HTML(s.队友, '队友');
        html += 目标 ? 战斗卡HTML(目标, '敌') : '<div class="战斗卡 敌"><div class="战斗名">没有目标</div></div>';
        html += '</div>';

        // v1.7.2：相克提示
        if (目标) {
            const 克 = 四界.战斗.相克(我.属性, 目标.属性);
            html += '<div class="项说 克制行">属性：我 ' + (我.属性 || '无') + ' → 敌 ' + (目标.属性 || '无') +
                (克 === 1 ? '　<span class="标签 好">克制 +10%</span>' : (克 === -1 ? '　<span class="标签 坏">被克 −10%</span>' : '　无相克')) + '</div>';
        }
        if (s.结束) {
            html += '<div class="战斗操作"><span class="小字">战斗已结束，点右下角收尾</span></div>';
        } else {
        html += '<div class="战斗操作">';
        const 动作 = 四界.战斗.可用动作(s);
        if (!动作.length) {
            html += '<span class="小字">本回合无法行动（被控）</span>';
        } else {
            动作.forEach(function (a, i) {
                html += '<button class="按钮" data-招式="' + i + '"' + (a.可用 ? '' : ' disabled') + '>' +
                    a.招.名 + (a.招.蓝耗 ? '（蓝 ' + a.招.蓝耗 + '）' : '') +
                    (a.可用 ? '' : '·' + a.原因) + '</button>';
            });
        }
        html += '<button class="按钮 主按钮" data-战斗="自动">自动到底</button>';
        if (!s.结束) html += '<button class="按钮" data-战斗="逃跑">逃跑</button>';
        html += '</div>';
        }

        html += '<details open><summary>战斗日志（逐回合）</summary>';
        html += '<div class="战斗日志">';
        html += s.日志.map(function (l) {
            if (/^【/.test(l)) return '<div class="回">' + 转义(l) + '</div>';
            return '<div>' + 转义(l) + '</div>';
        }).join('');
        html += '</div></details>';
        html += '</div>';

        打开弹窗('战斗', html, s.结束 ? [{ 文字: '结束战斗', 主: true, 点击: 结束战斗 }] : []);
        $('弹窗体').onclick = 战斗点击;
    }

    function 战斗卡HTML(单位, 侧) {
        const 血比 = Math.max(0, 单位.气血 / 单位.气血上限);
        const 蓝比 = 单位.蓝量上限 ? Math.max(0, 单位.蓝量 / 单位.蓝量上限) : 0;
        return '<div class="战斗卡 ' + 侧 + '">' +
            '<div class="战斗名">' + 转义(单位.名) +
            ((单位.属性列表 && 单位.属性列表.length) ? 单位.属性列表.map(function (a) {
                return '<span class="标签 属">' + 转义(a) + '</span>';
            }).join('') : (单位.属性 && 单位.属性 !== '无' ? '<span class="标签 属">' + 单位.属性 + '</span>' : '')) +
            (单位.体质 ? '<span class="标签 好">' + 转义(单位.体质) + '</span>' : '') +
            (单位.重伤 ? '<span class="标签 坏">重伤退出</span>' : '') +
            '<span class="小字">　战力 ' + 数值.格式数值(单位.战力) + '</span></div>' +
            '<div class="条 气血条"><div class="条填" style="width:' + (血比 * 100).toFixed(1) + '%"></div>' +
            '<span class="条字">' + 数值.格式数值(单位.气血) + ' / ' + 数值.格式数值(单位.气血上限) + '</span></div>' +
            '<div class="条 蓝量条"><div class="条填" style="width:' + (蓝比 * 100).toFixed(1) + '%"></div>' +
            '<span class="条字">' + 数值.格式数值(单位.蓝量) + ' / ' + 数值.格式数值(单位.蓝量上限) + '</span></div>' +
            '<div class="战斗数值">攻击力 ' + 数值.格式数值(单位.攻击力 || 0) +
            '｜防御力 ' + 数值.格式数值(单位.防御力) +
            '｜防御% ' + 数值.百分比显示(四界.战斗.有效防御百分比(单位)) +
            '｜速度 ' + 数值.格式小数(四界.战斗.有效速度(单位), 1) + '</div>' +
            (单位.buff.length ? '<div class="buff行">' + 单位.buff.map(function (b) {
                return b.名 + '·' + b.回合 + '回合' + (b.层数 > 1 ? '·×' + b.层数 + '层' : '');
            }).join('｜') + '</div>' : '') +
            '</div>';
    }

    function 战斗点击(e) {
        const 招钮 = e.target.closest('[data-招式]');
        const 自钮 = e.target.closest('[data-战斗]');
        if (!战斗状态 || 战斗状态.结束) return;
        if (招钮) {
            const i = parseInt(招钮.dataset.招式, 10);
            const 动作 = 四界.战斗.可用动作(战斗状态);
            const 招 = 动作[i] ? 动作[i].招 : null;
            四界.战斗.执行回合(战斗状态, 招);
            主控.战斗后同步(战斗状态);
            渲染战斗();
            if (战斗状态.结束) 收尾战斗();
        } else if (自钮) {
            const 动作 = 自钮.dataset.战斗;
            if (动作 === '逃跑') {
                const r = 四界.战斗.逃跑(战斗状态);
                界面.提示(r.消息, { 警告: !r.成功 });
            } else {
                四界.战斗.自动战斗(战斗状态);
            }
            主控.战斗后同步(战斗状态);
            渲染战斗();
            收尾战斗();
        }
    }

    function 收尾战斗() {
        const s = 战斗状态;
        if (!s || !s.结束 || s.已回调) return;
        s.已回调 = true;
    }

    /* v1.12.0 调试模式：秒杀当前这场战斗（把残血打完，走正常结算，不改任何面板） */
    界面.调试秒杀 = function () {
        const s = 战斗状态;
        if (!s || s.结束) return { 成功: false, 消息: '现在没有在打的战斗' };
        (s.敌方 || []).forEach(function (e) { e.气血 = 0; });
        四界.战斗.自动战斗(s);
        主控.战斗后同步(s);
        渲染战斗();
        if (s.结束) 收尾战斗();
        return { 成功: true, 消息: '秒杀：' + (s.胜利 ? '胜' : '负') };
    };

    function 结束战斗() {
        const s = 战斗状态;
        关闭弹窗();
        const 回调 = 战斗回调;
        战斗状态 = null;
        战斗回调 = null;
        if (回调) 回调(s ? s.胜利 : false);
    }

    四界.界面 = 界面;
})(typeof window !== 'undefined' ? window : globalThis);

