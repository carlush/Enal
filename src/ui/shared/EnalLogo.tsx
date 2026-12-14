import React from 'react';

export const EnalLogo: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 256 256" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="enalLogoBg" x1="0" y1="0" x2="256" y2="256" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#141824" />
        <stop offset="100%" stopColor="#090a0f" />
      </linearGradient>
      <linearGradient id="enalLogoGrad" x1="48" y1="48" x2="208" y2="208" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#10E8A0" />
        <stop offset="100%" stopColor="#06B6D4" />
      </linearGradient>
    </defs>
    <rect width="256" height="256" rx="56" fill="url(#enalLogoBg)" />
    <rect x="6" y="6" width="244" height="244" rx="50" stroke="#10E8A0" strokeOpacity="0.28" strokeWidth="4" />
    <rect x="64" y="62" width="128" height="26" rx="13" fill="url(#enalLogoGrad)" />
    <rect x="64" y="115" width="96" height="26" rx="13" fill="url(#enalLogoGrad)" />
    <rect x="64" y="168" width="128" height="26" rx="13" fill="url(#enalLogoGrad)" />
    <circle cx="182" cy="128" r="13" fill="#10E8A0" />
  </svg>
);
