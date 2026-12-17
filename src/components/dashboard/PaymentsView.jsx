import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CreditCard, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { adminDataService } from '../../services/adminDataService';
import {
  firstValue, formatDateTime, formatMoney, formatRecordMoney, partyEmail,
  partyName, prettyStatus, recordAmount, recordCurrency, recordDate,
  recordId, recordStatus, recordType, statusBadgeClass, summaryValue
} from '../../utils/financial';

const TABS = [
  { key: 'all', label: 'All payments' },
  { key: 'order', label: 'Order payments' },
  { key: 'subscription', label: 'Subscriptions' },
  { key: 'connect', label: 'Connect onboarding' },
  { key: 'payout', label: 'Payouts' },
  { key: 'refund', label: 'Refunds' },
  { key: 'failed', label: 'Failed payments' },
  { key: 'manual', label: 'Manual transactions' },
  { key: 'earnings', label: 'Studio earnings' }
];

const STATUS_OPTIONS = {
  all: ['succeeded', 'paid', 'pending', 'processing', 'failed', 'refunded', 'partially_refunded'],
  order: ['succeeded', 'paid', 'pending', 'failed', 'refunded', 'partially_refunded'],
  subscription: ['active', 'trialing', 'past_due', 'incomplete', 'canceled', 'unpaid'],
  connect: ['complete', 'pending', 'restricted', 'not_started', 'action_required'],
  payout: ['pending', 'in_transit', 'paid', 'completed', 'failed', 'canceled'],
  refund: ['pending', 'succeeded', 'failed', 'canceled'],
  failed: ['failed', 'declined'],
  manual: ['recorded', 'pending', 'completed', 'void'],
  earnings: ['available', 'pending', 'paid']
};

const SUMMARY_CARDS = [
  { label: 'Total collected', money: true, keys: ['totalCollected', 'totalRevenue', 'grossRevenue', 'revenue', 'totalPaymentsAmount', 'collected'] },
  { label: 'Order payments', money: true, keys: ['orderPaymentsTotal', 'orderRevenue', 'ordersTotal', 'orderPayments'] },
  { label: 'Subscription revenue', money: true, keys: ['subscriptionRevenueTotal', 'subscriptionRevenue', 'subscriptionsTotal', 'membershipRevenue', 'subscriptionPaymentsTotal'] },
  { label: 'Studio earnings', money: true, keys: ['studioEarningsTotal', 'totalStudioEarnings', 'studioEarnings', 'earningsTotal'] },
  { label: 'Pending payouts', money: true, keys: ['pendingPayoutsTotal', 'pendingPayoutsAmount', 'pendingPayouts'] },
  { label: 'Completed payouts', money: true, keys: ['completedPayoutsTotal', 'paidPayoutsTotal', 'completedPayouts', 'payoutsTotal'] },
  { label: 'Refunds', money: true, keys: ['refundsTotal', 'totalRefunded', 'refundTotal', 'refundsAmount'] },
  { label: 'Failed payments', money: false, keys: ['failedPaymentsCount', 'failedCount', 'failedPayments'] },
  { label: 'Manual transactions', money: true, keys: ['manualTransactionsTotal', 'manualTotal', 'manualTransactions'] },
  { label: 'Stripe fees', money: true, keys: ['stripeFeesTotal', 'platformFeesTotal', 'platformFees', 'feesTotal'] }
];

const REFUNDABLE_STATUSES = ['succeeded', 'paid', 'completed', 'complete', 'partially_refunded', 'partially refunded', 'active'];
const NON_REFUNDABLE_TYPES = ['refund', 'payout', 'connect', 'earnings', 'failed'];

function isRefundable(record, tab) {
  // Legacy/manual membership rows and subscription status rows are not
  // Stripe charges and can never be refunded through Stripe.
  if (record?.source === 'legacy' || record?.legacyActive) return false;
  if (tab === 'subscription' && !firstValue(record, ['stripePaymentIntentId', 'paymentIntentId'])) return false;
  const type = recordType(record, tab).toLowerCase();
  if (NON_REFUNDABLE_TYPES.some((t) => type.includes(t))) return false;
  if (tab === 'refund' || tab === 'payout' || tab === 'connect' || tab === 'earnings' || tab === 'failed') return false;
  const status = recordStatus(record).toLowerCase();
  if (status && !REFUNDABLE_STATUSES.includes(status)) return false;
  return Boolean(recordId(record)) && recordAmount(record) !== null;
}

