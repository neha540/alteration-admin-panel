import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CreditCard, Download, Loader2, RefreshCw, Search } from 'lucide-react';
import { adminDataService } from '../../services/adminDataService';
import StudioMembershipModal from './StudioMembershipModal';
import StudioReviewModal from './StudioReviewModal';
import { downloadCsvFile, ADMIN_SUBSCRIPTION_CSV_HEADERS, formatAdminSubscriptionForCsv } from '../../utils/csvExport';
import {
  cancelAtPeriodEnd, firstValue, formatDateTime, formatMoney,
  formatRecordMoney, membershipStatusInfo, partyEmail, partyName,
  prettyStatus, recordAmount, recordId, recordStatus, statusBadgeClass,
  summaryValue
} from '../../utils/financial';

const PAID_STATUSES = ['active', 'paid', 'complete', 'completed', 'succeeded'];
const ACTIVE_STATUSES = [...PAID_STATUSES, 'trialing'];
const LIMIT = 20;

// Strict membership state from explicit record fields only. An approved
// studio is NOT assumed to have paid.
function studioMembershipState(s) {
  if (s.pilotWaiver || s.waiverApproved || s.waiverGranted) return 'Pilot waiver';
  // Backend-computed effective state first: trialing, paid active, past due,
  // canceled, or expired/basic. Raw flags alone mask an ended trial.
  const info = membershipStatusInfo(s);
  if (info.status === 'trialing') return 'Trialing';
  if (info.status === 'past_due') return 'Past due';
  if (info.status === 'canceled') return 'Canceled';
  if (info.status === 'expired') return 'Expired (basic)';
  if (s.membershipActive === true || info.status === 'active') return 'Paid';
  if (s.membershipActive === false) return 'Payment required (basic)';
  if (s.membershipPaid === true || s.paymentStatus === 'paid' || s.membership === 'Paid') return 'Paid';
  if (s.membership && s.membership !== 'Paid') return s.membership;
  return 'Payment required';
}

