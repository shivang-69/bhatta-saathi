import { useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw } from 'lucide-react';
import BiText from './BiText';

export function hasUnsavedFormInput() {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector('[data-unsaved="true"]'));
}

export default function PwaUpdateBanner() {
  const [blockedMsg, setBlockedMsg] = useState(false);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  const handleUpdate = () => {
    if (hasUnsavedFormInput()) {
      setBlockedMsg(true);
      return;
    }
    setBlockedMsg(false);
    updateServiceWorker(true);
  };

  return (
    <div className="border-b-2 border-amber-500 bg-amber-50 px-3 py-2 text-amber-950">
      <div className="mx-auto flex max-w-lg items-center justify-between gap-2">
        <div className="min-w-0">
          <BiText k="pwa.updateAvailable" hiClassName="text-sm font-bold" enClassName="text-[12px] font-semibold" />
          {blockedMsg && (
            <BiText k="pwa.saveFirst" hiClassName="text-xs font-bold text-red-800" enClassName="text-[11px] text-red-700" />
          )}
        </div>
        <button
          type="button"
          onClick={handleUpdate}
          className="flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-xl bg-green-800 px-3 text-white shadow"
        >
          <RefreshCw className="h-4 w-4" />
          <BiText k="pwa.updateNow" layout="inline" hiClassName="text-sm font-bold" enClassName="text-[12px] text-green-50" />
        </button>
      </div>
    </div>
  );
}
