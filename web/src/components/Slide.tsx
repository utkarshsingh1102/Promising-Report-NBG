'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type {
  Brand,
  Game,
  GameFontOverrides,
  Report,
  ReportFontOverrides,
  Version,
} from '@/lib/types';

type Props = {
  brand: Brand;
  report: Report;
  /** For content slides: 1 or 2 games. For title slides: pass []. */
  games: Game[];
  /** If set, renders a category-title slide instead of content cards. */
  titleText?: string;
  /** Per-slide report-text overrides — takes precedence over any other source. */
  reportFontOverrides?: ReportFontOverrides;
  /** Per-game text overrides keyed by game.id, scoped to this slide only. */
  gameFontOverridesById?: Record<string, GameFontOverrides>;
  scale?: number;
};

const px = (v?: number) => (typeof v === 'number' && v > 0 ? `${v}px` : undefined);

export function Slide({
  brand,
  report,
  games,
  titleText,
  reportFontOverrides,
  gameFontOverridesById,
  scale = 1,
}: Props) {
  const solo = games.length === 1;
  const isTitle = !!titleText;
  const r = reportFontOverrides ?? {};
  return (
    <div
      className="canvas"
      style={{
        transform: `scale(${scale})`,
        width: 1920,
        height: 1080,
        position: 'absolute',
        top: 0,
        left: 0,
      }}
    >
      {isTitle ? (
        <div className="title-page">
          <div className="title-frame">
            <div className="title-meta" style={{ fontSize: px(r.categoryMeta) }}>
              {report.label}
            </div>
            <h2 className="title-heading" style={{ fontSize: px(r.categoryTitle) }}>
              {titleText}
            </h2>
            <div className="title-brand">
              <span className="logo">{brand.monogram}</span>
              <span>{brand.name}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="page">
          <div className="rpt-head">
            <div>
              <div className="meta" style={{ fontSize: px(r.reportLabel) }}>
                {report.label}
              </div>
              <h1 style={{ fontSize: px(r.reportTitle) }}>{report.title}</h1>
            </div>
            <div className="brand">
              <div style={{ textAlign: 'right' }}>
                <div className="name" style={{ fontSize: px(r.brandName) }}>
                  {brand.name}
                </div>
                <div className="sub" style={{ fontSize: px(r.brandTagline) }}>
                  {brand.tagline}
                </div>
              </div>
              <div className="logo">{brand.monogram}</div>
            </div>
          </div>
          <div className={`grid${solo ? ' solo' : ''}`}>
            {games.map((g) => (
              <Card
                key={g.id}
                game={g}
                slideScopedOverrides={gameFontOverridesById?.[g.id]}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Card({
  game,
  slideScopedOverrides,
}: {
  game: Game;
  slideScopedOverrides?: GameFontOverrides;
}) {
  // slide-scoped override > game-level override > stylesheet default
  const f: GameFontOverrides = { ...(game.fontOverrides ?? {}), ...(slideScopedOverrides ?? {}) };
  return (
    <section className="card" data-accent={game.accent ?? 'amber'}>
      <div className="title-row">
        <div className="num-badge" data-n={game.index}>
          {game.index}
        </div>
        <h2 style={{ fontSize: px(f.title) }}>{game.title}</h2>
      </div>

      <div className="desc">
        <div className="thumb">
          {game.iconSrc ? (
            <img src={game.iconSrc} alt={`${game.title} icon`} />
          ) : (
            <div className="ph">Game icon</div>
          )}
        </div>
        <div className="desc-body">
          <div className="desc-tag">Description</div>
          <p className="desc-text" style={{ fontSize: px(f.description) }}>
            {game.description}
          </p>
          <div className="pills">
            {game.releaseDate ? (
              <span className="pill green" style={{ fontSize: px(f.pillReleaseDate) }}>
                Release Date: {game.releaseDate}
              </span>
            ) : null}
            {game.publisher ? (
              <span className="pill violet" style={{ fontSize: px(f.pillPublisher) }}>
                Publisher: {game.publisher}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="bottom">
        <div className="screenshot">
          {game.screenshotSrc ? (
            <img src={game.screenshotSrc} alt={`${game.title} screenshot`} />
          ) : (
            <div className="ph">Gameplay screenshot</div>
          )}
        </div>
        <div className="right-col">
          <div className="panel">
            <div className="panel-title-wrap">
              <div className="panel-title">Inspiration</div>
            </div>
            <div className="insp-grid">
              {game.inspirations.slice(0, 4).map((ins, i) => (
                <div className="insp" key={`${game.id}-insp-${i}`}>
                  <div className="ic">
                    {ins.iconSrc ? <img src={ins.iconSrc} alt={ins.name} /> : 'ICON'}
                  </div>
                  <div className="nm" style={{ fontSize: px(f.inspirationName) }}>{ins.name}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel grow">
            <div className="panel-title-wrap">
              <div className="panel-title">Version History</div>
            </div>
            <VersionList
              versions={game.versions}
              gameId={game.id}
              fallbackNote={game.versionsNote}
              fontOverride={f.versionEntry}
              noteOverride={f.versionsNote}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Renders every version, then shrinks the font size until the container
 * no longer overflows. Falls back to truncating trailing entries only
 * after we hit the minimum font size.
 */
function VersionList({
  versions,
  gameId,
  fallbackNote,
  fontOverride,
  noteOverride,
}: {
  versions: Version[];
  gameId: string;
  fallbackNote?: string;
  fontOverride?: number;
  noteOverride?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [fontSize, setFontSize] = useState(13);
  const [visibleCount, setVisibleCount] = useState(versions.length);

  useLayoutEffect(() => {
    // Skip sizing when there are no entries to render.
    if (versions.length === 0) return;
    // When the user pinned an explicit size, honor it and show every row.
    if (typeof fontOverride === 'number' && fontOverride > 0) {
      setFontSize(fontOverride);
      setVisibleCount(versions.length);
      if (innerRef.current) {
        innerRef.current.querySelectorAll<HTMLElement>('.ver').forEach((n) => (n.style.display = ''));
      }
      return;
    }
    const container = containerRef.current;
    const inner = innerRef.current;
    if (!container || !inner) return;
    let size = 13;
    let count = versions.length;
    inner.style.fontSize = `${size}px`;
    // Reveal all entries first.
    const nodes = inner.querySelectorAll<HTMLElement>('.ver');
    nodes.forEach((n) => (n.style.display = ''));
    while (inner.scrollHeight > container.clientHeight && size > 9) {
      size -= 0.5;
      inner.style.fontSize = `${size}px`;
    }
    while (inner.scrollHeight > container.clientHeight && count > 1) {
      count -= 1;
      const last = nodes[count];
      if (last) last.style.display = 'none';
    }
    setFontSize(size);
    setVisibleCount(count);
  }, [versions, fontOverride]);

  if (versions.length === 0) {
    return (
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '12px 16px',
        }}
      >
        <p
          style={{
            margin: 0,
            textAlign: 'center',
            fontFamily: "'Gilroy', system-ui, sans-serif",
            fontWeight: 400,
            fontSize: typeof noteOverride === 'number' && noteOverride > 0 ? `${noteOverride}px` : 14,
            lineHeight: 1.4,
            color: 'var(--muted)',
          }}
        >
          {fallbackNote && fallbackNote.trim() ? fallbackNote : 'No version history available'}
        </p>
      </div>
    );
  }

  return (
    <div ref={containerRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
      <div ref={innerRef} className="versions" style={{ fontSize }}>
        {versions.map((v, i) => (
          <div
            className="ver"
            key={`${gameId}-v-${i}`}
            style={i >= visibleCount ? { display: 'none' } : undefined}
          >
            <span className="v">
              {v.version ? `Version ${v.version}` : 'Update'}
            </span>
            <span className="dot">·</span>
            <span>{v.date}</span>
            <span className="dot">·</span>
            <span className="note">({v.note})</span>
          </div>
        ))}
      </div>
    </div>
  );
}
