import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BiText from './BiText';

export default function EmptyMasterHint({ titleKey, addTo }) {
  const { activeRole } = useAuth() || {};
  const canManage = activeRole === 'owner' || activeRole === 'accountant';

  return (
    <div className="space-y-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-center">
      {titleKey && (
        <BiText
          k={titleKey}
          hiClassName="text-base font-extrabold text-slate-900"
          enClassName="text-[13px] font-semibold text-slate-700"
        />
      )}
      {canManage ? (
        <Link
          to={addTo}
          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-green-800 px-4 py-2 text-white shadow"
        >
          <Plus className="h-4 w-4" />
          <BiText
            k="common.add"
            layout="inline"
            hiClassName="text-base font-extrabold"
            enClassName="text-[13px] text-green-50"
          />
        </Link>
      ) : (
        <BiText
          k="common.askOwnerToAdd"
          hiClassName="text-base font-bold text-amber-950"
          enClassName="text-[13px] font-semibold text-amber-900"
        />
      )}
    </div>
  );
}
