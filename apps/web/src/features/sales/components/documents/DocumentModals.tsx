import React, { useState } from 'react';
import { Modal } from '../common/Modal';
import { useAddDocumentVersion, useUpdateDocument } from '../../hooks/useDocuments';
import type { DocumentMasters, DocumentValues, SalesDocumentDetail } from '../../types/document.types';
import { fileProblem, formatBytes } from '../../utils/document-file';
import { parseApiError } from '../../utils/error';
import { FieldError, Notice, inputCls, labelCls, primaryBtn, secondaryBtn, textareaCls } from '../campaigns/campaign-ui';
import { AvailabilitySelect, FileDrop } from './document-ui';

interface Props {
  doc: SalesDocumentDetail;
  masters: DocumentMasters;
  onClose: () => void;
}

const Footer: React.FC<{ busy: boolean; label: string; onClose: () => void; onSave: () => void; disabled?: boolean }> = ({ busy, label, onClose, onSave, disabled }) => (
  <>
    <button type="button" className={secondaryBtn} onClick={onClose} disabled={busy}>Cancel</button>
    <button type="button" className={primaryBtn} onClick={onSave} disabled={busy || disabled}>{busy ? 'Saving…' : label}</button>
  </>
);

export const EditDocumentModal: React.FC<Props> = ({ doc, masters, onClose }) => {
  const save = useUpdateDocument(doc.document_id);
  const [v, setV] = useState<DocumentValues>({ name: doc.name, category_id: doc.category_id, description: doc.description ?? '', available_for: doc.available_for });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const set = (change: Partial<DocumentValues>) => {
    setV((x) => ({ ...x, ...change }));
    setErrors((e) => ({ ...e, [Object.keys(change)[0]]: '' }));
  };
  // A category that was switched off later stays on the documents that have it
  const categories = masters.categories.some((c) => c.id === doc.category_id) ? masters.categories : [{ id: doc.category_id, label: doc.category }, ...masters.categories];

  const submit = () => {
    if (!v.name.trim()) return setErrors({ name: 'Please fill this field.' });
    setProblem(null);
    save.mutate(v, {
      onSuccess: onClose,
      onError: (e) => {
        const { fieldErrors, message } = parseApiError(e);
        setErrors(fieldErrors);
        if (Object.keys(fieldErrors).length === 0) setProblem(message);
      },
    });
  };

  return (
    <Modal isOpen onClose={() => !save.isPending && onClose()} closeOnBackdrop={false} title="Edit document" footer={<Footer busy={save.isPending} label="Save" onClose={onClose} onSave={submit} />}>
      {problem && <Notice tone="error">{problem}</Notice>}
      <div>
        <label className={labelCls} htmlFor="doc-name">Name <span className="text-[#BF2600]">*</span></label>
        <input id="doc-name" className={inputCls} maxLength={150} value={v.name} onChange={(e) => set({ name: e.target.value })} />
        <FieldError message={errors.name} />
      </div>
      <div>
        <label className={labelCls} htmlFor="doc-category">Category <span className="text-[#BF2600]">*</span></label>
        <select id="doc-category" className={inputCls} value={v.category_id} onChange={(e) => set({ category_id: Number(e.target.value) })}>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <FieldError message={errors.category_id} />
      </div>
      <div>
        <label className={labelCls} htmlFor="doc-for">Available for</label>
        <AvailabilitySelect id="doc-for" value={v.available_for} onChange={(available_for) => set({ available_for })} />
        <FieldError message={errors.available_for} />
      </div>
      <div>
        <label className={labelCls} htmlFor="doc-description">Description (optional)</label>
        <textarea id="doc-description" className={textareaCls} rows={3} maxLength={1000} value={v.description} onChange={(e) => set({ description: e.target.value })} />
        <FieldError message={errors.description} />
      </div>
    </Modal>
  );
};

export const NewVersionModal: React.FC<Props> = ({ doc, masters, onClose }) => {
  const save = useAddDocumentVersion(doc.document_id);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const refused = file ? fileProblem(file, masters) : null;

  const submit = () => {
    if (!file || refused) return;
    save.mutate({ file, note: note.trim() }, {
      onSuccess: onClose,
      onError: (e) => {
        const { fieldErrors, message } = parseApiError(e);
        setErrors(Object.keys(fieldErrors).length > 0 ? fieldErrors : { file: message });
      },
    });
  };

  return (
    <Modal
      isOpen
      onClose={() => !save.isPending && onClose()}
      closeOnBackdrop={false}
      title="Upload new version"
      subtitle={`It replaces version ${doc.current.version_no} of ${doc.name}. Earlier versions are kept.`}
      footer={<Footer busy={save.isPending} label="Upload version" onClose={onClose} onSave={submit} disabled={!file || refused !== null} />}
    >
      <FileDrop masters={masters} disabled={save.isPending} onFiles={([f]) => { setFile(f); setErrors({}); }} />
      {file && <p className="break-words text-sm text-[#42526E]"><span className="font-semibold">{file.name}</span> · {formatBytes(file.size)}</p>}
      <FieldError message={refused ?? errors.file} />
      <div>
        <label className={labelCls} htmlFor="doc-note">What changed? (optional)</label>
        <input id="doc-note" className={inputCls} maxLength={300} placeholder="For example: new prices" value={note} onChange={(e) => setNote(e.target.value)} />
        <FieldError message={errors.note} />
      </div>
    </Modal>
  );
};
