import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initDatabase, getDbEngine } from './db/index.js';
import { buildCorsOptions, CORS_ALLOWED_METHODS, CORS_ALLOWED_HEADERS } from './middleware/corsConfig.js';
import authRoutes from './routes/auth.js';
import usersRoutes from './routes/users.js';
import organizationsRoutes from './routes/organizations.js';
import customerPortalRoutes from './routes/customerPortal.js';
import borrowerAuthRoutes from './routes/borrowerAuth.js';
import marketplaceCustomerRoutes from './routes/marketplaceCustomer.js';
import lenderDirectoryRoutes from './routes/lenderDirectory.js';
import staffLoanRequestsRoutes from './routes/staffLoanRequests.js';
import meRoutes from './routes/me.js';
import auditRoutes from './routes/audit.js';
import dashboardRoutes from './routes/dashboard.js';
import customerRoutes from './routes/customers.js';
import loanRoutes from './routes/loans.js';
import loanProductRoutes from './routes/loanProducts.js';
import paymentRoutes from './routes/payments.js';
import cashbookRoutes from './routes/cashbook.js';
import communicationRoutes from './routes/communications.js';
import reportRoutes from './routes/reports.js';
import aiRoutes from './routes/aiRoutes.js';
import { sendServerError } from './utils/httpErrors.js';
import { isPerfEnabled, isQueryCountingEnabled, runWithPerfContext, getPerfMetrics } from './utils/perf.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

const { allowedOrigins, options: corsOptions } = buildCorsOptions(process.env);
const allowedHeaderSet = new Set(CORS_ALLOWED_HEADERS.map((h) => h.toLowerCase()));

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !allowedOrigins.has(origin)) {
    return res.status(403).json({ success: false, error: 'CORS origin not allowed' });
  }
  if (req.method === 'OPTIONS') {
    const requestedMethod = req.headers['access-control-request-method'];
    if (requestedMethod && !CORS_ALLOWED_METHODS.includes(String(requestedMethod).toUpperCase())) {
      return res.status(403).json({ success: false, error: 'CORS method not allowed' });
    }
    const requestedHeaders = String(req.headers['access-control-request-headers'] || '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
    if (requestedHeaders.some((h) => !allowedHeaderSet.has(h))) {
      return res.status(403).json({ success: false, error: 'CORS header not allowed' });
    }
  }
  return next();
});
app.use(cors(corsOptions));
// Allow larger base64 payloads strictly for Vision OCR image extraction
app.use('/api/ai/ocr-extract', express.json({ limit: '7mb' }));
app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  if (!isQueryCountingEnabled()) return next();
  return runWithPerfContext(() => {
    const start = performance.now();
    if (isPerfEnabled()) {
      const origEnd = res.end.bind(res);
      res.end = (...args) => {
        if (!res.headersSent) {
          const dur = (performance.now() - start).toFixed(1);
          res.setHeader('Server-Timing', `app;dur=${dur}`);
        }
        return origEnd(...args);
      };
    }
    res.on('finish', () => {
      if (!isPerfEnabled()) return;
      const ms = (performance.now() - start).toFixed(1);
      const routePattern = req.route?.path ? `${req.baseUrl || ''}${req.route.path}` : (req.path || '/');
      const metrics = getPerfMetrics();
      const qCount = metrics ? metrics.queries : 0;
      console.log(`[perf] ${req.method} ${routePattern} ${res.statusCode} ${ms}ms queries=${qCount}`);
    });
    return next();
  });
});

app.get('/api/health', async (req, res) => {
  try {
    await initDatabase();
    res.json({ status: 'ok', service: 'FinancePro API', database: getDbEngine() });
  } catch (err) {
    return sendServerError(res, err, 'health');
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api', organizationsRoutes);
app.use('/api', customerPortalRoutes);
app.use('/api/borrower-auth', borrowerAuthRoutes);
app.use('/api/borrower-portal', marketplaceCustomerRoutes);
app.use('/api/lender-directory', lenderDirectoryRoutes);
app.use('/api/staff/loan-requests', staffLoanRequestsRoutes);
app.use('/api/me', meRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/loan-products', loanProductRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/cashbook', cashbookRoutes);
app.use('/api/communications', communicationRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/ai', aiRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Not found' });
});

// Centralized error handler: never expose stack traces or internal details.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  const isJsonParseError =
    err?.type === 'entity.parse.failed' ||
    (err instanceof SyntaxError && err?.status === 400 && 'body' in err);
  if (isJsonParseError) {
    return res.status(400).json({ success: false, error: 'Invalid JSON body' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'Request body too large' });
  }

  const status = err?.status || err?.statusCode || 500;
  if (status >= 500) {
    return sendServerError(res, err, `${req.method} ${req.originalUrl}`);
  }
  return res.status(status).json({
    success: false,
    error: err?.message || 'Request failed',
  });
});

const isDirectRun =
  process.argv[1] && process.argv[1].endsWith('index.js');

if (!process.env.VERCEL && !process.env.NODE_TEST_CONTEXT && isDirectRun) {
  initDatabase()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`[FinancePro API] Running on http://localhost:${PORT} (${getDbEngine()})`);
      });
    })
    .catch((err) => {
      console.error('[FinancePro API] Startup failed:', err);
      process.exit(1);
    });
}

export default app;
