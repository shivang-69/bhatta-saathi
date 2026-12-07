import brand from '@shared/brand.json';

export default function Logo({ variant = 'full', size = 44, className = '' }) {
  const isReversed = variant === 'reversed';
  const bg = isReversed ? 'var(--bs-cream)' : 'var(--bs-brick)';
  const fg = isReversed ? 'var(--bs-brick)' : 'var(--bs-cream)';
  const flame = 'var(--bs-amber)';

  const mark = (
    <svg
      viewBox="0 0 96 96"
      width={size}
      height={size}
      role="img"
      aria-label={brand.name}
      className="shrink-0"
    >
      <rect width="96" height="96" rx="24" fill={bg} />
      <rect x="56" y="24" width="16" height="36" rx="3" fill={fg} />
      <path d="M64 6c4 4 6.5 7.5 6.5 11a6.5 6.5 0 01-13 0c0-3.5 2.5-7 6.5-11z" fill={flame} />
      <g fill={fg}>
        <rect x="16" y="61" width="29" height="12" rx="2.5" />
        <rect x="47" y="61" width="33" height="12" rx="2.5" />
        <rect x="16" y="75" width="13" height="12" rx="2.5" />
        <rect x="31" y="75" width="31" height="12" rx="2.5" />
        <rect x="64" y="75" width="16" height="12" rx="2.5" />
      </g>
    </svg>
  );

  if (variant === 'mark') {
    return <span className={`inline-flex items-center ${className}`}>{mark}</span>;
  }

  return (
    <div className={`inline-flex items-center gap-3 ${className}`}>
      {mark}
      <div className="flex flex-col">
        <span
          className={`font-devanagari text-xl font-bold leading-tight ${
            isReversed ? 'text-cream' : 'text-ink'
          }`}
        >
          {brand.nameHi}
        </span>
        <span
          className={`text-[10px] font-semibold uppercase tracking-[0.2em] ${
            isReversed ? 'text-cream/85' : 'text-muted'
          }`}
        >
          {brand.name}
        </span>
      </div>
    </div>
  );
}
