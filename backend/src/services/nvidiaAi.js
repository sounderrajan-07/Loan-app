const DEFAULT_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_GEMINI_OCR_MODEL = 'gemini-3.5-flash-lite';
const RETRYABLE_UPSTREAM_STATUSES = new Set([401, 403, 404, 429, 500, 502, 503, 504]);
const ALLOWED_OCR_PROVIDERS = new Set(['auto', 'nvidia', 'gemini']);

export const ALLOWED_REASONING_EFFORTS = new Set(['none', 'low', 'high']);

/**
 * Remove any internal chain-of-thought `<think>...</think>` blocks defensively.
 * Never expose `reasoning_content` to callers or end users.
 */
export function stripReasoningBlocks(text = '') {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
}

/**
 * Safely parse a JSON object returned by the model, stripping optional markdown fences
 * and reasoning blocks first.
 */
export function parseModelJson(rawText = '') {
  const cleaned = stripReasoningBlocks(rawText)
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function getAiConfig() {
  const rawProvider = String(process.env.OCR_PROVIDER || 'auto').trim().toLowerCase();
  return {
    baseUrl: (process.env.NVIDIA_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ''),
    model: process.env.NVIDIA_MODEL || DEFAULT_MODEL,
    apiKey: process.env.NVIDIA_API_KEY || '',
    ocrProvider: ALLOWED_OCR_PROVIDERS.has(rawProvider) ? rawProvider : 'auto',
    geminiBaseUrl: (process.env.GEMINI_BASE_URL || DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, ''),
    geminiTextModel: process.env.GEMINI_TEXT_MODEL || process.env.GEMINI_OCR_MODEL || DEFAULT_GEMINI_TEXT_MODEL,
    geminiModel: process.env.GEMINI_OCR_MODEL || DEFAULT_GEMINI_OCR_MODEL,
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    requestTimeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS || 30000),
    ocrTimeoutMs: Number(process.env.AI_OCR_TIMEOUT_MS || 45000),
    rateLimitPerMin: Number(process.env.AI_RATE_LIMIT_PER_MIN || 25),
    briefingCacheTtlSec: Number(process.env.AI_BRIEFING_CACHE_TTL_SEC || 900),
    maxInputChars: Number(process.env.AI_MAX_INPUT_CHARS || 1200),
    maxImageBytes: Number(process.env.AI_MAX_IMAGE_BYTES || 4194304),
  };
}

function hasImageContent(userMessages = []) {
  return Array.isArray(userMessages) && userMessages.some(
    (m) => Array.isArray(m?.content) && m.content.some((part) => part?.type === 'image_url')
  );
}

function extractMessageText(content) {
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .filter((p) => p && typeof p.text === 'string')
      .map((p) => p.text)
      .join('\n')
      .trim();
  }
  return '';
}

function mapMessagesToGeminiContents(userMessages = []) {
  const contents = [];
  for (const msg of Array.isArray(userMessages) ? userMessages : []) {
    if (!msg) continue;
    const role = msg.role === 'assistant' || msg.role === 'model' ? 'model' : 'user';
    const text = extractMessageText(msg.content);
    if (!text) continue;
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push({ text });
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }
  return contents;
}

function shouldFallbackProvider(err) {
  if (!err) return false;
  if (err.code === 'AI_NOT_CONFIGURED' || err.code === 'AI_TIMEOUT') return true;
  if (err.code === 'AI_UPSTREAM_ERROR') {
    return RETRYABLE_UPSTREAM_STATUSES.has(Number(err.status));
  }
  // Network / fetch TypeError or other upstream failure
  return err.name === 'TypeError' || !err.code;
}

