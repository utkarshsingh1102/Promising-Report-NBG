'use client';

import { useEffect, useRef, useState } from 'react';
import type {
  Brand,
  Game,
  GameFontOverrides,
  Inspiration,
  PremiumFontOverrides,
  Report,
  ReportFontOverrides,
  ScrapeResult,
  SlideOverrides,
  TemplateKind,
  Version,
} from '@/lib/types';
import type { Slide as SlideData } from '@/lib/initial-data';
import { proxyUrl } from '@/lib/img';

type Props = {
  projectId: string;
  projectName: string;
  onProjectNameChange: (name: string) => void;
  template: TemplateKind;
  brand: Brand;
  report: Report;
  games: Game[];
  activeGameId: string;
  /** The slide currently shown in the preview — used to scope font overrides. */
  activeSlide?: SlideData;
  activeSlideIndex: number;
  activeSlideOverrides?: SlideOverrides;
  onBrandChange: (b: Brand) => void;
  onReportChange: (r: Report) => void;
  onActiveSlideOverridesChange: (o: SlideOverrides) => void;
  onGameChange: (id: string, patch: Partial<Game>) => void;
  onSetActiveGame: (id: string) => void;
  onGamesChange: (games: Game[]) => void;
};

type GameFontKey = keyof GameFontOverrides;
type ReportFontKey = keyof ReportFontOverrides;
type PremiumFontKey = keyof PremiumFontOverrides;

const GAME_FONT_DEFAULTS: Record<GameFontKey, number> = {
  title: 36,
  description: 13,
  pillReleaseDate: 13,
  pillPublisher: 13,
  inspirationName: 16,
  versionEntry: 13,
  versionsNote: 14,
};

const GAME_FONT_LABELS: Record<GameFontKey, string> = {
  title: 'Game title',
  description: 'Description',
  pillReleaseDate: 'Release-date pill',
  pillPublisher: 'Publisher pill',
  inspirationName: 'Inspiration name',
  versionEntry: 'Version row',
  versionsNote: 'Versions fallback note',
};

const REPORT_FONT_DEFAULTS: Record<ReportFontKey, number> = {
  reportLabel: 13,
  reportTitle: 30,
  brandName: 18,
  brandTagline: 12,
  categoryTitle: 114,
  categoryMeta: 22,
};

const REPORT_FONT_LABELS: Record<ReportFontKey, string> = {
  reportLabel: 'Header meta (report label)',
  reportTitle: 'Header title',
  brandName: 'Brand name',
  brandTagline: 'Brand tagline',
  categoryTitle: 'Category-slide heading',
  categoryMeta: 'Category-slide meta',
};

const PREMIUM_FONT_DEFAULTS: Record<PremiumFontKey, number> = {
  gameTitle: 24,
  gamePublisher: 18,
  gameDesc: 20,
  statLabel: 18,
  statMonth: 18,
  statValue: 26,
  chartLabel: 18,
  chartValuePill: 32,
  chartMonthLabel: 27,
  chartYTick: 24,
  growthTag: 24,
  growthNote: 22,
};

const PREMIUM_FONT_LABELS: Record<PremiumFontKey, string> = {
  gameTitle: 'Game title',
  gamePublisher: 'Publisher (by ...)',
  gameDesc: 'Description',
  statLabel: 'Stat header (IAP / Downloads)',
  statMonth: 'Stat month',
  statValue: 'Stat value',
  chartLabel: 'Chart header pill',
  chartValuePill: 'Chart value label',
  chartMonthLabel: 'Chart X-axis month',
  chartYTick: 'Chart Y-axis tick',
  growthTag: '"Growth Rate:" tag',
  growthNote: 'Growth note',
};

type AssetKind = 'icon' | 'screenshot' | 'inspiration' | 'docx' | 'other';

