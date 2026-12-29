import React from 'react';
import { VernoxyWatermarkOverlay } from './VernoxyWatermarkOverlay';

interface VernoxyLetterheadShellProps {
  children: React.ReactNode;
  className?: string;
  showWatermark?: boolean;
}

/**
 * Standard Vernoxy Media letterhead shell (top logo + tagline + blue bar,
 * optional centered watermark overlay, and bottom office address footer).
 */
export const VernoxyLetterheadShell: React.FC<VernoxyLetterheadShellProps> = ({
  children,
  className = '',
  showWatermark = true,
}) => (
  <div
    className={`relative overflow-hidden bg-white flex flex-col justify-between ${className}`}
    style={{
      fontFamily: 'Verdana, sans-serif',
      fontSize: '11pt',
      color: '#000000',
      minHeight: '240mm',
    }}
  >
    {showWatermark && <VernoxyWatermarkOverlay />}

    <div className="relative z-10 flex-1 flex flex-col">
      {/* Top Letterhead Header */}
      <div
        className="flex items-center gap-2"
        style={{ padding: '8mm 0 0 10mm' }}
      >
        <div className="shrink-0 text-center" style={{ width: '66mm' }}>
          <svg
            viewBox="0 0 360 72"
            style={{ width: '66mm', height: 'auto', maxHeight: '16mm', display: 'block' }}
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Vernoxy"
          >
            <polygon points="6,10 24,10 42,54 58,10 74,10 48,64 34,64" fill="#2A3038" />
            <polygon points="6,10 24,10 38,44 26,50" fill="#1269BA" />
            <text
              x="76"
              y="56"
              fontFamily="Verdana, sans-serif"
              fontWeight="700"
              fontSize="44"
              letterSpacing="2"
              fill="#2A3038"
            >
              ERN
            </text>
            <circle cx="196" cy="40" r="16" fill="none" stroke="#2A3038" strokeWidth="5.5" />
            <polygon points="196,35 206,57 186,57" fill="#1269BA" />
            <text
              x="220"
              y="56"
              fontFamily="Verdana, sans-serif"
              fontWeight="700"
              fontSize="44"
              letterSpacing="2"
              fill="#2A3038"
            >
              XY
            </text>
          </svg>
          <div
            style={{
              fontSize: '7.5pt',
              letterSpacing: '0.14em',
              color: '#000000',
              marginTop: '2px',
              fontWeight: 600,
            }}
          >
            IDEAS. EXECUTION. RESULTS.
          </div>
        </div>
        <div
          className="flex-1"
          style={{
            height: '3.5px',
            background: 'linear-gradient(90deg, #56B4E9 0%, #1269BA 100%)',
            marginTop: '-6px',
          }}
        />
      </div>

      {/* Letter Body (25mm left/right margins) */}
      <div className="flex-1" style={{ padding: '5mm 25mm 8mm 25mm' }}>
        {children}
      </div>

      {/* Bottom Letterhead Footer */}
      <div
        className="mt-auto text-center"
        style={{
          padding: '10px 25mm 10px 25mm',
          fontSize: '9.5pt',
          color: '#000000',
          lineHeight: 1.35,
        }}
      >
        Office No. 07-08, Second Floor, KBC Complex, Dharampur
        <br />
        Chokdi, Valsad, Gujarat 396001
        <br />
        &#9742; 96241-50967
      </div>
    </div>
  </div>
);
