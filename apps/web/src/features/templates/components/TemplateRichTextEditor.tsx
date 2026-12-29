import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { TableKit } from '@tiptap/extension-table';
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Play,
  Plus,
  Redo2,
  Table as TableIcon,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import type { TemplatePlaceholderDef } from '../hooks/use-template-master';
import {
  renderTemplateSamplePreview,
  TEMPLATE_SAMPLE_PREVIEW_CSS,
} from '../utils/sample-preview';

interface TemplateRichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  /** Called when TipTap normalizes externally loaded HTML (on create or external value sync) without user input. */
  onContentNormalized?: (normalizedHtml: string) => void;
  mode: 'rich' | 'sample';
  onModeChange: (mode: 'rich' | 'sample') => void;
  placeholders?: TemplatePlaceholderDef[];
  /** Shown under the editor, which also gets a red border. */
  error?: string;
}

export const TemplateRichTextEditor: React.FC<TemplateRichTextEditorProps> = ({
  value,
  onChange,
  onContentNormalized,
  mode,
  onModeChange,
  placeholders = [],
  error,
}) => {
  const pickerRef = useRef<HTMLDivElement>(null);
  const lastExternalValue = useRef<string>(value);
  const onNormalizedRef = useRef(onContentNormalized);
  onNormalizedRef.current = onContentNormalized;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');

  const editor = useEditor({
    extensions: [
      StarterKit,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      TableKit,
    ],
    content: value || '',
    editorProps: {
      attributes: {
        id: 'template-content',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'Template format',
        'aria-required': 'true',
        class:
          'min-h-[280px] sm:min-h-[360px] max-h-[60vh] sm:max-h-[540px] overflow-auto p-4 sm:p-5 focus:outline-hidden text-sm text-slate-800 leading-relaxed [&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-2 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mb-1.5 [&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-2 [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_td]:border [&_td]:border-slate-300 [&_td]:px-3 [&_td]:py-2',
      },
    },
    onCreate: ({ editor: ed }) => {
      const normalized = ed.getHTML();
      lastExternalValue.current = normalized;
      onNormalizedRef.current?.(normalized);
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      lastExternalValue.current = html;
      onChange(html);
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (value !== lastExternalValue.current) {
      editor.commands.setContent(value || '', { emitUpdate: false });
      const normalized = editor.getHTML();
      lastExternalValue.current = normalized;
      onNormalizedRef.current?.(normalized);
    }
  }, [value, editor]);

  useEffect(() => {
    if (!pickerOpen) return;
    const away = (e: MouseEvent) => !pickerRef.current?.contains(e.target as Node) && setPickerOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setPickerOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [pickerOpen]);

  const samplePreviewHtml = useMemo(
    () => renderTemplateSamplePreview(value, placeholders),
    [value, placeholders],
  );

  const filteredPlaceholders = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return placeholders;
    return placeholders.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        p.token.toLowerCase().includes(q) ||
        p.data_source.toLowerCase().includes(q),
    );
  }, [placeholders, pickerSearch]);

  const insertPlaceholder = (token: string) => {
    setPickerOpen(false);
    if (mode === 'sample') {
      onModeChange('rich');
    }
    if (editor) {
      editor.chain().focus().insertContent(token).run();
      return;
    }
    onChange(`${value}${token}`);
  };

  const btnCls = (active = false) =>
    `p-2 sm:p-1.5 rounded-lg text-xs font-semibold transition ${
      active
        ? 'bg-blue-600 text-white shadow-2xs'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <div className="space-y-3">
      {/* Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Template Format <span className="text-rose-600" aria-hidden="true">*</span></h2>
          <p className="text-xs text-slate-500">
            Write the document here. Placeholders are filled in for each employee.
          </p>
        </div>
        <div className="flex sm:inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl sm:self-start">
          <button
            type="button"
            onClick={() => onModeChange('rich')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition ${
              mode === 'rich' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('sample')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition ${
              mode === 'sample' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      {/* Insert Placeholder Picker */}
      {placeholders.length > 0 && (
        <div ref={pickerRef} className="relative flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <button
            type="button"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Insert Placeholder</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          <span className="text-xs text-slate-500">
            {placeholders.length} available for this category
          </span>

          {pickerOpen && (
            <div className="absolute left-0 right-0 sm:left-3 sm:right-auto top-14 z-30 sm:w-96 rounded-2xl border border-slate-200 bg-white shadow-xl p-3 space-y-2">
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                autoFocus
                aria-label="Search placeholders"
                placeholder="Search placeholders"
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden"
              />
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                {filteredPlaceholders.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">No matching placeholders</p>
                ) : (
                  filteredPlaceholders.map((p) => (
                    <button
                      key={p.token}
                      type="button"
                      onClick={() => insertPlaceholder(p.token)}
                      className="w-full text-left px-2.5 py-2 hover:bg-blue-50/70 rounded-lg transition flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900">{p.label}</p>
                        <p className="text-[11px] font-mono text-blue-700">{p.token}</p>
                        <p className="text-[10px] text-slate-400 truncate">Source: {p.data_source}</p>
                      </div>
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-600">
                        {p.format}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Editor Surface */}
      {mode === 'rich' ? (
        <div className={`rounded-xl border bg-white overflow-hidden transition ${error ? 'border-rose-400 ring-2 ring-rose-100' : 'border-slate-200 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100'}`}>
          {editor && (
            <div className="flex flex-wrap items-center gap-1 px-3 py-2 border-b border-slate-200 bg-slate-50/80">
              <button
                type="button"
                onClick={() => editor.chain().focus().undo().run()}
                disabled={!editor.can().undo()}
                className={`${btnCls(false)} disabled:opacity-30`}
                title="Undo"
                aria-label="Undo"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().redo().run()}
                disabled={!editor.can().redo()}
                className={`${btnCls(false)} disabled:opacity-30`}
                title="Redo"
                aria-label="Redo"
              >
                <Redo2 className="w-4 h-4" />
              </button>

              <div className="h-4 w-px bg-slate-200 mx-1" />

              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                className={btnCls(editor.isActive('heading', { level: 1 }))}
                title="Heading 1"
                aria-label="Heading 1"
              >
                <Heading1 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                className={btnCls(editor.isActive('heading', { level: 2 }))}
                title="Heading 2"
                aria-label="Heading 2"
              >
                <Heading2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                className={btnCls(editor.isActive('heading', { level: 3 }))}
                title="Heading 3"
                aria-label="Heading 3"
              >
                <Heading3 className="w-4 h-4" />
              </button>

              <div className="h-4 w-px bg-slate-200 mx-1" />

              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={btnCls(editor.isActive('bold'))}
                title="Bold"
                aria-label="Bold"
              >
                <Bold className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={btnCls(editor.isActive('italic'))}
                title="Italic"
                aria-label="Italic"
              >
                <Italic className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleUnderline().run()}
                className={btnCls(editor.isActive('underline'))}
                title="Underline"
                aria-label="Underline"
              >
                <UnderlineIcon className="w-4 h-4" />
              </button>

              <div className="h-4 w-px bg-slate-200 mx-1" />

              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBulletList().run()}
                className={btnCls(editor.isActive('bulletList'))}
                title="Bullet List"
                aria-label="Bullet List"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
                className={btnCls(editor.isActive('orderedList'))}
                title="Numbered List"
                aria-label="Numbered List"
              >
                <ListOrdered className="w-4 h-4" />
              </button>

              <div className="h-4 w-px bg-slate-200 mx-1" />

              <button
                type="button"
                onClick={() => editor.chain().focus().setTextAlign('left').run()}
                className={btnCls(editor.isActive({ textAlign: 'left' }))}
                title="Align Left"
                aria-label="Align Left"
              >
                <AlignLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().setTextAlign('center').run()}
                className={btnCls(editor.isActive({ textAlign: 'center' }))}
                title="Align Center"
                aria-label="Align Center"
              >
                <AlignCenter className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().setTextAlign('right').run()}
                className={btnCls(editor.isActive({ textAlign: 'right' }))}
                title="Align Right"
                aria-label="Align Right"
              >
                <AlignRight className="w-4 h-4" />
              </button>

              <div className="h-4 w-px bg-slate-200 mx-1" />

              <button
                type="button"
                onClick={() =>
                  editor.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()
                }
                className={btnCls(editor.isActive('table'))}
                title="Insert Table"
                aria-label="Insert Table"
              >
                <TableIcon className="w-4 h-4" />
              </button>
              {editor.isActive('table') && (
                <>
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().addRowAfter().run()}
                    className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    +Row
                  </button>
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().addColumnAfter().run()}
                    className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    +Col
                  </button>
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().deleteTable().run()}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                    title="Delete Table"
                    aria-label="Delete Table"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          )}
          <EditorContent editor={editor} />
        </div>
      ) : (
        <div className="rounded-xl border border-blue-200 bg-blue-50/20 p-3 sm:p-5">
          <style>{TEMPLATE_SAMPLE_PREVIEW_CSS}</style>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 mb-3">
            Sample Data Preview
          </p>
          <div
            className="tpl-sample-preview overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 sm:p-6 text-sm text-slate-800 leading-relaxed [&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-2 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mb-1.5 [&_p]:mb-2 [&_p:empty]:min-h-[1em] [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-2 [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_td]:border [&_td]:border-slate-300 [&_td]:px-3 [&_td]:py-2 [&_td_p]:mb-0 [&_th_p]:mb-0"
            dangerouslySetInnerHTML={{
              __html:
                samplePreviewHtml ||
                '<p class="text-slate-400 text-xs">Template preview will appear here...</p>',
            }}
          />
        </div>
      )}
      {error && (
        <p id="template-content-error" role="alert" className="flex items-center gap-1.5 text-xs font-medium text-rose-600">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {error}
        </p>
      )}
    </div>
  );
};
