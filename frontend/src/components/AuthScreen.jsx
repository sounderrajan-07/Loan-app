import React, { useState } from 'react';
import { ShieldAlert, Eye, EyeOff, ShieldCheck, MessageSquare, FileText, User, Lock, ArrowRight, ArrowLeft } from './icons';
import { apiFetch, setToken, fetchWithTimeout } from '../api/client';
import { ThemeToggle } from '../context/ThemeContext';
import { trText, isTamil } from '../i18n/translations';
import { COMPANY, companyValue } from '../config/company';
import { navigate } from '../lib/router';
import FinanceProLogo from './FinanceProLogo';
import RupeeScattering from './RupeeScattering';

export default function AuthScreen({ onAuthenticated, onCustomerAuthenticated, onBorrowerAuthenticated, lang, setLang, initialMode = 'customer', onModeChange }) {
  const [loginMode, setLoginMode] = useState(
    initialMode === 'staff' ? 'staff' : initialMode === 'borrower' ? 'borrower' : 'customer'
  );
  const [borrowerSubMode, setBorrowerSubMode] = useState('login'); // 'login' | 'register'
  const [borrowerName, setBorrowerName] = useState('');
  const [borrowerCity, setBorrowerCity] = useState('');
  const [borrowerArea, setBorrowerArea] = useState('');
  const [borrowerPincode, setBorrowerPincode] = useState('');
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
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  React.useEffect(() => {
    document.documentElement.lang = isTamil(lang) ? 'ta' : 'en';
  }, [lang]);

  React.useEffect(() => {
    setLoginMode(initialMode === 'staff' ? 'staff' : initialMode === 'borrower' ? 'borrower' : 'customer');
  }, [initialMode]);

  function switchMode(nextMode) {
    setLoginMode(nextMode);
    setError('');
    setFieldErrors({});
    setPassword('');
    onModeChange?.(nextMode);
  }

  function validate() {
    const errors = {};
    if (loginMode === 'customer' || loginMode === 'borrower') {
      if (loginMode === 'borrower' && borrowerSubMode === 'register' && !borrowerName.trim()) {
        errors.full_name = trText(lang, 'ui.full_name_required');
      }
      const digits = phone.replace(/[\s-]/g, '').replace(/^\+91/, '');
      if (!digits) errors.phone = trText(lang, 'ui.phone_required');
      else if (!/^[6-9]\d{9}$/.test(digits)) errors.phone = trText(lang, 'ui.phone_invalid');
    } else if (!email.trim()) {
      errors.email = trText(lang, 'ui.email_required');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = trText(lang, 'ui.email_invalid');
    }
    if (!password) errors.password = trText(lang, 'ui.password_required');
    else if (loginMode === 'borrower' && borrowerSubMode === 'register' && password.length < 8) {
      errors.password = trText(lang, 'ui.password_min_8');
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
      if (loginMode === 'borrower') {
        const digits = phone.replace(/[\s-]/g, '').replace(/^\+91/, '');
        const endpoint = borrowerSubMode === 'register' ? '/api/borrower-auth/register' : '/api/borrower-auth/login';
        const payload = borrowerSubMode === 'register'
          ? {
              full_name: borrowerName.trim(),
              phone: digits,
              password,
              city: borrowerCity.trim() || undefined,
              area: borrowerArea.trim() || undefined,
              pincode: borrowerPincode.trim() || undefined,
            }
          : { phone: digits, password };
        const res = await fetchWithTimeout(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || trText(lang, borrowerSubMode === 'register' ? 'ui.borrower_register_failed' : 'ui.login_failed'));
        try {
          localStorage.setItem('fp_borrower_token', data.token);
        } catch {
          // ignore storage errors
        }
        onBorrowerAuthenticated?.(data);
        navigate('/borrower/portal');
        return;
      }
      if (loginMode === 'customer') {
        const digits = phone.replace(/[\s-]/g, '').replace(/^\+91/, '');
        const res = await fetchWithTimeout('/api/customer-auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: digits, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || trText(lang, 'ui.login_failed'));
        onCustomerAuthenticated?.(data);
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

  return (
    <div className="auth-shell">
      <RupeeScattering />
      <button
        type="button"
        className="auth-home-pill"
        onClick={() => navigate('/')}
        aria-label={trText(lang, 'ui.back_home')}
      >
        <ArrowLeft size={14} aria-hidden="true" />
        {trText(lang, 'ui.back_home')}
      </button>
      <div className="auth-top-controls" style={{ position: 'fixed', top: 20, right: 24, display: 'flex', alignItems: 'center', gap: 8, zIndex: 10 }}>
        <div className="fp-pill-rail fp-pill-rail--sm lang-toggle" role="group" aria-label={isTamil(lang) ? trText(lang, 'ui.switch_to_english') : trText(lang, 'ui.switch_to_tamil')}>
          <button type="button" className={`fp-pill-rail-item lang-btn ${!isTamil(lang) ? 'active' : ''}`} aria-pressed={!isTamil(lang)} onClick={() => setLang('en')}>EN</button>
          <button type="button" className={`lang-btn ${isTamil(lang) ? 'active' : ''}`} aria-pressed={isTamil(lang)} onClick={() => setLang('ta')}>தமிழ்</button>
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

          <div className="fp-pill-rail" role="tablist" aria-label="Login mode" style={{ marginBottom: 14, width: '100%' }}>
            <button
              type="button"
              role="tab"
              aria-selected={loginMode === 'customer'}
              className={`fp-pill-rail-item tamil-text ${loginMode === 'customer' ? 'active' : ''}`}
              onClick={() => switchMode('customer')}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              {trText(lang, 'ui.auth_mode_customer')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={loginMode === 'borrower'}
              className={`fp-pill-rail-item tamil-text ${loginMode === 'borrower' ? 'active' : ''}`}
              onClick={() => switchMode('borrower')}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              {trText(lang, 'ui.auth_mode_borrower')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={loginMode === 'staff'}
              className={`fp-pill-rail-item tamil-text ${loginMode === 'staff' ? 'active' : ''}`}
              onClick={() => switchMode('staff')}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              {trText(lang, 'ui.auth_mode_staff')}
            </button>
          </div>

          <h1 className="tamil-text auth-card-title">
            {loginMode === 'borrower'
              ? trText(lang, 'ui.borrower_self_login_title')
              : loginMode === 'customer'
                ? trText(lang, 'ui.customer_portal')
                : trText(lang, 'ui.admin_team_login')}
          </h1>
          <p className="tamil-text auth-card-sub">
            {loginMode === 'borrower'
              ? trText(lang, 'ui.borrower_self_login_sub')
              : loginMode === 'customer'
                ? trText(lang, 'ui.sign_in_with_your_registered_mobile_number')
                : trText(lang, 'ui.auth_staff_signin_sub')}
          </p>

          {loginMode === 'borrower' && (
            <div className="fp-pill-rail fp-pill-rail--sm" role="tablist" aria-label="Borrower action" style={{ marginBottom: 14 }}>
              <button
                type="button"
                role="tab"
                aria-selected={borrowerSubMode === 'login'}
                className={`fp-pill-rail-item tamil-text ${borrowerSubMode === 'login' ? 'active' : ''}`}
                onClick={() => { setBorrowerSubMode('login'); setError(''); setFieldErrors({}); }}
              >
                {trText(lang, 'ui.borrower_login_tab')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={borrowerSubMode === 'register'}
                className={`fp-pill-rail-item tamil-text ${borrowerSubMode === 'register' ? 'active' : ''}`}
                onClick={() => { setBorrowerSubMode('register'); setError(''); setFieldErrors({}); }}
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
            ) : (
              <>
                {loginMode === 'borrower' && borrowerSubMode === 'register' && (
                  <div className="form-group">
                    <label className="form-label tamil-text" htmlFor="auth-borrower-name">{trText(lang, 'ui.full_name')}</label>
                    <input
                      id="auth-borrower-name"
                      type="text"
                      className="input"
                      value={borrowerName}
                      onChange={(e) => setBorrowerName(e.target.value)}
                      style={{ fontSize: 16 }}
                      required
                    />
                    {fieldErrors.full_name && <p className="field-error tamil-text">{fieldErrors.full_name}</p>}
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label tamil-text" htmlFor="auth-phone">{trText(lang, 'ui.mobile_number_10_digits')}</label>
                  <div className="auth-phone-wrap">
                    <span className="auth-phone-prefix" aria-hidden="true">+91</span>
                    <input
                      id="auth-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      className="input"
                      placeholder={trText(lang, 'ui.mobile_placeholder_fictional')}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={fieldErrors.phone ? 'auth-phone-error' : undefined}
                      style={{ fontSize: 16 }}
                    />
                  </div>
                  {fieldErrors.phone && <p id="auth-phone-error" className="field-error tamil-text">{fieldErrors.phone}</p>}
                </div>
                {loginMode === 'borrower' && borrowerSubMode === 'register' && (
                  <div className="grid-12" style={{ gap: 10, marginBottom: 12 }}>
                    <div className="col-6 form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label tamil-text" htmlFor="auth-borrower-city">{trText(lang, 'ui.dir_city')}</label>
                      <input id="auth-borrower-city" type="text" className="input" value={borrowerCity} onChange={(e) => setBorrowerCity(e.target.value)} style={{ fontSize: 16 }} />
                    </div>
                    <div className="col-6 form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label tamil-text" htmlFor="auth-borrower-area">{trText(lang, 'ui.borrower_area')}</label>
                      <input id="auth-borrower-area" type="text" className="input" value={borrowerArea} onChange={(e) => setBorrowerArea(e.target.value)} style={{ fontSize: 16 }} />
                    </div>
                    <div className="col-12 form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label tamil-text" htmlFor="auth-borrower-pincode">{trText(lang, 'ui.borrower_pincode')}</label>
                      <input id="auth-borrower-pincode" type="text" inputMode="numeric" className="input tabular" value={borrowerPincode} onChange={(e) => setBorrowerPincode(e.target.value)} style={{ fontSize: 16 }} />
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="form-group" style={{ marginBottom: 20 }}>
              <label className="form-label tamil-text" htmlFor="auth-password">{trText(lang, 'ui.password')}</label>
              <div className="auth-password-wrap">
                <Lock size={18} className="auth-field-icon" aria-hidden="true" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="input auth-input-with-icon"
                  placeholder={trText(lang, 'ui.enter_password')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'auth-password-error' : undefined}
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
                ? (loginMode === 'borrower' && borrowerSubMode === 'register' ? trText(lang, 'ui.borrower_creating_account') : trText(lang, 'ui.signing_in'))
                : (loginMode === 'borrower' && borrowerSubMode === 'register' ? trText(lang, 'ui.borrower_create_account_btn') : trText(lang, 'ui.sign_in'))}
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
            {supportPhone ? ` · ${COMPANY.phone}` : ''}
          </p>
          <div className="auth-powered">{trText(lang, 'ui.powered_by_atriowings_technologies')}</div>
        </div>
      </div>
    </div>
  );
}
