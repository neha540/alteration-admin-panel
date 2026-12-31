import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Search, 
  MapPin, 
  Plus, 
  Minus, 
  Crosshair, 
  ShieldCheck, 
  CheckCircle2,
  AlertTriangle,
  Check,
  X,
  Compass,
  Filter
} from 'lucide-react';

import { adminDataService } from '../../services/adminDataService';
import { loadGoogleMaps } from '../../utils/googleMaps';
import { loadLeaflet } from '../../utils/fallbackMap';
import {
  calculateDistanceMiles,
  getCoordinatesFromPinOrText,
  PLATFORM_CENTER
} from '../../utils/locationHelper';
import { computeTerritory, sanitizeSpacingMiles, storedStudioCoordinates } from '../../utils/territory';
import { normalizeCityName } from '../../utils/cityName';

// Studio name/address are user-entered: escape before putting them into a
// Google InfoWindow / Leaflet popup HTML string.
const escapeHtml = (value) => String(value || '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const studioPopupHtml = (st) => {
  const distance = st.nearestDistanceMiles !== null && st.nearestDistanceMiles !== undefined
    && Number.isFinite(st.nearestDistanceMiles)
    ? `<p style="margin:4px 0;color:#5F7370">${st.nearestDistanceMiles.toFixed(1)} miles to nearest studio</p>`
    : '';
  return '<div style="font-family:sans-serif;font-size:12px;max-width:260px;overflow-wrap:anywhere"><strong>'
    + escapeHtml(st.name || 'Studio') + '</strong><p style="margin:4px 0;color:#5F7370">'
    + escapeHtml(st.locationDisplay || '') + '</p>'
    + (st.statusLabel ? '<p style="margin:4px 0;color:#5F7370">' + escapeHtml(st.statusLabel) + '</p>' : '')
    + distance + '</div>';
};

