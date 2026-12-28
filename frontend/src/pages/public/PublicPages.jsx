import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FpSheet } from '../../components/ui/fp-sheet';
import { trText, isTamil, formatINR } from '../../i18n/translations';
import { ThemeToggle } from '../../context/ThemeContext';
import { COMPANY, companyValue } from '../../config/company';
import { FEATURES } from '../../config/features';
import { LEGAL_DOCS } from '../../content/legal';
import { calculatePublicEmi } from '../../lib/emi';
import { navigate } from '../../lib/router';
import { CalendarCheck, Check, ChevronDown, Info, MessageCircle, UserRound } from 'lucide-react';
import { ShieldCheck, Calculator as CalculatorIcon, Users, Wallet, MessageSquare, FileText, Eye, Briefcase, IndianRupee, ArrowRight, Menu, X } from '../../components/icons';
import FinanceProLogo from '../../components/FinanceProLogo';
import AiEmiAdvisorBox from '../../components/ai/AiEmiAdvisorBox';
import SupportTriageCard from '../../components/ai/SupportTriageCard';
import { AiHeaderButton } from '../../components/ai/FinanceProChatbot';

function LandingIcon({ name, size = 20 }) {
  const common = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  const paths = {
    people: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
    wallet: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 9h18M16 14h.01" /><path d="M6 5V3h11" /></>,
    shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></>,
    briefcase: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18M10 12v2h4v-2" /></>,
    message: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" /></>,
    document: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
    calculator: <><rect x="5" y="2" width="14" height="20" rx="2" /><path d="M8 6h8M8 11h2m4 0h2m-8 4h2m4 0h2m-8 4h2m4 0h2" /></>,
    rupee: <><path d="M6 5h12M6 9h12M8 5c5 0 5 7 0 7H6l9 8" /></>,
    chart: <><path d="M3 3v18h18" /><path d="m7 14 4-4 3 3 6-7" /><path d="M16 6h4v4" /></>,
    person: <><circle cx="12" cy="8" r="4" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" /></>,
    offices: <><path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h.01M9 13h.01M9 17h.01M15 9h.01M15 13h.01M15 17h.01" /></>,
    org: <><rect x="9" y="3" width="6" height="5" rx="1" /><rect x="2.5" y="16" width="6" height="5" rx="1" /><rect x="15.5" y="16" width="6" height="5" rx="1" /><path d="M12 8v4M5.5 16v-4h13v4" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  };
  return <svg {...common}>{paths[name] || paths.document}</svg>;
}

