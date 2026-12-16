import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import brand from '@shared/brand.json';
import { useAuth } from '../context/AuthContext';
import { useDisplayMode } from '../context/DisplayModeContext';
import BiText from '../components/BiText';
import Logo from '../components/Logo';

const HERO_POINTS = ['auth.heroPoint1', 'auth.heroPoint2', 'auth.heroPoint3'];
const REMEMBER_MOBILE_KEY = 'bs_remembered_mobile';

function getStoredMobile() {
  try {
    const saved = localStorage.getItem(REMEMBER_MOBILE_KEY) || '';
    return saved.replace(/\D/g, '').slice(0, 10);
  } catch {
    return '';
  }
}

function mapLoginError(err) {
  if (!err) return { key: 'auth.errorGeneric' };
  if (err.code === 'ACCOUNT_LOCKED' || err.status === 429) {
    const lockedUntil = err.details?.lockedUntil;
    if (lockedUntil) {
      const diffMs = new Date(lockedUntil).getTime() - Date.now();
      if (Number.isFinite(diffMs) && diffMs > 0) {
        const minutes = Math.max(1, Math.ceil(diffMs / 60000));
        return { key: 'auth.errorLockedWithMinutes', values: { minutes } };
      }
    }
    return { key: 'auth.errorLockedGeneric' };
  }
  if (err.code === 'INVALID_CREDENTIALS' || err.status === 401) {
    return { key: 'auth.errorInvalidCredentials' };
  }
  if (!err.status || err.name === 'TypeError') {
    return { key: 'auth.errorNetwork' };
  }
  return { key: 'auth.errorGeneric' };
}

