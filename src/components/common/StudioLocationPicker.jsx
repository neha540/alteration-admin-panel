import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps, googleReverseGeocode } from '../../utils/googleMaps';
import { loadLeaflet, fallbackGeocodeAddress, fallbackReverseGeocode } from '../../utils/fallbackMap';

// Shop-location map: the pin is ALWAYS draggable (Google primary,
// Leaflet/OpenStreetMap fallback if Google cannot load or its key is
// rejected). There is no optional/hide toggle: the parent always renders
// this picker and submit requires coordinates.
//
// Behaviour:
// - Saved coordinates: map opens centred on them; nothing is overwritten.
// - Address but no coordinates: the address is geocoded and the pin placed
//   there (coordinates only, the typed address is the source of truth).
// - No address and no coordinates (fresh register / empty edit): the
//   browser's current location centres the map, drops the pin there and
//   reverse-geocodes street address + city/state/ZIP into the form. If
//   location is denied/unavailable, a draggable pin stays on the default
//   centre with a hint, and no coordinates are set until the pin is moved.
// - Dragging/clicking the pin, or "Use current location", updates
//   latitude/longitude AND reverse-geocodes the address fields. Manual
//   edits are never overwritten by a re-render: reverse geocoding runs
//   only on those pin events, and a field the user edits while a reverse
//   lookup is still in flight is left alone.
const DEFAULT_CENTER = { lat: 39.5, lng: -98.35 };

function validCoords(lat, lng) {
  if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') return false;
  const la = Number(lat);
  const ln = Number(lng);
  return Number.isFinite(la) && Number.isFinite(ln)
    && Math.abs(la) <= 90 && Math.abs(ln) <= 180 && (la !== 0 || ln !== 0);
}

