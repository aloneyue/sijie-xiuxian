// 把「四界演示版」打成单文件 HTML（内联全部 css/js），供手机/微信直接打开
// 用法：node tools/打包单文件.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SRC = path.join(ROOT, "index.html");
const OUT_DIR = path.join(ROOT, "dist");

let html = fs.readFileSync(SRC, "utf8");

// 1. 内联 CSS
html = html.replace(/<link[^>]*href="([^"]+\.css)"[^>]*>/gi, (_, href) => {
  const p = path.join(ROOT, href);
  const css = fs.readFileSync(p, "utf8");
  return `<style>\n/* ${href} */\n${css}\n</style>`;
});

// 2. 内联 JS（保持顺序）
let count = 0;
html = html.replace(/<script\s+src="([^"]+\.js)"\s*><\/script>/gi, (_, src) => {
  const p = path.join(ROOT, src);
  const js = fs.readFileSync(p, "utf8");
  count++;
  // 防止脚本里出现 </script> 提前闭合
  const safe = js.split("</script>").join("<\\/script>");
  return `<script>\n/* ${src} */\n${safe}\n</script>`;
});

// 3. 移动端增强：禁止双击缩放、锁定视口、去掉 iOS 点击高亮
html = html.replace(
  '<meta name="viewport"',
  '<meta name="format-detection" content="telephone=no">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="theme-color" content="#141821">\n<meta name="viewport"'
);
html = html.replace("</head>", `<style>
  html, body { -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent; }
  body { overscroll-behavior-y: contain; }
</style>
</head>`);

// 4. 校验：不应再有外链
const bad = [];
if (/<link[^>]*href="css\//i.test(html)) bad.push('仍有 css 外链');
if (/<script\s+src="/i.test(html)) bad.push('仍有 js 外链');

fs.mkdirSync(OUT_DIR, { recursive: true });
const out = path.join(OUT_DIR, "四界.html");
fs.writeFileSync(out, html, "utf8");

console.log(`内联脚本 ${count} 个`);
console.log(`产出：${out}（${(fs.statSync(out).size / 1024).toFixed(1)} KB）`);
if (bad.length) { console.error("校验失败：" + bad.join("；")); process.exit(1); }
console.log("校验：无外链 ✓");
