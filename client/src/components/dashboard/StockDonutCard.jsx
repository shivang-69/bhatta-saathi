import { Link } from 'react-router-dom';
import { Boxes } from 'lucide-react';
import { formatIndianNumber } from '../../utils/money';
import BiText from '../BiText';

export default function StockDonutCard({ stockTotals }) {
  const kacha = stockTotals ? stockTotals.kacha : 0;
  const pakka = stockTotals ? stockTotals.pakka : 0;
  const combined = stockTotals ? kacha + pakka : null;

  const positiveKacha = Math.max(0, kacha);
  const positivePakka = Math.max(0, pakka);
  const donutSum = positiveKacha + positivePakka;

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const kachaPct = donutSum > 0 ? positiveKacha / donutSum : 0;
  const pakkaPct = donutSum > 0 ? positivePakka / donutSum : 0;
  const kachaDash = kachaPct * circumference;
  const pakkaDash = pakkaPct * circumference;

  return (
    <Link
      to="/stock"
      className="flex flex-col justify-between rounded-2xl border border-line bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="mb-4 flex items-start justify-between gap-2">
        <BiText
          k="home.totalStockTitle"
          hiClassName="font-devanagari text-base font-bold text-ink"
          enClassName="text-xs font-medium text-muted"
        />
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest/10 text-forest">
          <Boxes className="h-4 w-4" />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* SVG Doughnut */}
        <div className="relative flex h-[120px] w-[120px] shrink-0 items-center justify-center">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="var(--bs-line)"
              strokeWidth="14"
            />
            {donutSum > 0 && (
              <>
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke="var(--bs-forest)"
                  strokeWidth="14"
                  strokeDasharray={`${kachaDash} ${circumference}`}
                  strokeDashoffset={0}
                />
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke="var(--bs-amber)"
                  strokeWidth="14"
                  strokeDasharray={`${pakkaDash} ${circumference}`}
                  strokeDashoffset={-kachaDash}
                />
              </>
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-lg font-black tabular-nums leading-tight text-ink">
              {combined !== null ? formatIndianNumber(combined) : '—'}
            </span>
            <BiText
              k="home.totalCombinedStock"
              hiClassName="text-[10px] font-semibold text-muted"
              enClassName="text-[10px] text-muted"
            />
          </div>
        </div>

        {/* Breakdown */}
        <div className="min-w-[140px] flex-1 space-y-3">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F5F7F5] px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-forest" />
              <BiText
                k="stock.totalKacha"
                hiClassName="text-xs font-bold text-ink"
                enClassName="text-[11px] text-muted"
              />
            </div>
            <span
              className={`text-sm font-black tabular-nums ${
                stockTotals && kacha < 0 ? 'text-danger' : 'text-ink'
              }`}
            >
              {stockTotals ? formatIndianNumber(kacha) : '—'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F5F7F5] px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" />
              <BiText
                k="stock.totalPakka"
                hiClassName="text-xs font-bold text-ink"
                enClassName="text-[11px] text-muted"
              />
            </div>
            <span
              className={`text-sm font-black tabular-nums ${
                stockTotals && pakka < 0 ? 'text-danger' : 'text-ink'
              }`}
            >
              {stockTotals ? formatIndianNumber(pakka) : '—'}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
