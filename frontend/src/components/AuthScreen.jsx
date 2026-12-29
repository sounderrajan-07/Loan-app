import React, { useState } from 'react';
import { ShieldAlert, Eye, EyeOff, ShieldCheck, MessageSquare, FileText, User, Lock, ArrowRight, ArrowLeft } from './icons';
import { apiFetch, setToken, fetchWithTimeout, buildApiUrl } from '../api/client';
import { ThemeToggle } from '../context/ThemeContext';
import { trText, isTamil } from '../i18n/translations';
import { COMPANY, companyValue } from '../config/company';
import { navigate } from '../lib/router';
import FinanceProLogo from './FinanceProLogo';
import RupeeScattering from './RupeeScattering';

export default function AuthScreen({
  onAuthenticated,
  onBorrowerAuthenticated,
  lang,
  setLang,
  initialMode = 'customer',
  onModeChange,
}) {
  const [loginMode, setLoginMode] = useState(initialMode === 'staff' ? 'staff' : 'customer');
  const [customerSubMode, setCustomerSubMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem('fp_remember_email') || '';
    } catch {
      return '';
    }
  });
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return Boolean(localStorage.getItem('fp_remember_email'));
    } catch {
      return false;
    }
  });
  const [identifier, setIdentifier] = useState(''); // Email (or legacy 10-digit phone) on Customer Login
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regArea, setRegArea] = useState('');
  const [regPincode, setRegPincode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  React.useEffect(() => {
    document.documentElement.lang = isTamil(lang) ? 'ta' : 'en';
  }, [lang]);

  React.useEffect(() => {
    setLoginMode(initialMode === 'staff' ? 'staff' : 'customer');
  }, [initialMode]);

  function switchMode(nextMode) {
    setLoginMode(nextMode);
    setError('');
    setFieldErrors({});
    setPassword('');
    onModeChange?.(nextMode);
  }

  function normalizeDigits(val) {
    let digits = String(val || '').trim().replace(/[\s\-()]/g, '');
    if (digits.startsWith('+91')) digits = digits.slice(3);
    else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
    return digits;
  }

  function validate() {
    const errors = {};
    if (loginMode === 'customer') {
      if (customerSubMode === 'register') {
        if (!regName.trim()) errors.regName = trText(lang, 'ui.full_name_required');
        const cleanEmail = regEmail.trim().toLowerCase();
        if (!cleanEmail) errors.regEmail = trText(lang, 'ui.email_required');
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) errors.regEmail = trText(lang, 'ui.email_invalid');
        const digits = normalizeDigits(regPhone);
        if (!digits) errors.regPhone = trText(lang, 'ui.phone_required');
        else if (!/^[6-9]\d{9}$/.test(digits)) errors.regPhone = trText(lang, 'ui.phone_invalid');
        if (!password) errors.password = trText(lang, 'ui.password_required');
        else if (password.length < 8) errors.password = trText(lang, 'ui.password_min_8');
      } else {
        const raw = identifier.trim();
        if (!raw) {
          errors.identifier = trText(lang, 'ui.borrower_email_or_mobile_required');
        } else if (raw.includes('@')) {
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) errors.identifier = trText(lang, 'ui.email_invalid');
        } else {
          const digits = normalizeDigits(raw);
          if (!/^[6-9]\d{9}$/.test(digits)) errors.identifier = trText(lang, 'ui.borrower_email_or_mobile_required');
        }
        if (!password) errors.password = trText(lang, 'ui.password_required');
      }
    } else {
      if (!email.trim()) errors.email = trText(lang, 'ui.email_required');
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = trText(lang, 'ui.email_invalid');
      if (!password) errors.password = trText(lang, 'ui.password_required');
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!validate()) return;
    setLoading(true);
    try {
      if (loginMode === 'customer') {
        if (customerSubMode === 'register') {
          const digits = normalizeDigits(regPhone);
          const res = await fetchWithTimeout(buildApiUrl('/borrower-auth/register'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              full_name: regName.trim(),
              email: regEmail.trim().toLowerCase(),
              phone: digits,
              password,
              city: regCity.trim() || undefined,
              area: regArea.trim() || undefined,
              pincode: regPincode.trim() || undefined,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || trText(lang, 'ui.borrower_register_failed'));
          try {
            localStorage.removeItem('financepro_customer_session');
            localStorage.setItem('fp_borrower_token', data.token);
          } catch {
            // ignore storage errors
          }
          onBorrowerAuthenticated?.(data);
          return;
        }

        const raw = identifier.trim();
        const isEmail = raw.includes('@');
        const digits = isEmail ? '' : normalizeDigits(raw);

        const borrowerRes = await fetchWithTimeout(buildApiUrl('/borrower-auth/login'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: raw,
            ...(isEmail ? { email: raw.toLowerCase() } : { phone: digits }),
            password,
          }),
        });
        const borrowerData = await borrowerRes.json().catch(() => ({}));
        if (!borrowerRes.ok) {
          throw new Error(borrowerData.error || trText(lang, 'ui.login_failed'));
        }
        try {
          localStorage.removeItem('financepro_customer_session');
          localStorage.setItem('fp_borrower_token', borrowerData.token);
        } catch {
          // ignore storage errors
        }
        onBorrowerAuthenticated?.(borrowerData);
        return;
      }

      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      setToken(data.token);
      try {
        if (rememberMe) localStorage.setItem('fp_remember_email', email.trim());
        else localStorage.removeItem('fp_remember_email');
      } catch {
        // Ignore storage errors
      }
      onAuthenticated(data.user, data.dbEngine);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const supportPhone = companyValue('phone');
  const isNativeApp = Boolean(
    typeof window !== 'undefined' &&
      (window?.Capacitor?.isNativePlatform?.() || window.matchMedia?.('(display-mode: standalone)')?.matches)
  );

  return (
    <div className="auth-shell">
      <RupeeScattering />
      {!isNativeApp && (
        <button
          type="button"
          className="auth-home-pill hidden md:inline-flex"
          onClick={() => navigate('/')}
          aria-label={trText(lang, 'ui.back_home')}
        >
          <ArrowLeft size={14} aria-hidden="true" />
          {trText(lang, 'ui.back_home')}
        </button>
      )}
      <div className="auth-top-controls" style={{ position: 'fixed', top: 20, right: 24, display: 'flex', alignItems: 'center', gap: 8, zIndex: 10 }}>
        <div className="fp-pill-rail fp-pill-rail--sm lang-toggle" role="group" aria-label={isTamil(lang) ? trText(lang, 'ui.switch_to_english') : trText(lang, 'ui.switch_to_tamil')}>
          <button type="button" className={`fp-pill-rail-item lang-btn ${!isTamil(lang) ? 'active' : ''}`} aria-pressed={!isTamil(lang)} onClick={() => setLang('en')}>EN</button>
          <button type="button" className={`fp-pill-rail-item lang-btn ${isTamil(lang) ? 'active' : ''}`} aria-pressed={isTamil(lang)} onClick={() => setLang('ta')}>தமிழ்</button>
        </div>
        <ThemeToggle lang={lang} className="theme-toggle-round" />
      </div>

      <div className="auth-layout">
        <aside className="auth-brand-panel">
          <div className="auth-brand-mark">
            <FinanceProLogo variant="full" size={40} showTagline />
          </div>
          <div className="auth-brand-copy">
            <h2 className="tamil-text auth-brand-headline">
              {trText(lang, loginMode === 'customer' ? 'ui.auth_customer_headline' : 'ui.auth_staff_headline')}
            </h2>
            <p className="tamil-text auth-brand-tagline">
              {trText(lang, loginMode === 'customer' ? 'ui.auth_customer_intro' : 'ui.auth_staff_intro')}
            </p>
          </div>
          <ul className="auth-trust-list">
            <li><span className="auth-trust-icon"><FileText size={20} /></span><span className="tamil-text">{trText(lang, loginMode === 'customer' ? 'ui.auth_customer_balance' : 'ui.auth_staff_records')}</span></li>
            <li><span className="auth-trust-icon"><MessageSquare size={20} /></span><span className="tamil-text">{trText(lang, loginMode === 'customer' ? 'ui.auth_customer_emi' : 'ui.auth_staff_collections')}</span></li>
            <li><span className="auth-trust-icon"><ShieldCheck size={20} /></span><span className="tamil-text">{trText(lang, loginMode === 'customer' ? 'ui.auth_customer_receipts' : 'ui.auth_staff_reports')}</span></li>
          </ul>
          {supportPhone && <p className="tamil-text text-sm">{trText(lang, 'ui.contact_phone_label')}: {COMPANY.phone}</p>}
          <nav className="auth-legal-links" aria-label="Legal">
            <a href="/privacy" onClick={(e) => { e.preventDefault(); navigate('/privacy'); }}>{trText(lang, 'ui.footer_privacy')}</a>
            <a href="/terms" onClick={(e) => { e.preventDefault(); navigate('/terms'); }}>{trText(lang, 'ui.footer_terms')}</a>
            <a href="/contact" onClick={(e) => { e.preventDefault(); navigate('/contact'); }}>{trText(lang, 'ui.footer_contact')}</a>
          </nav>
        </aside>

        <div className="card relative z-[1] auth-card">
          <div className="auth-brand-mark auth-card-brand">
            <FinanceProLogo variant="full" size={36} />
          </div>

          <h1 className="tamil-text auth-card-title">
            {loginMode === 'customer' ? trText(lang, 'ui.customer_portal') : trText(lang, 'ui.admin_team_login')}
          </h1>
          <p className="tamil-text auth-card-sub">
            {loginMode === 'customer'
              ? trText(lang, 'ui.borrower_self_login_sub')
              : trText(lang, 'ui.auth_staff_signin_sub')}
          </p>

          {loginMode === 'customer' && (
            <div className="fp-pill-rail fp-pill-rail--sm" role="tablist" aria-label="Customer auth mode" style={{ marginBottom: 14 }}>
              <button
                type="button"
                role="tab"
                aria-selected={customerSubMode === 'login'}
                className={`fp-pill-rail-item tamil-text ${customerSubMode === 'login' ? 'active' : ''}`}
                onClick={() => { setCustomerSubMode('login'); setError(''); setFieldErrors({}); }}
              >
                {trText(lang, 'ui.borrower_login_tab')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={customerSubMode === 'register'}
                className={`fp-pill-rail-item tamil-text ${customerSubMode === 'register' ? 'active' : ''}`}
                onClick={() => { setCustomerSubMode('register'); setError(''); setFieldErrors({}); }}
              >
                {trText(lang, 'ui.borrower_register_tab')}
              </button>
            </div>
          )}

          {error && (
            <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
              <ShieldAlert size={16} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            {loginMode === 'staff' ? (
              <div className="form-group">
                <label className="form-label tamil-text" htmlFor="auth-email">{trText(lang, 'ui.email')}</label>
                <div className="auth-input-wrap">
                  <User size={18} className="auth-field-icon" aria-hidden="true" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    className="input auth-input-with-icon"
                    placeholder={trText(lang, 'ui.email_placeholder')}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                  />
                </div>
                {fieldErrors.email && <p id="auth-email-error" className="field-error tamil-text">{fieldErrors.email}</p>}
              </div>
            ) : customerSubMode === 'register' ? (
              <>
                <div className="form-group">
                  <label className="form-label tamil-text" htmlFor="auth-reg-name">{trText(lang, 'ui.full_name')}</label>
                  <input
                    id="auth-reg-name"
                    type="text"
                    className="input"
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    style={{ fontSize: 16 }}
                  />
                  {fieldErrors.regName && <p className="field-error tamil-text">{fieldErrors.regName}</p>}
                </div>
                <div className="form-group">
                  <label className="form-label tamil-text" htmlFor="auth-reg-email">{trText(lang, 'ui.email')}</label>
                  <input
                    id="auth-reg-email"
                    type="email"
                    autoComplete="email"
                    className="input"
                    placeholder="you@example.com"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    style={{ fontSize: 16 }}
                  />
                  {fieldErrors.regEmail && <p className="field-error tamil-text">{fieldErrors.regEmail}</p>}
                </div>
                <div className="form-group">
                  <label className="form-label tamil-text" htmlFor="auth-reg-phone">{trText(lang, 'ui.mobile_number_10_digits')}</label>
                  <div className="auth-phone-wrap">
                    <span className="auth-phone-prefix" aria-hidden="true">+91</span>
                    <input
                      id="auth-reg-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      className="input"
                      placeholder={trText(lang, 'ui.mobile_placeholder_fictional')}
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      style={{ fontSize: 16 }}
                    />
                  </div>
                  {fieldErrors.regPhone && <p className="field-error tamil-text">{fieldErrors.regPhone}</p>}
                </div>
                <div className="grid-12" style={{ gap: 10, marginBottom: 12 }}>
                  <div className="col-6 form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label tamil-text" htmlFor="auth-reg-city">{trText(lang, 'ui.dir_city')}</label>
                    <input id="auth-reg-city" type="text" className="input" value={regCity} onChange={(e) => setRegCity(e.target.value)} style={{ fontSize: 16 }} />
                  </div>
                  <div className="col-6 form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label tamil-text" htmlFor="auth-reg-area">{trText(lang, 'ui.borrower_area')}</label>
                    <input id="auth-reg-area" type="text" className="input" value={regArea} onChange={(e) => setRegArea(e.target.value)} style={{ fontSize: 16 }} />
                  </div>
                  <div className="col-12 form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label tamil-text" htmlFor="auth-reg-pincode">{trText(lang, 'ui.borrower_pincode')}</label>
                    <input id="auth-reg-pincode" type="text" inputMode="numeric" className="input tabular" value={regPincode} onChange={(e) => setRegPincode(e.target.value)} style={{ fontSize: 16 }} />
                  </div>
                </div>
              </>
            ) : (
              <div className="form-group">
                <label className="form-label tamil-text" htmlFor="auth-customer-identifier">{trText(lang, 'ui.borrower_email_or_mobile')}</label>
                <div className="auth-input-wrap">
                  <User size={18} className="auth-field-icon" aria-hidden="true" />
                  <input
                    id="auth-customer-identifier"
                    type="text"
                    autoComplete="username"
                    className="input auth-input-with-icon"
                    placeholder={trText(lang, 'ui.borrower_email_or_mobile_placeholder')}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.identifier)}
                    aria-describedby={fieldErrors.identifier ? 'auth-ident-error' : undefined}
                    style={{ fontSize: 16 }}
                  />
                </div>
                {fieldErrors.identifier && <p id="auth-ident-error" className="field-error tamil-text">{fieldErrors.identifier}</p>}
              </div>
            )}

            <div className="form-group" style={{ marginBottom: 20 }}>
              <label className="form-label tamil-text" htmlFor="auth-password">{trText(lang, 'ui.password')}</label>
              <div className="auth-password-wrap">
                <Lock size={18} className="auth-field-icon" aria-hidden="true" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={loginMode === 'customer' && customerSubMode === 'register' ? 'new-password' : 'current-password'}
                  className="input auth-input-with-icon"
                  placeholder={trText(lang, 'ui.enter_password')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'auth-password-error' : undefined}
                  style={{ fontSize: 16 }}
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  aria-label={showPassword ? trText(lang, 'ui.hide_password') : trText(lang, 'ui.show_password')}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {fieldErrors.password && <p id="auth-password-error" className="field-error tamil-text">{fieldErrors.password}</p>}
            </div>

            {loginMode === 'staff' && (
              <div className="auth-remember-row">
                <label className="auth-remember-label tamil-text">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  {trText(lang, 'ui.remember_me')}
                </label>
                <a
                  href="/contact"
                  className="auth-forgot-link tamil-text"
                  onClick={(e) => { e.preventDefault(); navigate('/contact'); }}
                >
                  {trText(lang, 'ui.forgot_password')}
                </a>
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-block tamil-text" disabled={loading} aria-busy={loading}>
              {loading
                ? (loginMode === 'customer' && customerSubMode === 'register' ? trText(lang, 'ui.borrower_creating_account') : trText(lang, 'ui.signing_in'))
                : (loginMode === 'customer' && customerSubMode === 'register' ? trText(lang, 'ui.borrower_create_account_btn') : trText(lang, 'ui.sign_in'))}
              {loginMode === 'staff' && !loading && <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </form>

          {loginMode === 'staff' && (
            <div className="auth-or-divider" aria-hidden="true">
              <span />
              <span className="tamil-text">{trText(lang, 'ui.or_label')}</span>
              <span />
            </div>
          )}

          <div className="auth-mode-row">
            <button
              type="button"
              className="tamil-text auth-mode-switch"
              onClick={() => switchMode(loginMode === 'customer' ? 'staff' : 'customer')}
            >
              {loginMode === 'customer' ? trText(lang, 'ui.staff_login_link') : trText(lang, 'ui.customer_login_link')}
            </button>
          </div>

          <p className="tamil-text auth-help-line">
            {loginMode === 'customer'
              ? trText(lang, 'ui.need_portal_credentials_ask_your_branch_officer')
              : trText(lang, 'ui.need_access_contact_your_administrator')}
            {' '}
            <a href="/contact" onClick={(e) => { e.preventDefault(); navigate('/contact'); }}>{trText(lang, 'ui.need_help')}</a>
            {supportPhone && <> · <span className="whitespace-nowrap">{COMPANY.phone}</span></>}
          </p>
          <div className="auth-powered">{trText(lang, 'ui.powered_by_atriowings_technologies')}</div>
        </div>
      </div>
    </div>
  );
}