export default function TerritoriesView({ networkSettings }) {
  const [zipInput, setZipInput] = useState('');
  const [zipError, setZipError] = useState('');
  const [activeFilterPin, setActiveFilterPin] = useState('');
  const [zipResult, setZipResult] = useState(null);
  const [cityFilter, setCityFilter] = useState('all');
  const [liveStudios, setLiveStudios] = useState([]);
  const [liveSettings, setLiveSettings] = useState(networkSettings || null);
  const [mapError, setMapError] = useState('');
  const [selectedStudio, setSelectedStudio] = useState(null);

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const [useFallbackMap, setUseFallbackMap] = useState(false);
  const fallbackMapRef = useRef(null);
  const infoWindowRef = useRef(null);

  // Opened studio details (map popup + highlighted row) close on an
  // outside click or Escape, like every other popover in admin.
  useEffect(() => {
    if (!selectedStudio) return undefined;
    const closeDetails = () => {
      if (infoWindowRef.current) infoWindowRef.current.close();
      if (fallbackMapRef.current) fallbackMapRef.current.closePopup();
      setSelectedStudio(null);
    };
    const onPointerDown = (event) => {
      if (mapContainerRef.current && !mapContainerRef.current.contains(event.target)) {
        closeDetails();
      }
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeDetails();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedStudio]);

  // Sync settings
  useEffect(() => {
    if (networkSettings) setLiveSettings(networkSettings);
  }, [networkSettings]);

  useEffect(() => {
    const syncLocalSettings = () => {
      try {
        const cached = localStorage.getItem('alteration_network_settings') || localStorage.getItem('alteration_admin_network_settings');
        if (cached) setLiveSettings(JSON.parse(cached));
      } catch { }
    };
    syncLocalSettings();

    const handleSettingsUpdated = (e) => {
      if (e?.detail) setLiveSettings(e.detail);
    };
    window.addEventListener('admin_settings_updated', handleSettingsUpdated);
    window.addEventListener('storage', syncLocalSettings);
    return () => {
      window.removeEventListener('admin_settings_updated', handleSettingsUpdated);
      window.removeEventListener('storage', syncLocalSettings);
    };
  }, []);

  // Minimum studio spacing in miles (dynamic from settings)
  const activeSpacing = sanitizeSpacingMiles(liveSettings?.studioSpacing || networkSettings?.studioSpacing);

  // Fetch live studios
  useEffect(() => {
    adminDataService.getStudios()
      .then(data => {
        if (Array.isArray(data)) setLiveStudios(data);
      })
      .catch(() => {});
  }, []);


  // Compute resolved coordinates, distances & conflict for each studio
  const studiosWithTerritoryData = useMemo(() => {
    const rawList = Array.isArray(liveStudios) ? liveStudios : [];

    // 1. Resolve coordinates for all studios
    const withCoords = rawList.map(s => {
      // Only real recorded coordinates get a pin/distance. A studio with
      // none stays in the list as "Territory check pending" with no pin,
      // instead of a fake pin at the platform centre.
      const coords = storedStudioCoordinates(s);
      const cleanZip = s.zip || (s.address?.match(/\b\d{6}\b/) ? s.address.match(/\b\d{6}\b/)[0] : '');
      return {
        ...s,
        coords,
        resolvedZip: cleanZip,
        locationDisplay: s.address || [s.city, s.state, cleanZip].filter(Boolean).join(', ') || 'Tailoring Studio'
      };
    });

    // 2. Same shared territory verdict as Overview / review dialog.
    return withCoords.map((st) => {
      const territory = computeTerritory(st, rawList, activeSpacing);
      const hasConflict = territory.hasConflict;
      const isLive = st.status === 'Approved' && territory.verdict === 'clear';
      const statusLabel = hasConflict ? 'Conflict'
        : territory.verdict === 'pending' ? 'Territory check pending'
        : (st.status === 'Approved' ? 'Live' : (st.status || 'In review'));
      return {
        ...st,
        hasConflict,
        territoryVerdict: territory.verdict,
        nearestDistanceMiles: territory.minDistance,
        nearestStudioName: territory.nearestStudio?.name || null,
        statusLabel,
        statusColor: hasConflict
          ? 'bg-[#FBEAEA] text-[#B42318] border border-[#F3C6C6]'
          : (isLive ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80' : 'bg-amber-50 text-amber-700 border-amber-200/80')
      };
    });
  }, [liveStudios, activeSpacing]);

  // Dynamic available cities list
  const availableCities = useMemo(() => {
    const byKey = new Map();
    studiosWithTerritoryData.forEach(s => {
      const city = normalizeCityName(s.city);
      if (city && !byKey.has(city.toLowerCase())) byKey.set(city.toLowerCase(), city);
    });
    return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b));
  }, [studiosWithTerritoryData]);

  // Filter studios: by PIN code search (if entered) or city filter (if selected)
  const filteredStudios = useMemo(() => {
    let result = studiosWithTerritoryData;

    // PIN code or text search
    if (activeFilterPin.trim()) {
      const q = activeFilterPin.trim().toLowerCase();
      result = result.filter(s => 
        (s.resolvedZip && s.resolvedZip.includes(q)) ||
        (s.zip && s.zip.toLowerCase().includes(q)) ||
        (s.address && s.address.toLowerCase().includes(q)) ||
        (s.city && s.city.toLowerCase().includes(q)) ||
        (s.name && s.name.toLowerCase().includes(q))
      );
    } else if (cityFilter !== 'all') {
      result = result.filter(s => normalizeCityName(s.city).toLowerCase() === cityFilter.toLowerCase());
    }

    return result;
  }, [studiosWithTerritoryData, activeFilterPin, cityFilter]);

  // Audit of conflicts across live approved studios
  const territoryAudit = useMemo(() => {
    const conflicts = [];
    for (let i = 0; i < studiosWithTerritoryData.length; i++) {
      for (let j = i + 1; j < studiosWithTerritoryData.length; j++) {
        const s1 = studiosWithTerritoryData[i];
        const s2 = studiosWithTerritoryData[j];
        const c1 = storedStudioCoordinates(s1);
        const c2 = storedStudioCoordinates(s2);
        if (!c1 || !c2) continue;
        const dist = calculateDistanceMiles(c1.lat, c1.lng, c2.lat, c2.lng);
        if (dist !== null && dist < activeSpacing) {
          conflicts.push({
            studio1: s1.name,
            studio2: s2.name,
            distance: `${dist.toFixed(1)} miles`
          });
        }
      }
    }
    return conflicts;
  }, [studiosWithTerritoryData, activeSpacing]);

  // If the Google key is rejected after the script loads, gm_authFailure
  // fires this event: switch to the Leaflet fallback instead of leaving
  // Google's error overlay on the map.
  useEffect(() => {
    const onAuthFailure = () => setUseFallbackMap(true);
    window.addEventListener('google-maps-auth-failure', onAuthFailure);
    return () => window.removeEventListener('google-maps-auth-failure', onAuthFailure);
  }, []);

  // Google Map (primary) with a pin for every filtered studio that has
  // recorded coordinates; conflict studios get a red pin, others dark
  // green, with the territory spacing circle around each.
  useEffect(() => {
    if (useFallbackMap) return undefined;
    let cancelled = false;
    loadGoogleMaps().then((maps) => {
      if (cancelled || !mapContainerRef.current) return;
      if (!mapInstanceRef.current) {
        mapInstanceRef.current = new maps.Map(mapContainerRef.current, {
          center: { lat: PLATFORM_CENTER.lat, lng: PLATFORM_CENTER.lng },
          zoom: 10, mapTypeControl: false, streetViewControl: false,
        });
      }
      const map = mapInstanceRef.current;
      (markersLayerRef.current || []).forEach((m) => m.setMap(null));
      markersLayerRef.current = [];
      const bounds = new maps.LatLngBounds();
      const info = new maps.InfoWindow();
      infoWindowRef.current = info;
      map.addListener('click', () => { info.close(); setSelectedStudio(null); });
      let pinnedCount = 0;
      filteredStudios.forEach((st, idx) => {
        if (!st.coords) return;
        pinnedCount += 1;
        const position = { lat: st.coords.lat, lng: st.coords.lng };
        bounds.extend(position);
        const marker = new maps.Marker({
          map, position, title: st.name || 'Studio',
          label: { text: String(idx + 1), color: '#FFFFFF', fontSize: '11px', fontWeight: 'bold' },
          icon: { path: maps.SymbolPath.CIRCLE, scale: 13, fillColor: st.hasConflict ? '#DC2626' : '#0E3F48', fillOpacity: 1, strokeColor: '#FFFFFF', strokeWeight: 2 },
        });
        const circle = new maps.Circle({
          map, center: position, radius: activeSpacing * 1609.34,
          strokeColor: st.hasConflict ? '#DC2626' : '#0E3F48', strokeOpacity: 0.5, strokeWeight: 1,
          fillColor: st.hasConflict ? '#DC2626' : '#0E3F48', fillOpacity: 0.06,
        });
        marker.addListener('click', () => {
          setSelectedStudio(st);
          info.setContent(studioPopupHtml(st));
          info.open(map, marker);
        });
        markersLayerRef.current.push(marker, circle);
      });
      if (pinnedCount === 1) { map.setCenter(bounds.getCenter()); map.setZoom(14); }
      else if (pinnedCount > 1) map.fitBounds(bounds, 48);
      else if (activeFilterPin) {
        const target = getCoordinatesFromPinOrText(activeFilterPin);
        if (target && target.lat && target.lng) { map.setCenter({ lat: target.lat, lng: target.lng }); map.setZoom(12); }
      }
      setMapError('');
    }).catch(() => { if (!cancelled) setUseFallbackMap(true); });
    return () => { cancelled = true; };
  }, [useFallbackMap, filteredStudios, activeFilterPin, activeSpacing]);

  // Fallback: previous Leaflet/OpenStreetMap map, only when Google fails.
  useEffect(() => {
    if (!useFallbackMap) return;
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !mapContainerRef.current) return;
      if (fallbackMapRef.current) { fallbackMapRef.current.remove(); fallbackMapRef.current = null; }
      mapContainerRef.current.innerHTML = '';
      const map = L.map(mapContainerRef.current).setView([PLATFORM_CENTER.lat, PLATFORM_CENTER.lng], 10);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
      const bounds = [];
      filteredStudios.forEach((st) => {
        if (!st.coords) return;
        const color = st.hasConflict ? '#DC2626' : '#0E3F48';
        L.circleMarker([st.coords.lat, st.coords.lng], { radius: 11, color: '#FFFFFF', weight: 2, fillColor: color, fillOpacity: 1 })
          .addTo(map)
          .bindPopup(studioPopupHtml(st))
          .on('click', () => setSelectedStudio(st));
        L.circle([st.coords.lat, st.coords.lng], { radius: activeSpacing * 1609.34, color, weight: 1, fillColor: color, fillOpacity: 0.06 }).addTo(map);
        bounds.push([st.coords.lat, st.coords.lng]);
      });
      if (bounds.length === 1) map.setView(bounds[0], 14);
      else if (bounds.length > 1) map.fitBounds(bounds, { padding: [48, 48] });
      else if (activeFilterPin) {
        const target = getCoordinatesFromPinOrText(activeFilterPin);
        if (target?.lat && target?.lng) map.setView([target.lat, target.lng], 12);
      }
      fallbackMapRef.current = map;
      setMapError('');
      setTimeout(() => map.invalidateSize(), 100);
    }).catch(() => { if (!cancelled) setMapError('Map could not load.'); });
    return () => { cancelled = true; };
  }, [useFallbackMap, filteredStudios, activeFilterPin, activeSpacing]);

  // Handle ZIP/PIN territory check. Input is kept exactly as typed
  // (letters are never silently cleared); validation runs on check.
  const handleZipInputChange = (e) => {
    setZipInput(e.target.value);
    setZipError('');
  };

  const handleCheckZip = (e) => {
    e?.preventDefault?.();
    const clean = zipInput.trim();
    if (!/^(\d{5}|\d{6}|\d{5}-\d{4})$/.test(clean)) {
      setZipError('Enter a valid ZIP/PIN (5-digit ZIP, ZIP+4, or 6-digit PIN).');
      return;
    }
    setZipError('');

    // Set active filter to show only this pincode
    setActiveFilterPin(clean);

    // Filter matching studios from the network
    const q = clean.toLowerCase();
    const matchingStudios = studiosWithTerritoryData.filter(s => 
      (s.resolvedZip && s.resolvedZip.toLowerCase().includes(q)) ||
      (s.zip && String(s.zip).toLowerCase().includes(q)) ||
      (s.address && s.address.toLowerCase().includes(q)) ||
      (s.city && s.city.toLowerCase().includes(q)) ||
      (s.name && s.name.toLowerCase().includes(q))
    );

    if (matchingStudios.length === 0) {
      // If no studios in that pincode: show a clean message, no marker is placed
      setZipResult({
        type: 'empty',
        status: 'clear',
        title: `ZIP/PIN: ${clean}`,
        message: `No studios found registered under ZIP/PIN "${clean}". This territory currently has no existing studios.`
      });
    } else {
      // Studios found in that pincode
      const conflictCount = matchingStudios.filter(s => s.hasConflict).length;
      if (conflictCount > 0) {
        setZipResult({
          type: 'found',
          status: 'conflict',
          title: `ZIP/PIN: ${clean} (${matchingStudios.length} studio${matchingStudios.length > 1 ? 's' : ''})`,
          message: `${matchingStudios.length} studio(s) located in this ZIP/PIN. Warning: Spacing conflict detected (< ${activeSpacing} miles).`
        });
      } else {
        setZipResult({
          type: 'found',
          status: 'clear',
          title: `ZIP/PIN: ${clean} (${matchingStudios.length} studio${matchingStudios.length > 1 ? 's' : ''})`,
          message: `${matchingStudios.length} studio(s) registered in ZIP/PIN "${clean}". Meets minimum separation rules.`
        });
      }
    }
  };

  const handleClearPinFilter = () => {
    setZipInput('');
    setZipError('');
    setActiveFilterPin('');
    setZipResult(null);
    setCityFilter('all');
  };

  // Map Recenter / Zoom Controls
  const handleZoom = (delta) => {
    if (fallbackMapRef.current) { fallbackMapRef.current.setZoom(fallbackMapRef.current.getZoom() + delta); return; }
    if (!mapInstanceRef.current) return;
    mapInstanceRef.current.setZoom(mapInstanceRef.current.getZoom() + delta);
  };

  const handleRecenter = () => {
    if (fallbackMapRef.current) {
      const pts = studiosWithTerritoryData.filter((st) => st.coords).map((st) => [st.coords.lat, st.coords.lng]);
      if (pts.length) fallbackMapRef.current.fitBounds(pts, { padding: [48, 48] });
      else fallbackMapRef.current.setView([PLATFORM_CENTER.lat, PLATFORM_CENTER.lng], 10);
      return;
    }
    if (!mapInstanceRef.current || !window.google?.maps) return;
    const bounds = new window.google.maps.LatLngBounds();
    studiosWithTerritoryData.forEach((st) => { if (st.coords) bounds.extend({ lat: st.coords.lat, lng: st.coords.lng }); });
    if (!bounds.isEmpty()) mapInstanceRef.current.fitBounds(bounds, 48);
    else { mapInstanceRef.current.setCenter({ lat: PLATFORM_CENTER.lat, lng: PLATFORM_CENTER.lng }); mapInstanceRef.current.setZoom(10); }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl sm:text-[32px] font-bold text-slate-900 tracking-tight leading-tight">
          Territory planning
        </h1>
        <p className="text-[13.5px] text-slate-500 font-normal mt-1 leading-relaxed">
          Give every studio room to build a local following.
        </p>
      </div>

      {/* Main Grid: Left Local Picture (65%), Right ZIP Check & Rule (35%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        
        {/* Left Column: Interactive Google Map & Studios List */}
        <div className="lg:col-span-7 xl:col-span-8 min-w-0 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-[#1C2C2E]">
                  The local picture
                </h2>
                {activeFilterPin && (
                  <span className="bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                    <span>ZIP/PIN: {activeFilterPin}</span>
                    <button type="button" onClick={handleClearPinFilter} className="hover:text-blue-900 cursor-pointer">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeSpacing} miles minimum between publicly listed studios
              </p>
            </div>

            {/* City Dropdown Filter */}
            <div className="flex items-center gap-2">
              <select
                value={cityFilter}
                disabled={Boolean(activeFilterPin)}
                onChange={(e) => setCityFilter(e.target.value)}
                className="min-w-[130px] px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600 outline-none cursor-pointer disabled:bg-slate-50 disabled:opacity-60"
              >
                <option value="all">All cities</option>
                {availableCities.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              {activeFilterPin && (
                <button
                  type="button"
                  onClick={handleClearPinFilter}
                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition cursor-pointer flex items-center gap-1"
                >
                  <X className="w-3 h-3" />
                  <span>Show all</span>
                </button>
              )}
            </div>
          </div>

          {/* Interactive Google Map Container */}
          <div className="relative w-full h-[360px] bg-slate-100 rounded-xl border border-slate-200/80 overflow-hidden shadow-2xs">
            {/* Google Map with studio pins Container */}
            <div ref={mapContainerRef} className="w-full h-full" aria-label="Google Map with studio pins" />{mapError && <p role="alert" className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 bg-white border border-rose-200 text-rose-600 text-xs px-3 py-2 rounded-lg shadow">{mapError}</p>}

            {/* When PIN filter has no studios: show clean overlay message on map (no markers) */}
            {activeFilterPin && filteredStudios.length === 0 && (
              <div className="absolute inset-0 z-10 flex items-center justify-center p-4 pointer-events-none">
                <div className="bg-white/95 backdrop-blur-md px-5 py-4 rounded-2xl border border-slate-200/90 shadow-lg text-center max-w-xs pointer-events-auto">
                  <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-2 text-slate-500">
                    <MapPin className="w-5 h-5 text-slate-400" />
                  </div>
                  <p className="text-sm font-bold text-slate-900">
                    No studios in ZIP/PIN {activeFilterPin}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    There are no registered studios in this ZIP/PIN area.
                  </p>
                </div>
              </div>
            )}

            {/* Floating Top Controls Bar on Map */}
            <div className="absolute top-3 left-3 z-10 flex items-center gap-2 pointer-events-none">
              <span className="bg-white/95 backdrop-blur-md px-2.5 py-1 rounded-md text-[11px] font-bold text-slate-800 border border-slate-200 shadow-xs pointer-events-auto flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-600" />
                <span>
                  {activeFilterPin
                    ? `ZIP/PIN filter: ${filteredStudios.length} studios`
                    : `${filteredStudios.filter((s) => s.coords).length} pinned locations`}
                </span>
              </span>
            </div>

            {/* Floating Map Zoom Controls (Top Right) */}
            <div className="absolute top-3 right-3 z-10 flex flex-col bg-white rounded-lg border border-slate-200 shadow-md overflow-hidden">
              <button 
                type="button" 
                onClick={() => handleZoom(1)} 
                title="Zoom in"
                className="p-2 text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <div className="h-[1px] bg-slate-200" />
              <button 
                type="button" 
                onClick={() => handleZoom(-1)} 
                title="Zoom out"
                className="p-2 text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <div className="h-[1px] bg-slate-200" />
              <button 
                type="button" 
                onClick={handleRecenter} 
                title="Fit all studios"
                className="p-2 text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Bottom Map Legend */}
            <div className="absolute bottom-3 left-3 z-10 flex items-center gap-3 text-[10px] text-slate-600 bg-white/95 backdrop-blur-md px-3 py-1.5 rounded-lg border border-slate-200 shadow-xs pointer-events-auto">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
                <span className="font-medium">Approved / Clear</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 ring-2 ring-red-200"></span>
                <span className="font-medium">Conflict (&lt; {activeSpacing} mi)</span>
              </div>
            </div>
          </div>

          {/* Studios List below map */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 px-2">
              <span>Studio ({filteredStudios.length})</span>
              <span>Territory status</span>
            </div>

            <div className="divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
              {filteredStudios.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">
                  {activeFilterPin 
                    ? `No studios found registered under ZIP/PIN "${activeFilterPin}".` 
                    : 'No studios registered in the network yet.'}
                </div>
              ) : (
                filteredStudios.map((s, index) => (
                  <div 
                    key={s.id} 
                    onClick={() => {
                      setSelectedStudio(s);
                      if (!s.coords) return;
                      if (fallbackMapRef.current) {
                        fallbackMapRef.current.setView([s.coords.lat, s.coords.lng], 14);
                      } else if (mapInstanceRef.current) {
                        mapInstanceRef.current.panTo({ lat: s.coords.lat, lng: s.coords.lng });
                        mapInstanceRef.current.setZoom(14);
                      }
                    }}
                    title="Show this studio on the map"
                    className={`py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 px-2.5 rounded-xl transition cursor-pointer ${
                      selectedStudio?.id === s.id ? 'bg-blue-50/70 border border-blue-200' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className={`w-7 h-7 shrink-0 rounded-lg text-xs font-bold flex items-center justify-center ${
                        s.hasConflict ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-700'
                      }`}>
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs text-slate-900 truncate min-w-0">{s.name}</span>
                          {s.resolvedZip && (
                            <span className="bg-slate-100 text-slate-600 text-[10px] font-mono px-1.5 py-0.2 rounded font-semibold shrink-0">
                              {s.resolvedZip}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-500 block truncate max-w-full">
                          {s.locationDisplay}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {s.nearestDistanceMiles !== null && s.nearestDistanceMiles !== undefined && Number.isFinite(s.nearestDistanceMiles) && (
                        <span className="text-[10.5px] text-slate-400 hidden sm:inline font-mono">
                          {s.nearestDistanceMiles.toFixed(1)} mi away
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${s.statusColor}`}>
                        {s.statusLabel}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Check a ZIP/PIN & One clear rule */}
        <div className="lg:col-span-5 xl:col-span-4 min-w-0 space-y-5">
          {/* Card 1: Check a ZIP/PIN */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#1C2C2E]">
                Check a ZIP/PIN
              </h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                See how a proposed location fits the network.
              </p>
            </div>

            <form onSubmit={handleCheckZip} className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                  ZIP/PIN
                </label>
                <div className="relative">
                  <input
                    type="text"
                    autoComplete="postal-code"
                    maxLength={10}
                    value={zipInput}
                    onChange={handleZipInputChange}
                    placeholder="e.g. 78701 or 110001"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs placeholder:text-slate-400 pr-8"
                  />
                  {zipInput && (
                    <button
                      type="button"
                      onClick={handleClearPinFilter}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {zipError && (
                  <p role="alert" className="mt-1.5 text-[11px] font-medium text-red-600">{zipError}</p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 px-4 bg-[#0E3F48] hover:bg-[#0A333C] text-white text-xs font-semibold rounded-xl transition shadow-xs cursor-pointer flex items-center justify-center gap-2"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Check territory</span>
                </button>

                {activeFilterPin && (
                  <button
                    type="button"
                    onClick={handleClearPinFilter}
                    className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </form>

            {/* Check Result Pill */}
            {zipResult && (
              <div className={`p-3.5 rounded-xl border text-xs leading-relaxed animate-in fade-in duration-200 ${
                zipResult.type === 'empty'
                  ? 'bg-slate-50 border-slate-200 text-slate-700'
                  : (zipResult.status === 'conflict'
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800')
              }`}>
                <div className="font-bold flex items-center gap-1.5 text-xs">
                  {zipResult.type === 'empty' ? (
                    <MapPin className="w-4 h-4 text-slate-500" />
                  ) : zipResult.status === 'conflict' ? (
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                  ) : (
                    <Check className="w-4 h-4 text-emerald-600" />
                  )}
                  <span className="min-w-0 wrap-anywhere">{zipResult.title}</span>
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed min-w-0 wrap-anywhere">{zipResult.message}</p>
              </div>
            )}

            <p className="text-[11.5px] text-slate-500 leading-relaxed pt-0.5">
              ZIP/PIN checks use the location coordinates recorded for each studio. A studio’s exact address must be verified before launch.
            </p>
          </div>

          {/* Card 2: One clear rule (Dynamic Minimum Spacing) */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-2xs">
            <div className="w-9 h-9 rounded-xl bg-slate-100/80 border border-slate-200/70 text-[#5F7370] flex items-center justify-center mb-4">
              <ShieldCheck className="w-4 h-4 stroke-[1.8]" />
            </div>

            <span className="text-[11.5px] font-semibold text-slate-600 block">
              One clear rule
            </span>

            <h3 className="text-[28px] leading-tight font-semibold text-[#0E3F48] mt-1">
              {activeSpacing} miles
            </h3>

            <p className="text-xs text-slate-500 mt-2.5 leading-relaxed">
              Approval checks the studio against existing live locations. A payment or pilot waiver never bypasses territory review.
            </p>
          </div>
        </div>

      </div>

      {/* Bottom Live Territory Audit Card (Dynamically computed from actual distances) */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-2xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Live territory audit
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Computed from the coordinates of currently listed studios.
            </p>
          </div>

          <span className={`px-2.5 py-1 rounded-md text-xs font-bold border ${
            territoryAudit.length === 0
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-red-50 text-red-700 border-red-200'
          }`}>
            {territoryAudit.length === 0
              ? (studiosWithTerritoryData.length === 0
                ? 'No territory conflicts — no studios to check yet'
                : `No territory conflicts (${studiosWithTerritoryData.length} ${studiosWithTerritoryData.length === 1 ? 'studio' : 'studios'} checked)`)
              : `${territoryAudit.length} territory conflict${territoryAudit.length === 1 ? '' : 's'} detected`}
          </span>
        </div>

        {territoryAudit.length === 0 ? (
          <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200/70 flex items-center gap-3 text-xs text-emerald-800">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 stroke-[2.2]" />
            <span className="font-medium">
              All live studios satisfy the {activeSpacing || 5}-mile separation requirement.
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="p-4 rounded-xl bg-red-50/60 border border-red-200/70 flex items-start gap-3 text-xs text-red-800">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 stroke-[2.2] mt-0.5" />
              <div>
                <p className="font-bold">Territory separation violations detected:</p>
                <ul className="mt-1.5 space-y-1 list-disc pl-4 text-[11.5px]">
                  {territoryAudit.map((c, i) => (
                    <li key={i} className="min-w-0 wrap-anywhere">
                      <strong>{c.studio1}</strong> and <strong>{c.studio2}</strong> are only <strong>{c.distance}</strong> apart (violates {activeSpacing}-mile spacing rule).
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
