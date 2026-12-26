import type { HolidayTheme } from './content/todayEnglish';

function Snowflake({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" data-holiday-icon="snowflake">
      <path d="M12 2v20M4 7l16 10M20 7 4 17M6 4l2 3M16 4l-2 3M6 20l2-3M16 20l-2-3M3 12h3M18 12h3" />
    </svg>
  );
}

function PineTree({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" data-holiday-icon="pine-tree">
      <path d="M12 2 7.5 8h2L6 13h2.5L4 19h7v3h2v-3h7l-4.5-6H18l-3.5-5h2L12 2Z" />
    </svg>
  );
}

function GiftBox({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} data-holiday-icon="gift-box">
      <path d="M4 8h16v12H4zM2 8h20v3H2zM12 8v15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M12 8c-2.5 0-4.5-1.2-4.5-3S9.8 2 12 4c2.2-2 4.5-.8 4.5 1S14.5 8 12 8Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function MaiFlower({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" data-holiday-icon="mai-flower">
      <circle cx="12" cy="8" r="2.2" />
      <circle cx="8.2" cy="11" r="2.2" />
      <circle cx="9.5" cy="15.2" r="2.2" />
      <circle cx="14.5" cy="15.2" r="2.2" />
      <circle cx="15.8" cy="11" r="2.2" />
      <circle cx="12" cy="12" r="1.6" fill="rgba(255,248,220,0.9)" />
      <path d="M12 17v5M9 20c1.5-1 2-2 3-3 1 1 1.5 2 3 3" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function RedEnvelope({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} data-holiday-icon="red-envelope">
      <path d="M5 3h14v18H5z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M5 8c3 2 5 3 7 3s4-1 7-3" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="12" cy="13" r="2.1" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

function LuckyCoin({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} data-holiday-icon="lucky-coin">
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" strokeWidth="1" />
      <rect x="10.2" y="10.2" width="3.6" height="3.6" rx="0.4" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function Heart({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" data-holiday-icon="heart">
      <path d="M12 21s-7-4.4-9.3-9C.8 8.3 2.2 5.2 5.3 4.3c1.9-.6 4 .1 5.2 1.6 1.2-1.5 3.3-2.2 5.2-1.6 3.1.9 4.5 4 2.6 7.7C19 16.6 12 21 12 21Z" />
    </svg>
  );
}

function Sparkle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" data-holiday-icon="sparkle">
      <path d="m12 2 1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2Z" />
    </svg>
  );
}

function TagIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" data-holiday-icon="tag">
      <path d="M3 7V3h4l10 10-4 4L3 7Z" />
      <circle cx="7.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function HolidayDecor({ theme, className = '', variant = 'card' }: { theme: HolidayTheme; className?: string; variant?: 'card' | 'page' }) {
  return (
    <span
      className={`holiday-decor holiday-decor-${variant} holiday-decor-theme-${theme} ${className}`.trim()}
      aria-hidden="true"
      data-holiday-decor={theme}
    >
      {theme === 'christmas' && (
        <>
          <PineTree className="hd-icon hd-christmas-tree" />
          <GiftBox className="hd-icon hd-christmas-gift" />
          <Snowflake className="hd-icon hd-christmas-snow1" />
          <Snowflake className="hd-icon hd-christmas-snow2" />
          <span className="hd-ribbon hd-ribbon-vertical" />
          <span className="hd-ribbon hd-ribbon-horizontal" />
        </>
      )}
      {theme === 'tet' && (
        <>
          <MaiFlower className="hd-icon hd-tet-mai" />
          <RedEnvelope className="hd-icon hd-tet-envelope" />
          <LuckyCoin className="hd-icon hd-tet-coin" />
          <Sparkle className="hd-icon hd-tet-sparkle" />
        </>
      )}
      {theme === 'new-year' && <><Sparkle className="hd-icon hd-ny-spark1" /><Sparkle className="hd-icon hd-ny-spark2" /></>}
      {theme === 'valentine' && <><Heart className="hd-icon hd-val-heart1" /><Heart className="hd-icon hd-val-heart2" /></>}
      {theme === 'black-friday' && <><TagIcon className="hd-icon hd-bf-tag" /><Sparkle className="hd-icon hd-bf-spark" /></>}
    </span>
  );
}