function referenceText(record) {
  const parts = [
    firstValue(record, ['orderId', 'orderNumber']) ? `Order ${firstValue(record, ['orderId', 'orderNumber'])}` : '',
    firstValue(record, ['stripePaymentIntentId', 'paymentIntentId']),
    firstValue(record, ['stripeSubscriptionId']),
    firstValue(record, ['stripeAccountId', 'connectAccountId', 'accountId']),
    firstValue(record, ['stripePayoutId', 'payoutId']),
    firstValue(record, ['stripeRefundId', 'refundId']),
    firstValue(record, ['method', 'paymentMethod']),
    firstValue(record, ['reference', 'referenceNumber'])
  ].filter(Boolean);
  return parts.join(' · ') || '—';
}

function detailText(record, tab) {
  if (tab === 'connect') {
    const bits = [];
    const charges = firstValue(record, ['chargesEnabled', 'charges_enabled']);
    const payouts = firstValue(record, ['payoutsEnabled', 'payouts_enabled']);
    const details = firstValue(record, ['detailsSubmitted', 'details_submitted']);
    if (charges !== undefined) bits.push(`Charges ${charges ? 'enabled' : 'not enabled'}`);
    if (payouts !== undefined) bits.push(`Payouts ${payouts ? 'enabled' : 'not enabled'}`);
    if (details !== undefined) bits.push(`Details ${details ? 'submitted' : 'not submitted'}`);
    const due = firstValue(record, ['requirementsDue', 'currentlyDue', 'requirements']);
    if (Array.isArray(due) && due.length) bits.push(`Due: ${due.join(', ')}`);
    else if (typeof due === 'string' && due) bits.push(`Due: ${due}`);
    return bits.join(' · ') || 'Onboarding status from backend record';
  }
  if (tab === 'earnings') {
    const bits = [];
    const gross = recordAmount(record, ['grossAmount']);
    const fees = recordAmount(record, ['stripeFees', 'fees', 'platformFees', 'feeAmount']);
    const pending = recordAmount(record, ['pendingBalance', 'pendingAmount', 'pendingPayout']);
    const available = recordAmount(record, ['availableBalance', 'availableAmount']);
    if (gross !== null) bits.push(`Gross ${formatMoney(gross, recordCurrency(record))}`);
    if (fees !== null) bits.push(`Fees ${formatMoney(fees, recordCurrency(record))}`);
    if (pending !== null) bits.push(`Pending ${formatMoney(pending, recordCurrency(record))}`);
    if (available !== null) bits.push(`Available ${formatMoney(available, recordCurrency(record))}`);
    return bits.join(' · ') || 'Earnings from backend record';
  }
  if (record?.source === 'legacy' || record?.legacyActive) {
    return record?.type === 'manual'
      ? 'Legacy / manual (not Stripe)'
      : 'Legacy/manual membership (not Stripe) - no Stripe subscription yet';
  }
  if (tab === 'subscription' && record?.isStripeSubscription) return 'Stripe subscription';
  const failure = firstValue(record, ['failureMessage', 'failureReason', 'declineReason', 'lastPaymentError', 'errorMessage']);
  if (failure) return typeof failure === 'string' ? failure : (failure.message || 'Payment failed');
  return firstValue(record, ['description', 'note', 'planName', 'plan']) || recordType(record, tab) || '—';
}

