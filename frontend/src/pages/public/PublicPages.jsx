import React, { useMemo, useState } from 'react';
import { trText, isTamil, formatINR } from '../../i18n/translations';
import { ThemeToggle } from '../../context/ThemeContext';
import { COMPANY, companyValue } from '../../config/company';
import { FEATURES } from '../../config/features';
import { LEGAL_DOCS } from '../../content/legal';
import { calculatePublicEmi } from '../../lib/emi';
import { navigate } from '../../lib/router';
import { ShieldCheck, Calculator as CalculatorIcon, Users, Wallet, MessageSquare, FileText } from '../../components/icons';

function PublicHeader({ lang, setLang }) {
  const t = (key) => trText(lang, key);
  return (
    <header className="public-header">
      <a className="public-brand" href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>
        <span className="public-brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="28" height="28"><rect width="32" height="32" rx="7" fill="#004FCB" /><g fill="#FFFFFF"><rect x="6" y="6" width="8" height="8" rx="2" /><rect x="17" y="6" width="9" height="8" rx="2" /><rect x="6" y="17" width="8" height="9" rx="2" /><rect x="17" y="17" width="9" height="9" rx="2" /></g></svg>
        </span>
        <span className="public-brand-name">FinancePro</span>
      </a>
      <nav className="public-nav" aria-label={t('ui.footer_calculator')}>
        <a href="/calculator" onClick={(e) => { e.preventDefault(); navigate('/calculator'); }}>{t('ui.footer_calculator')}</a>
        <a href="/loans" onClick={(e) => { e.preventDefault(); navigate('/loans'); }}>{t('ui.products_title')}</a>
        <a href="/faq" onClick={(e) => { e.preventDefault(); navigate('/faq'); }}>{t('ui.footer_faq')}</a>
        <a href="/contact" onClick={(e) => { e.preventDefault(); navigate('/contact'); }}>{t('ui.footer_contact')}</a>
      </nav>
      <div className="public-header-controls">
        <div className="lang-toggle" role="group" aria-label={t('ui.switch_to_tamil')}>
          <button type="button" className={`lang-btn ${!isTamil(lang) ? 'active' : ''}`} aria-pressed={!isTamil(lang)} onClick={() => setLang('en')}>EN</button>
          <button type="button" className={`lang-btn ${isTamil(lang) ? 'active' : ''}`} aria-pressed={isTamil(lang)} onClick={() => setLang('ta')}>தமிழ்</button>
        </div>
        <ThemeToggle lang={lang} />
      </div>
    </header>
  );
}

function PublicFooter({ lang }) {
  const t = (key) => trText(lang, key);
  const legalName = companyValue('legalName');
  const registration = companyValue('registration');
  return (
    <footer className="public-footer">
      <div className="public-wrap public-footer-inner">
        <div>
          <div className="public-footer-company">{legalName || 'FinancePro'}</div>
          {registration && <div className="text-sm text-muted">{registration}</div>}
          <div className="text-sm text-muted">{t('ui.powered_by_atriowings_technologies')}</div>
        </div>
        <nav className="public-footer-links" aria-label="Legal">
          <a href="/privacy" onClick={(e) => { e.preventDefault(); navigate('/privacy'); }}>{t('ui.footer_privacy')}</a>
          <a href="/terms" onClick={(e) => { e.preventDefault(); navigate('/terms'); }}>{t('ui.footer_terms')}</a>
          <a href="/grievance" onClick={(e) => { e.preventDefault(); navigate('/grievance'); }}>{t('ui.footer_grievance')}</a>
          <a href="/contact" onClick={(e) => { e.preventDefault(); navigate('/contact'); }}>{t('ui.footer_contact')}</a>
        </nav>
      </div>
    </footer>
  );
}

export function PublicLayout({ lang, setLang, children }) {
  return (
    <div className="public-shell">
      <PublicHeader lang={lang} setLang={setLang} />
      <main className="public-main">{children}</main>
      <PublicFooter lang={lang} />
    </div>
  );
}

