// Single territory verdict used by Overview, the studio review dialog and
// Territories, so the same studio can never be "clear" in one place and
// "conflict" in another. Only real stored/geocoded coordinates count: a
// studio with no coordinates is "pending", never silently clear, and the
// platform-centre fallback is never treated as a real location.
import { calculateDistanceMiles } from './locationHelper';

export const sanitizeSpacingMiles = (value) => {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
};

export const storedStudioCoordinates = (studio) => {
  if (!studio) return null;
  const latRaw = studio.latitude !== undefined && studio.latitude !== null ? studio.latitude : studio.lat;
  const lngRaw = studio.longitude !== undefined && studio.longitude !== null ? studio.longitude : studio.lng;
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (latRaw !== undefined && latRaw !== null && lngRaw !== undefined && lngRaw !== null &&
      Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
    return { lat, lng };
  }
  if (Array.isArray(studio.coordinates) && studio.coordinates.length === 2) {
    const cLat = Number(studio.coordinates[1]);
    const cLng = Number(studio.coordinates[0]);
    if (Number.isFinite(cLat) && Number.isFinite(cLng) && (cLat !== 0 || cLng !== 0)) {
      return { lat: cLat, lng: cLng };
    }
  }
  return null;
};

export const computeTerritory = (studio, allStudios = [], spacingMiles, coordsById = {}) => {
  const spacing = sanitizeSpacingMiles(spacingMiles);
  const hasWaiver = Boolean(studio?.waiverGranted || studio?.pilotWaiver || studio?.waiverApproved);
  const coordsOf = (s) => (s?.id && coordsById[s.id]) || storedStudioCoordinates(s);
  const studioCoords = coordsOf(studio);
  let nearestStudio = null;
  let minDistance = null;
  let comparable = 0;
  if (studioCoords) {
    for (const other of allStudios || []) {
      if (!other || (studio?.id && other.id === studio.id)) continue;
      const otherCoords = coordsOf(other);
      if (!otherCoords) continue;
      comparable += 1;
      const dist = calculateDistanceMiles(studioCoords.lat, studioCoords.lng, otherCoords.lat, otherCoords.lng);
      if (dist !== null && (minDistance === null || dist < minDistance)) {
        minDistance = dist;
        nearestStudio = other;
      }
    }
  }
  const otherCount = (allStudios || []).filter((o) => o && !(studio?.id && o.id === studio.id)).length;
  // Known when this studio has coordinates and either some other studio can
  // be compared, or there is no other studio to conflict with at all. If
  // other studios exist but none has coordinates, spacing is unverifiable:
  // pending, never a fake clear/conflict.
  const known = Boolean(studioCoords) && (comparable > 0 || otherCount === 0);
  const hasConflict = known && !hasWaiver && minDistance !== null && minDistance < spacing;
  const verdict = hasWaiver ? 'waiver' : !known ? 'pending' : hasConflict ? 'conflict' : 'clear';
  const label = verdict === 'waiver' ? 'Territory waiver granted'
    : verdict === 'pending' ? 'Territory check pending'
    : verdict === 'conflict' ? 'Territory conflict'
    : 'Territory clear';
  const detail = verdict === 'waiver'
    ? (nearestStudio && minDistance !== null
      ? `Pilot waiver active · ${minDistance.toFixed(1)} miles to ${nearestStudio.name}`
      : 'Pilot waiver active · Territory exemption granted')
    : verdict === 'pending'
      ? (studioCoords
        ? 'Nearby studios have no recorded coordinates yet, so spacing cannot be verified.'
        : 'Location coordinates are not recorded yet, so spacing cannot be verified.')
      : nearestStudio && minDistance !== null
        ? `${minDistance.toFixed(1)} miles to ${nearestStudio.name}`
        : `No competing studios within ${spacing} miles`;
  return {
    verdict, label, detail, hasConflict, hasWaiver, known,
    nearestStudio, minDistance, spacing,
    isPassed: verdict === 'clear' || verdict === 'waiver'
  };
};
