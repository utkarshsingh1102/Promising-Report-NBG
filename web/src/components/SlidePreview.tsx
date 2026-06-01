'use client';

import { useEffect, useRef, useState } from 'react';
import { Slide } from './Slide';
import { PremiumSlide } from './PremiumSlide';
import { PremiumTitleSlide } from './PremiumTitleSlide';
import type {
  Brand,
  Game,
  GameFontOverrides,
  PremiumFontOverrides,
  Report,
  ReportFontOverrides,
  TemplateKind,
} from '@/lib/types';

type Props = {
  brand: Brand;
  report: Report;
  games: Game[];
  titleText?: string;
  reportFontOverrides?: ReportFontOverrides;
  gameFontOverridesById?: Record<string, GameFontOverrides>;
  premiumFontOverridesById?: Record<string, PremiumFontOverrides>;
  /** When set, renders the PremiumSlide variant (Overall Market Report). */
  premium?: { trend?: { name: string; subtitle: string }; wide?: boolean };
  /** When set, renders a Part/Trend separator slide. */
  premiumTitle?: { variant: 'part' | 'trend'; title: string; subtitle?: string };
  /** Click on a game card → set as active in the editor. */
  onSelectGame?: (id: string) => void;
  /** Highlight the matching card. */
  activeGameId?: string;
  /** Active project template — drives the failure title-slide light theme. */
  template?: TemplateKind;
};

export function SlidePreview({
  brand,
  report,
  games,
  titleText,
  reportFontOverrides,
  gameFontOverridesById,
  premiumFontOverridesById,
  premium,
  premiumTitle,
  onSelectGame,
  activeGameId,
  template,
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
        {premiumTitle ? (
          <PremiumTitleSlide
            variant={premiumTitle.variant}
            title={premiumTitle.title}
            subtitle={premiumTitle.subtitle}
            scale={scale}
          />
        ) : premium ? (
          <PremiumSlide
            brand={brand}
            games={games}
            trend={premium.trend}
            wide={premium.wide}
            scale={scale}
            premiumFontOverridesById={premiumFontOverridesById}
            onSelectGame={onSelectGame}
            activeGameId={activeGameId}
          />
        ) : (
          <Slide
            brand={brand}
            report={report}
            games={games}
            titleText={titleText}
            reportFontOverrides={reportFontOverrides}
            gameFontOverridesById={gameFontOverridesById}
            scale={scale}
            onSelectGame={onSelectGame}
            activeGameId={activeGameId}
            template={template}
          />
        )}
      </div>
    </div>
  );
}
