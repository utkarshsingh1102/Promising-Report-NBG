'use client';

import { useState } from 'react';
import type {
  Brand,
  Game,
  GameFontOverrides,
  Inspiration,
  Report,
  ReportFontOverrides,
  SlideOverrides,
  Version,
} from '@/lib/types';
import type { Slide as SlideData } from '@/lib/initial-data';

type Props = {
  projectId: string;
  projectName: string;
  onProjectNameChange: (name: string) => void;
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
  categoryTitle: 140,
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
          </div>
        </Section>

        {game ? (
          <>
            <Section title={`Game #${game.index} — basics`}>
              <Field label="Title" value={game.title} onChange={(v) => onGameChange(game.id, { title: v })} />
              <Field label="Publisher" value={game.publisher} onChange={(v) => onGameChange(game.id, { publisher: v })} />
              <Field label="Release date" value={game.releaseDate ?? ''} onChange={(v) => onGameChange(game.id, { releaseDate: v })} placeholder="Jan 06, 2026" />
              <Field label="AppMagic link" value={game.appMagicLink} onChange={(v) => onGameChange(game.id, { appMagicLink: v })} />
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
          </>
        ) : (
          <div className="px-4 py-6 text-sm text-neutral-500">
            No games yet. Click <strong>+ Add</strong> above to start.
          </div>
        )}
      </div>
    </div>
  );
}

// ------------- Local UI components -------------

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
          <img src={current} alt="" className="w-16 h-16 object-cover rounded-md border border-neutral-700" />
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
            <img src={ins.iconSrc} alt="" className="w-10 h-10 rounded-md object-cover flex-none" />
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
