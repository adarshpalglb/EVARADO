import React, { useId } from 'react';

interface CreditSymbolProps {
  size?: number;
  className?: string;
}

/**
 * Unique EVARADO Credits emblem:
 * An interlocking crystalline prism hexagon framing a four-point energy core
 * and orbital spark — distinct from generic coin/lightning icons.
 */
export const CreditSymbol: React.FC<CreditSymbolProps> = ({ size = 16, className = '' }) => {
  const uid = useId();
  const ringGrad = `cr_ring_${uid}`;
  const coreGrad = `cr_core_${uid}`;
  const glowGrad = `cr_glow_${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={ringGrad} x1="3" y1="2" x2="25" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="52%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#6366f1" />
        </linearGradient>
        <linearGradient id={coreGrad} x1="9" y1="7" x2="19" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="50%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <radialGradient id={glowGrad} cx="14" cy="14" r="9" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft ambient core glow */}
      <circle cx="14" cy="14" r="9" fill={`url(#${glowGrad})`} />

      {/* Outer beveled diamond-hex frame */}
      <path
        d="M14 2.4L23.2 7.7C23.8 8.05 24.2 8.7 24.2 9.4V18.6C24.2 19.3 23.8 19.95 23.2 20.3L14 25.6L4.8 20.3C4.2 19.95 3.8 19.3 3.8 18.6V9.4C3.8 8.7 4.2 8.05 4.8 7.7L14 2.4Z"
        stroke={`url(#${ringGrad})`}
        strokeWidth="2"
        strokeLinejoin="round"
        fill="#081229"
        fillOpacity="0.9"
      />

      {/* Tilted orbital energy arc */}
      <ellipse
        cx="14"
        cy="14"
        rx="10.2"
        ry="3.9"
        transform="rotate(-26 14 14)"
        stroke="#7dd3fc"
        strokeOpacity="0.72"
        strokeWidth="1.25"
      />

      {/* Inner lotus-prism star core */}
      <path
        d="M14 6.8L16.15 11.85L21.2 14L16.15 16.15L14 21.2L11.85 16.15L6.8 14L11.85 11.85L14 6.8Z"
        fill={`url(#${coreGrad})`}
      />

      {/* Crisp luminous center dot */}
      <circle cx="14" cy="14" r="1.75" fill="#ffffff" />

      {/* Tiny satellite energy node on orbit */}
      <circle cx="22.1" cy="10.3" r="1.3" fill="#e0f2fe" />
    </svg>
  );
};
