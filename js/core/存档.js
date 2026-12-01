/* ============================================================
 * 存档.js —— localStorage 单槽存档，带版本号 + 字段迁移
 *
 * 读取流程：
 *   1. JSON.parse，没有姓名 → null
 *   2. 比对 配置.存档版本
 *      · 相同    → 只做「缺字段补默认值」（防手改/半截档）
 *      · 更旧    → 走迁移（补默认值）+ 记一条迁移日志
 *      · 更新（未来档）→ 仍然给玩，但带 警告 字段，由界面提示
 *   3. 返回角色对象，并挂 角色.__迁移 = { 从版本, 补全字段[], 警告 }
 * 这样老档（只有 姓名/境界阶 的 v0 档）也能读、能玩，不会再 white screen。
 * ============================================================ */
(function (根) {
    'use strict';
    const 四界 = 根.四界 || (根.四界 = {});
    const 配置 = 四界.数据.配置;
    const 键 = 配置.存档键;

    /* 缺字段的默认值（迁移与兜底共用） */
    function 默认表() {
        return {
            版本: 配置.存档版本,
            姓名: '无名',
            属性: ['火'],
            资质: 50,
            体质: null,
            境界阶: 1,
            道行: 0,
            失败累计: 0,
            气血: 1,
            蓝量: 0,
            精力: 100,
            心境: 60,
            年龄: 16,
            天数: 0,
            折寿年: 0,            // v1.1：突破失败折寿（老档补 0）
            灵根: null,           // v1.6.4：五行点数（null = 老档，下面折算）
            延寿计数: {},         // v1.6.4：每种延寿丹已吃几颗（递减用）
            灵石: 0,
            贡献点: 0,
            弟子等级: '记名弟子',
            地点: '外门·杂役院',
            去过: [],                                    // v1.9.1：去过的地点（老档读进来由 补全() 补当前地点）
            背包: [],
            实例: {},                                    // v1.14.0：装备实例表
            实例序号: 0,
            装备: { 武器: '', 衣物: '', 靴: '', 饰物: '' },
            已学功法: [],
            主修功法: '',
            功法槽: { 心法: '', 攻击: '', 身法: '' },   // v1.3：三槽同时生效
            功法层: {},
            /* v1.9.0 师门：师父 / 师门身份 / 亲传 / 各类冷却日 / 保命是否用过 */
            师父: '', 师门: '', 亲传: false,
            月例日: -1, 讲道日: -1, 护法日: -1, 保命用过: false,
            探险日: -99999,          // v1.10.0：上次探险的天数（老档补成“从未去过”→ 立即可走）                               // v1.3：层数字段（升级未开放）

            功法熟练: {},                               // v1.3：层数字段（升级未开放）
            标记: [],
            已用事件: [],
            好感: {},
            主线: { 完成: [] },     // v1.7.3：主线进度
            委托池: { 日: -1, 手动剩: 2, 当前: [] },
            师父: '', 师门: '',
            黑市: { 日: -1, 手动剩: 2, 当前: [] },
            日志: [],
            负面: [],
            丹药冷却: {},
            委托记录: {},
            委托进行: [],
            支线完成: [],
            委托日计数: 0,
            委托日: -1,
            事件日: -1,
            事件次数: 0,
            打坐冷却旬: 0,          // v1.1：调息冷却（老档读进来补 0 就能玩）
            秘境: null,
            秘境记录: {},
            /* v1.11.0 ⑫：进宗门秘境前选的同行队友姓名（空串 = 不带） */
            同行队友: '',
            /* v1.11.0 ⑩：野外秘境的发现许可（编号 → 发现天数），以及上次撞见的天数（60 天冷却） */
            秘境发现: {},
            野外发现日: -99999,
            寿元: 0,
            已寿终: false,
            死亡方式: '',
            终老境界: '',
            坐化于: '',
            享年: 0,
            结局已看: false
        };
    }

    function 深(o) { return JSON.parse(JSON.stringify(o)); }

    /* 把缺席字段补上；返回补了哪些字段名 */
    function 补全(角色) {
        // v1.6.4：元气改名精力（老档兼容：把旧字段搬过来）
        if (角色.元气 !== undefined && 角色.精力 === undefined) 角色.精力 = 角色.元气;
        delete 角色.元气;
        const 默认 = 默认表();
        const 补 = [];
        for (const k in 默认) {
            if (角色[k] === undefined || 角色[k] === null && k !== '体质' && k !== '秘境') {
                if (角色[k] === null) continue;            // 体质/秘境 允许为 null
                角色[k] = 深(默认[k]);
                补.push(k);
            }
        }
        // 结构型字段的二次兜底（老档可能给的是 null / 非预期类型）
        if (!Array.isArray(角色.属性) || !角色.属性.length) { 角色.属性 = ['火']; 补.push('属性(重置)'); }
        // v1.6.4：灵根点数——老档没有这个字段，按现有属性每种折算 60 点（不丢进度）
        if (!角色.灵根 || typeof 角色.灵根 !== 'object') {
            const 表 = {};
            ((配置.五行 && 配置.五行.列表) || []).forEach(function (名) { 表[名] = 0; });
            (角色.属性 || []).forEach(function (名) { if (表[名] !== undefined) 表[名] = 60; });
            角色.灵根 = 表;
            补.push('灵根(旧档折算60点/种)');
        }
        ((配置.五行 && 配置.五行.列表) || []).forEach(function (名) {
            if (typeof 角色.灵根[名] !== 'number' || isNaN(角色.灵根[名])) 角色.灵根[名] = 0;
            角色.灵根[名] = Math.max(0, Math.min((配置.灵根 && 配置.灵根.上限) || 120, Math.round(角色.灵根[名])));
        });
        // 属性 = 有灵根的属性（按点数从高到低），保佁心法/功法门符/事件条件继续能用
        角色.属性 = 四界.角色.有效灵根(角色.灵根);
        if (!角色.属性.length) { 角色.灵根['火'] = 60; 角色.属性 = ['火']; 补.push('灵根(空→火60)'); }
        if (!Array.isArray(角色.背包)) { 角色.背包 = []; 补.push('背包(重置)'); }
        if (!Array.isArray(角色.已学功法)) { 角色.已学功法 = []; 补.push('已学功法(重置)'); }
        if (!Array.isArray(角色.标记)) { 角色.标记 = []; 补.push('标记(重置)'); }
        if (!Array.isArray(角色.已用事件)) { 角色.已用事件 = []; 补.push('已用事件(重置)'); }
        if (!Array.isArray(角色.日志)) { 角色.日志 = []; 补.push('日志(重置)'); }
        if (!Array.isArray(角色.负面)) { 角色.负面 = []; 补.push('负面(重置)'); }
        if (!角色.装备 || typeof 角色.装备 !== 'object') { 角色.装备 = { 武器: '', 衣物: '', 靴: '', 饰物: '' }; 补.push('装备(重置)'); }
        ['武器', '衣物', '靴', '饰物'].forEach(function (部) {
            if (角色.装备[部] === undefined) { 角色.装备[部] = ''; 补.push('装备.' + 部); }
        });
        if (!角色.好感 || typeof 角色.好感 !== 'object') { 角色.好感 = {}; 补.push('好感(重置)'); }
        /* v1.14.0：装备实例化迁移（幂等）
         *   旧格式：背包里的 {类型:'装备', 编号, 数量}，装备[部位] = 'E-xxxx'
         *   新格式：背包里的 {类型:'装备', 实例Id}，装备[部位] = 'EI-n'
         *   迁移时按清单数值造固定属性的实例，老档能继续穿/卖。
         */
        if (!角色.实例 || typeof 角色.实例 !== 'object') { 角色.实例 = {}; 补.push('实例(新建)'); }
        if (typeof 角色.实例序号 !== 'number') 角色.实例序号 = 0;
        {
            const 是旧编号 = function (v) { return typeof v === 'string' && /^E-/.test(v); };
            const 造 = function (编号) {
                const 清单 = 四界.数据.装备 && 四界.数据.装备.取 ? 四界.数据.装备.取(编号) : null;
                if (!清单) return null;
                return 四界.角色.造实例(角色, 清单);
            };
            /* 身上穿的 */
            Object.keys(角色.装备 || {}).forEach(function (部位) {
                const v = 角色.装备[部位];
                if (!是旧编号(v)) return;
                const 实 = 造(v);
                角色.装备[部位] = 实 ? 实.id : '';
                补.push('装备.' + 部位 + '→实例');
            });
            /* 背包里的 */
            const 新包 = [];
            let 迁了几件 = 0;
            (角色.背包 || []).forEach(function (项) {
                if (项 && 项.类型 === '装备' && 项.实例Id) { 新包.push(项); return; }
                if (项 && 项.类型 === '装备' && 项.编号) {
                    const n = Math.max(1, Math.round(项.数量 || 1));
                    for (let i = 0; i < n; i++) {
                        const 实 = 造(项.编号);
                        if (实) { 新包.push({ 类型: '装备', 实例Id: 实.id }); 迁了几件++; }
                    }
                    return;
                }
                新包.push(项);
            });
            if (迁了几件) { 角色.背包 = 新包; 补.push('背包装备→实例×' + 迁了几件); }
        }
        /* v1.9.1：去过（地图只显「境界够」+「去过」）；老档没这个字段，至少把当前地点算进去 */
        if (!Array.isArray(角色.去过)) { 角色.去过 = []; 补.push('去过(新建)'); }
        if (角色.地点 && 角色.去过.indexOf(角色.地点) < 0) { 角色.去过.push(角色.地点); 补.push('去过+当前地点'); }
        // v1.7.3：主线进度
        if (!角色.主线 || typeof 角色.主线 !== 'object') { 角色.主线 = { 完成: [] }; 补.push('主线(新建)'); }
        if (!Array.isArray(角色.主线.完成)) { 角色.主线.完成 = []; 补.push('主线.完成(重置)'); }
        // v1.3：功法槽 / 功法层 —— 老档只有 主修功法，把它补到心法槽
        if (!角色.功法槽 || typeof 角色.功法槽 !== 'object') { 角色.功法槽 = { 心法: '', 攻击: '', 身法: '' }; 补.push('功法槽(新建)'); }
        ['心法', '攻击', '身法'].forEach(function (k) {
            if (typeof 角色.功法槽[k] !== 'string') { 角色.功法槽[k] = ''; 补.push('功法槽.' + k); }
        });
        if (!角色.功法槽.心法 && 角色.主修功法) { 角色.功法槽.心法 = 角色.主修功法; 补.push('功法槽.心法=主修功法'); }
        if (角色.功法槽.心法) 角色.主修功法 = 角色.功法槽.心法;
        if (!角色.功法熟练 || typeof 角色.功法熟练 !== 'object') { 角色.功法熟练 = {}; 补.push('功法熟练(新建)'); }
        // v1.7.10：老档 功法层 1/2/3 → 入门/小成/熟练
        Object.keys(角色.功法层 || {}).forEach(function (k) {
            if (!角色.功法熟练[k]) {
                const 层 = 角色.功法层[k] || 1;
                const 境 = Math.max(0, Math.min(2, 层 - 1));
                const 阈 = [0, 100, 300];
                角色.功法熟练[k] = { 经验: 阈[境] || 0, 境界: 境 };
                补.push('功法熟练.' + k);
            }
        });
        if (!角色.丹药冷却 || typeof 角色.丹药冷却 !== 'object') { 角色.丹药冷却 = {}; 补.push('丹药冷却(重置)'); }
        if (!角色.秘境记录 || typeof 角色.秘境记录 !== 'object') { 角色.秘境记录 = {}; 补.push('秘境记录(重置)'); }
        /* v1.11.0：野外秘境发现许可，老档补空表 + 从未发现 */
        if (!角色.秘境发现 || typeof 角色.秘境发现 !== 'object') { 角色.秘境发现 = {}; 补.push('秘境发现(新建)'); }
        if (typeof 角色.野外发现日 !== 'number') { 角色.野外发现日 = -99999; 补.push('野外发现日'); }
        if (!角色.委托记录 || typeof 角色.委托记录 !== 'object') { 角色.委托记录 = {}; 补.push('委托记录(重置)'); }
        if (!Array.isArray(角色.委托进行)) { 角色.委托进行 = []; 补.push('委托进行(重置)'); }
        if (角色.秘境 && (角色.秘境.结束 || !角色.秘境.格列表)) { 角色.秘境 = null; 补.push('秘境(清中断)'); }

        // 好感补齐所有人物（新加了人物也不会出现 undefined）
        const 人物列 = 四界.数据 && 四界.数据.人物 ? 四界.数据.人物.列表 : [];
        人物列.forEach(function (p) {
            if (typeof 角色.好感[p.名称] !== 'number') { 角色.好感[p.名称] = p.初好感; 补.push('好感.' + p.名称); }
        });

        // 数值兜底：非数字一律回默认（防止手改档刷出 NaN）
        ['境界阶', '道行', '失败累计', '气血', '蓝量', '精力', '心境', '年龄', '天数', '灵石', '贡献点', '打坐冷却旬', '折寿年'].forEach(function (k) {
            if (typeof 角色[k] !== 'number' || isNaN(角色[k])) { 角色[k] = 深(默认[k]); 补.push(k + '(NaN兜底)'); }
        });
        角色.打坐冷却旬 = Math.max(0, 角色.打坐冷却旬 || 0);
        角色.折寿年 = Math.max(0, 角色.折寿年 || 0);
        // v1.1：先记下原始阶序，再把阶序钳回开放上限；
        // 为什么：以前只有“突破”路径会拦，用修改器/旧档造出的 90 阶会直接显示到「渡劫」——
        // 需求⑨要求调试面板/存档/展示/解锁四条路都封死，这里是第二条。
        const 原始阶 = (typeof 角色.境界阶 === 'number' && !isNaN(角色.境界阶)) ? 角色.境界阶 : 1;
        const 上限 = 配置.开放最高阶 || 36;
        角色.境界阶 = Math.max(1, Math.min(上限, Math.round(原始阶)));
        if (原始阶 > 上限) {
            const 需求 = 四界.数值.道行需求(上限);
            if (typeof 角色.道行 !== 'number' || isNaN(角色.道行)) 角色.道行 = 0;
            if (角色.道行 > 需求) 角色.道行 = 需求;      // 超出部分丢弃
            角色.失败累计 = 0;
            角色.日志 = Array.isArray(角色.日志) ? 角色.日志 : [];
            角色.日志.unshift('存档境界超出当前版本上限（读到 ' + 原始阶 + ' 阶），已调整至' +
                四界.数据.境界.取(上限).阶名 + '，超出部分的道行已丢弃');
            补.push('境界阶(超上限钳回)');
        }
        角色.心境 = Math.max(配置.心境.下限, Math.min(配置.心境.上限, 角色.心境));
        return 补;
    }

    function 有存储() {
        try { return typeof localStorage !== 'undefined' && localStorage !== null; } catch (e) { return false; }
    }

    /* ---------------- 4 槽存档（v1.5.0） ----------------
     * localStorage 键：四界_存档_1 … 四界_存档_4（前缀/槽数在 配置.存档槽键前缀 / 存档槽数）
     * 旧的单槽键（配置.存档键）只当迁移来源：第一次用到槽存档时，若槽①还空着，就把旧档搬过去。
     */
    function 槽数() {
        const n = parseInt(配置.存档槽数, 10);
        return (n > 0 ? n : 4);
    }
    function 槽键(槽) {
        const n = Math.max(1, Math.min(槽数(), parseInt(槽, 10) || 1));
        return (配置.存档槽键前缀 || '四界_存档_') + n;
    }

    /** 旧单槽 → 槽①（幂等：槽①已经有档就不动） */
    function 迁移旧槽() {
        if (!有存储()) return { 迁移: false };
        try {
            const 旧 = localStorage.getItem(键);
            if (!旧) return { 迁移: false };
            const 槽一 = localStorage.getItem(槽键(1));
            if (槽一) return { 迁移: false };
            localStorage.setItem(槽键(1), 旧);
            localStorage.removeItem(键);
            return { 迁移: true, 从: 键, 到: 槽键(1) };
        } catch (e) {
            return { 迁移: false };
        }
    }

    function 保存到槽(槽, 角色) {
        const n = Math.max(1, Math.min(槽数(), parseInt(槽, 10) || 1));
        if (!有存储()) return { 成功: false, 槽: n, 原因: '浏览器不允许本地存储（file:// 下部分浏览器会禁用）' };
        if (!角色 || !角色.姓名) return { 成功: false, 槽: n, 原因: '还没有角色可存' };
        try {
            角色.版本 = 配置.存档版本;
            角色.保存时间 = new Date().toISOString();
            localStorage.setItem(槽键(n), JSON.stringify(角色));
            return { 成功: true, 槽: n, 版本: 角色.版本 };
        } catch (e) {
            return { 成功: false, 槽: n, 原因: '写入失败：' + e.message };
        }
    }

    /** 把一段存档文本整理成可用角色（补全 + 迁移标记）；读不到有效档返回 null */
    function 整理(角色) {
        if (!角色 || typeof 角色 !== 'object') return null;
        if (!角色.姓名) return null;          // 只有「有没有名字」是硬门槛
        const 旧版本 = 角色.版本 || '0.0.0';
        const 补 = 补全(角色);
        /* v1.18.0：元婴装备主属性整体 ×5.2（原值打不动太虚残影）。
           实例属性是造实例时快照下来的，老存档不会自动变，这里按版本补一次。 */
        if (比版本(旧版本, '1.18.0') < 0 && 角色.实例) {
            Object.keys(角色.实例).forEach(function (id) {
                const 实 = 角色.实例[id];
                if (!实 || 实.境界档 !== '元婴' || 实.__加强) return;
                ['武器伤害', '气血', '蓝量', '防御力', '速度'].forEach(function (k) {
                    if (实.属性 && 实.属性[k] > 0) 实.属性[k] = Math.round(实.属性[k] * 5.2 * 100) / 100;
                });
                实.__加强 = true;
            });
            补.push('元婴装备属性已按 v1.18.0 上调');
        }
        角色.版本 = 配置.存档版本;
        const 警告 = 比版本(旧版本, 配置.存档版本) > 0
            ? '这份存档来自更新的版本（' + 旧版本 + '），当前为 ' + 配置.存档版本 + '，可能有字段不认识'
            : '';
        角色.__迁移 = { 从版本: 旧版本, 补全字段: 补, 警告: 警告 };
        return 角色;
    }

    function 读取槽(槽) {
        if (!有存储()) return null;
        迁移旧槽();
        let 角色 = null;
        try {
            const 文本 = localStorage.getItem(槽键(槽));
            if (!文本) return null;
            角色 = JSON.parse(文本);
        } catch (e) {
            return null;
        }
        return 整理(角色);
    }

    function 删除槽(槽) {
        if (!有存储()) return false;
        try { localStorage.removeItem(槽键(槽)); return true; } catch (e) { return false; }
    }

    /** 槽摘要（面板展示用）：不解出整份角色，只取几行字 */
    function 读槽摘要(槽) {
        const n = Math.max(1, Math.min(槽数(), parseInt(槽, 10) || 1));
        const 角色 = 读取槽(n);
        if (!角色) return { 槽: n, 空: true, 标题: '空槽位' };
        const 境 = 四界.数据.境界.取(角色.境界阶);
        const 寿元 = 四界.角色.当前寿元(角色);
        let 时间 = '';
        if (角色.保存时间) {
            const d = new Date(角色.保存时间);
            const p = function (x) { return (x < 10 ? '0' : '') + x; };
            if (!isNaN(d.getTime())) {
                时间 = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
                    p(d.getHours()) + ':' + p(d.getMinutes());
            }
        }
        return {
            槽: n, 空: false,
            姓名: 角色.姓名,
            境界名: 境.阶名,
            阶: 角色.境界阶,
            年龄: 角色.年龄,
            寿元: 寿元,
            余寿: Math.max(0, 寿元 - 角色.年龄),
            日期: 四界.角色.日期文本(角色.天数 || 0),
            道行: 角色.道行 || 0,
            灵石: 角色.灵石 || 0,
            保存时间: 时间,
            标题: 角色.姓名 + ' · ' + 境.阶名 + ' · ' + 角色.年龄 + ' 岁'
        };
    }

    function 槽列表() {
        迁移旧槽();
        const 表 = [];
        for (let i = 1; i <= 槽数(); i++) 表.push(读槽摘要(i));
        return 表;
    }

    function 任意有档() {
        if (!有存储()) return false;
        迁移旧槽();
        for (let i = 1; i <= 槽数(); i++) {
            try { if (localStorage.getItem(槽键(i))) return true; } catch (e) { }
        }
        return false;
    }

    /* 兼容旧接口：保存/读取 = 槽① */
    function 保存(角色) {
        return 保存到槽(1, 角色);
    }

    function 读取() {
        return 读取槽(1);
    }

    function 读取旧单槽() {
        if (!有存储()) return null;
        let 角色 = null;
        try {
            const 文本 = localStorage.getItem(键);
            if (!文本) return null;
            角色 = JSON.parse(文本);
        } catch (e) {
            return null;
        }
        return 整理(角色);
    }

    /* 比版本：a>b 返回 1，等 0，小 -1（只按 x.y.z 数字段） */
    function 比版本(a, b) {
        const pa = String(a).split('.').map(function (x) { return parseInt(x, 10) || 0; });
        const pb = String(b).split('.').map(function (x) { return parseInt(x, 10) || 0; });
        for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
            const x = pa[i] || 0, y = pb[i] || 0;
            if (x > y) return 1;
            if (x < y) return -1;
        }
        return 0;
    }

    function 有存档() { return 任意有档(); }

    function 清除() {
        if (!有存储()) return false;
        let 好 = true;
        try {
            localStorage.removeItem(键);
            for (let i = 1; i <= 槽数(); i++) localStorage.removeItem(槽键(i));
        } catch (e) { 好 = false; }
        return 好;
    }

    四界.存档 = {
        保存: 保存,                 // 兼容：= 保存到槽①
        读取: 读取,                 // 兼容：= 读槽①
        有存档: 有存档,             // v1.5.0：任意一槽有档即为真
        清除: 清除,                 // v1.5.0：清空全部槽 + 旧单槽
        补全: 补全,
        比版本: 比版本,
        默认表: 默认表,
        /* v1.5.0：4 槽 */
        槽数: 槽数,
        槽键: 槽键,
        保存到槽: 保存到槽,
        读取槽: 读取槽,
        删除槽: 删除槽,
        槽列表: 槽列表,
        读槽摘要: 读槽摘要,
        迁移旧槽: 迁移旧槽,
        读取旧单槽: 读取旧单槽
    };
})(typeof window !== 'undefined' ? window : globalThis);
