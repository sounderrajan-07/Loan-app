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

function parseCoord(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num === 0) return null;
  return num;
}

function getLenderCoords(lender) {
  if (!lender) return null;
  const lat = parseCoord(lender.latitude ?? lender.lat);
  const lng = parseCoord(lender.longitude ?? lender.lng);
  if (lat === null || lng === null) return null;
  return { lat, lng };
}

function createLenderPinIcon() {
  return L.divIcon({
    className: 'fp-lender-map-pin',
    html: `<div style="width:28px;height:36px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.28));">
      <svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M14 1C6.82 1 1 6.82 1 14c0 9.15 11.4 20.1 12.22 20.88a1.12 1.12 0 0 0 1.56 0C15.6 34.1 27 23.15 27 14 27 6.82 21.18 1 14 1Z" fill="#004fcb" stroke="#ffffff" stroke-width="2"/>
        <circle cx="14" cy="14" r="5" fill="#ffffff"/>
      </svg>
    </div>`,
    iconSize: [28, 36],
    iconAnchor: [14, 35],
    popupAnchor: [0, -32],
  });
}

function createUserLocationIcon() {
  return L.divIcon({
    className: 'fp-user-map-pin',
    html: '<div style="width:16px;height:16px;border-radius:9999px;background:#059669;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.3);"></div>',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -10],
  });
}

export default function LenderMapView({ lenders = [], userLocation = null, onSelectRequest, lang = 'en' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const onSelectRef = useRef(onSelectRequest);
  onSelectRef.current = onSelectRequest;

  const mappableLenders = useMemo(
    () =>
      (lenders || [])
        .map((l) => {
          const coords = getLenderCoords(l);
          return coords ? { lender: l, lat: coords.lat, lng: coords.lng } : null;
        })
        .filter(Boolean),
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
    const lenderPinIcon = createLenderPinIcon();

    for (const { lender, lat, lng } of mappableLenders) {
      lenderById.set(String(lender.organization_id), lender);
      boundsPoints.push([lat, lng]);

      const marker = L.marker([lat, lng], { icon: lenderPinIcon }).addTo(map);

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

    const uLat = parseCoord(userLocation?.lat ?? userLocation?.latitude);
    const uLng = parseCoord(userLocation?.lng ?? userLocation?.longitude);
    if (uLat !== null && uLng !== null) {
      boundsPoints.push([uLat, uLng]);
      L.marker([uLat, uLng], { icon: createUserLocationIcon() })
        .addTo(map)
        .bindPopup(escapeHtml(trText(lang, 'ui.borrower_your_location')));
    }

    const fitMapToPins = () => {
      map.invalidateSize();
      if (boundsPoints.length > 1) {
        const bounds = L.latLngBounds(boundsPoints);
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
        }
      } else if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 13);
      }
    };

    fitMapToPins();
    const resizeTimer = window.setTimeout(fitMapToPins, 150);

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
      window.clearTimeout(resizeTimer);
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
          height: '360px',
          position: 'relative',
          zIndex: 0,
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
