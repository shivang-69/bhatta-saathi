import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BiText from '../components/BiText';
import Logo from '../components/Logo';

export default function ChangePinPage() {
  const { t } = useTranslation();
  const { changePin, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [errorText, setErrorText] = useState('');

  const sanitizeDigits = (val) => val.replace(/\D/g, '').slice(0, 4);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setErrorKey('');
    setErrorText('');

    if (!/^\d{4}$/.test(currentPin) || !/^\d{4}$/.test(newPin)) {
      setErrorKey('auth.errorPinInvalid');
      return;
    }
    if (newPin !== confirmPin) {
      setErrorKey('auth.errorPinMismatch');
      return;
    }

    setSubmitting(true);
    try {
      await changePin(currentPin, newPin);
      navigate('/', { replace: true });
    } catch (err) {
      if (err?.code === 'PIN_TOO_WEAK') {
        setErrorKey('auth.errorPinTooWeak');
      } else if (err?.code === 'PIN_SAME_AS_OLD') {
        setErrorKey('auth.errorPinSameAsOld');
      } else if (err?.code === 'INVALID_CREDENTIALS') {
        setErrorKey('auth.errorInvalidCredentials');
      } else if (err?.code === 'ACCOUNT_LOCKED') {
        setErrorKey('auth.errorLockedGeneric');
      } else {
        setErrorText(err?.message || t('common.errorGeneric'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F7F5] p-4">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-[#E5EAE6] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center justify-between">
          <Logo variant="full" />
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/login', { replace: true });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAE6] bg-white px-3 py-1.5 text-xs font-bold text-[#68736C] hover:bg-[#F5F7F5]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <BiText k="auth.logout" layout="inline" />
          </button>
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#17633D]">
            <KeyRound className="h-5 w-5" />
            <BiText
              k="auth.changePinTitle"
              layout="inline"
              hiClassName="text-xl font-extrabold text-[#243129]"
              enClassName="text-xs font-semibold text-[#68736C]"
            />
          </div>
          <BiText
            k="auth.changePinSubtitle"
            className="block"
            hiClassName="text-xs font-medium text-[#68736C]"
            enClassName="text-xs text-[#68736C]/80"
          />
        </div>

        {(errorKey || errorText) && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-900">
            {errorKey ? <BiText k={errorKey} layout="inline" /> : errorText}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="current-pin" className="mb-1 block text-xs font-bold text-[#243129]">
              <BiText k="auth.currentPin" layout="inline" />
            </label>
            <input
              id="current-pin"
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={currentPin}
              onChange={(e) => setCurrentPin(sanitizeDigits(e.target.value))}
              placeholder="••••"
              className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-base font-bold tracking-widest text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
            />
          </div>

          <div>
            <label htmlFor="new-pin" className="mb-1 block text-xs font-bold text-[#243129]">
              <BiText k="auth.newPin" layout="inline" />
            </label>
            <input
              id="new-pin"
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={newPin}
              onChange={(e) => setNewPin(sanitizeDigits(e.target.value))}
              placeholder="••••"
              className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-base font-bold tracking-widest text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
            />
          </div>

          <div>
            <label htmlFor="confirm-pin" className="mb-1 block text-xs font-bold text-[#243129]">
              <BiText k="auth.confirmNewPin" layout="inline" />
            </label>
            <input
              id="confirm-pin"
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={confirmPin}
              onChange={(e) => setConfirmPin(sanitizeDigits(e.target.value))}
              placeholder="••••"
              className="w-full rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2.5 text-base font-bold tracking-widest text-[#243129] focus:border-[#17633D] focus:outline-none focus:ring-2 focus:ring-[#17633D]/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#17633D] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#104A31] disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            <BiText k={submitting ? 'auth.changingPin' : 'auth.changePinButton'} layout="inline" />
          </button>
        </form>
      </div>
    </main>
  );
}