async function callGeminiText({
  systemPrompt,
  userMessages,
  maxTokens = 900,
  jsonMode = false,
  timeoutMs = null,
}) {
  const cfg = getAiConfig();
  if (!cfg.geminiApiKey) {
    const err = new Error('GEMINI_API_KEY is not configured');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }

  const contents = mapMessagesToGeminiContents(userMessages);
  if (!contents.length) return '';

  const effectiveTimeout = Number(timeoutMs || cfg.requestTimeoutMs);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), effectiveTimeout);

  try {
    const body = {
      contents,
      generationConfig: {
        temperature: jsonMode ? 0.2 : 0.6,
        maxOutputTokens: Math.max(Number(maxTokens || 900), 1024),
        ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    };
    if (systemPrompt) {
      body.systemInstruction = {
        parts: [{ text: String(systemPrompt) }],
      };
    }

    const url = `${cfg.geminiBaseUrl}/models/${encodeURIComponent(cfg.geminiTextModel)}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'x-goog-api-key': cfg.geminiApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const err = new Error(`Gemini error ${res.status}: ${errText.slice(0, 200)}`);
      err.code = 'AI_UPSTREAM_ERROR';
      err.status = res.status;
      throw err;
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts
          .filter((p) => p && !p.thought && typeof p.text === 'string')
          .map((p) => p.text)
          .join('')
      : '';
    return stripReasoningBlocks(text);
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error('Gemini request timed out');
      timeoutErr.code = 'AI_TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callNvidiaChat({
  systemPrompt,
  userMessages,
  reasoningEffort = 'low',
  maxTokens = 900,
  jsonMode = false,
  timeoutMs = null,
  retryOnEmpty = true,
}) {
  const cfg = getAiConfig();
  if (!cfg.apiKey) {
    const err = new Error('NVIDIA_API_KEY is not configured');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }

  const safeEffort = ALLOWED_REASONING_EFFORTS.has(reasoningEffort) ? reasoningEffort : 'low';
  const effectiveTimeout = Number(timeoutMs || cfg.requestTimeoutMs);

  const runOnce = async (effort, tokens) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), effectiveTimeout);
    try {
      const body = {
        model: cfg.model,
        messages: [{ role: 'system', content: systemPrompt }, ...userMessages],
        temperature: effort === 'none' ? 0.25 : 0.6,
        top_p: effort === 'none' ? 0.8 : 0.9,
        max_tokens: tokens,
        reasoning_effort: effort,
        stream: false,
      };
      if (jsonMode) {
        body.response_format = { type: 'json_object' };
      }

      const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const err = new Error(`NVIDIA NIM error ${res.status}: ${errText.slice(0, 200)}`);
        err.code = 'AI_UPSTREAM_ERROR';
        err.status = res.status;
        throw err;
      }

      const data = await res.json();
      const msg = data?.choices?.[0]?.message || {};
      const content = stripReasoningBlocks(typeof msg.content === 'string' ? msg.content : '');
      const reasoning = stripReasoningBlocks(
        typeof msg.reasoning_content === 'string' ? msg.reasoning_content : ''
      );
      return { content, reasoning };
    } catch (err) {
      if (err?.name === 'AbortError') {
        const timeoutErr = new Error('NVIDIA NIM request timed out');
        timeoutErr.code = 'AI_TIMEOUT';
        throw timeoutErr;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  let result = await runOnce(safeEffort, maxTokens);
  if (result.content) return result.content;

  // Retry once with reasoning_effort='none' and higher max_tokens when content came back blank
  if (retryOnEmpty && !jsonMode) {
    result = await runOnce('none', Math.max(maxTokens, 1000));
    if (result.content) return result.content;
  }

  // Fallback only if reasoning_content contains a clean final answer and isn't raw JSON mode
  if (!jsonMode && result.reasoning && result.reasoning.length <= 600) {
    return result.reasoning;
  }

  return '';
}

/**
 * Primary text/chat entrypoint (signature preserved for all aiRoutes.js callers).
 * Uses Google Gemini as primary provider and automatically falls back to NVIDIA NIM
 * if Gemini fails and NVIDIA_API_KEY is configured.
 */
export async function callNemotron({
  systemPrompt,
  userMessages,
  reasoningEffort = 'low',
  maxTokens = 900,
  jsonMode = false,
  timeoutMs = null,
  retryOnEmpty = true,
}) {
  // Multimodal image payloads are routed directly to NVIDIA (vision fallback handled in callNemotronVision).
  if (hasImageContent(userMessages)) {
    return callNvidiaChat({
      systemPrompt,
      userMessages,
      reasoningEffort,
      maxTokens,
      jsonMode,
      timeoutMs,
      retryOnEmpty,
    });
  }

  const cfg = getAiConfig();
  try {
    return await callGeminiText({
      systemPrompt,
      userMessages,
      maxTokens,
      jsonMode,
      timeoutMs,
    });
  } catch (err) {
    if (cfg.apiKey && shouldFallbackProvider(err)) {
      console.warn('[AI TEXT FALLBACK]', {
        from: 'gemini',
        to: 'nvidia',
        model: cfg.model,
        reasonCode: err?.code || 'AI_ERROR',
        status: err?.status ?? null,
      });
      return callNvidiaChat({
        systemPrompt,
        userMessages,
        reasoningEffort,
        maxTokens,
        jsonMode,
        timeoutMs,
        retryOnEmpty,
      });
    }
    throw err;
  }
}

export async function callGeminiVision({
  systemPrompt,
  instructionText,
  imageBase64,
  mimeType = 'image/png',
  maxTokens = 900,
  timeoutMs = null,
}) {
  const cfg = getAiConfig();
  if (!cfg.geminiApiKey) {
    const err = new Error('GEMINI_API_KEY is not configured');
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }

  const rawBase64 = String(imageBase64 || '').replace(/^data:image\/(?:png|jpeg|jpg);base64,/i, '');
  const safeMime = mimeType === 'image/jpeg' || mimeType === 'image/jpg' ? 'image/jpeg' : 'image/png';
  const effectiveTimeout = Number(timeoutMs || cfg.ocrTimeoutMs);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), effectiveTimeout);

  try {
    const body = {
      systemInstruction: {
        parts: [{ text: String(systemPrompt || '') }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            { text: String(instructionText || '') },
            {
              inlineData: {
                mimeType: safeMime,
                data: rawBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
        maxOutputTokens: Math.max(Number(maxTokens || 900), 1500),
      },
    };

    const url = `${cfg.geminiBaseUrl}/models/${encodeURIComponent(cfg.geminiModel)}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'x-goog-api-key': cfg.geminiApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const err = new Error(`Gemini OCR error ${res.status}: ${errText.slice(0, 200)}`);
      err.code = 'AI_UPSTREAM_ERROR';
      err.status = res.status;
      throw err;
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts
          .filter((p) => p && !p.thought && typeof p.text === 'string')
          .map((p) => p.text)
          .join('')
      : '';
    return stripReasoningBlocks(text);
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error('Gemini OCR request timed out');
      timeoutErr.code = 'AI_TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function shouldFallbackToGemini(err) {
  if (!err) return false;
  if (err.code === 'AI_NOT_CONFIGURED' || err.code === 'AI_TIMEOUT') return true;
  if (err.code === 'AI_UPSTREAM_ERROR') {
    return RETRYABLE_UPSTREAM_STATUSES.has(Number(err.status));
  }
  return false;
}

export async function callNemotronVision({
  systemPrompt,
  instructionText,
  imageBase64,
  mimeType = 'image/png',
  maxTokens = 900,
}) {
  const cfg = getAiConfig();
  const safeMime = mimeType === 'image/jpeg' || mimeType === 'image/jpg' ? 'image/jpeg' : 'image/png';
  const rawBase64 = String(imageBase64 || '').replace(/^data:image\/(?:png|jpeg|jpg);base64,/i, '');
  const dataUrl = String(imageBase64 || '').startsWith('data:')
    ? imageBase64
    : `data:${safeMime};base64,${rawBase64}`;

  if (cfg.ocrProvider === 'gemini') {
    return callGeminiVision({
      systemPrompt,
      instructionText,
      imageBase64: rawBase64,
      mimeType: safeMime,
      maxTokens,
      timeoutMs: cfg.ocrTimeoutMs,
    });
  }

  if (cfg.ocrProvider === 'nvidia') {
    try {
      return await callNvidiaChat({
        systemPrompt,
        reasoningEffort: 'low',
        maxTokens,
        jsonMode: true,
        timeoutMs: cfg.ocrTimeoutMs,
        userMessages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: instructionText },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
      });
    } catch (err) {
      if (cfg.geminiApiKey && shouldFallbackToGemini(err)) {
        console.warn('[AI OCR FALLBACK]', {
          from: 'nvidia',
          to: 'gemini',
          model: cfg.geminiModel,
          reasonCode: err?.code || 'AI_ERROR',
          status: err?.status ?? null,
        });
        return callGeminiVision({
          systemPrompt,
          instructionText,
          imageBase64: rawBase64,
          mimeType: safeMime,
          maxTokens,
          timeoutMs: cfg.ocrTimeoutMs,
        });
      }
      throw err;
    }
  }

  // Default 'auto': Gemini Vision primary, NVIDIA NIM Vision fallback
  try {
    return await callGeminiVision({
      systemPrompt,
      instructionText,
      imageBase64: rawBase64,
      mimeType: safeMime,
      maxTokens,
      timeoutMs: cfg.ocrTimeoutMs,
    });
  } catch (err) {
    if (cfg.apiKey && shouldFallbackProvider(err)) {
      console.warn('[AI OCR FALLBACK]', {
        from: 'gemini',
        to: 'nvidia',
        model: cfg.model,
        reasonCode: err?.code || 'AI_ERROR',
        status: err?.status ?? null,
      });
      return callNvidiaChat({
        systemPrompt,
        reasoningEffort: 'low',
        maxTokens,
        jsonMode: true,
        timeoutMs: cfg.ocrTimeoutMs,
        userMessages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: instructionText },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
      });
    }
    throw err;
  }
}

export function buildUnavailablePayload(lang = 'en') {
  const isTa = String(lang || '').toLowerCase().startsWith('ta');
  return {
    ok: false,
    code: 'AI_TEMPORARILY_UNAVAILABLE',
    message: isTa
      ? 'FinancePro AI தற்போது பிஸியாக உள்ளது. அனைத்து கடன் கணக்கீடுகளும், கட்டணங்களும், பதிவுகளும் வழக்கம் போல் செயல்படுகின்றன.'
      : 'FinancePro AI is temporarily busy. All loan calculations, payments, and records continue working normally.',
  };
}
