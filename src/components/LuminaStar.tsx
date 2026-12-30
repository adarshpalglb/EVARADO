import React, { useId } from 'react';

interface LuminaStarProps {
  size?: number;
  thinking?: boolean;
  className?: string;
}

export const LuminaStar: React.FC<LuminaStarProps> = ({
  size = 24,
  thinking = false,
  className = '',
}) => {
  const orbitGrad = useId();

  const emblem = (
    <img
      src="/assets/aistudio/file_00000000a39c920b9cabc514c7a85641_ab9a0046.png"
      alt="EVARADO"
      width={size}
      height={size}
      draggable={false}
      style={{ width: size, height: size }}
      className={`${thinking ? 'animate-lumina-thinking' : ''} shrink-0 object-contain drop-shadow-[0_2px_8px_rgba(34,197,94,0.28)] dark:drop-shadow-[0_2px_10px_rgba(118,185,0,0.48)] ${className}`}
    />
  );

  if (!thinking) return emblem;

  const ringSize = Math.round(size * 1.48);
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: ringSize, height: ringSize }}
    >
      <svg
        width={ringSize}
        height={ringSize}
        viewBox="0 0 40 40"
        fill="none"
        aria-hidden="true"
        className="animate-ovysha-orbit pointer-events-none absolute inset-0"
      >
        <defs>
          <linearGradient id={orbitGrad} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#76b900" stopOpacity="0.98" />
            <stop offset="55%" stopColor="#22c55e" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#a3e635" stopOpacity="0.18" />
          </linearGradient>
        </defs>
        <circle
          cx="20"
          cy="20"
          r="17.5"
          stroke={`url(#${orbitGrad})`}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray="62 48"
        />
      </svg>
      {emblem}
    </span>
  );
};
