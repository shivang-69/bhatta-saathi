import BiText from './BiText';

const TONE_CLASSES = {
  green: 'border-green-600 bg-green-50 text-green-900',
  yellow: 'border-amber-500 bg-amber-50 text-amber-950',
  red: 'border-red-600 bg-red-50 text-red-950',
};

const ICON_CLASSES = {
  green: 'bg-green-700 text-white',
  yellow: 'bg-amber-600 text-white',
  red: 'bg-red-700 text-white',
};

export default function StatCard({ titleKey, value, icon: Icon, tone = 'green', subKey }) {
  return (
    <div
      className={`flex min-h-[112px] items-center justify-between gap-4 rounded-2xl border-2 p-4 shadow-sm ${
        TONE_CLASSES[tone] || TONE_CLASSES.green
      }`}
    >
      <div className="flex items-center gap-3.5">
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
            ICON_CLASSES[tone] || ICON_CLASSES.green
          }`}
        >
          <Icon className="h-6 w-6" />
        </div>
        <div>
          <BiText
            k={titleKey}
            hiClassName="text-lg font-extrabold leading-snug"
            enClassName="text-xs font-semibold opacity-80"
          />
          {subKey && (
            <div className="mt-1">
              <BiText
                k={subKey}
                layout="inline"
                hiClassName="text-xs font-medium opacity-70"
                enClassName="text-[11px] opacity-60"
              />
            </div>
          )}
        </div>
      </div>

      <div className="text-right text-2xl font-black tabular-nums">{value}</div>
    </div>
  );
}
