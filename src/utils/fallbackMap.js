// Fallback map/geocoding (the previous Leaflet + OpenStreetMap setup).
// Google Maps code stays primary everywhere; this is used ONLY when Google
// fails to load or its Geocoding/Places call is rejected (e.g. API key
// referrer restriction), so location and maps keep working meanwhile.
let leafletPromise = null;

export function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (!leafletPromise) {
    leafletPromise = new Promise((resolve, reject) => {
      if (!document.getElementById('leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css';
        link.rel = 'stylesheet';
        link.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
        document.head.appendChild(link);
      }
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
      script.onload = () => resolve(window.L);
      script.onerror = reject;
      document.body.appendChild(script);
    }).catch((err) => { leafletPromise = null; throw err; });
  }
  return leafletPromise;
}

async function fetchJson(url, ms = 5000) {
  const res = await fetch(url, { headers: { Accept: 'application/json', 'Accept-Language': 'en' }, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`Fallback API ${res.status}`);
  return res.json();
}

function fromNominatim(item) {
  const a = item?.address || {};
  const city = a.city || a.town || a.village || a.county || a.state_district || a.state || '';
  const area = a.suburb || a.neighbourhood || a.city_district || a.hamlet || '';
  return {
    lat: Number(item.lat), lng: Number(item.lon),
    city, area, state: a.state || '', pincode: a.postcode || '',
    road: a.road || '', street: [a.house_number, a.road].filter(Boolean).join(' '),
    fullAddress: item.display_name || '',
    displayName: item.display_name || '',
  };
}

// Reverse geocode GPS lat/lng via OpenStreetMap, then BigDataCloud.
export async function fallbackReverseGeocode(lat, lng) {
  try {
    const data = await fetchJson(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1`);
    if (data?.address) return fromNominatim({ ...data, lat, lon: lng });
  } catch { /* try next */ }
  const d = await fetchJson(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`);
  const city = d.city || d.locality || d.principalSubdivision || '';
  if (!city) return null;
  return {
    lat, lng, city, area: d.locality && d.locality !== city ? d.locality : '',
    state: d.principalSubdivision || '', pincode: d.postcode || '', road: '', street: '',
    fullAddress: [d.locality, city, d.principalSubdivision, d.postcode].filter(Boolean).join(', '),
    displayName: city,
  };
}

// Forward geocode address/PIN via OpenStreetMap, then Photon.
export async function fallbackGeocodeAddress(query) {
  const clean = String(query || '').trim();
  if (!clean) return null;
  try {
    const data = await fetchJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(clean)}&limit=1&addressdetails=1`);
    if (data?.[0]?.lat) return fromNominatim(data[0]);
  } catch { /* try next */ }
  const photon = await fetchJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}&limit=1`);
  const f = photon?.features?.[0];
  if (!f?.geometry?.coordinates) return null;
  const [lng, lat] = f.geometry.coordinates;
  const p = f.properties || {};
  return {
    lat: Number(lat), lng: Number(lng), city: p.city || p.county || p.state || '',
    area: p.district || '', state: p.state || '', pincode: p.postcode || '', road: p.street || '',
    fullAddress: [p.name, p.street, p.city, p.state, p.postcode, p.country].filter(Boolean).join(', '),
    displayName: [p.name, p.city, p.state, p.country].filter(Boolean).join(', ') || clean,
  };
}

// Address suggestions while typing (fallback only when Google Places
// fails, e.g. key/billing/API not enabled). Photon first: it is built for
// type-ahead and answers far faster than Nominatim, whose usage policy
// (max 1 request/second) made suggestions feel slow. No country
// restriction either way, so Indian and US addresses both suggest.
export async function fallbackAddressSuggestions(query) {
  const clean = String(query || '').trim();
  if (clean.length < 2) return [];
  try {
    const photon = await fetchJson(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}&limit=6&lang=en`, 4000);
    const seen = new Set();
    const results = (photon?.features || []).map((f) => {
      const [lng, lat] = f.geometry?.coordinates || [];
      const props = f.properties || {};
      const street = [props.housenumber, props.street].filter(Boolean).join(' ');
      const city = props.city || props.county || props.state || '';
      const address = [props.name, street, props.district, city, props.state, props.postcode, props.country]
        .filter(Boolean).join(', ');
      return {
        address, street, city, state: props.state || '', zip: props.postcode || '',
        country: props.country || '', latitude: Number(lat), longitude: Number(lng),
      };
    }).filter((r) => {
      if (!r.address || !Number.isFinite(r.latitude) || seen.has(r.address)) return false;
      seen.add(r.address);
      return true;
    });
    if (results.length) return results.slice(0, 5);
  } catch { /* fall through to Nominatim */ }
  const data = await fetchJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(clean)}&limit=5&addressdetails=1`);
  return (Array.isArray(data) ? data : []).map((item) => {
    const r = fromNominatim(item);
    return { address: r.fullAddress, street: r.road, city: r.city, state: r.state, zip: r.pincode, latitude: r.lat, longitude: r.lng };
  });
}
