'use client';

import type {
  Brand,
  Game,
  MarketMetricSeries,
  PremiumFontOverrides,
} from '@/lib/types';
import { proxyUrl } from '@/lib/img';

type Props = {
  brand: Brand;
  games: Game[];               // 1 or 2 games
  trend?: { name: string; subtitle: string };
  wide?: boolean;              // true only when single game with 2 charts
  scale?: number;
  /** Per-game text overrides keyed by game.id, applied only on this slide. */
  premiumFontOverridesById?: Record<string, PremiumFontOverrides>;
  /** Click handler — when set, each card becomes interactive (editor preview). */
  onSelectGame?: (id: string) => void;
  /** Currently active game id; the matching card is highlighted. */
  activeGameId?: string;
};

const px = (v?: number) => (typeof v === 'number' && v > 0 ? `${v}px` : undefined);

/**
 * Renders one page of the Overall Market (premium) report at native 1920×1080.
 *
 * Rules:
 *  - Trend banner at top when `trend` is provided (first slide of each trend).
 *  - Each metric with ≤3 data points renders as the "stat pills" block
 *    (month → value arrow); >3 points renders as an SVG line chart.
 *  - "Wide" slides (single game with both metrics charted) use a tall phone
 *    on the right and two charts side-by-side in the card body.
 */
export function PremiumSlide({
  brand,
  games,
  trend,
  wide = false,
  scale = 1,
  premiumFontOverridesById,
  onSelectGame,
  activeGameId,
}: Props) {
  return (
    <div
      className="canvas premium"
      style={{
        transform: `scale(${scale})`,
        width: 1920,
        height: 1080,
        position: 'absolute',
        top: 0,
        left: 0,
      }}
    >
      <div className="premium-page">
        <div className={`premium-row cols-${games.length}${wide ? ' wide' : ''} no-trend`}>
          {games.map((g) => (
            <PremiumCard
              key={g.id}
              game={g}
              wide={wide && games.length === 1}
              fonts={premiumFontOverridesById?.[g.id]}
              onSelect={onSelectGame}
              isActive={activeGameId === g.id}
            />
          ))}
        </div>

        <div className="premium-footer data-partner">
          Data Partner&nbsp;-&nbsp;<span className="am">Appmagic</span>
        </div>
      </div>
    </div>
  );
}

function PremiumCard({
  game,
  wide,
  fonts,
  onSelect,
  isActive,
}: {
  game: Game;
  wide: boolean;
  fonts?: PremiumFontOverrides;
  onSelect?: (id: string) => void;
  isActive?: boolean;
}) {
  const m = game.marketMetrics;
  const iap = m?.iap;
  const dl = m?.downloads;
  const iapIsChart = (iap?.points?.length ?? 0) > 3;
  const dlIsChart = (dl?.points?.length ?? 0) > 3;
  const f: PremiumFontOverrides = fonts ?? {};
  const clickable = !!onSelect;
  const handleSelect = () => onSelect?.(game.id);

  return (
    <div
      className={`premium-card${wide ? ' wide' : ''}`}
      data-clickable={clickable ? 'true' : undefined}
      data-active={isActive ? 'true' : undefined}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-pressed={clickable ? !!isActive : undefined}
      onClick={clickable ? handleSelect : undefined}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleSelect();
              }
            }
          : undefined
      }
    >
      <div className="premium-card-inner">
      <div className="premium-card-main">
        <div className="premium-g-head">
          <div className="premium-g-icon">
            {game.iconSrc ? (
              <img src={proxyUrl(game.iconSrc)} alt="" referrerPolicy="no-referrer" />
            ) : (
              <div className="premium-g-icon-ph">Icon</div>
            )}
          </div>
          <div className="premium-g-head-text">
            <div className="premium-g-title" style={{ fontSize: px(f.gameTitle) }}>
              {stripPublisher(game.title, game.publisher)}
            </div>
            {game.publisher ? (
              <div className="premium-g-publisher" style={{ fontSize: px(f.gamePublisher) }}>
                by {game.publisher}
              </div>
            ) : null}
          </div>
        </div>
        <div className="premium-g-desc" style={{ fontSize: px(f.gameDesc) }}>
          {trimDescription(game.description)}
        </div>

        {wide && iapIsChart && dlIsChart ? (
          <div className="premium-charts-row">
            {iap ? <ChartBlock series={iap} fonts={f} /> : null}
            {dl ? <ChartBlock series={dl} fonts={f} /> : null}
          </div>
        ) : (
          <div className="premium-metrics-col">
            {iap ? (
              iapIsChart ? <ChartBlock series={iap} fonts={f} /> : <StatBlock series={iap} fonts={f} />
            ) : null}
            {dl ? (
              dlIsChart ? <ChartBlock series={dl} fonts={f} /> : <StatBlock series={dl} fonts={f} />
            ) : null}
          </div>
        )}

      </div>

      <div className="premium-phone-col">
        <div className="premium-phone">
          {game.screenshotSrc ? (
            <img src={proxyUrl(game.screenshotSrc)} alt="" referrerPolicy="no-referrer" />
          ) : (
            <div className="premium-phone-ph">Gameplay</div>
          )}
        </div>
        {m?.growthNote ? (
          <div className="premium-growth">
            <hr />
            <div className="premium-growth-tag" style={{ fontSize: px(f.growthTag) }}>
              Growth Rate:
            </div>
            <p style={{ fontSize: px(f.growthNote) }}>
              {renderGrowthNote(m.growthNote)}
            </p>
          </div>
        ) : null}
      </div>
      </div>
    </div>
  );
}

