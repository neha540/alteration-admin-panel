// Google Maps loader. The browser key is never committed: it comes from
// VITE_GOOGLE_MAPS_API_KEY (.env.local, gitignored) for local builds, or
// from the backend /api/maps/config endpoint (GOOGLE_MAPS_API_KEY on the
// server) for the deployed site. Restrict the key by HTTP referrer in
// Google Cloud Console.
const isLocal = typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || (isLocal ? 'http://localhost:5000/api' : 'https://alterations-connect-backend.onrender.com/api');

let keyPromise = null;
let mapsPromise = null;

export function getGoogleMapsKey() {
  if (import.meta.env.VITE_GOOGLE_MAPS_API_KEY) return Promise.resolve(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  if (!keyPromise) {
    keyPromise = fetch(`${API_BASE_URL}/maps/config`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.apiKey || '')
      .catch(() => '');
  }
  return keyPromise;
}

export async function loadGoogleMaps() {
  if (window.__googleMapsAuthFailed) throw new Error('Google Maps auth failed: check API key referrer restrictions and enabled APIs');
  if (window.google?.maps?.places) return window.google.maps;
  if (!mapsPromise) {
    mapsPromise = (async () => {
      const key = await getGoogleMapsKey();
      if (!key) throw new Error('Google Maps key is not configured');
      await new Promise((resolve, reject) => {
        window.gm_authFailure = () => { window.__googleMapsAuthFailed = true; window.dispatchEvent(new Event('google-maps-auth-failure')); reject(new Error('Google Maps auth failed: check API key referrer restrictions and enabled APIs')); };
        const script = document.createElement('script');
        script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places&v=weekly`;
        script.async = true;
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
      });
      return window.google.maps;
    })().catch((err) => { mapsPromise = null; throw err; });
  }
  return mapsPromise;
}

// Exact reverse geocode of GPS coordinates via Google Geocoding.
export async function googleReverseGeocode(lat, lng) {
  const maps = await loadGoogleMaps();
  const geocoder = new maps.Geocoder();
  const { results } = await geocoder.geocode({ location: { lat, lng } });
  const best = results?.[0];
  if (!best) return null;
  const comp = (type) => best.address_components?.find((c) => c.types.includes(type))?.long_name || '';
  const city = comp('locality') || comp('postal_town') || comp('sublocality_level_1') || comp('administrative_area_level_2') || comp('administrative_area_level_1');
  const state = comp('administrative_area_level_1');
  const pincode = comp('postal_code');
  const area = comp('sublocality_level_1') || comp('sublocality') || comp('neighborhood') || city;
  const fullAddress = best.formatted_address || '';
  const street = [comp('street_number'), comp('route')].filter(Boolean).join(' ')
    || comp('premise') || comp('point_of_interest') || comp('neighborhood')
    || comp('sublocality_level_1') || comp('sublocality') || '';
  return {
    city, area, state, pincode, zip: pincode, road: comp('route'), street,
    address: fullAddress, fullAddress, latitude: lat, longitude: lng,
  };
}

export function parsePlace(place) {
  // Places API (New) Place: formattedAddress / addressComponents
  // (longText) / location (LatLng). Legacy PlacesService result:
  // formatted_address / address_components (long_name) / geometry.location.
  const location = place?.location || place?.geometry?.location;
  if (!location) return null;
  const lat = typeof location.lat === 'function' ? location.lat() : Number(location.lat);
  const lng = typeof location.lng === 'function' ? location.lng() : Number(location.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const components = place.addressComponents || place.address_components || [];
  const comp = (type) => {
    const found = components.find((c) => (c.types || []).includes(type));
    return found?.longText || found?.long_name || '';
  };
  const street = [comp('street_number'), comp('route')].filter(Boolean).join(' ');
  const city = comp('locality') || comp('postal_town') || comp('sublocality_level_1')
    || comp('sublocality') || comp('administrative_area_level_3')
    || comp('administrative_area_level_2') || '';
  return {
    address: place.formattedAddress || place.formatted_address || place.displayName || place.name || street,
    street,
    city,
    state: comp('administrative_area_level_1'),
    zip: comp('postal_code'),
    country: comp('country'),
    latitude: lat,
    longitude: lng,
  };
}
