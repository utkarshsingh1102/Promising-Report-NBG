'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import type { Brand, Game, Report, Version } from '@/lib/types';

type Props = {
  brand: Brand;
  report: Report;
  games: Game[]; // 1 or 2 games
  scale?: number;
};

export function Slide({ brand, report, games, scale = 1 }: Props) {
  const solo = games.length === 1;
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
      <div className="page">
        <div className="rpt-head">
          <div>
            <div className="meta">{report.label}</div>
            <h1>{report.title}</h1>
          </div>
          <div className="brand">
            <div style={{ textAlign: 'right' }}>
              <div className="name">{brand.name}</div>
              <div className="sub">{brand.tagline}</div>
            </div>
            <div className="logo">{brand.monogram}</div>
          </div>
        </div>
        <div className={`grid${solo ? ' solo' : ''}`}>
          {games.map((g) => (
            <Card key={g.id} game={g} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Card({ game }: { game: Game }) {
  return (
    <section className="card" data-accent={game.accent ?? 'amber'}>
      <div className="title-row">
        <div className="num-badge" data-n={game.index}>
          {game.index}
        </div>
        <h2>{game.title}</h2>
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
          <p className="desc-text">{game.description}</p>
          <div className="pills">
            {game.releaseDate ? (
              <span className="pill green">Release Date: {game.releaseDate}</span>
            ) : null}
            {game.publisher ? (
              <span className="pill violet">Publisher: {game.publisher}</span>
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
                  <div className="nm">{ins.name}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel grow">
            <div className="panel-title-wrap">
              <div className="panel-title">Version History</div>
            </div>
            <VersionList versions={game.versions} gameId={game.id} />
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
function VersionList({ versions, gameId }: { versions: Version[]; gameId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [fontSize, setFontSize] = useState(13);
  const [visibleCount, setVisibleCount] = useState(versions.length);

  useLayoutEffect(() => {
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
  }, [versions]);

  return (
    <div ref={containerRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
      <div ref={innerRef} className="versions" style={{ fontSize }}>
        {versions.map((v, i) => (
          <div
            className="ver"
            key={`${gameId}-v-${i}`}
            style={i >= visibleCount ? { display: 'none' } : undefined}
          >
            <span className={`v ${v.color ?? 'orange'}`}>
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
