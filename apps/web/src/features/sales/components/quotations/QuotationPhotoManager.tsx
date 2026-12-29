import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Trash2, Upload, X, ZoomIn, ZoomOut, Check, ImageOff } from 'lucide-react';
import defaultLogoImg from '@/assets/logo.png';
import defaultCoverImg from '@/assets/cover-photo.jpg';
import defaultAboutImg from '@/assets/about-photo.jpg';

export type QuotationPhotoKind = 'cover' | 'about' | 'logo';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface PhotoSlotConfig {
  kind: QuotationPhotoKind;
  label: string;
  hint: string;
  defaultSrc: string;
  aspect: number; // width / height
  outputWidth: number;
  outputHeight: number;
  preserveTransparency: boolean;
  previewClass: string;
}

const PHOTO_CONFIGS: Record<QuotationPhotoKind, PhotoSlotConfig> = {
  cover: {
    kind: 'cover',
    label: 'Cover Photo',
    hint: 'Displayed on the cover page. Recommended 3:4 portrait.',
    defaultSrc: defaultCoverImg,
    aspect: 3 / 4,
    outputWidth: 900,
    outputHeight: 1200,
    preserveTransparency: false,
    previewClass: 'h-28 w-21 object-cover rounded-lg',
  },
  about: {
    kind: 'about',
    label: 'About Us Photo',
    hint: 'Displayed in the circular frame on the About Us page.',
    defaultSrc: defaultAboutImg,
    aspect: 1,
    outputWidth: 900,
    outputHeight: 900,
    preserveTransparency: false,
    previewClass: 'h-28 w-28 object-cover rounded-full',
  },
  logo: {
    kind: 'logo',
    label: 'Company Logo',
    hint: 'Used in headers and as the page watermark.',
    defaultSrc: defaultLogoImg,
    aspect: 2.5,
    outputWidth: 750,
    outputHeight: 300,
    preserveTransparency: true,
    previewClass: 'h-20 max-w-full object-contain rounded-lg bg-slate-50 p-2',
  },
};

interface CropModalProps {
  config: PhotoSlotConfig;
  imageSrc: string;
  onCancel: () => void;
  onConfirm: (dataUri: string) => void;
}

