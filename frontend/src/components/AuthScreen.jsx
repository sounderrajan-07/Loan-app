import React, { useState } from 'react';
import { ShieldAlert, Eye, EyeOff, ShieldCheck, MessageSquare, FileText } from './icons';
import { apiFetch, setToken } from '../api/client';
import { ThemeToggle } from '../context/ThemeContext';
import { trText, isTamil, BRAND } from '../i18n/translations';
import { COMPANY, companyValue } from '../config/company';
import { navigate } from '../lib/router';

export default function AuthScreen({ onAuthenticated, onCustomerAuthenticated, lang, setLang, initialMode = 'customer', onModeChange }) {
  const [loginMode, setLoginMode] = useState(initialMode === 'staff' ? 'staff' : 'customer');
  const [email, setEmail] = useState('');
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
    setLoginMode(initialMode === 'staff' ? 'staff' : 'customer');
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
    if (loginMode === 'customer') {
      const digits = phone.replace(/[\s-]/g, '').replace(/^\+91/, '');
      if (!digits) errors.phone = trText(lang, 'ui.phone_required');
      else if (!/^[6-9]\d{9}$/.test(digits)) errors.phone = trText(lang, 'ui.phone_invalid');
    } else if (!email.trim()) {
      errors.email = trText(lang, 'ui.email_required');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = trText(lang, 'ui.email_invalid');
    }
    if (!password) errors.password = trText(lang, 'ui.password_required');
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
        const digits = phone.replace(/[\s-]/g, '').replace(/^\+91/, '');
        const res = await fetch('/api/customer-auth/login', {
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
      onAuthenticated(data.user, data.dbEngine);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const supportPhone = companyValue('phone');

  return (
    <div className="auth-shell relative isolate flex flex-col items-center justify-center min-h-screen bg-[var(--bg-main)] p-5">
      <div className="auth-top-controls" style={{ position: 'fixed', top: 20, right: 24, display: 'flex', alignItems: 'center', gap: 8, zIndex: 10 }}>
        <div className="lang-toggle" role="group" aria-label={isTamil(lang) ? trText(lang, 'ui.switch_to_english') : trText(lang, 'ui.switch_to_tamil')}>
          <button type="button" className={`lang-btn ${!isTamil(lang) ? 'active' : ''}`} aria-pressed={!isTamil(lang)} onClick={() => setLang('en')}>EN</button>
          <button type="button" className={`lang-btn ${isTamil(lang) ? 'active' : ''}`} aria-pressed={isTamil(lang)} onClick={() => setLang('ta')}>தமிழ்</button>
        </div>
        <ThemeToggle lang={lang} className="theme-toggle-round" />
      </div>

      <div className="auth-layout">
        <aside className="auth-brand-panel">
          <div className="auth-brand-mark">
            <svg viewBox="0 0 32 32" width="40" height="40" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#004FCB" /><g fill="#FFFFFF"><rect x="6" y="6" width="8" height="8" rx="2" /><rect x="17" y="6" width="9" height="8" rx="2" /><rect x="6" y="17" width="8" height="9" rx="2" /><rect x="17" y="17" width="9" height="9" rx="2" /></g></svg>
            <span className="auth-brand-name">{BRAND.name}</span>
          </div>
          <p className="tamil-text auth-brand-tagline">{trText(lang, 'ui.public_tagline')}</p>
          <ul className="auth-trust-list">
            <li><FileText size={18} /><span className="tamil-text">{trText(lang, 'ui.home_trust_charges')}</span></li>
            <li><MessageSquare size={18} /><span className="tamil-text">{trText(lang, 'ui.home_trust_support')}</span></li>
            <li><ShieldCheck size={18} /><span className="tamil-text">{trText(lang, 'ui.home_trust_secure')}</span></li>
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
            <svg viewBox="0 0 32 32" width="36" height="36" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#004FCB" /><g fill="#FFFFFF"><rect x="6" y="6" width="8" height="8" rx="2" /><rect x="17" y="6" width="9" height="8" rx="2" /><rect x="6" y="17" width="8" height="9" rx="2" /><rect x="17" y="17" width="9" height="9" rx="2" /></g></svg>
            <span className="auth-brand-name">{BRAND.name}</span>
          </div>

          <h1 className="tamil-text auth-card-title">
            {loginMode === 'customer' ? trText(lang, 'ui.customer_portal') : trText(lang, 'ui.admin_team_login')}
          </h1>
          <p className="tamil-text auth-card-sub">
            {loginMode === 'customer' ? trText(lang, 'ui.sign_in_with_your_registered_mobile_number') : trText(lang, 'ui.sign_in_to_financepro')}
          </p>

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
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  className="input"
                  placeholder={trText(lang, 'ui.email_placeholder')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                />
                {fieldErrors.email && <p id="auth-email-error" className="field-error tamil-text">{fieldErrors.email}</p>}
              </div>
            ) : (
              <div className="form-group">
                <label className="form-label tamil-text" htmlFor="auth-phone">{trText(lang, 'ui.mobile_number_10_digits')}</label>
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
                />
                {fieldErrors.phone && <p id="auth-phone-error" className="field-error tamil-text">{fieldErrors.phone}</p>}
              </div>
            )}

            <div className="form-group" style={{ marginBottom: 20 }}>
              <label className="form-label tamil-text" htmlFor="auth-password">{trText(lang, 'ui.password')}</label>
              <div className="auth-password-wrap">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="input"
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

            <button type="submit" className="btn btn-primary btn-block tamil-text" disabled={loading} aria-busy={loading}>
              {loading ? trText(lang, 'ui.signing_in') : trText(lang, 'ui.sign_in')}
            </button>
          </form>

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
