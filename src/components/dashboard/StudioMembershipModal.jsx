import React, { useEffect, useRef, useState } from 'react';
import { Download, Loader2, X } from 'lucide-react';
import { adminDataService } from '../../services/adminDataService';
import { downloadReceipt } from '../../utils/receipt';
import {
  formatDateTime, formatMoney, formatRecordMoney, isMembershipRecord,
  membershipStatusInfo, prettyStatus, recordDate, recordId, recordStatus,
  statusBadgeClass
} from '../../utils/financial';

export default function StudioMembershipModal({
  studio,
  networkSettings,
  onClose,
  onReviewStudio,
  onGrantWaiver
}) {
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [waiverBusy, setWaiverBusy] = useState(false);
  const [waiverError, setWaiverError] = useState('');
  const waiverInFlightRef = useRef(false);

  const currentStudio = studio || {};
  const studioId = currentStudio.id || currentStudio.studioId;
  const billingEmail = currentStudio.billingEmail || currentStudio.email || currentStudio.contactEmail || '';
  const locationText = currentStudio.location ||
    [currentStudio.address, currentStudio.city, [currentStudio.state, currentStudio.zip].filter(Boolean).join(' ')]
      .filter(Boolean).join(', ') || '—';

  const hasWaiver = Boolean(currentStudio.pilotWaiver || currentStudio.waiverApproved || currentStudio.waiverGranted);
  const info = membershipStatusInfo(currentStudio);
  const isTrial = info.status === 'trialing';
  const isExpired = info.status === 'expired';
  const isPastDue = info.status === 'past_due';
  const isCanceled = info.status === 'canceled';
  const isPaid = info.status === 'active' || currentStudio.membershipActive === true;
  const membershipStatus = hasWaiver && !isPaid && !isTrial
    ? 'Pilot waiver'
    : isTrial
      ? 'Trialing'
      : isPaid
        ? 'Active'
        : info.label;
  const expiryRaw = info.dateValue || currentStudio.membershipExpiryDate || currentStudio.expiryDate ||
    currentStudio.currentPeriodEnd || currentStudio.membershipCurrentPeriodEnd ||
    currentStudio.trialEndsAt || null;
  const expiryText = expiryRaw
    ? formatDateTime(expiryRaw) : null;
  const expiryLabel = info.dateLabel ||
    (isTrial ? 'Trial ends' : isExpired ? 'Membership expired' : 'Membership expiry / renewal');

  const approvalStatus = currentStudio.approval || currentStudio.approvalStatus || currentStudio.studioStatus || currentStudio.status || currentStudio.reviewStatus || '—';
  const listingText = currentStudio.listing === 'Live' || currentStudio.listing === 'Listing live'
    ? 'Live'
    : currentStudio.listing === 'Not live' || currentStudio.listing === 'Listing not live'
      ? 'Not live'
      : approvalStatus === 'Approved' ? 'Live' : 'Not live';

  const planFee = currentStudio.fee || currentStudio.membershipFee || currentStudio.subscriptionFee || networkSettings?.membershipFee;
  const paidAmount = currentStudio.paidAmount;
  const studioCurrency = currentStudio.membershipCurrency || currentStudio.currencyCode ||
    currentStudio.currency || currentStudio.pricing?.currencyCode || 'USD';

  useEffect(() => {
    let cancelled = false;
    const search = billingEmail || studioId || currentStudio.name;
    if (!search) {
      setHistory([]);
      return undefined;
    }
    setHistoryLoading(true);
    setHistoryError('');
    // Payment history = actual membership payment records for this studio
    // (same records as Membership Payments), not the one-row subscription
    // summary whose amount is only the studio's recorded paidAmount.
    adminDataService.getAdminPayments({ type: 'membership', studioId: studioId || undefined, search: studioId ? undefined : search, page: 1, limit: 50 })
      .then((result) => {
        if (cancelled) return;
        // Keep only records that actually belong to this studio when the
        // backend returns identifying fields; never show another studio's
        // payment as this studio's receipt.
        const mine = result.items.filter(isMembershipRecord).filter((record) => {
          const recordStudioId = record.studioId || (record.studio && typeof record.studio === 'object' ? record.studio.id : undefined);
          const recordEmail = record.studioEmail || record.billingEmail || record.email ||
            (record.studio && typeof record.studio === 'object' ? record.studio.email : undefined);
          if (recordStudioId && studioId) return String(recordStudioId) === String(studioId);
          if (recordEmail && billingEmail) return String(recordEmail).toLowerCase() === billingEmail.toLowerCase();
          return true;
        });
        setHistory(mine);
      })
      .catch((err) => {
        if (!cancelled) {
          setHistory([]);
          setHistoryError(err.message || 'Could not load payment history.');
        }
      })
      .finally(() => { if (!cancelled) setHistoryLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studioId, billingEmail]);

  const handleDownloadReceipt = (record) => {
    downloadReceipt({
      title: 'Studio Membership Receipt',
      receiptNumber: recordId(record) || '—',
      status: prettyStatus(recordStatus(record)),
      amount: formatRecordMoney(record),
      rows: [
        ['Studio', currentStudio.name || 'Studio Partner'],
        ['Location', locationText],
        ['Billing email', billingEmail || '—'],
        ['Plan', 'Studio Partner membership'],
        ['Payment date', formatDateTime(recordDate(record))]
      ],
      note: 'Issued by Alteration Connect for the studio membership fee.'
    });
  };

  const handleGrantWaiver = async () => {
    if (!onGrantWaiver || !studioId || waiverInFlightRef.current) return;
    waiverInFlightRef.current = true;
    setWaiverBusy(true);
    setWaiverError('');
    try {
      await onGrantWaiver(studioId);
    } catch (err) {
      setWaiverError(err.message || 'Could not grant the pilot waiver.');
    } finally {
      waiverInFlightRef.current = false;
      setWaiverBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 z-50 overflow-y-auto select-none font-['Arial',sans-serif]">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200/80 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-bold text-slate-900">Membership details</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-500 hover:text-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{currentStudio.name || 'Studio'}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{locationText}</p>
          </div>

          <div className="space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-500 font-medium">Membership</span>
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${statusBadgeClass(membershipStatus)}`}>
                {membershipStatus}
              </span>
            </div>
            {expiryText && (
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <span className="text-slate-500 font-medium">
                  {expiryLabel}
                </span>
                <span className="font-bold text-slate-900">{expiryText}</span>
              </div>
            )}
            {info.cancelAtPeriodEnd && (
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <span className="text-slate-500 font-medium">Cancellation</span>
                <span className="font-bold text-amber-700">Cancels at period end</span>
              </div>
            )}
            {(isTrial || isPaid) && !info.cancelAtPeriodEnd && (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {isTrial
                  ? 'Card is on file from Stripe Checkout. The monthly fee auto-debits when the trial ends, then every month until the studio cancels in the Stripe billing portal.'
                  : 'The monthly fee auto-debits from the card on file until the studio cancels in the Stripe billing portal.'}
              </p>
            )}
            {isPastDue && (
              <p className="text-[11px] text-rose-600 leading-relaxed">The latest auto-debit failed. The studio must update its card in the Stripe billing portal.</p>
            )}
            {isCanceled && (
              <p className="text-[11px] text-slate-500 leading-relaxed">Subscription canceled. The studio is on the basic listing unless it subscribes again.</p>
            )}
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-500 font-medium">Monthly plan fee</span>
              <span className="font-bold text-slate-900">{planFee ? formatMoney(planFee, studioCurrency) : '—'}</span>
            </div>
            {paidAmount !== undefined && paidAmount !== null && paidAmount !== '' && (
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <span className="text-slate-500 font-medium">Recorded paid amount</span>
                <span className="font-bold text-slate-900">{formatMoney(paidAmount, studioCurrency)}</span>
              </div>
            )}
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-500 font-medium">Studio approval</span>
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${statusBadgeClass(approvalStatus)}`}>
                {prettyStatus(approvalStatus)}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-500 font-medium">Public listing</span>
              <span className={`font-semibold ${listingText === 'Live' ? 'text-emerald-600' : 'text-slate-400'}`}>
                {listingText}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-500 font-medium">Billing email</span>
              <span className="font-medium text-slate-800 break-all">{billingEmail || 'No email recorded'}</span>
            </div>
            {currentStudio.subscriptionId && (
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <span className="text-slate-500 font-medium">Subscription ID</span>
                <span className="font-medium text-slate-800 break-all">{currentStudio.subscriptionId}</span>
              </div>
            )}
          </div>

          <div className="space-y-3 pt-2">
            <h4 className="text-xs font-bold text-slate-900">Subscription payment history</h4>
            {historyLoading ? (
              <div className="space-y-2" aria-label="Loading payment history">
                <p className="text-xs text-slate-500 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Loading payment history…
                </p>
                {[0, 1].map((i) => (
                  <div key={i} className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 animate-pulse">
                    <div className="h-3 w-2/5 rounded bg-slate-200" />
                    <div className="mt-2 h-2.5 w-3/5 rounded bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : historyError ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
                Payment history unavailable: {historyError}
              </p>
            ) : history.length === 0 ? (
              <p className="text-xs text-slate-500 rounded-xl border border-slate-200/80 bg-slate-50/50 px-3.5 py-3">
                No subscription payment records were returned for this studio.
              </p>
            ) : (
              <div className="space-y-2">
                {history.map((record, index) => (
                  <div
                    key={recordId(record) || index}
                    className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-xs text-slate-900 block font-mono break-all">
                        {recordId(record) || '—'}
                      </span>
                      <span className="text-[11px] text-slate-400 block mt-0.5">
                        {formatDateTime(recordDate(record))} · {prettyStatus(recordStatus(record))}
                        {['trialing', 'open', 'pending', 'processing'].includes(String(recordStatus(record)).toLowerCase()) &&
                          ' · subscription state, no payment taken yet'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-bold text-xs text-slate-900">{formatRecordMoney(record)}</span>
                      <button
                        type="button"
                        onClick={() => handleDownloadReceipt(record)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-white text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Receipt</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {waiverError && (
            <p className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs text-rose-700">{waiverError}</p>
          )}

          <div className="pt-2 flex flex-wrap justify-end gap-2">
            {onGrantWaiver && studioId && !isPaid && !hasWaiver && (
              <button
                type="button"
                disabled={waiverBusy}
                onClick={handleGrantWaiver}
                className="px-5 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg transition shadow-2xs cursor-pointer inline-flex items-center gap-2 disabled:opacity-50"
              >
                {waiverBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {waiverBusy ? 'Granting waiver…' : 'Grant pilot waiver'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (onReviewStudio) onReviewStudio(currentStudio);
                else onClose();
              }}
              className="px-5 py-2.5 bg-[#0E3F48] hover:bg-[#0A333C] text-white text-xs font-semibold rounded-lg transition shadow-xs cursor-pointer"
            >
              View studio
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
