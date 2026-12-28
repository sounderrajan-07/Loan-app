-- Privacy-safe AI usage audit log (no prompts, PII, or base64 images stored)

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id SERIAL PRIMARY KEY,
  organization_id INTEGER REFERENCES organizations(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  role VARCHAR(32) NOT NULL,
  endpoint VARCHAR(80) NOT NULL,
  latency_ms INTEGER,
  success BOOLEAN NOT NULL DEFAULT TRUE,
  error_code VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_org_created
  ON ai_usage_logs (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_endpoint_created
  ON ai_usage_logs (endpoint, created_at DESC);
