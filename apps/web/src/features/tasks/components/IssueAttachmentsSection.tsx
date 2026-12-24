import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteBugAttachment,
  deleteTaskAttachment,
  fetchAuthenticatedBlobUrl,
  fetchBugAttachments,
  fetchTaskAttachments,
  uploadAttachmentWithProgress,
  type IssueAttachmentItem,
} from '../api/issue-attachments.api';
import {
  MAX_ISSUE_ATTACHMENTS,
  formatFileSize,
  isImageMime,
  isPdfMime,
  normalizeLegacyBugAttachment,
  validateAttachmentFile,
} from '../utils/attachment-validation';

interface IssueAttachmentsSectionProps {
  entityType: 'task' | 'bug';
  taskId?: number;
  projectId?: number | null;
  bugId?: number;
  currentEmpId?: number;
  canModerate?: boolean;
  onChanged?: () => void;
}

interface UploadProgressItem {
  key: string;
  name: string;
  percent: number;
}

const AuthThumbnail: React.FC<{
  downloadUrl: string;
  alt: string;
}> = ({ downloadUrl, alt }) => {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    fetchAuthenticatedBlobUrl(downloadUrl)
      .then((u) => {
        if (!active) {
          URL.revokeObjectURL(u);
          return;
        }
        objUrl = u;
        setSrc(u);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [downloadUrl]);

  if (!src) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#F4F5F7] text-[#7A869A]">
        <ImageIcon className="h-5 w-5" />
      </div>
    );
  }
  return <img src={src} alt={alt} className="h-full w-full object-cover" />;
};

