'use client';

import { useId } from 'react';
import { cn } from '@/lib/utils';

/**
 * Opt-in override for the shop's own artwork. Set NEXT_PUBLIC_LOGO_SRC (e.g.
 * `/brand/logo.png`, with the file in frontend/public/brand/) and every place
 * the mark appears uses it instead. Left unset, the default is /PV_logo.png
 * (public/); set it to `vector` to use the vector mark below.
 */
const ASSET_SRC = process.env.NEXT_PUBLIC_LOGO_SRC || '/PV_logo.png';

/**
 * ໂລໂກ້ຮ້ານຄຳພູວົງ — clean diamond-over-ring mark with the PV monogram.
 */
export function LogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  const uid = useId().replace(/:/g, '');

  if (ASSET_SRC !== 'vector') {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={ASSET_SRC}
        alt="ຮ້ານຄຳພູວົງ"
        width={96}
        height={96}
        className={cn(className, 'object-contain')}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 200 220"
      className={className}
      role="img"
      aria-label="ຮ້ານຄຳພູວົງ"
      fill="none"
    >
      <defs>
        <path id={`${uid}-dia`} d="M62 12 H138 L170 48 L100 128 L30 48 Z" />
        <mask id={`${uid}-ring`}>
          <rect width="200" height="220" fill="white" />
          <use
            href={`#${uid}-dia`}
            fill="black"
            stroke="black"
            strokeWidth="16"
            strokeLinejoin="round"
          />
        </mask>
      </defs>

      <path
        d="M100 140 m-78 0 a78 78 0 1 0 156 0 a78 78 0 1 0 -156 0
           M100 140 m-58 0 a58 58 0 1 0 116 0 a58 58 0 1 0 -116 0"
        fill="currentColor"
        fillRule="evenodd"
        mask={`url(#${uid}-ring)`}
      />

      <g
        stroke="currentColor"
        strokeWidth="7"
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      >
        <use href={`#${uid}-dia`} />
        <path d="M44 30 H156 M30 48 H170" />
        <path d="M62 12 L44 30 M81 12 L72 30 M100 12 V30 M119 12 L128 30 M138 12 L156 30" />
        <path d="M44 30 L30 48 M72 30 L65 48 M100 30 V48 M128 30 L135 48 M156 30 L170 48" />
        <path d="M65 48 L100 128 M100 48 V128 M135 48 L100 128" />
        <path d="M79 97 A 26 26 0 0 1 121 97" />
      </g>

      <text
        x="100"
        y="162"
        textAnchor="middle"
        fill="currentColor"
        fontFamily="'Times New Roman', Georgia, serif"
        fontSize="62"
        fontWeight="700"
        letterSpacing="2"
      >
        PV
      </text>
    </svg>
  );
}

/**
 * The mark plus the shop name — used in navigation drawers and brand headers.
 * `tone` is kept for backward compatibility with existing callers.
 */
export function LogoLockup({
  className = 'h-9 w-9',
  tone,
}: {
  className?: string;
  /** @deprecated Kept for backward compatibility; adapts to tone if explicitly passed. */
  tone?: 'on-dark' | 'on-light';
}) {
  const onDark = tone === 'on-dark';
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <LogoMark
        className={cn(
          className,
          'shrink-0',
          onDark ? 'text-[var(--gold-bright)]' : 'text-[var(--gold)]',
        )}
      />
      <div className="min-w-0">
        <div
          className={cn(
            'truncate font-serif text-[17px] font-bold leading-tight',
            onDark ? 'text-[var(--nav-fg)]' : 'text-foreground',
          )}
        >
          ຮ້ານຄຳພູວົງ
        </div>
        <div
          className={cn(
            'truncate font-latin text-[10px] font-semibold uppercase tracking-[0.34em]',
            onDark ? 'text-[var(--gold-bright)]' : 'text-[var(--gold-text)]',
          )}
        >
          Khamphouvong
        </div>
      </div>
    </div>
  );
}
