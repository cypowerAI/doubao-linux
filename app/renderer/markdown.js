'use strict';

/* 轻量 Markdown 渲染：无外部依赖、全量转义、只输出白名单标签。
   参考 FreeMD 的做法：渲染管线 + 严格转义 + 外链交给系统浏览器；
   本期不引 KaTeX/Mermaid（离线环境无 npm 源），公式与图表按代码块原样展示。 */

const MD = (() => {
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const safeUrl = (u) => {
    const v = String(u || '').trim();
    if (/^https?:\/\//i.test(v) || /^mailto:/i.test(v)) return v;
    if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml);/i.test(v)) return v;
    return '';
  };

  /* ---------- 行内 ---------- */

  function inline(raw) {
    const codes = [];
    let s = String(raw == null ? '' : raw).replace(/`([^`\n]+)`/g, (_m, c) => {
      codes.push(c);
      return `\u0000${codes.length - 1}\u0000`;
    });

    s = esc(s);

    // 图片：只接受安全协议
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, url) => {
      const u = safeUrl(url.replace(/&amp;/g, '&'));
      return u ? `<img class="md-img" src="${esc(u)}" alt="${esc(alt)}" loading="lazy" />` : esc(m);
    });

    // 链接：外链带上 data-href，由渲染层交给系统浏览器
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text, url) => {
      const u = safeUrl(url.replace(/&amp;/g, '&'));
      if (!u) return text;
      return `<a class="md-link" data-href="${esc(u)}" title="${esc(u)}">${text}</a>`;
    });

    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    s = s.replace(/\u0000(\d+)\u0000/g, (_m, i) => `<code class="md-code">${esc(codes[Number(i)])}</code>`);
    return s;
  }

  /* ---------- 块 ---------- */

  function render(src) {
    const lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;

    const isBlockStart = (line, next) => (
      /^\s*```/.test(line) ||
      /^#{1,6}\s+/.test(line) ||
      /^\s*>\s?/.test(line) ||
      /^\s*([-*+]|\d+\.)\s+/.test(line) ||
      /^\s*(---|\*\*\*|___)\s*$/.test(line) ||
      (line.includes('|') && next && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(next))
    );

    while (i < lines.length) {
      const line = lines[i];

      if (!line.trim()) { i += 1; continue; }

      // 代码块
      const fence = line.match(/^\s*```(\S*)\s*$/);
      if (fence) {
        const lang = fence[1] || 'text';
        const buf = [];
        i += 1;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) { buf.push(lines[i]); i += 1; }
        i += 1;
        out.push(`<div class="md-codeblock"><div class="md-codebar"><span>${esc(lang)}</span><button class="md-copy" type="button">复制</button></div><pre><code>${esc(buf.join('\n'))}</code></pre></div>`);
        continue;
      }

      // 标题
      const h = line.match(/^(#{1,6})\s+(.+)$/);
      if (h) {
        const lv = h[1].length;
        out.push(`<h${lv} class="md-h">${inline(h[2])}</h${lv}>`);
        i += 1;
        continue;
      }

      // 分隔线
      if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) { out.push('<hr class="md-hr" />'); i += 1; continue; }

      // 引用
      if (/^\s*>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^\s*>\s?/, '')); i += 1; }
        out.push(`<blockquote class="md-quote">${render(buf.join('\n'))}</blockquote>`);
        continue;
      }

      // 表格
      if (line.includes('|') && lines[i + 1] && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
        const parseRow = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const head = parseRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { rows.push(parseRow(lines[i])); i += 1; }
        out.push(`<div class="md-table-wrap"><table class="md-table"><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
        continue;
      }

      // 列表（支持两层缩进）
      if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
        const items = [];
        while (i < lines.length) {
          const m = lines[i].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
          if (!m) break;
          items.push({ indent: Math.floor(m[1].length / 2), ordered: /\d/.test(m[2]), text: m[3] });
          i += 1;
        }
        out.push(renderList(items));
        continue;
      }

      // 段落
      const para = [];
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i], lines[i + 1])) {
        para.push(lines[i]);
        i += 1;
      }
      if (!para.length) { i += 1; continue; }
      out.push(`<p class="md-p">${para.map((l) => inline(l)).join('<br />')}</p>`);
    }

    return out.join('');
  }

  function renderList(items) {
    const root = { children: [] };
    const stack = [{ indent: -1, node: root }];
    for (const it of items) {
      while (stack.length > 1 && it.indent <= stack[stack.length - 1].indent) stack.pop();
      const parent = stack[stack.length - 1].node;
      const node = { ordered: it.ordered, text: it.text, children: [] };
      parent.children.push(node);
      stack.push({ indent: it.indent, node });
    }
    return renderNodes(root.children);
  }

  function renderNodes(nodes) {
    if (!nodes.length) return '';
    const ordered = nodes[0].ordered;
    const tag = ordered ? 'ol' : 'ul';
    const body = nodes.map((n) => {
      const task = n.text.match(/^\[( |x|X)\]\s+(.*)$/);
      const inner = task
        ? `<span class="md-check${task[1].toLowerCase() === 'x' ? ' on' : ''}">${task[1].toLowerCase() === 'x' ? '✓' : ''}</span>${inline(task[2])}`
        : inline(n.text);
      return `<li class="md-li${task ? ' task' : ''}">${inner}${renderNodes(n.children)}</li>`;
    }).join('');
    return `<${tag} class="md-list">${body}</${tag}>`;
  }

  return { render, inline, esc };
})();

if (typeof module !== 'undefined') module.exports = { MD };
