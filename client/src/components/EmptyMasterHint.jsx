import { Link } from 'react-router-dom';
import { Layers, Plus, UserPlus, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BiText from './BiText';

export default function EmptyMasterHint({
  titleKey,
  descriptionKey = null,
  addTo,
  actionLabelKey = null,
  variant = 'master',
}) {
  const { activeRole } = useAuth() || {};
  const canManage = activeRole === 'owner' || activeRole === 'accountant';
  const isWorker = variant === 'worker';
  const IconBadge = isWorker ? Users : Layers;
  const ActionIcon = isWorker ? UserPlus : Plus;
  const resolvedActionKey = actionLabelKey || (isWorker ? 'emptyState.addWorker' : 'emptyState.addItem');

  return (
    <div
      data-testid={`empty-state-${variant}`}
      className="flex flex-col items-center gap-4 rounded-2xl border border-[#E5EAE6] bg-[#F5F7F5]/90 px-5 py-8 text-center shadow-sm"
    >
      <div className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-2xl bg-[#17633D]/10 text-[#17633D]">
        <IconBadge className="h-7 w-7" />
      </div>

      <div className="flex w-full flex-col items-center gap-2">
        {titleKey && (
          <h3 className="block w-full text-lg font-semibold leading-snug text-[#243129]">
            <BiText
              k={titleKey}
              className="items-center"
              hiClassName="text-lg font-semibold leading-snug text-[#243129]"
              enClassName="text-xs font-medium text-[#68736C]"
            />
          </h3>
        )}
        {descriptionKey && (
          <p className="block w-full max-w-sm text-sm leading-relaxed text-gray-500">
            <BiText
              k={descriptionKey}
              className="items-center"
              hiClassName="text-sm leading-relaxed text-gray-500"
              enClassName="text-xs leading-relaxed text-gray-500"
            />
          </p>
        )}
      </div>

      {canManage ? (
        <Link
          to={addTo}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#17633D] px-5 py-2.5 text-white shadow-sm transition-colors hover:bg-[#104A31]"
        >
          <ActionIcon className="h-4 w-4 shrink-0" />
          <BiText
            k={resolvedActionKey}
            layout="inline"
            hiClassName="text-sm font-bold text-white"
            enClassName="text-xs font-medium text-green-100"
          />
        </Link>
      ) : (
        <p className="block w-full max-w-sm text-sm font-semibold text-[#243129]">
          <BiText
            k="common.askOwnerToAdd"
            className="items-center"
            hiClassName="text-sm font-bold text-[#243129]"
            enClassName="text-xs font-medium text-[#68736C]"
          />
        </p>
      )}
    </div>
  );
}
