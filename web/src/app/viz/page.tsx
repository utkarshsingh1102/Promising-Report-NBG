'use client';

/**
 * Standalone exploration page for alternative market-report visualizations.
 * Four options side-by-side on the same sample data so we can pick one
 * without touching the report. Mounted at /viz — not linked from the app.
 */

type Point = { month: string; value: string; numeric: number };

const IAP: { label: string; tone: 'green'; points: Point[] } = {
  label: 'IAP Revenue',
  tone: 'green',
  points: [
    { month: 'Dec', value: '$215K', numeric: 215_000 },
    { month: 'Jan', value: '$2.1M', numeric: 2_100_000 },
    { month: 'Feb', value: '$3.3M', numeric: 3_300_000 },
    { month: 'Mar', value: '$3.8M', numeric: 3_800_000 },
  ],
};

const DL: { label: string; tone: 'orange'; points: Point[] } = {
  label: 'Downloads',
  tone: 'orange',
  points: [
    { month: 'Dec', value: '5.6K', numeric: 5_600 },
    { month: 'Jan', value: '13K', numeric: 13_000 },
    { month: 'Feb', value: '18K', numeric: 18_000 },
    { month: 'Mar', value: '24K', numeric: 24_000 },
  ],
};

const TONE: Record<'green' | 'orange', string> = {
  green: '#2fbf5c',
  orange: '#e86b2a',
};

export default function VizPage() {
  return (
    <div style={{ minHeight: '100vh', background: '#0a0a0a', color: '#ededed', padding: '32px' }}>
      <header style={{ maxWidth: 1280, margin: '0 auto 32px' }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 8 }}>
          Market-Report visualization options
        </h1>
        <p style={{ color: '#999', fontSize: 14 }}>
          Same IAP + Downloads data rendered four ways. Pick one to wire into the report.
        </p>
      </header>

      <div
        style={{
          maxWidth: 1280,
          margin: '0 auto',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 24,
        }}
      >
        <VizCard title="1. Vertical bar chart" subtitle="Each month = one bar · value above, month below">
          <VerticalBar series={IAP} />
          <VerticalBar series={DL} />
        </VizCard>

        <VizCard title="2. Horizontal bar chart" subtitle="Compact rows · month + value align, bars scale">
          <HorizontalBar series={IAP} />
          <HorizontalBar series={DL} />
        </VizCard>

        <VizCard title="3. Sparkline + start→end summary" subtitle="Big headline numbers, trend line for context">
          <SparkSummary series={IAP} />
          <SparkSummary series={DL} />
        </VizCard>

        <VizCard title="4. Table rows with mini bars" subtitle="Scales to any number of months without crowding">
          <TableRows series={IAP} />
          <TableRows series={DL} />
        </VizCard>
      </div>
    </div>
  );
}

function VizCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section
      style={{
        background: '#fff5d4',
        color: '#1a1a1a',
        padding: 20,
        borderRadius: 18,
        border: '1px solid #2a2a2a',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      }}
    >
      <div>
        <h2 style={{ fontSize: 18, fontWeight: 800, color: '#c14a1a' }}>{title}</h2>
        <div style={{ fontSize: 12, color: '#6b6b6b' }}>{subtitle}</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>{children}</div>
    </section>
  );
}

/* ---------- 1. Vertical bar chart ---------- */

function VerticalBar({ series }: { series: { label: string; tone: 'green' | 'orange'; points: Point[] } }) {
  const W = 560;
  const H = 260;
  const PL = 24;
  const PR = 24;
  const PT = 48;
  const PB = 34;
  const innerW = W - PL - PR;
  const innerH = H - PT - PB;
  const max = Math.max(...series.points.map((p) => p.numeric));
  const gap = 18;
  const barW = (innerW - gap * (series.points.length - 1)) / series.points.length;
  const tone = TONE[series.tone];

  return (
    <div>
      <Label series={series} />
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', background: '#fff', borderRadius: 12 }}>
        {series.points.map((p, i) => {
          const barH = (p.numeric / max) * innerH;
          const x = PL + i * (barW + gap);
          const y = PT + innerH - barH;
          return (
            <g key={i}>
              <rect x={x} y={y} width={barW} height={barH} rx={6} fill={tone} />
              <text
                x={x + barW / 2}
                y={y - 8}
                textAnchor="middle"
                fontSize={18}
                fontWeight={800}
                fontFamily="Gilroy, sans-serif"
                fill="#1a1a1a"
              >
                {p.value}
              </text>
              <text
                x={x + barW / 2}
                y={H - 10}
                textAnchor="middle"
                fontSize={14}
                fontWeight={600}
                fontFamily="Gilroy, sans-serif"
                fill="#1a1a1a"
              >
                {p.month}
              </text>
            </g>
          );
        })}
        <line x1={PL} x2={W - PR} y1={PT + innerH + 0.5} y2={PT + innerH + 0.5} stroke="#e0e0e0" />
      </svg>
    </div>
  );
}

