import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogIn, KeyRound, Phone } from 'lucide-react';
import brand from '@shared/brand.json';
import { useAuth } from '../context/AuthContext';
import BiText from '../components/BiText';

export default function LoginPage() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const navigate = useNavigate();

  const [mobile, setMobile] = useState('');
  const [pin, setPin] = useState('');
  const [password, setPassword] = useState('');
  const [usePassword, setUsePassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(usePassword ? { mobile, password } : { mobile, pin });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-8">
      <div className="mx-auto w-full max-w-md rounded-2xl border-2 border-slate-200 bg-white p-6 shadow-md">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-black text-green-800">{brand.nameHi}</h1>
          <p className="text-sm font-bold text-slate-600">{brand.name}</p>
          <p className="mt-1 text-xs text-slate-500">{brand.taglineHi}</p>
        </div>

        <div className="mb-5">
          <BiText
            k="auth.loginTitle"
            hiClassName="text-xl font-extrabold text-slate-900"
            enClassName="text-xs font-semibold text-slate-500"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-mobile" className="mb-1.5 flex items-center gap-2 text-slate-800">
              <Phone className="h-4 w-4 text-green-700" />
              <BiText k="auth.mobile" layout="inline" />
            </label>
            <input
              id="login-mobile"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              required
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))}
              placeholder={t('auth.mobilePlaceholder')}
              className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-lg font-bold tracking-wider focus:border-green-700 focus:outline-none"
            />
          </div>

          {!usePassword ? (
            <div>
              <label htmlFor="login-pin" className="mb-1.5 flex items-center gap-2 text-slate-800">
                <KeyRound className="h-4 w-4 text-green-700" />
                <BiText k="auth.pin" layout="inline" />
              </label>
              <input
                id="login-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder={t('auth.pinPlaceholder')}
                className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-center text-2xl font-black tracking-[0.5em] focus:border-green-700 focus:outline-none"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="login-password" className="mb-1.5 block text-slate-800">
                <BiText k="auth.passwordOptional" layout="inline" />
              </label>
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-lg focus:border-green-700 focus:outline-none"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => setUsePassword((v) => !v)}
            className="w-full rounded-xl border border-slate-300 bg-slate-100 px-4 py-2 text-center text-slate-800"
          >
            <BiText
              k={usePassword ? 'auth.usePin' : 'auth.usePassword'}
              layout="inline"
              hiClassName="text-sm font-bold"
              enClassName="text-xs"
            />
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-green-700 px-4 py-3 text-white shadow hover:bg-green-800 disabled:opacity-60"
          >
            <LogIn className="h-5 w-5" />
            <BiText
              k="auth.loginButton"
              layout="inline"
              hiClassName="text-lg font-extrabold"
              enClassName="text-xs text-green-100"
            />
          </button>
        </form>

        <div className="mt-5 border-t border-slate-200 pt-4 text-center">
          <Link
            to="/register"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl px-4 py-2 text-green-800 hover:bg-green-50"
          >
            <BiText
              k="auth.goToRegister"
              hiClassName="text-base font-bold"
              enClassName="text-xs"
            />
          </Link>
        </div>
      </div>
    </div>
  );
}
