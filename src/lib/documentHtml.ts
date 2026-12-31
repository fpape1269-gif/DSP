// Safe HTML sanitizer and Markdown-to-HTML converter for ONLYOFFICE-style lesson documents.
// Zero external dependencies; uses browser DOMParser with a strict tag & attribute allowlist.

const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'H1',
  'H2',
  'H3',
  'H4',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'STRIKE',
  'MARK',
  'SPAN',
  'SUB',
  'SUP',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'PRE',
  'CODE',
  'HR',
  'TABLE',
  'THEAD',
  'TBODY',
  'TR',
  'TH',
  'TD',
  'A',
  'DIV',
  'FONT',
]);

const ALLOWED_STYLE_PROPS = new Set(['text-align', 'color', 'background-color']);

const SAFE_COLOR_REGEX =
  /^(#[0-9a-fA-F]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\)|transparent|inherit|black|white)$/;

const SAFE_ALIGN_VALUES = new Set(['left', 'center', 'right', 'justify']);

function filterSafeStyle(rawStyle: string): string {
  const safeParts: string[] = [];
  const declarations = rawStyle.split(';');
  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop) || !val) continue;

    if (prop === 'text-align' && SAFE_ALIGN_VALUES.has(val.toLowerCase())) {
      safeParts.push(`text-align: ${val.toLowerCase()}`);
    } else if (
      (prop === 'color' || prop === 'background-color') &&
      SAFE_COLOR_REGEX.test(val)
    ) {
      safeParts.push(`${prop}: ${val}`);
    }
  }
  return safeParts.join('; ');
}

function isSafeHref(raw: string): boolean {
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeDocumentHtml(input: string): string {
  if (!input || typeof DOMParser === 'undefined') return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${input}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.COMMENT_NODE) {
        node.removeChild(child);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;

      const el = child as HTMLElement;
      const tag = el.tagName.toUpperCase();

      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
        node.removeChild(el);
        continue;
      }

      if (!ALLOWED_TAGS.has(tag)) {
        // Unwrap unknown tags while preserving their sanitized inner content
        walk(el);
        while (el.firstChild) {
          node.insertBefore(el.firstChild, el);
        }
        node.removeChild(el);
        continue;
      }

      // Convert deprecated <font color="..."> to clean <span style="color:...">
      if (tag === 'FONT') {
        const span = doc.createElement('span');
        const colorAttr = el.getAttribute('color');
        if (colorAttr && SAFE_COLOR_REGEX.test(colorAttr.trim())) {
          span.setAttribute('style', `color: ${colorAttr.trim()}`);
        }
        while (el.firstChild) {
          span.appendChild(el.firstChild);
        }
        node.replaceChild(span, el);
        walk(span);
        continue;
      }

      // Filter attributes strictly
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name === 'style') {
          const safeStyle = filterSafeStyle(attr.value);
          if (safeStyle) {
            el.setAttribute('style', safeStyle);
          } else {
            el.removeAttribute('style');
          }
        } else if (tag === 'A' && name === 'href') {
          if (isSafeHref(attr.value)) {
            el.setAttribute('target', '_blank');
            el.setAttribute('rel', 'noopener noreferrer');
          } else {
            el.removeAttribute('href');
          }
        } else if (tag === 'A' && (name === 'target' || name === 'rel')) {
          // handled above
        } else if ((tag === 'TD' || tag === 'TH') && (name === 'colspan' || name === 'rowspan')) {
          const num = parseInt(attr.value, 10);
          if (!Number.isNaN(num) && num >= 1 && num <= 12) {
            el.setAttribute(name, String(num));
          } else {
            el.removeAttribute(name);
          }
        } else if (tag === 'DIV' && name === 'data-callout') {
          el.setAttribute('data-callout', 'note');
        } else {
          el.removeAttribute(attr.name);
        }
      }

      walk(el);
    }
  };

  walk(root);
  return root.innerHTML;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatInlineMarkdown(raw: string): string {
  let out = escapeHtml(raw);
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return out;
}

function looksLikeHtml(value: string): boolean {
  return /<\s*(p|h1|h2|h3|h4|div|ul|ol|li|table|blockquote|pre|strong|em|u|br|hr)\b/i.test(value);
}

