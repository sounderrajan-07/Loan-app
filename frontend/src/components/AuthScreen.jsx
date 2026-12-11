import React, { useState } from 'react';
import { ShieldCheck, ArrowRight, Globe } from 'lucide-react';
import { apiFetch, setToken } from '../api/client';

export default function AuthScreen({ onAuthenticated, lang, setLang }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('admin@financepro.in');
  const [password, setPassword] = useState('Finance@123');
  const [branchName, setBranchName] = useState('Chennai Main Branch');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        mode === 'login'
          ? { email, password }
          : { name, email, password, branch_name: branchName };
      const data = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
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
        background: 'var(--background)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div className="card" style={{ maxWidth: 440, width: '100%', padding: 32 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="brand-mark">FP</div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 18, color: 'var(--on-surface)' }}>FinancePro</div>
              <div className="muted tamil-text" style={{ fontSize: 12 }}>
                {lang === 'ta' ? 'நிறுவன கடன் மேலாண்மை' : 'Enterprise Loan Management'}
              </div>
            </div>
          </div>
          <div className="lang-toggle">
            <button
              type="button"
              className={`lang-btn ${lang === 'en' ? 'active' : ''}`}
              onClick={() => setLang('en')}
            >
              EN
            </button>
            <button
              type="button"
              className={`lang-btn tamil-text ${lang === 'ta' ? 'active' : ''}`}
              onClick={() => setLang('ta')}
            >
              தமிழ்
            </button>
          </div>
        </div>

        <h2 style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 600 }}>
          {mode === 'login'
            ? lang === 'ta'
              ? 'உங்கள் கணக்கில் உள்நுழையவும்'
              : 'Sign in to FinancePro'
            : lang === 'ta'
            ? 'புதிய மேலாளர் கணக்கு'
            : 'Create Manager Account'}
        </h2>
        <p className="muted" style={{ margin: '0 0 20px', fontSize: 13 }}>
          {lang === 'ta'
            ? 'தமிழ் மற்றும் ஆங்கிலத்தில் கடன், வசூல் மற்றும் வாடிக்கையாளர் தொடர்பு மேலாண்மை.'
            : 'Bilingual (English & Tamil) loan ledger, collections & borrower communication.'}
        </p>

        {error && (
          <div
            style={{
              background: 'var(--danger-tint)',
              color: 'var(--on-danger-tint)',
              padding: '10px 14px',
              borderRadius: 'var(--radius)',
              fontSize: 13,
              marginBottom: 16,
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Arjun Kumar"
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Branch Name</label>
                <input
                  className="input"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                />
              </div>
            </>
          )}

          <div className="form-group">
            <label className="form-label">{lang === 'ta' ? 'மின்னஞ்சல்' : 'Email Address'}</label>
            <input
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">{lang === 'ta' ? 'கடவுச்சொல்' : 'Password'}</label>
            <input
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 8 }}
            disabled={loading}
          >
            {loading ? 'Signing in...' : mode === 'login' ? 'Sign In' : 'Create Account'}
            <ArrowRight size={16} />
          </button>
        </form>

        <div
          style={{
            marginTop: 18,
            padding: 12,
            borderRadius: 'var(--radius)',
            background: 'var(--primary-tint)',
            color: 'var(--on-primary-tint)',
            fontSize: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <ShieldCheck size={16} style={{ flexShrink: 0 }} />
          <span>
            Demo Credentials pre-filled: <strong>admin@financepro.in</strong> / <strong>Finance@123</strong>
          </span>
        </div>

        <div style={{ marginTop: 16, textAlign: 'center', fontSize: 13 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          >
            {mode === 'login' ? 'Need a new branch account? Register' : 'Already have an account? Sign In'}
          </button>
        </div>
      </div>
    </div>
  );
}