/* ---------- 2. Horizontal bar chart ---------- */

function HorizontalBar({ series }: { series: { label: string; tone: 'green' | 'orange'; points: Point[] } }) {
  const max = Math.max(...series.points.map((p) => p.numeric));
  const tone = TONE[series.tone];
  return (
    <div>
      <Label series={series} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, background: '#fff', padding: 14, borderRadius: 12 }}>
        {series.points.map((p, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '44px 1fr 80px', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#444' }}>{p.month}</span>
            <div style={{ background: '#f2f2f2', borderRadius: 999, height: 22, overflow: 'hidden' }}>
              <div
                style={{
                  width: `${(p.numeric / max) * 100}%`,
                  height: '100%',
                  background: tone,
                  borderRadius: 999,
                  transition: 'width 0.3s',
                }}
              />
            </div>
            <span style={{ fontSize: 16, fontWeight: 800, color: '#1a1a1a', textAlign: 'right' }}>{p.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- 3. Sparkline + start→end summary ---------- */

function SparkSummary({ series }: { series: { label: string; tone: 'green' | 'orange'; points: Point[] } }) {
  const first = series.points[0];
  const last = series.points[series.points.length - 1];
  const growthPct = ((last.numeric - first.numeric) / first.numeric) * 100;
  const tone = TONE[series.tone];

  // Sparkline geometry
  const W = 540;
  const H = 60;
  const max = Math.max(...series.points.map((p) => p.numeric));
  const min = Math.min(...series.points.map((p) => p.numeric));
  const span = max - min || 1;
  const n = series.points.length;
  const xOf = (i: number) => (n === 1 ? W / 2 : (i * (W - 20)) / (n - 1) + 10);
  const yOf = (v: number) => H - 6 - ((v - min) / span) * (H - 14);
  const path = series.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i)},${yOf(p.numeric)}`).join(' ');
  const area = `${path} L${xOf(n - 1)},${H - 2} L${xOf(0)},${H - 2} Z`;

  return (
    <div>
      <Label series={series} />
      <div style={{ background: '#fff', padding: 18, borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#6b6b6b', letterSpacing: 0.5 }}>
              {first.month}
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, lineHeight: 1 }}>{first.value}</div>
          </div>
          <div style={{ fontSize: 28, color: '#bbb' }}>→</div>
          <div style={{ flex: 1, textAlign: 'right' }}>
            <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#6b6b6b', letterSpacing: 0.5 }}>
              {last.month}
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, lineHeight: 1 }}>{last.value}</div>
          </div>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 56 }}>
          <path d={area} fill={tone} opacity={0.15} />
          <path d={path} fill="none" stroke={tone} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          {series.points.map((_, i) => (
            <circle key={i} cx={xOf(series.points[i] ? i : 0)} cy={yOf(series.points[i].numeric)} r={3} fill={tone} />
          ))}
        </svg>
        <div style={{ fontSize: 14, color: '#444' }}>
          <span style={{ color: tone, fontWeight: 800 }}>
            {growthPct >= 0 ? '↑' : '↓'} {Math.abs(growthPct).toFixed(0)}%
          </span>{' '}
          over {n} months
        </div>
      </div>
    </div>
  );
}

/* ---------- 4. Table rows with mini bars ---------- */

function TableRows({ series }: { series: { label: string; tone: 'green' | 'orange'; points: Point[] } }) {
  const max = Math.max(...series.points.map((p) => p.numeric));
  const tone = TONE[series.tone];
  return (
    <div>
      <Label series={series} />
      <div style={{ background: '#fff', borderRadius: 12, overflow: 'hidden' }}>
        {series.points.map((p, i) => (
          <div
            key={i}
            style={{
              display: 'grid',
              gridTemplateColumns: '56px 1fr 90px',
              alignItems: 'center',
              padding: '10px 16px',
              borderTop: i === 0 ? 'none' : '1px solid #f0f0f0',
              gap: 12,
            }}
          >
            <span style={{ fontSize: 14, fontWeight: 700, color: '#6b6b6b', textTransform: 'uppercase' }}>
              {p.month}
            </span>
            <div style={{ position: 'relative', height: 8, background: '#f2f2f2', borderRadius: 999 }}>
              <div
                style={{
                  width: `${(p.numeric / max) * 100}%`,
                  height: '100%',
                  background: tone,
                  borderRadius: 999,
                }}
              />
            </div>
            <span style={{ fontSize: 18, fontWeight: 800, color: '#1a1a1a', textAlign: 'right' }}>{p.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Shared pill label ---------- */

function Label({ series }: { series: { label: string; tone: 'green' | 'orange' } }) {
  return (
    <div
      style={{
        display: 'inline-block',
        background: TONE[series.tone],
        color: '#fff',
        padding: '4px 14px',
        borderRadius: 8,
        fontSize: 13,
        fontWeight: 700,
        fontFamily: 'Gilroy, sans-serif',
        marginBottom: 8,
      }}
    >
      {series.label}
    </div>
  );
}
