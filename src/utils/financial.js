// Shared helpers for real admin financial records.
// Amount contract: plain amount/total/fee fields are major units (dollars);
// fields explicitly named *Cents / *Minor are minor units and divided by 100.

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
  // Explicit keys win first: earnings rows carry amountCents (gross/net) plus
  // stripeFees/pendingBalance/availableBalance -- reading amountCents first
  // made Fees/Pending/Available all show the earnings amount ($30).
  for (const key of extraKeys) {
    const raw = record[key];
    if (raw === undefined || raw === null || raw === '') continue;
    const parsed = parseMoneyValue(raw);
    if (parsed === null) continue;
    return /cents|minor/i.test(key) ? parsed / 100 : parsed;
  }
  const cents = firstValue(record, [
    'amountCents', 'amountInCents', 'cents', 'amountMinor', 'minorAmount',
    'totalCents', 'feeCents', 'priceCents', 'grossCents', 'netCents'
  ]);
  if (cents !== undefined) {
    const parsed = parseMoneyValue(cents);
    if (parsed !== null) return parsed / 100;
  }
  const nested = firstValue(record, ['amountDetails', 'money']);
  if (nested && typeof nested === 'object') {
    const parsed = recordAmount(nested, extraKeys);
    if (parsed !== null) return parsed;
  }
  return parseMoneyValue(firstValue(record, [
    'amount', 'total', 'totalAmount', 'paidAmount', 'amountPaid', 'fee',
    'membershipFee', 'subscriptionFee', 'price', 'grossAmount', 'gross',
    'netAmount', 'net', 'value', 'balance'
  ]));
};

export const recordCurrency = (record) =>
  String(firstValue(record, ['currency', 'currencyCode']) || 'USD').toUpperCase();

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
        if (parsed !== null) return parsed / 100;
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
  'stripeAccountId', 'connectAccountId', 'accountId', 'payoutId',
  'stripePayoutId', 'refundId', 'stripeRefundId', 'transactionId', 'reference'
]);

export const recordStatus = (record) => String(firstValue(record, [
  'status', 'paymentStatus', 'subscriptionStatus', 'payoutStatus',
  'onboardingStatus', 'connectStatus', 'state'
]) || '').trim();

export const prettyStatus = (status) => {
  const text = String(status || '').trim();
  if (!text) return 'Unknown';
  return text.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

export const statusBadgeClass = (status) => {
  const s = String(status || '').toLowerCase();
  if (/(succeed|paid|complete|active|enabled|verified|approved|collected|settled)/.test(s)) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
  }
  if (/(fail|declin|error|cancel|rejected|past_due|past due|unpaid|disabled|restricted)/.test(s)) {
    return 'bg-rose-50 text-rose-700 border-rose-200/80';
  }
  if (/(refund|partial)/.test(s)) {
    return 'bg-purple-50 text-purple-700 border-purple-200/80';
  }
  if (/(pending|processing|incomplete|trial|required|action|onboarding|review|scheduled|in_transit|in transit)/.test(s)) {
    return 'bg-amber-50 text-amber-700 border-amber-200/80';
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
