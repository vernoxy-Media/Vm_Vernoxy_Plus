import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useUploadDocument } from '../../hooks/useDocuments';
import type { DocumentAvailability, DocumentMasters } from '../../types/document.types';
import { fileProblem, formatBytes, nameFromFile, suggestedAvailability } from '../../utils/document-file';
import { parseApiError } from '../../utils/error';
import { FieldError, Notice, cardCls, inputCls, labelCls, primaryBtn, secondaryBtn } from '../campaigns/campaign-ui';
import { AvailabilitySelect, FileDrop } from './document-ui';

interface Item {
  key: number;
  file: File;
  name: string;
  category: string;
  description: string;
  availableFor: DocumentAvailability;
  /** The file itself cannot be used; only removing it helps. */
  refused: string | null;
  errors: Record<string, string>;
}

const plural = (n: number) => `${n} ${n === 1 ? 'document' : 'documents'}`;

/** Several files at once; each becomes a document of its own. A file that fails stays in the list to correct. */
export const UploadDocumentsModal: React.FC<{ masters: DocumentMasters; onClose: () => void; onDone: (message: string) => void }> = ({ masters, onClose, onDone }) => {
  const upload = useUploadDocument();
  const [items, setItems] = useState<Item[]>([]);
  const [current, setCurrent] = useState<number | null>(null);
  const [saved, setSaved] = useState(0);
  const next = useRef(1);
  const busy = current !== null;

  const patch = (key: number, change: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...change } : i)));
  const edit = (item: Item, field: string, change: Partial<Item>) => patch(item.key, { ...change, errors: { ...item.errors, [field]: '' } });

  const add = (files: File[]) =>
    setItems((list) => [
      ...list,
      ...files.map((file) => ({
        key: next.current++,
        file,
        name: nameFromFile(file.name),
        // Files chosen together are mostly of one kind: start with the category picked last
        category: list[list.length - 1]?.category ?? '',
        description: '',
        availableFor: suggestedAvailability(file, masters),
        refused: fileProblem(file, masters),
        errors: {},
      })),
    ]);

  const close = () => {
    if (busy) return;
    if (saved > 0) onDone(`${plural(saved)} uploaded.`);
    onClose();
  };

  const submit = async () => {
    const checked = items.map((i) => ({
      ...i,
      errors: { ...(i.name.trim() ? {} : { name: 'Please fill this field.' }), ...(i.category ? {} : { category_id: 'Please fill this field.' }) } as Record<string, string>,
    }));
    setItems(checked);
    if (checked.some((i) => i.refused || Object.keys(i.errors).length > 0)) return;

    let ok = 0;
    for (const i of checked) {
      setCurrent(i.key);
      try {
        await upload.mutateAsync({ file: i.file, values: { name: i.name.trim(), category_id: Number(i.category), description: i.description.trim(), available_for: i.availableFor } });
        ok += 1;
        setItems((list) => list.filter((x) => x.key !== i.key));
      } catch (e) {
        const { fieldErrors, message } = parseApiError(e);
        patch(i.key, { errors: Object.keys(fieldErrors).length > 0 ? fieldErrors : { file: message } });
      }
    }
    setCurrent(null);
    if (ok === checked.length) {
      onDone(`${plural(saved + ok)} uploaded.`);
      onClose();
    } else setSaved(saved + ok);
  };

  const refused = items.some((i) => i.refused);

  return (
    <Modal
      isOpen
      onClose={close}
      closeOnBackdrop={false}
      size="lg"
      title="Upload documents"
      subtitle="Your team can preview, download and share them."
      footer={
        <>
          <button type="button" className={secondaryBtn} onClick={close} disabled={busy}>{saved > 0 ? 'Close' : 'Cancel'}</button>
          <button type="button" className={primaryBtn} onClick={() => void submit()} disabled={busy || items.length === 0 || refused}>
            {busy ? 'Uploading…' : items.length > 1 ? `Upload ${plural(items.length)}` : 'Upload'}
          </button>
        </>
      }
    >
      <FileDrop masters={masters} multiple disabled={busy} onFiles={add} />
      {saved > 0 && !busy && items.length > 0 && <Notice tone="info">{plural(saved)} uploaded. Correct the rest below and upload again.</Notice>}
      {refused && <Notice tone="error">Remove the files that cannot be used, then upload the rest.</Notice>}
      <ul className="space-y-3">
        {items.map((i) => {
          const id = (f: string) => `doc-${i.key}-${f}`;
          return (
            <li key={i.key} className={`${cardCls} p-3`} aria-label={i.file.name}>
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 break-words text-xs text-[#5E6C84]"><span className="font-semibold text-[#42526E]">{i.file.name}</span> · {formatBytes(i.file.size)}{current === i.key && ' · Uploading…'}</p>
                <button type="button" aria-label={`Remove ${i.file.name}`} disabled={busy} onClick={() => setItems((list) => list.filter((x) => x.key !== i.key))} className="-m-2 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[3px] text-[#5E6C84] hover:bg-[#EBECF0] disabled:cursor-not-allowed disabled:opacity-50 sm:-m-1 sm:h-8 sm:w-8">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <FieldError message={i.refused ?? i.errors.file} />
              {!i.refused && (
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className={labelCls} htmlFor={id('name')}>Name <span className="text-[#BF2600]">*</span></label>
                    <input id={id('name')} className={inputCls} maxLength={150} value={i.name} disabled={busy} onChange={(e) => edit(i, 'name', { name: e.target.value })} />
                    <FieldError message={i.errors.name} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor={id('category')}>Category <span className="text-[#BF2600]">*</span></label>
                    <select id={id('category')} className={inputCls} value={i.category} disabled={busy} onChange={(e) => edit(i, 'category_id', { category: e.target.value })}>
                      <option value="">Select a category</option>
                      {masters.categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                    <FieldError message={i.errors.category_id} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor={id('for')}>Available for</label>
                    <AvailabilitySelect id={id('for')} value={i.availableFor} disabled={busy} onChange={(v) => edit(i, 'available_for', { availableFor: v })} />
                    <FieldError message={i.errors.available_for} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls} htmlFor={id('description')}>Description (optional)</label>
                    <input id={id('description')} className={inputCls} maxLength={1000} value={i.description} disabled={busy} onChange={(e) => edit(i, 'description', { description: e.target.value })} />
                    <FieldError message={i.errors.description} />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
};