export default function LoginPage({ brandConfig = brand }) {
  const { t } = useTranslation();
  const { login, registrationMode } = useAuth() || {};
  const { mode, setMode } = useDisplayMode();
  const navigate = useNavigate();
  const submittingRef = useRef(false);

  const initialMobile = getStoredMobile();
  const [mobile, setMobile] = useState(initialMobile);
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [rememberMe, setRememberMe] = useState(Boolean(initialMobile));
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [errorState, setErrorState] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const isEnglishOnly = mode === 'en';
  const showTerms = brandConfig.showTerms === true;
  const allowPublicRegister =
    brandConfig.allowPublicRegister !== false &&
    (registrationMode === 'open' || registrationMode === 'invite');

  const handleRememberChange = (checked) => {
    setRememberMe(checked);
    if (!checked) {
      try {
        localStorage.removeItem(REMEMBER_MOBILE_KEY);
      } catch {
        // ignore storage errors
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;

    if (!/^[6-9]\d{9}$/.test(mobile)) {
      setErrorState({ key: 'auth.errorMobileInvalid' });
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setErrorState({ key: 'auth.errorPinInvalid' });
      return;
    }

    submittingRef.current = true;
    setErrorState(null);
    setSubmitting(true);
    try {
      const data = await login({ mobile, pin });
      try {
        if (rememberMe && mobile) {
          localStorage.setItem(REMEMBER_MOBILE_KEY, mobile);
        } else {
          localStorage.removeItem(REMEMBER_MOBILE_KEY);
        }
      } catch {
        // ignore storage errors
      }
      if (data?.user?.mustChangePin || data?.mustChangePin) {
        navigate('/change-pin', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      setErrorState(mapLoginError(err));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const languagePill = (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex items-center rounded-full border border-line bg-white p-1 shadow-sm"
    >
      <button
        type="button"
        onClick={() => setMode('bilingual')}
        aria-pressed={!isEnglishOnly}
        className={`min-h-[40px] rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brick ${
          !isEnglishOnly ? 'bg-brick text-white' : 'text-ink hover:bg-cream'
        }`}
      >
        हिंदी
      </button>
      <button
        type="button"
        onClick={() => setMode('en')}
        aria-pressed={isEnglishOnly}
        className={`min-h-[40px] rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brick ${
          isEnglishOnly ? 'bg-brick text-white' : 'text-ink hover:bg-cream'
        }`}
      >
        English
      </button>
    </div>
  );

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-cream text-ink lg:grid lg:grid-cols-2">
      {/* Desktop Left Panel (>=1024px) */}
      <aside className="hidden bg-forest px-10 py-10 text-cream lg:flex lg:flex-col lg:justify-between xl:px-16 xl:py-12">
        <div>
          <Logo variant="reversed" size={44} />
        </div>

        <div className="my-auto max-w-lg py-12">
          <BiText
            k="auth.heroHeadline"
            hiClassName="font-devanagari text-4xl font-bold leading-snug text-cream"
            enClassName="mt-3 text-base font-normal text-cream/85"
          />

          <ul className="mt-8 space-y-5">
            {HERO_POINTS.map((pointKey) => (
              <li key={pointKey} className="flex items-start gap-3">
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                <BiText
                  k={pointKey}
                  hiClassName="font-devanagari text-base font-semibold text-cream"
                  enClassName="text-sm font-normal text-cream/80"
                />
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-cream/75">{t('auth.copyright')}</p>
      </aside>

      {/* Right Panel (and stacked mobile/tablet layout <1024px) */}
      <main className="flex min-h-screen flex-col justify-between bg-cream px-4 py-4 sm:px-8 sm:py-8 lg:px-12 lg:py-8">
        {/* Mobile/Tablet compact header (<1024px) */}
        <header className="flex items-center justify-between gap-2 pb-4 lg:hidden">
          <Logo variant="full" size={38} />
          {languagePill}
        </header>

        {/* Desktop top-right language pill (>=1024px) */}
        <div className="hidden justify-end lg:flex">{languagePill}</div>

        {/* Centered Login Card */}
        <div className="my-auto flex w-full flex-col items-center py-2 sm:py-6">
          <div className="w-full max-w-[420px] rounded-lg24 border border-line bg-white p-6 shadow-card sm:p-10">
            <div className="mb-6">
              <BiText
                k="auth.loginTitle"
                hiClassName="font-devanagari text-2xl font-bold text-ink"
                enClassName="mt-0.5 text-sm font-medium text-muted"
              />
            </div>

            {errorState && (
              <div
                role="alert"
                aria-live="assertive"
                className="mb-4 rounded-sm14 border border-danger/30 bg-danger/10 px-4 py-3 text-danger"
              >
                <BiText
                  k={errorState.key}
                  values={errorState.values}
                  hiClassName="font-devanagari text-sm font-bold text-danger"
                  enClassName="text-xs font-medium text-danger/90"
                />
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="login-mobile" className="mb-1.5 block text-ink">
                  <BiText
                    k="auth.mobile"
                    layout="inline"
                    hiClassName="font-devanagari text-sm font-bold text-ink"
                    enClassName="text-xs font-medium text-muted"
                  />
                </label>
                <div className="flex items-center overflow-hidden rounded-sm14 border border-line bg-white focus-within:border-brick focus-within:ring-2 focus-within:ring-brick/20">
                  <span className="select-none px-3.5 text-base font-semibold text-ink">+91</span>
                  <span className="h-6 w-px bg-line" aria-hidden="true" />
                  <input
                    id="login-mobile"
                    name="mobile"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={10}
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder={t('auth.mobileExample')}
                    className="w-full min-w-0 bg-transparent px-3.5 py-2.5 text-base font-medium tracking-wide text-ink placeholder:text-placeholder focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-pin" className="mb-1.5 block text-ink">
                  <BiText
                    k="auth.pin"
                    layout="inline"
                    hiClassName="font-devanagari text-sm font-bold text-ink"
                    enClassName="text-xs font-medium text-muted"
                  />
                </label>
                <div className="flex items-center overflow-hidden rounded-sm14 border border-line bg-white focus-within:border-brick focus-within:ring-2 focus-within:ring-brick/20">
                  <input
                    id="login-pin"
                    name="pin"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="current-password"
                    maxLength={4}
                    required
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder={t('auth.pinPlaceholder')}
                    className="w-full min-w-0 bg-transparent px-3.5 py-2.5 text-lg font-bold tracking-[0.45em] text-ink placeholder:tracking-[0.3em] placeholder:text-placeholder focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    aria-pressed={showPin}
                    aria-label={showPin ? t('auth.hidePin') : t('auth.showPin')}
                    className="shrink-0 px-3.5 text-sm font-semibold text-brick hover:text-brick-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brick"
                  >
                    <BiText
                      k={showPin ? 'auth.hidePin' : 'auth.showPin'}
                      layout="inline"
                      hiClassName="font-devanagari text-sm font-bold"
                      enClassName="text-xs font-medium"
                    />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <label className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 text-ink">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => handleRememberChange(e.target.checked)}
                    className="h-4 w-4 min-h-0 rounded border-line text-brick accent-brick focus:ring-brick"
                  />
                  <BiText
                    k="auth.rememberMe"
                    layout="inline"
                    hiClassName="font-devanagari text-sm font-semibold text-ink"
                    enClassName="text-xs font-medium text-muted"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setShowForgotHelp((v) => !v)}
                  className="inline-flex min-h-[48px] items-center px-1 text-right text-brick hover:text-brick-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brick"
                >
                  <BiText
                    k="auth.forgotPin"
                    layout="inline"
                    hiClassName="font-devanagari text-sm font-semibold"
                    enClassName="text-xs font-medium"
                  />
                </button>
              </div>

              {showForgotHelp && (
                <div
                  role="region"
                  aria-label={t('auth.forgotPinTitle')}
                  className="rounded-sm14 border border-line bg-cream p-3.5 text-xs text-ink"
                >
                  <div className="flex items-start justify-between gap-2">
                    <BiText
                      k="auth.forgotPinTitle"
                      hiClassName="font-devanagari text-sm font-bold text-ink"
                      enClassName="text-xs font-semibold text-muted"
                    />
                    <button
                      type="button"
                      onClick={() => setShowForgotHelp(false)}
                      className="min-h-[32px] px-2 text-xs font-semibold text-brick hover:underline"
                    >
                      {t('auth.closeHelp')}
                    </button>
                  </div>
                  <p className="mt-1.5 leading-relaxed text-ink">
                    <BiText
                      k="auth.forgotPinStaff"
                      hiClassName="font-devanagari text-xs font-medium text-ink"
                      enClassName="text-[11px] text-muted"
                    />
                  </p>
                  <p className="mt-1.5 leading-relaxed text-ink">
                    <BiText
                      k="auth.forgotPinOwner"
                      layout="inline"
                      hiClassName="font-devanagari text-xs font-medium text-ink"
                      enClassName="text-[11px] text-muted"
                    />{' '}
                    <a
                      href={`tel:${String(brandConfig.supportContact || '').replace(/[^\d+]/g, '')}`}
                      className="inline min-h-0 font-semibold text-brick underline-offset-2 hover:underline"
                    >
                      {brandConfig.supportContact}
                    </a>
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[52px] w-full items-center justify-center rounded-sm14 bg-brick px-4 py-3 text-white shadow-sm transition-colors hover:bg-brick-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brick focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <BiText
                  k={submitting ? 'auth.loggingIn' : 'auth.loginButton'}
                  layout="inline"
                  hiClassName="font-devanagari text-base font-bold text-white"
                  enClassName="text-sm font-semibold text-white/90"
                />
              </button>
            </form>

            <p className="mt-4 text-center">
              <BiText
                k="auth.pinResetHelper"
                layout="inline"
                hiClassName="font-devanagari text-xs font-medium text-muted"
                enClassName="text-xs text-muted"
              />
            </p>

            {allowPublicRegister && (
              <div className="mt-5 border-t border-line pt-4 text-center">
                <Link
                  to="/register"
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-sm14 px-3 py-2 text-forest hover:bg-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest"
                >
                  <BiText
                    k="auth.newBhattaPrompt"
                    layout="inline"
                    hiClassName="font-devanagari text-sm font-medium text-ink"
                    enClassName="text-xs text-muted"
                  />
                  <BiText
                    k="auth.goToRegister"
                    layout="inline"
                    hiClassName="font-devanagari text-sm font-bold text-forest"
                    enClassName="text-xs font-semibold text-forest"
                  />
                </Link>
              </div>
            )}
          </div>

          {/* Mobile/Tablet collapsed highlights (<1024px) */}
          <details className="mt-5 w-full max-w-[420px] rounded-md18 border border-line bg-forest px-4 py-3 text-cream lg:hidden">
            <summary className="cursor-pointer list-none font-devanagari text-sm font-bold text-cream">
              <BiText
                k="auth.heroHeadline"
                hiClassName="font-devanagari text-sm font-bold text-cream"
                enClassName="text-xs font-normal text-cream/85"
              />
            </summary>
            <ul className="mt-3 space-y-2 border-t border-cream/15 pt-3">
              {HERO_POINTS.map((pointKey) => (
                <li key={pointKey} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                  <BiText
                    k={pointKey}
                    hiClassName="font-devanagari text-xs font-semibold text-cream"
                    enClassName="text-[11px] text-cream/80"
                  />
                </li>
              ))}
            </ul>
          </details>
        </div>

        {/* Footer / Terms flag */}
        <footer className="pt-4 text-center">
          {showTerms && (
            <p className="text-xs text-muted">
              <BiText
                k="auth.termsLine"
                layout="inline"
                hiClassName="font-devanagari text-xs font-medium text-muted"
                enClassName="text-xs text-muted"
              />
            </p>
          )}
        </footer>
      </main>
    </div>
  );
}
