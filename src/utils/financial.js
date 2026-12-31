// Shared helpers for real admin financial records.
// Amount contract: plain amount/total/fee fields are major units;
// fields explicitly named *Cents / *Minor are Stripe minor units, divided
// by the currency exponent (JPY/KRW /1, BHD /1000, most others /100).
const ZERO_DECIMAL = new Set(['BIF','CLP','DJF','GNF','JPY','KMF','KRW','MGA','PYG','RWF','UGX','VND','VUV','XAF','XOF','XPF']);
const THREE_DECIMAL = new Set(['BHD','IQD','JOD','KWD','LYD','OMR','TND']);
export const currencyExponent = (currency) => {
  const code = String(currency || 'USD').trim().toUpperCase();
  if (ZERO_DECIMAL.has(code)) return 0;
  if (THREE_DECIMAL.has(code)) return 3;
  return 2;
};
export const minorToMajor = (minor, currency) =>
  (Number(minor) || 0) / (10 ** currencyExponent(currency));

export const firstValue = (record, keys) => {
  if (!record || typeof record !== 'object') return undefined;
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
};

export const parseMoneyValue = (value) => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'object') {
    return parseMoneyValue(firstValue(value, ['amount', 'value', 'total', 'amountCents', 'cents']));
  }
  const num = Number(String(value).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(num) ? num : null;
};

// Returns major-unit number or null when the record carries no amount.
export const recordAmount = (record, extraKeys = []) => {
  if (!record || typeof record !== 'object') return null;
  // Explicit keys win first so a caller asking for a specific amount field
  // never silently gets a different amount from the same record.
  for (const key of extraKeys) {
    const raw = record[key];
    if (raw === undefined || raw === null || raw === '') continue;
    const parsed = parseMoneyValue(raw);
    if (parsed === null) continue;
    return /cents|minor/i.test(key) ? minorToMajor(parsed, recordCurrency(record)) : parsed;
  }
  const cents = firstValue(record, [
    'amountCents', 'amountInCents', 'cents', 'amountMinor', 'minorAmount',
    'totalCents', 'feeCents', 'priceCents', 'grossCents', 'netCents'
  ]);
  if (cents !== undefined) {
    const parsed = parseMoneyValue(cents);
    if (parsed !== null) return minorToMajor(parsed, recordCurrency(record));
  }
  const nested = firstValue(record, ['amountDetails', 'money']);
  if (nested && typeof nested === 'object') {
    const parsed = recordAmount(nested, extraKeys);
    if (parsed !== null) return parsed;
  }
  return parseMoneyValue(firstValue(record, [
    'amount', 'total', 'totalAmount', 'paidAmount', 'amountPaid', 'fee',
    'membershipFee', 'subscriptionFee', 'price', 'value'
  ]));
};

export const recordCurrency = (record) =>
  String(firstValue(record, ['currency', 'currencyCode', 'membershipCurrency']) ||
    record?.pricing?.currencyCode || 'USD').toUpperCase();

export const formatMoney = (value, currency = 'USD') => {
  const num = typeof value === 'number' ? value : parseMoneyValue(value);
  if (num === null || num === undefined || !Number.isFinite(num)) return '—';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: String(currency || 'USD').toUpperCase()
    }).format(num);
  } catch {
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
};

export const formatRecordMoney = (record, extraKeys = []) =>
  formatMoney(recordAmount(record, extraKeys), recordCurrency(record));

export const summaryValue = (summary, keys) => {
  if (!summary || typeof summary !== 'object') return null;
  const sources = [summary, summary.totals, summary.summary, summary.metrics, summary.overview]
    .filter((s) => s && typeof s === 'object');
  for (const source of sources) {
    for (const key of keys) {
      const raw = source[key];
      if (raw === undefined || raw === null || raw === '') continue;
      if (typeof raw === 'object') {
        const amount = recordAmount(raw);
        if (amount !== null) return amount;
        const count = parseMoneyValue(firstValue(raw, ['count', 'total', 'value']));
        if (count !== null) return count;
        continue;
      }
      if (/cents|minor/i.test(key)) {
        const parsed = parseMoneyValue(raw);
        if (parsed !== null) return minorToMajor(parsed, summary?.currency || summary?.currencyCode || 'USD');
        continue;
      }
      const parsed = parseMoneyValue(raw);
      if (parsed !== null) return parsed;
    }
  }
  return null;
};

