import { useState, useEffect, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ShoppingCart, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { apiRequest } from '../api/client';
import { formatRupees } from '../utils/money';
import BiText from '../components/BiText';

export default function PartyDetailPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/parties/${id}/ledger`);
      setData(res);
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const party = data?.party;
  const bal = party?.balancePaise || 0;
  const balTone =
    bal > 0
      ? 'border-red-300 bg-red-50 text-red-800'
      : bal < 0
        ? 'border-green-700 bg-green-50 text-green-900'
        : 'border-slate-300 bg-white text-slate-800';
  const balLabelKey = bal > 0 ? 'parties.due' : bal < 0 ? 'parties.advance' : 'parties.settled';

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <Link
          to="/parties"
          className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">{party?.name || t('parties.ledgerTitle')}</h1>
          {party?.mobile && <p className="text-[13px] font-semibold text-slate-600">{party.mobile}</p>}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 px-3 py-2 text-base font-bold text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <BiText k="common.loading" hiClassName="text-base font-semibold text-slate-700" />
        </div>
      ) : party ? (
        <>
          <div className={`rounded-2xl border-2 p-4 shadow-sm ${balTone}`}>
            <BiText k={balLabelKey} hiClassName="text-base font-bold" enClassName="text-[13px] font-semibold" />
            <p className="mt-1 text-3xl font-black tabular-nums">{formatRupees(Math.abs(bal))}</p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Link
              to={`/sales/new?partyId=${party.id}`}
              className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl bg-green-800 px-2 py-2 text-white shadow"
            >
              <ShoppingCart className="h-4 w-4" />
              <BiText k="sales.title" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[12px] text-green-100" />
            </Link>
            <Link
              to={`/parties/${party.id}/payment?type=receipt`}
              className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border-2 border-green-800 bg-green-50 px-2 py-2 text-green-950"
            >
              <ArrowDownLeft className="h-4 w-4" />
              <BiText k="parties.receiveMoney" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[12px]" />
            </Link>
            <Link
              to={`/parties/${party.id}/payment?type=refund`}
              className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border-2 border-amber-700 bg-amber-50 px-2 py-2 text-amber-950"
            >
              <ArrowUpRight className="h-4 w-4" />
              <BiText k="parties.refundMoney" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[12px]" />
            </Link>
          </div>

          <div className="space-y-2.5 rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
            <BiText k="parties.ledgerTitle" layout="inline" hiClassName="text-base font-extrabold text-slate-900" enClassName="text-[13px] text-slate-600" />
            {(data?.transactions || []).length === 0 ? (
              <BiText k="labour.noLedger" hiClassName="text-base text-slate-600" enClassName="text-[13px] text-slate-500" />
            ) : (
              <div className="divide-y divide-slate-200">
                {data.transactions.map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between py-2.5">
                    <div>
                      <p className="text-base font-bold text-slate-900">{tx.entryDate}</p>
                      <p className="text-[13px] font-semibold text-slate-600">{tx.narration}</p>
                    </div>
                    <div className="text-right">
                      <p className={`text-base font-black ${tx.debitPaise > 0 ? 'text-red-700' : 'text-green-800'}`}>
                        {tx.debitPaise > 0 ? `+${formatRupees(tx.debitPaise)}` : `-${formatRupees(tx.creditPaise)}`}
                      </p>
                      <p className="text-[13px] font-bold text-slate-600">
                        {formatRupees(tx.runningBalancePaise)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
