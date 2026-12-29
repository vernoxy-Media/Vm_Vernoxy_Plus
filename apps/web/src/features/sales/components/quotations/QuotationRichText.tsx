import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Editor, EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Pilcrow,
  Redo2,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import { escapeHtml, sanitizeQuotationHtml } from '../../utils/quotation-print';

/**
 * Converts legacy plain text (with `**bold**`, `●`/`•` bullets, and line breaks)
 * into clean TipTap-compatible HTML without losing formatting.
 * If the input already contains HTML tags, returns sanitized HTML.
 */
export function plainTextToRichHtml(raw: string | null | undefined): string {
  if (!raw) return '';
  if (/<\/?[a-z][\s\S]*>/i.test(raw)) {
    return sanitizeQuotationHtml(raw);
  }

  const formatInline = (text: string) =>
    escapeHtml(text).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  const lines = raw.split(/\r?\n/);
  const parts: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      parts.push('</ul>');
      inList = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const bulletMatch = trimmed.match(/^[•●]\s*(.+)$/);
    if (bulletMatch) {
      if (!inList) {
        parts.push('<ul>');
        inList = true;
      }
      parts.push(`<li><p>${formatInline(bulletMatch[1])}</p></li>`);
    } else {
      closeList();
      if (trimmed === '') {
        parts.push('<p></p>');
      } else {
        parts.push(`<p>${formatInline(line)}</p>`);
      }
    }
  }
  closeList();
  return parts.join('');
}

interface RichTextContextValue {
  activeEditor: Editor | null;
  activeLabel: string | null;
  setActive: (editor: Editor | null, label: string | null) => void;
  clearIfMatch: (editor: Editor | null) => void;
  revision: number;
}

const QuotationRichTextContext = createContext<RichTextContextValue>({
  activeEditor: null,
  activeLabel: null,
  setActive: () => {},
  clearIfMatch: () => {},
  revision: 0,
});

export const QuotationRichTextProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const [activeLabel, setActiveLabel] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const setActive = useCallback((editor: Editor | null, label: string | null) => {
    setActiveEditor(editor);
    setActiveLabel(label);
    setRevision((r) => r + 1);
  }, []);

  const clearIfMatch = useCallback((editor: Editor | null) => {
    setActiveEditor((prev) => {
      if (prev === editor) {
        setActiveLabel(null);
        return null;
      }
      return prev;
    });
  }, []);

  useEffect(() => {
    if (!activeEditor) return undefined;
    const onTransaction = () => setRevision((r) => r + 1);
    activeEditor.on('transaction', onTransaction);
    return () => {
      activeEditor.off('transaction', onTransaction);
    };
  }, [activeEditor]);

  return (
    <QuotationRichTextContext.Provider
      value={{ activeEditor, activeLabel, setActive, clearIfMatch, revision }}
    >
      {children}
    </QuotationRichTextContext.Provider>
  );
};

