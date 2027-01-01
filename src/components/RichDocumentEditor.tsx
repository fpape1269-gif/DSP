import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table,
  Underline,
  Undo2,
} from 'lucide-react';
import {
  contentToDocumentHtml,
  isDocumentHtmlEmpty,
  sanitizeDocumentHtml,
} from '../lib/documentHtml';

interface RichDocumentEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

const TEXT_COLORS = [
  { label: 'Noir', value: '#111815' },
  { label: 'Gris ardoise', value: '#475569' },
  { label: 'Vert émeraude', value: '#047857' },
  { label: 'Bleu', value: '#0369a1' },
  { label: 'Rouge', value: '#b91c1c' },
  { label: 'Ambre', value: '#b45309' },
];

const HIGHLIGHT_COLORS = [
  { label: 'Aucun', value: 'transparent' },
  { label: 'Jaune doux', value: '#fef08a' },
  { label: 'Vert doux', value: '#bbf7d0' },
  { label: 'Bleu doux', value: '#bae6fd' },
  { label: 'Rose doux', value: '#fecdd3' },
];

export function RichDocumentEditor({
  value,
  onChange,
  placeholder = 'Commencez à rédiger votre leçon ici, comme dans ONLYOFFICE…',
}: RichDocumentEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const initializedRef = useRef(false);
  const [blockType, setBlockType] = useState<'P' | 'H1' | 'H2' | 'H3'>('P');
  const [showTextColors, setShowTextColors] = useState(false);
  const [showHighlights, setShowHighlights] = useState(false);
  const [showLinkBar, setShowLinkBar] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const savedRangeRef = useRef<Range | null>(null);
  const [isEmpty, setIsEmpty] = useState(true);

  // Hydrate content once when initial value arrives from Firestore
  useEffect(() => {
    const el = editorRef.current;
    if (!el || initializedRef.current) return;
    const html = contentToDocumentHtml(value);
    el.innerHTML = html;
    setIsEmpty(isDocumentHtmlEmpty(html));
    initializedRef.current = true;
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const clean = sanitizeDocumentHtml(el.innerHTML);
    setIsEmpty(isDocumentHtmlEmpty(clean));
    onChange(clean);
  };

  const exec = (command: string, arg?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(command, false, arg);
    emitChange();
  };

  const handleBlockChange = (tag: 'P' | 'H1' | 'H2' | 'H3') => {
    setBlockType(tag);
    exec('formatBlock', tag);
  };

  const handleInsertCallout = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(
      'insertHTML',
      false,
      '<blockquote><p><strong>À retenir :</strong> saisissez ici le point essentiel du cours.</p></blockquote><p><br /></p>',
    );
    emitChange();
  };

  const handleInsertTable = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const tableHtml =
      '<table><thead><tr><th>Titre 1</th><th>Titre 2</th><th>Titre 3</th></tr></thead>' +
      '<tbody><tr><td>Donnée</td><td>Donnée</td><td>Donnée</td></tr>' +
      '<tr><td>Donnée</td><td>Donnée</td><td>Donnée</td></tr></tbody></table><p><br /></p>';
    document.execCommand('insertHTML', false, tableHtml);
    emitChange();
  };

  const openLinkInput = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
    setShowTextColors(false);
    setShowHighlights(false);
    setShowLinkBar((prev) => !prev);
  };

  const applyLink = () => {
    const trimmed = linkUrl.trim();
    if (!/^https?:\/\/.+/i.test(trimmed)) {
      setShowLinkBar(false);
      setLinkUrl('');
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    if (savedRangeRef.current) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(savedRangeRef.current);
    }
    document.execCommand('createLink', false, trimmed);
    setLinkUrl('');
    setShowLinkBar(false);
    emitChange();
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    if (html) {
      const sanitized = sanitizeDocumentHtml(html);
      document.execCommand('insertHTML', false, sanitized);
    } else if (text) {
      document.execCommand('insertText', false, text);
    }
    emitChange();
  };

  const stats = useMemo(() => {
    const plain = (value || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    const words = plain ? plain.split(' ').length : 0;
    return { words, chars: plain.length };
  }, [value]);

  const btnCls =
    'p-1.5 rounded-md text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-50 transition-colors cursor-pointer shrink-0';

  return (
    <div className="rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden bg-[#EEF2F0] dark:bg-black">
      {/* ONLYOFFICE-Style Top Formatting Ribbon */}
      <div className="bg-white dark:bg-[#111113] border-b border-slate-200 dark:border-zinc-800 px-3 py-2 flex flex-wrap items-center gap-1">
        {/* Undo / Redo */}
        <button type="button" title="Annuler" onClick={() => exec('undo')} className={btnCls}>
          <Undo2 className="w-4 h-4" />
        </button>
        <button type="button" title="Rétablir" onClick={() => exec('redo')} className={btnCls}>
          <Redo2 className="w-4 h-4" />
        </button>

        <span className="h-5 w-px bg-slate-200 dark:bg-zinc-700 mx-1" aria-hidden="true" />

        {/* Paragraph Style Selector */}
        <select
          aria-label="Style de texte"
          value={blockType}
          onChange={(e) => handleBlockChange(e.target.value as 'P' | 'H1' | 'H2' | 'H3')}
          className="h-8 px-2.5 rounded-md border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-900 text-xs font-medium text-slate-800 dark:text-zinc-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
        >
          <option value="P">Normal</option>
          <option value="H1">Titre 1</option>
          <option value="H2">Titre 2</option>
          <option value="H3">Titre 3</option>
        </select>

        <span className="h-5 w-px bg-slate-200 dark:bg-zinc-700 mx-1" aria-hidden="true" />

        {/* Inline Emphasis */}
        <button type="button" title="Gras (Ctrl+B)" onClick={() => exec('bold')} className={btnCls}>
          <Bold className="w-4 h-4" />
        </button>
        <button type="button" title="Italique (Ctrl+I)" onClick={() => exec('italic')} className={btnCls}>
          <Italic className="w-4 h-4" />
        </button>
        <button type="button" title="Souligné (Ctrl+U)" onClick={() => exec('underline')} className={btnCls}>
          <Underline className="w-4 h-4" />
        </button>
        <button type="button" title="Barré" onClick={() => exec('strikeThrough')} className={btnCls}>
          <Strikethrough className="w-4 h-4" />
        </button>

        {/* Text Color */}
        <div className="relative">
          <button
            type="button"
            title="Couleur du texte"
            onClick={() => {
              setShowHighlights(false);
              setShowTextColors((p) => !p);
            }}
            className={`${btnCls} font-display text-xs font-bold px-2 border-b-2 border-emerald-600`}
          >
            A
          </button>
          {showTextColors && (
            <div className="absolute left-0 top-full mt-1.5 z-20 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 shadow-md p-2 flex items-center gap-1.5">
              {TEXT_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  title={c.label}
                  onClick={() => {
                    exec('foreColor', c.value);
                    setShowTextColors(false);
                  }}
                  className="w-6 h-6 rounded-full border border-slate-200 cursor-pointer hover:scale-110 transition-transform"
                  style={{ backgroundColor: c.value }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Highlight Color */}
        <div className="relative">
          <button
            type="button"
            title="Surligner le texte"
            onClick={() => {
              setShowTextColors(false);
              setShowHighlights((p) => !p);
            }}
            className={btnCls}
          >
            <Highlighter className="w-4 h-4" />
          </button>
          {showHighlights && (
            <div className="absolute left-0 top-full mt-1.5 z-20 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 shadow-md p-2 flex items-center gap-1.5">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  title={c.label}
                  onClick={() => {
                    exec('hiliteColor', c.value);
                    setShowHighlights(false);
                  }}
                  className="w-6 h-6 rounded-md border border-slate-300 cursor-pointer hover:scale-110 transition-transform"
                  style={{ backgroundColor: c.value === 'transparent' ? '#ffffff' : c.value }}
                />
              ))}
            </div>
          )}
        </div>

        <span className="h-5 w-px bg-slate-200 mx-1" aria-hidden="true" />

        {/* Alignment */}
        <button type="button" title="Aligner à gauche" onClick={() => exec('justifyLeft')} className={btnCls}>
          <AlignLeft className="w-4 h-4" />
        </button>
        <button type="button" title="Centrer" onClick={() => exec('justifyCenter')} className={btnCls}>
          <AlignCenter className="w-4 h-4" />
        </button>
        <button type="button" title="Aligner à droite" onClick={() => exec('justifyRight')} className={btnCls}>
          <AlignRight className="w-4 h-4" />
        </button>
        <button type="button" title="Justifier" onClick={() => exec('justifyFull')} className={btnCls}>
          <AlignJustify className="w-4 h-4" />
        </button>

        <span className="h-5 w-px bg-slate-200 mx-1" aria-hidden="true" />

        {/* Lists */}
        <button type="button" title="Liste à puces" onClick={() => exec('insertUnorderedList')} className={btnCls}>
          <List className="w-4 h-4" />
        </button>
        <button type="button" title="Liste numérotée" onClick={() => exec('insertOrderedList')} className={btnCls}>
          <ListOrdered className="w-4 h-4" />
        </button>

        <span className="h-5 w-px bg-slate-200 mx-1" aria-hidden="true" />

        {/* Insert Elements */}
        <button
          type="button"
          title="Insérer un encadré À retenir"
          onClick={handleInsertCallout}
          className={btnCls}
        >
          <Quote className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Insérer un tableau (3 colonnes)"
          onClick={handleInsertTable}
          className={btnCls}
        >
          <Table className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Insérer une ligne de séparation"
          onClick={() => exec('insertHorizontalRule')}
          className={btnCls}
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          title="Insérer un lien"
          onClick={openLinkInput}
          className={btnCls}
        >
          <Link2 className="w-4 h-4" />
        </button>
      </div>

      {/* Inline Link Input Bar (no window.prompt) */}
      {showLinkBar && (
        <div className="bg-slate-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 px-3 py-2 flex flex-wrap items-center gap-2">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://… (sélectionnez d'abord du texte)"
            className="flex-1 min-w-[200px] h-8 px-2.5 rounded-md border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 text-xs focus:outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            onClick={applyLink}
            className="px-3 h-8 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer"
          >
            Appliquer
          </button>
          <button
            type="button"
            onClick={() => {
              setShowLinkBar(false);
              setLinkUrl('');
            }}
            className="px-2.5 h-8 rounded-md text-xs text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Annuler
          </button>
        </div>
      )}

      {/* A4 Paper Sheet on Soft Desk */}
      <div className="p-4 sm:p-8 max-h-[72vh] overflow-y-auto">
        <div className="max-w-[790px] mx-auto bg-white dark:bg-[#0d0d0f] border border-slate-200/90 dark:border-zinc-800 shadow-xs rounded-sm px-6 sm:px-14 py-9 sm:py-12 min-h-[460px]">
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            data-empty={isEmpty ? 'true' : 'false'}
            data-placeholder={placeholder}
            onInput={emitChange}
            onPaste={handlePaste}
            className="doc-content text-[15.5px] min-h-[380px]"
          />
        </div>
      </div>

      {/* Subtle Document Footer Bar */}
      <div className="bg-white dark:bg-[#111113] border-t border-slate-200 dark:border-zinc-800 px-4 py-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
        <span>Format document · Mise en page A4</span>
        <span className="font-mono tabular-nums">
          {stats.words} {stats.words > 1 ? 'mots' : 'mot'} · {stats.chars} caractères
        </span>
      </div>
    </div>
  );
}
