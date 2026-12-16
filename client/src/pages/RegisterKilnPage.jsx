import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Boxes, ChevronDown, Factory, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDisplayMode } from '../context/DisplayModeContext';
import BiText from '../components/BiText';
import Logo from '../components/Logo';

const KILN_TYPES = ['BTK', 'zigzag', 'high_draft', 'vertical_shaft', 'hoffman', 'other'];

const BENEFIT_POINTS = [
  { key: 'auth.registerPoint1', icon: Factory },
  { key: 'auth.registerPoint2', icon: Users },
  { key: 'auth.registerPoint3', icon: Boxes },
];

export default function RegisterKilnPage() {
  const { t } = useTranslation();
  const { registerKiln, registrationMode } = useAuth() || {};
  const isInviteMode = registrationMode === 'invite';
  const isClosedMode = registrationMode === 'closed';
  const { mode, setMode } = useDisplayMode();
  const navigate = useNavigate();
  const submittingRef = useRef(false);

  const [form, setForm] = useState({
    kilnName: '',
    kilnType: 'BTK',
    location: '',
    ownerName: '',
    mobile: '',
    pin: '',
    password: '',
    inviteCode: '',
  });
  const [showPin, setShowPin] = useState(false);
  const [errorState, setErrorState] = useState(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isEnglishOnly = mode === 'en';

  const validateForm = () => {
    if (isClosedMode) {
      return { key: 'auth.errorRegistrationClosed' };
    }
    if (isInviteMode && !form.inviteCode.trim()) {
      return { key: 'auth.errorInviteCodeRequired' };
    }
    if (form.kilnName.trim().length < 2) {
      return { key: 'auth.errorKilnNameRequired' };
    }
    if (form.ownerName.trim().length < 2) {
      return { key: 'auth.errorOwnerNameRequired' };
    }
    if (!/^[6-9]\d{9}$/.test(form.mobile.trim())) {
      return { key: 'auth.errorMobileInvalid' };
    }
    if (!/^\d{4}$/.test(form.pin.trim())) {
      return { key: 'auth.errorPinInvalid' };
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const validationErr = validateForm();
    if (validationErr) {
      setErrorState(validationErr);
      return;
    }

    submittingRef.current = true;
    setErrorState(null);
    setSubmitting(true);
    try {
      const payload = {
        kilnName: form.kilnName.trim(),
        kilnType: form.kilnType,
        location: form.location.trim(),
        ownerName: form.ownerName.trim(),
        mobile: form.mobile.trim(),
        pin: form.pin.trim(),
      };
      if (form.password) payload.password = form.password;
      if (isInviteMode) {
        payload.inviteCode = form.inviteCode.trim();
      }
      await registerKiln(payload);
      setSuccess(true);
      navigate('/', { replace: true });
    } catch (err) {
      if (err?.code === 'PIN_TOO_WEAK') {
        setErrorState({ key: 'auth.errorPinTooWeak' });
      } else if (err?.code === 'INVALID_INVITE') {
        setErrorState({ key: 'auth.errorInvalidInvite' });
      } else if (err?.code === 'REGISTRATION_CLOSED') {
        setErrorState({ key: 'auth.errorRegistrationClosed' });
      } else {
        setErrorState({ message: err.message || t('common.errorGeneric') });
      }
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
    <div className="min-h-screen w-full overflow-x-hidden bg-cream text-ink lg:grid lg:h-screen lg:grid-cols-2 lg:overflow-hidden">
      {/* Desktop Left Panel (>=1024px, fixed 100vh) */}
      <aside className="hidden bg-forest px-10 py-10 text-cream lg:flex lg:h-full lg:flex-col lg:justify-between lg:overflow-hidden xl:px-16 xl:py-12">
        <div>
          <Logo variant="reversed" size={44} />
        </div>

        <div className="my-auto max-w-lg py-12">
          <BiText
            k="auth.registerHeroHeadline"
            hiClassName="font-devanagari text-4xl font-bold leading-snug text-cream"
            enClassName="mt-3 text-base font-normal text-cream/85"
          />
          <div className="mt-4">
            <BiText
              k="auth.registerHeroSubline"
              hiClassName="font-devanagari text-base font-medium leading-relaxed text-cream/90"
              enClassName="mt-1 text-sm font-normal text-cream/75"
            />
          </div>

          <ul className="mt-8 space-y-5">
            {BENEFIT_POINTS.map(({ key, icon: Icon }) => (
              <li key={key} className="flex items-start gap-3.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-accent">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <BiText
                  k={key}
                  hiClassName="font-devanagari text-base font-semibold text-cream"
                  enClassName="text-sm font-normal text-cream/80"
                />
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-cream/75">{t('auth.copyright')}</p>
      </aside>

      {/* Right Panel (scrollable on desktop; stacked natural scroll <1024px) */}
      <main className="flex min-h-screen flex-col justify-between bg-cream px-4 py-4 sm:px-8 sm:py-8 lg:h-full lg:min-h-0 lg:justify-start lg:overflow-y-auto lg:overflow-x-hidden lg:px-12 lg:py-0">
        {/* Mobile/Tablet compact header (<1024px) */}
        <header className="space-y-3 pb-4 lg:hidden">
          <div className="flex items-center justify-between gap-2">
            <Logo variant="full" size={38} />
            {languagePill}
          </div>
          <div className="rounded-md18 bg-forest px-4 py-3.5 text-cream">
            <BiText
              k="auth.registerHeroHeadline"
              hiClassName="font-devanagari text-lg font-bold leading-snug text-cream"
              enClassName="mt-0.5 text-xs font-normal text-cream/85"
            />
            <div className="mt-1">
              <BiText
                k="auth.registerHeroSubline"
                hiClassName="font-devanagari text-xs font-medium text-cream/90"
                enClassName="text-[11px] text-cream/75"
              />
            </div>
          </div>
        </header>

        {/* Desktop sticky top-right language pill (>=1024px) */}
        <div className="sticky top-0 z-10 hidden justify-end bg-cream/95 py-6 backdrop-blur-sm lg:flex">
          {languagePill}
        </div>

        {/* Centered Registration Card */}
        <div className="my-auto flex w-full flex-col items-center py-2 sm:py-4 lg:pb-10">
          <div className="w-full max-w-[460px] rounded-lg24 border border-line bg-white p-6 shadow-card sm:p-9">
            <div className="mb-6">
              <BiText
                k="auth.registerTitle"
                hiClassName="font-devanagari text-2xl font-bold text-ink"
                enClassName="mt-0.5 text-sm font-medium text-muted"
              />
              <div className="mt-1.5">
                <BiText
                  k="auth.registerSubtitle"
                  hiClassName="font-devanagari text-sm font-medium text-muted"
                  enClassName="text-xs font-normal text-muted"
                />
              </div>
            </div>

            {errorState && (
              <div
                role="alert"
                aria-live="assertive"
                className="mb-5 rounded-sm14 border border-danger/30 bg-danger/10 px-4 py-3 text-danger"
              >
                {errorState.key ? (
                  <BiText
                    k={errorState.key}
                    hiClassName="font-devanagari text-sm font-bold text-danger"
                    enClassName="text-xs font-medium text-danger/90"
                  />
                ) : (
                  <span className="text-sm font-semibold">{errorState.message}</span>
                )}
              </div>
            )}

            {success && (
              <div
                role="status"
                aria-live="polite"
                className="mb-5 rounded-sm14 border border-forest/30 bg-forest/10 px-4 py-3 text-forest"
              >
                <BiText
                  k="auth.registerSuccess"
                  hiClassName="font-devanagari text-sm font-bold text-forest"
                  enClassName="text-xs font-medium text-forest/90"
                />
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6" noValidate>
              {/* SECTION A — KILN DETAILS */}
              <fieldset disabled={submitting} className="space-y-4">
                <legend className="mb-1 border-b border-line pb-2 w-full">
                  <BiText
                    k="auth.kilnDetailsSection"
                    layout="inline"
                    hiClassName="font-devanagari text-xs font-bold uppercase tracking-wider text-forest"
                    enClassName="text-[11px] font-semibold uppercase tracking-wider text-muted"
                  />
                </legend>

                <div>
                  <label htmlFor="reg-kiln" className="mb-1.5 flex items-baseline gap-1 text-ink">
                    <BiText
                      k="auth.kilnName"
                      layout="inline"
                      hiClassName="font-devanagari text-sm font-bold text-ink"
                      enClassName="text-xs font-medium text-muted"
                    />
                    <span className="text-danger" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="reg-kiln"
                    name="kilnName"
                    type="text"
                    required
                    value={form.kilnName}
                    onChange={(e) => setForm({ ...form, kilnName: e.target.value })}
                    placeholder={t('auth.kilnNamePlaceholder')}
                    className="w-full rounded-sm14 border border-line bg-white px-3.5 py-2.5 text-base font-medium text-ink placeholder:text-placeholder focus:border-brick focus:outline-none focus:ring-2 focus:ring-brick/20 disabled:bg-cream/50"
                  />
                </div>

                <div>
                  <label htmlFor="reg-type" className="mb-1.5 flex items-baseline gap-1 text-ink">
                    <BiText
                      k="auth.kilnType"
                      layout="inline"
                      hiClassName="font-devanagari text-sm font-bold text-ink"
                      enClassName="text-xs font-medium text-muted"
                    />
                    <span className="text-danger" aria-hidden="true">*</span>
                  </label>
                  <div className="relative">
                    <select
                      id="reg-type"
                      name="kilnType"
                      value={form.kilnType}
                      onChange={(e) => setForm({ ...form, kilnType: e.target.value })}
                      className="w-full appearance-none rounded-sm14 border border-line bg-white px-3.5 py-2.5 pr-10 text-base font-medium text-ink focus:border-brick focus:outline-none focus:ring-2 focus:ring-brick/20 disabled:bg-cream/50"
                    >
                      {KILN_TYPES.map((kt) => (
                        <option key={kt} value={kt}>
                          {isEnglishOnly
                            ? t(`kilnTypes.${kt}`, { lng: 'en' })
                            : mode === 'hi'
                              ? t(`kilnTypes.${kt}`, { lng: 'hi' })
                              : `${t(`kilnTypes.${kt}`, { lng: 'hi' })} / ${t(`kilnTypes.${kt}`, { lng: 'en' })}`}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                      aria-hidden="true"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-location" className="mb-1.5 block text-ink">
                    <BiText
                      k="auth.location"
                      layout="inline"
                      hiClassName="font-devanagari text-sm font-bold text-ink"
                      enClassName="text-xs font-medium text-muted"
                    />
                  </label>
                  <input
                    id="reg-location"
                    name="location"
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder={t('auth.locationPlaceholder')}
                    className="w-full rounded-sm14 border border-line bg-white px-3.5 py-2.5 text-base font-medium text-ink placeholder:text-placeholder focus:border-brick focus:outline-none focus:ring-2 focus:ring-brick/20 disabled:bg-cream/50"
                  />
                </div>
              </fieldset>

              {/* SECTION B — OWNER ACCOUNT */}
              <fieldset disabled={submitting} className="space-y-4">
                <legend className="mb-1 border-b border-line pb-2 w-full">
                  <BiText
                    k="auth.ownerAccountSection"
                    layout="inline"
                    hiClassName="font-devanagari text-xs font-bold uppercase tracking-wider text-forest"
                    enClassName="text-[11px] font-semibold uppercase tracking-wider text-muted"
                  />
                </legend>

                <div>
                  <label htmlFor="reg-owner" className="mb-1.5 flex items-baseline gap-1 text-ink">
                    <BiText
                      k="auth.ownerName"
                      layout="inline"
                      hiClassName="font-devanagari text-sm font-bold text-ink"
                      enClassName="text-xs font-medium text-muted"
                    />
                    <span className="text-danger" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="reg-owner"
                    name="ownerName"
                    type="text"
                    required
                    value={form.ownerName}
                    onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                    placeholder={t('auth.ownerNamePlaceholder')}
                    className="w-full rounded-sm14 border border-line bg-white px-3.5 py-2.5 text-base font-medium text-ink placeholder:text-placeholder focus:border-brick focus:outline-none focus:ring-2 focus:ring-brick/20 disabled:bg-cream/50"
                  />
                </div>

                <div>
                  <label htmlFor="reg-mobile" className="mb-1.5 flex items-baseline gap-1 text-ink">
                    <BiText
                      k="auth.mobile"
                      layout="inline"
                      hiClassName="font-devanagari text-sm font-bold text-ink"
                      enClassName="text-xs font-medium text-muted"
                    />
                    <span className="text-danger" aria-hidden="true">*</span>
                  </label>
                  <div className="flex items-center overflow-hidden rounded-sm14 border border-line bg-white focus-within:border-brick focus-within:ring-2 focus-within:ring-brick/20">
                    <span className="select-none px-3.5 text-base font-semibold text-ink">+91</span>
                    <span className="h-6 w-px bg-line" aria-hidden="true" />
                    <input
                      id="reg-mobile"
                      name="mobile"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={10}
                      required
                      value={form.mobile}
                      onChange={(e) =>
                        setForm({ ...form, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })
                      }
                      placeholder={t('auth.mobileExample')}
                      className="w-full min-w-0 bg-transparent px-3.5 py-2.5 text-base font-medium tracking-wide text-ink placeholder:text-placeholder focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-pin" className="mb-1.5 flex items-baseline gap-1 text-ink">
                    <BiText
                      k="auth.pin"
                      layout="inline"
                      hiClassName="font-devanagari text-sm font-bold text-ink"
                      enClassName="text-xs font-medium text-muted"
                    />
                    <span className="text-danger" aria-hidden="true">*</span>
                  </label>
                  <div className="flex items-center overflow-hidden rounded-sm14 border border-line bg-white focus-within:border-brick focus-within:ring-2 focus-within:ring-brick/20">
                    <input
                      id="reg-pin"
                      name="pin"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="new-password"
                      maxLength={4}
                      required
                      value={form.pin}
                      onChange={(e) =>
                        setForm({ ...form, pin: e.target.value.replace(/\D/g, '').slice(0, 4) })
                      }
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

                {isInviteMode && (
                  <div>
                    <label htmlFor="reg-invite-code" className="mb-1.5 flex items-baseline gap-1 text-ink">
                      <BiText
                        k="auth.inviteCode"
                        layout="inline"
                        hiClassName="font-devanagari text-sm font-bold text-ink"
                        enClassName="text-xs font-medium text-muted"
                      />
                      <span className="text-danger" aria-hidden="true">*</span>
                    </label>
                    <input
                      id="reg-invite-code"
                      name="inviteCode"
                      type="text"
                      autoComplete="off"
                      required
                      value={form.inviteCode}
                      onChange={(e) => setForm({ ...form, inviteCode: e.target.value })}
                      placeholder={t('auth.inviteCodePlaceholder')}
                      className="w-full rounded-sm14 border border-line bg-white px-3.5 py-2.5 text-base font-medium uppercase tracking-wider text-ink placeholder:normal-case placeholder:tracking-normal placeholder:text-placeholder focus:border-brick focus:outline-none focus:ring-2 focus:ring-brick/20 disabled:bg-cream/50"
                    />
                  </div>
                )}
              </fieldset>

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-sm14 bg-brick px-4 py-3 text-white shadow-sm transition-colors hover:bg-brick-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brick focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <BiText
                  k={submitting ? 'auth.registering' : 'auth.registerButton'}
                  layout="inline"
                  hiClassName="font-devanagari text-base font-bold text-white"
                  enClassName="text-sm font-semibold text-white/90"
                />
                {!submitting && <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </button>
            </form>

            <div className="mt-5 border-t border-line pt-4 text-center">
              <Link
                to="/login"
                className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-sm14 px-3 py-2 text-forest hover:bg-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest"
              >
                <BiText
                  k="auth.alreadyRegisteredPrompt"
                  layout="inline"
                  hiClassName="font-devanagari text-sm font-medium text-ink"
                  enClassName="text-xs text-muted"
                />
                <BiText
                  k="auth.signInLink"
                  layout="inline"
                  hiClassName="font-devanagari text-sm font-bold text-forest"
                  enClassName="text-xs font-semibold text-forest"
                />
              </Link>
            </div>
          </div>
        </div>

        <div className="hidden lg:block" />
      </main>
    </div>
  );
}
