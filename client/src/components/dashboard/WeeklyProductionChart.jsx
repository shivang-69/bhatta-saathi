import { BarChart3 } from 'lucide-react';
import { formatIndianNumber } from '../../utils/money';
import BiText from '../BiText';

export default function WeeklyProductionChart({ days = [] }) {
  const maxVal = Math.max(...days.map((d) => d.totalBricks || 0), 0);

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-line bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="block">
            <BiText
              k="home.weeklyProduction"
              className="block"
              hiClassName="font-devanagari text-base font-bold text-ink"
              enClassName="text-xs font-medium text-muted"
            />
          </h3>
          <p className="block">
            <BiText
              k="home.weeklyProductionSub"
              className="block"
              hiClassName="text-[11px] text-muted"
              enClassName="text-[11px] text-muted"
            />
          </p>
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest/10 text-forest">
          <BarChart3 className="h-4 w-4" />
        </div>
      </div>

      {maxVal === 0 ? (
        <div className="flex min-h-[168px] items-center justify-center rounded-xl border border-dashed border-line bg-[#F5F7F5] px-4 py-6 text-center">
          <BiText
            k="home.noWeeklyData"
            hiClassName="font-devanagari text-sm font-semibold text-muted"
            enClassName="text-xs text-muted"
          />
        </div>
      ) : (
        <div className="flex h-[180px] items-end gap-2 pt-4">
          {/* Y-axis reference */}
          <div className="flex h-full flex-col justify-between pb-6 pr-1 text-right text-[11px] font-medium tabular-nums text-muted">
            <span>{formatIndianNumber(maxVal)}</span>
            <span>{formatIndianNumber(Math.round(maxVal / 2))}</span>
            <span>0</span>
          </div>

          {/* 7-day bars */}
          <div className="grid flex-1 grid-cols-7 items-end gap-2 h-full">
            {days.map((day, idx) => {
              const pct = maxVal > 0 ? Math.max(4, Math.round((day.totalBricks / maxVal) * 100)) : 0;
              const isToday = idx === days.length - 1;
              return (
                <div key={day.date} className="flex h-full flex-col items-center justify-end gap-1.5">
                  <div className="flex w-full flex-1 items-end justify-center">
                    <div
                      title={`${day.label}: ${formatIndianNumber(day.totalBricks)}`}
                      style={{ height: day.totalBricks > 0 ? `${pct}%` : '4px' }}
                      className={`w-full max-w-[30px] rounded-t-lg transition-all ${
                        day.totalBricks === 0
                          ? 'bg-line'
                          : isToday
                            ? 'bg-forest'
                            : 'bg-forest/45 hover:bg-forest/70'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[11px] font-semibold ${
                      isToday ? 'text-forest' : 'text-muted'
                    }`}
                  >
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