export const formatDateTime = (value) => {
  if (!value) return '—';
  // Stripe-style unix seconds
  const date = typeof value === 'number' && value < 100000000000
    ? new Date(value * 1000)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit'
  });
};

export const recordDate = (record) => firstValue(record, [
  'paidAt', 'completedAt', 'createdAt', 'created', 'date', 'timestamp',
  'arrivalDate', 'expectedArrival', 'currentPeriodStart', 'periodStart', 'updatedAt'
]);

export const recordId = (record) => firstValue(record, [
  'id', '_id', 'paymentId', 'stripePaymentIntentId', 'paymentIntentId',
  'stripeChargeId', 'chargeId', 'stripeSubscriptionId', 'subscriptionId',
  'stripeInvoiceId', 'invoiceId', 'transactionId', 'reference'
]);

export const recordStatus = (record) => String(firstValue(record, [
  'subscriptionStatus', 'membershipSubscriptionStatus', 'status',
  'paymentStatus', 'effectiveMembershipStatus', 'state'
]) || '').trim();

export const prettyStatus = (status) => {
  const text = String(status || '').trim();
  if (!text) return 'Unknown';
  return text.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

export const statusBadgeClass = (status) => {
  const s = String(status || '').toLowerCase();
  if (/(trialing|free trial|cancels at period end|pending|processing|incomplete|required|action|review|scheduled)/.test(s)) {
    return 'bg-amber-50 text-amber-700 border-amber-200/80';
  }
  if (/(fail|declin|error|cancel|rejected|past_due|past due|unpaid|expired|disabled|restricted)/.test(s)) {
    return 'bg-rose-50 text-rose-700 border-rose-200/80';
  }
  if (/(succeed|paid|complete|active|enabled|verified|approved|collected|settled)/.test(s)) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
  }
  return 'bg-slate-50 text-slate-700 border-slate-200';
};

export const partyName = (record) => {
  const studio = record?.studio;
  const customer = record?.customer;
  return firstValue(record, [
    'studioName', 'customerName', 'name', 'businessName', 'payerName',
    'accountHolderName', 'description'
  ]) || (studio && typeof studio === 'object' ? studio.name : undefined)
    || (customer && typeof customer === 'object' ? customer.name : undefined)
    || '—';
};

export const partyEmail = (record) => {
  const studio = record?.studio;
  const customer = record?.customer;
  return firstValue(record, [
    'studioEmail', 'customerEmail', 'billingEmail', 'email', 'payerEmail'
  ]) || (studio && typeof studio === 'object' ? studio.email : undefined)
    || (customer && typeof customer === 'object' ? customer.email : undefined)
    || '';
};

export const recordType = (record, fallback = '') => String(firstValue(record, [
  'type', 'category', 'kind', 'paymentType', 'recordType', 'source'
]) || fallback || '').trim();

// ---- Studio membership (the only Stripe flow; customer orders are offline) ----

const truthyFlag = (value) => value === true || value === 'true' || value === 1;

export const cancelAtPeriodEnd = (record) => truthyFlag(firstValue(record, [
  'cancelAtPeriodEnd', 'cancel_at_period_end', 'cancelsAtPeriodEnd',
  'membershipCancelAtPeriodEnd', 'subscriptionCancelAtPeriodEnd'
]));

export const trialEndDate = (record) => firstValue(record, [
  'trialEndsAt', 'trialEnd', 'trial_end', 'trialEndDate', 'membershipTrialEndsAt'
]);

export const periodEndDate = (record) => firstValue(record, [
  'currentPeriodEnd', 'membershipCurrentPeriodEnd', 'membershipExpiryDate',
  'expiryDate', 'nextBillingDate', 'renewalDate', 'periodEnd',
  'current_period_end', 'cancelAt', 'canceledAt', 'cancelledAt'
]);

