import React, { useMemo, useState } from 'react';
import { trText, isTamil, formatINR } from '../../i18n/translations';
import { ThemeToggle } from '../../context/ThemeContext';
import { COMPANY, companyValue } from '../../config/company';
import { FEATURES } from '../../config/features';
import { LEGAL_DOCS } from '../../content/legal';
import { calculatePublicEmi } from '../../lib/emi';
import { navigate } from '../../lib/router';
import { ShieldCheck, Calculator as CalculatorIcon, Users, Wallet, MessageSquare, FileText, Eye, Briefcase, IndianRupee, ArrowRight, Menu, X } from '../../components/icons';
import FinanceProLogo from '../../components/FinanceProLogo';

function PublicHeader({ lang, setLang }) {
  const t = (key) => trText(lang, key);
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header className="public-header">
      <a className="public-brand" href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }} aria-label="FinancePro">
        <FinanceProLogo variant="full" size={32} />
      </a>
      <nav className="public-nav" aria-label={t('ui.footer_calculator')}>
        <a href="/calculator" onClick={(e) => { e.preventDefault(); navigate('/calculator'); }}>{t('ui.footer_calculator')}</a>
        <a href="/loans" onClick={(e) => { e.preventDefault(); navigate('/loans'); }}>{t('ui.products_title')}</a>
        <a href="/faq" onClick={(e) => { e.preventDefault(); navigate('/faq'); }}>{t('ui.footer_faq')}</a>
        <a href="/contact" onClick={(e) => { e.preventDefault(); navigate('/contact'); }}>{t('ui.footer_contact')}</a>
      </nav>
      <div className="public-header-controls">
        <div className="fp-pill-rail fp-pill-rail--sm lang-toggle" role="group" aria-label={t('ui.switch_to_tamil')}>
          <button type="button" className={`fp-pill-rail-item lang-btn ${!isTamil(lang) ? 'active' : ''}`} aria-pressed={!isTamil(lang)} onClick={() => setLang('en')}>EN</button>
          <button type="button" className={`lang-btn ${isTamil(lang) ? 'active' : ''}`} aria-pressed={isTamil(lang)} onClick={() => setLang('ta')}>தமிழ்</button>
        </div>
        <ThemeToggle lang={lang} />
        <button
          type="button"
          className="btn btn-primary public-get-started"
          onClick={() => navigate('/customer/login')}
        >
          {t('ui.get_started')}
        </button>
        <button
          type="button"
          className="public-menu-btn"
          aria-label={menuOpen ? t('ui.close') : t('ui.footer_calculator')}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
      {menuOpen && (
        <nav className="public-mobile-menu" aria-label={t('ui.footer_calculator')}>
          <a href="/calculator" onClick={(e) => { e.preventDefault(); setMenuOpen(false); navigate('/calculator'); }}>{t('ui.footer_calculator')}</a>
          <a href="/loans" onClick={(e) => { e.preventDefault(); setMenuOpen(false); navigate('/loans'); }}>{t('ui.products_title')}</a>
          <a href="/faq" onClick={(e) => { e.preventDefault(); setMenuOpen(false); navigate('/faq'); }}>{t('ui.footer_faq')}</a>
          <a href="/contact" onClick={(e) => { e.preventDefault(); setMenuOpen(false); navigate('/contact'); }}>{t('ui.footer_contact')}</a>
          <div className="public-hero-actions">
            <button type="button" className="btn btn-primary" onClick={() => { setMenuOpen(false); navigate('/customer/login'); }}>{t('ui.home_customer_login_cta')}</button>
            <button type="button" className="btn btn-secondary" onClick={() => { setMenuOpen(false); navigate('/staff/login'); }}>{t('ui.home_staff_login_cta')}</button>
          </div>
        </nav>
      )}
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
          <FinanceProLogo variant="full" size={32} />
          {legalName && legalName !== 'FinancePro' && <div className="public-footer-company">{legalName}</div>}
          {registration && <div className="text-sm text-muted">{registration}</div>}
          <div className="text-sm text-muted">{t('ui.powered_by_atriowings_technologies')}</div>
          <div className="text-sm text-muted">© 2026 {legalName || 'FinancePro'}. {t('ui.all_rights_reserved') || ''}</div>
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
  const sample = useMemo(
    () =>
      calculatePublicEmi({
        principal: 500000,
        interestRate: 10.5,
        ratePeriod: 'annual',
        interestMethod: 'reducing',
        tenureMonths: 24,
      }),
    []
  );
  const products = [
    { key: 'personal', icon: <Users size={20} />, rateKey: 'ui.loan_personal_rate', cardClass: 'public-product-personal' },
    { key: 'business', icon: <Briefcase size={20} />, rateKey: 'ui.loan_business_rate', cardClass: 'public-product-business' },
    { key: 'gold', icon: <IndianRupee size={20} />, rateKey: 'ui.loan_gold_rate', cardClass: 'public-product-gold', gold: true },
  ];
  return (
    <div className="public-home">
      <span className="public-watermark public-watermark-1" aria-hidden="true">₹</span>
      <span className="public-watermark public-watermark-2" aria-hidden="true">₹</span>
      <div className="public-wrap">
        <section className="public-hero">
          <div className="public-hero-grid">
            <div>
              <h1 className="tamil-text public-hero-title">{t('ui.home_hero_title')}</h1>
              <p className="tamil-text public-hero-sub">{t('ui.home_hero_sub')}</p>
              <div className="public-hero-actions">
                <button type="button" className="btn btn-primary" onClick={() => navigate('/calculator')}><CalculatorIcon size={16} /> {t('ui.home_calculator_cta')}</button>
                <button type="button" className="btn btn-secondary" onClick={() => navigate('/customer/login')}><Users size={16} /> {t('ui.home_customer_login_cta')}</button>
                <button type="button" className="btn btn-ghost" onClick={() => navigate('/staff/login')}>
                  {t('ui.home_staff_login_cta')} <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="public-visual" aria-hidden="true">
              <div className="public-phone">
                <div className="public-phone-bar" />
                <div className="public-phone-line" style={{ width: '45%' }} />
                <div className="public-phone-line" style={{ width: '70%' }} />
                <div className="public-phone-donut">
                  <svg width="112" height="112" viewBox="0 0 100 100" style={{ transform: 'rotate(-90deg)' }}>
                    <circle cx="50" cy="50" r="38" fill="none" stroke="var(--bg-elevated)" strokeWidth="11" />
                    <circle className="public-phone-arc" cx="50" cy="50" r="38" fill="none" strokeWidth="11" strokeLinecap="round" strokeDasharray="238.76" strokeDashoffset="42" />
                  </svg>
                </div>
                <div className="public-phone-line" />
                <div className="public-phone-line" style={{ width: '75%' }} />
              </div>
              <div className="public-summary-card">
                <div className="public-summary-head">
                  <span className="public-summary-dot" />
                  <span className="tamil-text">{t('ui.landing_summary')}</span>
                </div>
                <dl>
                  <div className="public-summary-row">
                    <dt className="text-muted tamil-text">{t('ui.landing_principal')}:</dt>
                    <dd className="tabular">{formatINR(500000)}</dd>
                  </div>
                  <div className="public-summary-row">
                    <dt className="text-muted tamil-text">{t('ui.landing_interest')}:</dt>
                    <dd className="tabular">{formatINR(sample.total_interest)}</dd>
                  </div>
                  <div className="public-summary-row">
                    <dt className="text-muted tamil-text">{t('ui.landing_tenure')}:</dt>
                    <dd className="tabular">24 {t('ui.landing_months')}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </section>

        <section className="public-section" aria-labelledby="home-why-title">
          <h2 id="home-why-title" className="tamil-text">{t('ui.why_choose_title')}</h2>
          <div className="public-trust-grid">
            <div className="card public-trust-card">
              <span className="public-trust-icon"><Eye size={22} /></span>
              <div>
                <p className="tamil-text" style={{ fontWeight: 700 }}>{t('ui.home_trust_charges')}</p>
                <p className="tamil-text text-muted text-sm">{t('ui.why1_desc')}</p>
              </div>
            </div>
            <div className="card public-trust-card">
              <span className="public-trust-icon"><MessageSquare size={22} /></span>
              <div>
                <p className="tamil-text" style={{ fontWeight: 700 }}>{t('ui.home_trust_support')}</p>
                <p className="tamil-text text-muted text-sm">{t('ui.why2_desc')}</p>
              </div>
            </div>
            <div className="card public-trust-card">
              <span className="public-trust-icon"><ShieldCheck size={22} /></span>
              <div>
                <p className="tamil-text" style={{ fontWeight: 700 }}>{t('ui.home_trust_secure')}</p>
                <p className="tamil-text text-muted text-sm">{t('ui.why3_desc')}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="public-section" aria-labelledby="home-products-title">
          <h2 id="home-products-title" className="tamil-text">{t('ui.solutions_title')}</h2>
          <p className="tamil-text text-muted">{t('ui.solutions_sub')}</p>
          <div className="public-products-grid" style={{ marginTop: 'var(--space-4)' }}>
            {products.map((product) => (
              <div key={product.key} className={`public-product-card ${product.cardClass}`}>
                <div className="public-product-left">
                  <span className={`public-product-icon${product.gold ? ' public-product-icon-gold' : ''}`}>{product.icon}</span>
                  <div>
                    <h3 className="tamil-text">{t(`ui.loan_${product.key}`)}</h3>
                    <p className="text-sm text-muted tamil-text">{t(product.rateKey)}</p>
                  </div>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/calculator')}>
                  {t('ui.apply_now')}
                </button>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 'var(--space-5)', textAlign: 'center' }}>
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/loans')}>
              <Wallet size={16} /> {t('ui.home_products_cta')} <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
          <p className="tamil-text text-muted text-sm" style={{ marginTop: 'var(--space-3)', textAlign: 'center' }}>
            {t('ui.products_note')}
          </p>
        </section>
      </div>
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

  const amountNum = amount === '' || amount === null || amount === undefined ? NaN : Number(amount);
  const rateNum = rate === '' || rate === null || rate === undefined ? NaN : Number(rate);
  const tenureNum = tenure === '' || tenure === null || tenure === undefined ? NaN : Number(tenure);
  const isValidInput =
    Number.isFinite(amountNum) && amountNum > 0 &&
    Number.isFinite(tenureNum) && tenureNum > 0 &&
    Number.isFinite(rateNum) && rateNum >= 0;

  const result = useMemo(() => {
    if (!isValidInput) {
      return { emi_amount: 0, total_interest: 0, total_payable: 0, schedule: [] };
    }
    try {
      return calculatePublicEmi({
        principal: amountNum,
        interestRate: rateNum,
        ratePeriod,
        interestMethod: method,
        tenureMonths: tenureNum,
      });
    } catch {
      return { emi_amount: 0, total_interest: 0, total_payable: 0, schedule: [] };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount, rate, tenure, ratePeriod, method]);

  function handleSubmit(e) {
    e.preventDefault();
    if (!isValidInput) setError(t('ui.calc_invalid'));
    else setError('');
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
      {error && !isValidInput && <div className="alert alert-danger" role="alert">{error}</div>}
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
                {result.schedule.length === 0 && (
                  <tr>
                    <td colSpan={5} className="muted text-center p-6 tamil-text">
                      {t('ui.enter_loan_amount_to_see_schedule')}
                    </td>
                  </tr>
                )}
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