export function HomePage({ lang }) {
  const t = (key) => trText(lang, key);
  return (
    <div className="public-wrap">
      <section className="public-hero">
        <h1 className="tamil-text">{t('ui.home_hero_title')}</h1>
        <p className="tamil-text public-hero-sub">{t('ui.home_hero_sub')}</p>
        <p className="tamil-text text-muted">{t('ui.public_tagline')}</p>
        <div className="public-hero-actions">
          <button type="button" className="btn btn-primary" onClick={() => navigate('/calculator')}><CalculatorIcon size={16} /> {t('ui.home_calculator_cta')}</button>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/customer/login')}><Users size={16} /> {t('ui.home_customer_login_cta')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => navigate('/staff/login')}>{t('ui.home_staff_login_cta')}</button>
        </div>
      </section>
      <section className="public-trust-grid" aria-label={t('ui.home_trust_secure')}>
        <div className="card public-trust-card"><FileText size={20} /><p className="tamil-text">{t('ui.home_trust_charges')}</p></div>
        <div className="card public-trust-card"><MessageSquare size={20} /><p className="tamil-text">{t('ui.home_trust_support')}</p></div>
        <div className="card public-trust-card"><ShieldCheck size={20} /><p className="tamil-text">{t('ui.home_trust_secure')}</p></div>
      </section>
      <section className="public-section">
        <h2 className="tamil-text">{t('ui.products_title')}</h2>
        <p className="tamil-text text-muted">{t('ui.products_note')}</p>
        <button type="button" className="btn btn-secondary" onClick={() => navigate('/loans')}><Wallet size={16} /> {t('ui.home_products_cta')}</button>
      </section>
    </div>
  );
}

