// Country-wise membership pricing defaults (client global pricing schedule).
// The backend is the source of truth: Network Settings loads/saves the
// admin-edited table via settings.countryPricing; these defaults only seed
// the form when an older backend returns no table. Annual = monthly x 10.
// Founding 30% OFF is NOT applied. US/default follows the global fee fields.
export const DEFAULT_COUNTRY_PRICING = [
  { country: 'United States', countryCode: 'US', currency: 'USD', monthly: 150, annual: 1500 },
  { country: 'United Kingdom', countryCode: 'GB', currency: 'GBP', monthly: 119, annual: 1190 },
  { country: 'United Arab Emirates', countryCode: 'AE', currency: 'AED', monthly: 550, annual: 5500 },
  { country: 'Qatar', countryCode: 'QA', currency: 'QAR', monthly: 550, annual: 5500 },
  { country: 'Singapore', countryCode: 'SG', currency: 'SGD', monthly: 199, annual: 1990 },
  { country: 'Hong Kong SAR', countryCode: 'HK', currency: 'HKD', monthly: 1180, annual: 11800 },
  { country: 'Switzerland', countryCode: 'CH', currency: 'CHF', monthly: 135, annual: 1350 },
  { country: 'Canada', countryCode: 'CA', currency: 'CAD', monthly: 169, annual: 1690 },
  { country: 'Australia', countryCode: 'AU', currency: 'AUD', monthly: 189, annual: 1890 },
  { country: 'France', countryCode: 'FR', currency: 'EUR', monthly: 119, annual: 1190 },
  { country: 'Israel', countryCode: 'IL', currency: 'ILS', monthly: 449, annual: 4490 },
  { country: 'Bahrain', countryCode: 'BH', currency: 'BHD', monthly: 45, annual: 450 },
  { country: 'Italy', countryCode: 'IT', currency: 'EUR', monthly: 89, annual: 890 },
  { country: 'Japan', countryCode: 'JP', currency: 'JPY', monthly: 18500, annual: 185000 },
  { country: 'South Korea', countryCode: 'KR', currency: 'KRW', monthly: 169000, annual: 1690000 },
  { country: 'Austria', countryCode: 'AT', currency: 'EUR', monthly: 119, annual: 1190 },
  { country: 'Spain', countryCode: 'ES', currency: 'EUR', monthly: 89, annual: 890 },
  { country: 'Türkiye', countryCode: 'TR', currency: 'USD', monthly: 85, annual: 850 },
  { country: 'Mexico', countryCode: 'MX', currency: 'USD', monthly: 85, annual: 850 },
  { country: 'Brazil', countryCode: 'BR', currency: 'USD', monthly: 85, annual: 850 },
  { country: 'Lebanon', countryCode: 'LB', currency: 'USD', monthly: 59, annual: 590 },
  { country: 'Jordan', countryCode: 'JO', currency: 'USD', monthly: 59, annual: 590 },
  { country: 'Egypt', countryCode: 'EG', currency: 'USD', monthly: 49, annual: 490 },
  { country: 'India', countryCode: 'IN', currency: 'USD', monthly: 55, annual: 550 }
];

// Form rows keep amounts as strings for the inputs; annual auto = monthly x10
// when the monthly amount changes (annual itself stays editable).
export const toPricingFormRows = (rows, membershipFee, annualMembershipFee) => {
  const source = Array.isArray(rows) && rows.length ? rows : DEFAULT_COUNTRY_PRICING;
  return source.map((row) => {
    const isUs = String(row.countryCode || '').toUpperCase() === 'US';
    return {
      country: String(row.country || ''),
      countryCode: String(row.countryCode || '').toUpperCase(),
      currency: String(row.currency || row.currencyCode || '').toUpperCase(),
      monthly: String(isUs && membershipFee ? membershipFee : (row.monthly ?? '')),
      annual: String(isUs && annualMembershipFee ? annualMembershipFee
        : (row.annual ?? (Number(row.monthly) > 0 ? Number(row.monthly) * 10 : '')))
    };
  });
};

export const pricingRowError = (row) => {
  if (!String(row.country || '').trim()) return 'Country is required.';
  if (!/^[A-Za-z]{2}$/.test(String(row.countryCode || '').trim())) return 'Country code must be 2 letters.';
  if (!/^[A-Za-z]{3}$/.test(String(row.currency || '').trim())) return 'Currency must be a 3-letter code.';
  if (!(Number(row.monthly) > 0)) return 'Monthly price must be greater than 0.';
  if (row.annual !== '' && !(Number(row.annual) > 0)) return 'Annual price must be greater than 0.';
  return '';
};

export const toPricingPayload = (rows) => rows.map((row) => ({
  country: String(row.country).trim(),
  countryCode: String(row.countryCode).trim().toUpperCase(),
  currency: String(row.currency).trim().toUpperCase(),
  monthly: Number(row.monthly),
  annual: row.annual === '' ? Number(row.monthly) * 10 : Number(row.annual)
}));
