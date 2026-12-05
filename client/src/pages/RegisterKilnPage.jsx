import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BiText from '../components/BiText';

const KILN_TYPES = ['BTK', 'zigzag', 'high_draft', 'vertical_shaft', 'hoffman', 'other'];

export default function RegisterKilnPage() {
  const { t } = useTranslation();
  const { registerKiln } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    kilnName: '',
    kilnType: 'BTK',
    location: '',
    ownerName: '',
    mobile: '',
    pin: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload = { ...form };
      if (!payload.password) delete payload.password;
      await registerKiln(payload);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto w-full max-w-md rounded-2xl border-2 border-slate-200 bg-white p-6 shadow-md">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-green-700 text-white">
            <Building2 className="h-6 w-6" />
          </div>
          <BiText
            k="auth.registerTitle"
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
            <label htmlFor="reg-kiln" className="mb-1 block">
              <BiText k="auth.kilnName" layout="inline" />
            </label>
            <input
              id="reg-kiln"
              type="text"
              required
              value={form.kilnName}
              onChange={(e) => setForm({ ...form, kilnName: e.target.value })}
              className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-base font-semibold focus:border-green-700 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-type" className="mb-1 block">
              <BiText k="auth.kilnType" layout="inline" />
            </label>
            <select
              id="reg-type"
              value={form.kilnType}
              onChange={(e) => setForm({ ...form, kilnType: e.target.value })}
              className="w-full rounded-xl border-2 border-slate-300 bg-white px-4 py-3 text-base font-semibold focus:border-green-700 focus:outline-none"
            >
              {KILN_TYPES.map((kt) => (
                <option key={kt} value={kt}>
                  {t(`kilnTypes.${kt}`, { lng: 'hi' })} / {t(`kilnTypes.${kt}`, { lng: 'en' })}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="reg-location" className="mb-1 block">
              <BiText k="auth.location" layout="inline" />
            </label>
            <input
              id="reg-location"
              type="text"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-base focus:border-green-700 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-owner" className="mb-1 block">
              <BiText k="auth.ownerName" layout="inline" />
            </label>
            <input
              id="reg-owner"
              type="text"
              required
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
              className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-base font-semibold focus:border-green-700 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-mobile" className="mb-1 block">
              <BiText k="auth.mobile" layout="inline" />
            </label>
            <input
              id="reg-mobile"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              required
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value.replace(/\D/g, '') })}
              className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-lg font-bold tracking-wider focus:border-green-700 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-pin" className="mb-1 block">
              <BiText k="auth.pin" layout="inline" />
            </label>
            <input
              id="reg-pin"
              type="password"
              inputMode="numeric"
              maxLength={4}
              required
              value={form.pin}
              onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, '') })}
              className="w-full rounded-xl border-2 border-slate-300 px-4 py-3 text-center text-2xl font-black tracking-[0.5em] focus:border-green-700 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[54px] w-full items-center justify-center rounded-xl bg-green-700 px-4 py-3 text-white shadow hover:bg-green-800 disabled:opacity-60"
          >
            <BiText
              k="auth.registerButton"
              layout="inline"
              hiClassName="text-lg font-extrabold"
              enClassName="text-xs text-green-100"
            />
          </button>
        </form>

        <div className="mt-5 border-t border-slate-200 pt-4 text-center">
          <Link
            to="/login"
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl px-4 py-2 text-green-800 hover:bg-green-50"
          >
            <BiText k="auth.goToLogin" hiClassName="text-base font-bold" enClassName="text-xs" />
          </Link>
        </div>
      </div>
    </div>
  );
}
