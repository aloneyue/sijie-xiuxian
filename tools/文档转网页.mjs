// tools/文档转网页.mjs —— 把 docs/*.md 转成同目录同名的 .html（零依赖）
// 用法：node tools/文档转网页.mjs docs/四界世界观总纲.md
// 只支持本仓库文档实际用到的 Markdown 子集：标题 / 表格 / 引用 / 分隔线 / 无序表 / 有序表 / 段落 / 粗体 / 行内代码 / 斜体
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const 输入 = process.argv[2];
if (!输入) { console.error('用法: node tools/文档转网页.mjs <文件.md>'); process.exit(1); }
const 源 = readFileSync(输入, 'utf8').replace(/\r\n/g, '\n');

const 行内 = s => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
  .replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>')
  .replace(/【典[＋+·][^】]*】/g, '<span class="tag t1">典</span><span class="tag t2">案</span>')
  .replace(/【案[·・][^】]*】/g, '<span class="tag t2">案</span>')
  .replace(/【典】/g, '<span class="tag t1">典</span>')
  .replace(/【案】/g, '<span class="tag t2">案</span>')
  .replace(/【空】/g, '<span class="tag t3">空</span>')
  .replace(/【实装[^】]*】/g, '<span class="tag t4">实装</span>');

const 行们 = 源.split('\n');
let 出 = [], i = 0, 标题 = '文档';
const flushList = (buf, ordered) => {
  if (!buf.length) return '';
  const tag = ordered ? 'ol' : 'ul';
  return `<${tag}>${buf.map(x => `<li>${行内(x)}</li>`).join('')}</${tag}>`;
};

while (i < 行们.length) {
  const 行 = 行们[i];
  if (/^\s*$/.test(行)) { i++; continue; }
  if (/^---+$/.test(行.trim())) { 出.push('<hr>'); i++; continue; }
  if (/^```/.test(行)) {
    const buf = [];
    i++;
    while (i < 行们.length && !/^```/.test(行们[i])) { buf.push(行们[i]); i++; }
    i++; // 跳过结尾的 ```
    出.push('<pre>' + buf.join('\n').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</pre>');
    continue;
  }
  const h = 行.match(/^(#{1,4})\s+(.*)$/);
  if (h) {
    const lv = h[1].length;
    if (lv === 1) 标题 = h[2];
    出.push(`<h${lv}>${行内(h[2])}</h${lv}>`);
    i++; continue;
  }
  if (/^>\s?/.test(行)) {
    const buf = [];
    while (i < 行们.length && /^>\s?/.test(行们[i])) { buf.push(行们[i].replace(/^>\s?/, '')); i++; }
    出.push('<blockquote>' + buf.filter(s => s.trim()).map(s => `<p>${行内(s)}</p>`).join('') + '</blockquote>');
    continue;
  }
  if (/^\|/.test(行)) {
    const rows = [];
    while (i < 行们.length && /^\|/.test(行们[i])) { rows.push(行们[i]); i++; }
    const 切 = r => r.replace(/^\||\|$/g, '').split('|').map(s => s.trim());
    const 头 = 切(rows[0]);
    const body = rows.slice(1).filter(r => !/^\|[\s:|-]+\|$/.test(r)).map(切);
    出.push('<table><thead><tr>' + 头.map(c => `<th>${行内(c)}</th>`).join('') + '</tr></thead><tbody>'
      + body.map(r => '<tr>' + r.map(c => `<td>${行内(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
    continue;
  }
  if (/^\s*[-*]\s+/.test(行)) {
    const buf = [];
    while (i < 行们.length && /^\s*[-*]\s+/.test(行们[i])) { buf.push(行们[i].replace(/^\s*[-*]\s+/, '')); i++; }
    出.push(flushList(buf, false)); continue;
  }
  if (/^\s*\d+\.\s+/.test(行)) {
    const buf = [];
    while (i < 行们.length && /^\s*\d+\.\s+/.test(行们[i])) { buf.push(行们[i].replace(/^\s*\d+\.\s+/, '')); i++; }
    出.push(flushList(buf, true)); continue;
  }
  // 段落：吃到空行为止
  const buf = [];
  while (i < 行们.length && !/^\s*$/.test(行们[i]) && !/^(#{1,4}\s|>|\||\s*[-*]\s|\s*\d+\.\s|---+$)/.test(行们[i])) { buf.push(行们[i]); i++; }
  if (buf.length) 出.push(`<p>${buf.map(行内).join('<br>')}</p>`);
  else { 出.push(`<p>${行内(行)}</p>`); i++; }
}

const html = `<!doctype html><html lang="zh"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${标题}</title>
<style>
:root{--纸:#f7f6f2;--墨:#1f1e1c;--线:#d8d5cb;--深:#3c3c60;--浅:#eceae4;--朱:#8c3b32}
*{box-sizing:border-box}
body{max-width:1040px;margin:0 auto;padding:36px 22px 100px;background:var(--纸);color:var(--墨);
font:16px/1.85 "Songti SC","SimSun","Microsoft YaHei",serif}
h1{font-size:30px;line-height:1.4;border-bottom:3px double var(--深);padding-bottom:14px;margin-bottom:6px}
h2{font-size:21px;color:var(--深);margin:46px 0 12px;padding-left:11px;border-left:4px solid #6b6b9a}
h3{font-size:17px;color:var(--深);margin:26px 0 8px}
p{margin:9px 0}
blockquote{margin:12px 0;padding:10px 16px;background:var(--浅);border-left:3px solid #9a9ab8;color:#4a4844;font-size:15px;border-radius:0 4px 4px 0}
blockquote p{margin:3px 0}
table{border-collapse:collapse;width:100%;margin:14px 0;font-size:14px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.04)}
th,td{border:1px solid var(--线);padding:6px 10px;text-align:left;vertical-align:top;word-break:break-word}
td:first-child,th:first-child{white-space:nowrap;word-break:keep-all;width:1%}
th{background:var(--浅);color:var(--深);font-weight:600}
tr:nth-child(even) td{background:#faf9f6}
ul,ol{margin:8px 0 8px 4px;padding-left:22px}
li{margin:3px 0}
code{background:#ebe8e0;padding:1px 5px;border-radius:3px;font:13px/1.6 Consolas,monospace}
pre{background:#2b2b33;color:#eee;padding:12px 14px;border-radius:5px;overflow:auto;font:13px/1.7 Consolas,monospace}
hr{border:0;border-top:1px solid var(--线);margin:40px 0}
.tag{display:inline-block;font:12px/1.5 "Microsoft YaHei",sans-serif;padding:0 5px;border-radius:3px;margin:0 1px;vertical-align:1px}
.t1{background:#3c5a3c;color:#fff}.t2{background:#8c6d32;color:#fff}.t3{background:#8c3b32;color:#fff}.t4{background:#39466b;color:#fff}
@media(max-width:640px){body{padding:22px 14px 70px;font-size:15px}table{font-size:13px}th,td{padding:4px 6px}}
</style>
${出.join('\n')}
</html>`;

const 输出 = 输入.replace(/\.md$/i, '.html');
writeFileSync(输出, html, 'utf8');
console.log(`已生成 ${输出}（${(html.length / 1024).toFixed(1)} KB）`);

