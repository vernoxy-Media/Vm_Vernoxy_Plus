import React, { useMemo, useRef, useState } from 'react';

interface LetterPreviewIframeProps {
  bodyHtml: string;
  title?: string;
  showWatermark?: boolean;
  className?: string;
  minHeight?: number;
}

/**
 * Renders letter HTML inside an isolated iframe using the exact same CSS and
 * letterhead structure as EmployeeDocumentPdfService so app styles never alter
 * spacing, typography, or table layout.
 */
export const LetterPreviewIframe: React.FC<LetterPreviewIframeProps> = ({
  bodyHtml,
  title = 'Document Preview',
  showWatermark = false,
  className = '',
  minHeight = 420,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [frameHeight, setFrameHeight] = useState<number>(minHeight);

  const srcDoc = useMemo(() => {
    const safeTitle = title.replace(/[<>&"']/g, '');
    const watermarkTag =
      showWatermark && !bodyHtml.includes('vernoxy_watermark')
        ? `<img src="/vernoxy_watermark.png" alt="" aria-hidden="true" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 170mm; max-width: 85%; height: auto; opacity: 0.6; pointer-events: none; z-index: 20; mix-blend-mode: multiply;" />`
        : '';

    const letterheadHeader = `
      <div style="display: flex; align-items: center; gap: 8px; padding: 8mm 0 0 10mm;">
        <div style="flex-shrink: 0; text-align: center; width: 66mm;">
          <svg viewBox="0 0 360 72" style="width: 66mm; height: auto; max-height: 16mm; display: block;" xmlns="http://www.w3.org/2000/svg">
            <polygon points="6,10 24,10 42,54 58,10 74,10 48,64 34,64" fill="#2A3038" />
            <polygon points="6,10 24,10 38,44 26,50" fill="#1269BA" />
            <text x="76" y="56" font-family="Verdana, sans-serif" font-weight="700" font-size="44" letter-spacing="2" fill="#2A3038">ERN</text>
            <circle cx="196" cy="40" r="16" fill="none" stroke="#2A3038" stroke-width="5.5" />
            <polygon points="196,35 206,57 186,57" fill="#1269BA" />
            <text x="220" y="56" font-family="Verdana, sans-serif" font-weight="700" font-size="44" letter-spacing="2" fill="#2A3038">XY</text>
          </svg>
          <div style="font-size: 7.5pt; letter-spacing: 0.14em; color: #000000; margin-top: 2px; font-weight: 600;">
            IDEAS. EXECUTION. RESULTS.
          </div>
        </div>
        <div style="flex: 1; height: 3.5px; background: linear-gradient(90deg, #56B4E9 0%, #1269BA 100%); margin-top: -6px;"></div>
      </div>
    `;

    const letterheadFooter = `
      <div style="margin-top: auto; padding: 12px 25mm 10px 25mm; text-align: center; font-size: 9.5pt; color: #000000; line-height: 1.35; font-family: Verdana, sans-serif;">
        Office No. 07-08, Second Floor, KBC Complex, Dharampur<br/>
        Chokdi, Valsad, Gujarat 396001<br/>
        &#9742; 96241-50967
      </div>
    `;

    const contentHtml = `
      <div style="position: relative; min-height: 240mm; display: flex; flex-direction: column; font-family: Verdana, sans-serif; font-size: 11pt; color: #000000; background: #ffffff;">
        ${watermarkTag}
        <div style="position: relative; z-index: 1; flex: 1; display: flex; flex-direction: column;">
          ${letterheadHeader}
          <div style="flex: 1; padding: 5mm 25mm 8mm 25mm;">${bodyHtml}</div>
          ${letterheadFooter}
        </div>
      </div>
    `;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }
    body {
      font-family: Verdana, sans-serif;
      font-size: 11pt;
      line-height: 1.4;
      color: #000000;
      background: #ffffff;
      margin: 0;
      padding: 0;
    }
    h1, h2, h3, h4 { color: #000000; margin-top: 0; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #000000; padding: 4px 8px; text-align: left; }
    th { background-color: #d9d9d9; }
  </style>
</head>
<body>${contentHtml}</body>
</html>`;
  }, [bodyHtml, title, showWatermark]);

  const handleLoad = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (doc?.body) {
        const measured = Math.max(doc.body.scrollHeight, minHeight);
        setFrameHeight(measured);
      }
    } catch {
      // ignore cross-origin access errors if any
    }
  };

  return (
    <iframe
      ref={iframeRef}
      title={title}
      srcDoc={srcDoc}
      sandbox="allow-same-origin"
      onLoad={handleLoad}
      style={{ height: `${frameHeight}px`, minHeight: `${minHeight}px` }}
      className={`w-full border-0 bg-white block ${className}`}
    />
  );
};