export function CalculatorPage({ lang }) {
  const t = (key) => trText(lang, key);
  const [amount, setAmount] = useState('100000');
  const [rate, setRate] = useState('12');
  const [tenure, setTenure] = useState('12');
  const [ratePeriod, setRatePeriod] = useState('annual');
  const [method, setMethod] = useState('reducing');
  const [error, setError] = useState('');

  const result = useMemo(() => {
    try {
      setError('');
      return calculatePublicEmi({
        principal: Number(amount),
        interestRate: Number(rate),
        ratePeriod,
        interestMethod: method,
        tenureMonths: Number(tenure),
      });
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, rate, tenure, ratePeriod, method]);

  function handleSubmit(e) {
    e.preventDefault();
    if (!result) setError(t('ui.calc_invalid'));
  }

  return (
    <div className="public-wrap">
      <h1 className="tamil-text">{t('ui.calc_title')}</h1>
      <p className="tamil-text text-muted">{t('ui.calc_sub')}</p>
      <form className="public-calc-form" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label className="form-label tamil-text" htmlFor="calc-amount">{t('ui.calc_amount')}</label>
          <input id="calc-amount" className="input" type="number" min="1" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </div>
        <div className="form-group">
          <label className="form-label tamil-text" htmlFor="calc-rate">{t('ui.calc_rate')}</label>
          <input id="calc-rate" className="input" type="number" min="0" step="any" value={rate} onChange={(e) => setRate(e.target.value)} required />
        </div>
        <div className="form-group">
          <label className="form-label tamil-text" htmlFor="calc-period">{t('ui.rate_period')}</label>
          <select id="calc-period" className="select" value={ratePeriod} onChange={(e) => setRatePeriod(e.target.value)}>
            <option value="annual">{t('ui.calc_rate_period_annual')}</option>
            <option value="monthly">{t('ui.calc_rate_period_monthly')}</option>
          </select>
        </div>
        <div className="form-group">
          <label className="form-label tamil-text" htmlFor="calc-tenure">{t('ui.calc_tenure')}</label>
          <input id="calc-tenure" className="input" type="number" min="1" max="360" step="1" value={tenure} onChange={(e) => setTenure(e.target.value)} required />
        </div>
        <div className="form-group">
          <label className="form-label tamil-text" htmlFor="calc-method">{t('ui.calculation_method')}</label>
          <select id="calc-method" className="select" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="reducing">{t('ui.calc_method_reducing')}</option>
            <option value="flat">{t('ui.calc_method_flat')}</option>
          </select>
        </div>
        <button type="submit" className="btn btn-primary">{t('ui.calc_title')}</button>
      </form>
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {result && (
        <>
          <div className="public-calc-results">
            <div className="card public-result-card"><div className="text-sm text-muted tamil-text">{t('ui.calc_emi')}</div><div className="public-result-value tabular">{formatINR(result.emi_amount)}</div></div>
            <div className="card public-result-card"><div className="text-sm text-muted tamil-text">{t('ui.calc_total_interest')}</div><div className="public-result-value tabular">{formatINR(result.total_interest)}</div></div>
            <div className="card public-result-card"><div className="text-sm text-muted tamil-text">{t('ui.calc_total_payable')}</div><div className="public-result-value tabular">{formatINR(result.total_payable)}</div></div>
          </div>
          <p className="tamil-text text-muted text-sm">{t('ui.calc_note_indicative')}</p>
          <h2 className="tamil-text">{t('ui.calc_schedule_title')}</h2>
          <div className="table-wrap public-schedule-wrap">
            <table className="table">
              <thead><tr><th>{t('ui.calc_col_instalment')}</th><th>{t('ui.principal')}</th><th>{t('ui.interest')}</th><th>{t('ui.calc_emi')}</th><th>{t('ui.calc_col_balance')}</th></tr></thead>
              <tbody>
                {result.schedule.map((row) => (
                  <tr key={row.installment_no}>
                    <td className="tabular">{row.installment_no}</td>
                    <td className="tabular">{formatINR(row.principal_due)}</td>
                    <td className="tabular">{formatINR(row.interest_due)}</td>
                    <td className="tabular">{formatINR(row.total_due)}</td>
                    <td className="tabular">{formatINR(row.remaining_principal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export function ProductsPage({ lang }) {
  const t = (key) => trText(lang, key);
  return (
    <div className="public-wrap">
      <h1 className="tamil-text">{t('ui.products_title')}</h1>
      <p className="tamil-text">{t('ui.products_note')}</p>
      <p className="tamil-text text-muted">{t('ui.products_obtain_note')}</p>
      <div className="public-hero-actions">
        <button type="button" className="btn btn-primary" onClick={() => navigate('/calculator')}><CalculatorIcon size={16} /> {t('ui.home_calculator_cta')}</button>
        <button type="button" className="btn btn-secondary" onClick={() => navigate('/contact')}>{t('ui.footer_contact')}</button>
      </div>
      {!FEATURES.loanProductsPublic && <p className="tamil-text text-muted text-sm">{t('ui.calc_note_indicative')}</p>}
    </div>
  );
}

export function FaqPage({ lang }) {
  const t = (key) => trText(lang, key);
  const items = [
    [t('ui.faq_q1'), t('ui.faq_a1')],
    [t('ui.faq_q2'), t('ui.faq_a2')],
    [t('ui.faq_q3'), t('ui.faq_a3')],
  ];
  return (
    <div className="public-wrap">
      <h1 className="tamil-text">{t('ui.faq_title')}</h1>
      {items.map(([q, a]) => (
        <section key={q} className="public-section">
          <h2 className="tamil-text">{q}</h2>
          <p className="tamil-text">{a}</p>
        </section>
      ))}
    </div>
  );
}

export function LegalPage({ lang, docKey }) {
  const t = (key) => trText(lang, key);
  const doc = LEGAL_DOCS[docKey];
  const sections = doc?.sections?.[isTamil(lang) ? 'ta' : 'en'] || [];
  const titleKey = { privacy: 'ui.page_title_privacy', terms: 'ui.page_title_terms', grievance: 'ui.page_title_grievance' }[docKey];
  return (
    <div className="public-wrap">
      <h1 className="tamil-text">{titleKey ? trText(lang, titleKey).replace(' — FinancePro', '') : ''}</h1>
      <div className="alert alert-warning tamil-text" role="note">{t('ui.legal_draft_banner')}</div>
      <p className="tamil-text text-muted text-sm">{t('ui.last_updated_label')}: {doc?.updated}</p>
      {sections.map((section) => (
        <section key={section.heading} className="public-section">
          <h2 className="tamil-text">{section.heading}</h2>
          <p className="tamil-text">{section.body}</p>
        </section>
      ))}
    </div>
  );
}

export function ContactPage({ lang }) {
  const t = (key) => trText(lang, key);
  const rows = [
    [t('ui.contact_phone_label'), companyValue('phone')],
    [t('ui.contact_whatsapp_label'), companyValue('whatsapp')],
    [t('ui.contact_email_label'), companyValue('email')],
    [t('ui.contact_hours_label'), companyValue('hours')],
    [t('ui.contact_address_label'), companyValue('address')],
    [t('ui.service_area_label'), companyValue('serviceArea')],
  ].filter(([, value]) => value);
  return (
    <div className="public-wrap">
      <h1 className="tamil-text">{t('ui.contact_title')}</h1>
      {rows.length === 0 ? (
        <p className="tamil-text text-muted">{t('ui.legal_draft_banner')}</p>
      ) : (
        <dl className="public-contact-list">
          {rows.map(([label, value]) => (
            <div key={label} className="public-contact-row">
              <dt className="tamil-text">{label}</dt>
              <dd className="tamil-text">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {companyValue('legalName') && <p className="tamil-text">{companyValue('legalName')}</p>}
      <p className="tamil-text text-muted text-sm">{t('ui.powered_by_atriowings_technologies')}</p>
    </div>
  );
}

export function NotFoundPage({ lang }) {
  const t = (key) => trText(lang, key);
  return (
    <div className="public-wrap public-notfound">
      <h1 className="tamil-text">{t('ui.not_found_title')}</h1>
      <p className="tamil-text text-muted">{t('ui.not_found_text')}</p>
      <div className="public-hero-actions">
        <button type="button" className="btn btn-primary" onClick={() => navigate('/customer/login')}>{t('ui.go_customer_login')}</button>
        <button type="button" className="btn btn-secondary" onClick={() => navigate('/')}>{t('ui.back_home')}</button>
      </div>
      {companyValue('phone') && <p className="tamil-text">{t('ui.contact_phone_label')}: {COMPANY.phone}</p>}
    </div>
  );
}