function PublicHeader({ lang, setLang }) {
  const t = (key) => trText(lang, key);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);

  // Move focus inside the sheet on open (Vaul does not auto-focus when the
  // drawer is controlled without a Trigger); the primitive traps Tab there.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const timer = window.setTimeout(() => closeButtonRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [menuOpen]);

  // Border + shadow only once the page has scrolled past 8px (no layout shift:
  // the 1px border box is reserved from the start, only its colour changes).
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const closeMenu = (open) => {
    setMenuOpen(open);
    if (!open) {
      // Return focus to the menu button after the sheet closes.
      window.setTimeout(() => menuButtonRef.current?.focus(), 0);
    }
  };

  return (
    <header className={`public-header${isTamil(lang) ? ' public-header--tamil' : ''}${scrolled ? ' is-scrolled' : ''}`}>
      <a className="public-brand" href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }} aria-label="FinancePro">
        <FinanceProLogo variant="full" size={32} />
      </a>
      <nav className="public-nav" aria-label="Primary">
        <a href="#landing-modes">{t('ui.landing_nav_modes')}</a>
        <a href="#landing-capabilities">{t('ui.landing_nav_capabilities')}</a>
        <a href="#landing-pricing">{t('ui.landing_nav_pricing')}</a>
        <a href="/calculator" onClick={(e) => { e.preventDefault(); navigate('/calculator'); }}>{t('ui.footer_calculator')}</a>
        <a href="/loans" onClick={(e) => { e.preventDefault(); navigate('/loans'); }}>{t('ui.products_title')}</a>
        <a href="/faq" onClick={(e) => { e.preventDefault(); navigate('/faq'); }}>{t('ui.footer_faq')}</a>
        <a href="/contact" onClick={(e) => { e.preventDefault(); navigate('/contact'); }}>{t('ui.footer_contact')}</a>
      </nav>
      <div className="public-header-controls">
        <div className="fp-pill-rail fp-pill-rail--sm lang-toggle public-lang-toggle" role="group" aria-label={t('ui.language_label')}>
          <button type="button" className={`fp-pill-rail-item lang-btn ${!isTamil(lang) ? 'active' : ''}`} aria-pressed={!isTamil(lang)} aria-label={t('ui.lang_english_label')} onClick={() => setLang('en')}>EN</button>
          <button type="button" className={`fp-pill-rail-item lang-btn ${isTamil(lang) ? 'active' : ''}`} aria-pressed={isTamil(lang)} aria-label={t('ui.lang_tamil_label')} onClick={() => setLang('ta')}><span className="public-lang-short" aria-hidden="true">த</span><span className="public-lang-full" aria-hidden="true">தமிழ்</span></button>
        </div>
        <AiHeaderButton lang={lang} />
        <ThemeToggle lang={lang} className="public-theme-toggle" />
        <button
          type="button"
          className="btn btn-primary public-get-started"
          onClick={() => navigate('/customer/login')}
        >
          {t('ui.get_started')}
        </button>
        <button
          type="button"
          ref={menuButtonRef}
          className="public-menu-btn"
          aria-label={t('ui.open_menu')}
          aria-expanded={menuOpen}
          aria-haspopup="dialog"
          aria-controls="public-mobile-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Menu size={20} />
        </button>
      </div>
      {/* Mobile menu: existing shadcn Sheet (Vaul) primitive — Esc, outside
          click, focus handling and body scroll lock come from the primitive. */}
      <FpSheet
        open={menuOpen}
        onOpenChange={closeMenu}
        title={t('ui.toggle_navigation')}
        className="public-mobile-sheet"
      >
        <div id="public-mobile-menu" className="public-mobile-menu-panel">
          <div className="public-mobile-drawer-head">
            <FinanceProLogo variant="full" size={28} />
            <button type="button" ref={closeButtonRef} className="public-menu-close" aria-label={t('ui.close')} onClick={() => closeMenu(false)}>
              <X size={20} />
            </button>
          </div>
          <nav className="public-mobile-menu" aria-label="Mobile">
            <a href="#landing-modes" onClick={() => closeMenu(false)}>{t('ui.landing_nav_modes')}</a>
            <a href="#landing-capabilities" onClick={() => closeMenu(false)}>{t('ui.landing_nav_capabilities')}</a>
            <a href="#landing-pricing" onClick={() => closeMenu(false)}>{t('ui.landing_nav_pricing')}</a>
            <a href="/calculator" onClick={(e) => { e.preventDefault(); closeMenu(false); navigate('/calculator'); }}>{t('ui.footer_calculator')}</a>
            <a href="/loans" onClick={(e) => { e.preventDefault(); closeMenu(false); navigate('/loans'); }}>{t('ui.products_title')}</a>
            <a href="/faq" onClick={(e) => { e.preventDefault(); closeMenu(false); navigate('/faq'); }}>{t('ui.footer_faq')}</a>
            <a href="/contact" onClick={(e) => { e.preventDefault(); closeMenu(false); navigate('/contact'); }}>{t('ui.footer_contact')}</a>
          </nav>
          <div className="public-mobile-menu-actions">
            <button type="button" className="btn btn-primary" onClick={() => { closeMenu(false); navigate('/customer/login'); }}>{t('ui.home_customer_login_cta')}</button>
            <button type="button" className="btn btn-secondary" onClick={() => { closeMenu(false); navigate('/staff/login'); }}>{t('ui.home_staff_login_cta')}</button>
          </div>
        </div>
      </FpSheet>
    </header>
  );
}

function PublicFooter({ lang }) {
  const t = (key) => trText(lang, key);
  const legalName = companyValue('legalName');
  const registration = companyValue('registration');
  return (
    <footer className="public-footer public-footer-rich">
      <div className="public-wrap">
        <div className="public-footer-grid">
          <div className="public-footer-about">
            <FinanceProLogo variant="full" size={32} />
            <p className="tamil-text">{t('ui.solutions_sub')}</p>
            {legalName && legalName !== 'FinancePro' && <div className="public-footer-company">{legalName}</div>}
            {registration && <div className="text-sm text-muted">{registration}</div>}
          </div>
          <nav aria-label={t('ui.footer_product')}><h3>{t('ui.footer_product')}</h3><a href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>{t('ui.back_home')}</a><a href="/loans" onClick={(e) => { e.preventDefault(); navigate('/loans'); }}>{t('ui.products_title')}</a><a href="/calculator" onClick={(e) => { e.preventDefault(); navigate('/calculator'); }}>{t('ui.footer_calculator')}</a><a href="/faq" onClick={(e) => { e.preventDefault(); navigate('/faq'); }}>{t('ui.footer_faq')}</a></nav>
          <nav aria-label={t('ui.footer_account')}><h3>{t('ui.footer_account')}</h3><a href="/customer/login" onClick={(e) => { e.preventDefault(); navigate('/customer/login'); }}>{t('ui.home_customer_login_cta')}</a><a href="/staff/login" onClick={(e) => { e.preventDefault(); navigate('/staff/login'); }}>{t('ui.home_staff_login_cta')}</a><a href="/contact" onClick={(e) => { e.preventDefault(); navigate('/contact'); }}>{t('ui.footer_contact')}</a></nav>
          <nav aria-label={t('ui.footer_legal')}><h3>{t('ui.footer_legal')}</h3><a href="/privacy" onClick={(e) => { e.preventDefault(); navigate('/privacy'); }}>{t('ui.footer_privacy')}</a><a href="/terms" onClick={(e) => { e.preventDefault(); navigate('/terms'); }}>{t('ui.footer_terms')}</a><a href="/grievance" onClick={(e) => { e.preventDefault(); navigate('/grievance'); }}>{t('ui.footer_grievance')}</a></nav>
        </div>
        <div className="public-footer-base"><span>{t('ui.powered_by_atriowings_technologies')}</span><span>© {new Date().getFullYear()} {legalName || 'FinancePro'}. {t('ui.all_rights_reserved')}</span></div>
      </div>
    </footer>
  );
}

