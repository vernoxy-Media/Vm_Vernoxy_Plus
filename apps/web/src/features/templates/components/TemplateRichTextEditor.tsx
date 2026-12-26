import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { TableKit } from '@tiptap/extension-table';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Code2,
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
  mode: 'rich' | 'html' | 'sample';
  onModeChange: (mode: 'rich' | 'html' | 'sample') => void;
  placeholders?: TemplatePlaceholderDef[];
}

export const TemplateRichTextEditor: React.FC<TemplateRichTextEditorProps> = ({
  value,
  onChange,
  mode,
  onModeChange,
  placeholders = [],
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastExternalValue = useRef<string>(value);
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
        class:
          'min-h-[360px] max-h-[540px] overflow-y-auto p-5 focus:outline-hidden text-sm text-slate-800 leading-relaxed [&_h1]:text-xl [&_h1]:font-bold [&_h1]:mb-2 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mb-1.5 [&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-2 [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_td]:border [&_td]:border-slate-300 [&_td]:px-3 [&_td]:py-2',
      },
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
      lastExternalValue.current = value;
      editor.commands.setContent(value || '', { emitUpdate: false });
    }
  }, [value, editor]);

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
    if (mode === 'rich' && editor) {
      editor.chain().focus().insertContent(token).run();
      return;
    }
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${token}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = `${value.slice(0, start)}${token}${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const btnCls = (active = false) =>
    `p-1.5 rounded-lg text-xs font-semibold transition ${
      active
        ? 'bg-blue-600 text-white shadow-2xs'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <div className="space-y-3">
      {/* Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Template Format *</h2>
          <p className="text-xs text-slate-500">
            Edit visually with the Rich Text Editor or switch to HTML Source. HTML is sanitized on save.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start">
          <button
            type="button"
            onClick={() => onModeChange('rich')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              mode === 'rich' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Rich Text</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('html')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              mode === 'html' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>HTML Source</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('sample')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              mode === 'sample' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
            <span>Preview with Sample Data</span>
          </button>
        </div>
      </div>

      {/* Insert Placeholder Picker */}
      {placeholders.length > 0 && (
        <div className="relative flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <button
            type="button"
            onClick={() => setPickerOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Insert Placeholder</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          <span className="text-xs text-slate-500">
            {placeholders.length} supported placeholder(s) for this category
          </span>

          {pickerOpen && (
            <div className="absolute left-3 top-14 z-30 w-96 max-w-[90vw] rounded-2xl border border-slate-200 bg-white shadow-xl p-3 space-y-2">
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search placeholder by label or field..."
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
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {editor && (
            <div className="flex flex-wrap items-center gap-1 px-3 py-2 border-b border-slate-200 bg-slate-50/80">
              <button
                type="button"
                onClick={() => editor.chain().focus().undo().run()}
                disabled={!editor.can().undo()}
                className={`${btnCls(false)} disabled:opacity-30`}
                title="Undo"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().redo().run()}
                disabled={!editor.can().redo()}
                className={`${btnCls(false)} disabled:opacity-30`}
                title="Redo"
              >
                <Redo2 className="w-4 h-4" />
              </button>

              <div className="h-4 w-px bg-slate-200 mx-1" />

              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
                className={btnCls(editor.isActive('heading', { level: 1 }))}
                title="Heading 1"
              >
                <Heading1 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
                className={btnCls(editor.isActive('heading', { level: 2 }))}
                title="Heading 2"
              >
                <Heading2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
                className={btnCls(editor.isActive('heading', { level: 3 }))}
                title="Heading 3"
              >
                <Heading3 className="w-4 h-4" />
              </button>

              <div className="h-4 w-px bg-slate-200 mx-1" />

              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={btnCls(editor.isActive('bold'))}
                title="Bold"
              >
                <Bold className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={btnCls(editor.isActive('italic'))}
                title="Italic"
              >
                <Italic className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleUnderline().run()}
                className={btnCls(editor.isActive('underline'))}
                title="Underline"
              >
                <UnderlineIcon className="w-4 h-4" />
              </button>

              <div className="h-4 w-px bg-slate-200 mx-1" />

              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBulletList().run()}
                className={btnCls(editor.isActive('bulletList'))}
                title="Bullet List"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
                className={btnCls(editor.isActive('orderedList'))}
                title="Numbered List"
              >
                <ListOrdered className="w-4 h-4" />
              </button>

              <div className="h-4 w-px bg-slate-200 mx-1" />

              <button
                type="button"
                onClick={() => editor.chain().focus().setTextAlign('left').run()}
                className={btnCls(editor.isActive({ textAlign: 'left' }))}
                title="Align Left"
              >
                <AlignLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().setTextAlign('center').run()}
                className={btnCls(editor.isActive({ textAlign: 'center' }))}
                title="Align Center"
              >
                <AlignCenter className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().setTextAlign('right').run()}
                className={btnCls(editor.isActive({ textAlign: 'right' }))}
                title="Align Right"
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
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          )}
          <EditorContent editor={editor} />
        </div>
      ) : mode === 'html' ? (
        <textarea
          ref={textareaRef}
          rows={18}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="<div>...</div>"
          className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden"
        />
      ) : (
        <div className="rounded-xl border border-blue-200 bg-blue-50/20 p-5">
          <style>{TEMPLATE_SAMPLE_PREVIEW_CSS}</style>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 mb-3">
            Sample Data Preview
          </p>
          <div
            className="tpl-sample-preview rounded-xl border border-slate-200 bg-white p-6"
            dangerouslySetInnerHTML={{
              __html:
                samplePreviewHtml ||
                '<p class="text-slate-400 text-xs">Template preview will appear here...</p>',
            }}
          />
        </div>
      )}
    </div>
  );
};
