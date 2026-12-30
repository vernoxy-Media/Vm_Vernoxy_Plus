import React, { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Italic, Link as LinkIcon, List, ListOrdered, Redo2, Underline, Undo2, type LucideIcon } from 'lucide-react';
import { linkHref } from '../../utils/email';
import { inputCls, secondaryBtn } from '../campaigns/campaign-ui';

export const emailTextCls =
  'break-words text-sm leading-6 text-[#172B4D] [&_a]:text-[#0052CC] [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-[#DFE1E6] [&_blockquote]:pl-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_p:empty]:min-h-6 [&_p]:my-1 [&_ul]:list-disc [&_ul]:pl-6';

interface Props {
  label: string;
  value: string;
  onChange: (html: string) => void;
  /** Merge fields that can be put in; only for templates. */
  fields?: { key: string; label: string }[];
  invalid?: boolean;
}

/** The text of an email: bold, italic, underline, lists and links, the things every mail program shows the same way. */
export const EmailEditor: React.FC<Props> = ({ label, value, onChange, fields, invalid }) => {
  const last = useRef(value);
  const change = useRef(onChange);
  change.current = onChange;
  const [link, setLink] = useState<string | null>(null);

  // With autolink on, words typed right after a link would become part of it.
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: false, code: false, codeBlock: false, link: { openOnClick: false, autolink: false, defaultProtocol: 'https' } })],
    content: value,
    editorProps: { attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, class: `${emailTextCls} min-h-48 max-h-[45vh] overflow-y-auto px-3 py-2 text-base outline-none sm:text-sm` } },
    onUpdate: ({ editor: e }) => {
      last.current = e.isEmpty ? '' : e.getHTML();
      change.current(last.current);
    },
  });
  useEffect(() => {
    if (editor && value !== last.current) {
      last.current = value;
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ bold: e?.isActive('bold'), italic: e?.isActive('italic'), underline: e?.isActive('underline'), bullet: e?.isActive('bulletList'), ordered: e?.isActive('orderedList'), link: e?.isActive('link') }),
  });
  if (!editor) return null;

  const button = (name: string, Icon: LucideIcon, run: () => void, active = false) => (
    <button type="button" aria-label={name} title={name} aria-pressed={active} onMouseDown={(e) => e.preventDefault()} onClick={run} className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[3px] sm:h-8 sm:w-8 ${active ? 'bg-[#DEEBFF] text-[#0747A6]' : 'text-[#42526E] hover:bg-[#EBECF0]'}`}>
      <Icon className="h-4 w-4" />
    </button>
  );
  const href = link === null ? null : linkHref(link);
  const saveLink = () => {
    if (!href) return;
    const chain = editor.chain().focus().extendMarkRange('link');
    if (editor.state.selection.empty && !editor.isActive('link')) chain.insertContent({ type: 'text', text: link!.trim(), marks: [{ type: 'link', attrs: { href } }] }).run();
    else chain.setLink({ href }).run();
    setLink(null);
  };

  return (
    <div className={`rounded-[3px] border-2 bg-white focus-within:border-[color:var(--ac-400,#4C9AFF)] ${invalid ? 'border-[#DE350B]' : 'border-[#DFE1E6]'}`}>
      <div className="flex flex-wrap items-center gap-0.5 border-b border-[#DFE1E6] p-1" role="toolbar" aria-label="Formatting">
        {button('Bold', Bold, () => editor.chain().focus().toggleBold().run(), on?.bold)}
        {button('Italic', Italic, () => editor.chain().focus().toggleItalic().run(), on?.italic)}
        {button('Underline', Underline, () => editor.chain().focus().toggleUnderline().run(), on?.underline)}
        {button('Bullet list', List, () => editor.chain().focus().toggleBulletList().run(), on?.bullet)}
        {button('Numbered list', ListOrdered, () => editor.chain().focus().toggleOrderedList().run(), on?.ordered)}
        {button('Link', LinkIcon, () => setLink((l) => (l === null ? ((editor.getAttributes('link').href as string | undefined) ?? '') : null)), on?.link || link !== null)}
        <span className="max-sm:hidden">{button('Undo', Undo2, () => editor.chain().focus().undo().run())}</span>
        <span className="max-sm:hidden">{button('Redo', Redo2, () => editor.chain().focus().redo().run())}</span>
        {fields && (
          <select aria-label="Insert field" className={`${inputCls} !w-auto max-w-full sm:ml-auto`} value="" onChange={(e) => editor.chain().focus().insertContent(`{{${e.target.value}}}`).run()}>
            <option value="">Insert field</option>
            {fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        )}
      </div>
      {link !== null && (
        <div className="flex flex-wrap gap-2 border-b border-[#DFE1E6] p-2">
          <input autoFocus aria-label="Link address" placeholder="www.example.com" className={`${inputCls} min-w-0 flex-1`} value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveLink(); } if (e.key === 'Escape') { e.stopPropagation(); setLink(null); } }} />
          <button type="button" className={secondaryBtn} disabled={!href} onClick={saveLink}>Save link</button>
          {on?.link && <button type="button" className={secondaryBtn} onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); setLink(null); }}>Remove link</button>}
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
};
