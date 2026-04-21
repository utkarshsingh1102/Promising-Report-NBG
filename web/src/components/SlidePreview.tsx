'use client';

import { useEffect, useRef, useState } from 'react';
import { Slide } from './Slide';
import type { Brand, Game, Report } from '@/lib/types';

import type { GameFontOverrides, ReportFontOverrides } from '@/lib/types';

type Props = {
  brand: Brand;
  report: Report;
  games: Game[];
  titleText?: string;
  reportFontOverrides?: ReportFontOverrides;
  gameFontOverridesById?: Record<string, GameFontOverrides>;
};

export function SlidePreview({
  brand,
  report,
  games,
  titleText,
  reportFontOverrides,
  gameFontOverridesById,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);

  useEffect(() => {
    function fit() {
      const el = wrapRef.current;
      if (!el) return;
      const { width, height } = el.getBoundingClientRect();
      const s = Math.min((width - 32) / 1920, (height - 32) / 1080);
      setScale(Math.max(0.15, Math.min(1, s)));
    }
    fit();
    const ro = new ResizeObserver(fit);
    if (wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener('resize', fit);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      className="relative flex-1 flex items-center justify-center overflow-hidden bg-neutral-900"
    >
      <div
        className="relative overflow-hidden shadow-2xl shadow-black/60"
        style={{ width: 1920 * scale, height: 1080 * scale }}
      >
        <Slide
          brand={brand}
          report={report}
          games={games}
          titleText={titleText}
          reportFontOverrides={reportFontOverrides}
          gameFontOverridesById={gameFontOverridesById}
          scale={scale}
        />
      </div>
    </div>
  );
}