export default function PaymentsView() {
  const [tab, setTab] = useState('all');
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
  const [notice, setNotice] = useState('');

  const [refundTarget, setRefundTarget] = useState(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('requested_by_customer');
  const [refundNote, setRefundNote] = useState('');
  const [refundError, setRefundError] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);
  const refundInFlightRef = useRef(false);
  const refundKeyRef = useRef('');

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
      setSummaryError(err.message || 'Could not load the financial summary.');
    }
  }, []);

  const loadList = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await adminDataService.getAdminPayments({
        type: tab, status, search, page, limit
      });
      setItems(result.items);
      setTotal(result.total);
      setTotalPages(result.totalPages);
      if (result.summary && !summary) setSummary(result.summary);
      setError('');
    } catch (err) {
      setItems([]);
      setTotal(0);
      setTotalPages(1);
      setError(err.message || 'Could not load payment records.');
    } finally {
      setIsLoading(false);
    }
    // summary is only a fallback source here; do not refetch the list for it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, status, search, page]);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadSummary(); }, [loadSummary]);

  const refreshAll = () => { loadList(); loadSummary(); };

  const openRefund = (record) => {
    const amount = recordAmount(record);
    const refunded = recordAmount(record, ['amountRefunded', 'refundedAmount']) || 0;
    const remaining = amount !== null ? Math.max(amount - refunded, 0) : null;
    setRefundTarget(record);
    setRefundAmount(remaining !== null ? String(remaining) : '');
    setRefundReason('requested_by_customer');
    setRefundNote('');
    setRefundError('');
    refundKeyRef.current = '';
  };

  const submitRefund = async () => {
    if (!refundTarget || refundInFlightRef.current) return; // duplicate-click guard
    const paymentId = recordId(refundTarget);
    const amount = refundAmount === '' ? undefined : Number(refundAmount);
    if (amount !== undefined && (!Number.isFinite(amount) || amount <= 0)) {
      setRefundError('Enter a refund amount greater than 0, or leave it blank for a full refund.');
      return;
    }
    const original = recordAmount(refundTarget);
    if (amount !== undefined && original !== null && amount > original) {
      setRefundError(`Refund amount cannot be more than the original ${formatMoney(original, recordCurrency(refundTarget))}.`);
      return;
    }
    if (!refundKeyRef.current) {
      refundKeyRef.current = `admin-refund-${paymentId}-${amount ?? 'full'}-${Date.now()}`;
    }
    refundInFlightRef.current = true;
    setRefundBusy(true);
    setRefundError('');
    try {
      const result = await adminDataService.refundPayment(paymentId, {
        amount,
        reason: refundReason,
        note: refundNote.trim() || undefined,
        idempotencyKey: refundKeyRef.current
      });
      const refund = result?.refund || result?.data || result;
      const refundId = refund && typeof refund === 'object' ? recordId(refund) : '';
      setNotice(
        result?.message ||
        `Refund submitted for payment ${paymentId}${refundId ? ` (refund ${refundId})` : ''}.`
      );
      setRefundTarget(null);
      refundKeyRef.current = '';
      refreshAll();
    } catch (err) {
      // Keep the modal and the same idempotency key: a manual retry after a
      // network error can be deduped by the backend instead of refunding twice.
      setRefundError(err.message || 'Refund failed. No refund was confirmed.');
    } finally {
      refundInFlightRef.current = false;
      setRefundBusy(false);
    }
  };

  const activeTab = TABS.find((t) => t.key === tab) || TABS[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[32px] font-bold text-slate-900 tracking-tight leading-tight">Payments</h1>
          <p className="text-[13.5px] text-slate-500 mt-1">
            Order payments, memberships, Connect onboarding, payouts, refunds and manual transactions.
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

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 flex items-start justify-between gap-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss" className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Financial summary (dynamic; "—" when the backend does not report a figure) */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
          {SUMMARY_CARDS.map((card) => {
            const value = summaryValue(summary, card.keys);
            return (
              <div key={card.label} className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs">
                <div className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                  {value === null ? '—' : card.money ? formatMoney(value, summary?.currency || 'USD') : value.toLocaleString()}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">{card.label}</p>
              </div>
            );
          })}
        </div>
        {summaryError && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
            Financial summary unavailable: {summaryError}
          </p>
        )}
      </div>

      {/* Record-type tabs */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => { setTab(t.key); setStatus('all'); setPage(1); }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
              tab === t.key
                ? 'bg-[#2361E9] border-[#2361E9] text-white shadow-2xs'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="relative flex-1 w-full md:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search customer, studio, order or Stripe ID"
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
              {(STATUS_OPTIONS[tab] || []).map((s) => (
                <option key={s} value={s}>{prettyStatus(s)}</option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div className="m-5 mb-0 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Could not load {activeTab.label.toLowerCase()}: {error}</span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-6">RECORD</th>
                <th className="py-3.5 px-6">CUSTOMER / STUDIO</th>
                <th className="py-3.5 px-6">REFERENCE</th>
                <th className="py-3.5 px-6">AMOUNT</th>
                <th className="py-3.5 px-6">STATUS</th>
                <th className="py-3.5 px-6 text-right">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                    Loading {activeTab.label.toLowerCase()}…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200/60 flex items-center justify-center mb-3">
                        <CreditCard className="w-6 h-6 stroke-[1.5]" />
                      </div>
                      <p className="font-semibold text-slate-700 text-sm">No {activeTab.label.toLowerCase()} found</p>
                      <p className="text-xs text-slate-400 mt-1 max-w-sm">
                        {error
                          ? 'The backend did not return records for this view. See the error above.'
                          : search || status !== 'all'
                            ? 'No records match your search or status filter.'
                            : 'Records will appear here when the backend reports them.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((record, index) => {
                  const id = recordId(record);
                  const statusText = recordStatus(record) ||
                    (tab === 'connect'
                      ? (firstValue(record, ['detailsSubmitted', 'details_submitted']) ? 'submitted' : 'not_started')
                      : '');
                  return (
                    <tr key={id || index} className="hover:bg-slate-50/60 transition align-top">
                      <td className="py-4 px-6">
                        <span className="font-bold text-slate-900 block break-all">{id || '—'}</span>
                        <span className="text-[11.5px] text-slate-400 block mt-0.5">
                          {prettyStatus(recordType(record, tab === 'all' ? 'payment' : tab))} · {formatDateTime(recordDate(record))}
                        </span>
                        <span className="text-[11.5px] text-slate-400 block mt-0.5 break-words">{detailText(record, tab)}</span>
                      </td>
                      <td className="py-4 px-6">
                        <span className="font-semibold text-slate-800 block">{partyName(record)}</span>
                        {partyEmail(record) && (
                          <span className="text-[11.5px] text-slate-400 block mt-0.5 break-all">{partyEmail(record)}</span>
                        )}
                      </td>
                      <td className="py-4 px-6 text-slate-600 break-all">{referenceText(record)}</td>
                      <td className="py-4 px-6 font-bold text-slate-900 whitespace-nowrap">
                        {tab === 'connect' ? '—' : formatRecordMoney(record)}
                      </td>
                      <td className="py-4 px-6">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${statusBadgeClass(statusText)}`}>
                          {prettyStatus(statusText)}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-right">
                        {isRefundable(record, tab) ? (
                          <button
                            type="button"
                            onClick={() => openRefund(record)}
                            className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition cursor-pointer"
                          >
                            Refund
                          </button>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>{total} {total === 1 ? 'record' : 'records'} · Page {page} of {totalPages}</span>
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

      {/* Refund confirmation */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="refund-title">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="refund-title" className="text-base font-bold text-slate-900">Refund this payment?</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Payment {recordId(refundTarget)} · {partyName(refundTarget)} · original {formatRecordMoney(refundTarget)}.
                  This sends a real refund request to the backend/Stripe.
                </p>
              </div>
              <button type="button" disabled={refundBusy} onClick={() => setRefundTarget(null)} aria-label="Close" className="text-slate-400 hover:text-slate-700 cursor-pointer disabled:opacity-40">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label htmlFor="refund-amount" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Refund amount ({recordCurrency(refundTarget)}) — blank means full refund
              </label>
              <input
                id="refund-amount"
                type="number"
                min="0"
                step="0.01"
                value={refundAmount}
                disabled={refundBusy}
                onChange={(e) => { setRefundAmount(e.target.value); refundKeyRef.current = ''; }}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="refund-reason" className="block text-xs font-semibold text-slate-700 mb-1.5">Reason</label>
              <select
                id="refund-reason"
                value={refundReason}
                disabled={refundBusy}
                onChange={(e) => setRefundReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none bg-white cursor-pointer"
              >
                <option value="requested_by_customer">Requested by customer</option>
                <option value="duplicate">Duplicate payment</option>
                <option value="fraudulent">Fraudulent</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="refund-note" className="block text-xs font-semibold text-slate-700 mb-1.5">Note (optional)</label>
              <textarea
                id="refund-note"
                rows={2}
                value={refundNote}
                disabled={refundBusy}
                onChange={(e) => setRefundNote(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg outline-none focus:border-blue-600"
              />
            </div>

            {refundError && (
              <p className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs text-rose-700">{refundError}</p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={refundBusy}
                onClick={() => setRefundTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={refundBusy}
                onClick={submitRefund}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {refundBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {refundBusy ? 'Processing refund…' : 'Confirm refund'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
