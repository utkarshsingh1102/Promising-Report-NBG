'use client';

import { useEffect, useRef } from 'react';
import { Slide } from './Slide';
import { PremiumSlide } from './PremiumSlide';
import { PremiumTitleSlide } from './PremiumTitleSlide';
import type { Brand, Report, SlideOverrides, TemplateKind } from '@/lib/types';
import { slideKey, type Slide as SlideData } from '@/lib/initial-data';

type Props = {
  brand: Brand;
  report: Report;
  slides: SlideData[];
  activeIndex: number;
  onSelect: (index: number) => void;
  slideOverrides?: Record<string, SlideOverrides>;
  template?: TemplateKind;
};

const THUMB_SCALE = 0.13; // ~250px wide

export function SlidesRail({
  brand,
  report,
  slides,
  activeIndex,
  onSelect,
  slideOverrides,
  template,
}: Props) {
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    buttonRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeIndex]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-neutral-800 flex-none">
        <h2 className="text-sm font-bold tracking-wider uppercase text-neutral-400">
          Slides ({slides.length})
        </h2>
      </div>
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        {slides.map((s, i) => {
          const isTitle = s.kind === 'title';
          const isMarket = s.kind === 'market';
          const isMarketTitle = s.kind === 'market-title';
          const gamesList =
            s.kind === 'games' || s.kind === 'market' ? s.games : [];
          const label = isTitle
            ? `Title · ${s.categoryName}`
            : isMarketTitle
              ? `${s.variant === 'part' ? 'Part' : 'Trend'} · ${s.title}`
              : gamesList.map((g) => `#${g.index} ${g.title}`).join('  ·  ');
          const thisOv = slideOverrides?.[slideKey(s)];
          return (
            <button
              key={i}
              ref={(el) => { buttonRefs.current[i] = el; }}
              type="button"
              onClick={() => onSelect(i)}
              className={`group text-left rounded-lg border ${
                i === activeIndex
                  ? 'border-amber-400 shadow-[0_0_0_2px_rgba(251,191,36,.35)]'
                  : 'border-neutral-800 hover:border-neutral-600'
              } bg-neutral-900 p-2`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                  Slide {i + 1}
                </span>
                <span className="text-[10px] text-neutral-500">
                  {isTitle
                    ? 'Category'
                    : isMarketTitle
                      ? s.variant === 'part' ? 'Part header' : 'Trend header'
                      : `${gamesList.length} ${gamesList.length === 1 ? 'game' : 'games'}`}
                </span>
              </div>
              <div
                className="relative overflow-hidden rounded-md bg-neutral-950"
                style={{ width: 1920 * THUMB_SCALE, height: 1080 * THUMB_SCALE }}
              >
                {isMarket ? (
                  <PremiumSlide
                    brand={brand}
                    games={gamesList}
                    trend={s.trend}
                    wide={s.wide}
                    scale={THUMB_SCALE}
                    premiumFontOverridesById={thisOv?.premium}
                  />
                ) : isMarketTitle ? (
                  <PremiumTitleSlide
                    variant={s.variant}
                    title={s.title}
                    subtitle={s.subtitle}
                    scale={THUMB_SCALE}
                  />
                ) : (
                  <Slide
                    brand={brand}
                    report={report}
                    games={gamesList}
                    titleText={isTitle ? s.categoryName : undefined}
                    reportFontOverrides={thisOv?.report}
                    gameFontOverridesById={thisOv?.games}
                    scale={THUMB_SCALE}
                    template={template}
                  />
                )}
              </div>
              <div className="mt-1 text-[11px] text-neutral-300 truncate">{label}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
