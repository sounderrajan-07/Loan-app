import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, MotionConfig, useScroll, useTransform, useSpring } from 'motion/react';
import { FpSheet } from '../../components/ui/fp-sheet';
import { trText, isTamil, formatINR } from '../../i18n/translations';
import { ThemeToggle } from '../../context/ThemeContext';
import { COMPANY, companyValue } from '../../config/company';
import { FEATURES } from '../../config/features';
import { LEGAL_DOCS } from '../../content/legal';
import { calculatePublicEmi } from '../../lib/emi';
import { navigate, currentPath } from '../../lib/router';
import {
  ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, ChevronDown, ChevronRight, Info, Menu, X,
} from 'lucide-react';
import {
  DuotoneBarChart as BarChart3,
  DuotoneBriefcase as Briefcase,
  DuotoneCalculator as Calculator,
  DuotoneCalendarCheck as CalendarCheck,
  DuotoneCalendarClock as CalendarClock,
  DuotoneCheck as Check,
  DuotoneFileText as FileText,
  DuotoneLandmark as Landmark,
  DuotoneLanguages as Languages,
  DuotoneMapPin as MapPin,
  DuotoneMessage as MessageCircle,
  DuotoneReceipt as Receipt,
  DuotoneRoute as Route,
  DuotoneShieldCheck as ShieldCheck,
  DuotoneTrendingUp as TrendingUp,
  DuotoneUserCheck as UserCheck,
  DuotoneUserRound as UserRound,
  DuotoneUsers as Users,
  DuotoneWallet as Wallet,
} from '../../components/LandingIcons';
import { Calculator as CalculatorIcon } from '../../components/icons';
import FinanceProLogo from '../../components/FinanceProLogo';
import AiEmiAdvisorBox from '../../components/ai/AiEmiAdvisorBox';
import SupportTriageCard from '../../components/ai/SupportTriageCard';
import { AiHeaderButton, toggleAiChatbot } from '../../components/ai/FinanceProChatbot';

/* ---------------------------------------------------------------------------
   Shared public landing helpers
--------------------------------------------------------------------------- */
const LP_NAV_ITEMS = [
  { key: 'ui.landing_nav_modes', section: 'modes', route: null },
  { key: 'ui.landing_nav_capabilities', section: 'capabilities', route: null },
  { key: 'ui.landing_nav_pricing', section: 'configurations', route: null },
  { key: 'ui.footer_calculator', section: 'emi', route: '/calculator' },
  { key: 'ui.products_title', section: 'products', route: '/loans' },
  { key: 'ui.footer_faq', section: 'faq', route: '/faq' },
  { key: 'ui.footer_contact', section: 'contact', route: '/contact' },
];