/**
 * Ensures any lesson body (legacy Markdown or rich HTML from ONLYOFFICE editor)
 * is converted to clean, sanitized HTML ready for the document sheet.
 */
export function contentToDocumentHtml(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (looksLikeHtml(trimmed)) {
    return sanitizeDocumentHtml(trimmed);
  }

  // Convert legacy Markdown to clean semantic HTML
  const lines = trimmed.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    if (line.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(escapeHtml(lines[i]));
        i++;
      }
      i++;
      html.push(`<pre><code>${codeLines.join('\n')}</code></pre>`);
      continue;
    }

    if (line === '---' || line === '***') {
      html.push('<hr />');
      i++;
      continue;
    }

    if (line.startsWith('### ')) {
      html.push(`<h3>${formatInlineMarkdown(line.slice(4))}</h3>`);
      i++;
      continue;
    }
    if (line.startsWith('## ')) {
      html.push(`<h2>${formatInlineMarkdown(line.slice(3))}</h2>`);
      i++;
      continue;
    }
    if (line.startsWith('# ')) {
      html.push(`<h1>${formatInlineMarkdown(line.slice(2))}</h1>`);
      i++;
      continue;
    }

    if (line.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(formatInlineMarkdown(lines[i].trim().slice(2)));
        i++;
      }
      html.push(`<blockquote>${quoteLines.map((q) => `<p>${q}</p>`).join('')}</blockquote>`);
      continue;
    }

    if (line.startsWith('- ') || line.startsWith('* ')) {
      const items: string[] = [];
      while (
        i < lines.length &&
        (lines[i].trim().startsWith('- ') || lines[i].trim().startsWith('* '))
      ) {
        items.push(`<li>${formatInlineMarkdown(lines[i].trim().slice(2))}</li>`);
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (/^\d+\.\s/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
        items.push(`<li>${formatInlineMarkdown(lines[i].trim().replace(/^\d+\.\s/, ''))}</li>`);
        i++;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('>') &&
      !lines[i].trim().startsWith('- ') &&
      !lines[i].trim().startsWith('* ') &&
      !lines[i].trim().startsWith('```') &&
      !/^\d+\.\s/.test(lines[i].trim()) &&
      lines[i].trim() !== '---'
    ) {
      paraLines.push(formatInlineMarkdown(lines[i].trim()));
      i++;
    }
    html.push(`<p>${paraLines.join('<br />')}</p>`);
  }

  return sanitizeDocumentHtml(html.join(''));
}

export function isDocumentHtmlEmpty(html: string): boolean {
  const plain = html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  return plain.length === 0;
}

/**
 * Extracts clean, line-broken plain text from lesson HTML or Markdown
 * for the intelligent question generator.
 */
export function htmlToPlainText(raw: string): string {
  const safeHtml = contentToDocumentHtml(raw);
  if (!safeHtml) return '';
  if (typeof DOMParser === 'undefined') {
    return safeHtml
      .replace(/<\/(p|div|h[1-4]|li|tr|blockquote|pre)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${safeHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const blocks = root.querySelectorAll('p, h1, h2, h3, h4, li, tr, blockquote, pre, hr');
  if (blocks.length === 0) {
    return (root.textContent || '').replace(/\u00a0/g, ' ').trim();
  }

  const lines: string[] = [];
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = (child.textContent || '').replace(/\u00a0/g, ' ').trim();
        if (text) lines.push(text);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toUpperCase();
      if (tag === 'HR') continue;
      if (tag === 'BR') {
        lines.push('');
        continue;
      }
      if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4') {
        const text = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
        if (text) lines.push(`\n${text}\n`);
        continue;
      }
      if (tag === 'LI') {
        const text = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
        if (text) lines.push(`- ${text}`);
        continue;
      }
      if (tag === 'TR') {
        const cells = Array.from(el.querySelectorAll('th, td'))
          .map((c) => (c.textContent || '').replace(/\u00a0/g, ' ').trim())
          .filter(Boolean);
        if (cells.length > 0) lines.push(cells.join(' | '));
        continue;
      }
      if (tag === 'P' || tag === 'PRE' || tag === 'BLOCKQUOTE') {
        const text = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
        if (text) lines.push(text);
        continue;
      }
      walk(el);
    }
  };
  walk(root);

  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

