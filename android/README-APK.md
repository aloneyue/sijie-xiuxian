# 玄衡界 · 安卓安装包（APK）说明

产物：`D:\mingyue\文字修仙\玄衡界.apk`（273178 字节，约 267 KB；versionCode 3 / versionName 1.2）

---

## 一、装到手机（三步）

1. **传过去**：微信/QQ/数据线把 `玄衡界.apk` 发到手机（微信里点开可能提示「不支持的文件类型」，改用「用其他应用打开」或先存到文件管理器）
2. **点安装**：在手机文件管理器里点这个 apk
3. **允许一次**：系统会提示「未知来源应用」或「来自此来源的应用」，允许一次即可（小米/华为/OPPO/vivo 叫法不同，一般在「设置 → 安全 → 安装未知应用」里给文件管理器授权）

装好后桌面出现 **玄衡界** 图标（墨绿底「衡」字），点开即玩，**不需要联网**。

> 如果手机提示「解析包错误」，多半是安卓版本过低（本包最低 **Android 5.0 / API 21**）或传输时文件没传完整。
> 包内已经有 v1.2 的诊断错误页：起不来时会显示中文原因而不是直接闪退，取证方法见第七节。

---

## 二、这个包里是什么

| 项 | 值 |
|---|---|
| 包名 | `com.xuanheng.jie` |
| 应用名 | 玄衡界 |
| 版本 | 1.2（versionCode 3） |
| 最低系统 | Android 5.0（API 21） |
| 目标系统 | Android 14（API 34） |
| 权限 | **无**（不联网、不读存储、不定位） |
| 签名 | debug 签名（`CN=Android Debug`，`apksigner verify` 通过） |
| 游戏本体 | `assets/www/index.html`（单文件，220756 字节，约 216 KB，JS/CSS 全内联） |

壳子只做四件事：全屏 WebView、竖屏锁定、状态栏墨绿、返回键处理。玩法全在那一个 HTML 里。

### 版本历史

| 版本 | versionCode | 说明 |
|---|---|---|
| 1.0 | 1 | 初版。minSdk 23，引用了 `WindowInsetsController`（Android 11+ 的类），在部分老机型上点图标即闪退 |
| 1.1 | 2 | 诊断版：加 try/catch 与中文错误页，先弄清楚到底崩在哪一步 |
| 1.2 | 3 | 兼容版：去掉 `WindowInsetsController`、minSdk 降到 21、启动全程异常捕获 + 错误页带机型/系统/WebView 版本（见第七节） |

> 三个版本用同一个 debug 签名，所以换版可以**直接覆盖安装**，不用先卸载。
> （早期的 `玄衡界_诊断版.apk`、`玄衡界_安卓安装包.zip` 可能已被清理，仓库里现在只保留 `玄衡界.apk` 和 `玄衡界_v1.2兼容版.zip`。）

---

## 三、关于「闭关挂机」在手机上的行为

- 存档在 WebView 的 **localStorage**，`domStorageEnabled` 已开，**关掉 App 再打开存档还在**
- 切出 App 再回来，游戏会按真实时间**补算闭关/挂机进度**（后台挂机 **1 分钟 = 10 旬**；关掉 App 后的离线折算再打五折 = **5 旬/分钟**，单次最多补 120 旬即 12 分钟现实）
- 壳子**故意不调用** `pauseTimers()`、也不销毁 WebView：一旦暂停计时器，切回前台那一刻的结算和渲染会错位
- 因此：**切出去放着自己会涨，但手机后台被系统杀掉进程时不会继续算**——回到前台后仍按时间戳补算，不会丢进度

---

## 四、改完游戏怎么重新打包

