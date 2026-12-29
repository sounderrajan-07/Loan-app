import React, { useState, useEffect, useCallback } from 'react';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Download, FileText, FileSpreadsheet, AlertTriangle, Inbox } from './icons';
import { ArrowRight, Check, Copy, Loader2, RefreshCw, X } from 'lucide-react';
import { apiFetch, getToken, getActiveManagedOrg, fetchWithTimeout, buildApiUrl, EXPORT_TIMEOUT_MS } from '../api/client';
import { formatINR, formatPaymentMode, isTamil, translations, trText } from '../i18n/translations';
import { pluralize } from '../lib/format';
import { useWorkspace } from '../context/WorkspaceContext';
import { EmptyState, Skeleton, Money } from './ui/primitives';
import { StatusBadge } from './ui/StatusBadge';
import { SegmentedFilter } from './ui/SegmentedFilter';
import { DateField } from './ui/date-field';
import { DonutChart, BarChart } from './ui/charts';
import { generateReportPDF } from '../utils/pdfReport';
import { aiApi } from '../services/aiApi';
import { cleanAiText } from './ai/aiFormat';

const STATUS_COLORS = {
  active: 'var(--success)',
  overdue: 'var(--danger)',
  closed: 'var(--text-muted)',
};
const MODE_COLORS = ['var(--primary)', 'var(--success)', 'var(--warning)', 'var(--info)', 'var(--danger)'];