/**
 * Trims a description longer than 200 chars down into the 190–200 range,
 * preferring a sentence boundary, falling back to a word boundary + "…".
 */
function trimDescription(text: string): string {
  const MAX = 200;
  const MIN = 190;
  if (!text || text.length <= MAX) return text;

  const window = text.slice(0, MAX + 1);
  // Look for the last sentence terminator in [MIN, MAX].
  const sentenceMatch = window.slice(0, MAX).match(/[.!?](?=\s|$)/g);
  if (sentenceMatch) {
    let idx = -1;
    const re = /[.!?](?=\s|$)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(window)) !== null) {
      if (m.index >= MIN - 1 && m.index < MAX) idx = m.index;
    }
    if (idx >= 0) return text.slice(0, idx + 1).trim();
  }
  // Fall back: cut at last whitespace in [MIN, MAX-1] and append ellipsis.
  const slice = text.slice(0, MAX - 1);
  const lastSpace = slice.lastIndexOf(' ', MAX - 1);
  const cut = lastSpace >= MIN - 2 ? lastSpace : MAX - 2;
  return text.slice(0, cut).trim() + '…';
}

/**
 * Formats the "Growth Rate:" note so:
 *   - Leading percentage (e.g. "360%") is rendered noticeably larger + bold.
 *   - The word "increase" renders green+bold; "decrease" renders red+bold.
 */
function renderGrowthNote(text: string): React.ReactNode {
  const pctMatch = text.match(/^(\d[\d.,]*%)(.*)$/);
  const percent = pctMatch?.[1];
  const rest = pctMatch ? pctMatch[2] : text;
  const lower = rest.toLowerCase();
  const isDecrease = lower.includes('decrease');
  const isIncrease = lower.includes('increase');

  let body: React.ReactNode = rest;
  if (isDecrease || isIncrease) {
    const word = isDecrease ? 'decrease' : 'increase';
    const idx = lower.indexOf(word);
    const before = rest.slice(0, idx);
    const match = rest.slice(idx, idx + word.length);
    const after = rest.slice(idx + word.length);
    body = (
      <>
        {before}
        <span className={`premium-growth-dir ${isDecrease ? 'down' : 'up'}`}>{match}</span>
        {after}
      </>
    );
  }

  return (
    <>
      {percent ? <span className="premium-growth-pct">{percent}</span> : null}
      {body}
    </>
  );
}

/** Uppercases only the trailing unit suffix (k/m/b) — "3.7m" → "3.7M". */
function uppercaseSuffix(v: string): string {
  return v.replace(/([kmb])\b/gi, (m) => m.toUpperCase());
}

