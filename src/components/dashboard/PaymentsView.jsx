import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CreditCard, Loader2, RefreshCw, Search } from 'lucide-react';
import { adminDataService } from '../../services/adminDataService';
import {
  firstValue, formatDateTime, formatMoney, formatRecordMoney,
  isMembershipRecord, membershipStatusInfo, partyEmail, partyName,
  prettyStatus, recordDate, recordId, recordStatus, statusBadgeClass,
  summaryValue
} from '../../utils/financial';

// Stripe is used only for studio membership. Customer order payments are
// offline, so this page shows membership payment history and the studio
// subscription list only -- no order payments or studio payouts.
const TABS = [
  { key: 'membership', label: 'Membership payments' },
  { key: 'subscription', label: 'Subscriptions' }
];

// Filter values are the exact statuses rows carry. Membership payment
// records: succeeded is the paid state; trialing/open/pending/processing
// are subscription/checkout states where no payment has been taken yet.
const STATUS_OPTIONS = {
  membership: [
    { value: 'succeeded', label: 'Succeeded (paid)' },
    { value: 'trialing', label: 'Trialing (no payment yet)' },
    { value: 'open', label: 'Open checkout (not paid)' },
    { value: 'pending', label: 'Pending' },
    { value: 'processing', label: 'Processing' },
    { value: 'failed', label: 'Failed' },
    { value: 'refunded', label: 'Refunded' },
    { value: 'partially_refunded', label: 'Partially refunded' },
    { value: 'expired', label: 'Expired' }
  ],
  subscription: [
    { value: 'active', label: 'Active / paid' },
    { value: 'trialing', label: 'Trialing' },
    { value: 'past_due', label: 'Past due' },
    { value: 'canceled', label: 'Canceled' },
    { value: 'expired', label: 'Expired' },
    { value: 'inactive', label: 'Inactive' },
    { value: 'incomplete', label: 'Incomplete' },
    { value: 'unpaid', label: 'Unpaid' }
  ]
};
const NO_PAYMENT_YET = ['trialing', 'open', 'pending', 'processing'];

const SUMMARY_CARDS = [
  {
    label: 'Membership revenue',
    money: true,
    keys: ['membershipRevenueTotal', 'subscriptionRevenueTotal', 'membershipRevenue', 'subscriptionRevenue', 'subscriptionsTotal', 'subscriptionPaymentsTotal', 'totalCollected']
  },
  {
    label: 'Active subscriptions',
    money: false,
    keys: ['activeSubscriptions', 'activeMemberships', 'paidMemberships', 'subscriptionsActive', 'activeCount']
  },
  {
    label: 'Trialing',
    money: false,
    keys: ['trialingSubscriptions', 'trialingCount', 'trialSubscriptions', 'freeTrialCount', 'trialsActive']
  },
  {
    label: 'Past due',
    money: false,
    keys: ['pastDueSubscriptions', 'pastDueCount', 'past_dueCount']
  },
  {
    label: 'Inactive',
    money: false,
    keys: ['inactiveSubscriptions', 'inactiveCount']
  },
  {
    label: 'Canceled / expired',
    money: false,
    keys: ['canceledSubscriptions', 'cancelledSubscriptions', 'expiredSubscriptions', 'canceledOrExpiredCount', 'expiredCount']
  }
];

function referenceText(record) {
  const parts = [
    firstValue(record, ['stripeSubscriptionId', 'subscriptionId']),
    firstValue(record, ['stripeInvoiceId', 'invoiceId']),
    firstValue(record, ['stripePaymentIntentId', 'paymentIntentId']),
    firstValue(record, ['method', 'paymentMethod']),
    firstValue(record, ['reference', 'referenceNumber'])
  ].filter(Boolean);
  return parts.join(' · ') || '-';
}

function detailText(record, tab) {
  const info = membershipStatusInfo(record);
  const bits = [];
  if (tab === 'membership') {
    const st = String(recordStatus(record)).toLowerCase();
    if (st === 'trialing') bits.push('Subscription trial — no payment taken yet');
    else if (st === 'open') bits.push('Checkout open — payment not completed');
    else if (st === 'pending' || st === 'processing') bits.push('Payment not completed yet');
  }
  if (info.trialEnd && (info.status === 'trialing' || tab === 'subscription')) {
    bits.push(`Trial ends ${formatDateTime(info.trialEnd)}`);
  }
  if (info.cancelAtPeriodEnd) {
    bits.push(info.periodEnd
      ? `Cancels at period end (${formatDateTime(info.periodEnd)})`
      : 'Cancels at period end');
  } else if (info.periodEnd && tab === 'subscription' && info.status !== 'trialing') {
    bits.push(`${info.dateLabel} ${formatDateTime(info.periodEnd)}`);
  }
  if (bits.length) return bits.join(' · ');
  const failure = firstValue(record, ['failureMessage', 'failureReason', 'declineReason', 'lastPaymentError', 'errorMessage']);
  if (failure) return typeof failure === 'string' ? failure : (failure.message || 'Payment failed');
  if (record?.source === 'legacy' || record?.legacyActive) return 'Legacy membership (not Stripe)';
  return firstValue(record, ['description', 'note', 'planName', 'plan']) || 'Studio membership';
}

