// City-name normalisation shared by the City launch list and add-city form.
// "Delhi, Delhi, Delhi" / " delhi " / "Delhi" are one city; symbols and
// street addresses are not city names.

export const normalizeCityName = (value) => {
  const segments = String(value || '')
    .split(',')
    .map((part) => part.trim().replace(/\s+/g, ' ')
      .replace(/\s*\/\s*/g, ' / ')
      .replace(/\s+&\s+/g, ' & '))
    .filter(Boolean);
  const seen = new Set();
  const unique = [];
  for (const segment of segments) {
    const key = segment.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(segment);
  }
  return unique.join(', ');
};

export const cityKey = (value) => normalizeCityName(value).toLowerCase();

const CITY_NAME_PATTERN = /^[\p{L}][\p{L}\s.'-]*(?:\s(?:\/|&)\s[\p{L}][\p{L}\s.'-]*)*$/u;
const STREET_SUFFIX = /\b(street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|highway|hwy|main road)$/i;

export const isValidCityName = (value) => {
  const city = normalizeCityName(value);
  if (!city || city.includes(',')) return false;
  if (/\d/.test(city)) return false;
  if (city.split(/\s(?:\/|&)\s/).some((part) => STREET_SUFFIX.test(part))) return false;
  return CITY_NAME_PATTERN.test(city);
};

export const CITY_NAME_ERROR =
  'Enter a valid city name only (letters, spaces, hyphen, apostrophe, period or slash, e.g. Scottsdale / Phoenix). Symbols, numbers and street addresses are not allowed.';

// City area from a preload CSV City cell, mirroring the backend
// splitCityState: state/country suffix drops ("Scottsdale / Phoenix, AZ"
// -> "Scottsdale / Phoenix", "London, United Kingdom" -> "London"), and
// a two-state area keeps both names ("Greenwich, CT / Southern
// Westchester, NY" -> "Greenwich / Southern Westchester").
export const cityAreaFromCsvValue = (value) => {
  const segments = String(value || '').split(',').map((part) => part.trim()).filter(Boolean);
  if (segments.length < 2) return normalizeCityName(value);
  const last = segments[segments.length - 1];
  const rest = segments.slice(0, -1);
  if (rest.length === 2) {
    const match = rest[1].match(/^([A-Za-z]{2})\s*\/\s*(.+)$/);
    if (match && /^[A-Za-z]{2}$/.test(last)) {
      return normalizeCityName(`${rest[0]} / ${match[2]}`);
    }
  }
  return normalizeCityName(rest[0]);
};