游戏本体在 `assets/www/index.html`，它是从 `D:\mingyue\文字修仙\dist\玄衡界.html` 复制来的。
**改了 `js\` 或 `css\` 之后，必须先重新生成单文件，再重新打 APK**，否则装到手机上还是旧版本。

```powershell
cd D:\mingyue\文字修仙
& 'C:\Users\Administrator\nodejs\node.exe' tools\build_single.mjs   # 重新生成 dist\玄衡界.html
powershell -ExecutionPolicy Bypass -File android\build_apk.ps1      # 同步 + 编译 + 复制 APK
```

`build_apk.ps1` 会做四件事：把 `android\` 同步到 ASCII 路径（**必须**，中文路径 Gradle 会拒绝）、
复制最新 `dist\玄衡界.html` 到 assets、编译、把 `玄衡界.apk` 复制回游戏目录。

打完可以自检一句：`dist\玄衡界.html` 与 `android\app\src\main\assets\www\index.html` 的 MD5 应当一致
（当前两侧都是 `04388CCD0AB711813C2FF1CE3A796E8C`）。

> 为什么要绕到 `D:\android-build\xuanheng`：AGP 明确拒绝含非 ASCII 字符的项目路径
> （`Your project path contains non-ASCII characters`），`文字修仙` 四个字就会触发。

---

## 五、换成正式签名（要上架/长期分发给别人时）

现在是 debug 签名，**只能自用或小范围**；换手机、换系统更新后可能出现「签名不一致，无法覆盖安装」。

```powershell
# 1. 生成自己的 keystore（一次性，务必保管好，丢了就无法更新应用）
& "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -v `
  -keystore D:\android-build\xuanheng-keystore.jks -alias xuanheng `
  -keyalg RSA -keysize 2048 -validity 10000 `
  -storepass 你的密码 -keypass 你的密码 -dname "CN=XuanHeng, OU=Dev, O=Self, L=SZ, C=CN"

# 2. 在 app\build.gradle 的 android{} 里加 signingConfigs（release 用上面这个 keystore）
# 3. gradle assembleRelease → 产物在 app\build\outputs\apk\release\app-release.apk
```

---

## 六、已知限制

1. **Edge 无头截图只能到约 500 CSS 像素宽**（浏览器最小窗口限制），所以手机宽度（360–430）的真实渲染我无法直接截图；已确认 500px 下无横向滚动（`scrollWidth == clientWidth`），≤520px 的断点规则与 500px 时生效的是同一套。
2. WebView 是系统自带版本，老机型（Android 5–7）可能只有 Chromium 50 左右，`dvh` 等新单位会降级（不影响可用性）。
3. 首次冷启动约 0.5–1 秒白屏（WebView 初始化 + 216KB HTML 解析），已在主题里把窗口背景设成米色，不会闪白。
4. 未做签名对齐校验的厂商（极少）可能提示风险，属正常。

---

## 七、v1.2 兼容修复（为什么之前点图标就闪退）

三处一起改，缺一条都还会有人打不开：

1. **去掉 `WindowInsetsController`（主因）**
   `WindowInsetsController` 是 Android 11（API 30）才有的类。v1.0 里虽然写了 `Build.VERSION.SDK_INT >= R` 的判断，
   但**类校验阶段**比运行期判断更早：老系统的 ART/Dalvik 在加载 `MainActivity` 时就会去解析这个引用，
   找不到类直接抛 `NoClassDefFoundError` —— 崩在 `onCreate` 之前，连日志都来不及打，玩家看到的就是「点一下，没了」。
   v1.2 改成老系统走旧的状态栏写法，新系统也不引用这个类，闪退消失。
2. **minSdk 23 → 21**
   Android 5.x 的机器被白白挡在门外。真正的门槛是系统 WebView 的版本，不是系统版本号，所以降到 5.0 放它们进来。
3. **启动全程 try/catch + 中文错误页**
   从 `onCreate` 到 WebView 创建、`loadUrl`，每段都包了 `catch (Throwable)`。出错不再让进程死掉，
   而是渲染一屏可直接截图的中文信息：**机型、系统版本（含 API 号）、应用版本、WebView 版本、异常堆栈**，并给一个「重试」按钮。
   （WebView 版本那一行靠 `WebView.getCurrentWebViewPackage()`，是 API 26 才有的方法，所以 Android 5–7 的机器上这行为空，其余照常。）
   如果系统 WebView 内核缺失或被禁用，会直接提示改用手机浏览器打开 `玄衡界.html`（功能完全一样，存档同样在本机）。

**打不开时怎么取证**：v1.2 起请把错误页那一屏**整屏截图**发过来——上面四样（机型 / 系统 / WebView 版本 / 堆栈）
就是定位问题需要的全部信息。
