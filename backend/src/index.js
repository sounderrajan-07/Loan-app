import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initDatabase, getDbEngine } from './db/index.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import customerRoutes from './routes/customers.js';
import loanRoutes from './routes/loans.js';
import paymentRoutes from './routes/payments.js';
import communicationRoutes from './routes/communications.js';
import reportRoutes from './routes/reports.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.get('/api/health', async (req, res) => {
  try {
    await initDatabase();
    res.json({ status: 'ok', service: 'FinancePro API', database: getDbEngine() });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/communications', communicationRoutes);
app.use('/api/reports', reportRoutes);

if (!process.env.VERCEL) {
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
