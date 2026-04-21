'use client';

import { useState } from 'react';
import type { Brand, Game, Inspiration, Report, Version } from '@/lib/types';

type Props = {
  brand: Brand;
  report: Report;
  games: Game[];
  activeGameId: string;
  onBrandChange: (b: Brand) => void;
  onReportChange: (r: Report) => void;
  onGameChange: (id: string, patch: Partial<Game>) => void;
  onSetActiveGame: (id: string) => void;
};

async function fileToDataUrl(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(f);
  });
}

export function Editor({
  brand,
  report,
  games,
  activeGameId,
  onBrandChange,
  onReportChange,
  onGameChange,
  onSetActiveGame,
}: Props) {
  const game = games.find((g) => g.id === activeGameId) ?? games[0];

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-neutral-800 flex-none">
        <h2 className="text-sm font-bold tracking-wider uppercase text-neutral-400">Editor</h2>
      </div>
      <div className="flex-1 overflow-y-auto">
        {/* Brand + report */}
        <Section title="Report">
          <Field label="Brand name" value={brand.name} onChange={(v) => onBrandChange({ ...brand, name: v })} />
          <Field label="Monogram" value={brand.monogram} onChange={(v) => onBrandChange({ ...brand, monogram: v })} maxLength={2} />
          <Field label="Tagline" value={brand.tagline} onChange={(v) => onBrandChange({ ...brand, tagline: v })} />
          <Field label="Report label" value={report.label} onChange={(v) => onReportChange({ ...report, label: v })} />
          <Field label="Report title" value={report.title} onChange={(v) => onReportChange({ ...report, title: v })} />
        </Section>

        <Section title="Game selector">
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
            </Section>

            <Section title="Icon">
              <ImageField
                current={game.iconSrc}
                onSet={(src) => onGameChange(game.id, { iconSrc: src })}
              />
            </Section>

            <Section title="Screenshot">
              <ImageField
                current={game.screenshotSrc}
                onSet={(src) => onGameChange(game.id, { screenshotSrc: src })}
              />
            </Section>

            <Section title="Inspirations">
              <InspirationEditor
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
        ) : null}
      </div>
    </div>
  );

  // --- Local helpers kept inline to reduce file count ---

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

  function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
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

  function ImageField({ current, onSet }: { current?: string; onSet: (src: string) => void }) {
    const [urlInput, setUrlInput] = useState('');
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
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) onSet(await fileToDataUrl(f));
            e.currentTarget.value = '';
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
      </div>
    );
  }

  function InspirationEditor({
    values,
    onChange,
  }: {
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
                    if (f) {
                      const src = await fileToDataUrl(f);
                      const next = [...values];
                      next[i] = { ...ins, iconSrc: src };
                      onChange(next);
                    }
                    e.currentTarget.value = '';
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
}
