'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ScrapeResult } from '@/lib/types';
import { Editor } from '@/components/Editor';
import { SlidePreview } from '@/components/SlidePreview';
import { SlidesRail } from '@/components/SlidesRail';
import { initialReport, paginate } from '@/lib/initial-data';
import type { Brand, Game, Report } from '@/lib/types';

export default function Home() {
  const [state, setState] = useState(() => initialReport());
  const [activeSlide, setActiveSlide] = useState(0);
  const [activeGameId, setActiveGameId] = useState(() => state.games[0]?.id ?? '');
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [fetchAllStatus, setFetchAllStatus] = useState<string | null>(null);

  const slides = useMemo(() => paginate(state.games, 2), [state.games]);
  const clampedActiveSlide = Math.min(activeSlide, Math.max(0, slides.length - 1));
  const previewGames = slides[clampedActiveSlide] ?? [];

  function setBrand(brand: Brand) {
    setState((s) => ({ ...s, brand }));
  }
  function setReport(report: Report) {
    setState((s) => ({ ...s, report }));
  }
  function patchGame(id: string, patch: Partial<Game>) {
    setState((s) => ({
      ...s,
      games: s.games.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    }));
  }

  function selectSlide(i: number) {
    setActiveSlide(i);
    const first = slides[i]?.[0];
    if (first) setActiveGameId(first.id);
  }

  function selectGame(id: string) {
    setActiveGameId(id);
    const slideIdx = slides.findIndex((gs) => gs.some((g) => g.id === id));
    if (slideIdx >= 0) setActiveSlide(slideIdx);
  }

  // Auto-fetch AppMagic data for every game once, right after the first mount.
  const didAutoFetch = useRef(false);
  useEffect(() => {
    if (didAutoFetch.current) return;
    didAutoFetch.current = true;
    const games = state.games;
    (async () => {
      setFetchAllStatus(`Fetching 0 / ${games.length}…`);
      let done = 0;
      for (const g of games) {
        if (!g.appMagicLink) {
          done += 1;
          setFetchAllStatus(`Fetching ${done} / ${games.length}…`);
          continue;
        }
        try {
          const res = await fetch('/api/scrape', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: g.appMagicLink }),
          });
          if (res.ok) {
            const data: ScrapeResult = await res.json();
            const scrapedIcons = (data.inspirations ?? [])
              .map((x) => x.icon)
              .filter((x): x is string => !!x);
            setState((s) => ({
              ...s,
              games: s.games.map((gx) =>
                gx.id === g.id
                  ? {
                      ...gx,
                      iconSrc: gx.iconSrc ?? data.icon ?? undefined,
                      screenshotSrc: gx.screenshotSrc ?? data.screenshots[0] ?? undefined,
                      releaseDate: data.releaseDate ?? gx.releaseDate,
                      inspirations: gx.inspirations.map((ins, i) => ({
                        ...ins,
                        iconSrc: ins.iconSrc ?? scrapedIcons[i],
                      })),
                    }
                  : gx,
              ),
            }));
          }
        } catch {
          /* ignore and continue */
        }
        done += 1;
        setFetchAllStatus(`Fetching ${done} / ${games.length}…`);
      }
      // Second pass: build a global name→icon cache across all games'
      // inspirations and fill any still-missing icons by matching name.
      setState((s) => {
        const normalize = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ');
        const iconByName = new Map<string, string>();
        for (const gx of s.games) {
          for (const ins of gx.inspirations) {
            if (ins.iconSrc && ins.name) iconByName.set(normalize(ins.name), ins.iconSrc);
          }
          // A game's own main icon should be reusable if it appears as an
          // inspiration in another game.
          if (gx.iconSrc && gx.title) iconByName.set(normalize(gx.title), gx.iconSrc);
        }
        return {
          ...s,
          games: s.games.map((gx) => ({
            ...gx,
            inspirations: gx.inspirations.map((ins) => {
              if (ins.iconSrc || !ins.name) return ins;
              // Try whole-name match first, then a looser per-word match.
              const direct = iconByName.get(normalize(ins.name));
              if (direct) return { ...ins, iconSrc: direct };
              const words = normalize(ins.name).split(' ').filter((w) => w.length > 2);
              for (const [k, v] of iconByName) {
                if (words.some((w) => k.includes(w))) return { ...ins, iconSrc: v };
              }
              return ins;
            }),
          })),
        };
      });

      setFetchAllStatus(`Done — ${done} / ${games.length}`);
      window.setTimeout(() => setFetchAllStatus(null), 3500);
    })();
  }, [state.games]);

  return (
    <div className="flex-1 flex overflow-hidden h-screen">
      {/* Left: Editor */}
      <aside
        className="bg-neutral-950 border-r border-neutral-800 transition-[width] duration-200 ease-out flex-none overflow-hidden"
        style={{ width: leftOpen ? 380 : 0 }}
      >
        <div style={{ width: 380 }} className="h-full">
          <Editor
            brand={state.brand}
            report={state.report}
            games={state.games}
            activeGameId={activeGameId}
            onBrandChange={setBrand}
            onReportChange={setReport}
            onGameChange={patchGame}
            onSetActiveGame={selectGame}
          />
        </div>
      </aside>

      {/* Center: preview + toolbar */}
      <main className="flex-1 flex flex-col overflow-hidden min-w-0">
        <div className="h-12 border-b border-neutral-800 flex items-center px-3 gap-2 bg-neutral-950">
          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            className="text-xs font-bold uppercase tracking-wider px-2 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700"
          >
            {leftOpen ? '⟨ Editor' : 'Editor ⟩'}
          </button>
          <div className="flex-1 flex items-center justify-center gap-3 text-sm text-neutral-400">
            <span>
              Slide {clampedActiveSlide + 1} / {slides.length}
              <span className="mx-2 text-neutral-700">·</span>
              <span className="text-neutral-300">{state.report.title}</span>
            </span>
            {fetchAllStatus ? (
              <span className="text-xs text-emerald-300 bg-emerald-950/60 border border-emerald-900 px-2 py-0.5 rounded-md">
                {fetchAllStatus}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            className="text-xs font-bold uppercase tracking-wider px-2 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700"
          >
            {rightOpen ? 'Slides ⟩' : '⟨ Slides'}
          </button>
        </div>
        <SlidePreview brand={state.brand} report={state.report} games={previewGames} />
      </main>

      {/* Right: slides rail */}
      <aside
        className="bg-neutral-950 border-l border-neutral-800 transition-[width] duration-200 ease-out flex-none overflow-hidden"
        style={{ width: rightOpen ? 300 : 0 }}
      >
        <div style={{ width: 300 }} className="h-full">
          <SlidesRail
            brand={state.brand}
            report={state.report}
            slides={slides}
            activeIndex={clampedActiveSlide}
            onSelect={selectSlide}
          />
        </div>
      </aside>
    </div>
  );
}