export default function StudioLocationPicker({ latitude, longitude, address, zip, city, state, onLocationChange }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const fallbackMapRef = useRef(null);
  const fallbackMarkerRef = useRef(null);
  const changeRef = useRef(onLocationChange);
  changeRef.current = onLocationChange;
  // Latest form values, for the manual-edit guard in reverseFill.
  const propsRef = useRef({ address, zip, city, state, latitude, longitude });
  propsRef.current = { address, zip, city, state, latitude, longitude };
  const desiredRef = useRef(null); // { lat, lng, zoom } to apply when a map is ready
  const reverseSeqRef = useRef(0);
  const initialLocateRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const saved = validCoords(latitude, longitude);

  const moveTo = (lat, lng, zoom = 17) => {
    desiredRef.current = { lat, lng, zoom };
    if (mapRef.current && markerRef.current) {
      mapRef.current.setCenter({ lat, lng });
      mapRef.current.setZoom(zoom);
      markerRef.current.setPosition({ lat, lng });
    } else if (fallbackMapRef.current && fallbackMarkerRef.current) {
      fallbackMapRef.current.setView([lat, lng], zoom);
      fallbackMarkerRef.current.setLatLng([lat, lng]);
    }
  };

  // Reverse geocode a pin position into the form. Google primary,
  // OpenStreetMap fallback. Only fields unchanged since the pin event
  // (snapshot) are filled, so a manual edit made while the lookup was in
  // flight is never clobbered.
  const reverseFill = async (lat, lng, snapshot) => {
    const seq = ++reverseSeqRef.current;
    changeRef.current?.({ latitude: lat, longitude: lng });
    let r = null;
    try { r = await googleReverseGeocode(lat, lng); } catch { r = null; }
    if (!r?.fullAddress && !r?.street) {
      try { r = await fallbackReverseGeocode(lat, lng); } catch { r = null; }
    }
    if (seq !== reverseSeqRef.current) return false; // a newer pin move won
    if (!r || (!r.fullAddress && !r.street && !r.city)) return false;
    const street = r.street
      ? (r.area && r.area !== r.city && !r.street.includes(r.area) ? `${r.street}, ${r.area}` : r.street)
      : (r.fullAddress || '');
    const now = propsRef.current;
    const patch = { latitude: lat, longitude: lng };
    if (street && now.address === snapshot.address) patch.address = street;
    if (r.city && now.city === snapshot.city) patch.city = r.city;
    if (r.state && now.state === snapshot.state) patch.state = r.state;
    const pinZip = r.zip || r.pincode;
    if (pinZip && now.zip === snapshot.zip) patch.zip = String(pinZip);
    changeRef.current?.(patch);
    return Boolean(patch.address || patch.city);
  };

  // Pin set by drag/click/current-location: coords + reverse-geocoded fields.
  const pinMoved = async (lat, lng, doneMessage) => {
    const snapshot = { ...propsRef.current };
    setBusy(true);
    const filled = await reverseFill(lat, lng, snapshot);
    setBusy(false);
    setMessage(filled
      ? (doneMessage || 'Pin set. Address filled from the pin - check it, or drag the pin to adjust.')
      : 'Pin set. Address could not be filled automatically - please type it above.');
  };

  const locate = (manual) => {
    if (!navigator.geolocation) {
      setMessage('Current location is unavailable in this browser. Drag the pin to your shop location.');
      return;
    }
    setBusy(true);
    setMessage('Finding your current location...');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // The automatic first-open lookup must not override anything the
        // user typed/selected while the browser prompt was open.
        if (!manual && (propsRef.current.address?.trim()
          || validCoords(propsRef.current.latitude, propsRef.current.longitude))) {
          setBusy(false);
          setMessage('');
          return;
        }
        moveTo(coords.latitude, coords.longitude, 17);
        pinMoved(coords.latitude, coords.longitude,
          'Current location set on the map. Drag the pin to your exact shop entrance if needed.');
      },
      () => {
        setBusy(false);
        setMessage('Current location is unavailable. Allow browser location access, or drag the pin to your shop location on the map.');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  };
  const locateRef = useRef(locate);
  locateRef.current = locate;

  useEffect(() => {
    let cancelled = false;
    const startSaved = validCoords(propsRef.current.latitude, propsRef.current.longitude);
    const startAddress = propsRef.current.address?.trim();
    const center = startSaved
      ? { lat: Number(propsRef.current.latitude), lng: Number(propsRef.current.longitude) }
      : DEFAULT_CENTER;
    if (!desiredRef.current) {
      desiredRef.current = { ...center, zoom: startSaved ? 17 : 4 };
    }

    const onPin = (lat, lng) => { desiredRef.current = { lat, lng, zoom: 17 }; pinMoved(lat, lng); };

    const initFallback = async () => {
      try {
        const L = await loadLeaflet();
        if (cancelled || !containerRef.current || fallbackMapRef.current) return;
        const pos = markerRef.current?.getPosition();
        const start = pos
          ? { lat: pos.lat(), lng: pos.lng(), zoom: 17 }
          : (desiredRef.current || { ...center, zoom: startSaved ? 17 : 4 });
        mapRef.current = null;
        markerRef.current = null;
        containerRef.current.innerHTML = '';
        const map = L.map(containerRef.current).setView([start.lat, start.lng], start.zoom);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
        const marker = L.marker([start.lat, start.lng], { draggable: true, title: 'Drag to set your shop location' }).addTo(map);
        marker.on('dragend', () => { const ll = marker.getLatLng(); onPin(ll.lat, ll.lng); });
        map.on('click', (e) => { marker.setLatLng(e.latlng); onPin(e.latlng.lat, e.latlng.lng); });
        fallbackMapRef.current = map;
        fallbackMarkerRef.current = marker;
        setReady(true);
        setTimeout(() => map.invalidateSize(), 100);
        if (!startSaved && !pos && startAddress && !validCoords(propsRef.current.latitude, propsRef.current.longitude)) {
          const r = await fallbackGeocodeAddress([startAddress, propsRef.current.zip].filter(Boolean).join(', ')).catch(() => null);
          if (r?.lat && !cancelled && !validCoords(propsRef.current.latitude, propsRef.current.longitude)) {
            map.setView([r.lat, r.lng], 17);
            marker.setLatLng([r.lat, r.lng]);
            desiredRef.current = { lat: r.lat, lng: r.lng, zoom: 17 };
            changeRef.current?.({ latitude: r.lat, longitude: r.lng });
          }
        }
      } catch {
        if (!cancelled) setMessage('Map could not load. Enter latitude and longitude below, or reload and drag the pin.');
      }
    };

    const onAuthFailure = () => { if (!cancelled) initFallback(); };
    window.addEventListener('google-maps-auth-failure', onAuthFailure);

    loadGoogleMaps().then((maps) => {
      if (cancelled || !containerRef.current || fallbackMapRef.current) return;
      const start = desiredRef.current || { ...center, zoom: startSaved ? 17 : 4 };
      const map = new maps.Map(containerRef.current, {
        center: { lat: start.lat, lng: start.lng }, zoom: start.zoom,
        mapTypeControl: false, streetViewControl: false,
      });
      const marker = new maps.Marker({
        map, position: { lat: start.lat, lng: start.lng },
        draggable: true, title: 'Drag to set your shop location',
      });
      mapRef.current = map;
      markerRef.current = marker;
      marker.addListener('dragend', () => { const p = marker.getPosition(); if (p) onPin(p.lat(), p.lng()); });
      map.addListener('click', (e) => { marker.setPosition(e.latLng); onPin(e.latLng.lat(), e.latLng.lng()); });
      setReady(true);
      if (!startSaved && startAddress && !validCoords(propsRef.current.latitude, propsRef.current.longitude)) {
        new maps.Geocoder().geocode(
          { address: [startAddress, propsRef.current.zip].filter(Boolean).join(', ') },
          (results, status) => {
            if (cancelled || validCoords(propsRef.current.latitude, propsRef.current.longitude)) return;
            if (status === 'OK' && results?.[0]) {
              const loc = results[0].geometry.location;
              map.setCenter(loc);
              map.setZoom(17);
              marker.setPosition(loc);
              desiredRef.current = { lat: loc.lat(), lng: loc.lng(), zoom: 17 };
              changeRef.current?.({ latitude: loc.lat(), longitude: loc.lng() });
            }
          },
        );
      }
    }).catch(() => { if (!cancelled) initFallback(); });

    // Fresh form with nothing entered: show the current location on the
    // map straight away (pin + reverse-geocoded address). Runs once.
    if (!startSaved && !startAddress && !initialLocateRef.current) {
      initialLocateRef.current = true;
      locateRef.current(false);
    }

    return () => {
      cancelled = true;
      window.removeEventListener('google-maps-auth-failure', onAuthFailure);
      if (fallbackMapRef.current) { fallbackMapRef.current.remove(); fallbackMapRef.current = null; fallbackMarkerRef.current = null; }
      mapRef.current = null;
      markerRef.current = null;
    };
    // Mount-only: pin/address updates flow through event handlers and the
    // coordinate-sync effect below, never by re-initialising the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the pin in sync when coordinates change outside the map
  // (Places autocomplete selection, manual latitude/longitude entry).
  // Dragging emits the same coordinates back, so that is a no-op here.
  useEffect(() => {
    if (!validCoords(latitude, longitude)) return;
    const lat = Number(latitude);
    const lng = Number(longitude);
    const pos = markerRef.current?.getPosition();
    const ll = fallbackMarkerRef.current?.getLatLng();
    const cur = pos ? { lat: pos.lat(), lng: pos.lng() } : (ll ? { lat: ll.lat, lng: ll.lng } : null);
    if (cur && Math.abs(cur.lat - lat) < 1e-9 && Math.abs(cur.lng - lng) < 1e-9) return;
    moveTo(lat, lng, 17);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latitude, longitude, ready]);

  const findAddress = async () => {
    setBusy(true);
    setMessage('');
    const query = [address, zip].filter(Boolean).join(', ');
    try {
      const maps = await loadGoogleMaps();
      const { results } = await new maps.Geocoder().geocode({ address: query });
      const loc = results?.[0]?.geometry?.location;
      if (!loc) throw new Error('not found');
      moveTo(loc.lat(), loc.lng(), 17);
      changeRef.current?.({ latitude: loc.lat(), longitude: loc.lng() });
      setMessage('Pin placed at the address. Drag it to the exact shop entrance if needed.');
    } catch {
      try {
        const r = await fallbackGeocodeAddress(query);
        if (!r?.lat) throw new Error('not found');
        moveTo(r.lat, r.lng, 17);
        changeRef.current?.({ latitude: r.lat, longitude: r.lng });
        setMessage('Pin placed at the address. Drag it to the exact shop entrance if needed.');
      } catch {
        setMessage('Address could not be found. Drag the pin manually or use current location.');
      }
    }
    setBusy(false);
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-600">
        Drag the pin to your exact shop location (or click on the map to move it).
        The street address, city, state and ZIP fill in automatically from the pin.
      </p>
      <div ref={containerRef} className="h-64 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100" aria-label="Shop location map" />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => locate(true)} disabled={busy} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">Use current location</button>
        <button type="button" onClick={findAddress} disabled={busy || !ready || !address?.trim()} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">Find address on map</button>
      </div>
      {(busy || message) && <p role="status" className="text-xs text-slate-600">{busy && !message ? 'Finding location...' : message}</p>}
      {!saved && !busy && (
        <p className="text-xs font-medium text-amber-700">
          Shop pin is required: drag the pin, click the map, use current location, or select an address suggestion.
        </p>
      )}
    </div>
  );
}
