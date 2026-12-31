import React from 'react';
import { ExternalLink, FileText } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { useDocumentFile } from '../../hooks/useDocuments';
import type { DocumentVersion, SalesDocument } from '../../types/document.types';
import { LoadError, cardCls, linkCls } from '../campaigns/campaign-ui';

/** Shows an image, a PDF or a video in the page. Office files have no preview in a browser. */
export const DocumentPreview: React.FC<{ doc: SalesDocument; version: DocumentVersion }> = ({ doc, version }) => {
  const shows = version.file_type !== 'Other';
  const { url, isError, error, refetch } = useDocumentFile(doc.document_id, version.version_id, doc.current.version_id, 'file', shows);

  if (!shows) {
    return (
      <div className={`${cardCls} px-4 py-12 text-center`}>
        <FileText className="mx-auto h-8 w-8 text-[#5E6C84]" aria-hidden="true" />
        <p className="mt-2 text-sm text-[#5E6C84]">This kind of file has no preview here. Download it to open it.</p>
      </div>
    );
  }
  if (isError) return <LoadError error={error} onRetry={() => void refetch()} />;
  if (!url) return <SectionLoader />;

  return (
    <div className="space-y-1.5">
      <div className="overflow-hidden rounded-[3px] border border-[#DFE1E6] bg-[#F4F5F7]">
        {version.file_type === 'Image' && <img src={url} alt={doc.name} className="mx-auto max-h-[60vh] max-w-full object-contain" />}
        {version.file_type === 'Video' && <video src={url} controls playsInline aria-label={doc.name} className="mx-auto max-h-[60vh] w-full bg-black" />}
        {version.file_type === 'PDF' &&
          (navigator.pdfViewerEnabled === false ? (
            <p className="px-4 py-10 text-center text-sm text-[#5E6C84]">This browser cannot show a PDF inside the page. Open it full size or download it.</p>
          ) : (
            <iframe src={url} title={doc.name} className="h-[45vh] w-full md:h-[60vh]" />
          ))}
      </div>
      {version.file_type !== 'Video' && (
        <a href={url} target="_blank" rel="noopener noreferrer" className={`${linkCls} inline-flex items-center gap-1.5 text-sm max-sm:py-2`}>
          <ExternalLink className="h-4 w-4" /> Open full size
        </a>
      )}
    </div>
  );
};
