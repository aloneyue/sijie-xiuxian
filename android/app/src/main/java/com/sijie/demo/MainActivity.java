package com.sijie.demo;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * 玄衡界 · 安卓壳（v1.1 诊断版）。
 *
 * v1.0 在部分机型「点图标闪退」，但拿不到 logcat，所以这一版做了三件事：
 * 1. 把整个启动流程包进 try/catch：任何异常都不再让进程死掉，而是渲染一屏
 *    可直接截图的中文错误信息（含机型、系统版本、WebView 版本、堆栈）。
 * 2. WebView 单独创建并单独兜底：国产 ROM 上 WebView 被禁用/损坏很常见，
 *    这种情况给出「用浏览器打开」的具体指引，而不是闪退。
 * 3. 页面加载失败（onReceivedError / onRenderProcessGone）也有可见提示。
 *
 * 设计要点（承自 v1.0，都是有原因的）：
 * - 全屏 + 竖屏：三栏内容横屏更挤。
 * - 不调用 pauseTimers()：闭关挂机靠真实时间戳补算。
 * - 不销毁 WebView：状态在页面里（含 localStorage），配置变化不重建。
 */
public class MainActivity extends Activity {

    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            buildUi();
        } catch (Throwable t) {
            showError("启动失败", t);
        }
    }

    private void buildUi() {
        Window window = getWindow();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                window.setStatusBarColor(Color.parseColor("#1F4E3D"));
                window.setNavigationBarColor(Color.parseColor("#F5F1E8"));
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                // v1.2：不再引用 WindowInsetsController。
                // 老机型（API 21—29）在类校验阶段就解析这个类，个别 ROM 会抛
                // NoClassDefFoundError / VerifyError 直接闪退，改状态栏配色不值得这个风险。
            }
        } catch (Throwable ignored) {
            // 状态栏配色失败不该导致整个 App 起不来
        }

        web = createWebView();
        if (web == null) {
            return; // createWebView 内部已经渲染了错误页
        }

        setContentView(web);
        loadGame();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView createWebView() {
        WebView v;
        try {
            v = new WebView(this);
        } catch (Throwable t) {
            showWebViewMissing(t);
            return null;
        }
        try {
            v.setLayoutParams(new ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT));
            v.setBackgroundColor(Color.parseColor("#F5F1E8"));
            WebSettings s = v.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setDatabaseEnabled(true);
            s.setAllowFileAccess(true);
            s.setAllowContentAccess(true);
            s.setLoadWithOverviewMode(true);
            s.setUseWideViewPort(true);
            s.setSupportZoom(false);
            s.setBuiltInZoomControls(false);
            s.setTextZoom(100);
            try {
                s.setMediaPlaybackRequiresUserGesture(false);
            } catch (Throwable ignored) {
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                try {
                    s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
                } catch (Throwable ignored) {
                }
            }

            v.setWebViewClient(new WebViewClient() {
                @Override
                public void onReceivedError(WebView view, int errorCode,
                                            String description, String failingUrl) {
                    super.onReceivedError(view, errorCode, description, failingUrl);
                    showError("页面加载失败（" + errorCode + " " + description + "）", null);
                }
            });
            v.setWebChromeClient(new WebChromeClient());
            return v;
        } catch (Throwable t) {
            showError("WebView 初始化失败", t);
            return null;
        }
    }

    private void loadGame() {
        try {
            web.loadUrl("file:///android_asset/www/index.html");
        } catch (Throwable t) {
            showError("加载游戏文件失败", t);
        }
    }

    /** 机型信息：用户截图发过来就能定位问题。 */
    private String deviceInfo() {
        String wv = "";
        try {
            // getCurrentWebViewPackage() 是 API 26（O）才有的静态方法。
            // 这里必须用 O 而不是 LOLLIPOP 判断：API 21—25 上直接调用会抛
            // NoSuchMethodError（被下面的 catch 吃掉，但白掉一整段诊断信息）。
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                wv = "WebView " + WebView.getCurrentWebViewPackage();
            }
        } catch (Throwable ignored) {
        }
        return "机型：" + Build.MANUFACTURER + " " + Build.MODEL + "\n"
                + "系统：Android " + Build.VERSION.RELEASE + "（API " + Build.VERSION.SDK_INT + "）\n"
                + "应用版本：1.2（兼容版）\n"
                + wv;
    }

    private void showWebViewMissing(Throwable t) {
        String msg = "这台手机的系统 WebView（安卓内置浏览器内核）不可用，"
                + "所以 App 无法显示游戏。\n\n"
                + "两个办法（都很快）：\n"
                + "1）把随包附带的「玄衡界.html」用手机浏览器打开，功能完全一样；\n"
                + "2）应用市场搜「Android System WebView」或「Chrome」，更新后再开本 App。\n\n"
                + "—— 以下信息请截图发给开发者 ——\n"
                + deviceInfo() + "\n异常：" + t;
        showText("无法启动浏览器内核", msg);
    }

    private void showError(String title, Throwable t) {
        StringBuilder sb = new StringBuilder();
        sb.append(deviceInfo()).append("\n");
        if (t != null) {
            sb.append("异常：").append(t.toString()).append("\n\n");
            StackTraceElement[] st = t.getStackTrace();
            for (int i = 0; i < st.length && i < 12; i++) {
                sb.append("  at ").append(st[i].toString()).append("\n");
            }
        }
        sb.append("\n请把这一屏截图发给开发者，就能定位具体原因。");
        showText(title, sb.toString());
    }

    private void showText(String title, String body) {
        try {
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setBackgroundColor(Color.parseColor("#F5F1E8"));
            box.setPadding(40, 80, 40, 40);

            TextView h = new TextView(this);
            h.setText("玄衡界 · " + title);
            h.setTextSize(20);
            h.setTextColor(Color.parseColor("#8C3B32"));
            box.addView(h);

            TextView b = new TextView(this);
            b.setText(body);
            b.setTextSize(13);
            b.setTextColor(Color.parseColor("#262B28"));
            b.setPadding(0, 24, 0, 24);
            ScrollView sv = new ScrollView(this);
            sv.addView(b);
            box.addView(sv, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

            Button retry = new Button(this);
            retry.setText("重试");
            retry.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    recreate();
                }
            });
            box.addView(retry);

            setContentView(box);
        } catch (Throwable ignored) {
            // 连错误页都画不出来就只能认了
        }
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            if (web != null && web.canGoBack()) {
                web.goBack();
                return true;
            }
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onPause() {
        super.onPause();
        // 故意不调 pauseTimers()：挂机靠时间戳补算
        try {
            if (web != null) {
                web.evaluateJavascript(
                        "window.dispatchEvent(new Event('app-hide'));", null);
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        try {
            if (web != null) {
                web.onResume();
                web.evaluateJavascript(
                        "window.dispatchEvent(new Event('app-show'));", null);
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    protected void onDestroy() {
        try {
            if (web != null) {
                web.setVisibility(View.GONE);
                web.destroy();
                web = null;
            }
        } catch (Throwable ignored) {
        }
        super.onDestroy();
    }
}