export default function PaymentsView() {
  const [tab, setTab] = useState('membership');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState('');

  const limit = 20;

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadSummary = useCallback(async () => {
    try {
      const data = await adminDataService.getPaymentSummary();
      setSummary(data);
      setSummaryError('');
    } catch (err) {
      setSummary(null);
      setSummaryError(err.message || 'Could not load the membership summary.');
    }
  }, []);

  const loadList = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await adminDataService.getAdminPayments({
        type: tab, status, search, page, limit
      });
      // Defensive: if an older backend still returns mixed payment types,
      // only membership/subscription records are shown here.
      const membershipItems = (result.items || []).filter(isMembershipRecord);
      setItems(membershipItems);
      setTotal(membershipItems.length === (result.items || []).length ? result.total : membershipItems.length);
      setTotalPages(membershipItems.length === (result.items || []).length ? result.totalPages : 1);
      if (result.summary) setSummary((prev) => prev || result.summary);
      setError('');
    } catch (err) {
      setItems([]);
      setTotal(0);
      setTotalPages(1);
      setError(err.message || 'Could not load membership records.');
    } finally {
      setIsLoading(false);
    }
  }, [tab, status, search, page]);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadSummary(); }, [loadSummary]);

  const refreshAll = () => { loadList(); loadSummary(); };
  const selectTab = (key) => { setTab(key); setStatus('all'); setPage(1); };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[32px] font-bold text-slate-900 tracking-tight leading-tight">Membership payments</h1>
          <p className="text-[13.5px] text-slate-500 mt-1">
            Stripe studio membership only: payment history and subscriptions. Customer order payments are offline.
          </p>
        </div>
        <button
          type="button"
          onClick={refreshAll}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="space-y-3">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
          {SUMMARY_CARDS.map((card) => {
            const value = summaryValue(summary, card.keys);
            return (
              <div key={card.label} className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs">
                <div className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  {value === null ? '-' : card.money ? formatMoney(value, summary?.currency || 'USD') : value.toLocaleString()}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">{card.label}</p>
              </div>
            );
          })}
        </div>
        {summaryError && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Membership summary unavailable: {summaryError}</span>
          </p>
        )}
      </div>

      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100 space-y-4">
          <div className="flex flex-wrap gap-2">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => selectTab(t.key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer border ${
                  tab === t.key
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="relative flex-1 w-full md:max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search studio or billing email"
                className="w-full pl-10 pr-3.5 py-2 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs placeholder:text-slate-400"
              />
            </div>
            <div className="flex items-center gap-2 self-end md:self-auto">
              <span className="text-xs text-slate-500">Status</span>
              <select
                value={status}
                onChange={(e) => { setStatus(e.target.value); setPage(1); }}
                className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 outline-none cursor-pointer"
              >
                <option value="all">All statuses</option>
                {(STATUS_OPTIONS[tab] || []).map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {error && (
          <p className="mx-5 sm:mx-6 mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="admin-table w-full min-w-[980px] text-left">
              <colgroup><col style={{ width: '22%' }} /><col style={{ width: '13%' }} /><col style={{ width: '14%' }} /><col style={{ width: '17%' }} /><col style={{ width: '20%' }} /><col style={{ width: '14%' }} /></colgroup>
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-4">STUDIO</th>
                <th className="py-3.5 px-4">AMOUNT</th>
                <th className="py-3.5 px-4">STATUS</th>
                <th className="py-3.5 px-4">{tab === 'subscription' ? 'TRIAL END / EXPIRY' : 'DATE'}</th>
                <th className="py-3.5 px-4">DETAILS</th>
                <th className="py-3.5 px-4">REFERENCE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                    Loading membership records...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200/60 flex items-center justify-center mb-3">
                        <CreditCard className="w-6 h-6 stroke-[1.5]" />
                      </div>
                      <p className="font-semibold text-slate-700 text-sm">
                        {tab === 'subscription' ? 'No studio subscriptions found' : 'No membership payments found'}
                      </p>
                      <p className="text-xs text-slate-400 mt-1 max-w-sm">
                        {search || status !== 'all'
                          ? 'No membership records match your search or status filter.'
                          : 'Membership records will appear here when studios start a trial or subscription.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((record, index) => {
                  const info = membershipStatusInfo(record);
                  const label = tab === 'subscription' ? info.label : prettyStatus(recordStatus(record) || info.label);
                  const dateValue = tab === 'subscription'
                    ? (info.dateValue || recordDate(record))
                    : recordDate(record);
                  return (
                    <tr key={recordId(record) || index} className="hover:bg-slate-50/60 transition">
                      <td className="py-4 px-4">
                        <span className="font-bold text-slate-900 block text-xs sm:text-[13px] break-words">{partyName(record)}</span>
                        <span className="text-[11.5px] text-slate-400 block mt-0.5 break-all">{partyEmail(record) || '-'}</span>
                      </td>
                      <td className="py-4 px-4">
                        <span className="font-bold text-slate-900">{formatRecordMoney(record)}</span>
                        {tab === 'subscription' && (
                          <span className="text-[11px] text-slate-400 block mt-0.5">per month</span>
                        )}
                        {tab === 'membership' && NO_PAYMENT_YET.includes(String(recordStatus(record)).toLowerCase()) && (
                          <span className="text-[11px] text-amber-700 block mt-0.5">plan amount — not charged yet</span>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${statusBadgeClass(label)}`}>
                          {label}
                        </span>
                        {info.cancelAtPeriodEnd && (
                          <span className="text-[11px] text-amber-700 block mt-1">Cancels at period end</span>
                        )}
                      </td>
                      <td className="py-4 px-4 text-slate-600">
                        {tab === 'subscription' && info.dateLabel && (
                          <span className="text-[11px] text-slate-400 block">{info.dateLabel}</span>
                        )}
                        {dateValue ? formatDateTime(dateValue) : '-'}
                      </td>
                      <td className="py-4 px-4 text-slate-600 break-words">{detailText(record, tab)}</td>
                      <td className="py-4 px-4 text-slate-500 break-all">{referenceText(record)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            {total} {total === 1 ? 'record' : 'records'} · Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || isLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages || isLoading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
