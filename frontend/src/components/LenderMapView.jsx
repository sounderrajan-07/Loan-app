import React, { useEffect, useRef, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';
import { formatINR, trText } from '../i18n/translations';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function LenderMapView({ lenders = [], userLocation = null, onSelectRequest, lang = 'en' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const onSelectRef = useRef(onSelectRequest);
  onSelectRef.current = onSelectRequest;

  const mappableLenders = useMemo(
    () =>
      (lenders || []).filter(
        (l) =>
          l.latitude !== null &&
          l.latitude !== undefined &&
          l.longitude !== null &&
          l.longitude !== undefined &&
          Number.isFinite(Number(l.latitude)) &&
          Number.isFinite(Number(l.longitude))
      ),
    [lenders]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    const map = L.map(el, {
      center: [11.748, 79.7714],
      zoom: 7,
      scrollWheelZoom: false,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const boundsPoints = [];
    const lenderById = new Map();

    for (const lender of mappableLenders) {
      const lat = Number(lender.latitude);
      const lng = Number(lender.longitude);
      lenderById.set(String(lender.organization_id), lender);
      boundsPoints.push([lat, lng]);

      const marker = L.circleMarker([lat, lng], {
        radius: 9,
        color: '#ffffff',
        weight: 2,
        fillColor: '#004fcb',
        fillOpacity: 0.92,
      }).addTo(map);

      const rangeText =
        lender.min_amount != null || lender.max_amount != null
          ? `${lender.min_amount != null ? formatINR(lender.min_amount) : '—'} – ${lender.max_amount != null ? formatINR(lender.max_amount) : '—'}`
          : '';
      const locText = [lender.area, lender.city].filter(Boolean).join(', ');
      const btnLabel = escapeHtml(trText(lang, 'ui.borrower_request_loan'));

      const popupHtml = `
        <div style="min-width:170px;font-family:inherit;">
          <div style="font-weight:700;font-size:14px;margin-bottom:2px;">${escapeHtml(lender.display_name)}</div>
          <div style="font-size:12px;color:#475569;margin-bottom:4px;">${escapeHtml(locText)}</div>
          ${rangeText ? `<div style="font-size:12px;margin-bottom:8px;">${escapeHtml(rangeText)}</div>` : ''}
          <button
            type="button"
            data-lender-org-id="${escapeHtml(lender.organization_id)}"
            style="background:#004fcb;color:#fff;border:none;border-radius:9999px;padding:6px 14px;font-size:12px;font-weight:600;cursor:pointer;"
          >${btnLabel}</button>
        </div>
      `;
      marker.bindPopup(popupHtml);
    }

    if (userLocation && Number.isFinite(Number(userLocation.lat)) && Number.isFinite(Number(userLocation.lng))) {
      const uLat = Number(userLocation.lat);
      const uLng = Number(userLocation.lng);
      boundsPoints.push([uLat, uLng]);
      L.circleMarker([uLat, uLng], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: '#059669',
        fillOpacity: 0.95,
      })
        .addTo(map)
        .bindPopup(escapeHtml(trText(lang, 'ui.borrower_your_location')));
    }

    if (boundsPoints.length > 1) {
      const bounds = L.latLngBounds(boundsPoints);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
      }
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 13);
    }

    const onPopupOpen = (evt) => {
      const root = evt.popup?.getElement?.();
      if (!root) return;
      const btn = root.querySelector('button[data-lender-org-id]');
      if (!btn) return;
      btn.addEventListener('click', () => {
        const target = lenderById.get(btn.getAttribute('data-lender-org-id'));
        if (target && onSelectRef.current) {
          onSelectRef.current(target);
        }
      });
    };
    map.on('popupopen', onPopupOpen);

    return () => {
      map.off('popupopen', onPopupOpen);
      map.remove();
      mapRef.current = null;
    };
  }, [mappableLenders, userLocation, lang]);

  return (
    <div className="stack stack-gap-2">
      {mappableLenders.length === 0 && (
        <div className="alert alert-info text-sm tamil-text" role="status">
          <MapPin size={16} aria-hidden="true" />
          <span>{trText(lang, 'ui.borrower_map_no_coords')}</span>
        </div>
      )}
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: 360,
          borderRadius: 16,
          overflow: 'hidden',
          border: '1px solid var(--border)',
          background: 'var(--bg-elevated)',
        }}
        aria-label={trText(lang, 'ui.borrower_map_view')}
      />
    </div>
  );
}
