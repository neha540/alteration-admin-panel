// City-name normalisation shared by the City launch list and add-city form.
// "Delhi, Delhi, Delhi" / " delhi " / "Delhi" are one city; symbols and
// street addresses are not city names.

export const normalizeCityName = (value) => {
  const segments = String(value || '')
    .split(',')
    .map((part) => part.trim().replace(/\s+/g, ' '))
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

const CITY_NAME_PATTERN = /^[\p{L}][\p{L}\s.'-]*$/u;
const STREET_SUFFIX = /\b(street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|highway|hwy|main road)$/i;

export const isValidCityName = (value) => {
  const city = normalizeCityName(value);
  if (!city || city.includes(',')) return false;
  if (/\d/.test(city)) return false;
  if (STREET_SUFFIX.test(city)) return false;
  return CITY_NAME_PATTERN.test(city);
};

export const CITY_NAME_ERROR =
  'Enter a valid city name only (letters, spaces, hyphen, apostrophe or period). Symbols, numbers and street addresses are not allowed.';
