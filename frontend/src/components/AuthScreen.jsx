import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { apiFetch, setToken } from '../api/client';
import { ThemeToggle } from '../context/ThemeContext';
import { trText, isTamil, BRAND } from '../i18n/translations';

export default function AuthScreen({ onAuthenticated, onCustomerAuthenticated, lang, setLang }) {
  const [loginMode, setLoginMode] = useState('staff'); // 'staff' | 'customer'
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    document.documentElement.lang = isTamil(lang) ? 'ta' : 'en';
  }, [lang]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (loginMode === 'customer') {
        const res = await fetch('/api/customer-auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || trText(lang, 'ui.login_failed'));
        onCustomerAuthenticated?.(data);
        return;
      }
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setToken(data.token);
      onAuthenticated(data.user, data.dbEngine);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-main)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        position: 'relative',
      }}
    >
      {/* Top-right floating Language & Theme controls */}
      <div
        className="auth-top-controls"
        style={{
          position: 'fixed',
          top: 20,
          right: 24,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          zIndex: 10,
        }}
      >
        <button
          type="button"
          className="btn btn-secondary btn-sm tamil-text"
          style={{ borderRadius: 'var(--radius-full)', padding: '0 14px' }}
          onClick={() => setLang(isTamil(lang) ? 'en' : 'ta')}
          aria-label={isTamil(lang) ? trText(lang, 'ui.switch_to_english') : trText(lang, 'ui.switch_to_tamil')}
        >
          {isTamil(lang) ? 'தமிழ் / EN' : 'EN / தமிழ்'}
        </button>
        <ThemeToggle lang={lang} className="theme-toggle-round" />
      </div>

      {/* Centered Login Card */}
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 380,
          padding: '32px 28px',
          borderRadius: 20,
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          boxShadow: '0 12px 36px rgba(0, 0, 0, 0.06)',
        }}
      >
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            background: 'var(--primary)',
            color: 'var(--on-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
            fontSize: 14,
            marginBottom: 20,
          }}
        >
          {BRAND.short}
        </div>

        <h1
          className="tamil-text"
          style={{
            margin: 0,
            fontSize: 22,
            fontWeight: 700,
            color: 'var(--text-primary)',
            letterSpacing: '-0.02em',
          }}
        >
          {loginMode === 'customer'
            ? (trText(lang, 'ui.customer_portal'))
            : (trText(lang, 'ui.admin_team_login'))}
        </h1>
        <p
          className="tamil-text"
          style={{
            margin: '4px 0 20px',
            fontSize: 13,
            color: 'var(--text-muted)',
          }}
        >
          {loginMode === 'customer'
            ? (trText(lang, 'ui.sign_in_with_your_registered_mobile_number'))
            : (trText(lang, 'ui.sign_in_to_financepro'))}
        </p>

        {error && (
          <div className="alert alert-danger" role="alert" style={{ marginBottom: 16 }}>
            <ShieldAlert size={16} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {loginMode === 'staff' ? (
            <div className="form-group">
              <label className="form-label tamil-text" htmlFor="auth-email">
                {trText(lang, 'ui.email')}
              </label>
              <input
                id="auth-email"
                type="email"
                className="input"
                style={{ borderRadius: 10 }}
                placeholder={trText(lang, 'ui.email_placeholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          ) : (
            <div className="form-group">
              <label className="form-label tamil-text" htmlFor="auth-phone">
                {trText(lang, 'ui.mobile_number_10_digits')}
              </label>
              <input
                id="auth-phone"
                type="tel"
                className="input"
                style={{ borderRadius: 10 }}
                placeholder="98400 12345"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>
          )}

          <div className="form-group" style={{ marginBottom: 20 }}>
            <label className="form-label tamil-text" htmlFor="auth-password">
              {trText(lang, 'ui.password')}
            </label>
            <input
              id="auth-password"
              type="password"
              className="input"
              style={{ borderRadius: 10 }}
              placeholder={trText(lang, 'ui.enter_password')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-block tamil-text"
            style={{
              height: 44,
              borderRadius: 'var(--radius-full)',
              fontSize: 14,
              fontWeight: 600,
            }}
            disabled={loading}
          >
            {loading
              ? trText(lang, 'ui.signing_in')
              : trText(lang, 'ui.sign_in')}
          </button>
        </form>

        <div
          style={{
            marginTop: 18,
            paddingTop: 14,
            borderTop: '1px solid var(--border-inner)',
            textAlign: 'center',
          }}
        >
          <button
            type="button"
            className="tamil-text auth-mode-switch"
            onClick={() => {
              setLoginMode(loginMode === 'customer' ? 'staff' : 'customer');
              setError('');
              setPassword('');
            }}
            style={{
              background: 'none',
              border: 'none',
              padding: '8px 10px',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 500,
              color: 'var(--primary)',
            }}
          >
            {loginMode === 'customer'
              ? (trText(lang, 'ui.back_to_admin_team_login'))
              : (trText(lang, 'ui.if_you_re_a_customer_click_here'))}
          </button>
        </div>

        <p
          className="tamil-text"
          style={{
            margin: '10px 0 0',
            fontSize: 12,
            color: 'var(--text-muted)',
            textAlign: 'center',
          }}
        >
          {loginMode === 'customer'
            ? (trText(lang, 'ui.need_portal_credentials_ask_your_branch_officer'))
            : (trText(lang, 'ui.need_access_contact_your_administrator'))}
        </p>
        <div
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: '1px solid var(--border-inner)',
            textAlign: 'center',
            fontSize: 11,
            color: 'var(--text-muted)',
          }}
        >
          {trText(lang, 'ui.powered_by_atriowings_technologies')}
        </div>
      </div>
    </div>
  );
}