export function PublicLayout({ lang, setLang, children }) {
  const t = (key) => trText(lang, key);
  return (
    <div className="public-shell">
      <a className="public-skip-link" href="#public-main-content">{t('ui.skip_to_content')}</a>
      <PublicHeader lang={lang} setLang={setLang} />
      <main className="public-main" id="public-main-content" tabIndex={-1}>{children}</main>
      <PublicFooter lang={lang} />
    </div>
  );
}

export function HomePage({ lang }) {
  const t = (key) => trText(lang, key);
  const [activeMode, setActiveMode] = useState(0);
  const [activeShowcase, setActiveShowcase] = useState(0);
  const [activePhoto, setActivePhoto] = useState(0);
  const [photoPaused, setPhotoPaused] = useState(false);
  const modes = [
    { n: '01', icon: 'person', title: 'ui.mode_solo_title', text: 'ui.mode_solo_desc', photo: 'solo-lender.webp', tags: ['ui.mode_tag_customers', 'ui.mode_tag_loans', 'ui.mode_tag_reports'] },
    { n: '02', icon: 'team', title: 'ui.mode_small_title', text: 'ui.mode_small_desc', photo: 'small-business-team.webp', tags: ['ui.mode_tag_assignments', 'ui.mode_tag_collections', 'ui.mode_tag_approvals'] },
    { n: '03', icon: 'offices', title: 'ui.mode_medium_title', text: 'ui.mode_medium_desc', photo: 'medium-business-office.webp', tags: ['ui.mode_tag_branches', 'ui.mode_tag_teams', 'ui.mode_tag_reporting'] },
    { n: '04', icon: 'org', title: 'ui.mode_enterprise_title', text: 'ui.mode_enterprise_desc', photo: 'enterprise-office.webp', tags: ['ui.mode_tag_hierarchy', 'ui.mode_tag_permissions', 'ui.mode_tag_audit'] },
  ];
  const capabilities = [
    { title: 'ui.feature_lifecycle_title', description: 'ui.feature_lifecycle_desc', photo: 'workspace-loan-review.webp', icon: <LandingIcon name="wallet" size={20} /> },
    { title: 'ui.cap_payments_title', description: 'ui.cap_payments_desc', photo: 'workspace-receipt-payment.webp', icon: <LandingIcon name="rupee" size={20} /> },
    { title: 'ui.feature_kyc_title', description: 'ui.feature_kyc_desc', photo: 'workspace-customer-onboarding.webp', icon: <LandingIcon name="shield" size={20} /> },
    { title: 'ui.cap_collections_title', description: 'ui.cap_collections_desc', photo: 'field-collection.webp', icon: <LandingIcon name="people" size={20} /> },
    { title: 'ui.feature_role_title', description: 'ui.feature_role_desc', photo: 'workspace-team-operations.webp', icon: <LandingIcon name="briefcase" size={20} /> },
    { title: 'ui.feature_bilingual_title', description: 'ui.feature_bilingual_desc', icon: <LandingIcon name="message" size={20} /> },
  ];
  const platformAreas = [
    { title: 'ui.customers', description: 'ui.feature_kyc_desc', icon: <LandingIcon name="people" size={18} /> },
    { title: 'ui.loans', description: 'ui.feature_lifecycle_desc', icon: <LandingIcon name="wallet" size={18} /> },
    { title: 'ui.payments', description: 'ui.cap_payments_desc', icon: <LandingIcon name="rupee" size={18} /> },
    { title: 'ui.cap_collections_title', description: 'ui.cap_collections_desc', icon: <LandingIcon name="document" size={18} /> },
  ];
  const landingPhotos = [
    { src: 'customer-consultation.webp', title: 'ui.customers', description: 'ui.feature_kyc_desc', shape: 'lead' },
    { src: 'field-collection.webp', title: 'ui.cap_collections_title', description: 'ui.cap_collections_desc' },
    { src: 'branch-team.webp', title: 'ui.feature_role_title', description: 'ui.feature_role_desc' },
    { src: 'loan-agreement.webp', title: 'ui.loans', description: 'ui.feature_lifecycle_desc' },
    { src: 'small-business.webp', title: 'ui.mode_small_title', description: 'ui.mode_small_desc' },
    { src: 'gold-loan.webp', title: 'ui.products_title', description: 'ui.cap_payments_desc' },
    { src: 'customer-support.webp', title: 'ui.customers', description: 'ui.feature_lifecycle_desc' },
    { src: 'mobile-security.webp', title: 'ui.feature_kyc_title', description: 'ui.feature_kyc_desc' },
    { src: 'financial-growth.webp', title: 'ui.landing_savings_growth', description: 'ui.landing_savings_growth_desc' },
  ];
  const plans = [
    { title: 'ui.mode_solo_title', text: 'ui.plan_solo_desc', features: ['ui.plan_customer_loan', 'ui.plan_schedule_receipt', 'ui.plan_essential_reports'] },
    { title: 'ui.mode_small_title', text: 'ui.plan_small_desc', features: ['ui.plan_everything_solo', 'ui.plan_staff_assignments', 'ui.plan_daily_collections'] },
    { title: 'ui.mode_medium_title', text: 'ui.plan_medium_desc', features: ['ui.plan_everything_small', 'ui.plan_branch_team', 'ui.plan_approval_reporting'] },
    { title: 'ui.mode_enterprise_title', text: 'ui.plan_enterprise_desc', features: ['ui.plan_everything_medium', 'ui.plan_org_hierarchy', 'ui.plan_governance'] },
  ];
  const journeySteps = [
    { n: '01', icon: <LandingIcon name="people" size={19} />, label: t('ui.customers') },
    { n: '02', icon: <LandingIcon name="wallet" size={19} />, label: t('ui.loans') },
    { n: '03', icon: <LandingIcon name="rupee" size={19} />, label: t('ui.payments') },
    { n: '04', icon: <LandingIcon name="chart" size={19} />, label: t('ui.landing_digital_reports') },
  ];
  const sizeIcons = { '01': <LandingIcon name="people" size={19} />, '02': <LandingIcon name="briefcase" size={19} />, '03': <LandingIcon name="wallet" size={19} />, '04': <LandingIcon name="shield" size={19} /> };
  const activeModeData = modes[activeMode];
  const showcaseItems = capabilities.slice(0, 5);
  useEffect(() => {
    if (photoPaused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = window.setInterval(() => setActivePhoto((current) => (current + 1) % landingPhotos.length), 4200);
    return () => window.clearInterval(timer);
  }, [photoPaused, activePhoto, landingPhotos.length]);
  return (
    <div className="public-home">
      <section className="public-landing-hero">
        <div className="public-wrap public-landing-hero-grid">
          <div className="public-landing-copy">
            <p className="public-eyebrow">{t('ui.solutions_sub')}</p>
            <h1 className="tamil-text public-hero-title">{t('ui.home_hero_title')}</h1>
            <p className="tamil-text public-hero-sub">{t('ui.home_hero_sub')}</p>
            <div className="public-hero-actions">
              <button type="button" className="btn btn-primary" onClick={() => navigate('/customer/login')}><LandingIcon name="people" size={16} /> {t('ui.home_customer_login_cta')}</button>
              <button type="button" className="btn btn-hero-outline" onClick={() => navigate('/staff/login')}><LandingIcon name="briefcase" size={16} /> {t('ui.home_staff_login_cta')} <LandingIcon name="arrow" size={16} /></button>
            </div>
            <div className="public-hero-secondary">
              <span className="hero-scope-note tamil-text">{t('ui.hero_scope_line')}</span>
              <button type="button" onClick={() => navigate('/calculator')}><LandingIcon name="calculator" size={16} /> {t('ui.home_calculator_cta')}</button>
            </div>
          </div>
          <div className="public-landing-visual" aria-label={t('ui.feature_lifecycle_title')} onPointerMove={(event) => {
            if (!window.matchMedia('(pointer:fine)').matches) return;
            const box = event.currentTarget.getBoundingClientRect();
            event.currentTarget.style.setProperty('--hero-tilt-x', `${(((event.clientX - box.left) / box.width) - .5) * 8}deg`);
            event.currentTarget.style.setProperty('--hero-tilt-y', `${(((event.clientY - box.top) / box.height) - .5) * -6}deg`);
          }} onPointerLeave={(event) => {
            event.currentTarget.style.setProperty('--hero-tilt-x', '0deg');
            event.currentTarget.style.setProperty('--hero-tilt-y', '0deg');
          }}>
            <div className="landing-credit-stack">
              <div className="landing-credit-card landing-credit-card--back"><span className="landing-card-orbit" /></div>
              <div className="landing-credit-card landing-credit-card--front">
                <div className="landing-credit-top"><FinanceProLogo size={32} /><span className="landing-contactless" aria-label="Contactless"><span /><span /><span /></span></div>
                <div className="landing-chip" aria-hidden="true"><i /><i /><i /><i /></div>
                <div className="landing-credit-label">{t('ui.landing_card_platform')}</div>
                <div className="landing-credit-bottom"><span>{t('ui.landing_card_context')}</span><LandingIcon name="rupee" size={24} /></div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <div className="public-landing-ribbons" aria-hidden="true">
        <div className="public-landing-ribbon"><div className="landing-ribbon-track">{[0, 1, 2, 3].map((copy) => <span key={copy}>{t('ui.customers')} <i>✦</i> <b>{t('ui.loans')}</b> <i>✦</i> {t('ui.payments')} <i>✦</i> <b>{t('ui.landing_digital_reports')}</b></span>)}</div></div>
        <div className="public-landing-ribbon public-landing-ribbon--reverse"><div className="landing-ribbon-track">{[0, 1, 2, 3].map((copy) => <span key={copy}><b>{t('ui.feature_bilingual_title')}</b> <i>✦</i> <b>INR · ₹</b> <i>✦</i> {t('ui.home_calculator_cta')}</span>)}</div></div>
      </div>
      <section className="public-wrap public-landing-section landing-service-section" aria-labelledby="landing-service-title">
        <div className="landing-service-copy"><p className="public-eyebrow">{t('ui.landing_section_01')}</p><h2 id="landing-service-title" className="tamil-text">{t('ui.landing_service_title')}</h2><p className="tamil-text text-muted">{t('ui.landing_service_desc')}</p><button type="button" className="landing-text-link" onClick={() => document.getElementById('landing-modes')?.scrollIntoView({ behavior: 'smooth' })}>{t('ui.landing_modes_cta')} <LandingIcon name="arrow" size={16} /></button></div>
        <div className="landing-platform-grid">{platformAreas.map((area, index) => <article key={area.title} className={`landing-platform-card${index === 1 ? ' landing-platform-card--featured' : ''}`}><span className="landing-platform-icon">{area.icon}</span><h3 className="tamil-text">{t(area.title)}</h3><p className="tamil-text text-muted">{t(area.description)}</p></article>)}</div>
      </section>
      <section className="public-landing-photo-story" aria-labelledby="landing-photo-title">
        <div className="public-wrap">
          <div className="public-section-heading"><p className="public-eyebrow">{t('ui.landing_photos_kicker')}</p><h2 id="landing-photo-title" className="tamil-text">{t('ui.landing_photos_title')}</h2><p className="tamil-text text-muted">{t('ui.landing_photos_desc')}</p></div>
          <div className="landing-photo-carousel" role="region" aria-roledescription="carousel" aria-label={t('ui.landing_photos_title')} onMouseEnter={() => setPhotoPaused(true)} onMouseLeave={() => setPhotoPaused(false)} onFocus={() => setPhotoPaused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setPhotoPaused(false); }} onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            setActivePhoto((current) => (current + (event.key === 'ArrowRight' ? 1 : landingPhotos.length - 1)) % landingPhotos.length);
          }}>
            <div className="landing-photo-stage" aria-live="off">
              {landingPhotos.map((photo, index) => {
                const offset = ((index - activePhoto + landingPhotos.length + Math.floor(landingPhotos.length / 2)) % landingPhotos.length) - Math.floor(landingPhotos.length / 2);
                const distance = Math.abs(offset);
                return <button type="button" className={`landing-photo-card${offset === 0 ? ' is-active' : ''}`} key={photo.src} aria-label={`${t(photo.title)}: ${t(photo.description)}`} aria-pressed={offset === 0} tabIndex={offset === 0 ? 0 : -1} style={{ '--photo-x': `${offset * 14}vw`, '--photo-z': `${offset === 0 ? 110 : -distance * 72}px`, '--photo-yaw': `${offset === 0 ? 0 : -Math.sign(offset) * Math.min(distance * 7, 26)}deg`, '--photo-scale': offset === 0 ? 1 : Math.max(.76, 1 - distance * .055), zIndex: 20 - distance, opacity: distance > 3 ? .08 : 1 }} onClick={() => setActivePhoto(index)}>
                  <img src={`/images/landing/${photo.src}`} alt={t(photo.title)} loading={distance < 2 ? 'eager' : 'lazy'} decoding="async" />
                  <span className="landing-photo-caption"><strong className="tamil-text">{t(photo.title)}</strong><span className="tamil-text">{t(photo.description)}</span></span>
                </button>;
              })}
            </div>
            <div className="landing-photo-controls">
              <button type="button" aria-label={t('ui.landing_showcase_previous')} onClick={() => setActivePhoto((activePhoto + landingPhotos.length - 1) % landingPhotos.length)}><LandingIcon name="arrow" size={18} /></button>
              <span aria-live="polite">{String(activePhoto + 1).padStart(2, '0')} <i>/</i> {String(landingPhotos.length).padStart(2, '0')}</span>
              <button type="button" aria-label={t('ui.landing_showcase_next')} onClick={() => setActivePhoto((activePhoto + 1) % landingPhotos.length)}><LandingIcon name="arrow" size={18} /></button>
            </div>
          </div>
        </div>
      </section>
      <section className="public-landing-modes" id="landing-modes" aria-labelledby="landing-modes-title">
        <div className="public-wrap">
          <div className="landing-modes-intro"><div><p className="public-eyebrow">{t('ui.landing_section_02')}</p><h2 id="landing-modes-title" className="tamil-text">{t('ui.landing_modes_title')}</h2></div><p className="tamil-text landing-dark-copy">{t('ui.landing_modes_desc')}</p></div>
          <div className="landing-mode-tabs" role="tablist" aria-label={t('ui.landing_nav_modes')} onKeyDown={(event) => {
            if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
            event.preventDefault();
            const next = (activeMode + (event.key === 'ArrowRight' ? 1 : modes.length - 1)) % modes.length;
            setActiveMode(next);
            event.currentTarget.querySelectorAll('[role="tab"]')[next]?.focus();
          }}>
            {modes.map((mode, index) => <button key={mode.n} type="button" role="tab" id={`landing-mode-tab-${index}`} aria-selected={activeMode === index} aria-controls="landing-mode-panel" tabIndex={activeMode === index ? 0 : -1} className={activeMode === index ? 'is-active' : ''} onClick={() => setActiveMode(index)}><LandingIcon name={mode.icon} size={19} /><span className="landing-mode-tab-number">{mode.n}</span><span className="landing-mode-tab-title">{t(mode.title)}</span></button>)}
          </div>
          <div className="landing-mode-stage" onPointerMove={(event) => {
            if (!window.matchMedia('(pointer:fine)').matches) return;
            const box = event.currentTarget.getBoundingClientRect();
            const x = (event.clientX - box.left) / box.width - .5;
            const y = (event.clientY - box.top) / box.height - .5;
            event.currentTarget.style.setProperty('--stage-x', `${(x * 4).toFixed(2)}deg`);
            event.currentTarget.style.setProperty('--stage-y', `${(y * -3).toFixed(2)}deg`);
          }} onPointerLeave={(event) => {
            event.currentTarget.style.setProperty('--stage-x', '0deg');
            event.currentTarget.style.setProperty('--stage-y', '0deg');
          }}>
            <div className="landing-mode-stage-copy" id="landing-mode-panel" role="tabpanel" aria-labelledby={`landing-mode-tab-${activeMode}`} key={activeMode}>
              <span className="landing-stage-number">{activeModeData.n}</span>
              <h3 className="tamil-text">{t(activeModeData.title)}</h3>
              <p className="tamil-text">{t(activeModeData.text)}</p>
              <div className="landing-mode-tags">{activeModeData.tags.map((tag) => <span key={tag}>{t(tag)}</span>)}</div>
            </div>
            <div className={`landing-mode-preview landing-mode-preview-${activeMode}`} aria-hidden="true">
              <img className="landing-mode-photo" src={`/images/landing/${activeModeData.photo}`} alt="" />
              <div className="landing-preview-float landing-preview-float-a"><span>{sizeIcons[activeModeData.n]}</span>{t(activeModeData.tags[0])}</div>
              <div className="landing-preview-float landing-preview-float-b"><span>{sizeIcons[activeModeData.n]}</span>{t(activeModeData.tags[1])}</div>
            </div>
          </div>
        </div>
      </section>
      <section className="public-wrap public-landing-section" aria-labelledby="landing-capabilities">
        <div className="public-section-heading"><p className="public-eyebrow">{t('ui.landing_section_03')}</p><h2 id="landing-capabilities" className="tamil-text">{t('ui.landing_capabilities_title')}</h2><p className="tamil-text text-muted">{t('ui.landing_capabilities_desc')}</p></div>
        <div className="landing-capability-grid">{capabilities.map((item) => <article className="landing-capability-card" key={item.title}><span className="landing-capability-icon">{item.icon}</span><h3 className="tamil-text">{t(item.title)}</h3><p className="tamil-text text-muted">{t(item.description)}</p></article>)}</div>
      </section>
      <section className="public-landing-showcase" aria-labelledby="landing-showcase-title">
        <div className="public-wrap">
          <div className="public-section-heading"><p className="public-eyebrow">{t('ui.landing_showcase_kicker')}</p><h2 id="landing-showcase-title" className="tamil-text">{t('ui.landing_showcase_title')}</h2><p className="tamil-text text-muted">{t('ui.landing_showcase_desc')}</p></div>
          <div className="landing-showcase" aria-roledescription="carousel">
            <div className={`landing-showcase-visual landing-showcase-visual-${activeShowcase}`} aria-hidden="true"><img key={activeShowcase} className="landing-showcase-photo" src={`/images/landing/${showcaseItems[activeShowcase].photo}`} alt="" loading="eager" decoding="async" /></div>
            <div className="landing-showcase-copy" aria-live="polite" aria-atomic="true"><span className="landing-showcase-count">{String(activeShowcase + 1).padStart(2, '0')} / {String(showcaseItems.length).padStart(2, '0')}</span><div className="landing-showcase-icon">{showcaseItems[activeShowcase].icon}</div><h3 className="tamil-text">{t(showcaseItems[activeShowcase].title)}</h3><p className="tamil-text text-muted">{t(showcaseItems[activeShowcase].description)}</p><div className="landing-showcase-controls"><button type="button" aria-label={t('ui.landing_showcase_previous')} onClick={() => setActiveShowcase((activeShowcase + showcaseItems.length - 1) % showcaseItems.length)}><LandingIcon name="arrow" size={18} /></button><button type="button" aria-label={t('ui.landing_showcase_next')} onClick={() => setActiveShowcase((activeShowcase + 1) % showcaseItems.length)}><LandingIcon name="arrow" size={18} /></button><div className="landing-showcase-dots" role="tablist" aria-label={t('ui.landing_showcase_title')}>{showcaseItems.map((item, index) => <button key={item.title} type="button" role="tab" aria-selected={activeShowcase === index} aria-label={`${index + 1} / ${showcaseItems.length}`} onClick={() => setActiveShowcase(index)} />)}</div></div></div>
          </div>
        </div>
      </section>
      <section className="public-landing-journey" aria-labelledby="landing-journey-title">
        <div className="public-wrap landing-journey-inner">
          <div><p className="public-eyebrow">{t('ui.landing_section_04')}</p><h2 id="landing-journey-title" className="tamil-text">{t('ui.landing_journey_title')}</h2><p className="tamil-text text-muted">{t('ui.landing_journey_desc')}</p></div>
          <div className="landing-journey-grid">{journeySteps.map((step) => <article key={step.n} className="landing-journey-card"><span className="landing-journey-num">{step.n}</span><span className="landing-journey-ic">{step.icon}</span><h3 className="tamil-text">{step.label}</h3></article>)}</div>
        </div>
      </section>
      <section className="public-landing-trust" aria-labelledby="landing-trust-title"><div className="public-wrap landing-trust-inner"><div><p className="public-eyebrow">{t('ui.landing_section_05')}</p><h2 id="landing-trust-title" className="tamil-text">{t('ui.landing_trust_title')}</h2><ul className="landing-trust-list">{['ui.landing_trust_1', 'ui.landing_trust_2', 'ui.landing_trust_3', 'ui.landing_trust_4'].map((key) => <li key={key}><LandingIcon name="shield" size={17} />{t(key)}</li>)}</ul></div><aside className="landing-trust-panel"><span className="landing-trust-mark"><LandingIcon name="shield" size={26} /></span><h3 className="tamil-text">{t('ui.landing_trust_panel_title')}</h3><p className="tamil-text">{t('ui.landing_trust_panel_desc')}</p><div><span>{t('ui.feature_role_title')}</span><span>{t('ui.feature_kyc_title')}</span><span>{t('ui.feature_bilingual_title')}</span></div></aside></div></section>
      <section className="public-wrap public-landing-section landing-pricing" id="landing-pricing" aria-labelledby="landing-pricing-title"><div className="public-section-heading"><p className="public-eyebrow">{t('ui.landing_section_06')}</p><h2 id="landing-pricing-title" className="tamil-text">{t('ui.landing_pricing_title')}</h2><p className="tamil-text text-muted">{t('ui.landing_pricing_desc')}</p></div><div className="landing-plan-grid">{plans.map((plan, index) => <article key={plan.title} className={`landing-plan-card${index === 1 ? ' landing-plan-card--featured' : ''}`}><span className="landing-plan-kicker">{t('ui.landing_configuration')}</span><h3 className="tamil-text">{t(plan.title)}</h3><p className="tamil-text text-muted">{t(plan.text)}</p><ul>{plan.features.map((feature) => <li key={feature}><span>✓</span>{t(feature)}</li>)}</ul><button type="button" className={`btn ${index === 1 ? 'btn-primary' : 'btn-secondary'}`} onClick={() => navigate('/contact')}>{t('ui.footer_contact')} <LandingIcon name="arrow" size={16} /></button></article>)}</div></section>
      <section className="public-landing-calculator" id="calculator" aria-label={t('ui.calc_title')}>
        <div className="public-wrap"><p className="public-eyebrow">{t('ui.calc_title')}</p></div>
        <CalculatorPage lang={lang} />
      </section>
      <section className="public-landing-faq" id="faq" aria-label={t('ui.faq_title')}>
        <FaqPage lang={lang} />
      </section>
      <section className="public-wrap public-landing-cta">
        <div><p className="public-eyebrow">{t('ui.get_started')}</p><h2 className="tamil-text">{t('ui.landing_cta_title')}</h2><p className="tamil-text text-muted">{t('ui.landing_cta_desc')}</p></div>
        <div className="public-hero-actions"><button type="button" className="btn btn-primary" onClick={() => navigate('/contact')}><LandingIcon name="message" size={16} />{t('ui.footer_contact')}</button><button type="button" className="btn btn-secondary" onClick={() => navigate('/staff/login')}><LandingIcon name="briefcase" size={16} />{t('ui.home_staff_login_cta')}</button></div>
      </section>
    </div>
  );
}

