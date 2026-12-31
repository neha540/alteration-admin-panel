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
  Filter,
  Maximize2,
  Minimize2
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


// Group nearby studios into one small count bubble at low zoom so 800+
// pins stay readable. Clustering is by on-screen distance (Web Mercator
// pixels at the current zoom), so bubbles split apart as you zoom in and
// every studio is its own small dot from zoom 15. The selected studio is
// always pulled out as a single pin so it stays visible at any zoom.
// A bubble's label is ONLY how many studios it contains.
const CLUSTER_RADIUS_PX = 60;
const SINGLE_PIN_ZOOM = 15;

const projectToPixels = (lat, lng, zoom) => {
  const worldSize = 256 * Math.pow(2, zoom);
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * worldSize,
    y: (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldSize,
  };
};

const clusterStudios = (pinnedStudios, zoom, selectedId) => {
  const makeCluster = (studios) => ({
    id: studios.map((st) => st.id).join('-'),
    studios,
    count: studios.length,
    lat: studios.reduce((sum, st) => sum + st.coords.lat, 0) / studios.length,
    lng: studios.reduce((sum, st) => sum + st.coords.lng, 0) / studios.length,
    hasConflict: studios.some((st) => st.hasConflict),
  });
  const selected = pinnedStudios.filter((st) => selectedId && st.id === selectedId);
  const rest = pinnedStudios.filter((st) => !(selectedId && st.id === selectedId));
  const clusters = selected.map((st) => makeCluster([st]));
  if (zoom >= SINGLE_PIN_ZOOM) {
    return clusters.concat(rest.map((st) => makeCluster([st])));
  }
  const points = rest.map((st) => ({ st, ...projectToPixels(st.coords.lat, st.coords.lng, zoom) }));
  const used = new Array(points.length).fill(false);
  for (let i = 0; i < points.length; i += 1) {
    if (used[i]) continue;
    used[i] = true;
    const group = [points[i].st];
    for (let j = i + 1; j < points.length; j += 1) {
      if (used[j]) continue;
      const dx = points[j].x - points[i].x;
      const dy = points[j].y - points[i].y;
      if (dx * dx + dy * dy <= CLUSTER_RADIUS_PX * CLUSTER_RADIUS_PX) {
        used[j] = true;
        group.push(points[j].st);
      }
    }
    clusters.push(makeCluster(group));
  }
  return clusters;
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
  // Default view: All cities, clustered by area (see clusterStudios).
  const [mapZoom, setMapZoom] = useState(5);
  // Spacing/conflict circles are hidden by default: they show for the
  // selected or hovered studio, or for every conflict when toggled on.
  const [showConflictCircles, setShowConflictCircles] = useState(false);
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  const mapContainerRef = useRef(null);
  const mapWrapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const hoverCircleRef = useRef(null);
  const popupOpenRef = useRef(false);
  // Only refit the view when the shown set changes (city/ZIP/data), never
  // on zoom, selection or circle-toggle re-renders.
  const lastFitKeyRef = useRef('');
  const [useFallbackMap, setUseFallbackMap] = useState(false);
  const fallbackMapRef = useRef(null);
  const fallbackLayerRef = useRef(null);
  const infoWindowRef = useRef(null);

  // Opened studio details (map popup + highlighted row) close on an
  // outside click or Escape, like every other popover in admin.
  useEffect(() => {
    if (!selectedStudio) return undefined;
    const closeDetails = () => {
      popupOpenRef.current = false;
      if (infoWindowRef.current) infoWindowRef.current.close();
      if (fallbackMapRef.current) fallbackMapRef.current.closePopup();
      setSelectedStudio(null);
    };
    const onPointerDown = (event) => {
      if (mapWrapRef.current && !mapWrapRef.current.contains(event.target)) {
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

  // Full-page map: Esc closes it, page scroll locks behind it, and the
  // map is told its new size (keeping centre/zoom) so tiles and pins
  // fill the expanded area instead of a stale 360px box.
  useEffect(() => {
    if (!isMapExpanded) return undefined;
    const onKeyDown = (event) => { if (event.key === 'Escape') setIsMapExpanded(false); };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isMapExpanded]);

  useEffect(() => {
    const resizeMaps = () => {
      if (fallbackMapRef.current) {
        const center = fallbackMapRef.current.getCenter();
        const zoom = fallbackMapRef.current.getZoom();
        fallbackMapRef.current.invalidateSize({ pan: false });
        fallbackMapRef.current.setView(center, zoom, { animate: false });
      }
      if (mapInstanceRef.current && window.google?.maps) {
        const center = mapInstanceRef.current.getCenter();
        const zoom = mapInstanceRef.current.getZoom();
        window.google.maps.event.trigger(mapInstanceRef.current, 'resize');
        if (center) mapInstanceRef.current.setCenter(center);
        if (zoom) mapInstanceRef.current.setZoom(zoom);
      }
    };
    const raf = requestAnimationFrame(resizeMaps);
    const timer = setTimeout(resizeMaps, 120);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
  }, [isMapExpanded]);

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

  const cityCounts = useMemo(() => {
    const counts = new Map();
    studiosWithTerritoryData.forEach((s) => {
      const city = normalizeCityName(s.city);
      if (city) counts.set(city.toLowerCase(), (counts.get(city.toLowerCase()) || 0) + 1);
    });
    return counts;
  }, [studiosWithTerritoryData]);

  const pinnedStudios = useMemo(
    () => filteredStudios.filter((st) => st.coords),
    [filteredStudios]
  );
  const mapClusters = useMemo(
    () => clusterStudios(pinnedStudios, mapZoom, selectedStudio?.id),
    [pinnedStudios, mapZoom, selectedStudio]
  );
  // Identity of the shown set: refit only when this changes.
  const fitKey = `${cityFilter}|${activeFilterPin}|${pinnedStudios.map((st) => st.id).join(',')}`;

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

  // Google Map (primary). Nearby studios collapse into one small bubble
  // labelled only with how many studios it holds; a lone studio is a
  // small dot with no number. Clicking a bubble zooms into its studios.
  // Spacing circles stay hidden unless toggled on (conflicts), or the
  // studio is selected/hovered.
  useEffect(() => {
    if (useFallbackMap) return undefined;
    let cancelled = false;
    loadGoogleMaps().then((maps) => {
      if (cancelled || !mapContainerRef.current) return;
      if (!mapInstanceRef.current) {
        mapInstanceRef.current = new maps.Map(mapContainerRef.current, {
          center: { lat: PLATFORM_CENTER.lat, lng: PLATFORM_CENTER.lng },
          zoom: 5, minZoom: 3, maxZoom: 18,
          mapTypeControl: false, streetViewControl: false,
          zoomControl: false, fullscreenControl: false,
          // Scroll/pinch zoom always works (no Ctrl+scroll barrier).
          scrollwheel: true, gestureHandling: 'greedy', disableDoubleClickZoom: false,
        });
        const info = new maps.InfoWindow();
        infoWindowRef.current = info;
        info.addListener('closeclick', () => { popupOpenRef.current = false; });
        mapInstanceRef.current.addListener('click', () => {
          popupOpenRef.current = false;
          info.close();
          setSelectedStudio(null);
        });
        // Re-cluster at the settled zoom after any zoom/pan.
        mapInstanceRef.current.addListener('idle', () => {
          const zoom = mapInstanceRef.current?.getZoom();
          if (zoom) setMapZoom((prev) => (prev === zoom ? prev : zoom));
        });
      }
      const map = mapInstanceRef.current;
      const info = infoWindowRef.current;
      (markersLayerRef.current || []).forEach((m) => m.setMap(null));
      markersLayerRef.current = [];
      if (hoverCircleRef.current) { hoverCircleRef.current.setMap(null); hoverCircleRef.current = null; }

      const spacingRadius = activeSpacing * 1609.34;
      const drawCircle = (st) => {
        const circle = new maps.Circle({
          map, center: { lat: st.coords.lat, lng: st.coords.lng }, radius: spacingRadius,
          strokeColor: st.hasConflict ? '#DC2626' : '#0E3F48', strokeOpacity: 0.55, strokeWeight: 1,
          fillColor: st.hasConflict ? '#DC2626' : '#0E3F48', fillOpacity: 0.06, zIndex: 1, clickable: false,
        });
        markersLayerRef.current.push(circle);
        return circle;
      };

      // Circles first (under the pins): all conflicts when toggled on,
      // otherwise just the selected studio's.
      pinnedStudios.forEach((st) => {
        if ((showConflictCircles && st.hasConflict) || st.id === selectedStudio?.id) drawCircle(st);
      });

      let selectedMarker = null;
      mapClusters.forEach((cluster) => {
        const position = { lat: cluster.lat, lng: cluster.lng };
        if (cluster.count === 1) {
          const st = cluster.studios[0];
          const isSelected = st.id === selectedStudio?.id;
          const marker = new maps.Marker({
            map, position, title: st.name || 'Studio', zIndex: isSelected ? 30 : 20,
            icon: {
              path: maps.SymbolPath.CIRCLE, scale: isSelected ? 9 : 7,
              fillColor: st.hasConflict ? '#DC2626' : '#0E3F48', fillOpacity: 1,
              strokeColor: '#FFFFFF', strokeWeight: 2,
            },
          });
          marker.addListener('click', () => {
            setSelectedStudio(st);
            popupOpenRef.current = true;
            info.setContent(studioPopupHtml(st));
            info.open(map, marker);
          });
          // Hover shows just this studio's spacing circle.
          marker.addListener('mouseover', () => {
            if (showConflictCircles && st.hasConflict) return;
            if (st.id === selectedStudio?.id) return;
            if (hoverCircleRef.current) hoverCircleRef.current.setMap(null);
            hoverCircleRef.current = new maps.Circle({
              map, center: position, radius: spacingRadius,
              strokeColor: st.hasConflict ? '#DC2626' : '#0E3F48', strokeOpacity: 0.55, strokeWeight: 1,
              fillColor: st.hasConflict ? '#DC2626' : '#0E3F48', fillOpacity: 0.06, zIndex: 1, clickable: false,
            });
          });
          marker.addListener('mouseout', () => {
            if (hoverCircleRef.current) { hoverCircleRef.current.setMap(null); hoverCircleRef.current = null; }
          });
          if (isSelected) selectedMarker = marker;
          markersLayerRef.current.push(marker);
        } else {
          const scale = cluster.count < 10 ? 11 : cluster.count < 100 ? 14 : 17;
          const marker = new maps.Marker({
            map, position, zIndex: 10,
            title: `${cluster.count} studios — click to zoom in`,
            label: { text: String(cluster.count), color: '#FFFFFF', fontSize: '11px', fontWeight: 'bold' },
            icon: {
              path: maps.SymbolPath.CIRCLE, scale,
              fillColor: '#0E3F48', fillOpacity: 0.92,
              // Red outline = at least one conflict inside this group.
              strokeColor: cluster.hasConflict ? '#DC2626' : '#FFFFFF',
              strokeWeight: cluster.hasConflict ? 3 : 2,
            },
          });
          marker.addListener('click', () => {
            const clusterBounds = new maps.LatLngBounds();
            cluster.studios.forEach((st) => clusterBounds.extend({ lat: st.coords.lat, lng: st.coords.lng }));
            const ne = clusterBounds.getNorthEast();
            const sw = clusterBounds.getSouthWest();
            const tiny = Math.abs(ne.lat() - sw.lat()) < 0.002 && Math.abs(ne.lng() - sw.lng()) < 0.002;
            if (tiny) {
              map.setCenter(position);
              map.setZoom(Math.min(SINGLE_PIN_ZOOM + 1, (map.getZoom() || 5) + 3));
            } else {
              map.fitBounds(clusterBounds, 56);
              // Never zoom past single pins or stay at the same level.
              maps.event.addListenerOnce(map, 'idle', () => {
                if ((map.getZoom() || 0) > SINGLE_PIN_ZOOM + 1) map.setZoom(SINGLE_PIN_ZOOM + 1);
              });
            }
          });
          markersLayerRef.current.push(marker);
        }
      });

      // Keep an open popup attached after a zoom re-render.
      if (popupOpenRef.current && selectedStudio && selectedMarker) {
        info.setContent(studioPopupHtml(selectedStudio));
        info.open(map, selectedMarker);
      }

      if (lastFitKeyRef.current !== fitKey) {
        lastFitKeyRef.current = fitKey;
        if (pinnedStudios.length === 1) {
          map.setCenter({ lat: pinnedStudios[0].coords.lat, lng: pinnedStudios[0].coords.lng });
          map.setZoom(SINGLE_PIN_ZOOM + 1);
        } else if (pinnedStudios.length > 1) {
          const bounds = new maps.LatLngBounds();
          pinnedStudios.forEach((st) => bounds.extend({ lat: st.coords.lat, lng: st.coords.lng }));
          map.fitBounds(bounds, 48);
        } else if (activeFilterPin) {
          const target = getCoordinatesFromPinOrText(activeFilterPin);
          if (target && target.lat && target.lng) { map.setCenter({ lat: target.lat, lng: target.lng }); map.setZoom(12); }
        }
      }
      setMapError('');
    }).catch(() => { if (!cancelled) setUseFallbackMap(true); });
    return () => { cancelled = true; };
  }, [useFallbackMap, mapClusters, pinnedStudios, selectedStudio, showConflictCircles, activeFilterPin, activeSpacing, fitKey]);

  // Fallback: Leaflet/OpenStreetMap, only when Google fails. Same
  // clustering, small count bubbles, hidden-by-default circles.
  useEffect(() => {
    if (!useFallbackMap) return undefined;
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !mapContainerRef.current) return;
      if (!fallbackMapRef.current) {
        mapContainerRef.current.innerHTML = '';
        const map = L.map(mapContainerRef.current, {
          zoomControl: false, minZoom: 3, maxZoom: 18,
          scrollWheelZoom: true, touchZoom: true, doubleClickZoom: true,
        }).setView([PLATFORM_CENTER.lat, PLATFORM_CENTER.lng], 5);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
        fallbackLayerRef.current = L.layerGroup().addTo(map);
        map.on('zoomend', () => setMapZoom((prev) => (prev === map.getZoom() ? prev : map.getZoom())));
        map.on('click', () => { popupOpenRef.current = false; setSelectedStudio(null); });
        fallbackMapRef.current = map;
        lastFitKeyRef.current = '';
      }
      const map = fallbackMapRef.current;
      const layer = fallbackLayerRef.current;
      layer.clearLayers();
      if (hoverCircleRef.current) { hoverCircleRef.current = null; }

      const spacingRadius = activeSpacing * 1609.34;
      pinnedStudios.forEach((st) => {
        if ((showConflictCircles && st.hasConflict) || st.id === selectedStudio?.id) {
          L.circle([st.coords.lat, st.coords.lng], {
            radius: spacingRadius, color: st.hasConflict ? '#DC2626' : '#0E3F48',
            weight: 1, fillColor: st.hasConflict ? '#DC2626' : '#0E3F48', fillOpacity: 0.06, interactive: false,
          }).addTo(layer);
        }
      });

      mapClusters.forEach((cluster) => {
        if (cluster.count === 1) {
          const st = cluster.studios[0];
          const color = st.hasConflict ? '#DC2626' : '#0E3F48';
          const marker = L.circleMarker([st.coords.lat, st.coords.lng], {
            radius: st.id === selectedStudio?.id ? 9 : 7,
            color: '#FFFFFF', weight: 2, fillColor: color, fillOpacity: 1,
          }).addTo(layer)
            .bindPopup(studioPopupHtml(st))
            .on('click', () => { popupOpenRef.current = true; setSelectedStudio(st); })
            .on('mouseover', () => {
              if ((showConflictCircles && st.hasConflict) || st.id === selectedStudio?.id) return;
              hoverCircleRef.current = L.circle([st.coords.lat, st.coords.lng], {
                radius: spacingRadius, color, weight: 1, fillColor: color, fillOpacity: 0.06, interactive: false,
              }).addTo(layer);
            })
            .on('mouseout', () => {
              if (hoverCircleRef.current) { layer.removeLayer(hoverCircleRef.current); hoverCircleRef.current = null; }
            });
          if (popupOpenRef.current && st.id === selectedStudio?.id) marker.openPopup();
        } else {
          const size = cluster.count < 10 ? 28 : cluster.count < 100 ? 34 : 40;
          const ring = cluster.hasConflict ? 'border:3px solid #DC2626;' : 'border:2px solid #FFFFFF;';
          L.marker([cluster.lat, cluster.lng], {
            title: `${cluster.count} studios — click to zoom in`,
            icon: L.divIcon({
              className: '',
              iconSize: [size, size],
              html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:rgba(14,63,72,0.92);${ring}color:#FFFFFF;font:700 11px sans-serif;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,0.35)">${cluster.count}</div>`,
            }),
          }).addTo(layer).on('click', () => {
            const pts = cluster.studios.map((st) => [st.coords.lat, st.coords.lng]);
            const clusterBounds = L.latLngBounds(pts);
            const tiny = Math.abs(clusterBounds.getNorth() - clusterBounds.getSouth()) < 0.002
              && Math.abs(clusterBounds.getEast() - clusterBounds.getWest()) < 0.002;
            if (tiny) map.setView([cluster.lat, cluster.lng], Math.min(SINGLE_PIN_ZOOM + 1, map.getZoom() + 3));
            else map.fitBounds(clusterBounds, { padding: [56, 56], maxZoom: SINGLE_PIN_ZOOM + 1 });
          });
        }
      });

      if (lastFitKeyRef.current !== fitKey) {
        lastFitKeyRef.current = fitKey;
        if (pinnedStudios.length === 1) map.setView([pinnedStudios[0].coords.lat, pinnedStudios[0].coords.lng], SINGLE_PIN_ZOOM + 1);
        else if (pinnedStudios.length > 1) map.fitBounds(pinnedStudios.map((st) => [st.coords.lat, st.coords.lng]), { padding: [48, 48] });
        else if (activeFilterPin) {
          const target = getCoordinatesFromPinOrText(activeFilterPin);
          if (target?.lat && target?.lng) map.setView([target.lat, target.lng], 12);
        }
      }
      setMapError('');
      setTimeout(() => map.invalidateSize(), 100);
    }).catch(() => { if (!cancelled) setMapError('Map could not load.'); });
    return () => { cancelled = true; };
  }, [useFallbackMap, mapClusters, pinnedStudios, selectedStudio, showConflictCircles, activeFilterPin, activeSpacing, fitKey]);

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
    setSelectedStudio(null);
    popupOpenRef.current = false;
    setZipInput('');
    setZipError('');
    setActiveFilterPin('');
    setZipResult(null);
    setCityFilter('all');
  };

  // Map Recenter / Zoom Controls
  const handleZoom = (delta) => {
    const clampZoom = (z) => Math.max(3, Math.min(18, z));
    if (fallbackMapRef.current) { fallbackMapRef.current.setZoom(clampZoom(fallbackMapRef.current.getZoom() + delta)); return; }
    if (!mapInstanceRef.current) return;
    mapInstanceRef.current.setZoom(clampZoom((mapInstanceRef.current.getZoom() || 5) + delta));
  };

  // Fit the studios currently shown (city/ZIP filter), not the whole network.
  const handleRecenter = () => {
    if (fallbackMapRef.current) {
      const pts = pinnedStudios.map((st) => [st.coords.lat, st.coords.lng]);
      if (pts.length === 1) fallbackMapRef.current.setView(pts[0], SINGLE_PIN_ZOOM + 1);
      else if (pts.length) fallbackMapRef.current.fitBounds(pts, { padding: [48, 48] });
      else fallbackMapRef.current.setView([PLATFORM_CENTER.lat, PLATFORM_CENTER.lng], 5);
      return;
    }
    if (!mapInstanceRef.current || !window.google?.maps) return;
    if (pinnedStudios.length === 1) {
      mapInstanceRef.current.setCenter({ lat: pinnedStudios[0].coords.lat, lng: pinnedStudios[0].coords.lng });
      mapInstanceRef.current.setZoom(SINGLE_PIN_ZOOM + 1);
      return;
    }
    const bounds = new window.google.maps.LatLngBounds();
    pinnedStudios.forEach((st) => bounds.extend({ lat: st.coords.lat, lng: st.coords.lng }));
    if (!bounds.isEmpty()) mapInstanceRef.current.fitBounds(bounds, 48);
    else { mapInstanceRef.current.setCenter({ lat: PLATFORM_CENTER.lat, lng: PLATFORM_CENTER.lng }); mapInstanceRef.current.setZoom(5); }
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
                {' · '}Numbered bubbles are studio groups — click one to zoom in
              </p>
            </div>

            {/* City Dropdown Filter */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showConflictCircles}
                  onChange={(e) => setShowConflictCircles(e.target.checked)}
                  className="accent-[#DC2626] cursor-pointer"
                />
                <span>Conflict circles</span>
              </label>
              <select
                value={cityFilter}
                disabled={Boolean(activeFilterPin)}
                onChange={(e) => { setCityFilter(e.target.value); setSelectedStudio(null); popupOpenRef.current = false; }}
                className="min-w-[130px] px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-600 outline-none cursor-pointer disabled:bg-slate-50 disabled:opacity-60"
              >
                <option value="all">All cities (clustered)</option>
                {availableCities.map(c => (
                  <option key={c} value={c}>{c} ({cityCounts.get(c.toLowerCase()) || 0})</option>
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
          <div
            ref={mapWrapRef}
            className={isMapExpanded
              ? 'fixed inset-0 z-[100] w-full h-[100dvh] bg-slate-100 overflow-hidden'
              : 'relative w-full h-[360px] bg-slate-100 rounded-xl border border-slate-200/80 overflow-hidden shadow-2xs'}
          >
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
                    : `${pinnedStudios.length} pinned locations${mapClusters.length < pinnedStudios.length ? ` in ${mapClusters.length} groups` : ''}`}
                </span>
              </span>
            </div>

            {/* Floating Map Zoom Controls (Top Right) */}
            <div className="absolute top-3 right-3 z-20 flex flex-col bg-white rounded-lg border border-slate-200 shadow-md overflow-hidden">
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
                title="Fit shown studios"
                className="p-2 text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
              </button>
              <div className="h-[1px] bg-slate-200" />
              <button
                type="button"
                onClick={() => setIsMapExpanded((prev) => !prev)}
                title={isMapExpanded ? 'Close full-page map (Esc)' : 'Expand map to full page'}
                aria-label={isMapExpanded ? 'Close full-page map' : 'Expand map to full page'}
                className="p-2 text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                {isMapExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>

            {/* Bottom Map Legend */}
            <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-x-3 gap-y-1 max-w-[calc(100%-24px)] text-[10px] text-slate-600 bg-white/95 backdrop-blur-md px-3 py-1.5 rounded-lg border border-slate-200 shadow-xs pointer-events-auto">
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-[#0E3F48] text-white text-[9px] font-bold flex items-center justify-center">12</span>
                <span className="font-medium">Group of studios — click to zoom in</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0E3F48]"></span>
                <span className="font-medium">Studio (clear)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600"></span>
                <span className="font-medium">Conflict (&lt; {activeSpacing} mi)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-[#0E3F48] border-2 border-red-600"></span>
                <span className="font-medium">Group contains a conflict</span>
              </div>
              <span className="font-medium text-slate-500">
                {showConflictCircles
                  ? `Circles: ${activeSpacing}-mile spacing around conflict studios`
                  : 'Spacing circle shows on select/hover, or via Conflict circles'}
              </span>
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
                        fallbackMapRef.current.setView([s.coords.lat, s.coords.lng], SINGLE_PIN_ZOOM + 1);
                      } else if (mapInstanceRef.current) {
                        mapInstanceRef.current.panTo({ lat: s.coords.lat, lng: s.coords.lng });
                        mapInstanceRef.current.setZoom(SINGLE_PIN_ZOOM + 1);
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