function tf(lang, key, vars = {}) {
  let text = trText(lang, key);
  Object.keys(vars).forEach((name) => {
    text = text.replace(`{${name}}`, String(vars[name]));
  });
  return text;
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function scrollToSection(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const nav = document.querySelector('.fp-nav');
  const offset = (nav?.offsetHeight || 64) + 14;
  const top = el.getBoundingClientRect().top + window.scrollY - offset;
  window.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

let pendingHomeScroll = null;

function goToNavItem(item, event) {
  if (event) event.preventDefault();
  const onHome = currentPath() === '/';
  if (onHome) {
    scrollToSection(item.section);
    return;
  }
  if (item.route) {
    navigate(item.route);
    return;
  }
  pendingHomeScroll = item.section;
  try {
    window.sessionStorage.setItem('fp_lp_scroll_target', item.section);
  } catch {
    // ignore storage errors
  }
  navigate('/');
}

function AiMark({ size = 18, className = '' }) {
  return (
    <img
      src="/images/financepro-ai-icon.png"
      width={size}
      height={size}
      className={`fp-ai-mark${className ? ` ${className}` : ''}`}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

function NavAiButton({ lang }) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const onState = (e) => setActive(Boolean(e?.detail?.open));
    window.addEventListener('fp-ai-state', onState);
    return () => window.removeEventListener('fp-ai-state', onState);
  }, []);
  return (
    <button
      type="button"
      className={`fp-nav-icon-btn fp-nav-ai${active ? ' is-active' : ''}`}
      onClick={toggleAiChatbot}
      aria-label={isTamil(lang) ? 'FinancePro AI திற' : 'Open FinancePro AI'}
      title="FinancePro AI"
      aria-expanded={active}
    >
      <AiMark size={36} />
    </button>
  );
}

function LangSwitch({ lang, setLang, variant = 'compact' }) {
  const t = (key) => trText(lang, key);
  const ta = isTamil(lang);
  if (variant === 'sheet') {
    return (
      <div className="fp-lang-sheet" role="group" aria-label={t('ui.language_label')}>
        <button type="button" className={!ta ? 'is-active' : ''} aria-pressed={!ta} aria-label={t('ui.lang_english_label')} onClick={() => setLang('en')}>English</button>
        <button type="button" className={ta ? 'is-active' : ''} aria-pressed={ta} aria-label={t('ui.lang_tamil_label')} onClick={() => setLang('ta')}>தமிழ்</button>
      </div>
    );
  }
  return (
    <div className="fp-nav-lang" role="group" aria-label={t('ui.language_label')}>
      <button type="button" className={!ta ? 'is-active' : ''} aria-pressed={!ta} aria-label={t('ui.lang_english_label')} onClick={() => setLang('en')}>EN</button>
      <span className="fp-nav-lang-sep" aria-hidden="true">|</span>
      <button type="button" className={ta ? 'is-active' : ''} aria-pressed={ta} aria-label={t('ui.lang_tamil_label')} onClick={() => setLang('ta')}>தமிழ்</button>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Public header (3-zone sticky glass nav)
--------------------------------------------------------------------------- */
function PublicHeader({ lang, setLang }) {
  const t = (key) => trText(lang, key);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const pendingScrollRef = useRef(null);

  useEffect(() => {
    if (menuOpen) return undefined;
    const target = pendingScrollRef.current;
    if (!target) return undefined;
    pendingScrollRef.current = null;
    let attempts = 0;
    let timer = 0;
    const tryScroll = () => {
      attempts += 1;
      // Vaul keeps the body scroll-locked until the drawer finishes closing.
      if (document.querySelector('[data-vaul-drawer]') && attempts < 25) {
        timer = window.setTimeout(tryScroll, 100);
        return;
      }
      scrollToSection(target);
    };
    timer = window.setTimeout(tryScroll, 260);
    return () => window.clearTimeout(timer);
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const timer = window.setTimeout(() => closeButtonRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [menuOpen]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const closeMenu = (open) => {
    setMenuOpen(open);
    if (!open) window.setTimeout(() => menuButtonRef.current?.focus(), 0);
  };

  const handleHome = (e) => {
    e.preventDefault();
    if (currentPath() === '/') window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    else navigate('/');
  };

  const onNavClick = (item) => (e) => {
    e.preventDefault();
    if (currentPath() === '/') {
      pendingScrollRef.current = item.section;
      setMenuOpen(false);
      return;
    }
    setMenuOpen(false);
    goToNavItem(item, e);
  };

  return (
    <header className={`fp-nav${scrolled ? ' is-scrolled' : ''}${isTamil(lang) ? ' is-tamil' : ''}`}>
      <div className="fp-nav-inner">
        <a className="fp-nav-brand" href="/" onClick={handleHome} aria-label="FinancePro">
          <FinanceProLogo variant="full" size={30} />
        </a>
        <nav className="fp-nav-links" aria-label="Primary">
          {LP_NAV_ITEMS.map((item) => (
            <a key={item.section} className="fp-nav-link" href={`#${item.section}`} onClick={(e) => goToNavItem(item, e)}>
              {t(item.key)}
            </a>
          ))}
        </nav>
        <div className="fp-nav-controls">
          <NavAiButton lang={lang} />
          <LangSwitch lang={lang} setLang={setLang} />
          <ThemeToggle lang={lang} className="fp-nav-theme" />
          <button type="button" className="fp-nav-cta" onClick={() => navigate('/customer/login')}>
            {t('ui.get_started')}
          </button>
          <button
            type="button"
            ref={menuButtonRef}
            className="fp-nav-icon-btn fp-nav-menu"
            aria-label={t('ui.open_menu')}
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            aria-controls="fp-nav-sheet"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Menu size={19} />
          </button>
        </div>
      </div>
      <FpSheet open={menuOpen} onOpenChange={closeMenu} title={t('ui.toggle_navigation')} className="fp-nav-sheet">
        <div id="fp-nav-sheet" className="fp-sheet-panel">
          <div className="fp-sheet-head" style={{ justifyContent: 'flex-start', gap: 12 }}>
            <button type="button" ref={closeButtonRef} className="fp-nav-icon-btn" aria-label={t('ui.back')} onClick={() => closeMenu(false)}>
              <ArrowLeft size={18} />
            </button>
            <FinanceProLogo variant="full" size={28} />
          </div>
          <nav className="fp-sheet-links" aria-label="Mobile">
            {LP_NAV_ITEMS.map((item) => (
              <a key={item.section} href={`#${item.section}`} onClick={onNavClick(item)}>
                <span>{t(item.key)}</span>
                <ChevronRight size={17} aria-hidden="true" />
              </a>
            ))}
            <button
              type="button"
              className="fp-sheet-ai-link"
              onClick={() => {
                closeMenu(false);
                window.setTimeout(() => toggleAiChatbot(), 120);
              }}
            >
              <span className="fp-sheet-ai-label">
                <AiMark size={20} />
                <span>FinancePro AI</span>
              </span>
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </nav>
          <div className="fp-sheet-tools">
            <LangSwitch lang={lang} setLang={setLang} variant="sheet" />
            <ThemeToggle lang={lang} className="fp-nav-theme" />
          </div>
          <div className="fp-sheet-actions">
            <button type="button" className="fp-btn fp-btn-primary" onClick={() => { closeMenu(false); navigate('/customer/login'); }}>
              {t('ui.get_started')}
            </button>
            <button type="button" className="fp-btn fp-btn-outline" onClick={() => { closeMenu(false); navigate('/staff/login'); }}>
              {t('ui.home_staff_login_cta')}
            </button>
          </div>
        </div>
      </FpSheet>
    </header>
  );
}

/* ---------------------------------------------------------------------------
   Public footer (shared across public routes)
--------------------------------------------------------------------------- */
function PublicFooter({ lang }) {
  const t = (key) => trText(lang, key);
  const legalName = companyValue('legalName');
  const registration = companyValue('registration');
  const go = (path) => (e) => { e.preventDefault(); navigate(path); };
  return (
    <footer className="fp-footer">
      <div className="fp-footer-inner">
        <div className="fp-footer-top">
          <div className="fp-footer-brand">
            <div className="fp-footer-logo">
              <FinanceProLogo variant="badge" size={34} />
              <span className="fp-footer-wordmark">Finance<span>Pro</span></span>
            </div>
            <p className="tamil-text">{t('ui.solutions_sub')}</p>
            {legalName && legalName !== 'FinancePro' && <div className="fp-footer-legal">{legalName}</div>}
            {registration && <div className="fp-footer-legal">{registration}</div>}
          </div>
          <nav aria-label={t('ui.footer_product')}>
            <h3>{t('ui.footer_product')}</h3>
            <a href="/" onClick={go('/')}>{t('ui.back_home')}</a>
            <a href="/loans" onClick={go('/loans')}>{t('ui.products_title')}</a>
            <a href="/calculator" onClick={go('/calculator')}>{t('ui.footer_calculator')}</a>
            <a href="/faq" onClick={go('/faq')}>{t('ui.footer_faq')}</a>
          </nav>
          <nav aria-label={t('ui.footer_account')}>
            <h3>{t('ui.footer_account')}</h3>
            <a href="/customer/login" onClick={go('/customer/login')}>{t('ui.home_customer_login_cta')}</a>
            <a href="/staff/login" onClick={go('/staff/login')}>{t('ui.home_staff_login_cta')}</a>
            <a href="/contact" onClick={go('/contact')}>{t('ui.footer_contact')}</a>
          </nav>
          <nav aria-label={t('ui.footer_legal')}>
            <h3>{t('ui.footer_legal')}</h3>
            <a href="/privacy" onClick={go('/privacy')}>{t('ui.footer_privacy')}</a>
            <a href="/terms" onClick={go('/terms')}>{t('ui.footer_terms')}</a>
            <a href="/grievance" onClick={go('/grievance')}>{t('ui.footer_grievance')}</a>
          </nav>
        </div>
        <div className="fp-footer-base">
          <span>© {new Date().getFullYear()} {legalName || 'FinancePro'}. {t('ui.all_rights_reserved')}</span>
          <span>{t('ui.powered_by_atriowings_technologies')}</span>
        </div>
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


/* ---------------------------------------------------------------------------
   Landing motion helpers
--------------------------------------------------------------------------- */
function useScrollReveal(rootClass) {
  useEffect(() => {
    const root = document.querySelector(`.${rootClass}`);
    if (!root) return undefined;
    const els = Array.from(root.querySelectorAll('[data-reveal]'));
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      els.forEach((el) => el.classList.add('is-in'));
      return undefined;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -5% 0px' });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [rootClass]);
}

function LpCounter({ value, suffix = '', label, format = null }) {
  const ref = useRef(null);
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      setDisplay(value);
      return undefined;
    }
    let raf = 0;
    let started = false;
    const run = () => {
      started = true;
      const start = performance.now();
      const duration = 1100;
      const tick = (now) => {
        const progress = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplay(Math.round(value * eased));
        if (progress < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && !started) {
          run();
          io.disconnect();
        }
      });
    }, { threshold: 0.35 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value]);
  return (
    <div className={`fp-counter${label ? '' : ' fp-counter--bare'}`} ref={ref}>
      <span className="fp-counter-value tabular-nums">{format ? format(display) : `${display}${suffix}`}</span>
      {label ? <span className="fp-counter-label tamil-text">{label}</span> : null}
    </div>
  );
}

function AnimatedINR({ value }) {
  const num = Number(value) || 0;
  const spring = useSpring(num, { stiffness: 140, damping: 24, mass: 0.6 });
  const [display, setDisplay] = useState(() => Math.round(num));

  useEffect(() => {
    spring.set(num);
  }, [num, spring]);

  useEffect(() => {
    const unsub = spring.on('change', (latest) => {
      setDisplay(Math.round(latest));
    });
    return () => unsub();
  }, [spring]);

  return <>{formatINR(display)}</>;
}

function handleTiltMove(event) {
  if (prefersReducedMotion() || window.matchMedia?.('(pointer: coarse)').matches) return;
  const el = event.currentTarget;
  const box = el.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const x = (event.clientX - box.left) / box.width;
  const y = (event.clientY - box.top) / box.height;
  el.style.setProperty('--tilt-y', `${((x - 0.5) * 7).toFixed(2)}deg`);
  el.style.setProperty('--tilt-x', `${((0.5 - y) * 7).toFixed(2)}deg`);
  el.style.setProperty('--glare-x', `${(x * 100).toFixed(1)}%`);
  el.style.setProperty('--glare-y', `${(y * 100).toFixed(1)}%`);
}

function handleTiltLeave(event) {
  const el = event.currentTarget;
  el.style.setProperty('--tilt-y', '0deg');
  el.style.setProperty('--tilt-x', '0deg');
}

/* ---------------------------------------------------------------------------
   Public landing page
--------------------------------------------------------------------------- */
const MODE_TABS = [
  { id: 'lending', key: 'ui.lp_modes_tab_lending' },
  { id: 'collections', key: 'ui.lp_modes_tab_collections' },
];

const MODE_CONTENT = {
  lending: [
    { icon: UserCheck, title: 'ui.lp_lend_1_title', desc: 'ui.lp_lend_1_desc' },
    { icon: CalendarClock, title: 'ui.lp_lend_2_title', desc: 'ui.lp_lend_2_desc' },
    { icon: ShieldCheck, title: 'ui.lp_lend_3_title', desc: 'ui.lp_lend_3_desc' },
    { icon: FileText, title: 'ui.lp_lend_4_title', desc: 'ui.lp_lend_4_desc' },
  ],
  collections: [
    { icon: Route, title: 'ui.lp_collect_1_title', desc: 'ui.lp_collect_1_desc' },
    { icon: Receipt, title: 'ui.lp_collect_2_title', desc: 'ui.lp_collect_2_desc' },
    { icon: CalendarCheck, title: 'ui.lp_collect_3_title', desc: 'ui.lp_collect_3_desc' },
    { icon: TrendingUp, title: 'ui.lp_collect_4_title', desc: 'ui.lp_collect_4_desc' },
  ],
};

const LENDER_PLANS = [
  {
    id: 'solo',
    icon: UserRound,
    title: 'ui.mode_solo_title',
    desc: 'ui.plan_solo_desc',
    modules: '8 modules',
    modulesTa: '8 தொகுதிகள்',
    bullets: ['ui.plan_customer_loan', 'ui.plan_schedule_receipt', 'ui.plan_essential_reports'],
    cta: 'get_started',
    route: '/customer/login',
    popular: false,
  },
  {
    id: 'small',
    icon: Users,
    title: 'ui.mode_small_title',
    desc: 'ui.plan_small_desc',
    modules: '9 modules',
    modulesTa: '9 தொகுதிகள்',
    bullets: ['ui.plan_everything_solo', 'ui.plan_staff_assignments', 'ui.plan_daily_collections'],
    cta: 'get_started',
    route: '/customer/login',
    popular: false,
  },
  {
    id: 'medium',
    icon: Landmark,
    title: 'ui.mode_medium_title',
    desc: 'ui.plan_medium_desc',
    modules: '10 modules',
    modulesTa: '10 தொகுதிகள்',
    bullets: ['ui.plan_everything_small', 'ui.plan_branch_team', 'ui.plan_approval_reporting'],
    cta: 'get_started',
    route: '/customer/login',
    popular: true,
  },
  {
    id: 'enterprise',
    icon: ShieldCheck,
    title: 'ui.mode_enterprise_title',
    desc: 'ui.plan_enterprise_desc',
    modules: 'All + Governance',
    modulesTa: 'அனைத்தும் + நிர்வாகம்',
    bullets: ['ui.plan_everything_medium', 'ui.plan_org_hierarchy', 'ui.plan_governance'],
    cta: 'contact_sales',
    route: '/contact',
    popular: false,
  },
];

const EMI_TENURE_CHIPS = [12, 24, 36, 60];

const ROLE_TABS = [
  { key: 'ui.lp_role_admin_name', desc: 'ui.lp_role_admin_desc', bullets: ['ui.lp_role_admin_b1', 'ui.lp_role_admin_b2', 'ui.lp_role_admin_b3'], flow: 'ui.lp_role_admin_flow', icon: Landmark },
  { key: 'ui.lp_role_manager_name', desc: 'ui.lp_role_manager_desc', bullets: ['ui.lp_role_manager_b1', 'ui.lp_role_manager_b2', 'ui.lp_role_manager_b3'], flow: 'ui.lp_role_manager_flow', icon: BarChart3 },
  { key: 'ui.lp_role_officer_name', desc: 'ui.lp_role_officer_desc', bullets: ['ui.lp_role_officer_b1', 'ui.lp_role_officer_b2', 'ui.lp_role_officer_b3'], flow: 'ui.lp_role_officer_flow', icon: UserCheck },
  { key: 'ui.lp_role_agent_name', desc: 'ui.lp_role_agent_desc', bullets: ['ui.lp_role_agent_b1', 'ui.lp_role_agent_b2', 'ui.lp_role_agent_b3'], flow: 'ui.lp_role_agent_flow', icon: MapPin },
  { key: 'ui.lp_role_customer_name', desc: 'ui.lp_role_customer_desc', bullets: ['ui.lp_role_customer_b1', 'ui.lp_role_customer_b2', 'ui.lp_role_customer_b3'], flow: 'ui.lp_role_customer_flow', icon: UserRound },
];

const PRODUCT_CARDS = [
  { id: 'personal', icon: UserRound, accent: 'light', title: 'ui.products_cat_personal_title', desc: 'ui.products_cat_personal_desc', points: ['ui.products_cat_personal_p1', 'ui.products_cat_personal_p2'] },
  { id: 'business', icon: Briefcase, accent: 'dark', title: 'ui.products_cat_business_title', desc: 'ui.products_cat_business_desc', points: ['ui.products_cat_business_p1', 'ui.products_cat_business_p2'] },
  { id: 'collection', icon: CalendarCheck, accent: 'lilac', title: 'ui.products_cat_collection_title', desc: 'ui.products_cat_collection_desc', points: ['ui.products_cat_collection_p1', 'ui.products_cat_collection_p2'] },
];

const AI_ROLES = [
  { id: 'customer', label: 'ui.lp_ai_role_customer', q: 'ui.lp_ai_q_customer', a: 'ui.lp_ai_a_customer', initials: 'CU', chips: { en: ['View Receipt', 'Full Schedule'], ta: ['ரசீது பார்க்க', 'முழு அட்டவணை'] } },
  { id: 'officer', label: 'ui.lp_ai_role_officer', q: 'ui.lp_ai_q_officer', a: 'ui.lp_ai_a_officer', initials: 'LO', chips: { en: ['Overdue Queue', 'Draft Reminder'], ta: ['நிலுவைப் பட்டியல்', 'நினைவூட்டல்'] } },
  { id: 'manager', label: 'ui.lp_ai_role_manager', q: 'ui.lp_ai_q_manager', a: 'ui.lp_ai_a_manager', initials: 'BM', chips: { en: ['Branch Report', 'Approvals'], ta: ['கிளை அறிக்கை', 'ஒப்புதல்கள்'] } },
  { id: 'admin', label: 'ui.lp_ai_role_admin', q: 'ui.lp_ai_q_admin', a: 'ui.lp_ai_a_admin', initials: 'AD', chips: { en: ['Audit Logs', 'Collection Pulse'], ta: ['தணிக்கைப் பதிவு', 'வசூல் நிலவரம்'] } },
];

const FAQ_ITEMS = [
  ['ui.faq_q1', 'ui.faq_a1'],
  ['ui.faq_q2', 'ui.faq_a2'],
  ['ui.faq_q3', 'ui.faq_a3'],
  ['ui.faq_q4', 'ui.faq_a4'],
  ['ui.faq_q5', 'ui.faq_a5'],
  ['ui.faq_q6', 'ui.faq_a6'],
];

export function HomePage({ lang }) {
  const t = (key) => trText(lang, key);
  const ta = isTamil(lang);
  useScrollReveal('fp-lp');

  const [mode, setMode] = useState('lending');
  const [roleIdx, setRoleIdx] = useState(0);
  const [aiRole, setAiRole] = useState(0);
  const [openFaq, setOpenFaq] = useState(0);
  const [emiAmount, setEmiAmount] = useState(300000);
  const [emiRate, setEmiRate] = useState(12);
  const [emiTenure, setEmiTenure] = useState(24);
  const [emiMethod, setEmiMethod] = useState('reducing');
  const modeTabRefs = useRef([]);
  const roleTabRefs = useRef([]);
  const heroRef = useRef(null);
  const { scrollYProgress: heroProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroShotY = useTransform(heroProgress, [0, 1], [0, -18]);
  const heroPhoneY = useTransform(heroProgress, [0, 1], [0, -46]);

  // After navigating home from another public route, finish the section scroll.
  useEffect(() => {
    let target = pendingHomeScroll;
    try {
      const stored = window.sessionStorage.getItem('fp_lp_scroll_target');
      if (stored) target = stored;
      window.sessionStorage.removeItem('fp_lp_scroll_target');
    } catch {
      // ignore storage errors
    }
    if (!target) return undefined;
    pendingHomeScroll = target;
    const timer = window.setTimeout(() => {
      pendingHomeScroll = null;
      scrollToSection(target);
    }, 220);
    return () => window.clearTimeout(timer);
  }, []);

  const emiResult = useMemo(() => {
    const p = Number(emiAmount);
    const r = Number(emiRate);
    const n = Math.round(Number(emiTenure));
    if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(r) || r < 0 || !Number.isFinite(n) || n <= 0) {
      return { emi_amount: 0, total_interest: 0, total_payable: 0 };
    }
    try {
      return calculatePublicEmi({
        principal: p,
        interestRate: r,
        ratePeriod: 'annual',
        interestMethod: emiMethod,
        tenureMonths: n,
      });
    } catch {
      return { emi_amount: 0, total_interest: 0, total_payable: 0 };
    }
  }, [emiAmount, emiRate, emiTenure, emiMethod]);

  const splitTotal = emiResult.total_payable || 0;
  const principalShare = splitTotal > 0 ? Math.min(100, Math.max(0, (Number(emiAmount || 0) / splitTotal) * 100)) : 0;
  const interestShare = splitTotal > 0 ? Math.max(0, 100 - principalShare) : 0;
  const donutR = 54;
  const donutC = 2 * Math.PI * donutR;
  const principalLen = (principalShare / 100) * donutC;
  const interestLen = (interestShare / 100) * donutC;

  const goLogin = () => navigate('/customer/login');
  const goStaff = () => navigate('/staff/login');

  const modeIndex = MODE_TABS.findIndex((m) => m.id === mode);
  const modeFeatures = MODE_CONTENT[mode];
  const activeRole = ROLE_TABS[roleIdx];
  const ActiveRoleIcon = activeRole.icon;
  const roleFlowSteps = t(activeRole.flow).split('→').map((s) => s.trim()).filter(Boolean);
  const activeAi = AI_ROLES[aiRole];

  const handleModeKey = (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = (modeIndex + (event.key === 'ArrowRight' ? 1 : MODE_TABS.length - 1)) % MODE_TABS.length;
    setMode(MODE_TABS[next].id);
    modeTabRefs.current[next]?.focus();
  };

  const handleRoleKey = (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = (roleIdx + (event.key === 'ArrowRight' ? 1 : ROLE_TABS.length - 1)) % ROLE_TABS.length;
    setRoleIdx(next);
    roleTabRefs.current[next]?.focus();
  };

  const counterItems = [
    { value: 5, suffix: '', label: 'ui.lp_counter_roles' },
    { value: 2, suffix: '', label: 'ui.lp_counter_langs' },
    { value: 100, suffix: '%', label: 'ui.lp_counter_digital' },
    { value: 1, suffix: '', label: 'ui.lp_counter_ledger' },
  ];

  const contactPhone = companyValue('phone');
  const contactEmail = companyValue('email');
  const contactAddress = companyValue('address');

  return (
    <MotionConfig reducedMotion="user">
    <div className={`fp-lp${ta ? ' fp-lp--ta' : ''}`}>
      {/* ============================ HERO ============================ */}
      <section className="fp-hero" id="top" ref={heroRef} aria-labelledby="fp-hero-title">
        <div className="fp-hero-bg" aria-hidden="true">
          <span className="fp-hero-orb fp-hero-orb-a" />
          <span className="fp-hero-orb fp-hero-orb-b" />
          <span className="fp-hero-grid-tex" />
        </div>
        <div className="fp-container fp-hero-grid">
          <div className="fp-hero-copy">
            <h1 id="fp-hero-title" className="fp-hero-title">
              <span className="fp-hero-title-sans">{t('ui.lp_hero_title_1')}</span>
              <span className="fp-serif-line">{t('ui.lp_hero_title_em')}</span>
            </h1>
            <p className="fp-hero-sub tamil-text">{t('ui.lp_hero_sub')}</p>
            <div className="fp-hero-actions">
              <motion.button
                type="button"
                className="fp-btn fp-btn-light fp-btn-sheen"
                whileTap={{ scale: 0.97 }}
                onClick={goLogin}
              >
                {t('ui.get_started')}<ArrowRight size={16} aria-hidden="true" />
              </motion.button>
              <motion.a
                href="#emi"
                className="fp-btn fp-btn-ghost-light"
                whileTap={{ scale: 0.97 }}
                onClick={(e) => { e.preventDefault(); scrollToSection('emi'); }}
              >
                <Calculator size={16} aria-hidden="true" />{t('ui.footer_calculator')}
              </motion.a>
            </div>
            <div className="fp-hero-meta">
              <a className="fp-hero-textlink" href="/staff/login" onClick={(e) => { e.preventDefault(); goStaff(); }}>
                {t('ui.lp_hero_staff_link')}<ArrowUpRight size={14} aria-hidden="true" />
              </a>
              <span className="fp-hero-meta-sep" aria-hidden="true" />
              <ul className="fp-hero-chips">
                <li>{t('ui.lp_hero_chip_1')}</li>
                <li>{t('ui.lp_hero_chip_2')}</li>
                <li>{t('ui.lp_hero_chip_3')}</li>
              </ul>
            </div>
          </div>

          <div className="fp-hero-visual">
            <div className="fp-hero-visual-ring" aria-hidden="true" />
            <motion.figure className="fp-hero-shot" style={{ y: heroShotY }}>
              <div className="fp-hero-shot-bar" aria-hidden="true">
                <div className="fp-hero-shot-dots"><span /><span /><span /></div>
                <em>app.financepro.in/dashboard</em>
              </div>
              <div className="fp-hero-shot-media">
                <div className="fp-hero-shot-stage">
                  <img
                    src="/images/app/dashboard.webp"
                    alt={t('ui.lp_hero_dash_label')}
                    width="1600"
                    height="1000"
                    decoding="async"
                  />
                  <div className="fp-hero-week-overlay" aria-hidden="true">
                    <span className="fp-hw-gridline" style={{ bottom: '33%' }} />
                    <span className="fp-hw-gridline" style={{ bottom: '66%' }} />
                    <span className="fp-hw-gridline" style={{ bottom: '99%' }} />
                    {[
                      { day: 'Tue', h: 42, v: 'Tue · ₹28,400', collected: true },
                      { day: 'Wed', h: 58, v: 'Wed · ₹36,100', collected: true },
                      { day: 'Thu', h: 48, v: 'Thu · ₹31,800', collected: true },
                      { day: 'Fri', h: 78, v: 'Fri · ₹48,200', collected: true, peak: true },
                      { day: 'Sat', h: 64, v: 'Sat · ₹41,500', collected: true },
                      { day: 'Sun', h: 52, v: 'Sun · ₹34k est.', collected: false },
                      { day: 'Mon', h: 84, v: 'Mon · ₹52k est.', collected: false },
                    ].map((bar, idx) => (
                      <span
                        key={bar.day}
                        className={`fp-hw-col${bar.collected ? ' is-solid' : ' is-forecast'}${bar.peak ? ' is-peak' : ''}`}
                        data-tip={bar.v}
                        style={{ '--h': `${bar.h}%`, '--dl': `${0.16 + idx * 0.055}s` }}
                      >
                        <i />
                      </span>
                    ))}
                  </div>
                  <div className="fp-hero-donut-overlay" aria-hidden="true">
                    <svg viewBox="0 0 120 120" className="fp-hd-svg">
                      <defs>
                        <linearGradient id="fpHdActive" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#10B981" />
                          <stop offset="100%" stopColor="#059669" />
                        </linearGradient>
                        <linearGradient id="fpHdOverdue" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#F87171" />
                          <stop offset="100%" stopColor="#DC2626" />
                        </linearGradient>
                        <linearGradient id="fpHdClosed" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#94A3B8" />
                          <stop offset="100%" stopColor="#475569" />
                        </linearGradient>
                      </defs>
                      <circle cx="60" cy="60" r="46" className="fp-hd-track" />
                      {/* circumference = 2 * pi * 46 = 289.03; cap = 4.75 each end -> subtract ~13 per arc for clean rounded gaps */}
                      <circle cx="60" cy="60" r="46" stroke="url(#fpHdActive)" strokeDasharray="172 289.03" strokeDashoffset="-6.5" className="fp-hd-seg" />
                      <circle cx="60" cy="60" r="46" stroke="url(#fpHdOverdue)" strokeDasharray="70.8 289.03" strokeDashoffset="-191.5" className="fp-hd-seg" />
                      <circle cx="60" cy="60" r="46" stroke="url(#fpHdClosed)" strokeDasharray="7.5 289.03" strokeDashoffset="-275.3" className="fp-hd-seg" />
                    </svg>
                    <div className="fp-hd-center">
                      <strong>14</strong>
                      <span>Total Loans</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.figure>
            <motion.figure className="fp-hero-phone" style={{ y: heroPhoneY }}>
              <img
                src="/images/app/mobile-dashboard.webp"
                alt={t('ui.lp_hero_mobile_label')}
                width="780"
                height="1688"
                loading="eager"
                decoding="sync"
              />
            </motion.figure>
          </div>
        </div>
      </section>


      {/* ============================ MODES ============================ */}
      <section className="fp-section fp-modes" id="modes" aria-labelledby="fp-modes-title">
        <div className="fp-container">
          <div className="fp-sec-head fp-sec-head--split" data-reveal="up">
            <div>
              <p className="fp-eyebrow">{t('ui.lp_modes_eyebrow')}</p>
              <h2 id="fp-modes-title" className="fp-h2">
                <span className="fp-h2-sans">{t('ui.lp_modes_title_1')}</span>
                <span className="fp-serif-line">{t('ui.lp_modes_title_em')}</span>
              </h2>
            </div>
            <p className="fp-sec-lead tamil-text">{t('ui.lp_modes_sub')}</p>
          </div>

          <div className="fp-mode-toggle-wrap" data-reveal="up">
            <div className="fp-mode-toggle" role="tablist" aria-label={t('ui.lp_modes_toggle_label')} onKeyDown={handleModeKey}>
              <span className="fp-mode-thumb" style={{ transform: `translateX(${modeIndex * 100}%)` }} aria-hidden="true" />
              {MODE_TABS.map((tab, idx) => (
                <button
                  key={tab.id}
                  id={`fp-mode-tab-${tab.id}`}
                  ref={(el) => { modeTabRefs.current[idx] = el; }}
                  type="button"
                  role="tab"
                  aria-selected={mode === tab.id}
                  aria-controls="fp-mode-panel"
                  tabIndex={mode === tab.id ? 0 : -1}
                  className={mode === tab.id ? 'is-active' : ''}
                  onClick={() => setMode(tab.id)}
                >
                  {tab.id === 'lending' ? <Wallet size={16} aria-hidden="true" /> : <Receipt size={16} aria-hidden="true" />}
                  {t(tab.key)}
                </button>
              ))}
            </div>
            <p className="fp-mode-note tamil-text">{t('ui.lp_modes_note')}</p>
          </div>

          <div className="fp-mode-stage" id="fp-mode-panel" role="tabpanel" aria-labelledby={`fp-mode-tab-${mode}`} key={mode}>
            <div className="fp-mode-preview">
              <div className="fp-preview-media">
                <figure className="fp-preview-shot">
                  <img
                    src={mode === 'lending' ? '/images/app/loans.webp' : '/images/app/cashbook.webp'}
                    alt={mode === 'lending'
                      ? `${t('ui.lp_modes_tab_lending')} — ${t('ui.lp_hero_dash_label')}`
                      : `${t('ui.lp_modes_tab_collections')} — ${t('ui.lp_hero_dash_label')}`}
                    width="1600"
                    height="1000"
                    loading="lazy"
                    decoding="async"
                  />
                </figure>
                <figure className="fp-preview-phone">
                  <img
                    src={mode === 'lending' ? '/images/app/mobile-loans.webp' : '/images/app/mobile-cashbook.webp'}
                    alt={mode === 'lending'
                      ? `${t('ui.lp_modes_tab_lending')} — ${t('ui.lp_hero_mobile_label')}`
                      : `${t('ui.lp_modes_tab_collections')} — ${t('ui.lp_hero_mobile_label')}`}
                    width="780"
                    height="1688"
                    loading="lazy"
                    decoding="async"
                  />
                </figure>
              </div>
            </div>

            <div className="fp-mode-list">
              {modeFeatures.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <article className="fp-mode-item" key={item.title} style={{ '--d': `${idx * 70}ms` }}>
                    <span className="fp-mode-item-num tabular-nums">0{idx + 1}</span>
                    <span className="fp-mode-item-ic"><Icon size={18} aria-hidden="true" /></span>
                    <div>
                      <h3 className="tamil-text">{t(item.title)}</h3>
                      <p className="tamil-text">{t(item.desc)}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ========================= CAPABILITIES ========================= */}
      <section className="fp-section fp-caps" id="capabilities" aria-labelledby="fp-caps-title">
        <div className="fp-container">
          <div className="fp-sec-head fp-sec-head--center" data-reveal="up">
            <p className="fp-eyebrow">{t('ui.lp_cap_eyebrow')}</p>
            <h2 id="fp-caps-title" className="fp-h2 fp-h2--center">
              <span className="fp-h2-sans">{t('ui.lp_cap_title_1')}</span>
              <span className="fp-serif-line">{t('ui.lp_cap_title_em')}</span>
            </h2>
            <p className="fp-sec-lead fp-sec-lead--center tamil-text">{t('ui.lp_cap_sub')}</p>
          </div>

          <div className="fp-bento">
            <article className="fp-bento-card fp-bento-upi" data-reveal="up" onPointerMove={handleTiltMove} onPointerLeave={handleTiltLeave}>
              <span className="fp-bento-glare" aria-hidden="true" />
              <div className="fp-bento-head">
                <span className="fp-bento-ic"><Wallet size={20} aria-hidden="true" /></span>
                <span className="fp-bento-tag">UPI</span>
              </div>
              <h3 className="tamil-text">{t('ui.lp_cap_upi_title')}</h3>
              <p className="tamil-text">{t('ui.lp_cap_upi_desc')}</p>
              <div className="fp-upi-mock" aria-hidden="true">
                <div className="fp-upi-modes">
                  <span><Wallet size={13} />UPI<Check size={12} emerald /></span>
                  <span><Receipt size={13} />{ta ? 'ரொக்கம்' : 'Cash'}<Check size={12} emerald /></span>
                  <span><Landmark size={13} />{ta ? 'வங்கி' : 'Bank Transfer'}<Check size={12} emerald /></span>
                </div>
                <div className="fp-upi-pay fp-upi-pay--muted">
                  <span className="fp-upi-check fp-upi-check--sm"><Check size={13} /></span>
                  <div>
                    <strong>{ta ? 'வங்கிப் பரிமாற்றம்' : 'Bank transfer received'}</strong>
                    <small>{ta ? 'ரசீது #FP-2047 · சரிபார்க்கப்பட்டது' : 'Receipt #FP-2047 · Verified'}</small>
                  </div>
                  <b className="tabular-nums">₹8,400</b>
                </div>
                <div className="fp-upi-pay">
                  <span className="fp-upi-check"><Check size={15} /></span>
                  <div>
                    <div className="fp-upi-title-row">
                      <strong>{t('ui.lp_cap_upi_live')}</strong>
                      <span className="fp-upi-match">{ta ? 'EMI #4 பொருந்தியது' : 'EMI #4 matched'}</span>
                    </div>
                    <small>{t('ui.lp_cap_upi_live_sub')}</small>
                  </div>
                  <b className="tabular-nums">{t('ui.lp_cap_upi_amount')}</b>
                </div>
              </div>
            </article>

            <article className="fp-bento-card fp-bento-receipts" data-reveal="up" style={{ '--d': '80ms' }} onPointerMove={handleTiltMove} onPointerLeave={handleTiltLeave}>
              <span className="fp-bento-glare" aria-hidden="true" />
              <div className="fp-bento-head">
                <span className="fp-bento-ic"><Receipt size={20} aria-hidden="true" /></span>
                <span className="fp-bento-tag">PDF</span>
              </div>
              <h3 className="tamil-text">{t('ui.lp_cap_receipts_title')}</h3>
              <p className="tamil-text">{t('ui.lp_cap_receipts_desc')}</p>
              <div className="fp-receipt-mock" aria-hidden="true">
                <div className="fp-receipt-top">
                  <span className="tabular-nums">{t('ui.lp_cap_receipt_no')}</span>
                  <span className="fp-receipt-paid">{t('ui.lp_cap_receipt_paid')}</span>
                </div>
                <div className="fp-receipt-details">
                  <div><span>{ta ? 'கடன் வாங்குபவர்' : 'Borrower'}</span><strong>{ta ? 'செல்வி முத்துக்குமார்' : 'Selvi Muthukumar'}</strong></div>
                  <div><span>{ta ? 'கட்டண முறை' : 'Payment mode'}</span><strong>UPI</strong></div>
                  <div><span>{ta ? 'செலுத்திய தேதி' : 'Paid on'}</span><strong className="tabular-nums">28 Dec 2026</strong></div>
                </div>
                <div className="fp-receipt-total"><span>{t('ui.calc_emi')}</span><b className="tabular-nums">₹12,500</b></div>
                <div className="fp-receipt-actions">
                  <span className="fp-receipt-btn fp-receipt-btn--primary">
                    <FileText size={13} />{ta ? 'PDF பதிவிறக்கு' : 'Download PDF'}
                  </span>
                  <span className="fp-receipt-btn">
                    <Receipt size={13} />{ta ? 'நகல் பார்க்க' : 'View Copy'}
                  </span>
                </div>
              </div>
            </article>

            <article className="fp-bento-card fp-bento-track" data-reveal="up" style={{ '--d': '120ms' }} onPointerMove={handleTiltMove} onPointerLeave={handleTiltLeave}>
              <span className="fp-bento-glare" aria-hidden="true" />
              <div className="fp-bento-head">
                <span className="fp-bento-ic"><TrendingUp size={20} aria-hidden="true" /></span>
                <span className="fp-bento-tag fp-bento-tag--green">{t('ui.lp_cap_tracking_delta')}</span>
              </div>
              <h3 className="tamil-text">{t('ui.lp_cap_tracking_title')}</h3>
              <p className="tamil-text">{t('ui.lp_cap_tracking_desc')}</p>
              <div className="fp-track-metric">
                <span>{t('ui.lp_cap_tracking_metric')}</span>
                <span className="fp-track-value tabular-nums"><LpCounter value={486200} format={(n) => `₹${Math.round(n).toLocaleString('en-IN')}`} label="" /></span>
              </div>
              <div className="fp-track-bars" aria-hidden="true">
                {[
                  { h: 38, v: '₹42k' },
                  { h: 52, v: '₹58k' },
                  { h: 44, v: '₹49k' },
                  { h: 66, v: '₹74k' },
                  { h: 58, v: '₹65k' },
                  { h: 82, v: '₹92k' },
                  { h: 94, v: '₹1.06L' },
                ].map((bar, i) => (
                  <i key={i} data-tip={bar.v} style={{ '--h': `${bar.h}%`, '--dl': `${i * 60}ms` }} />
                ))}
              </div>
            </article>

            <article className="fp-bento-card fp-bento-analytics" data-reveal="up" style={{ '--d': '180ms' }} onPointerMove={handleTiltMove} onPointerLeave={handleTiltLeave}>
              <span className="fp-bento-glare" aria-hidden="true" />
              <div className="fp-bento-head">
                <span className="fp-bento-ic"><BarChart3 size={20} aria-hidden="true" /></span>
                <span className="fp-bento-tag">{t('ui.landing_digital_reports')}</span>
              </div>
              <h3 className="tamil-text">{t('ui.lp_cap_analytics_title')}</h3>
              <p className="tamil-text">{t('ui.lp_cap_analytics_desc')}</p>
              <div className="fp-analytics-mock" aria-hidden="true">
                <div className="fp-analytics-bars">
                  {[
                    { h: 40, v: '₹1.8L' },
                    { h: 68, v: '₹3.1L' },
                    { h: 52, v: '₹2.4L' },
                    { h: 78, v: '₹3.6L' },
                    { h: 96, v: '₹4.4L' },
                  ].map((bar, i) => (
                    <i key={i} data-tip={bar.v} style={{ '--h': `${bar.h}%`, '--dl': `${i * 70}ms` }} />
                  ))}
                </div>
                <div className="fp-analytics-legend"><span><i className="is-blue" />{t('ui.lp_emi_principal')}</span><span><i className="is-violet" />{t('ui.calc_total_interest')}</span></div>
              </div>
            </article>

            <article className="fp-bento-card fp-bento-roles" data-reveal="up" style={{ '--d': '240ms' }} onPointerMove={handleTiltMove} onPointerLeave={handleTiltLeave}>
              <span className="fp-bento-glare" aria-hidden="true" />
              <div className="fp-bento-head">
                <span className="fp-bento-ic"><ShieldCheck size={20} aria-hidden="true" /></span>
                <span className="fp-bento-tag">{ta ? '5 பங்குகள்' : '5 ROLES'}</span>
              </div>
              <h3 className="tamil-text">{t('ui.lp_cap_roles_title')}</h3>
              <p className="tamil-text">{t('ui.lp_cap_roles_desc')}</p>
              <div className="fp-role-chips" aria-hidden="true">
                {ROLE_TABS.map((role, idx) => (
                  <span key={role.key} style={{ '--i': idx }}>{t(role.key)}</span>
                ))}
              </div>
            </article>

            <article className="fp-bento-card fp-bento-bilingual" data-reveal="up" style={{ '--d': '300ms' }} onPointerMove={handleTiltMove} onPointerLeave={handleTiltLeave}>
              <span className="fp-bento-glare" aria-hidden="true" />
              <div className="fp-bilingual-copy">
                <div className="fp-bento-head">
                  <span className="fp-bento-ic"><Languages size={20} aria-hidden="true" /></span>
                </div>
                <h3 className="tamil-text">{t('ui.lp_cap_bilingual_title')}</h3>
                <p className="tamil-text">{t('ui.lp_cap_bilingual_desc')}</p>
              </div>
              <div className="fp-bilingual-mock" aria-hidden="true">
                <div className="fp-lang-card">
                  <span className="fp-lang-flag">EN</span>
                  <div><strong>English</strong><small>English &amp; Tamil</small></div>
                  <Check size={16} emerald className="fp-lang-ok" />
                </div>
                <div className="fp-lang-card">
                  <span className="fp-lang-flag fp-lang-flag--ta">த</span>
                  <div><strong>தமிழ்</strong><small>இந்திய ரூபாய் · ₹</small></div>
                  <Check size={16} emerald className="fp-lang-ok" />
                </div>
              </div>
            </article>
          </div>

          <div className="fp-counters" data-reveal="up">
            {counterItems.map((item) => (
              <LpCounter key={item.label} value={item.value} suffix={item.suffix} label={t(item.label)} />
            ))}
          </div>
        </div>
      </section>

      {/* ========================= CONFIGURATIONS ========================= */}
      <section className="fp-section fp-roles" id="configurations" aria-labelledby="fp-roles-title">
        <div className="fp-container">
          <div className="fp-sec-head fp-sec-head--center" data-reveal="up">
            <p className="fp-eyebrow">{t('ui.lp_config_eyebrow')}</p>
            <h2 id="fp-roles-title" className="fp-h2 fp-h2--center">
              <span className="fp-h2-sans">{t('ui.lp_config_title_1')}</span>
              <span className="fp-serif-line">{t('ui.lp_config_title_em')}</span>
            </h2>
            <p className="fp-sec-lead fp-sec-lead--center tamil-text">{t('ui.lp_config_sub')}</p>
          </div>

          <div className="fp-role-tabs" role="tablist" aria-label={t('ui.lp_config_role_label')} onKeyDown={handleRoleKey} data-reveal="up">
            {ROLE_TABS.map((role, idx) => {
              const Icon = role.icon;
              return (
                <button
                  key={role.key}
                  ref={(el) => { roleTabRefs.current[idx] = el; }}
                  id={`fp-role-tab-${idx}`}
                  type="button"
                  role="tab"
                  aria-selected={roleIdx === idx}
                  aria-controls="fp-role-panel"
                  tabIndex={roleIdx === idx ? 0 : -1}
                  className={`fp-role-tab${roleIdx === idx ? ' is-active' : ''}`}
                  onClick={() => setRoleIdx(idx)}
                >
                  <span className="fp-role-tab-ic"><Icon size={17} aria-hidden="true" /></span>
                  <span className="fp-role-tab-name tamil-text">{t(role.key)}</span>
                  <span className="fp-role-tab-num tabular-nums">0{idx + 1}</span>
                </button>
              );
            })}
          </div>

          <div className="fp-role-panel" id="fp-role-panel" role="tabpanel" aria-labelledby={`fp-role-tab-${roleIdx}`} key={roleIdx}>
            <div className="fp-role-info">
              <span className="fp-role-kicker tabular-nums">{tf(lang, 'ui.lp_config_step_of', { n: roleIdx + 1 })}</span>
              <div className="fp-role-title-row">
                <span className="fp-role-icon"><ActiveRoleIcon size={24} aria-hidden="true" /></span>
                <h3 className="fp-role-name tamil-text">{t(activeRole.key)}</h3>
              </div>
              <p className="fp-role-desc tamil-text">{t(activeRole.desc)}</p>
              <div className="fp-role-owns-label tamil-text">{t('ui.lp_config_owns')}</div>
              <ul className="fp-role-bullets">
                {activeRole.bullets.map((b) => (
                  <li key={b} className="tamil-text">
                    <span className="fp-check"><Check size={14} aria-hidden="true" /></span>
                    {t(b)}
                  </li>
                ))}
              </ul>
            </div>
            <div className="fp-role-visual">
              <span className="fp-role-visual-label tamil-text">{t('ui.lp_config_flow')}</span>
              <div className="fp-role-flow">
                {roleFlowSteps.map((step, idx) => (
                  <React.Fragment key={`${step}-${idx}`}>
                    <div className="fp-role-flow-step">
                      <span className="fp-role-flow-num tabular-nums">{idx + 1}</span>
                      <span className="tamil-text">{step}</span>
                    </div>
                    {idx < roleFlowSteps.length - 1 && <ChevronDown size={16} className="fp-role-flow-arrow" aria-hidden="true" />}
                  </React.Fragment>
                ))}
              </div>
              <div className="fp-role-rail" aria-hidden="true">
                {ROLE_TABS.map((r, idx) => (
                  <div key={r.key} className={`fp-role-rail-item${idx === roleIdx ? ' is-active' : ''}${idx < roleIdx ? ' is-done' : ''}`}>
                    <span className="fp-role-rail-dot">{idx < roleIdx ? <Check size={11} /> : idx + 1}</span>
                    <span className="fp-role-rail-line" />
                  </div>
                ))}
              </div>
              <div className="fp-role-rail-labels tamil-text" aria-hidden="true">
                <span>{t(ROLE_TABS[0].key)}</span>
                <span>{t(ROLE_TABS[ROLE_TABS.length - 1].key)}</span>
              </div>
            </div>
          </div>

          <div className="fp-plans-wrap" id="plans" data-reveal="up">
            <div className="fp-plans-head">
              <p className="fp-eyebrow">{t('ui.landing_configuration')}</p>
              <h3 className="fp-plans-title tamil-text">{t('ui.landing_pricing_title')}</h3>
              <p className="fp-plans-sub tamil-text">{t('ui.landing_pricing_desc')}</p>
            </div>
            <div className="fp-plans-grid">
              {LENDER_PLANS.map((plan, idx) => {
                const Icon = plan.icon;
                return (
                  <article
                    key={plan.id}
                    className={`fp-plan-card${plan.popular ? ' is-popular' : ''}`}
                    data-reveal="up"
                    style={{ '--d': `${idx * 65}ms` }}
                    onPointerMove={handleTiltMove}
                    onPointerLeave={handleTiltLeave}
                  >
                    <span className="fp-plan-glare" aria-hidden="true" />
                    {plan.popular && (
                      <span className="fp-plan-badge">{ta ? 'பிரபலம்' : 'Popular'}</span>
                    )}
                    <div className="fp-plan-top">
                      <span className="fp-plan-ic"><Icon size={19} aria-hidden="true" /></span>
                      <span className="fp-plan-meta tabular-nums">{ta ? plan.modulesTa : plan.modules}</span>
                    </div>
                    <h4 className="fp-plan-name tamil-text">{t(plan.title)}</h4>
                    <p className="fp-plan-desc tamil-text">{t(plan.desc)}</p>
                    <ul className="fp-plan-bullets">
                      {plan.bullets.map((b) => (
                        <li key={b} className="tamil-text">
                          <span className="fp-check"><Check size={13} aria-hidden="true" /></span>
                          <span>{t(b)}</span>
                        </li>
                      ))}
                    </ul>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.97 }}
                      className={`fp-btn fp-plan-cta ${plan.popular ? 'fp-btn-primary fp-btn-sheen' : 'fp-btn-outline'}`}
                      onClick={() => navigate(plan.route)}
                    >
                      {plan.cta === 'contact_sales'
                        ? (ta ? 'விற்பனையைத் தொடர்பு கொள்ள' : 'Contact Sales')
                        : t('ui.get_started')}
                      <ArrowRight size={15} aria-hidden="true" />
                    </motion.button>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>


      {/* ========================= EMI CALCULATOR ========================= */}
      <section className="fp-section fp-emi" id="emi" aria-labelledby="fp-emi-title">
        <div className="fp-emi-bg" aria-hidden="true"><span className="fp-emi-orb fp-emi-orb-a" /><span className="fp-emi-orb fp-emi-orb-b" /></div>
        <div className="fp-container">
          <div className="fp-sec-head fp-sec-head--center" data-reveal="up">
            <p className="fp-eyebrow">{t('ui.lp_emi_eyebrow')}</p>
            <h2 id="fp-emi-title" className="fp-h2 fp-h2--center">
              <span className="fp-h2-sans">{t('ui.lp_emi_title_1')}</span>
              <span className="fp-serif-line">{t('ui.lp_emi_title_em')}</span>
            </h2>
            <p className="fp-sec-lead fp-sec-lead--center tamil-text">{t('ui.lp_emi_sub')}</p>
          </div>

          <div className="fp-emi-shell" data-reveal="up">
            <div className="fp-emi-controls">
              <div className="fp-slider-group">
                <div className="fp-slider-head">
                  <label htmlFor="fp-emi-amount">{t('ui.lp_emi_amount_label')}</label>
                  <label className="fp-emi-pill" aria-label={t('ui.lp_emi_amount_label')}>
                    <span className="fp-emi-pill-affix">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={emiAmount}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setEmiAmount('');
                          return;
                        }
                        const val = Number(raw);
                        if (Number.isFinite(val) && val >= 0) setEmiAmount(val);
                      }}
                      className="fp-emi-pill-input tabular-nums"
                    />
                  </label>
                </div>
                <input
                  id="fp-emi-amount"
                  className="fp-slider"
                  type="range"
                  min="25000"
                  max="2500000"
                  step="5000"
                  value={Math.min(2500000, Math.max(25000, Number(emiAmount) || 0))}
                  onChange={(e) => setEmiAmount(Number(e.target.value))}
                  style={{ '--pct': `${((Math.min(2500000, Math.max(25000, Number(emiAmount) || 0)) - 25000) / (2500000 - 25000)) * 100}%` }}
                  aria-valuetext={formatINR(Number(emiAmount) || 0)}
                />
              </div>

              <div className="fp-slider-group">
                <div className="fp-slider-head">
                  <label htmlFor="fp-emi-rate">{t('ui.lp_emi_rate_label')}</label>
                  <label className="fp-emi-pill" aria-label={t('ui.lp_emi_rate_label')}>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={emiRate}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setEmiRate('');
                          return;
                        }
                        const val = Number(raw);
                        if (Number.isFinite(val) && val >= 0) setEmiRate(val);
                      }}
                      className="fp-emi-pill-input fp-emi-pill-input--sm tabular-nums"
                    />
                    <span className="fp-emi-pill-affix">%</span>
                  </label>
                </div>
                <input
                  id="fp-emi-rate"
                  className="fp-slider"
                  type="range"
                  min="5"
                  max="30"
                  step="0.25"
                  value={Math.min(30, Math.max(5, Number(emiRate) || 0))}
                  onChange={(e) => setEmiRate(Number(e.target.value))}
                  style={{ '--pct': `${((Math.min(30, Math.max(5, Number(emiRate) || 0)) - 5) / 25) * 100}%` }}
                  aria-valuetext={`${Number(emiRate) || 0}%`}
                />
              </div>

              <div className="fp-slider-group">
                <div className="fp-slider-head">
                  <label htmlFor="fp-emi-tenure">{t('ui.lp_emi_tenure_label')}</label>
                  <label className="fp-emi-pill" aria-label={t('ui.lp_emi_tenure_label')}>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={emiTenure}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          setEmiTenure('');
                          return;
                        }
                        const val = Number(raw);
                        if (Number.isFinite(val) && val >= 0) setEmiTenure(Math.round(val));
                      }}
                      className="fp-emi-pill-input fp-emi-pill-input--sm tabular-nums"
                    />
                    <span className="fp-emi-pill-affix">{ta ? 'மாதம்' : 'mo'}</span>
                  </label>
                </div>
                <input
                  id="fp-emi-tenure"
                  className="fp-slider"
                  type="range"
                  min="3"
                  max="120"
                  step="1"
                  value={Math.min(120, Math.max(3, Number(emiTenure) || 0))}
                  onChange={(e) => setEmiTenure(Number(e.target.value))}
                  style={{ '--pct': `${((Math.min(120, Math.max(3, Number(emiTenure) || 0)) - 3) / 117) * 100}%` }}
                  aria-valuetext={tf(lang, 'ui.lp_emi_tenure_display', { n: Number(emiTenure) || 0 })}
                />
                <div className="fp-tenure-chips" role="group" aria-label={ta ? 'விரைவு தவணைக் காலம்' : 'Quick tenure'}>
                  {EMI_TENURE_CHIPS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={`fp-tenure-chip tabular-nums${emiTenure === m ? ' is-active' : ''}`}
                      onClick={() => setEmiTenure(m)}
                    >
                      {m}{ta ? ' மா' : 'm'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="fp-slider-group">
                <span className="fp-slider-label">{t('ui.lp_emi_method_label')}</span>
                <div className="fp-method-toggle" role="group" aria-label={t('ui.lp_emi_method_label')}>
                  <button
                    type="button"
                    className={emiMethod === 'reducing' ? 'is-active' : ''}
                    aria-pressed={emiMethod === 'reducing'}
                    onClick={() => setEmiMethod('reducing')}
                  >
                    {emiMethod === 'reducing' && (
                      <motion.span
                        layoutId="fp-emi-method-pill"
                        className="fp-method-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      />
                    )}
                    <span className="fp-method-label">{t('ui.calc_method_reducing')}</span>
                  </button>
                  <button
                    type="button"
                    className={emiMethod === 'flat' ? 'is-active' : ''}
                    aria-pressed={emiMethod === 'flat'}
                    onClick={() => setEmiMethod('flat')}
                  >
                    {emiMethod === 'flat' && (
                      <motion.span
                        layoutId="fp-emi-method-pill"
                        className="fp-method-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      />
                    )}
                    <span className="fp-method-label">{t('ui.calc_method_flat')}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="fp-emi-result">
              <div className="fp-emi-main">
                <span className="fp-emi-main-label">{t('ui.calc_emi')}</span>
                <strong className="fp-emi-main-value tabular-nums"><AnimatedINR value={emiResult.emi_amount} /></strong>
                <span className="fp-emi-main-sub tamil-text">{tf(lang, 'ui.lp_emi_tenure_display', { n: emiTenure })}</span>
              </div>
              <div className="fp-emi-breakdown">
                <div className="fp-donut-wrap">
                  <svg viewBox="0 0 140 140" className="fp-donut" aria-hidden="true">
                    <defs>
                      <linearGradient id="fpDonutPrincipal" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#3B82F6" />
                        <stop offset="100%" stopColor="#0052CC" />
                      </linearGradient>
                      <linearGradient id="fpDonutInterest" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#818CF8" />
                        <stop offset="100%" stopColor="#4F46E5" />
                      </linearGradient>
                    </defs>
                    <circle cx="70" cy="70" r={donutR} className="fp-donut-track" />
                    <circle
                      cx="70"
                      cy="70"
                      r={donutR}
                      className="fp-donut-principal"
                      stroke="url(#fpDonutPrincipal)"
                      strokeDasharray={`${Math.max(0, principalLen - (interestShare > 0 ? 19 : 0))} ${donutC}`}
                      strokeDashoffset={interestShare > 0 ? -9.5 : 0}
                    />
                    <circle
                      cx="70"
                      cy="70"
                      r={donutR}
                      className="fp-donut-interest"
                      stroke="url(#fpDonutInterest)"
                      strokeDasharray={`${Math.max(0, interestLen - (principalShare > 0 && interestShare > 0 ? 19 : 0))} ${donutC}`}
                      strokeDashoffset={-(principalLen + 9.5)}
                    />
                  </svg>
                  <div className="fp-donut-center">
                    <span>{t('ui.lp_emi_total_payable')}</span>
                    <b className="tabular-nums">{formatINR(emiResult.total_payable)}</b>
                  </div>
                </div>
                <ul className="fp-emi-legend">
                  <li>
                    <span className="fp-legend-dot is-blue" aria-hidden="true" />
                    <div><span className="tamil-text">{t('ui.lp_emi_principal')}</span><b className="tabular-nums">{formatINR(emiAmount)}</b></div>
                    <em className="tabular-nums">{Math.round(principalShare)}%</em>
                  </li>
                  <li>
                    <span className="fp-legend-dot is-violet" aria-hidden="true" />
                    <div><span className="tamil-text">{t('ui.calc_total_interest')}</span><b className="tabular-nums">{formatINR(emiResult.total_interest)}</b></div>
                    <em className="tabular-nums">{Math.round(interestShare)}%</em>
                  </li>
                  <li className="fp-emi-legend-total">
                    <span className="fp-legend-dot is-ink" aria-hidden="true" />
                    <div><span className="tamil-text">{t('ui.lp_emi_total_payable')}</span><b className="tabular-nums">{formatINR(emiResult.total_payable)}</b></div>
                  </li>
                </ul>
              </div>
              <div className="fp-emi-foot">
                <p className="tamil-text">{t('ui.calc_note_indicative')}</p>
                <button type="button" className="fp-link-btn" onClick={() => navigate('/calculator')}>
                  {t('ui.lp_emi_full')}<ArrowRight size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================= LOAN PRODUCTS ========================= */}
      <section className="fp-section fp-products" id="products" aria-labelledby="fp-products-title">
        <div className="fp-container">
          <div className="fp-sec-head fp-sec-head--split" data-reveal="up">
            <div>
              <p className="fp-eyebrow">{t('ui.lp_products_eyebrow')}</p>
              <h2 id="fp-products-title" className="fp-h2">
                <span className="fp-h2-sans">{t('ui.lp_products_title_1')}</span>
                <span className="fp-serif-line">{t('ui.lp_products_title_em')}</span>
              </h2>
            </div>
            <div className="fp-products-head-side">
              <p className="fp-sec-lead tamil-text">{t('ui.lp_products_sub')}</p>
              <button type="button" className="fp-link-btn" onClick={() => navigate('/loans')}>
                {t('ui.lp_products_all')}<ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="fp-product-grid">
            {PRODUCT_CARDS.map((product, idx) => {
              const Icon = product.icon;
              return (
                <article
                  key={product.id}
                  className={`fp-product-card fp-product-card--${product.accent}`}
                  data-reveal="up"
                  style={{ '--d': `${idx * 90}ms` }}
                >
                  <div className="fp-product-top">
                    <span className="fp-product-ic"><Icon size={22} aria-hidden="true" /></span>
                    <span className="fp-product-art" aria-hidden="true"><i /><i /><i /><i /></span>
                  </div>
                  <h3 className="fp-product-title tamil-text">{t(product.title)}</h3>
                  <p className="fp-product-desc tamil-text">{t(product.desc)}</p>
                  <ul className="fp-product-points">
                    {product.points.map((pt) => (
                      <li key={pt} className="tamil-text">
                        <span className="fp-check"><Check size={14} aria-hidden="true" /></span>{t(pt)}
                      </li>
                    ))}
                  </ul>
                  <div className="fp-product-foot">
                    <button type="button" className={`fp-btn ${product.accent === 'dark' ? 'fp-btn-light' : 'fp-btn-primary'}`} onClick={() => scrollToSection('emi')}>
                      {t('ui.lp_products_calculate')}<ArrowRight size={15} aria-hidden="true" />
                    </button>
                    <button type="button" className="fp-product-more" onClick={() => navigate('/loans')} aria-label={t('ui.lp_products_all')}>
                      <ArrowUpRight size={18} aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="fp-products-note tamil-text" data-reveal="up">
            <Info size={15} aria-hidden="true" />{t('ui.lp_products_disclaimer')}
          </p>
        </div>
      </section>

      {/* ========================= AI ASSISTANT SPOTLIGHT ========================= */}
      <section className="fp-ai-spot" aria-labelledby="fp-ai-title">
        <div className="fp-ai-bg" aria-hidden="true"><span className="fp-ai-orb fp-ai-orb-a" /><span className="fp-ai-orb fp-ai-orb-b" /></div>
        <div className="fp-container fp-ai-grid">
          <div className="fp-ai-copy" data-reveal="up">
            <p className="fp-eyebrow fp-eyebrow--light"><AiMark size={19} />{t('ui.lp_ai_eyebrow')}</p>
            <h2 id="fp-ai-title" className="fp-h2 fp-h2--light">
              <span className="fp-h2-sans">{t('ui.lp_ai_title_1')}</span>
              <span className="fp-serif-line">{t('ui.lp_ai_title_em')}</span>
            </h2>
            <p className="fp-ai-sub tamil-text">{t('ui.lp_ai_sub')}</p>
            <div className="fp-ai-roles" role="tablist" aria-label={t('ui.lp_ai_preview_label')}>
              {AI_ROLES.map((role, idx) => (
                <button
                  key={role.id}
                  type="button"
                  role="tab"
                  aria-selected={aiRole === idx}
                  aria-controls="fp-ai-preview"
                  tabIndex={aiRole === idx ? 0 : -1}
                  className={aiRole === idx ? 'is-active' : ''}
                  onClick={() => setAiRole(idx)}
                >
                  {t(role.label)}
                </button>
              ))}
            </div>
            <div className="fp-ai-actions">
              <motion.button
                type="button"
                className="fp-btn fp-btn-light fp-ai-launch-btn fp-btn-sheen"
                whileTap={{ scale: 0.97 }}
                onClick={toggleAiChatbot}
              >
                <AiMark size={20} /><span>{t('ui.lp_ai_launch')}</span>
              </motion.button>
              <span className="fp-ai-note tamil-text">{t('ui.lp_ai_disclaimer')}</span>
            </div>
          </div>

          <div className="fp-chat-card" id="fp-ai-preview" role="tabpanel" aria-label={t('ui.lp_ai_preview_label')} data-reveal="up" style={{ '--d': '120ms' }}>
            <div className="fp-chat-head">
              <span className="fp-chat-mark"><AiMark size={28} /></span>
              <div className="fp-chat-id">
                <strong>{t('ui.lp_ai_assistant')}</strong>
              </div>
            </div>
            <AnimatePresence mode="wait">
              <motion.div
                className="fp-chat-body"
                key={activeAi.id}
                aria-live="polite"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="fp-chat-msg fp-chat-msg--user">
                  <span className="fp-chat-bubble tamil-text">{t(activeAi.q)}</span>
                  <span className="fp-chat-avatar" aria-hidden="true">{activeAi.initials}</span>
                </div>
                <div className="fp-chat-msg fp-chat-msg--ai">
                  <span className="fp-chat-ai-avatar" aria-hidden="true"><AiMark size={20} /></span>
                  <div className="fp-chat-ai-col">
                    <div className="fp-chat-bubble tamil-text">{t(activeAi.a)}</div>
                    <div className="fp-chat-chips">
                      {(ta ? activeAi.chips.ta : activeAi.chips.en).map((chip) => (
                        <motion.button
                          key={chip}
                          type="button"
                          className="fp-chat-chip tamil-text"
                          whileTap={{ scale: 0.96 }}
                          onClick={toggleAiChatbot}
                        >
                          {chip}
                        </motion.button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
            <div className="fp-chat-input" aria-hidden="true">
              <span className="tamil-text">{t('ui.lp_ai_placeholder')}</span>
              <span className="fp-chat-send"><ArrowUp size={15} /></span>
            </div>
          </div>
        </div>
      </section>

      {/* ========================= FAQ ========================= */}
      <section className="fp-section fp-faq" id="faq" aria-labelledby="fp-faq-title">
        <div className="fp-container fp-faq-grid">
          <div className="fp-faq-intro" data-reveal="up">
            <p className="fp-eyebrow">{t('ui.lp_faq_eyebrow')}</p>
            <h2 id="fp-faq-title" className="fp-h2">
              <span className="fp-h2-sans">{t('ui.lp_faq_title_1')}</span>
              <span className="fp-serif-line">{t('ui.lp_faq_title_em')}</span>
            </h2>
            <div className="fp-faq-actions">
              <button type="button" className="fp-link-btn" onClick={() => navigate('/faq')}>
                {t('ui.lp_faq_more')}<ArrowRight size={15} aria-hidden="true" />
              </button>
              <button type="button" className="fp-link-btn" onClick={() => navigate('/contact')}>
                {t('ui.lp_faq_contact')}<ArrowUpRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="fp-faq-list" data-reveal="up" style={{ '--d': '100ms' }}>
            {FAQ_ITEMS.map(([q, a], idx) => {
              const isOpen = openFaq === idx;
              const panelId = `fp-faq-panel-${idx}`;
              const triggerId = `fp-faq-trigger-${idx}`;
              return (
                <div key={triggerId} className={`fp-faq-item${isOpen ? ' is-open' : ''}`}>
                  <button
                    id={triggerId}
                    type="button"
                    className="fp-faq-trigger"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                  >
                    <span className="fp-faq-q tamil-text">{t(q)}</span>
                    <span className="fp-faq-icon" aria-hidden="true"><ChevronDown size={18} /></span>
                  </button>
                  <div id={panelId} role="region" aria-labelledby={triggerId} className="fp-faq-panel" aria-hidden={!isOpen}>
                    <div className="fp-faq-panel-inner">
                      <p className="fp-faq-a tamil-text">{t(a)}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ========================= CONTACT / CLOSING CTA ========================= */}
      <section className="fp-cta" id="contact" aria-labelledby="fp-cta-title">
        <div className="fp-cta-bg" aria-hidden="true"><span className="fp-cta-orb fp-cta-orb-a" /><span className="fp-cta-orb fp-cta-orb-b" /></div>
        <div className="fp-container fp-cta-inner" data-reveal="up">
          <p className="fp-eyebrow fp-eyebrow--light">{t('ui.lp_contact_eyebrow')}</p>
          <h2 id="fp-cta-title" className="fp-cta-title">
            <span className="fp-serif-line">{t('ui.lp_contact_title_1')}</span>
            <span className="fp-cta-title-sans">{t('ui.lp_contact_title_em')}</span>
          </h2>
          <p className="fp-cta-sub tamil-text">{t('ui.lp_contact_sub')}</p>
          <div className="fp-cta-actions">
            <button type="button" className="fp-btn fp-btn-light" onClick={() => navigate('/contact')}>
              <MessageCircle size={16} aria-hidden="true" />{t('ui.lp_contact_call')}
            </button>
            <button type="button" className="fp-btn fp-btn-ghost-light" onClick={goLogin}>
              {t('ui.get_started')}<ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
          {(contactPhone || contactEmail || contactAddress) && (
            <ul className="fp-cta-facts">
              {contactPhone && <li><a href={COMPANY.phoneHref || undefined}>{contactPhone}</a></li>}
              {contactEmail && <li><a href={`mailto:${contactEmail}`}>{contactEmail}</a></li>}
              {contactAddress && <li>{contactAddress}</li>}
            </ul>
          )}
        </div>
        <div className="fp-cta-wordmark" aria-hidden="true">FinancePro</div>
      </section>
    </div>
    </MotionConfig>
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
        <button type="submit" className="btn btn-primary">{String(lang || '').startsWith('ta') ? 'EMI கணக்கிடு' : 'Calculate EMI'}</button>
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
          <h2 className="tamil-text mt-6 mb-3 text-lg font-semibold">{t('ui.calc_schedule_title')}</h2>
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
      <div className="mt-6 pt-4 border-t border-slate-200/80 dark:border-[#3c3d41]">
        {companyValue('legalName') && <p className="tamil-text text-sm font-medium">{companyValue('legalName')}</p>}
        <p className="tamil-text text-muted text-sm mt-0.5">{t('ui.powered_by_atriowings_technologies')}</p>
      </div>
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
