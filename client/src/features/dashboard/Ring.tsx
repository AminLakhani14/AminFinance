/**
 * Radial progress ring.
 *
 * A meter, not a chart: one value against a known ceiling (a score out of
 * 100, saved against income, wealth against nisab). The centre slot always
 * carries the number in text, so the arc is never the only reading.
 */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface RingProps {
  /** 0..1. Clamped. */
  value: number;
  size?: number;
  thickness?: number;
  /** CSS colour for the arc. */
  color?: string;
  label: string;
  className?: string;
  children?: ReactNode;
}

export function Ring({
  value,
  size = 120,
  thickness = 10,
  color = 'var(--accent)',
  label,
  className,
  children,
}: RingProps) {
  const clamped = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <div
      className={cn('relative inline-grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--surface-sunken)"
          strokeWidth={thickness}
        />
        {/* Soft glow under the arc — same geometry, blurred. */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          opacity={0.35}
          style={{ filter: 'blur(6px)', transition: 'stroke-dashoffset 900ms cubic-bezier(.2,.8,.2,1)' }}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          style={{ transition: 'stroke-dashoffset 900ms cubic-bezier(.2,.8,.2,1)' }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
