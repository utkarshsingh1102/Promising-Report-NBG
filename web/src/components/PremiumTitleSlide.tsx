'use client';

type Props = {
  variant: 'part' | 'trend';
  title: string;
  subtitle?: string;
  scale?: number;
};

/**
 * Full-bleed separator slide between sections of the market report.
 *  - `variant: 'part'` renders the PART headline (e.g. "PART 1: PUZZLE GAME TRENDS").
 *  - `variant: 'trend'` renders the TREND headline + its subtitle paragraph.
 * Meant to sit between content slides as a visual chapter break.
 */
export function PremiumTitleSlide({ variant, title, subtitle, scale = 1 }: Props) {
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
      <div className={`premium-title-page ${variant}`}>
        <div className="premium-title-inner">
          <div className="premium-title-kicker">
            {variant === 'part' ? 'Section' : 'Trend'}
          </div>
          <h1 className="premium-title-heading">{title}</h1>
          {subtitle ? <p className="premium-title-sub">{subtitle}</p> : null}
        </div>
      </div>
    </div>
  );
}