async function uploadAsset(
  projectId: string,
  file: File,
  meta: { kind: AssetKind; gameId?: string; inspirationIndex?: number },
): Promise<string> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('kind', meta.kind);
  if (meta.gameId != null) fd.append('gameId', meta.gameId);
  if (meta.inspirationIndex != null) fd.append('inspirationIndex', String(meta.inspirationIndex));
  const res = await fetch(`/api/projects/${projectId}/assets`, {
    method: 'POST',
    body: fd,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  const data = (await res.json()) as { asset: { id: string }; url: string };
  return data.url;
}

function makeGameId(title: string, index: number) {
  const slug = (title || 'game').replace(/\W+/g, '-').toLowerCase();
  return `g-${index}-${slug}-${Math.random().toString(36).slice(2, 7)}`;
}

const ACCENT_CYCLE: NonNullable<Game['accent']>[] = ['amber', 'sand', 'mint', 'sky', 'rose'];

export function Editor({
  projectId,
  projectName,
  onProjectNameChange,
  template,
  brand,
  report,
  games,
  activeGameId,
  activeSlide,
  activeSlideIndex,
  activeSlideOverrides,
  onBrandChange,
  onReportChange,
  onActiveSlideOverridesChange,
  onGameChange,
  onSetActiveGame,
  onGamesChange,
}: Props) {
  const game = games.find((g) => g.id === activeGameId) ?? games[0];
  const [showAppend, setShowAppend] = useState(false);
  const [resolveStatus, setResolveStatus] = useState<string | null>(null);

  // Walk every game's inspirations, fire the resolver for each one missing
  // an icon, then patch results back into project state. The endpoint is
  // sequential server-side (rate-limited iTunes), so we await it as a
  // single call rather than fanning out per-name from the client.
  async function resolveAllMissingInspirations() {
    const missing: string[] = [];
    const seen = new Set<string>();
    for (const g of games) {
      for (const ins of g.inspirations ?? []) {
        if (ins.iconSrc) continue;
        const n = (ins.name ?? '').trim();
        if (!n) continue;
        const k = n.toLowerCase().replace(/\s+/g, ' ');
        if (seen.has(k)) continue;
        seen.add(k);
        missing.push(n);
      }
    }
    if (missing.length === 0) {
      setResolveStatus('Nothing missing.');
      window.setTimeout(() => setResolveStatus(null), 2000);
      return;
    }
    setResolveStatus(`Resolving ${missing.length}…`);
    try {
      const res = await fetch('/api/resolve-icon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ names: missing, skipPlaceholder: true }),
      });
      if (!res.ok) {
        setResolveStatus('Failed.');
        return;
      }
      const data = (await res.json()) as {
        results: Array<{ name: string; url: string | null; ok: boolean }>;
      };
      const urlByNorm = new Map<string, string>();
      for (const r of data.results) {
        if (r.ok && r.url) {
          urlByNorm.set(r.name.toLowerCase().replace(/\s+/g, ' '), r.url);
        }
      }
      const next = games.map((g) => ({
        ...g,
        inspirations: (g.inspirations ?? []).map((ins) => {
          if (ins.iconSrc || !ins.name) return ins;
          const url = urlByNorm.get(ins.name.toLowerCase().replace(/\s+/g, ' '));
          return url ? { ...ins, iconSrc: url } : ins;
        }),
      }));
      onGamesChange(next);
      const filled = data.results.filter((r) => r.ok).length;
      setResolveStatus(`Filled ${filled} / ${missing.length}.`);
      window.setTimeout(() => setResolveStatus(null), 4000);
    } catch {
      setResolveStatus('Failed.');
    }
  }

  // Scroll the active game's basics section into view when activeGameId
  // changes — typically because the user clicked a card in the slide
  // preview and now wants to see that game's settings without manual
  // scrolling. Skipped on first mount.
  const gameBasicsRef = useRef<HTMLDivElement>(null);
  const isFirstActiveSync = useRef(true);
  useEffect(() => {
    if (isFirstActiveSync.current) {
      isFirstActiveSync.current = false;
      return;
    }
    gameBasicsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [activeGameId]);

  function appendParsedGames(parsed: Game[]) {
    if (parsed.length === 0) return;
    const startIndex = games.length;
    const renumbered = parsed.map((g, i) => ({
      ...g,
      index: startIndex + i + 1,
      accent: g.accent ?? ACCENT_CYCLE[(startIndex + i) % ACCENT_CYCLE.length],
    }));
    const merged = [...games, ...renumbered];
    onGamesChange(merged);
    if (renumbered[0]) onSetActiveGame(renumbered[0].id);
  }

  function addGame() {
    const nextIndex = (games[games.length - 1]?.index ?? 0) + 1;
    const newGame: Game = {
      id: makeGameId('new-game', nextIndex),
      index: nextIndex,
      title: 'New game',
      publisher: '',
      description: '',
      inspirations: [],
      appMagicLink: '',
      versions: [],
      accent: ACCENT_CYCLE[(nextIndex - 1) % ACCENT_CYCLE.length],
    };
    onGamesChange([...games, newGame]);
    onSetActiveGame(newGame.id);
  }

  function removeGame(id: string) {
    if (!confirm('Remove this game from the report?')) return;
    const remaining = games.filter((g) => g.id !== id);
    // Renumber so slide pagination stays clean.
    const renumbered = remaining.map((g, i) => ({ ...g, index: i + 1 }));
    onGamesChange(renumbered);
    if (activeGameId === id && renumbered[0]) onSetActiveGame(renumbered[0].id);
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-neutral-800 flex-none">
        <h2 className="text-sm font-bold tracking-wider uppercase text-neutral-400">Editor</h2>
      </div>
      <div className="flex-1 overflow-y-auto">
        <Section title="Project">
          <Field
            label="Project name"
            value={projectName}
            onChange={onProjectNameChange}
          />
        </Section>

        <Section title="Report">
          <Field label="Brand name" value={brand.name} onChange={(v) => onBrandChange({ ...brand, name: v })} />
          <Field label="Monogram" value={brand.monogram} onChange={(v) => onBrandChange({ ...brand, monogram: v })} maxLength={2} />
          <Field label="Tagline" value={brand.tagline} onChange={(v) => onBrandChange({ ...brand, tagline: v })} />
          <Field label="Report label" value={report.label} onChange={(v) => onReportChange({ ...report, label: v })} />
          <Field label="Report title" value={report.title} onChange={(v) => onReportChange({ ...report, title: v })} />
        </Section>

        <SlideFontSection
          slide={activeSlide}
          slideIndex={activeSlideIndex}
          overrides={activeSlideOverrides}
          onChange={onActiveSlideOverridesChange}
        />

        <Section title="Games">
          <div className="flex flex-wrap gap-2">
            {games.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onSetActiveGame(g.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider ${
                  g.id === activeGameId
                    ? 'bg-amber-400 text-neutral-950'
                    : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
                }`}
              >
                #{g.index} {g.title.slice(0, 16)}
              </button>
            ))}
            <button
              type="button"
              onClick={addGame}
              className="px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider bg-emerald-500 hover:bg-emerald-400 text-neutral-950"
            >
              + Add
            </button>
            <button
              type="button"
              onClick={() => setShowAppend(true)}
              className="px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider bg-sky-500 hover:bg-sky-400 text-neutral-950"
              title="Paste content and parse it into new game slides"
            >
              + Append content
            </button>
          </div>
          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              onClick={resolveAllMissingInspirations}
              className="px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider bg-emerald-500 hover:bg-emerald-400 text-neutral-950"
              title="Try iTunes / Play Store / DALL-E for every inspiration that's still missing an icon"
            >
              Resolve missing icons
            </button>
            {resolveStatus ? (
              <span className="text-xs text-neutral-300">{resolveStatus}</span>
            ) : null}
          </div>
        </Section>

        {game ? (
          <div ref={gameBasicsRef}>
            <Section title={`Game #${game.index} — basics`}>
              <Field label="Title" value={game.title} onChange={(v) => onGameChange(game.id, { title: v })} />
              <Field label="Publisher" value={game.publisher} onChange={(v) => onGameChange(game.id, { publisher: v })} />
              <Field label="Release date" value={game.releaseDate ?? ''} onChange={(v) => onGameChange(game.id, { releaseDate: v })} placeholder="Jan 06, 2026" />
              <Field label="AppMagic link" value={game.appMagicLink} onChange={(v) => onGameChange(game.id, { appMagicLink: v })} />
              <RefreshFromAppMagic game={game} onPatch={(patch) => onGameChange(game.id, patch)} />
              <TextArea label="Description" value={game.description} onChange={(v) => onGameChange(game.id, { description: v })} />
              <Select
                label="Card accent"
                value={game.accent ?? 'amber'}
                options={['amber', 'sand', 'mint', 'sky', 'rose']}
                onChange={(v) => onGameChange(game.id, { accent: v as Game['accent'] })}
              />
              <button
                type="button"
                onClick={() => removeGame(game.id)}
                className="self-start text-xs text-red-400 hover:underline mt-1"
              >
                Remove this game
              </button>
            </Section>

            <Section title="Icon">
              <ImageField
                current={game.iconSrc}
                projectId={projectId}
                uploadMeta={{ kind: 'icon', gameId: game.id }}
                onSet={(src) => onGameChange(game.id, { iconSrc: src })}
              />
            </Section>

            <Section title="Screenshot">
              <ImageField
                current={game.screenshotSrc}
                projectId={projectId}
                uploadMeta={{ kind: 'screenshot', gameId: game.id }}
                onSet={(src) => onGameChange(game.id, { screenshotSrc: src })}
              />
            </Section>

            <Section title="Inspirations">
              <InspirationEditor
                projectId={projectId}
                gameId={game.id}
                values={game.inspirations}
                onChange={(v) => onGameChange(game.id, { inspirations: v })}
              />
            </Section>

            <Section title="Version history">
              <VersionEditor
                versions={game.versions}
                onChange={(v) => onGameChange(game.id, { versions: v })}
              />
            </Section>
          </div>
        ) : (
          <div className="px-4 py-6 text-sm text-neutral-500">
            No games yet. Click <strong>+ Add</strong> above to start.
          </div>
        )}
      </div>
      {showAppend ? (
        <AppendContentModal
          template={template}
          onClose={() => setShowAppend(false)}
          onAppend={(parsed) => {
            appendParsedGames(parsed);
            setShowAppend(false);
          }}
        />
      ) : null}
    </div>
  );
}

function AppendContentModal({
  template,
  onClose,
  onAppend,
}: {
  template: TemplateKind;
  onClose: () => void;
  onAppend: (games: Game[]) => void;
}) {
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    const trimmed = content.trim();
    if (!trimmed) {
      setErr('Paste some content first.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch('/api/parse-content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: trimmed, template }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { games: Game[] };
      if (!data.games || data.games.length === 0) {
        throw new Error('No games found in pasted content. Check the format.');
      }
      onAppend(data.games);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'parse failed');
    } finally {
      setBusy(false);
    }
  }

  const placeholder =
    template === 'market'
      ? 'PART 1: PUZZLE GAME TRENDS\n\nTrend 1: ...\n<game title>\n<description>\n<appmagic url>\nIAPs: Jan $125k → Feb $230k → Mar $460k\nDownloads: Jan 181k → Feb 200k → Mar 250k\nGrowth Rate: 100% revenue increase'
      : 'CATEGORY 1: NAME\n\n1) Game title\nPublisher: ...\nInspirations: A + B + C\nDescription: ...\nAppMagic Link: https://...\nUpdate History:\nVersion 1.0.0 - Jan 06, 2026: note';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col gap-3 p-5 max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black uppercase tracking-wider">Append content</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-neutral-400 hover:text-neutral-100"
          >
            ✕
          </button>
        </div>
        <p className="text-xs text-neutral-400">
          Paste content in the same format as the source .docx. Parsed games will be added to the end
          of this project.
        </p>
        <textarea
          autoFocus
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={placeholder}
          rows={14}
          className="bg-neutral-950 border border-neutral-700 rounded-md px-3 py-2 text-xs font-mono text-neutral-100 focus:outline-none focus:border-amber-400 resize-y flex-1 min-h-[200px]"
        />
        {err ? <p className="text-xs text-red-400">{err}</p> : null}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="text-xs font-bold uppercase tracking-wider px-3 py-2 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-200 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="text-xs font-bold uppercase tracking-wider px-3 py-2 rounded-md bg-amber-400 hover:bg-amber-300 text-neutral-950 disabled:opacity-50"
          >
            {busy ? 'Parsing…' : 'Parse & Append'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ------------- Local UI components -------------

function RefreshFromAppMagic({
  game,
  onPatch,
}: {
  game: Game;
  onPatch: (patch: Partial<Game>) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const disabled = busy || !game.appMagicLink.trim();

  async function refresh() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch('/api/scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: game.appMagicLink, force: true }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as ScrapeResult;
      const scrapedInsIcons = (data.inspirations ?? [])
        .map((x) => x.icon)
        .filter((x): x is string => !!x);
      onPatch({
        iconSrc: data.icon ?? game.iconSrc,
        screenshotSrc: data.screenshots[0] ?? game.screenshotSrc,
        releaseDate: data.releaseDate ?? game.releaseDate,
        inspirations: game.inspirations.map((ins, i) => ({
          ...ins,
          iconSrc: scrapedInsIcons[i] ?? ins.iconSrc,
        })),
      });
      setMsg('Refreshed.');
      window.setTimeout(() => setMsg(null), 2500);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'refresh failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2 -mt-1">
      <button
        type="button"
        onClick={refresh}
        disabled={disabled}
        className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-sky-500 hover:bg-sky-400 text-neutral-950 disabled:opacity-40 disabled:cursor-not-allowed"
        title={
          game.appMagicLink.trim()
            ? 'Re-fetch icon, screenshot, release date, and inspiration icons'
            : 'Set an AppMagic link first'
        }
      >
        {busy ? 'Refreshing…' : '↻ Refresh from AppMagic'}
      </button>
      {msg ? <span className="text-[11px] text-emerald-400">{msg}</span> : null}
      {err ? <span className="text-[11px] text-red-400">{err}</span> : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-neutral-800 px-4 py-4">
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-3">{title}</h3>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] uppercase tracking-wider text-neutral-400">{label}</span>
      <input
        type="text"
        className="bg-neutral-900 border border-neutral-700 rounded-md px-2 py-1.5 text-sm text-neutral-100 focus:outline-none focus:border-amber-400"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
      />
    </label>
  );
}

function TextArea({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] uppercase tracking-wider text-neutral-400">{label}</span>
      <textarea
        className="bg-neutral-900 border border-neutral-700 rounded-md px-2 py-1.5 text-sm text-neutral-100 focus:outline-none focus:border-amber-400 resize-y min-h-[80px]"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] uppercase tracking-wider text-neutral-400">{label}</span>
      <select
        className="bg-neutral-900 border border-neutral-700 rounded-md px-2 py-1.5 text-sm text-neutral-100 focus:outline-none focus:border-amber-400"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

function ImageField({
  current,
  projectId,
  uploadMeta,
  onSet,
}: {
  current?: string;
  projectId: string;
  uploadMeta: { kind: AssetKind; gameId?: string; inspirationIndex?: number };
  onSet: (src: string) => void;
}) {
  const [urlInput, setUrlInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2">
      {current ? (
        <div className="flex items-center gap-3">
          <img src={proxyUrl(current)} alt="" referrerPolicy="no-referrer" className="w-16 h-16 object-cover rounded-md border border-neutral-700" />
          <button type="button" onClick={() => onSet('')} className="text-xs text-red-400 hover:underline">
            Clear
          </button>
        </div>
      ) : null}
      <input
        type="file"
        accept="image/*"
        disabled={busy}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.currentTarget.value = '';
          if (!f) return;
          setBusy(true);
          setErr(null);
          try {
            const url = await uploadAsset(projectId, f, uploadMeta);
            onSet(url);
          } catch (ex) {
            setErr(ex instanceof Error ? ex.message : 'upload failed');
          } finally {
            setBusy(false);
          }
        }}
        className="text-xs text-neutral-400 file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:bg-neutral-800 file:text-neutral-200 file:text-xs"
      />
      <div className="flex gap-2">
        <input
          type="text"
          className="flex-1 bg-neutral-900 border border-neutral-700 rounded-md px-2 py-1 text-xs text-neutral-100 focus:outline-none focus:border-amber-400"
          placeholder="…or paste image URL"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
        />
        <button
          type="button"
          onClick={() => {
            if (urlInput.trim()) {
              onSet(urlInput.trim());
              setUrlInput('');
            }
          }}
          className="text-xs bg-neutral-800 hover:bg-neutral-700 rounded-md px-2 py-1"
        >
          Set
        </button>
      </div>
      {busy ? <p className="text-xs text-neutral-400">Uploading…</p> : null}
      {err ? <p className="text-xs text-red-400">{err}</p> : null}
    </div>
  );
}

function InspirationEditor({
  projectId,
  gameId,
  values,
  onChange,
}: {
  projectId: string;
  gameId: string;
  values: Inspiration[];
  onChange: (v: Inspiration[]) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {values.map((ins, i) => (
        <div key={i} className="flex gap-2 items-start bg-neutral-900 border border-neutral-800 rounded-md p-2">
          {ins.iconSrc ? (
            <img src={proxyUrl(ins.iconSrc)} alt="" referrerPolicy="no-referrer" className="w-10 h-10 rounded-md object-cover flex-none" />
          ) : (
            <div className="w-10 h-10 rounded-md bg-neutral-800 flex items-center justify-center text-[9px] text-neutral-500 flex-none">
              icon
            </div>
          )}
          <div className="flex-1 flex flex-col gap-1.5">
            <input
              type="text"
              className="w-full bg-neutral-950 border border-neutral-700 rounded-md px-2 py-1 text-sm text-neutral-100 focus:outline-none focus:border-amber-400"
              value={ins.name}
              onChange={(e) => {
                const next = [...values];
                next[i] = { ...ins, name: e.target.value };
                onChange(next);
              }}
              placeholder="Inspiration name"
            />
            <div className="flex gap-1.5 items-center">
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.currentTarget.value = '';
                  if (!f) return;
                  try {
                    const url = await uploadAsset(projectId, f, {
                      kind: 'inspiration',
                      gameId,
                      inspirationIndex: i,
                    });
                    const next = [...values];
                    next[i] = { ...ins, iconSrc: url };
                    onChange(next);
                  } catch {
                    /* inline error */
                  }
                }}
                className="text-[10px] text-neutral-400 file:mr-1 file:py-0.5 file:px-1.5 file:rounded file:border-0 file:bg-neutral-800 file:text-neutral-200 file:text-[10px] min-w-0 flex-1"
              />
              <button
                type="button"
                disabled={!ins.name?.trim()}
                onClick={async () => {
                  try {
                    const res = await fetch('/api/resolve-icon', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        name: ins.name,
                        // Skip the SVG fallback so the user only gets a
                        // real icon — they can upload manually if every
                        // source missed.
                        skipPlaceholder: true,
                      }),
                    });
                    if (!res.ok) return;
                    const data = (await res.json()) as { url: string | null };
                    if (!data.url) return;
                    const next = [...values];
                    next[i] = { ...ins, iconSrc: data.url };
                    onChange(next);
                  } catch {
                    /* inline error */
                  }
                }}
                className="text-[10px] text-emerald-400 hover:underline disabled:text-neutral-600 disabled:no-underline"
                title="Auto-resolve from iTunes / Play Store"
              >
                fetch
              </button>
              {ins.iconSrc ? (
                <button
                  type="button"
                  onClick={() => {
                    const next = [...values];
                    next[i] = { ...ins, iconSrc: undefined };
                    onChange(next);
                  }}
                  className="text-[10px] text-red-400 hover:underline"
                >
                  clear
                </button>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChange(values.filter((_, j) => j !== i))}
            className="text-xs text-red-400 hover:underline px-1"
          >
            ✕
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...values, { name: '' }])}
        className="text-xs bg-neutral-800 hover:bg-neutral-700 rounded-md px-2 py-1 self-start"
      >
        + Add inspiration
      </button>
    </div>
  );
}

