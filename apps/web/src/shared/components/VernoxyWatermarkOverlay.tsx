import React from 'react';

interface VernoxyWatermarkOverlayProps {
  className?: string;
}

/**
 * Centered Vernoxy watermark overlay matching the standard document watermark
 * opacity (0.6) and multiply blend mode so it remains visible over tinted boxes.
 */
export const VernoxyWatermarkOverlay: React.FC<VernoxyWatermarkOverlayProps> = ({
  className = '',
}) => (
  <img
    src="/vernoxy_watermark.png"
    alt=""
    aria-hidden="true"
    className={`pointer-events-none select-none ${className}`}
    style={{
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: '170mm',
      maxWidth: '85%',
      height: 'auto',
      opacity: 0.6,
      zIndex: 20,
      mixBlendMode: 'multiply',
    }}
  />
);
