import BiText from './BiText';

const TONE_CLASSES = {
  green: 'border-green-200 bg-green-50 text-green-950',
  yellow: 'border-amber-200 bg-amber-50 text-amber-950',
  red: 'border-red-200 bg-red-50 text-red-950',
};

const ICON_CLASSES = {
  green: 'bg-green-800 text-white',
  yellow: 'bg-amber-700 text-white',
  red: 'bg-red-800 text-white',
};

export default function StatCard({
  titleKey,
  value,
  icon: Icon,
  tone = 'green',
  subKey,
  hintKey,
  compact = false,
  loading = false,
  error = false,
}) {
  const valueNode = loading ? (
    <div
      className="h-7 w-20 animate-pulse rounded-lg bg-black/10"
      role="status"
      aria-label="Loading"
    />
  ) : error ? (
    <BiText
      k="home.dataUnavailable"
      layout="inline"
      hiClassName="text-sm font-semibold text-muted"
      enClassName="text-xs font-medium text-muted"
    />
  ) : (
    <span className="text-2xl font-black tabular-nums leading-none">{value}</span>
  );

  if (compact) {
    return (
      <div
        className={`flex min-h-[104px] flex-col justify-between gap-2 rounded-2xl border p-3.5 transition-shadow hover:shadow-sm ${
          TONE_CLASSES[tone] || TONE_CLASSES.green
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <BiText
            k={titleKey}
            hiClassName="text-sm font-extrabold leading-snug"
            enClassName="text-xs font-semibold leading-tight opacity-85"
          />
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
              ICON_CLASSES[tone] || ICON_CLASSES.green
            }`}
          >
            <Icon className="h-4 w-4" />
          </div>
        </div>
        <div className="flex items-end justify-between gap-2 pt-1">
          <div>{valueNode}</div>
          {hintKey && !loading && (
            <BiText
              k={hintKey}
              layout="inline"
              hiClassName="text-xs font-semibold opacity-75"
              enClassName="text-[11px] font-medium opacity-70"
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex min-h-[96px] items-center justify-between gap-3 rounded-2xl border p-4 transition-shadow hover:shadow-sm ${
        TONE_CLASSES[tone] || TONE_CLASSES.green
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
            ICON_CLASSES[tone] || ICON_CLASSES.green
          }`}
        >
          <Icon className="h-6 w-6" />
        </div>
        <div className="min-w-0">
          <BiText
            k={titleKey}
            hiClassName="text-base font-extrabold leading-snug"
            enClassName="text-[13px] font-semibold leading-tight opacity-85"
          />
          {subKey && (
            <div className="mt-0.5">
              <BiText
                k={subKey}
                layout="inline"
                hiClassName="text-sm font-semibold"
                enClassName="text-[13px] font-medium"
              />
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
        <div>{valueNode}</div>
        {hintKey && !loading && (
          <BiText
            k={hintKey}
            layout="inline"
            hiClassName="text-xs font-semibold opacity-75"
            enClassName="text-[11px] font-medium opacity-70"
          />
        )}
      </div>
    </div>
  );
}