// Normalised membership state, tolerant of missing/renamed backend fields.
// Returns the raw status, a display label, and the date that matters for
// that state (trial end while trialing, period end otherwise).
export const membershipStatusInfo = (record) => {
  const raw = String(firstValue(record, [
    'subscriptionStatus', 'membershipSubscriptionStatus',
    'effectiveMembershipStatus', 'status', 'membershipStatus'
  ]) || '').trim().toLowerCase();
  const trialEnd = trialEndDate(record) || null;
  const periodEnd = periodEndDate(record) || null;
  const cancels = cancelAtPeriodEnd(record);
  const isExpired = truthyFlag(record?.membershipExpired) || truthyFlag(record?.expired) || raw === 'expired';
  // Trialing means a trial that is still running. A stale raw
  // 'trial'/'trialing' (or trialActive flag) on an expired, canceled or
  // past-due record must not label it Trialing: the Membership filter
  // (backend effective status) would then never match the column.
  const trialEndMs = trialEnd ? new Date(trialEnd).getTime() : null;
  const trialEnded = trialEndMs !== null && Number.isFinite(trialEndMs) && trialEndMs <= Date.now();
  const isTrial = !isExpired && !trialEnded &&
    !['canceled', 'cancelled', 'past_due', 'past due', 'inactive'].includes(raw) &&
    (truthyFlag(record?.trialActive) || raw === 'trialing' || raw === 'trial' || record?.source === 'trial');

  let status = raw;
  let label;
  if (isTrial) { status = 'trialing'; label = 'Trialing'; }
  else if (isExpired) { status = 'expired'; label = 'Expired (basic)'; }
  else if (raw === 'past_due' || raw === 'past due') { status = 'past_due'; label = 'Past due'; }
  else if (raw === 'canceled' || raw === 'cancelled') { status = 'canceled'; label = 'Canceled'; }
  else if (raw === 'active' || raw === 'paid' || truthyFlag(record?.membershipActive) ||
      truthyFlag(record?.membershipPaid) || record?.paymentStatus === 'paid' ||
      record?.membership === 'Paid') {
    // Note: a studio record's generic status may be its approval state
    // ('Approved'), so explicit paid flags must win over that raw value.
    status = 'active'; label = 'Active';
  } else if (trialEnded && ['trial', 'trialing'].includes(raw)) {
    status = 'expired'; label = 'Expired (basic)';
  } else if (raw && !['approved', 'pending', 'in review', 'suspended', 'declined'].includes(raw)) {
    label = prettyStatus(raw);
  } else { status = 'inactive'; label = 'Payment required (basic)'; }

  let dateLabel = '';
  let dateValue = null;
  if (status === 'trialing') { dateLabel = 'Trial ends'; dateValue = trialEnd || periodEnd; }
  else if (cancels && (status === 'active' || status === 'trialing')) {
    dateLabel = 'Cancels on'; dateValue = periodEnd || trialEnd;
  } else if (status === 'expired') { dateLabel = 'Expired on'; dateValue = periodEnd || trialEnd; }
  else if (status === 'canceled') { dateLabel = 'Ended on'; dateValue = periodEnd; }
  else if (status === 'past_due') { dateLabel = 'Period ended'; dateValue = periodEnd; }
  else if (status === 'active') { dateLabel = 'Renews / expires'; dateValue = periodEnd; }

  return {
    status,
    label,
    trialEnd,
    periodEnd,
    cancelAtPeriodEnd: cancels,
    dateLabel,
    dateValue
  };
};

// Membership-only filter: drops any non-membership payment record an older
// backend might still return (order/manual/other types). Records with no
// type are kept -- the endpoint itself is membership-scoped.
export const isMembershipRecord = (record) => {
  if (!record || typeof record !== 'object') return false;
  const type = String(firstValue(record, ['type', 'category', 'kind', 'paymentType', 'recordType']) || '').toLowerCase();
  if (!type) return true;
  return /(membership|subscription|trial|invoice)/.test(type);
};