export const QuotationStickyToolbar: React.FC<{ readOnly?: boolean }> = ({ readOnly = false }) => {
  const { activeEditor, activeLabel } = useContext(QuotationRichTextContext);
  const disabled = readOnly || !activeEditor;

  const runCmd = (fn: (ed: Editor) => void) => {
    if (!activeEditor || readOnly) return;
    fn(activeEditor);
  };

  const btnCls = (active = false) =>
    `inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs transition ${
      disabled
        ? 'cursor-not-allowed text-slate-300'
        : active
          ? 'bg-blue-600 text-white shadow-2xs'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer'
    }`;

  return (
    <div
      onMouseDown={(e) => e.preventDefault()}
      className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2"
    >
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().toggleBold().run())}
          className={btnCls(Boolean(activeEditor?.isActive('bold')))}
          title="Bold"
          aria-label="Bold"
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().toggleItalic().run())}
          className={btnCls(Boolean(activeEditor?.isActive('italic')))}
          title="Italic"
          aria-label="Italic"
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().toggleUnderline().run())}
          className={btnCls(Boolean(activeEditor?.isActive('underline')))}
          title="Underline"
          aria-label="Underline"
        >
          <UnderlineIcon className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-slate-200" />

        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().setParagraph().run())}
          className={btnCls(Boolean(activeEditor?.isActive('paragraph')))}
          title="Normal Text"
          aria-label="Normal Text"
        >
          <Pilcrow className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().toggleHeading({ level: 1 }).run())}
          className={btnCls(Boolean(activeEditor?.isActive('heading', { level: 1 })))}
          title="Heading 1"
          aria-label="Heading 1"
        >
          <Heading1 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().toggleHeading({ level: 2 }).run())}
          className={btnCls(Boolean(activeEditor?.isActive('heading', { level: 2 })))}
          title="Heading 2"
          aria-label="Heading 2"
        >
          <Heading2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().toggleHeading({ level: 3 }).run())}
          className={btnCls(Boolean(activeEditor?.isActive('heading', { level: 3 })))}
          title="Heading 3"
          aria-label="Heading 3"
        >
          <Heading3 className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-slate-200" />

        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().toggleBulletList().run())}
          className={btnCls(Boolean(activeEditor?.isActive('bulletList')))}
          title="Bullet List"
          aria-label="Bullet List"
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().toggleOrderedList().run())}
          className={btnCls(Boolean(activeEditor?.isActive('orderedList')))}
          title="Numbered List"
          aria-label="Numbered List"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-slate-200" />

        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().setTextAlign('left').run())}
          className={btnCls(Boolean(activeEditor?.isActive({ textAlign: 'left' })))}
          title="Align Left"
          aria-label="Align Left"
        >
          <AlignLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().setTextAlign('center').run())}
          className={btnCls(Boolean(activeEditor?.isActive({ textAlign: 'center' })))}
          title="Align Center"
          aria-label="Align Center"
        >
          <AlignCenter className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().setTextAlign('right').run())}
          className={btnCls(Boolean(activeEditor?.isActive({ textAlign: 'right' })))}
          title="Align Right"
          aria-label="Align Right"
        >
          <AlignRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => runCmd((ed) => ed.chain().focus().setTextAlign('justify').run())}
          className={btnCls(Boolean(activeEditor?.isActive({ textAlign: 'justify' })))}
          title="Justify"
          aria-label="Justify"
        >
          <AlignJustify className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-slate-200" />

        <button
          type="button"
          disabled={disabled || !activeEditor?.can().undo()}
          onClick={() => runCmd((ed) => ed.chain().focus().undo().run())}
          className={btnCls(false)}
          title="Undo"
          aria-label="Undo"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={disabled || !activeEditor?.can().redo()}
          onClick={() => runCmd((ed) => ed.chain().focus().redo().run())}
          className={btnCls(false)}
          title="Redo"
          aria-label="Redo"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <span className="text-[11px] font-medium text-slate-500">
        {readOnly
          ? 'Read-only mode'
          : activeLabel
            ? `Formatting: ${activeLabel}`
            : 'Click a rich text field to format'}
      </span>
    </div>
  );
};

interface QuotationRichTextFieldProps {
  label: string;
  value: string;
  onChange: (html: string) => void;
  disabled?: boolean;
  minHeightClass?: string;
  placeholder?: string;
}

export const QuotationRichTextField: React.FC<QuotationRichTextFieldProps> = ({
  label,
  value,
  onChange,
  disabled = false,
  minHeightClass = 'min-h-[110px]',
}) => {
  const { setActive, clearIfMatch } = useContext(QuotationRichTextContext);
  const lastValueRef = useRef<string>(value);
  const initialHtml = plainTextToRichHtml(value);

  const editor = useEditor({
    extensions: [
      StarterKit,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
    ],
    content: initialHtml,
    editable: !disabled,
    editorProps: {
      attributes: {
        class: `${minHeightClass} w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 transition focus:border-blue-500 focus:outline-hidden focus:ring-4 focus:ring-blue-500/10 ${
          disabled ? 'bg-slate-50 text-slate-600' : 'bg-white'
        } [&_h1]:text-lg [&_h1]:font-bold [&_h1]:mb-1.5 [&_h2]:text-base [&_h2]:font-bold [&_h2]:mb-1.5 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:mb-1 [&_p]:mb-1.5 [&_p:last-child]:mb-0 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-1.5 [&_li>p]:mb-0`,
      },
    },
    onFocus: ({ editor: ed }) => {
      if (!disabled) {
        setActive(ed, label);
      }
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      const plain = ed.getText().trim();
      const out = plain === '' ? '' : html;
      lastValueRef.current = out;
      onChange(out);
    },
  });

  useEffect(() => {
    if (!editor) return;
    // Without `false` this fires onUpdate, and a still empty editor wipes the text the template just filled in
    editor.setEditable(!disabled, false);
    if (disabled) {
      clearIfMatch(editor);
    }
  }, [editor, disabled, clearIfMatch]);

  useEffect(() => {
    if (!editor) return;
    if (value !== lastValueRef.current) {
      lastValueRef.current = value;
      const nextHtml = plainTextToRichHtml(value);
      editor.commands.setContent(nextHtml, { emitUpdate: false });
    }
  }, [value, editor]);

  useEffect(() => {
    return () => {
      clearIfMatch(editor);
    };
  }, [editor, clearIfMatch]);

  return <EditorContent editor={editor} />;
};
