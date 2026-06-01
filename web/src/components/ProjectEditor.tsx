'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  Brand,
  Game,
  Report,
  ReportState,
  ScrapeResult,
  SlideOverrides,
} from '@/lib/types';
import { Editor } from '@/components/Editor';
import { SlidePreview } from '@/components/SlidePreview';
import { SlidesRail } from '@/components/SlidesRail';
import { ExportModal } from '@/components/ExportModal';
import { paginateForTemplate, slideKey } from '@/lib/initial-data';

type Props = {
  projectId: string;
  initialName: string;
  initialState: ReportState;
};

/**
 * Full editor experience: 3-panel UI, auto-fetch AppMagic on first mount
 * when the state has games missing icons, and debounced auto-save to the
 * server.
 */
export function ProjectEditor({ projectId, initialName, initialState }: Props) {
  const [name, setName] = useState(initialName);
  const [state, setState] = useState<ReportState>(initialState);
  const [activeSlide, setActiveSlide] = useState(0);
  const [activeGameId, setActiveGameId] = useState(() => state.games[0]?.id ?? '');
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [fetchAllStatus, setFetchAllStatus] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [showExport, setShowExport] = useState(false);

  const slides = useMemo(
    () => paginateForTemplate(state.template, state.games),
    [state.games, state.template],
  );
  const clampedActiveSlide = Math.min(activeSlide, Math.max(0, slides.length - 1));
  const activeSlideData = slides[clampedActiveSlide];
  const previewGames =
    activeSlideData?.kind === 'games' || activeSlideData?.kind === 'market'
      ? activeSlideData.games
      : [];
  const previewTitle = activeSlideData?.kind === 'title' ? activeSlideData.categoryName : undefined;
  const previewPremium =
    activeSlideData?.kind === 'market'
      ? { trend: activeSlideData.trend, wide: activeSlideData.wide }
      : undefined;
  const previewPremiumTitle =
    activeSlideData?.kind === 'market-title'
      ? { variant: activeSlideData.variant, title: activeSlideData.title, subtitle: activeSlideData.subtitle }
      : undefined;
  const activeSlideKey = activeSlideData ? slideKey(activeSlideData) : null;
  const activeSlideOverrides: SlideOverrides | undefined = activeSlideKey
    ? state.slideOverrides?.[activeSlideKey]
    : undefined;

  function setBrand(brand: Brand) {
    setState((s) => ({ ...s, brand }));
  }
  function setReport(report: Report) {
    setState((s) => ({ ...s, report }));
  }
  function setActiveSlideOverrides(next: SlideOverrides) {
    if (!activeSlideKey) return;
    setState((s) => ({
      ...s,
      slideOverrides: {
        ...(s.slideOverrides ?? {}),
        [activeSlideKey]: next,
      },
    }));
  }
  function patchGame(id: string, patch: Partial<Game>) {
    setState((s) => ({
      ...s,
      games: s.games.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    }));
  }
  function selectSlide(i: number) {
    setActiveSlide(i);
    const s = slides[i];
    if ((s?.kind === 'games' || s?.kind === 'market') && s.games[0]) setActiveGameId(s.games[0].id);
  }

  // ---------- Arrow-key navigation between slides ----------
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      // Ignore when the user is typing in an input / textarea / contenteditable.
      const t = e.target as HTMLElement | null;
      if (t) {
        const tag = t.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (t.isContentEditable) return;
      }
      if (slides.length === 0) return;
      e.preventDefault();
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      const next = Math.max(0, Math.min(slides.length - 1, clampedActiveSlide + delta));
      if (next !== clampedActiveSlide) selectSlide(next);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides, clampedActiveSlide]);
  function selectGame(id: string) {
    setActiveGameId(id);
    const slideIdx = slides.findIndex(
      (s) => (s.kind === 'games' || s.kind === 'market') && s.games.some((g) => g.id === id),
    );
    if (slideIdx >= 0) setActiveSlide(slideIdx);
  }

  // ---------- Auto-fetch AppMagic data on first mount ----------
  const didAutoFetch = useRef(false);
  useEffect(() => {
    if (didAutoFetch.current) return;
    didAutoFetch.current = true;
    const games = state.games;
    // Skip if nothing to fetch.
    if (games.length === 0) return;
    // Only auto-scrape when the *game* itself is missing an icon or a
    // screenshot. Inspirations are populated exclusively from the
    // inspiration_icons library (seeded at server load) plus manual
    // uploads — auto-fetching them was producing wrong matches.
    const needsFetch = games.some(
      (g) => g.appMagicLink && (!g.iconSrc || !g.screenshotSrc),
    );
    if (!needsFetch) return;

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
            setState((s) => ({
              ...s,
              games: s.games.map((gx) =>
                gx.id === g.id
                  ? {
                      ...gx,
                      iconSrc: gx.iconSrc ?? data.icon ?? undefined,
                      screenshotSrc: gx.screenshotSrc ?? data.screenshots[0] ?? undefined,
                      releaseDate: data.releaseDate ?? gx.releaseDate,
                      // inspirations are intentionally not touched here —
                      // they're driven by the inspiration_icons library +
                      // manual uploads only.
                    }
                  : gx,
              ),
            }));
          }
        } catch {
          /* ignore */
        }
        done += 1;
        setFetchAllStatus(`Fetching ${done} / ${games.length}…`);
      }
      // Cross-game inspiration icon reuse pass.
      setState((s) => {
        const norm = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ');
        const iconByName = new Map<string, string>();
        for (const gx of s.games) {
          for (const ins of gx.inspirations) {
            if (ins.iconSrc && ins.name) iconByName.set(norm(ins.name), ins.iconSrc);
          }
          if (gx.iconSrc && gx.title) iconByName.set(norm(gx.title), gx.iconSrc);
        }
        return {
          ...s,
          games: s.games.map((gx) => ({
            ...gx,
            inspirations: gx.inspirations.map((ins) => {
              if (ins.iconSrc || !ins.name) return ins;
              const direct = iconByName.get(norm(ins.name));
              if (direct) return { ...ins, iconSrc: direct };
              const words = norm(ins.name).split(' ').filter((w) => w.length > 2);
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
    // Run once on mount. `state.games` snapshot captured above intentionally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- Debounced auto-save ----------
  const firstRenderRef = useRef(true);
  const saveTimer = useRef<number | null>(null);
  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      return;
    }
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    setSaveStatus('saving');
    saveTimer.current = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, state }),
        });
        setSaveStatus(res.ok ? 'saved' : 'error');
        if (res.ok) {
          window.setTimeout(() => setSaveStatus('idle'), 1500);
        }
      } catch {
        setSaveStatus('error');
      }
    }, 700);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [name, state, projectId]);

  return (
    <div className="flex-1 flex overflow-hidden h-screen">
      {/* Left: Editor */}
      <aside
        className="bg-neutral-950 border-r border-neutral-800 transition-[width] duration-200 ease-out flex-none overflow-hidden"
        style={{ width: leftOpen ? 380 : 0 }}
      >
        <div style={{ width: 380 }} className="h-full">
          <Editor
            projectId={projectId}
            projectName={name}
            onProjectNameChange={setName}
            template={state.template ?? 'promising'}
            brand={state.brand}
            report={state.report}
            games={state.games}
            activeGameId={activeGameId}
            activeSlide={activeSlideData}
            activeSlideIndex={clampedActiveSlide}
            activeSlideOverrides={activeSlideOverrides}
            onBrandChange={setBrand}
            onReportChange={setReport}
            onActiveSlideOverridesChange={setActiveSlideOverrides}
            onGameChange={patchGame}
            onSetActiveGame={selectGame}
            onGamesChange={(games) => setState((s) => ({ ...s, games }))}
          />
        </div>
      </aside>

      {/* Center */}
      <main className="flex-1 flex flex-col overflow-hidden min-w-0">
        <div className="h-12 border-b border-neutral-800 flex items-center px-3 gap-2 bg-neutral-950">
          <Link
            href="/"
            className="text-xs font-bold uppercase tracking-wider px-2 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700"
            title="Back to projects"
          >
            ← Projects
          </Link>
          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            className="text-xs font-bold uppercase tracking-wider px-2 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700"
          >
            {leftOpen ? '⟨ Editor' : 'Editor ⟩'}
          </button>
          <div className="flex-1 flex items-center justify-center gap-3 text-sm text-neutral-400">
            <span className="truncate max-w-[40ch]">
              <span className="text-neutral-300 font-bold">{name}</span>
              <span className="mx-2 text-neutral-700">·</span>
              Slide {clampedActiveSlide + 1} / {slides.length || 1}
            </span>
            {fetchAllStatus ? (
              <span className="text-xs text-emerald-300 bg-emerald-950/60 border border-emerald-900 px-2 py-0.5 rounded-md">
                {fetchAllStatus}
              </span>
            ) : null}
            <SaveBadge status={saveStatus} />
          </div>
          <button
            type="button"
            onClick={() => setShowExport(true)}
            className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-neutral-950"
          >
            Export
          </button>
          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            className="text-xs font-bold uppercase tracking-wider px-2 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700"
          >
            {rightOpen ? 'Slides ⟩' : '⟨ Slides'}
          </button>
        </div>
        <SlidePreview
          brand={state.brand}
          report={state.report}
          games={previewGames}
          titleText={previewTitle}
          reportFontOverrides={activeSlideOverrides?.report}
          gameFontOverridesById={activeSlideOverrides?.games}
          premiumFontOverridesById={activeSlideOverrides?.premium}
          premium={previewPremium}
          premiumTitle={previewPremiumTitle}
          onSelectGame={selectGame}
          activeGameId={activeGameId}
          template={state.template}
        />
      </main>

      {/* Right */}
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
            slideOverrides={state.slideOverrides}
            template={state.template}
          />
        </div>
      </aside>

      {showExport ? (
        <ExportModal
          projectId={projectId}
          slides={slides}
          onClose={() => setShowExport(false)}
        />
      ) : null}
    </div>
  );
}

function SaveBadge({ status }: { status: 'idle' | 'saving' | 'saved' | 'error' }) {
  if (status === 'idle') return null;
  const map = {
    saving: { cls: 'text-neutral-400 bg-neutral-800', text: 'Saving…' },
    saved: { cls: 'text-emerald-300 bg-emerald-950/60 border border-emerald-900', text: '✓ Saved' },
    error: { cls: 'text-red-300 bg-red-950/60 border border-red-900', text: 'Save failed' },
  } as const;
  const m = map[status];
  return <span className={`text-xs px-2 py-0.5 rounded-md ${m.cls}`}>{m.text}</span>;
}
