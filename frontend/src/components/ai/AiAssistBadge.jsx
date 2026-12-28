import React from 'react';
import { Sparkles, Loader2 } from 'lucide-react';

export default function AiAssistBadge({
  label,
  title,
  onClick,
  loading = false,
  disabled = false,
  iconOnly = false,
  className = '',
  type = 'button',
}) {
  return (
    <button
      type={type}
      className={`fp-ai-badge-btn ${iconOnly ? 'fp-ai-badge-btn--icon' : ''} ${className}`.trim()}
      onClick={onClick}
      disabled={disabled || loading}
      title={title || label}
      aria-label={title || label}
    >
      {loading ? <Loader2 size={15} className="animate-spin shrink-0" /> : <Sparkles size={15} className="shrink-0" />}
      {!iconOnly && label ? <span>{label}</span> : null}
    </button>
  );
}