function VersionEditor({
  versions,
  onChange,
}: {
  versions: Version[];
  onChange: (v: Version[]) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {versions.map((v, i) => (
        <div key={i} className="bg-neutral-900 rounded-md p-2 flex flex-col gap-1.5 border border-neutral-800">
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="1.2.0"
              className="w-24 bg-neutral-950 border border-neutral-700 rounded-md px-2 py-1 text-xs focus:outline-none focus:border-amber-400"
              value={v.version}
              onChange={(e) => {
                const next = [...versions];
                next[i] = { ...v, version: e.target.value };
                onChange(next);
              }}
            />
            <input
              type="text"
              placeholder="Jan 06, 2026"
              className="flex-1 bg-neutral-950 border border-neutral-700 rounded-md px-2 py-1 text-xs focus:outline-none focus:border-amber-400"
              value={v.date}
              onChange={(e) => {
                const next = [...versions];
                next[i] = { ...v, date: e.target.value };
                onChange(next);
              }}
            />
            <select
              className="bg-neutral-950 border border-neutral-700 rounded-md px-1 py-1 text-xs"
              value={v.color ?? 'orange'}
              onChange={(e) => {
                const next = [...versions];
                next[i] = { ...v, color: e.target.value as Version['color'] };
                onChange(next);
              }}
            >
              {['green', 'orange', 'red', 'violet', 'blue'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onChange(versions.filter((_, j) => j !== i))}
              className="text-xs text-red-400 hover:underline px-1"
            >
              ✕
            </button>
          </div>
          <input
            type="text"
            placeholder="Release note"
            className="bg-neutral-950 border border-neutral-700 rounded-md px-2 py-1 text-xs focus:outline-none focus:border-amber-400"
            value={v.note}
            onChange={(e) => {
              const next = [...versions];
              next[i] = { ...v, note: e.target.value };
              onChange(next);
            }}
          />
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...versions, { version: '', date: '', note: 'No release description', color: 'orange' }])}
        className="text-xs bg-neutral-800 hover:bg-neutral-700 rounded-md px-2 py-1 self-start"
      >
        + Add version
      </button>
    </div>
  );
}

function FontOverrideGrid<K extends string>({
  keys,
  labels,
  defaults,
  values,
  onChange,
}: {
  keys: K[];
  labels: Record<K, string>;
  defaults: Record<K, number>;
  values: Partial<Record<K, number>>;
  onChange: (patch: Partial<Record<K, number | undefined>>) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {keys.map((k) => {
        const current = values[k];
        const placeholder = defaults[k];
        return (
          <div
            key={k}
            className="flex items-center gap-2 bg-neutral-900 border border-neutral-800 rounded-md px-2 py-1.5"
          >
            <span className="flex-1 text-[11px] text-neutral-300 truncate">{labels[k]}</span>
            <input
              type="number"
              min={6}
              max={400}
              step={1}
              className="w-16 bg-neutral-950 border border-neutral-700 rounded-md px-1.5 py-1 text-xs text-neutral-100 focus:outline-none focus:border-amber-400"
              placeholder={String(placeholder)}
              value={typeof current === 'number' ? current : ''}
              onChange={(e) => {
                const v = e.target.value.trim();
                if (!v) {
                  const patch = { [k]: undefined } as Partial<Record<K, number | undefined>>;
                  onChange(patch);
                  return;
                }
                const n = Number(v);
                if (!Number.isFinite(n)) return;
                const patch = { [k]: n } as Partial<Record<K, number | undefined>>;
                onChange(patch);
              }}
            />
            {typeof current === 'number' ? (
              <button
                type="button"
                onClick={() => onChange({ [k]: undefined } as Partial<Record<K, number | undefined>>)}
                className="text-[10px] text-neutral-500 hover:text-red-400"
                title="Reset to default"
              >
                ↺
              </button>
            ) : (
              <span className="text-[10px] text-neutral-600 w-3">·</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Font-size controls scoped to the currently-active slide. Any edit here
 * only affects that one slide — other slides keep their own settings.
 */
function SlideFontSection({
  slide,
  slideIndex,
  overrides,
  onChange,
}: {
  slide?: SlideData;
  slideIndex: number;
  overrides?: SlideOverrides;
  onChange: (next: SlideOverrides) => void;
}) {
  if (!slide) return null;
  const isTitle = slide.kind === 'title';
  const isMarket = slide.kind === 'market';

  // Which report-level keys are relevant on this slide?
  const reportKeys: ReportFontKey[] = isTitle
    ? ['categoryMeta', 'categoryTitle', 'brandName']
    : ['reportLabel', 'reportTitle', 'brandName', 'brandTagline'];

  const title = isTitle
    ? `Slide ${slideIndex + 1} · text sizes (this slide only)`
    : `Slide ${slideIndex + 1} · text sizes (this slide only)`;

  return (
    <Section title={title}>
      <p className="text-[10px] text-neutral-500 -mt-2 mb-1">
        Blank = default. Edits here apply to this slide only.
      </p>
      {!isMarket ? (
        <FontOverrideGrid<ReportFontKey>
          keys={reportKeys}
          labels={REPORT_FONT_LABELS}
          defaults={REPORT_FONT_DEFAULTS}
          values={overrides?.report ?? {}}
          onChange={(patch) => {
            const mergedReport = cleanNumbers({ ...(overrides?.report ?? {}), ...patch });
            onChange({ ...(overrides ?? {}), report: mergedReport });
          }}
        />
      ) : null}

      {!isTitle && slide.kind === 'games'
        ? slide.games.map((g) => (
            <div key={g.id} className="mt-3 flex flex-col gap-2">
              <div className="text-[10px] uppercase tracking-wider text-amber-300">
                Game on this slide · #{g.index} {g.title}
              </div>
              <FontOverrideGrid<GameFontKey>
                keys={Object.keys(GAME_FONT_LABELS) as GameFontKey[]}
                labels={GAME_FONT_LABELS}
                defaults={GAME_FONT_DEFAULTS}
                values={overrides?.games?.[g.id] ?? {}}
                onChange={(patch) => {
                  const perGame = cleanNumbers({
                    ...(overrides?.games?.[g.id] ?? {}),
                    ...patch,
                  });
                  onChange({
                    ...(overrides ?? {}),
                    games: {
                      ...(overrides?.games ?? {}),
                      [g.id]: perGame,
                    },
                  });
                }}
              />
            </div>
          ))
        : null}

      {isMarket && slide.kind === 'market'
        ? slide.games.map((g) => (
            <div key={g.id} className="mt-3 flex flex-col gap-2">
              <div className="text-[10px] uppercase tracking-wider text-amber-300">
                Premium · #{g.index} {g.title}
              </div>
              <FontOverrideGrid<PremiumFontKey>
                keys={Object.keys(PREMIUM_FONT_LABELS) as PremiumFontKey[]}
                labels={PREMIUM_FONT_LABELS}
                defaults={PREMIUM_FONT_DEFAULTS}
                values={overrides?.premium?.[g.id] ?? {}}
                onChange={(patch) => {
                  const perGame = cleanNumbers({
                    ...(overrides?.premium?.[g.id] ?? {}),
                    ...patch,
                  });
                  onChange({
                    ...(overrides ?? {}),
                    premium: {
                      ...(overrides?.premium ?? {}),
                      [g.id]: perGame,
                    },
                  });
                }}
              />
            </div>
          ))
        : null}
    </Section>
  );
}

/** Drops keys whose value is undefined so we don't keep stale entries. */
function cleanNumbers<K extends string>(
  obj: Partial<Record<K, number | undefined>>,
): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  for (const k in obj) {
    const v = obj[k];
    if (typeof v === 'number' && v > 0) out[k] = v;
  }
  return out;
}