function stripPublisher(title: string, publisher?: string): string {
  if (!publisher) return title;
  const suffix = new RegExp(`\\s+by\\s+${publisher.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
  return title.replace(suffix, '').trim();
}

/* ---------- Stat pills: Jan $125k → Feb $230k → Mar $460k ---------- */

function StatBlock({ series, fonts }: { series: MarketMetricSeries; fonts?: PremiumFontOverrides }) {
  const f = fonts ?? {};
  return (
    <div className={`premium-stat ${series.tone}`}>
      <div className="premium-stat-cap" style={{ fontSize: px(f.statLabel) }}>
        {series.label}
      </div>
      <div className="premium-stat-body">
        {series.points.map((p, i) => (
          <PremiumStatCol
            key={`${p.month}-${i}`}
            month={p.month}
            value={p.value}
            isLast={i === series.points.length - 1}
            fonts={f}
          />
        ))}
      </div>
    </div>
  );
}

function PremiumStatCol({ month, value, isLast, fonts }: { month: string; value: string; isLast: boolean; fonts?: PremiumFontOverrides }) {
  const f = fonts ?? {};
  return (
    <>
      <div className="premium-stat-col">
        <div className="premium-stat-m" style={{ fontSize: px(f.statMonth) }}>{month}</div>
        <div className="premium-stat-v" style={{ fontSize: px(f.statValue) }}>{uppercaseSuffix(value)}</div>
      </div>
      {!isLast ? <div className="premium-stat-arrow" /> : null}
    </>
  );
}

/* ---------- Vertical bar chart (inline SVG) ---------- */

function ChartBlock({ series, fonts }: { series: MarketMetricSeries; fonts?: PremiumFontOverrides }) {
  const f = fonts ?? {};
  const W = 720;
  const H = 400;
  const PL = 76;
  const PR = 40;
  const PT = 58;  // tight top padding — just enough for the value labels above bars
  const PB = 58;  // tight bottom padding — just enough for the month labels
  const innerW = W - PL - PR;
  const innerH = H - PT - PB;
  const n = series.points.length;
  const numeric = series.numeric ?? series.points.map(() => 0);
  const yMax = series.yMax ?? Math.max(1, ...numeric);
  const yTicks = series.yTicks ?? [];

  // Bar sizing: equal bars, fixed gap between them. Bars shrink
  // automatically when there are more data points.
  const barGap = 24;
  const barW = n > 0 ? Math.max(8, (innerW - barGap * (n - 1)) / n) : innerW;
  const xOf = (i: number) => PL + i * (barW + barGap);

  const barFill = series.tone === 'green' ? '#2fbf5c' : '#e86b2a';

  const yTickFont = typeof f.chartYTick === 'number' && f.chartYTick > 0 ? f.chartYTick : 24;
  const valueFontSize = typeof f.chartValuePill === 'number' && f.chartValuePill > 0 ? f.chartValuePill : 32;
  const monthFont = typeof f.chartMonthLabel === 'number' && f.chartMonthLabel > 0 ? f.chartMonthLabel : 27;

  return (
    <div className="premium-chart-wrap">
      <div className={`premium-chart-label ${series.tone}`} style={{ fontSize: px(f.chartLabel) }}>
        {series.label}
      </div>
      <div className="premium-chart">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
          {/* Horizontal gridlines + Y-axis tick labels. */}
          {yTicks.map((t, i) => {
            const frac = i / (yTicks.length - 1);
            const y = PT + innerH - frac * innerH;
            return (
              <g key={`tick-${i}`}>
                <line x1={PL} x2={W - PR} y1={y} y2={y} stroke="#ececec" strokeWidth={1} />
                <text
                  x={PL - 10}
                  y={y + 5}
                  textAnchor="end"
                  fontSize={yTickFont}
                  fill="#6a6a66"
                  fontFamily="Gilroy"
                  fontWeight={500}
                >
                  {t.toUpperCase()}
                </text>
              </g>
            );
          })}

          {/* Baseline. */}
          <line x1={PL} x2={W - PR} y1={PT + innerH} y2={PT + innerH} stroke="#bbb" strokeWidth={1} />

          {/* Bars. */}
          {series.points.map((_, i) => {
            const barH = (numeric[i] / yMax) * innerH;
            const x = xOf(i);
            const y = PT + innerH - barH;
            return (
              <rect
                key={`bar-${i}`}
                x={x}
                y={y}
                width={barW}
                height={Math.max(2, barH)}
                rx={8}
                fill={barFill}
              />
            );
          })}

          {/* Value labels centered above each bar. */}
          {series.points.map((p, i) => {
            const barH = (numeric[i] / yMax) * innerH;
            const cx = xOf(i) + barW / 2;
            const cy = PT + innerH - barH - 14;
            return (
              <text
                key={`val-${i}`}
                x={cx}
                y={cy}
                textAnchor="middle"
                fontSize={valueFontSize}
                fontFamily="Gilroy"
                fontWeight={800}
                fill="#1a1a1a"
              >
                {p.value.toUpperCase()}
              </text>
            );
          })}

          {/* Month labels along the X-axis. */}
          {series.points.map((p, i) => (
            <text
              key={`x-${i}`}
              x={xOf(i) + barW / 2}
              y={PT + innerH + 32}
              textAnchor="middle"
              fontSize={monthFont}
              fill="#1a1a1a"
              fontFamily="Gilroy"
              fontWeight={700}
            >
              {p.month}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}
