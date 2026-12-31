import { createElement, Fragment, useMemo, type CSSProperties, type ReactNode } from 'react';
import { contentToDocumentHtml } from '../lib/documentHtml';

interface DocumentViewerProps {
  content: string;
  fontScale?: 'small' | 'normal' | 'large' | 'xlarge';
}

function parseStyleString(raw: string): CSSProperties {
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
      style.color = val;
    } else if (prop === 'background-color') {
      style.backgroundColor = val;
    }
  }
  return style;
}

function domNodeToReact(node: Node, key: string): ReactNode {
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
    const styleObj = parseStyleString(styleAttr);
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
    domNodeToReact(child, `${key}-${i}`),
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

export function DocumentViewer({ content, fontScale = 'normal' }: DocumentViewerProps) {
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
    return Array.from(root.childNodes).map((node, i) => domNodeToReact(node, `d-${i}`));
  }, [content]);

  if (!tree) return null;

  return <div className={`doc-content ${sizeClass}`}><Fragment>{tree}</Fragment></div>;
}