export default function SubscriptionsView({ networkSettings }) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [source, setSource] = useState('subscriptions'); // 'subscriptions' | 'studios'
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState(null);
  const [selectedStudio, setSelectedStudio] = useState(null);
  const [reviewingStudio, setReviewingStudio] = useState(null);
  const [actionError, setActionError] = useState('');

  const planFee = networkSettings?.membershipFee;

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    setIsLoading(true);
    setActionError('');
    try {
      const result = await adminDataService.getAdminPayments({
        type: 'subscription',
        status: statusFilter,
        search,
        page,
        limit: LIMIT
      });
      setSource('subscriptions');
      setError('');
      setTotal(result.total);
      setTotalPages(result.totalPages);
      setRows(result.items.map((record) => {
        const status = recordStatus(record) || 'Unknown';
        const studioId = firstValue(record, ['studioId']) ||
          (record.studio && typeof record.studio === 'object' ? record.studio.id : undefined);
        const isLegacy = Boolean(record.legacyActive || record.source === 'legacy');
        const info = membershipStatusInfo(record);
        const isTrial = info.status === 'trialing';
        return {
          key: recordId(record) || `${studioId || partyName(record)}-${status}`,
          record,
          studioId,
          name: partyName(record),
          email: partyEmail(record),
          amountText: formatRecordMoney(record),
          isLegacy,
          isStripe: Boolean(record.isStripeSubscription || record.source === 'stripe'),
          status: isLegacy && info.status === 'active' ? 'Active (legacy)' : info.label,
          statusKey: info.status,
          cancelAtPeriodEnd: info.cancelAtPeriodEnd,
          dateLabel: info.dateLabel,
          nextBilling: info.dateValue,
          expiryDate: info.periodEnd || info.trialEnd || null,
          trialEndsAt: info.trialEnd,
          membershipActive: record.membershipActive ?? record.membershipPaid,
          membershipExpired: info.status === 'expired',
          trialActive: isTrial,
          listing: record.listing || (record.approvalStatus === 'Approved' || record.studioStatus === 'Approved' ? 'Listing live' : undefined),
          rawStudio: {
            ...(record.studio && typeof record.studio === 'object' ? record.studio : {}),
            id: studioId,
            name: partyName(record),
            email: partyEmail(record),
            billingEmail: partyEmail(record),
            approval: record.approvalStatus || record.studioStatus || record.reviewStatus || '',
            status: record.studioStatus || record.approvalStatus || '',
            reviewStatus: record.reviewStatus || record.studioStatus || '',
            listing: record.listing || (record.approvalStatus === 'Approved' || record.studioStatus === 'Approved' ? 'Live' : 'Not live'),
            city: record.city || '',
            address: record.address || '',
            state: record.state || '',
            zip: record.zip || '',
            paidAmount: record.paidAmount,
            membershipCurrency: record.membershipCurrency || record.currencyCode || record.currency,
            currency: record.currency,
            country: record.country,
            membership: ACTIVE_STATUSES.includes(info.status) ? 'Paid' : info.label,
            subscriptionStatus: info.status,
            trialActive: isTrial,
            trialEndsAt: info.trialEnd,
            currentPeriodEnd: info.periodEnd,
            expiryDate: info.periodEnd || info.trialEnd,
            membershipExpired: info.status === 'expired',
            cancelAtPeriodEnd: info.cancelAtPeriodEnd,
            subscriptionId: firstValue(record, ['stripeSubscriptionId', 'subscriptionId', 'id'])
          }
        };
      }));
    } catch (err) {
      // The subscriptions endpoint is not answering: show the real error and
      // fall back to explicit membership fields on real studio records so
      // waivers/membership state stay manageable. No figures are invented.
      setError(err.message || 'Could not load subscription records.');
      try {
        const studios = await adminDataService.getStudios();
        const all = (Array.isArray(studios) ? studios : []).map((s) => {
          const status = studioMembershipState(s);
          const paidAmount = s.paidAmount || s.membershipFee || s.subscriptionFee;
          return {
            key: s.id,
            record: s,
            studioId: s.id,
            name: s.name || '—',
            email: s.email || s.contactEmail || '',
            amountText: paidAmount
            ? formatMoney(paidAmount, s.membershipCurrency || s.currency || s.currencyCode || 'USD')
            : (planFee ? `${formatMoney(planFee)} plan` : '—'),
            status,
            statusKey: membershipStatusInfo(s).status,
            cancelAtPeriodEnd: cancelAtPeriodEnd(s),
            dateLabel: membershipStatusInfo(s).dateLabel,
            trialEndsAt: s.trialEndsAt || null,
            nextBilling: membershipStatusInfo(s).dateValue || s.membershipExpiryDate || s.nextBillingDate || s.membershipCurrentPeriodEnd || s.currentPeriodEnd || s.trialEndsAt || null,
            listing: s.status === 'Approved' ? 'Listing live' : 'Listing not live',
            rawStudio: {
              ...s,
              approval: s.status || s.reviewStatus || '',
              listing: s.status === 'Approved' ? 'Live' : 'Not live',
              billingEmail: s.email || s.contactEmail || '',
              membership: status,
              subscriptionStatus: membershipStatusInfo(s).status,
              trialActive: membershipStatusInfo(s).status === 'trialing',
              cancelAtPeriodEnd: cancelAtPeriodEnd(s)
            }
          };
        });
        const filtered = all.filter((row) => {
          if (statusFilter !== 'all') {
            const wanted = statusFilter.toLowerCase();
            const actual = row.status.toLowerCase();
            const matches = wanted === 'active'
              ? PAID_STATUSES.includes(actual) || row.statusKey === 'active'
              : row.statusKey === wanted || actual === wanted ||
                (wanted === 'trialing' && actual.startsWith('trial')) ||
                (wanted === 'expired' && actual.startsWith('expired')) ||
                (wanted === 'past_due' && (actual === 'past due' || actual === 'payment required')) ||
                (wanted === 'inactive' && (row.statusKey === 'inactive' || actual.startsWith('payment required')));
            if (!matches) return false;
          }
          if (search) {
            const q = search.trim().toLowerCase();
            return row.name.toLowerCase().includes(q) || row.email.toLowerCase().includes(q);
          }
          return true;
        });
        setSource('studios');
        setTotal(filtered.length);
        setTotalPages(Math.max(1, Math.ceil(filtered.length / LIMIT)));
        setRows(filtered.slice((page - 1) * LIMIT, page * LIMIT));
      } catch (studioErr) {
        setRows([]);
        setTotal(0);
        setTotalPages(1);
      }
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, search, page, planFee]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let cancelled = false;
    adminDataService.getPaymentSummary()
      .then((data) => { if (!cancelled) setSummary(data); })
      .catch(() => { if (!cancelled) setSummary(null); });
    return () => { cancelled = true; };
  }, []);

  const paidOnPage = rows.filter((r) => PAID_STATUSES.includes(r.status.toLowerCase()) || r.statusKey === 'active').length;
  const waiverOnPage = rows.filter((r) => r.status === 'Pilot waiver').length;
  const summaryActive = summaryValue(summary, ['activeSubscriptions', 'activeMemberships', 'paidMemberships', 'subscriptionsActive']);
  const summaryLegacy = summaryValue(summary, ['legacyActiveSubscriptions']);
  const summaryRevenue = summaryValue(summary, ['subscriptionRevenueTotal', 'subscriptionRevenue', 'subscriptionsTotal', 'membershipRevenue', 'monthlyRecurringRevenue', 'mrr']);
  // Page revenue counts Stripe subscriptions only; legacy amounts are not
  // Stripe revenue.
  // Never sum different currencies: page value covers the summary/default
  // currency only (backend revenueByCurrency has the per-currency totals).
  const pageRevenueCurrency = String(summary?.currency || 'USD').toUpperCase();
  const pageRevenue = rows
    .filter((r) => r.isStripe && (PAID_STATUSES.includes(r.status.toLowerCase()) || r.statusKey === 'active'))
    .filter((r) => String(r.record?.currency || r.record?.currencyCode || r.record?.membershipCurrency || 'USD').toUpperCase() === pageRevenueCurrency)
    .reduce((sum, r) => sum + (recordAmount(r.record) || 0), 0);

  const handleExport = () => {
    if (!rows.length) return;
    const csvRows = rows.map((r) => formatAdminSubscriptionForCsv({
      ...r.record,
      rawStudio: r.rawStudio,
      fee: r.amountText === '—' ? '' : r.amountText,
      status: r.status
    }));
    downloadCsvFile(`subscriptions_${new Date().toISOString().slice(0, 10)}.csv`, ADMIN_SUBSCRIPTION_CSV_HEADERS, csvRows);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[32px] font-bold text-slate-900 tracking-tight leading-tight">Subscriptions</h1>
          <p className="text-[13.5px] text-slate-500 mt-1">
            Monthly Stripe memberships{planFee ? ` (current plan ${formatMoney(planFee)}/month from network settings)` : ''}: card taken upfront, free trial first, then auto-debit every month until the studio cancels in the Stripe billing portal.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={load}
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${isLoading ? 'animate-spin' : ''}`} />
            <span className="whitespace-nowrap">Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={!rows.length}
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition cursor-pointer disabled:opacity-40"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">Export page</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Subscription records unavailable: {error}
            {source === 'studios' && ' Showing explicit membership state from studio records instead.'}
          </span>
        </div>
      )}
      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{actionError}</div>
      )}

      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="relative flex-1 w-full md:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search studio or membership"
              className="w-full pl-10 pr-3.5 py-2 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs placeholder:text-slate-400"
            />
          </div>
          <div className="flex items-center gap-2 self-end md:self-auto">
            <span className="text-xs text-slate-500">Status</span>
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 outline-none cursor-pointer"
            >
              <option value="all">All memberships</option>
              <option value="active">Active / paid</option>
              <option value="trialing">Trialing</option>
              <option value="past_due">Past due / payment required</option>
              <option value="incomplete">Incomplete</option>
              <option value="canceled">Canceled</option>
              <option value="expired">Expired</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="admin-table w-full min-w-[860px] text-left">
              <colgroup><col style={{ width: '28%' }} /><col style={{ width: '14%' }} /><col style={{ width: '20%' }} /><col style={{ width: '20%' }} /><col style={{ width: '18%' }} /></colgroup>
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-4">STUDIO</th>
                <th className="py-3.5 px-4">AMOUNT</th>
                <th className="py-3.5 px-4">MEMBERSHIP</th>
                <th className="py-3.5 px-4">TRIAL END / EXPIRY</th>
                <th className="py-3.5 px-4 text-right">MANAGE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-14 text-center text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                    Loading memberships…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-14 text-center">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200/60 flex items-center justify-center mb-3">
                        <CreditCard className="w-6 h-6 stroke-[1.5]" />
                      </div>
                      <p className="font-semibold text-slate-700 text-sm">No studio memberships found</p>
                      <p className="text-xs text-slate-400 mt-1 max-w-sm">
                        {search || statusFilter !== 'all'
                          ? 'No memberships match your search or status filter.'
                          : 'Membership subscription records will appear here when studios subscribe.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/60 transition">
                    <td className="py-4 px-4">
                      <span className="font-bold text-slate-900 block text-xs sm:text-[13px]">{row.name}</span>
                      <span className="text-[11.5px] text-slate-400 block mt-0.5 break-all">
                        {[row.listing, row.email].filter(Boolean).join(' · ') || '—'}
                      </span>
                    </td>
                    <td className="py-4 px-4">
                      <span className="font-bold text-slate-900">{row.amountText}</span>
                      <span className="text-[11px] text-slate-400 block mt-0.5">per month</span>
                    </td>
                    <td className="py-4 px-4">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${statusBadgeClass(row.status)}`}>
                        {prettyStatus(row.status)}
                      </span>
                      {row.cancelAtPeriodEnd && (
                        <span className="text-[11px] text-amber-700 block mt-1">Cancels at period end</span>
                      )}
                    </td>
                    <td className="py-4 px-4 text-slate-600">
                      {row.dateLabel && <span className="text-[11px] text-slate-400 block">{row.dateLabel}</span>}
                      {row.nextBilling ? formatDateTime(row.nextBilling) : '—'}
                    </td>
                    <td className="py-4 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedStudio(row.rawStudio)}
                        className="px-3.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition cursor-pointer"
                      >
                        Manage membership
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            {total} {total === 1 ? 'membership' : 'memberships'} · Page {page} of {totalPages}
            {source === 'studios' ? ' · from studio records' : ' · from subscription records'}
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

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-2xs">
          <div className="text-2xl sm:text-[32px] font-bold text-slate-900 tracking-tight leading-none">
            {summaryActive !== null ? summaryActive.toLocaleString() : paidOnPage}
          </div>
          <p className="text-xs text-slate-500 mt-2.5">
            {summaryActive !== null
              ? `Active Stripe subscriptions${summaryLegacy ? ` (+${summaryLegacy} legacy, not Stripe)` : ''}`
              : 'Active / paid memberships on this page'}
          </p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-2xs">
          <div className="text-2xl sm:text-[32px] font-bold text-slate-900 tracking-tight leading-none">
            {formatMoney(summaryRevenue !== null ? summaryRevenue : pageRevenue, summary?.currency || 'USD')}
          </div>
          <p className="text-xs text-slate-500 mt-2.5">
            {summaryRevenue !== null ? 'Stripe subscription revenue (backend summary)' : 'Stripe plan value on this page'}
          </p>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-2xs">
          <div className="text-2xl sm:text-[32px] font-bold text-slate-900 tracking-tight leading-none">
            {waiverOnPage}
          </div>
          <p className="text-xs text-slate-500 mt-2.5">Approved pilot waivers on this page</p>
        </div>
      </div>

      {selectedStudio && (
        <StudioMembershipModal
          studio={selectedStudio}
          networkSettings={networkSettings}
          onClose={() => setSelectedStudio(null)}
          onReviewStudio={(studioToReview) => {
            // Keep Membership details mounted underneath so Studio
            // review's back arrow returns to it (bug 115); its X
            // closes the whole flow.
            setReviewingStudio(studioToReview);
          }}
          onGrantWaiver={async (studioId) => {
            // Throws on failure so the modal can show the real error and stay open.
            await adminDataService.updateStudio(studioId, { membership: 'Paid', pilotWaiver: true });
            setSelectedStudio(null);
            load();
          }}
        />
      )}

      {reviewingStudio && (
        <StudioReviewModal
          studio={reviewingStudio}
          networkSettings={networkSettings}
          onBack={() => setReviewingStudio(null)}
          onClose={() => { setReviewingStudio(null); setSelectedStudio(null); }}
          onApprove={async (id) => {
            try {
              await adminDataService.updateStudio(id, { status: 'Approved' });
              load();
            } catch (err) {
              setActionError(err.message || 'Could not approve this studio.');
            }
            setReviewingStudio(null);
            setSelectedStudio(null);
          }}
          onSuspend={async (id) => {
            await adminDataService.updateStudioStatus(id, 'Suspended');
            // Reflect the suspended state at once so reopening the same
            // studio shows Suspended / Reactivate, not Suspend again.
            setRows((prev) => prev.map((row) => (String(row.studioId) === String(id)
              ? { ...row, listing: 'Listing not live', rawStudio: { ...row.rawStudio, status: 'Suspended', reviewStatus: 'Suspended', approval: 'Suspended', listing: 'Not live' } }
              : row)));
            load();
            setReviewingStudio(null);
            setSelectedStudio(null);
          }}
          onDecline={async (id) => {
            try {
              await adminDataService.updateStudio(id, { status: 'Declined' });
              load();
            } catch (err) {
              setActionError(err.message || 'Could not decline this studio.');
            }
            setReviewingStudio(null);
            setSelectedStudio(null);
          }}
          onGrantWaiver={async (id) => {
            try {
              await adminDataService.updateStudio(id, { membership: 'Paid', pilotWaiver: true });
              load();
            } catch (err) {
              setActionError(err.message || 'Could not grant the waiver.');
            }
            setReviewingStudio(null);
            setSelectedStudio(null);
          }}
        />
      )}
    </div>
  );
}
