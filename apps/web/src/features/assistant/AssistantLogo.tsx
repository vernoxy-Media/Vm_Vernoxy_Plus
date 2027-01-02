import React, { useId } from 'react';
import { u } from '@/shared/utils/ui-scale';

/** The Vernoxy "V" with a spark rising from it: the sign of Pulse Assistant, in the colours of the Messenger logo. */
export const AssistantLogo: React.FC<{ size?: number; className?: string }> = ({ size = 32, className = '' }) => {
  const id = useId();
  return (
    <svg viewBox="0 0 100 100" className={`shrink-0 ${className}`} style={{ width: u(size), height: u(size) }} aria-hidden>
      <defs>
        <linearGradient id={`${id}b`} x1="10" y1="4" x2="90" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4F46E5" />
          <stop offset="0.55" stopColor="#2563EB" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="30" y1="39" x2="56" y2="84" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#1D4ED8" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" rx="29" fill={`url(#${id}b)`} />
      <path d="M20 39 H42 L51.5 57.5 L61 39 H80 L48 88 Z" fill="#fff" />
      <path d="M27.5 39 H37.5 L57 74.2 L51 83.4 Z" fill={`url(#${id}s)`} />
      <path d="M51.5 11 C53 21.5 56 24.5 66.5 26 C56 27.5 53 30.5 51.5 41 C50 30.5 47 27.5 36.5 26 C47 24.5 50 21.5 51.5 11 Z" fill="#fff" />
    </svg>
  );
};