export const IssueAttachmentsSection: React.FC<IssueAttachmentsSectionProps> = ({
  entityType,
  taskId,
  projectId,
  bugId,
  currentEmpId,
  canModerate = false,
  onChanged,
}) => {
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploads, setUploads] = useState<UploadProgressItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<{
    item: IssueAttachmentItem;
    blobUrl: string;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const queryKey =
    entityType === 'task'
      ? ['task-attachments', taskId]
      : ['bug-attachments', projectId, bugId];

  const { data: taskData = [], isLoading: taskLoading } = useQuery({
    queryKey: ['task-attachments', taskId],
    queryFn: () => fetchTaskAttachments(taskId!),
    enabled: entityType === 'task' && Boolean(taskId),
  });

  const { data: bugData, isLoading: bugLoading } = useQuery({
    queryKey: ['bug-attachments', projectId, bugId],
    queryFn: () => fetchBugAttachments(projectId!, bugId!),
    enabled: entityType === 'bug' && Boolean(projectId) && Boolean(bugId),
  });

  const items: IssueAttachmentItem[] =
    entityType === 'task' ? taskData : (bugData?.items ?? []);
  const legacyBugAttachment =
    entityType === 'bug'
      ? normalizeLegacyBugAttachment(bugData?.legacy_attachment_url)
      : null;
  const isLoading = entityType === 'task' ? taskLoading : bugLoading;

  useEffect(() => {
    return () => {
      if (previewItem?.blobUrl) {
        URL.revokeObjectURL(previewItem.blobUrl);
      }
    };
  }, [previewItem]);

  const downloadEndpoint = (attachmentId: number) =>
    entityType === 'task'
      ? `/api/v1/tasks/${taskId}/attachments/${attachmentId}/download`
      : `/api/v1/projects/${projectId}/bugs/${bugId}/attachments/${attachmentId}/download`;

  const uploadEndpoint =
    entityType === 'task'
      ? `/api/v1/tasks/${taskId}/attachments`
      : `/api/v1/projects/${projectId}/bugs/${bugId}/attachments`;

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setError(null);

    let runningCount = items.length;
    for (const file of files) {
      const check = validateAttachmentFile(file, runningCount);
      if (!check.ok) {
        setError(check.reason);
        continue;
      }
      runningCount += 1;
      const key = `${file.name}-${Date.now()}-${Math.random()}`;
      setUploads((cur) => [...cur, { key, name: file.name, percent: 0 }]);

      try {
        await uploadAttachmentWithProgress(uploadEndpoint, file, (percent) => {
          setUploads((cur) =>
            cur.map((u) => (u.key === key ? { ...u, percent } : u)),
          );
        });
        await qc.invalidateQueries({ queryKey });
        onChanged?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Upload failed.');
      } finally {
        setUploads((cur) => cur.filter((u) => u.key !== key));
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const pastedFiles: File[] = [];
    for (const item of Array.from(e.clipboardData?.items ?? [])) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void handleFiles(pastedFiles);
    }
  };

  const openPreview = async (item: IssueAttachmentItem) => {
    setPreviewLoading(true);
    setError(null);
    try {
      const blobUrl = await fetchAuthenticatedBlobUrl(downloadEndpoint(item.attachment_id));
      setPreviewItem({ item, blobUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not preview attachment.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownload = async (item: IssueAttachmentItem) => {
    try {
      const blobUrl = await fetchAuthenticatedBlobUrl(downloadEndpoint(item.attachment_id));
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = item.file_name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleDelete = async (item: IssueAttachmentItem) => {
    setDeletingId(item.attachment_id);
    setError(null);
    try {
      if (entityType === 'task' && taskId) {
        await deleteTaskAttachment(taskId, item.attachment_id);
      } else if (entityType === 'bug' && projectId && bugId) {
        await deleteBugAttachment(projectId, bugId, item.attachment_id);
      }
      await qc.invalidateQueries({ queryKey });
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete attachment.');
    } finally {
      setDeletingId(null);
    }
  };

  const images = items.filter((i) => isImageMime(i.mime_type));
  const otherFiles = items.filter((i) => !isImageMime(i.mime_type));

  return (
    <section
      onPaste={handlePaste}
      data-testid="issue-attachments-section"
      className="space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[14px] font-semibold text-[#172B4D]">
          <Paperclip className="h-4 w-4 text-[#5E6C84]" />
          <span>Attachments</span>
          <span className="rounded-full bg-[#DFE1E6] px-1.5 py-px text-[11px] font-semibold text-[#42526E]">
            {items.length}
          </span>
        </h3>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          data-testid="attach-files-btn"
          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[3px] bg-[#F4F5F7] px-2.5 text-[12px] font-medium text-[#42526E] transition hover:bg-[#EBECF0]"
        >
          <Upload className="h-3.5 w-3.5" />
          Attach files
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          data-testid="attach-files-input"
          onChange={(e) => {
            if (e.target.files) void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer?.files) void handleFiles(e.dataTransfer.files);
        }}
        className={`rounded-[3px] border border-dashed px-3 py-2.5 text-center text-[12px] transition ${
          dragOver
            ? 'border-[#0052CC] bg-[#DEEBFF] text-[#0747A6]'
            : 'border-[#DFE1E6] bg-[#FAFBFC] text-[#5E6C84]'
        }`}
      >
        Drop files here, paste an image, or click <b>Attach files</b> (max 25 MB, up to{' '}
        {MAX_ISSUE_ATTACHMENTS} files)
      </div>

      {error && (
        <p role="alert" className="rounded-[3px] bg-[#FFEBE6] px-3 py-2 text-[12px] text-[#BF2600]">
          {error}
        </p>
      )}

      {/* Active upload progress bars */}
      {uploads.length > 0 && (
        <div className="space-y-1.5">
          {uploads.map((u) => (
            <div
              key={u.key}
              className="rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 py-1.5 text-[12px]"
            >
              <div className="flex items-center justify-between text-[#172B4D]">
                <span className="truncate font-medium">{u.name}</span>
                <span className="ml-2 text-[#5E6C84]">{u.percent}%</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#DFE1E6]">
                <div
                  className="h-full rounded-full bg-[#0052CC] transition-all"
                  style={{ width: `${u.percent}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="h-14 animate-pulse rounded-[3px] bg-[#F4F5F7]" />
      ) : (
        <>
          {/* Image thumbnail grid */}
          {images.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {images.map((item) => {
                const canDelete = canModerate || item.created_by === currentEmpId;
                return (
                  <div
                    key={item.attachment_id}
                    data-testid={`attachment-card-${item.attachment_id}`}
                    className="group relative overflow-hidden rounded-[3px] border border-[#DFE1E6] bg-white"
                  >
                    <button
                      type="button"
                      onClick={() => void openPreview(item)}
                      className="block h-24 w-full cursor-pointer overflow-hidden"
                      title={`Preview ${item.file_name}`}
                    >
                      <AuthThumbnail
                        downloadUrl={downloadEndpoint(item.attachment_id)}
                        alt={item.file_name}
                      />
                    </button>
                    <div className="flex items-center justify-between gap-1 border-t border-[#EBECF0] px-2 py-1 text-[11px]">
                      <span className="truncate font-medium text-[#172B4D]" title={item.file_name}>
                        {item.file_name}
                      </span>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => void handleDownload(item)}
                          aria-label={`Download ${item.file_name}`}
                          className="rounded p-0.5 text-[#5E6C84] hover:bg-[#EBECF0]"
                        >
                          <Download className="h-3 w-3" />
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            disabled={deletingId === item.attachment_id}
                            onClick={() => void handleDelete(item)}
                            aria-label={`Delete ${item.file_name}`}
                            data-testid={`delete-attachment-${item.attachment_id}`}
                            className="rounded p-0.5 text-[#5E6C84] hover:bg-[#FFEBE6] hover:text-[#BF2600]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Non-image file cards */}
          {otherFiles.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {otherFiles.map((item) => {
                const canDelete = canModerate || item.created_by === currentEmpId;
                const isPdf = isPdfMime(item.mime_type);
                const isVideo = item.mime_type.startsWith('video/');
                return (
                  <div
                    key={item.attachment_id}
                    data-testid={`attachment-card-${item.attachment_id}`}
                    className="flex items-center justify-between gap-2 rounded-[3px] border border-[#DFE1E6] bg-white px-2.5 py-2 text-[12px]"
                  >
                    <button
                      type="button"
                      onClick={() => (isPdf ? void openPreview(item) : void handleDownload(item))}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                    >
                      {isVideo ? (
                        <Film className="h-4 w-4 shrink-0 text-[#6554C0]" />
                      ) : (
                        <FileText className="h-4 w-4 shrink-0 text-[#0052CC]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-[#172B4D] hover:underline">
                          {item.file_name}
                        </p>
                        <p className="text-[11px] text-[#5E6C84]">
                          {formatFileSize(item.file_size_bytes)}
                          {item.created_by_name ? ` · ${item.created_by_name}` : ''}
                        </p>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleDownload(item)}
                        aria-label={`Download ${item.file_name}`}
                        className="rounded p-1 text-[#5E6C84] hover:bg-[#EBECF0]"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          disabled={deletingId === item.attachment_id}
                          onClick={() => void handleDelete(item)}
                          aria-label={`Delete ${item.file_name}`}
                          data-testid={`delete-attachment-${item.attachment_id}`}
                          className="rounded p-1 text-[#5E6C84] hover:bg-[#FFEBE6] hover:text-[#BF2600]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Legacy bug attachment_url (backward compatible) */}
          {legacyBugAttachment && (
            <div className="flex items-center justify-between gap-2 rounded-[3px] border border-[#DFE1E6] bg-[#FAFBFC] px-2.5 py-2 text-[12px]">
              <div className="flex min-w-0 items-center gap-2">
                <Paperclip className="h-4 w-4 shrink-0 text-[#5E6C84]" />
                <div className="min-w-0">
                  <span className="mr-1.5 rounded-[3px] bg-[#DFE1E6] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#42526E]">
                    Legacy attachment
                  </span>
                  <span className="truncate font-medium text-[#172B4D]">
                    {legacyBugAttachment.name}
                  </span>
                </div>
              </div>
              <a
                href={legacyBugAttachment.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded-[3px] px-2 py-1 text-[12px] font-medium text-[#0052CC] hover:bg-[#DEEBFF]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open
              </a>
            </div>
          )}
        </>
      )}

      {previewLoading && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50">
          <Loader2 className="h-8 w-8 animate-spin text-white" />
        </div>
      )}

      {/* Lightbox for Images and PDFs */}
      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewItem.item.file_name}`}
          data-testid="attachment-lightbox"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewItem(null);
          }}
          className="fixed inset-0 z-[80] flex flex-col bg-black/80 p-4"
        >
          <div className="flex items-center justify-between gap-3 pb-3 text-white">
            <span className="truncate text-[14px] font-medium">
              {previewItem.item.file_name} ({formatFileSize(previewItem.item.file_size_bytes)})
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownload(previewItem.item)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] bg-white/15 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-white/25"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Close preview"
                data-testid="attachment-lightbox-close"
                className="cursor-pointer rounded-[3px] bg-white/15 p-1.5 text-white hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center">
            {isPdfMime(previewItem.item.mime_type) ? (
              <iframe
                src={previewItem.blobUrl}
                title={previewItem.item.file_name}
                className="h-full w-full max-w-5xl rounded bg-white"
              />
            ) : (
              <img
                src={previewItem.blobUrl}
                alt={previewItem.item.file_name}
                className="max-h-full max-w-full rounded object-contain"
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
};