const PhotoCropModal: React.FC<CropModalProps> = ({
  config,
  imageSrc,
  onCancel,
  onConfirm,
}) => {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const viewportW = 320;
  const viewportH = Math.round(viewportW / config.aspect);

  const baseScale = imgSize
    ? config.preserveTransparency
      ? Math.min(viewportW / imgSize.w, viewportH / imgSize.h)
      : Math.max(viewportW / imgSize.w, viewportH / imgSize.h)
    : 1;

  const effectiveScale = baseScale * zoom;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      ox: offset.x,
      oy: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current) return;
    setOffset({
      x: dragStartRef.current.ox + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.oy + (e.clientY - dragStartRef.current.y),
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((z) => Math.min(3, Math.max(0.5, Math.round((z + delta) * 100) / 100)));
  };

  const handleApplyCrop = () => {
    const img = imgRef.current;
    if (!img || !imgSize) return;

    const canvas = document.createElement('canvas');
    canvas.width = config.outputWidth;
    canvas.height = config.outputHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!config.preserveTransparency) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    const ratio = config.outputWidth / viewportW;
    const drawW = imgSize.w * effectiveScale * ratio;
    const drawH = imgSize.h * effectiveScale * ratio;
    const drawX = (canvas.width - drawW) / 2 + offset.x * ratio;
    const drawY = (canvas.height - drawH) / 2 + offset.y * ratio;

    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    const outMime = config.preserveTransparency ? 'image/png' : 'image/jpeg';
    const dataUri = canvas.toDataURL(outMime, 0.9);
    onConfirm(dataUri);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">Crop &amp; Preview {config.label}</h3>
            <p className="text-xs text-slate-500">Drag to reposition and use the slider to zoom.</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center gap-4">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            style={{ width: viewportW, height: viewportH }}
            className={`relative overflow-hidden border-2 border-blue-500 bg-slate-100 select-none touch-none ${
              config.kind === 'about' ? 'rounded-full' : 'rounded-xl'
            } ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          >
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Crop preview"
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                setImgSize({ w: el.naturalWidth, h: el.naturalHeight });
              }}
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: imgSize ? imgSize.w * effectiveScale : 'auto',
                height: imgSize ? imgSize.h * effectiveScale : 'auto',
                maxWidth: 'none',
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
              }}
            />
          </div>

          <div className="flex w-full max-w-xs items-center gap-3">
            <ZoomOut className="h-4 w-4 text-slate-500" />
            <input
              type="range"
              min={0.5}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-blue-600"
            />
            <ZoomIn className="h-4 w-4 text-slate-500" />
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApplyCrop}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Check className="h-3.5 w-3.5" />
            Apply Photo
          </button>
        </div>
      </div>
    </div>
  );
};

interface QuotationPhotoManagerProps {
  coverPhoto: string | null;
  aboutPhoto: string | null;
  logoPhoto: string | null;
  onChangeCoverPhoto: (val: string | null) => void;
  onChangeAboutPhoto: (val: string | null) => void;
  onChangeLogoPhoto: (val: string | null) => void;
  readOnly?: boolean;
}

export const QuotationPhotoManager: React.FC<QuotationPhotoManagerProps> = ({
  coverPhoto,
  aboutPhoto,
  logoPhoto,
  onChangeCoverPhoto,
  onChangeAboutPhoto,
  onChangeLogoPhoto,
  readOnly = false,
}) => {
  const [error, setError] = useState<string | null>(null);
  const [cropTarget, setCropTarget] = useState<{
    kind: QuotationPhotoKind;
    src: string;
  } | null>(null);

  const fileInputRefs = useRef<Record<QuotationPhotoKind, HTMLInputElement | null>>({
    cover: null,
    about: null,
    logo: null,
  });

  useEffect(() => {
    return () => {
      if (cropTarget?.src.startsWith('blob:')) {
        URL.revokeObjectURL(cropTarget.src);
      }
    };
  }, [cropTarget]);

  const handleFileSelected = useCallback(
    (kind: QuotationPhotoKind, e: React.ChangeEvent<HTMLInputElement>) => {
      setError(null);
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      if (!ALLOWED_MIME.has(file.type)) {
        setError('Only JPG, PNG, and WebP images are allowed.');
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError('Image file size must be 5 MB or less.');
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      setCropTarget({ kind, src: objectUrl });
    },
    [],
  );

  const getValue = (kind: QuotationPhotoKind) => {
    if (kind === 'cover') return coverPhoto;
    if (kind === 'about') return aboutPhoto;
    return logoPhoto;
  };

  const setValue = (kind: QuotationPhotoKind, val: string | null) => {
    if (kind === 'cover') onChangeCoverPhoto(val);
    else if (kind === 'about') onChangeAboutPhoto(val);
    else onChangeLogoPhoto(val);
  };

  const slots: QuotationPhotoKind[] = ['cover', 'about', 'logo'];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold tracking-wide text-slate-500 uppercase">
            Quotation Photos &amp; Branding
          </h3>
          <p className="text-xs text-slate-500">
            Customize photos for this quotation only (JPG, PNG, or WebP up to 5 MB).
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {slots.map((kind) => {
          const cfg = PHOTO_CONFIGS[kind];
          const val = getValue(kind);
          const isRemoved = val === 'none';
          const isCustom = Boolean(val && val !== 'none');
          const displaySrc = isRemoved ? null : val || cfg.defaultSrc;

          return (
            <div
              key={kind}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">{cfg.label}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isRemoved
                        ? 'bg-rose-100 text-rose-700'
                        : isCustom
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {isRemoved ? 'Removed' : isCustom ? 'Custom' : 'Default'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">{cfg.hint}</p>

                <div className="mt-3 flex h-32 items-center justify-center rounded-xl border border-slate-200 bg-white p-2">
                  {displaySrc ? (
                    <img src={displaySrc} alt={cfg.label} className={cfg.previewClass} />
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-slate-400">
                      <ImageOff className="h-6 w-6" />
                      <span className="text-[11px] font-medium">No photo</span>
                    </div>
                  )}
                </div>
              </div>

              {!readOnly && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <input
                    ref={(el) => {
                      fileInputRefs.current[kind] = el;
                    }}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handleFileSelected(kind, e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRefs.current[kind]?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {isRemoved ? <ImagePlus className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
                    {isRemoved ? 'Add' : 'Change'}
                  </button>

                  {!isRemoved && (
                    <button
                      type="button"
                      onClick={() => setValue(kind, 'none')}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}

                  {(isCustom || isRemoved) && (
                    <button
                      type="button"
                      onClick={() => setValue(kind, null)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset to default
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {cropTarget && (
        <PhotoCropModal
          config={PHOTO_CONFIGS[cropTarget.kind]}
          imageSrc={cropTarget.src}
          onCancel={() => setCropTarget(null)}
          onConfirm={(dataUri) => {
            setValue(cropTarget.kind, dataUri);
            setCropTarget(null);
          }}
        />
      )}
    </div>
  );
};
