import React, { useRef, useState } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import { aiApi } from '../../services/aiApi';

const MAX_BYTES = 4 * 1024 * 1024;

export default function OcrUploadButton({
  docType = 'receipt',
  lang = 'en',
  onExtracted,
  label = null,
}) {
  const isTa = String(lang || '').toLowerCase().startsWith('ta');
  const fileRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
      setStatus(isTa ? 'PNG அல்லது JPEG படத்தை மட்டும் பதிவேற்றவும்.' : 'Upload a PNG or JPEG image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setStatus(isTa ? 'படம் 4 MB-க்குள் இருக்க வேண்டும்.' : 'Image must be under 4 MB.');
      return;
    }

    setLoading(true);
    setStatus('');
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.readAsDataURL(file);
      });

      const res = await aiApi.ocrExtract({
        docType,
        imageBase64: dataUrl,
        mimeType: file.type,
        lang: isTa ? 'ta' : 'en',
      });
      if (res?.draft && onExtracted) {
        onExtracted(res.draft, res.confidence);
        setStatus(
          isTa
            ? 'விவரங்கள் நிரப்பப்பட்டன — சேமிப்பதற்கு முன் சரிபார்க்கவும்.'
            : `Auto-filled (${res.confidence || 'medium'} confidence) — please verify before saving.`
        );
      }
    } catch (err) {
      setStatus(err.message || (isTa ? 'படத்தை படிக்க முடியவில்லை.' : 'Could not extract details from image.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6, flexShrink: 0 }}>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />
      <button
        type="button"
        className="fp-ai-badge-btn"
        onClick={() => fileRef.current?.click()}
        disabled={loading}
      >
        {loading ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
        <span>{label || (isTa ? (docType === 'kyc' ? 'KYC ஸ்கேன்' : 'ரசீது ஸ்கேன்') : (docType === 'kyc' ? 'Scan KYC' : 'Scan Receipt'))}</span>
      </button>
      {status && (
        <span aria-live="polite" style={{ fontSize: 11, lineHeight: 1.4, color: 'var(--ai-muted)', maxWidth: 260, marginTop: 2 }}>{status}</span>
      )}
    </div>
  );
}
