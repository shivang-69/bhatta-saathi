import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Languages, LogOut, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayMode } from '../context/DisplayModeContext';
import { apiRequest } from '../api/client';
import BiText from '../components/BiText';

const MODE_OPTIONS = [
  { value: 'bilingual', key: 'settings.modeBilingual' },
  { value: 'hi', key: 'settings.modeHi' },
  { value: 'en', key: 'settings.modeEn' },
];

export default function SettingsPage() {
  const { t } = useTranslation();
  const { user, activeKiln, activeRole, logout, updateDisplayMode } = useAuth();
  const { mode } = useDisplayMode();
  const navigate = useNavigate();

  const [staff, setStaff] = useState([]);
  const [staffForm, setStaffForm] = useState({ name: '', mobile: '', pin: '', role: 'munshi' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (activeRole === 'owner') {
      apiRequest('/users')
        .then((data) => setStaff(data.users || []))
        .catch(() => {});
    }
  }, [activeRole]);

  const handleModeChange = async (nextMode) => {
    setMessage('');
    await updateDisplayMode(nextMode);
    setMessage(t('settings.saved'));
  };

  const handleAddStaff = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const data = await apiRequest('/users', {
        method: 'POST',
        body: JSON.stringify(staffForm),
      });
      setStaff((prev) => [...prev, data.user]);
      setStaffForm({ name: '', mobile: '', pin: '', role: 'munshi' });
      setMessage(t('settings.saved'));
    } catch (err) {
      setError(err.message || t('common.errorGeneric'));
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <section className="space-y-5">
      <BiText
        k="settings.title"
        hiClassName="text-xl font-extrabold text-slate-900"
        enClassName="text-xs font-semibold text-slate-500"
      />

      {message && (
        <div className="rounded-xl border-2 border-green-600 bg-green-50 p-3 text-sm font-bold text-green-900">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border-2 border-red-600 bg-red-50 p-3 text-sm font-bold text-red-900">
          {error}
        </div>
      )}

      {/* Display Mode Selector */}
      <div className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <Languages className="h-5 w-5 text-green-700" />
          <BiText k="settings.languageMode" layout="inline" />
        </div>
        <div className="grid grid-cols-1 gap-2.5">
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleModeChange(opt.value)}
              className={`flex min-h-[50px] items-center justify-between rounded-xl border-2 px-4 py-2.5 text-left font-bold ${
                mode === opt.value
                  ? 'border-green-700 bg-green-50 text-green-900'
                  : 'border-slate-200 bg-white text-slate-800'
              }`}
            >
              <BiText k={opt.key} layout="inline" />
              {mode === opt.value && <span className="text-green-700">✓</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Kiln & Role Info */}
      <div className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm space-y-2">
        <BiText k="settings.kilnInfo" layout="inline" />
        <p className="text-base font-bold text-slate-900">
          {activeKiln?.name} ({activeKiln?.kilnType})
        </p>
        <div className="text-sm text-slate-700">
          <BiText k="settings.yourRole" layout="inline" hiClassName="text-sm font-bold" />:{' '}
          <BiText
            k={`roles.${activeRole || 'owner'}`}
            layout="inline"
            hiClassName="text-sm font-bold text-green-800"
          />
        </div>
        <p className="text-xs text-slate-500">
          {user?.name} • {user?.mobile}
        </p>
      </div>

      {/* Owner-only Staff Management */}
      {activeRole === 'owner' && (
        <div className="rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-green-700" />
            <BiText k="settings.staffTitle" layout="inline" />
          </div>

          <form onSubmit={handleAddStaff} className="space-y-3">
            <input
              type="text"
              required
              placeholder={t('settings.staffName')}
              value={staffForm.name}
              onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
              className="w-full rounded-xl border-2 border-slate-300 px-3 py-2.5 text-base"
            />
            <input
              type="tel"
              inputMode="numeric"
              maxLength={10}
              required
              placeholder={t('auth.mobilePlaceholder')}
              value={staffForm.mobile}
              onChange={(e) =>
                setStaffForm({ ...staffForm, mobile: e.target.value.replace(/\D/g, '') })
              }
              className="w-full rounded-xl border-2 border-slate-300 px-3 py-2.5 text-base font-bold"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                required
                placeholder={t('auth.pin')}
                value={staffForm.pin}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, pin: e.target.value.replace(/\D/g, '') })
                }
                className="w-full rounded-xl border-2 border-slate-300 px-3 py-2.5 text-center text-lg font-bold"
              />
              <select
                value={staffForm.role}
                onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
                className="w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2.5 text-base font-bold"
              >
                <option value="munshi">{t('roles.munshi')}</option>
                <option value="accountant">{t('roles.accountant')}</option>
              </select>
            </div>
            <button
              type="submit"
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-green-700 px-4 py-2.5 text-white font-bold"
            >
              <BiText k="settings.addStaff" layout="inline" enClassName="text-xs text-green-100" />
            </button>
          </form>

          {staff.length > 0 && (
            <div className="border-t border-slate-200 pt-3 space-y-2">
              <BiText k="settings.staffList" layout="inline" hiClassName="text-sm font-bold" />
              <ul className="space-y-1.5">
                {staff.map((s) => (
                  <li
                    key={s.membershipId}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm"
                  >
                    <span className="font-bold text-slate-900">
                      {s.name} ({s.mobile})
                    </span>
                    <BiText
                      k={`roles.${s.role}`}
                      layout="inline"
                      hiClassName="text-xs font-bold text-green-800"
                      enClassName="text-[11px] text-slate-500"
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Logout */}
      <button
        type="button"
        onClick={handleLogout}
        className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border-2 border-red-600 bg-red-50 px-4 py-3 text-red-900"
      >
        <LogOut className="h-5 w-5" />
        <BiText k="auth.logout" layout="inline" />
      </button>
    </section>
  );
}
