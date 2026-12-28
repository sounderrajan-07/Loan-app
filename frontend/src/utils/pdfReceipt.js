import { getToken, getActiveManagedOrg, fetchWithTimeout, buildApiUrl, EXPORT_TIMEOUT_MS } from '../api/client';

export async function generatePaymentReceiptPDF({ payment }) {
  if (!payment?.id) {
    throw new Error('Payment ID is required to download receipt PDF');
  }
  const token = getToken();
  const managedOrg = getActiveManagedOrg();
  const headers = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(managedOrg?.id ? { 'X-Organization-Id': String(managedOrg.id) } : {}),
  };

  const res = await fetchWithTimeout(buildApiUrl(`/payments/${payment.id}/receipt.pdf`), { headers, timeoutMs: EXPORT_TIMEOUT_MS });
  if (!res.ok) {
    let errMsg = 'Failed to download PDF receipt';
    try {
      const data = await res.json();
      if (data?.error) errMsg = data.error;
    } catch {
      // ignore non-json
    }
    throw new Error(errMsg);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${payment.receipt_number || `receipt-${payment.id}`}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
