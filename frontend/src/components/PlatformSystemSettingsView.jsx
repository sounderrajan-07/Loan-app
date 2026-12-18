import React from 'react';
import { Building2, ShieldCheck, Database, KeyRound, CheckCircle2 } from 'lucide-react';
import { trText, BRAND } from '../i18n/translations';

export default function PlatformSystemSettingsView({ lang = 'en', dbEngine = 'PostgreSQL' }) {
  return (
    <div className="stack stack-gap-4">
      {/* 1. Platform Identity */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title tamil-text">
              <Building2 size={18} style={{ color: 'var(--primary)' }} />
              {trText(lang, 'ui.platform_identity')}
            </h2>
            <p className="card-subtitle tamil-text">
              {trText(lang, 'ui.core_product_and_platform_operator_metadata')}
            </p>
          </div>
        </div>
        <div className="grid-12" style={{ gap: 14 }}>
          <div className="col-4 stat-tile">
            <span className="stat-tile-label">{trText(lang, 'ui.product_name')}</span>
            <span className="stat-tile-value" style={{ fontSize: 18 }}>{BRAND.name}</span>
          </div>
          <div className="col-4 stat-tile">
            <span className="stat-tile-label">{trText(lang, 'ui.platform_operator')}</span>
            <span className="stat-tile-value" style={{ fontSize: 18 }}>{BRAND.company}</span>
          </div>
          <div className="col-4 stat-tile">
            <span className="stat-tile-label">{trText(lang, 'ui.default_currency')}</span>
            <span className="stat-tile-value" style={{ fontSize: 18 }}>{trText(lang, 'ui.inr_currency')}</span>
          </div>
        </div>
      </div>

      {/* 2. Default Tenant Policies */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title tamil-text">
              <ShieldCheck size={18} style={{ color: 'var(--primary)' }} />
              {trText(lang, 'ui.default_tenant_policies')}
            </h2>
            <p className="card-subtitle tamil-text">
              {trText(lang, 'ui.baseline_security_password_and_audit_policies_en')}
            </p>
          </div>
        </div>
        <div className="stack stack-gap-3">
          <div className="list-item row row-between row-wrap row-gap-2">
            <span className="text-sm font-medium">{trText(lang, 'ui.default_operating_mode_for_new_orgs')}</span>
            <span className="pill-meta pill-meta-primary">{trText(lang, 'ui.platform_default_mode')}</span>
          </div>
          <div className="list-item row row-between row-wrap row-gap-2">
            <span className="text-sm font-medium">{trText(lang, 'ui.minimum_password_length')}</span>
            <span className="pill-meta">{trText(lang, 'ui.password_policy_summary')}</span>
          </div>
          <div className="list-item row row-between row-wrap row-gap-2">
            <span className="text-sm font-medium">{trText(lang, 'ui.mandatory_audit_reason_length')}</span>
            <span className="pill-meta">{trText(lang, 'ui.password_min_5')}</span>
          </div>
          <div className="list-item row row-between row-wrap row-gap-2">
            <span className="text-sm font-medium">{trText(lang, 'ui.customer_portal_default')}</span>
            <span className="pill-meta">{trText(lang, 'ui.provisioning_mode')}</span>
          </div>
        </div>
      </div>

      {/* 3. Security & Integrations Status */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title tamil-text">
              <Database size={18} style={{ color: 'var(--primary)' }} />
              {trText(lang, 'ui.security_integrations_status')}
            </h2>
          </div>
        </div>
        <div className="grid-12" style={{ gap: 12 }}>
          <div className="col-6 list-item row row-between">
            <div className="row row-gap-2">
              <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
              <div>
                <div className="font-semibold text-sm">{trText(lang, 'ui.database_engine')}</div>
                <div className="cell-sub">{dbEngine}</div>
              </div>
            </div>
            <span className="badge badge-dot badge-active">{trText(lang, 'ui.connected')}</span>
          </div>
          <div className="col-6 list-item row row-between">
            <div className="row row-gap-2">
              <KeyRound size={16} style={{ color: 'var(--text-muted)' }} />
              <div>
                <div className="font-semibold text-sm">{trText(lang, 'ui.otp_sms_gateway')}</div>
                <div className="cell-sub">{trText(lang, 'ui.otp_login_desc')}</div>
              </div>
            </div>
            <span className="pill-meta">{trText(lang, 'ui.coming_soon')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
