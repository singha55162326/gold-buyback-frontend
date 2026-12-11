'use client';

import { useEffect, useState } from 'react';

export interface ChartTheme {
  grid: string;
  axis: string;
  tooltipBg: string;
  tooltipBorder: string;
  text: string;
  /** Primary crimson, burnished gold, success, danger, muted — in that order. */
  series: string[];
}

function readHsl(cs: CSSStyleDeclaration, name: string, fallback: string): string {
  const val = cs.getPropertyValue(name).trim();
  return val ? `hsl(${val})` : fallback;
}

function readRaw(cs: CSSStyleDeclaration, name: string, fallback: string): string {
  const val = cs.getPropertyValue(name).trim();
  return val || fallback;
}

function read(): ChartTheme {
  const cs = getComputedStyle(document.documentElement);
  return {
    grid: readRaw(cs, '--row-line', '#EFE8DD'),
    axis: readHsl(cs, '--muted-foreground', '#73665C'),
    tooltipBg: readHsl(cs, '--card', '#FFFDF9'),
    tooltipBorder: readHsl(cs, '--border', '#E6DDD0'),
    text: readHsl(cs, '--foreground', '#261E19'),
    series: [
      readHsl(cs, '--primary', '#8C1C23'),
      readRaw(cs, '--gold', '#B68623'),
      readRaw(cs, '--success-dot', '#1F8A4C'),
      readRaw(cs, '--danger-dot', '#C53030'),
      readHsl(cs, '--muted-foreground', '#73665C'),
    ],
  };
}

// Before mount (SSR) CSS vars are unreadable; SVG attributes resolve CSS vars at paint time.
const FALLBACK: ChartTheme = {
  grid: 'var(--row-line)',
  axis: 'hsl(var(--muted-foreground))',
  tooltipBg: 'hsl(var(--card))',
  tooltipBorder: 'hsl(var(--border))',
  text: 'hsl(var(--foreground))',
  series: [
    'hsl(var(--primary))',
    'var(--gold)',
    'var(--success-dot)',
    'var(--danger-dot)',
    'hsl(var(--muted-foreground))',
  ],
};

/** Chart colours resolved from the live theme tokens; re-read when `data-theme` or `.dark` flips. */
export function useChartTheme(): ChartTheme {
  const [theme, setTheme] = useState<ChartTheme>(FALLBACK);

  useEffect(() => {
    setTheme(read());
    const observer = new MutationObserver(() => setTheme(read()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class'],
    });
    return () => observer.disconnect();
  }, []);

  return theme;
}
