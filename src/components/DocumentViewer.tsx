import { createElement, Fragment, useMemo, type CSSProperties, type ReactNode } from 'react';
import { contentToDocumentHtml } from '../lib/documentHtml';

interface DocumentViewerProps {
  content: string;
  fontScale?: 'small' | 'normal' | 'large' | 'xlarge';
  isDark?: boolean;
}

function isNearBlackColor(raw: string): boolean {
  const c = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (
    c === 'black' ||
    c === '#000' ||
    c === '#000000' ||
    c === '#111815' ||
    c === '#0f1714' ||
    c === '#1e2925' ||
    c === '#17231e' ||
    c === '#111827' ||
    c === '#0f172a' ||
    c === '#1f2937'
  ) {
    return true;
  }
  const rgbMatch = c.match(/^rgba?\((\d+),(\d+),(\d+)/);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    return r < 55 && g < 55 && b < 55;
  }
  return false;
}

function parseStyleString(raw: string, isDark: boolean): CSSProperties {
  const style: CSSProperties = {};
  for (const decl of raw.split(';')) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (!val) continue;
    if (prop === 'text-align') {
      style.textAlign = val as CSSProperties['textAlign'];
    } else if (prop === 'color') {
      if (!(isDark && isNearBlackColor(val))) {
        style.color = val;
      }
    } else if (prop === 'background-color') {
      if (!(isDark && (val.toLowerCase() === '#ffffff' || val.toLowerCase() === '#fff' || val.toLowerCase() === 'white'))) {
        style.backgroundColor = val;
      }
    }
  }
  return style;
}

function domNodeToReact(node: Node, key: string, isDark: boolean): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  // Void tags
  if (tag === 'br') return createElement('br', { key });
  if (tag === 'hr') return createElement('hr', { key });

  const props: Record<string, unknown> = { key };
  const styleAttr = el.getAttribute('style');
  if (styleAttr) {
    const styleObj = parseStyleString(styleAttr, isDark);
    if (Object.keys(styleObj).length > 0) {
      props.style = styleObj;
    }
  }

  if (tag === 'a') {
    const href = el.getAttribute('href');
    if (href && (href.startsWith('https://') || href.startsWith('http://'))) {
      props.href = href;
      props.target = '_blank';
      props.rel = 'noopener noreferrer';
    }
  }

  if (tag === 'td' || tag === 'th') {
    const colSpan = el.getAttribute('colspan');
    const rowSpan = el.getAttribute('rowspan');
    if (colSpan) props.colSpan = parseInt(colSpan, 10);
    if (rowSpan) props.rowSpan = parseInt(rowSpan, 10);
  }

  const children = Array.from(el.childNodes).map((child, i) =>
    domNodeToReact(child, `${key}-${i}`, isDark),
  );

  // Wrap tables for clean mobile horizontal scroll
  if (tag === 'table') {
    return createElement(
      'div',
      { key: `${key}-wrap`, className: 'overflow-x-auto my-3' },
      createElement('table', props, children),
    );
  }

  return createElement(tag, props, children.length > 0 ? children : undefined);
}

export function DocumentViewer({
  content,
  fontScale = 'normal',
  isDark = false,
}: DocumentViewerProps) {
  const sizeClass =
    fontScale === 'small'
      ? 'text-[14px]'
      : fontScale === 'xlarge'
        ? 'text-[19px]'
        : fontScale === 'large'
          ? 'text-[17px]'
          : 'text-[15.5px]';

  const tree = useMemo(() => {
    const safeHtml = contentToDocumentHtml(content);
    if (!safeHtml || typeof DOMParser === 'undefined') return null;
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${safeHtml}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return null;
    return Array.from(root.childNodes).map((node, i) => domNodeToReact(node, `d-${i}`, isDark));
  }, [content, isDark]);

  if (!tree) return null;

  return <div className={`doc-content ${sizeClass}`}><Fragment>{tree}</Fragment></div>;
}
