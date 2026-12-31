import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps, googleReverseGeocode } from '../../utils/googleMaps';
import { loadLeaflet, fallbackGeocodeAddress, fallbackReverseGeocode } from '../../utils/fallbackMap';

// Google Map with a draggable pin (primary). If Google cannot load, or its
// key is rejected after load (gm_authFailure), the previous
// Leaflet/OpenStreetMap map is shown as fallback with the same drag/click
// pin behaviour. Google code stays primary for when the key works.
//
// onConfirm({ lat, lng }) fires on "Confirm shop pin".
// onLocationChange(patch) (optional) fires as the pin moves:
//  - drag/click/Find address: { latitude, longitude } only, so a typed
//    address is never overwritten by a neighbouring building's address.
//  - Use current location: reverse-geocoded
//    { latitude, longitude, address, city, state, zip } so the form fills.
export default function StudioLocationPicker({ latitude, longitude, address, zip, onConfirm, onLocationChange }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const fallbackMapRef = useRef(null);
  const fallbackMarkerRef = useRef(null);
  const changeRef = useRef(onLocationChange);
  changeRef.current = onLocationChange;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const latNum = Number(latitude);
  const lngNum = Number(longitude);
  const saved = latitude !== null && latitude !== undefined && latitude !== ''
    && longitude !== null && longitude !== undefined && longitude !== ''
    && Number.isFinite(latNum) && Number.isFinite(lngNum)
    && Math.abs(latNum) <= 90 && Math.abs(lngNum) <= 180
    && (latNum !== 0 || lngNum !== 0);

  useEffect(() => {
    let cancelled = false;
    const center = saved ? { lat: latNum, lng: lngNum } : { lat: 39.5, lng: -98.35 };
    const emitPin = (lat, lng) => changeRef.current?.({ latitude: lat, longitude: lng });

    const initFallback = async () => {
      try {
        const L = await loadLeaflet();
        if (cancelled || !containerRef.current || fallbackMapRef.current) return;
        // Keep the pin where Google had it if auth failed after load.
        const pos = markerRef.current?.getPosition();
        const start = pos ? { lat: pos.lat(), lng: pos.lng() } : center;
        mapRef.current = null;
        markerRef.current = null;
        containerRef.current.innerHTML = '';
        const map = L.map(containerRef.current).setView([start.lat, start.lng], saved || pos ? 17 : 4);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
        const marker = L.marker([start.lat, start.lng], { draggable: true, title: 'Drag to set your shop location' }).addTo(map);
        marker.on('dragend', () => { const ll = marker.getLatLng(); emitPin(ll.lat, ll.lng); });
        map.on('click', (e) => { marker.setLatLng(e.latlng); emitPin(e.latlng.lat, e.latlng.lng); });
        fallbackMapRef.current = map;
        fallbackMarkerRef.current = marker;
        setReady(true);
        setTimeout(() => map.invalidateSize(), 100);
        if (!saved && !pos && address?.trim()) {
          const r = await fallbackGeocodeAddress([address, zip].filter(Boolean).join(', ')).catch(() => null);
          if (r?.lat && !cancelled) { map.setView([r.lat, r.lng], 17); marker.setLatLng([r.lat, r.lng]); emitPin(r.lat, r.lng); }
        }
      } catch {
        if (!cancelled) setMessage('Map could not load. Latitude/longitude are optional, you can continue without a pin.');
      }
    };

    const onAuthFailure = () => { if (!cancelled) initFallback(); };
    window.addEventListener('google-maps-auth-failure', onAuthFailure);

    loadGoogleMaps().then((maps) => {
      if (cancelled || !containerRef.current || fallbackMapRef.current) return;
      const map = new maps.Map(containerRef.current, { center, zoom: saved ? 17 : 4, mapTypeControl: false, streetViewControl: false });
      const marker = new maps.Marker({ map, position: center, draggable: true, title: 'Drag to set your shop location' });
      mapRef.current = map;
      markerRef.current = marker;
      marker.addListener('dragend', () => { const p = marker.getPosition(); if (p) emitPin(p.lat(), p.lng()); });
      map.addListener('click', (e) => { marker.setPosition(e.latLng); emitPin(e.latLng.lat(), e.latLng.lng()); });
      setReady(true);
      if (!saved && address?.trim()) {
        new maps.Geocoder().geocode({ address: [address, zip].filter(Boolean).join(', ') }, (results, status) => {
          if (status === 'OK' && results?.[0]) {
            const loc = results[0].geometry.location;
            map.setCenter(loc);
            map.setZoom(17);
            marker.setPosition(loc);
            emitPin(loc.lat(), loc.lng());
          }
        });
      }
    }).catch(() => { if (!cancelled) initFallback(); });

    return () => {
      cancelled = true;
      window.removeEventListener('google-maps-auth-failure', onAuthFailure);
      if (fallbackMapRef.current) { fallbackMapRef.current.remove(); fallbackMapRef.current = null; fallbackMarkerRef.current = null; }
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const moveTo = (lat, lng) => {
    if (mapRef.current && markerRef.current) {
      mapRef.current.setCenter({ lat, lng });
      mapRef.current.setZoom(18);
      markerRef.current.setPosition({ lat, lng });
    } else if (fallbackMapRef.current && fallbackMarkerRef.current) {
      fallbackMapRef.current.setView([lat, lng], 18);
      fallbackMarkerRef.current.setLatLng([lat, lng]);
    }
  };

  // Reverse geocode GPS coordinates: Google primary, OpenStreetMap fallback.
  const reverseFill = async (lat, lng) => {
    let r = null;
    try { r = await googleReverseGeocode(lat, lng); } catch { r = null; }
    if (!r?.fullAddress) {
      try { r = await fallbackReverseGeocode(lat, lng); } catch { r = null; }
    }
    if (r && (r.fullAddress || r.city)) {
      changeRef.current?.({
        latitude: lat,
        longitude: lng,
        ...(r.fullAddress ? { address: r.fullAddress } : {}),
        ...(r.city ? { city: r.city } : {}),
        ...(r.state ? { state: r.state } : {}),
        ...((r.zip || r.pincode) ? { zip: r.zip || r.pincode } : {}),
      });
      return true;
    }
    changeRef.current?.({ latitude: lat, longitude: lng });
    return false;
  };

  const locate = () => {
    if (!navigator.geolocation) {
      setMessage('Current location is unavailable in this browser. Drag the pin manually.');
      return;
    }
    setBusy(true); setMessage('');
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        moveTo(coords.latitude, coords.longitude);
        const filled = await reverseFill(coords.latitude, coords.longitude);
        setMessage(filled
          ? 'Current location set. Check the filled address, then confirm the pin.'
          : 'Pin set to your current location. Address could not be filled automatically.');
        setBusy(false);
      },
      () => { setMessage('Current location is unavailable. Allow browser location access or drag the pin manually.'); setBusy(false); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  };

  const findAddress = async () => {
    setBusy(true); setMessage('');
    const query = [address, zip].filter(Boolean).join(', ');
    try {
      const maps = await loadGoogleMaps();
      const { results } = await new maps.Geocoder().geocode({ address: query });
      const loc = results?.[0]?.geometry?.location;
      if (!loc) throw new Error('not found');
      moveTo(loc.lat(), loc.lng());
      changeRef.current?.({ latitude: loc.lat(), longitude: loc.lng() });
    } catch {
      try {
        const r = await fallbackGeocodeAddress(query);
        if (!r?.lat) throw new Error('not found');
        moveTo(r.lat, r.lng);
        changeRef.current?.({ latitude: r.lat, longitude: r.lng });
      } catch { setMessage('Address could not be found. Drag the pin manually or use current location.'); }
    }
    setBusy(false);
  };

  const confirm = () => {
    const pos = markerRef.current?.getPosition();
    if (pos) { onConfirm({ lat: pos.lat(), lng: pos.lng() }); return; }
    const ll = fallbackMarkerRef.current?.getLatLng();
    if (ll) onConfirm({ lat: ll.lat, lng: ll.lng });
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-600">Drag the pin to your shop entrance, or click on the map to move it. This is optional.</p>
      <div ref={containerRef} className="h-64 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100" aria-label="Shop location map" />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={locate} disabled={busy || !ready} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">Use current location</button>
        <button type="button" onClick={findAddress} disabled={busy || !ready || !address?.trim()} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">Find address on map</button>
        <button type="button" disabled={busy || !ready} onClick={confirm} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Confirm shop pin</button>
      </div>
      {(busy || message) && <p role="status" className="text-xs text-slate-600">{busy ? 'Finding location...' : message}</p>}
    </div>
  );
}
