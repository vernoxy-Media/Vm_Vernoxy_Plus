import { useCallback, useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch, getAccessToken, restoreSession } from '@vernoxy-pulse/api-client';
import type { DocumentFilters, DocumentMasters, DocumentValues, DocumentVersion, SalesDocument, SalesDocumentDetail } from '../types/document.types';

const BASE = '/api/v1/sales/documents';
const KEY = ['sales', 'documents'] as const;

export function useDocumentMasters() {
  return useQuery<DocumentMasters>({ queryKey: [...KEY, 'masters'], queryFn: () => customFetch<DocumentMasters>(`${BASE}/masters`), staleTime: 60 * 1000 });
}

export function useDocumentList(filters: DocumentFilters) {
  return useQuery<{ items: SalesDocument[]; total: number }>({
    queryKey: [...KEY, 'list', filters],
    queryFn: () => {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== '') q.set(k, String(v));
      return customFetch(`${BASE}?${q}`);
    },
    placeholderData: keepPreviousData,
  });
}

export function useDocument(id: number) {
  return useQuery<SalesDocumentDetail>({ queryKey: [...KEY, 'one', id], queryFn: () => customFetch<SalesDocumentDetail>(`${BASE}/${id}`) });
}

function useSaved() {
  const client = useQueryClient();
  return (doc: SalesDocumentDetail) => {
    client.setQueryData([...KEY, 'one', doc.document_id], doc);
    void client.invalidateQueries({ queryKey: [...KEY, 'list'] });
  };
}

export function useUploadDocument() {
  return useMutation({
    mutationFn: ({ file, values }: { file: File; values: DocumentValues }) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(values)) form.append(k, String(v));
      form.append('file', file);
      return customFetch<SalesDocumentDetail>(BASE, { method: 'POST', body: form });
    },
    onSuccess: useSaved(),
  });
}

export function useUpdateDocument(id: number) {
  return useMutation({
    mutationFn: (values: Partial<DocumentValues> & { is_active?: boolean }) => customFetch<SalesDocumentDetail>(`${BASE}/${id}`, { method: 'PATCH', body: JSON.stringify(values) }),
    onSuccess: useSaved(),
  });
}

export function useAddDocumentVersion(id: number) {
  return useMutation({
    mutationFn: ({ file, note }: { file: File; note: string }) => {
      const form = new FormData();
      form.append('note', note);
      form.append('file', file);
      return customFetch<SalesDocumentDetail>(`${BASE}/${id}/versions`, { method: 'POST', body: form });
    },
    onSuccess: useSaved(),
  });
}

// --------------------------------------------------------------- files ----

async function fetchFile(url: string): Promise<Blob> {
  const load = (token: string | null) =>
    fetch(url, { credentials: 'include', headers: { 'X-Requested-With': 'pulse-web', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  let res = await load(getAccessToken());
  if (res.status === 401) res = await load(await restoreSession());
  if (!res.ok) throw new Error(res.status === 404 ? 'This file is no longer available.' : 'The file could not be opened. Please try again.');
  return res.blob();
}

const fileUrl = (documentId: number, versionId: number, currentId: number) => `${BASE}/${documentId}/file${versionId === currentId ? '' : `?version_id=${versionId}`}`;

/** A file as an address the browser can show. A version never changes, so its key is enough to cache it. */
export function useDocumentFile(documentId: number, versionId: number, currentId: number, kind: 'file' | 'thumbnail', enabled = true) {
  const { data, isError, error, refetch, isLoading } = useQuery<Blob>({
    queryKey: ['sales', 'document-files', kind, versionId],
    queryFn: () => fetchFile(kind === 'file' ? fileUrl(documentId, versionId, currentId) : `${BASE}/${documentId}/thumbnail`),
    enabled,
    staleTime: Infinity,
    // Files are big: let the memory go soon after they are closed
    gcTime: kind === 'file' ? 60 * 1000 : 5 * 60 * 1000,
    retry: false,
  });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!data) {
      setUrl(null);
      return;
    }
    const made = URL.createObjectURL(data);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [data]);
  return { url, isLoading, isError, error, refetch };
}

export function useDocumentDownload() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const download = useCallback(async (doc: Pick<SalesDocument, 'document_id' | 'current'>, version: DocumentVersion = doc.current) => {
    setBusy(true);
    setProblem(null);
    try {
      const url = URL.createObjectURL(await fetchFile(fileUrl(doc.document_id, version.version_id, doc.current.version_id)));
      const a = document.createElement('a');
      a.href = url;
      a.download = version.file_name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'The file could not be downloaded.');
    } finally {
      setBusy(false);
    }
  }, []);
  return { download, busy, problem };
}
