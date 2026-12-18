import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps } from '../../utils/googleMaps';
import { loadLeaflet, fallbackGeocodeAddress } from '../../utils/fallbackMap';

// Google Map with a draggable pin (primary). If Google cannot load, the
// previous Leaflet/OpenStreetMap map is shown as fallback with the same
// drag/click pin behaviour. Google code stays for when the key works.
export default function StudioLocationPicker({ latitude, longitude, address, zip, onConfirm }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const fallbackMapRef = useRef(null);
  const fallbackMarkerRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const saved = latitude !== null && latitude !== undefined && longitude !== null && longitude !== undefined;

  useEffect(() => {
    let cancelled = false;
    const center = saved ? { lat: Number(latitude), lng: Number(longitude) } : { lat: 39.5, lng: -98.35 };
    loadGoogleMaps().then((maps) => {
      if (cancelled || !containerRef.current) return;
      const map = new maps.Map(containerRef.current, { center, zoom: saved ? 17 : 4, mapTypeControl: false, streetViewControl: false });
      const marker = new maps.Marker({ map, position: center, draggable: true, title: 'Drag to set your shop location' });
      mapRef.current = map;
      markerRef.current = marker;
      map.addListener('click', (e) => { marker.setPosition(e.latLng); });
      setReady(true);
      if (!saved && address?.trim()) {
        new maps.Geocoder().geocode({ address: [address, zip].filter(Boolean).join(', ') }, (results, status) => {
          if (status === 'OK' && results?.[0]) {
            map.setCenter(results[0].geometry.location);
            map.setZoom(17);
            marker.setPosition(results[0].geometry.location);
          }
        });
      }
    }).catch(async () => {
      // Fallback: previous Leaflet/OpenStreetMap map.
      try {
        const L = await loadLeaflet();
        if (cancelled || !containerRef.current) return;
        containerRef.current.innerHTML = '';
        const map = L.map(containerRef.current).setView([center.lat, center.lng], saved ? 17 : 4);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
        const marker = L.marker([center.lat, center.lng], { draggable: true, title: 'Drag to set your shop location' }).addTo(map);
        map.on('click', (e) => marker.setLatLng(e.latlng));
        fallbackMapRef.current = map;
        fallbackMarkerRef.current = marker;
        setReady(true);
        setTimeout(() => map.invalidateSize(), 100);
        if (!saved && address?.trim()) {
          const r = await fallbackGeocodeAddress([address, zip].filter(Boolean).join(', ')).catch(() => null);
          if (r?.lat && !cancelled) { map.setView([r.lat, r.lng], 17); marker.setLatLng([r.lat, r.lng]); }
        }
      } catch {
        if (!cancelled) setMessage('Map could not load. Latitude/longitude are optional, you can continue without a pin.');
      }
    });
    return () => { cancelled = true; };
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

  const locate = () => {
    setBusy(true); setMessage('');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { moveTo(coords.latitude, coords.longitude); setBusy(false); },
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
    } catch {
      try {
        const r = await fallbackGeocodeAddress(query);
        if (!r?.lat) throw new Error('not found');
        moveTo(r.lat, r.lng);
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