export function CalculatorPage({ lang }) {
  const t = (key) => trText(lang, key);
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('');
  const [tenure, setTenure] = useState('');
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
      <AiEmiAdvisorBox
        lang={lang}
        onApplyOption={(extracted, opt) => {
          if (extracted?.principal) setAmount(String(extracted.principal));
          if (extracted?.annualRate !== undefined) setRate(String(extracted.annualRate));
          if (extracted?.interestMethod) setMethod(extracted.interestMethod);
          if (opt?.tenureMonths) setTenure(String(opt.tenureMonths));
          setError('');
        }}
      />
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
  const categories = [
    {
      id: 'personal',
      icon: UserRound,
      title: t('ui.products_cat_personal_title'),
      desc: t('ui.products_cat_personal_desc'),
      points: [t('ui.products_cat_personal_p1'), t('ui.products_cat_personal_p2')],
    },
    {
      id: 'business',
      icon: Briefcase,
      title: t('ui.products_cat_business_title'),
      desc: t('ui.products_cat_business_desc'),
      points: [t('ui.products_cat_business_p1'), t('ui.products_cat_business_p2')],
    },
    {
      id: 'collection',
      icon: CalendarCheck,
      title: t('ui.products_cat_collection_title'),
      desc: t('ui.products_cat_collection_desc'),
      points: [t('ui.products_cat_collection_p1'), t('ui.products_cat_collection_p2')],
    },
  ];
  const steps = [
    { num: '1', title: t('ui.products_step1_title'), desc: t('ui.products_step1_desc') },
    { num: '2', title: t('ui.products_step2_title'), desc: t('ui.products_step2_desc') },
    { num: '3', title: t('ui.products_step3_title'), desc: t('ui.products_step3_desc') },
  ];

  return (
    <div className="public-wrap pub-page">
      <section className="pub-hero-band">
        <span className="pub-hero-badge tamil-text">{t('ui.products_badge')}</span>
        <h1 className="pub-hero-heading tamil-text">{t('ui.products_title')}</h1>
        <p className="pub-hero-lead tamil-text">{t('ui.products_note')}</p>
        <div className="public-hero-actions pub-hero-ctas">
          <button type="button" className="btn btn-primary" onClick={() => navigate('/calculator')}>
            <CalculatorIcon size={16} aria-hidden="true" />
            {t('ui.home_calculator_cta')}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/contact')}>
            <MessageCircle size={16} aria-hidden="true" />
            {t('ui.footer_contact')}
          </button>
        </div>
      </section>

      <section className="pub-products-grid" aria-label={t('ui.products_title')}>
        {categories.map((cat) => {
          const Icon = cat.icon;
          return (
            <article key={cat.id} className="pub-product-card">
              <div className="pub-product-icon" aria-hidden="true">
                <Icon size={22} strokeWidth={1.8} />
              </div>
              <h2 className="pub-product-title tamil-text">{cat.title}</h2>
              <p className="pub-product-desc tamil-text">{cat.desc}</p>
              <ul className="pub-product-points">
                {cat.points.map((pt) => (
                  <li key={pt} className="tamil-text">
                    <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </section>

      <section className="pub-steps-band" aria-labelledby="pub-steps-heading">
        <h2 id="pub-steps-heading" className="pub-steps-title tamil-text">{t('ui.products_how_title')}</h2>
        <ol className="pub-steps-grid">
          {steps.map((step, idx) => (
            <li key={step.num} className="pub-step-item">
              <div className="pub-step-marker-row" aria-hidden="true">
                <span className="pub-step-num tabular">{step.num}</span>
                {idx < steps.length - 1 && <span className="pub-step-connector" />}
              </div>
              <h3 className="pub-step-title tamil-text">{step.title}</h3>
              <p className="pub-step-desc tamil-text">{step.desc}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="pub-disclaimer-bar tamil-text" role="note">
        <Info size={17} strokeWidth={1.9} aria-hidden="true" />
        <span>{t('ui.calc_note_indicative')}</span>
      </div>
    </div>
  );
}

export function FaqPage({ lang }) {
  const t = (key) => trText(lang, key);
  const [openIndex, setOpenIndex] = useState(0);
  const items = [
    [t('ui.faq_q1'), t('ui.faq_a1')],
    [t('ui.faq_q2'), t('ui.faq_a2')],
    [t('ui.faq_q3'), t('ui.faq_a3')],
    [t('ui.faq_q4'), t('ui.faq_a4')],
    [t('ui.faq_q5'), t('ui.faq_a5')],
    [t('ui.faq_q6'), t('ui.faq_a6')],
  ];

  return (
    <div className="public-wrap pub-page pub-faq-page">
      <section className="pub-hero-band pub-hero-band--compact">
        <h1 className="pub-hero-heading tamil-text">{t('ui.faq_title')}</h1>
        <p className="pub-hero-lead tamil-text">{t('ui.faq_subtitle')}</p>
      </section>

      <div className="pub-faq-list" role="region" aria-label={t('ui.faq_title')}>
        {items.map(([q, a], idx) => {
          const isOpen = openIndex === idx;
          const panelId = `faq-panel-${idx}`;
          const triggerId = `faq-trigger-${idx}`;
          return (
            <div key={triggerId} className={`pub-faq-item${isOpen ? ' is-open' : ''}`}>
              <button
                id={triggerId}
                type="button"
                className="pub-faq-trigger"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenIndex(isOpen ? -1 : idx)}
              >
                <span className="pub-faq-question tamil-text">{q}</span>
                <ChevronDown size={18} strokeWidth={2} className="pub-faq-chevron" aria-hidden="true" />
              </button>
              <div
                id={panelId}
                role="region"
                aria-labelledby={triggerId}
                className="pub-faq-panel"
                aria-hidden={!isOpen}
              >
                <div className="pub-faq-panel-inner">
                  <p className="pub-faq-answer tamil-text">{a}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <section className="pub-faq-cta">
        <div className="pub-faq-cta-copy">
          <h2 className="pub-faq-cta-title tamil-text">{t('ui.faq_cta_title')}</h2>
          <p className="pub-faq-cta-desc tamil-text">{t('ui.faq_cta_desc')}</p>
        </div>
        <div className="public-hero-actions pub-faq-cta-actions">
          <button type="button" className="btn btn-primary" onClick={() => navigate('/contact')}>
            <MessageCircle size={16} aria-hidden="true" />
            {t('ui.faq_cta_contact')}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/calculator')}>
            <CalculatorIcon size={16} aria-hidden="true" />
            {t('ui.home_calculator_cta')}
          </button>
        </div>
      </section>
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
      <SupportTriageCard lang={lang} />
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