function downloadCsvWithBom(filename, headers, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ReportsView({ lang, refreshKey, exportRequest = null }) {
  const { workspace, can } = useWorkspace();
  const t = translations[lang] || translations.en;
  const rt = t.reports;

  const [tab, setTab] = useState('collections');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [agentId, setAgentId] = useState('');
  const [mode, setMode] = useState('all');

  const [agents, setAgents] = useState([]);
  const [collectionsData, setCollectionsData] = useState(null);
  const [overdueData, setOverdueData] = useState(null);
  const [portfolioData, setPortfolioData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [aiSummary, setAiSummary] = useState('');
  const [aiSummaryLoading, setAiSummaryLoading] = useState(false);
  const [aiSummaryError, setAiSummaryError] = useState('');
  const [aiCopied, setAiCopied] = useState(false);
  const ta = isTamil(lang);

  async function handleAiSummary() {
    setAiSummaryLoading(true);
    setAiSummaryError('');
    setAiCopied(false);
    try {
      const res = await aiApi.reportSummary({
        reportType: tab,
        dateRange: { from: fromDate || null, to: toDate || null },
        lang: ta ? 'ta' : 'en',
      });
      setAiSummary(res.summaryParagraph || '');
    } catch (err) {
      setAiSummaryError(err.message || (ta ? 'AI சுருக்கம் தற்காலிகமாக கிடைக்கவில்லை.' : 'AI summary temporarily unavailable.'));
    } finally {
      setAiSummaryLoading(false);
    }
  }

  function handleTabChange(nextTab) {
    if (nextTab === tab) return;
    setTab(nextTab);
    setAiSummary('');
    setAiSummaryError('');
    setAiCopied(false);
  }

  async function handleCopySummary() {
    if (!aiSummary) return;
    try {
      await navigator.clipboard?.writeText(cleanAiText(aiSummary));
      setAiCopied(true);
      setTimeout(() => setAiCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  useEffect(() => {
    if (!can('employees', 'view')) {
      setAgents([]);
      return;
    }
    apiFetch('/users')
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.users || [];
        setAgents(list);
      })
      .catch(() => {
        // Optional agent filter list
      });
  }, [can]);

  const loadTab = useCallback(() => {
    setLoading(true);
    setError(null);
    if (tab === 'collections') {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from_date', fromDate);
      if (toDate) qs.set('to_date', toDate);
      if (agentId) qs.set('agent_id', agentId);
      if (mode && mode !== 'all') qs.set('mode', mode);
      apiFetch(`/reports/collections?${qs.toString()}`)
        .then(setCollectionsData)
        .catch((err) => setError(err.message || rt.errors.collectionsLoadFailed))
        .finally(() => setLoading(false));
    } else if (tab === 'overdue') {
      const qs = new URLSearchParams();
      if (asOfDate) qs.set('as_of_date', asOfDate);
      if (agentId) qs.set('agent_id', agentId);
      apiFetch(`/reports/overdue?${qs.toString()}`)
        .then(setOverdueData)
        .catch((err) => setError(err.message || rt.errors.overdueLoadFailed))
        .finally(() => setLoading(false));
    } else {
      apiFetch('/reports/portfolio')
        .then(setPortfolioData)
        .catch((err) => setError(err.message || rt.errors.portfolioLoadFailed))
        .finally(() => setLoading(false));
    }
  }, [tab, fromDate, toDate, asOfDate, agentId, mode]);

  useEffect(() => {
    loadTab();
  }, [loadTab, refreshKey]);

  const canExport = can('reports', 'export');
  const orgName = workspace?.organization?.name || t.common.defaultOrgName;

  useEffect(() => {
    if (!exportRequest?.tick || !canExport || loading) return;
    if (exportRequest.type === 'xlsx') handleExportXlsx();
    else if (exportRequest.type === 'pdf') handleExportPdf();
    else if (exportRequest.type === 'csv') handleExportCsv();
  }, [exportRequest?.tick]);

  async function handleExportCsv() {
    setExporting(true);
    try {
      if (tab === 'collections' && collectionsData) {
        downloadCsvWithBom(
          rt.files.collectionsCsv,
          rt.csv.collectionsHeaders,
          collectionsData.rows.map((r) => [
            r.receipt_number,
            String(r.payment_date).slice(0, 10),
            r.loan_number,
            r.customer_name,
            r.customer_tamil_name || '',
            r.payment_mode,
            r.status,
            r.agent_name || '',
            r.amount,
          ])
        );
      } else if (tab === 'overdue' && overdueData) {
        downloadCsvWithBom(
          rt.files.overdueCsv,
          rt.csv.overdueHeaders,
          overdueData.rows.map((r) => [
            r.loan_number,
            r.customer_name,
            r.customer_tamil_name || '',
            r.phone,
            r.agent_name,
            r.overdue_installments,
            r.earliest_due_date || '',
            r.days_past_due,
            r.overdue_amount,
          ])
        );
      } else {
        const csv = await apiFetch('/reports/export-csv');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = rt.files.ledgerCsv;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setError(err.message || rt.errors.csvExportFailed);
    } finally {
      setExporting(false);
    }
  }

  async function handleExportXlsx() {
    setExporting(true);
    setError(null);
    try {
      const token = getToken();
      const managedOrg = getActiveManagedOrg();
      const headers = {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(managedOrg?.id ? { 'X-Organization-Id': String(managedOrg.id) } : {}),
      };
      const res = await fetchWithTimeout(buildApiUrl('/reports/export-xlsx'), { headers, timeoutMs: EXPORT_TIMEOUT_MS });
      if (!res.ok) {
        let msg = rt.errors.excelExportFailed;
        try {
          const d = await res.json();
          if (d?.error) msg = d.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      const cd = res.headers.get('content-disposition') || '';
      const match = /filename="([^"]+)"/.exec(cd);
      const filename = match?.[1] || rt.files.ledgerXlsx.replace('.xlsx', `-${new Date().toISOString().slice(0, 10)}.xlsx`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || rt.errors.excelExportFailed);
    } finally {
      setExporting(false);
    }
  }

  async function handleExportPdf() {
    setExporting(true);
    try {
      if (tab === 'collections') {
        const qs = new URLSearchParams();
        if (fromDate) qs.set('from_date', fromDate);
        if (toDate) qs.set('to_date', toDate);
        if (agentId) qs.set('agent_id', agentId);
        if (mode && mode !== 'all') qs.set('mode', mode);
        const token = getToken();
        const managedOrg = getActiveManagedOrg();
        const headers = {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(managedOrg?.id ? { 'X-Organization-Id': String(managedOrg.id) } : {}),
        };
        const res = await fetchWithTimeout(buildApiUrl(`/reports/collections.pdf?${qs.toString()}`), { headers, timeoutMs: EXPORT_TIMEOUT_MS });
        if (!res.ok) {
          let msg = rt.errors.collectionsPdfFailed;
          try {
            const d = await res.json();
            if (d?.error) msg = d.error;
          } catch {
            // ignore
          }
          throw new Error(msg);
        }
        const cd = res.headers.get('content-disposition') || '';
        const match = /filename="([^"]+)"/.exec(cd);
        const filename = match?.[1] || rt.files.collectionsPdf;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      } else if (tab === 'overdue' && overdueData) {
        const s = overdueData.summary;
        await generateReportPDF({
          organizationName: orgName,
          reportTitle: rt.pdf.overdueTitle,
          dateRangeLabel: rt.pdf.asOf.replace('{date}', overdueData.as_of_date),
          summaryItems: [
            { label: rt.overdueLoans, value: String(s.overdue_loans_count) },
            { label: rt.pdf.totalOverdueShort, value: formatINR(s.total_overdue_amount) },
          ],
          columns: [
            { key: 'loan', label: t.common.loanNoCol, weight: 1.0 },
            { key: 'borrower', label: t.payments.borrowerCol, weight: 1.4 },
            { key: 'phone', label: t.common.phoneCol, weight: 0.9 },
            { key: 'agent', label: t.cashbook.agent, weight: 1.0 },
            { key: 'dpd', label: rt.dpd, weight: 0.5, align: 'right' },
            { key: 'amount', label: rt.pdf.overdueAmountCol, weight: 0.9, align: 'right' },
          ],
          rows: overdueData.rows.map((r) => ({
            loan: r.loan_number,
            borrower: r.customer_name,
            phone: r.phone,
            agent: r.agent_name,
            dpd: `${r.days_past_due} ${rt.days}`,
            amount: formatINR(r.overdue_amount),
          })),
          filename: rt.files.overduePdf,
        });
      } else if (tab === 'portfolio' && portfolioData) {
        const s = portfolioData.summary || {};
        await generateReportPDF({
          organizationName: orgName,
          reportTitle: rt.pdf.portfolioTitle,
          dateRangeLabel: rt.pdf.asOf.replace('{date}', new Date().toISOString().slice(0, 10)),
          summaryItems: [
            { label: rt.totalDisbursed, value: formatINR(s.total_disbursed) },
            { label: rt.totalCollected, value: formatINR(s.total_collected) },
            { label: rt.outstandingPrincipal, value: formatINR(s.total_outstanding_principal) },
            { label: rt.collectionEfficiency, value: `${s.collection_efficiency_pct || 0}%` },
          ],
          columns: [
            { key: 'status', label: rt.pdf.loanStatusCol, weight: 1.2 },
            { key: 'count', label: rt.pdf.loansCol, weight: 0.7, align: 'right' },
            { key: 'pOut', label: rt.outstandingPrincipal, weight: 1.1, align: 'right' },
            { key: 'iOut', label: rt.outstandingInterest, weight: 1.1, align: 'right' },
          ],
          rows: (portfolioData.by_status || []).map((st) => ({
            status: st.status,
            count: st.count,
            pOut: formatINR(st.principal_outstanding),
            iOut: formatINR(st.interest_outstanding),
          })),
          filename: rt.files.portfolioPdf,
        });
      }
    } catch (err) {
      setError(err.message || rt.errors.pdfExportFailed);
    } finally {
      setExporting(false);
    }
  }

  const tabOptions = [
    { id: 'collections', label: rt.collectionsTab },
    { id: 'overdue', label: rt.overdueTab },
    { id: 'portfolio', label: rt.portfolioTab },
  ];

  const activeTabLabel = tabOptions.find((o) => o.id === tab)?.label || rt.collectionsTab;
  const aiStripSubtitle = ta
    ? `தற்போதைய ${activeTabLabel} பார்வைக்கு உடனடி சுருக்கத்தை உருவாக்கவும்`
    : `Generate an instant summary for the current ${activeTabLabel} view`;

  return (
    <div className="grid-12 fp-anim-fade-up">
      <div className="col-12 page-head" style={{ marginBottom: 0 }}>
        <h1 className="tamil-text">{t.nav.reports}</h1>
      </div>

      {/* Reports Filter Card — Row 1: Tabs & Exports, Row 2: Filters Grid, Row 3: Option 3 AI Insight Strip */}
      <div className="col-12 rounded-2xl overflow-hidden bg-white border border-slate-200 shadow-xs dark:bg-[#222326] dark:border-[#3c3d41] dark:shadow-none">
        <div className="p-4 sm:p-5 space-y-4">
          {/* Row 1: Option 2 SegmentedFilter Tabs & Equal-Height Export Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="max-w-full">
              <SegmentedFilter
                options={tabOptions}
                value={tab}
                onChange={handleTabChange}
                lang={lang}
                ariaLabel={t.nav.reports}
              />
            </div>

            {canExport && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  className="btn btn-primary !h-9 !min-h-[36px] !py-0 !px-3.5 text-xs sm:text-[13px] inline-flex items-center gap-1.5 whitespace-nowrap"
                  onClick={handleExportXlsx}
                  disabled={exporting || loading}
                >
                  <FileSpreadsheet size={15} className="shrink-0" />
                  <span className={ta ? 'tamil-text' : ''}>{rt.exportXlsx}</span>
                </Button>
                <Button
                  type="button"
                  className="btn btn-secondary !h-9 !min-h-[36px] !py-0 !px-3.5 text-xs sm:text-[13px] inline-flex items-center gap-1.5 whitespace-nowrap"
                  onClick={handleExportPdf}
                  disabled={exporting || loading}
                >
                  <FileText size={15} className="shrink-0" />
                  <span className={ta ? 'tamil-text' : ''}>{rt.exportPdf}</span>
                </Button>
                <Button
                  type="button"
                  className="btn btn-secondary !h-9 !min-h-[36px] !py-0 !px-3.5 text-xs sm:text-[13px] inline-flex items-center gap-1.5 whitespace-nowrap"
                  onClick={handleExportCsv}
                  disabled={exporting || loading}
                >
                  <Download size={15} className="shrink-0" />
                  <span className={ta ? 'tamil-text' : ''}>{rt.exportCsv}</span>
                </Button>
              </div>
            )}
          </div>

          {/* Row 2: Responsive Filters Grid */}
          {tab !== 'portfolio' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {tab === 'collections' && (
                <>
                  <div className="form-group !mb-0 min-w-0">
                    <label className="form-label" htmlFor="rep-from">{t.cashbook.fromDate}</label>
                    <DateField id="rep-from" value={fromDate} onChange={setFromDate} lang={lang} className="w-full" />
                  </div>
                  <div className="form-group !mb-0 min-w-0">
                    <label className="form-label" htmlFor="rep-to">{t.cashbook.toDate}</label>
                    <DateField id="rep-to" value={toDate} onChange={setToDate} lang={lang} className="w-full" />
                  </div>
                  <div className="form-group !mb-0 min-w-0">
                    <label className="form-label" htmlFor="rep-mode">{t.payments.modeLabel}</label>
                    <select id="rep-mode" className="select w-full !h-10" value={mode} onChange={(e) => setMode(e.target.value)}>
                      <option value="all">{rt.allModes}</option>
                      <option value="cash">{rt.cashMode}</option>
                      <option value="upi">{rt.upiMode}</option>
                      <option value="bank">{rt.bankMode}</option>
                    </select>
                  </div>
                </>
              )}
              {tab === 'overdue' && (
                <div className="form-group !mb-0 min-w-0">
                  <label className="form-label" htmlFor="rep-asof">{rt.asOfDate}</label>
                  <DateField id="rep-asof" value={asOfDate} onChange={setAsOfDate} lang={lang} className="w-full" />
                </div>
              )}
              {agents.length > 0 && (
                <div className="form-group !mb-0 min-w-0">
                  <label className="form-label" htmlFor="rep-agent">{t.cashbook.agent}</label>
                  <select id="rep-agent" className="select w-full !h-10" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                    <option value="">{t.cashbook.allAgents}</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Row 3: Option 3 — Dedicated Full-Bleed AI Insight Strip */}
        <div className="border-t border-slate-200/80 dark:border-[#3c3d41] bg-slate-50/80 dark:bg-[#1c1d20] px-4 py-3.5 sm:px-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-full bg-white border border-slate-200 dark:bg-[#292a2d] dark:border-[#3c3d41] inline-flex items-center justify-center shrink-0">
                <img
                  src="/images/financepro-ai-icon.png"
                  alt=""
                  aria-hidden="true"
                  className="h-5 w-5 sm:h-6 sm:w-6 object-contain rounded-full shrink-0 pointer-events-none"
                />
              </div>
              <div className="min-w-0">
                <div className={`text-sm font-semibold text-slate-900 dark:text-slate-100 leading-tight ${ta ? 'tamil-text' : ''}`}>
                  {ta ? 'AI சுருக்கம்' : 'AI Summary'}
                </div>
                <div className={`text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug ${ta ? 'tamil-text' : ''}`}>
                  {aiStripSubtitle}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
              {(aiSummary || aiSummaryError) && (
                <div className="flex items-center gap-1 shrink-0">
                  {aiSummary && (
                    <button
                      type="button"
                      onClick={handleCopySummary}
                      title={aiCopied ? (ta ? 'நகலெடுக்கப்பட்டது' : 'Copied') : (ta ? 'நகலெடு' : 'Copy summary')}
                      aria-label={aiCopied ? (ta ? 'நகலெடுக்கப்பட்டது' : 'Copied') : (ta ? 'நகலெடு' : 'Copy summary')}
                      className="h-9 w-9 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-[#3c3d41] dark:bg-[#292a2d] dark:text-slate-300 dark:hover:bg-[#323438] inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                    >
                      {aiCopied ? <Check size={14} className="text-emerald-600 dark:text-emerald-400" /> : <Copy size={14} />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setAiSummary(''); setAiSummaryError(''); setAiCopied(false); }}
                    title={ta ? 'மூடு' : 'Dismiss'}
                    aria-label={ta ? 'மூடு' : 'Dismiss'}
                    className="h-9 w-9 rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-[#3c3d41] dark:bg-[#292a2d] dark:text-slate-400 dark:hover:bg-[#323438] inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleAiSummary}
                disabled={aiSummaryLoading}
                className={`min-h-[38px] px-4 rounded-full inline-flex items-center justify-center gap-1.5 text-sm font-medium shrink-0 flex-1 sm:flex-initial sm:w-auto border-0 cursor-pointer bg-[#2563EB] text-white hover:bg-blue-700 dark:bg-[#2563EB] dark:text-white dark:hover:bg-blue-500 transition-[background-color,transform] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:focus-visible:ring-blue-400/50 whitespace-nowrap ${ta ? 'tamil-text' : ''}`}
              >
                {aiSummaryLoading ? (
                  <>
                    <Loader2 size={15} className="animate-spin shrink-0" aria-hidden="true" />
                    <span>{ta ? 'உருவாக்குகிறது…' : 'Summarizing…'}</span>
                  </>
                ) : aiSummary ? (
                  <>
                    <RefreshCw size={14} className="shrink-0" aria-hidden="true" />
                    <span>{ta ? 'மீண்டும் உருவாக்கு' : 'Regenerate'}</span>
                  </>
                ) : (
                  <>
                    <span>{ta ? 'சுருக்கம்' : 'Summarize'}</span>
                    <ArrowRight size={15} className="shrink-0" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </div>

          {(aiSummary || aiSummaryError) && (
            <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-[#2e3034]">
              <div
                role={aiSummaryError ? 'alert' : undefined}
                className={`text-[13.5px] leading-relaxed whitespace-pre-line ${
                  aiSummaryError
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-slate-700 dark:text-slate-200'
                } ${ta ? 'tamil-text' : ''}`}
              >
                {aiSummaryError || cleanAiText(aiSummary)}
              </div>
            </div>
          )}
        </div>
      </div>

      {error && (
        <Card className="shadow-none col-12 card">
          <div className="alert alert-danger" role="alert"><AlertTriangle size={18} />{error}</div>
        </Card>
      )}

      {loading ? (
        <Card className="shadow-none col-12 card" aria-busy="true"><Skeleton height={220} /></Card>
      ) : tab === 'collections' && collectionsData ? (
        <>
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{rt.totalCollected}</span>
            <Money amount={collectionsData.summary.total_collected} tone="received" decimals className="stat-tile-value" />
          </div>
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{rt.cashMode}</span>
            <Money amount={collectionsData.by_mode.cash} tone="received" decimals className="stat-tile-value" />
          </div>
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{rt.upiMode}</span>
            <Money amount={collectionsData.by_mode.upi} tone="received" decimals className="stat-tile-value" />
          </div>
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{rt.totalReversed}</span>
            <Money amount={collectionsData.summary.total_reversed} tone="muted" decimals className="stat-tile-value" />
          </div>

          <Card className="shadow-none col-12 card card-flush">
            <div className="table-wrap desktop-only" tabIndex={0} role="region" aria-label={trText(lang, 'ui.table_scroll_region')}>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t.common.receiptNoCol}</th>
                    <th>{t.payments.dateCol}</th>
                    <th>{t.common.loanNoCol}</th>
                    <th>{t.payments.borrowerCol}</th>
                    <th>{t.payments.modeLabel}</th>
                    <th>{t.payments.statusCol}</th>
                    <th>{t.cashbook.agent}</th>
                    <th className="num-right">{t.payments.totalPaidCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {collectionsData.rows.length === 0 ? (
                    <tr><td colSpan={8}><EmptyState icon={Inbox} title={t.payments.noPayments} /></td></tr>
                  ) : (
                    collectionsData.rows.map((r) => (
                      <tr key={r.id}>
                        <td className="cell-strong table-nowrap">{r.receipt_number}</td>
                        <td className="tabular table-nowrap">{String(r.payment_date).slice(0, 10)}</td>
                        <td className="table-nowrap">{r.loan_number}</td>
                        <td className="table-name-cell">
                          <div className="cell-strong" title={r.customer_name}>{r.customer_name}</div>
                          {r.customer_tamil_name && <div className="cell-sub tamil-text" title={r.customer_tamil_name}>{r.customer_tamil_name}</div>}
                        </td>
                        <td className="table-nowrap"><Badge className="badge badge-soft">{formatPaymentMode(r.payment_mode, lang)}</Badge></td>
                        <td className="table-nowrap">
                          <StatusBadge
                            status={r.status === 'reversed' ? 'reversed' : 'completed'}
                            lang={lang}
                            label={t.status[r.status] || r.status}
                          />
                        </td>
                        <td className="table-nowrap">{r.agent_name || t.common.emptyCell}</td>
                        <td className="num-right cell-strong">
                          <Money amount={r.amount} tone={r.status === 'reversed' ? 'muted' : 'received'} decimals />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="card-list">
              {collectionsData.rows.length === 0 && <EmptyState icon={Inbox} title={t.payments.noPayments} />}
              {collectionsData.rows.map((r) => (
                <div key={r.id} className="audit-mobile-card">
                  <div className="row justify-between mb-1">
                    <span className="cell-strong">{r.receipt_number}</span>
                    <Money amount={r.amount} tone={r.status === 'reversed' ? 'muted' : 'received'} decimals className="cell-strong" />
                  </div>
                  <div className="cell-sub">{r.customer_name} • {formatPaymentMode(r.payment_mode, lang)} • {String(r.payment_date).slice(0, 10)}</div>
                </div>
              ))}
            </div>
          </Card>
        </>
      ) : tab === 'overdue' && overdueData ? (
        <>
          <div className="col-6 stat-tile">
            <span className="stat-tile-label">{rt.overdueLoans}</span>
            <span className="stat-tile-value tabular">{overdueData.summary.overdue_loans_count}</span>
          </div>
          <div className="col-6 stat-tile">
            <span className="stat-tile-label">{rt.totalOverdue}</span>
            <Money amount={overdueData.summary.total_overdue_amount} tone="overdue" decimals className="stat-tile-value" />
          </div>

          <Card className="shadow-none col-12 card card-flush">
            <div className="table-wrap desktop-only" tabIndex={0} role="region" aria-label={trText(lang, 'ui.table_scroll_region')}>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t.common.loanNoCol}</th>
                    <th>{t.payments.borrowerCol}</th>
                    <th>{t.common.phoneCol}</th>
                    <th>{t.cashbook.agent}</th>
                    <th className="num-right">{rt.dpd}</th>
                    <th className="num-right">{rt.totalOverdue}</th>
                  </tr>
                </thead>
                <tbody>
                  {overdueData.rows.length === 0 ? (
                    <tr><td colSpan={6}><EmptyState icon={Inbox} title={rt.noOverdue} /></td></tr>
                  ) : (
                    overdueData.rows.map((r) => (
                      <tr key={r.loan_id}>
                        <td className="cell-strong table-nowrap">{r.loan_number}</td>
                        <td className="table-name-cell">
                          <div className="cell-strong" title={r.customer_name}>{r.customer_name}</div>
                          {r.customer_tamil_name && <div className="cell-sub tamil-text" title={r.customer_tamil_name}>{r.customer_tamil_name}</div>}
                        </td>
                        <td className="tabular table-nowrap">{r.phone}</td>
                        <td className="table-nowrap">{r.agent_name}</td>
                        <td className="num-right tabular"><Badge className="badge badge-overdue">{r.days_past_due} {isTamil(lang) ? rt.days : pluralize(r.days_past_due, 'day', rt.days)}</Badge></td>
                        <td className="num-right cell-strong">
                          <Money amount={r.overdue_amount} tone="overdue" decimals />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="card-list">
              {overdueData.rows.length === 0 && <EmptyState icon={Inbox} title={rt.noOverdue} />}
              {overdueData.rows.map((r) => (
                <div key={r.loan_id} className="audit-mobile-card">
                  <div className="row justify-between mb-1">
                    <span className="cell-strong">{r.loan_number}</span>
                    <Badge className="badge badge-overdue">{r.days_past_due} {rt.days}</Badge>
                  </div>
                  <div className="row justify-between">
                    <span className="cell-sub">{r.customer_name} • {r.phone}</span>
                    <Money amount={r.overdue_amount} tone="overdue" decimals className="cell-strong" />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </>
      ) : portfolioData ? (
        <>
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{rt.activeLoans} / {rt.closedLoans}</span>
            <span className="stat-tile-value tabular">
              {portfolioData.summary?.active_loans_count ?? 0} / {portfolioData.summary?.closed_loans_count ?? 0}
            </span>
          </div>
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{rt.totalDisbursed}</span>
            <Money amount={portfolioData.summary?.total_disbursed ?? 0} tone="outstanding" className="stat-tile-value" />
          </div>
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{rt.totalCollected}</span>
            <Money amount={portfolioData.summary?.total_collected ?? 0} tone="received" className="stat-tile-value" />
          </div>
          <div className="col-3 stat-tile">
            <span className="stat-tile-label">{rt.collectionEfficiency}</span>
            <span className="stat-tile-value tabular">{portfolioData.summary?.collection_efficiency_pct ?? 0}%</span>
          </div>

          <div className="col-4 stat-tile">
            <span className="stat-tile-label">{rt.outstandingPrincipal}</span>
            <Money amount={portfolioData.summary?.total_outstanding_principal ?? 0} tone="outstanding" decimals className="stat-tile-value" />
          </div>
          <div className="col-4 stat-tile">
            <span className="stat-tile-label">{rt.outstandingInterest}</span>
            <Money amount={portfolioData.summary?.total_outstanding_interest ?? 0} tone="outstanding" decimals className="stat-tile-value" />
          </div>
          <div className="col-4 stat-tile">
            <span className="stat-tile-label">{rt.outstandingPenalty}</span>
            <Money
              amount={portfolioData.summary?.total_outstanding_penalty ?? 0}
              tone={(portfolioData.summary?.total_outstanding_penalty ?? 0) > 0 ? 'overdue' : 'muted'}
              decimals
              className="stat-tile-value"
            />
          </div>

          <Card className="shadow-none col-6 card">
            <div className="card-header">
              <div className="card-title">{rt.portfolioByStatus}</div>
            </div>
            <DonutChart
              data={portfolioData.by_status.map((s) => ({
                label: t.status[s.status] || s.status,
                value: s.count,
                color: STATUS_COLORS[s.status] || 'var(--text-muted)',
              }))}
              centerValue={portfolioData.by_status.reduce((s, r) => s + r.count, 0)}
              centerLabel={rt.pdf.loansCol}
              lang={lang}
              ariaLabel={rt.portfolioByStatus}
            />
          </Card>

          <Card className="shadow-none col-6 card">
            <div className="card-header">
              <div className="card-title">{rt.collectionsByMode}</div>
            </div>
            <BarChart
              data={portfolioData.by_payment_mode.map((m, i) => ({
                label: formatPaymentMode(m.payment_mode, lang),
                value: m.total_amount,
                color: MODE_COLORS[i % MODE_COLORS.length],
              }))}
              formatValue={formatINR}
              lang={lang}
              ariaLabel={rt.collectionsByMode}
            />
          </Card>
        </>
      ) : null}
    </div>
  );
}
