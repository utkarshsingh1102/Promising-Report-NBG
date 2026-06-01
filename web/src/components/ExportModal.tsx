'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Slide as SlideData } from '@/lib/initial-data';
import type { Game } from '@/lib/types';

type Props = {
  projectId: string;
  slides: SlideData[];
  onClose: () => void;
};

type Format = 'png' | 'pdf';

type JobStatus = {
  status: 'running' | 'done' | 'error';
  total: number;
  built: number;
  currentLabel: string;
  error?: string;
  filename?: string;
};

export function ExportModal({ projectId, slides, onClose }: Props) {
  const [format, setFormat] = useState<Format>('pdf');
  const [all, setAll] = useState(true);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(slides.map((_, i) => i)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<JobStatus | null>(null);

  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    setSelected(all ? new Set(slides.map((_, i) => i)) : new Set());
  }, [all, slides]);

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearTimeout(pollRef.current);
    };
  }, []);

  const indexes = useMemo(() => Array.from(selected).sort((a, b) => a - b), [selected]);

  function toggle(i: number) {
    if (all) setAll(false);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }

  async function handleExport() {
    setBusy(true);
    setError(null);
    setJob(null);
    try {
      // Start the job.
      const startRes = await fetch(`/api/projects/${projectId}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format, slides: all ? 'all' : indexes }),
      });
      if (!startRes.ok) {
        const err = await startRes.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${startRes.status}`);
      }
      const { jobId, total } = (await startRes.json()) as { jobId: string; total: number };
      setJob({ status: 'running', total, built: 0, currentLabel: '' });

      // Poll for status.
      const done = await new Promise<JobStatus>((resolve, reject) => {
        const tick = async () => {
          try {
            const res = await fetch(`/api/projects/${projectId}/export/jobs/${jobId}`, {
              cache: 'no-store',
            });
            if (!res.ok) throw new Error(`status HTTP ${res.status}`);
            const data = (await res.json()) as JobStatus;
            setJob(data);
            if (data.status === 'done') resolve(data);
            else if (data.status === 'error') reject(new Error(data.error || 'export failed'));
            else pollRef.current = window.setTimeout(tick, 400);
          } catch (e) {
            reject(e);
          }
        };
        tick();
      });

      // Download.
      const fileRes = await fetch(`/api/projects/${projectId}/export/jobs/${jobId}/file`);
      if (!fileRes.ok) {
        const err = await fileRes.json().catch(() => ({}));
        throw new Error(err.error || `file HTTP ${fileRes.status}`);
      }
      const blob = await fileRes.blob();
      const filename = done.filename || `report.${format === 'pdf' ? 'pdf' : 'zip'}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setJob((j) => (j ? { ...j, currentLabel: `Saved ${filename}` } : j));
      window.setTimeout(onClose, 1200);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'export failed');
    } finally {
      setBusy(false);
    }
  }

  const progressPct =
    job && job.total > 0 ? Math.round((job.built / job.total) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur flex items-center justify-center p-6">
      <div className="w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-xl flex flex-col max-h-[85vh]">
        <header className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between">
          <h2 className="text-lg font-black">Export report</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-neutral-100 text-xl leading-none"
            aria-label="Close"
          >
            ✕
          </button>
        </header>

        <div className="p-5 overflow-y-auto flex flex-col gap-5">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-neutral-500 mb-2">Format</p>
            <div className="flex gap-2">
              <FormatPill value="pdf" current={format} onSelect={setFormat} label="PDF (single file)" disabled={busy} />
              <FormatPill value="png" current={format} onSelect={setFormat} label="PNG (zip if >1)" disabled={busy} />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-2 text-sm text-neutral-200 mb-3">
              <input
                type="checkbox"
                checked={all}
                onChange={(e) => setAll(e.target.checked)}
                disabled={busy}
                className="accent-amber-400"
              />
              <span>
                Export <strong>all slides</strong> ({slides.length})
              </span>
            </label>
            {!all ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-72 overflow-y-auto border border-neutral-800 rounded-md p-2 bg-neutral-950">
                {slides.map((s, i) => {
                  const label =
                    s.kind === 'title'
                      ? `Title · ${s.categoryName}`
                      : s.kind === 'market-title'
                        ? `${s.variant === 'part' ? 'Part' : 'Trend'} · ${s.title}`
                        : s.games.map((g: Game) => `#${g.index} ${g.title}`).join(' · ');
                  return (
                    <label
                      key={i}
                      className="flex items-start gap-2 text-xs text-neutral-200 p-1.5 rounded hover:bg-neutral-900 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selected.has(i)}
                        onChange={() => toggle(i)}
                        disabled={busy}
                        className="accent-amber-400 mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="text-neutral-500">Slide {i + 1}</span>{' '}
                        <span className="text-neutral-200">{label}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : null}
          </div>

          {job ? (
            <div className="flex flex-col gap-1.5 border border-emerald-900 bg-emerald-950/40 rounded-md px-3 py-2.5">
              <div className="flex justify-between items-baseline text-xs">
                <span className="text-emerald-200 truncate pr-2">
                  {job.status === 'done'
                    ? `Done — ${job.total} slide${job.total === 1 ? '' : 's'}`
                    : job.currentLabel
                      ? `Rendering: ${job.currentLabel}`
                      : 'Starting…'}
                </span>
                <span className="text-emerald-300 font-bold flex-none">
                  {job.built} / {job.total}
                  <span className="text-emerald-500 ml-2">{progressPct}%</span>
                </span>
              </div>
              <div className="h-1.5 bg-emerald-950 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-[width] duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          ) : null}

          {error ? (
            <p className="text-xs text-red-300 bg-red-950/60 border border-red-900 rounded-md px-3 py-2">
              {error}
            </p>
          ) : null}
        </div>

        <footer className="px-5 py-4 border-t border-neutral-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="text-sm font-bold uppercase tracking-wider px-3 py-2 rounded-md bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={busy || (!all && indexes.length === 0)}
            className="text-sm font-bold uppercase tracking-wider px-4 py-2 rounded-md bg-amber-400 hover:bg-amber-300 disabled:bg-neutral-700 disabled:text-neutral-500 text-neutral-950"
          >
            {busy ? 'Exporting…' : `Export ${all ? 'all' : `${indexes.length} slide${indexes.length === 1 ? '' : 's'}`}`}
          </button>
        </footer>
      </div>
    </div>
  );
}

function FormatPill({
  value,
  current,
  label,
  onSelect,
  disabled,
}: {
  value: Format;
  current: Format;
  label: string;
  onSelect: (v: Format) => void;
  disabled?: boolean;
}) {
  const active = current === value;
  return (
    <button
      type="button"
      onClick={() => onSelect(value)}
      disabled={disabled}
      className={`px-3 py-2 rounded-md text-xs font-bold uppercase tracking-wider disabled:opacity-50 ${
        active ? 'bg-amber-400 text-neutral-950' : 'bg-neutral-800 text-neutral-200 hover:bg-neutral-700'
      }`}
    >
      {label}
    </button>
  );
}
