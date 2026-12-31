import { isAwaitingReview } from '../../utils/studioReview';
import React, { useState, useEffect, useCallback } from 'react';
import { 
  Briefcase, 
  Check, 
  CheckCircle2, 
  AlertCircle,
  AlertTriangle,
  RotateCw,
  ArrowRight
} from 'lucide-react';
import { adminDataService } from '../../services/adminDataService';
import StudioReviewModal from './StudioReviewModal';
import StudioApprovedScreen from './StudioApprovedScreen';
import { formatMoney, membershipStatusInfo, summaryValue } from '../../utils/financial';
import { computeTerritory, sanitizeSpacingMiles, storedStudioCoordinates } from '../../utils/territory';
import { resolveStudioCoordinates } from '../../utils/locationHelper';

export default function OverviewView({ onNavigateTab, networkSettings }) {
  const [studios, setStudios] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [reviewModalStudio, setReviewModalStudio] = useState(null);
  const [approvedModalData, setApprovedModalData] = useState(null);
  const [liveSettings, setLiveSettings] = useState(networkSettings || null);
  const [financialSummary, setFinancialSummary] = useState(null);
  const [financialError, setFinancialError] = useState('');
  const [resolvedCoords, setResolvedCoords] = useState({});

  useEffect(() => {
    if (networkSettings) setLiveSettings(networkSettings);
  }, [networkSettings]);

  useEffect(() => {
    const handleSettingsUpdated = (e) => {
      if (e?.detail) setLiveSettings(e.detail);
    };
    window.addEventListener('admin_settings_updated', handleSettingsUpdated);
    return () => window.removeEventListener('admin_settings_updated', handleSettingsUpdated);
  }, []);

  // Fetch all live data dynamically
  const loadOverviewData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [studiosData, ticketsData, customersData, summaryData] = await Promise.allSettled([
        adminDataService.getStudios(),
        adminDataService.getSupportTickets(),
        adminDataService.getCustomers(),
        adminDataService.getPaymentSummary()
      ]);

      if (summaryData.status === 'fulfilled' && summaryData.value) {
        setFinancialSummary(summaryData.value);
        setFinancialError('');
      } else if (summaryData.status === 'rejected') {
        setFinancialSummary(null);
        setFinancialError(summaryData.reason?.message || 'Financial summary unavailable.');
      }

      if (studiosData.status === 'fulfilled' && Array.isArray(studiosData.value)) {
        setStudios(studiosData.value);
      }

      if (ticketsData.status === 'fulfilled' && Array.isArray(ticketsData.value)) {
        setTickets(ticketsData.value);
      }

      if (customersData.status === 'fulfilled' && Array.isArray(customersData.value)) {
        setCustomers(customersData.value);
      }
    } catch (err) {
      console.warn('Error loading dynamic overview data:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverviewData();

    // Listen for studio updates triggered by other views
    const handleStudiosUpdated = () => {
      loadOverviewData();
    };

    window.addEventListener('admin_studios_updated', handleStudiosUpdated);

    // Periodic live sync every 15 seconds (avoid saturating network during studio approval)
    const interval = setInterval(() => {
      loadOverviewData();
    }, 15000);

    return () => {
      window.removeEventListener('admin_studios_updated', handleStudiosUpdated);
      clearInterval(interval);
    };
  }, [loadOverviewData]);

  // Resolve missing coordinates the same way the studio review dialog
  // does, so both surfaces compute the territory verdict from one source.
  const studioIdsKey = studios.map((s) => s.id).join(',');
  useEffect(() => {
    let mounted = true;
    const missing = studios.filter((s) => s?.id && !storedStudioCoordinates(s) && !resolvedCoords[s.id]);
    if (!missing.length) return undefined;
    Promise.all(missing.map(async (s) => {
      try {
        const coords = await resolveStudioCoordinates(s);
        return coords ? [s.id, coords] : null;
      } catch { return null; }
    })).then((entries) => {
      if (!mounted) return;
      const found = entries.filter(Boolean);
      if (found.length) setResolvedCoords((prev) => ({ ...prev, ...Object.fromEntries(found) }));
    });
    return () => { mounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studioIdsKey]);

  // Dynamic calculations
  const pendingStudios = studios.filter(isAwaitingReview);

  const liveStudios = studios.filter(s => 
    s.status === 'Approved' || 
    s.reviewStatus === 'Approved'
  );

  const spacingMiles = sanitizeSpacingMiles(liveSettings?.studioSpacing || networkSettings?.studioSpacing);
  const territoryById = {};
  for (const studio of studios) {
    territoryById[studio.id] = computeTerritory(studio, studios, spacingMiles, resolvedCoords);
  }
  const conflictStudios = studios.filter(s => territoryById[s.id]?.hasConflict);
  const hasTerritoryConflict = conflictStudios.length > 0;

  const openTickets = tickets.filter(t => t.status === 'Open' || t.status === 'open');

  const currentSpacing = spacingMiles;
  // Financial figures come only from the backend summary; never estimated
  // from studio count x plan fee.
  const totalCollected = summaryValue(financialSummary, ['membershipRevenueTotal', 'subscriptionRevenueTotal', 'membershipRevenue', 'subscriptionRevenue', 'subscriptionsTotal', 'totalCollected']);
  const financialCards = [
    { label: 'Membership revenue', value: totalCollected },
    { label: 'Active subscriptions', value: summaryValue(financialSummary, ['activeSubscriptions', 'activeMemberships', 'paidMemberships', 'subscriptionsActive', 'activeCount']), count: true },
    { label: 'Trialing', value: summaryValue(financialSummary, ['trialingSubscriptions', 'trialingCount', 'trialSubscriptions', 'freeTrialCount', 'trialsActive']), count: true },
    { label: 'Past due', value: summaryValue(financialSummary, ['pastDueSubscriptions', 'pastDueCount', 'past_dueCount']), count: true },
    { label: 'Canceled / expired', value: summaryValue(financialSummary, ['canceledSubscriptions', 'cancelledSubscriptions', 'expiredSubscriptions', 'canceledOrExpiredCount', 'expiredCount']), count: true },
    { label: 'Inactive', value: summaryValue(financialSummary, ['inactiveSubscriptions', 'inactiveCount']), count: true },
    { label: 'Failed membership payments', value: summaryValue(financialSummary, ['failedPaymentsCount', 'failedCount', 'failedPayments']), count: true }
  ];
  const customersCount = customers.length;

  // Format helpers
  const getStudioLocation = (studio) => {
    if (studio.address) {
      return studio.zip ? `${studio.address} · PIN ${studio.zip}` : studio.address;
    }
    if (studio.location) return studio.location;
    const parts = [studio.city, studio.state && studio.state !== 'TX' ? studio.state : ''].filter(Boolean).join(', ');
    if (parts && studio.zip) return `${parts} · PIN ${studio.zip}`;
    if (parts) return parts;
    return studio.city || 'Partner Studio';
  };

  const getStudioStatusText = (studio) => {
    const territory = territoryById[studio.id] || computeTerritory(studio, studios, spacingMiles, resolvedCoords);
    const info = membershipStatusInfo(studio);
    const territoryText = territory.verdict === 'conflict'
      ? `Territory conflict — ${territory.detail}`
      : territory.label;
    const membershipText = info.status === 'trialing'
      ? `Trialing${info.trialEnd ? ` (trial ends ${new Date(info.trialEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})` : ''}`
      : info.status === 'active' ? 'Membership active'
      : info.status === 'past_due' ? 'Membership past due'
      : info.status === 'canceled' ? 'Membership canceled'
      : info.status === 'expired' ? 'Membership expired'
      : 'Not paid';
    return `${territoryText} · ${membershipText}`;
  };

  // Studio modal handlers
  const handleApproveStudio = async (studioId) => {
    // Loading state first: never flash an old/default password.
    setApprovedModalData({ studio: reviewModalStudio, credentials: null, loading: true });
    let result = null;
    try {
      result = await adminDataService.updateStudioStatus(studioId, 'Approved', false);
    } catch (err) {
      console.warn('Backend update failed, applying local state update:', err);
    }
    const current = studios.find(s => s.id === studioId) || reviewModalStudio;
    setStudios(prev => prev.map(s => s.id === studioId ? { ...s, status: 'Approved', reviewStatus: 'Approved', hasConflict: false } : s));
    setReviewModalStudio(null);
    window.dispatchEvent(new Event('admin_studios_updated'));

    if (result && result.credentials?.password) {
      setApprovedModalData({ studio: result.studio || current, credentials: result.credentials });
    } else {
      // No credentials came back (studio was already approved before
      // unique passwords existed). Never invent/show a placeholder
      // password - regenerate a real one, or show the error.
      try {
        const regen = await adminDataService.regenerateStudioTemporaryPassword(studioId);
        setApprovedModalData({ studio: regen.studio || current, credentials: regen.credentials });
      } catch (err) {
        setApprovedModalData(null);
        alert(err?.message || 'Studio approved, but a temporary password could not be generated. Open Manage and use Regenerate temporary password.');
      }
    }
  };

  const handleGrantWaiver = async (studioId) => {
    try {
      await adminDataService.updateStudio(studioId, { membership: 'Paid', pilotWaiver: true });
    } catch (err) {
      console.warn('Waiver update failed, applying locally:', err);
    }
    setStudios(prev => prev.map(s => s.id === studioId ? { ...s, membership: 'Paid' } : s));
    window.dispatchEvent(new Event('admin_studios_updated'));
  };

  const handleSuspendStudio = async (studioId) => {
    try {
      await adminDataService.updateStudioStatus(studioId, 'Suspended', false);
    } catch (err) {
      console.warn('Suspend failed, applying locally:', err);
    }
    setStudios(prev => prev.map(s => s.id === studioId ? { ...s, status: 'Suspended', reviewStatus: 'Suspended' } : s));
    setReviewModalStudio(null);
    window.dispatchEvent(new Event('admin_studios_updated'));
  };

  return (
    <div className="space-y-6">
      {/* Title & Subheading matching Image 11 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-[32px] font-bold text-slate-900 tracking-tight leading-tight">
            Overview
          </h1>
          <p className="text-[13.5px] text-slate-500 font-normal mt-1 leading-relaxed">
            Review applications and keep the network running.
          </p>
        </div>

        {/* Live sync pill badge */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/60 text-[11px] font-semibold text-emerald-700">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>Live network sync</span>
          </div>

          <button
            type="button"
            onClick={loadOverviewData}
            title="Refresh network data"
            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-500 hover:text-slate-800 transition cursor-pointer"
          >
            <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
          </button>
        </div>
      </div>

      {/* Grid: Left Applications (approx 65%), Right Support & Spacing (approx 35%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        
        {/* Left Column: Applications to review */}
        <div className="lg:col-span-7 xl:col-span-8 min-w-0 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-2xs">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Applications to review
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {pendingStudios.length} {pendingStudios.length === 1 ? 'awaiting review' : 'awaiting review'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab && onNavigateTab('studios')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition cursor-pointer inline-flex items-center gap-1"
            >
              <span>View all</span>
              <span>→</span>
            </button>
          </div>

          {/* Applications List or Skeleton or Empty State */}
          {isLoading && studios.length === 0 ? (
            <div className="divide-y divide-slate-100 animate-pulse">
              {[1, 2].map(k => (
                <div key={k} className="py-4 flex items-center justify-between">
                  <div className="space-y-2">
                    <div className="h-4 bg-slate-200 rounded w-40" />
                    <div className="h-3 bg-slate-100 rounded w-28" />
                  </div>
                  <div className="h-8 bg-slate-100 rounded-lg w-20" />
                </div>
              ))}
            </div>
          ) : pendingStudios.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div className="w-10 h-10 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <Check className="w-5 h-5 stroke-[2.5]" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                All caught up
              </h3>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                There are no studio applications waiting for review. All registered studios in the network have been reviewed.
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab && onNavigateTab('studios')}
                className="mt-2 text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                View studio directory
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingStudios.map((studio) => {
                const isConflict = Boolean(territoryById[studio.id]?.hasConflict);
                return (
                  <div
                    key={studio.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-center text-slate-500 shrink-0 mt-0.5">
                        <Briefcase className="w-5 h-5 stroke-[1.8]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-sm text-slate-900 min-w-0 max-w-full wrap-anywhere">
                            {studio.name}
                          </h3>
                          {Boolean(studio.membershipPaid === true || studio.paymentStatus === 'paid' || studio.membership === 'Paid') ? (
                            <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                              {studio.paidAmount ? `Paid (${formatMoney(studio.paidAmount, studio.membershipCurrency || studio.currencyCode || studio.currency || 'USD')})` : 'Paid'}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                              Not Paid
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 min-w-0 wrap-anywhere">
                          {getStudioLocation(studio)}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 min-w-0 wrap-anywhere">
                          {getStudioStatusText(studio)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setReviewModalStudio(studio)}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                        !isConflict
                          ? 'bg-[#0E3F48] hover:bg-[#0A333C] text-white shadow-2xs'
                          : 'bg-white border border-slate-300 hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      Review application
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Support & Territory Spacing */}
        <div className="lg:col-span-5 xl:col-span-4 min-w-0 space-y-5">
          {/* Support Card */}
          <div className="min-w-0 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-2xs">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Support
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {openTickets.length} {openTickets.length === 1 ? 'open request' : 'open requests'}
            </p>

            {openTickets.length === 0 ? (
              <div className="my-5 flex items-center gap-2 text-xs text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 stroke-[2.2]" />
                <span>No requests waiting.</span>
              </div>
            ) : (
              <div className="my-5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs text-amber-700 font-semibold">
                  <AlertCircle className="w-4 h-4 text-amber-600 stroke-[2.2]" />
                  <span>{openTickets.length} customer request awaiting response.</span>
                </div>
                {openTickets[0]?.message && (
                  <p className="text-[11.5px] text-slate-500 line-clamp-1 italic pl-6 min-w-0 wrap-anywhere">
                    "{openTickets[0].message}"
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigateTab && onNavigateTab('activity')}
              className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg transition cursor-pointer"
            >
              Open support
            </button>
          </div>

          {/* Territory Spacing Card */}
          <div className="min-w-0 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-2xs">
            {hasTerritoryConflict ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 text-amber-700 border border-amber-200/60 text-xs font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Territory alert</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/60 text-xs font-semibold">
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Territory spacing</span>
              </span>
            )}

            <h3 className="text-lg font-bold text-slate-900 mt-3.5">
              {currentSpacing} miles minimum
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed min-w-0 wrap-anywhere">
              {hasTerritoryConflict
                ? `${conflictStudios[0]?.name || '1 studio applicant'}: ${territoryById[conflictStudios[0]?.id]?.detail || 'within the minimum spacing of an existing studio'}.`
                : 'No territory conflicts from the coordinates recorded so far.'}
            </p>

            <button
              type="button"
              onClick={() => onNavigateTab && onNavigateTab('territories')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition cursor-pointer mt-4 inline-flex items-center gap-1"
            >
              <span>Check territories</span>
              <span>→</span>
            </button>
          </div>
        </div>

      </div>

      {/* Bottom 3-Metric Stats Row Card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-2xs grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100">
        <div 
          onClick={() => onNavigateTab && onNavigateTab('studios')}
          className="pb-4 md:pb-0 md:pr-6 cursor-pointer group hover:bg-slate-50/60 transition p-2 rounded-xl -m-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-3xl font-bold text-slate-900 block tracking-tight">
              {liveStudios.length}
            </span>
            <span className="text-slate-400 group-hover:text-blue-600 transition">
              <ArrowRight className="w-4 h-4" />
            </span>
          </div>
          <span className="text-xs text-slate-500 block mt-1.5 font-medium">
            Live studios
          </span>
        </div>

        <div 
          onClick={() => onNavigateTab && onNavigateTab('payments')}
          className="py-4 md:py-0 md:px-6 cursor-pointer group hover:bg-slate-50/60 transition p-2 rounded-xl -m-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-3xl font-bold text-slate-900 block tracking-tight">
              {totalCollected === null ? '—' : formatMoney(totalCollected, financialSummary?.currency || 'USD')}
            </span>
            <span className="text-slate-400 group-hover:text-blue-600 transition">
              <ArrowRight className="w-4 h-4" />
            </span>
          </div>
          <span className="text-xs text-slate-500 block mt-1.5 font-medium">
            Membership revenue (Stripe)
          </span>
        </div>

        <div 
          onClick={() => onNavigateTab && onNavigateTab('customers')}
          className="pt-4 md:pt-0 md:pl-6 cursor-pointer group hover:bg-slate-50/60 transition p-2 rounded-xl -m-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-3xl font-bold text-slate-900 block tracking-tight">
              {customersCount}
            </span>
            <span className="text-slate-400 group-hover:text-blue-600 transition">
              <ArrowRight className="w-4 h-4" />
            </span>
          </div>
          <span className="text-xs text-slate-500 block mt-1.5 font-medium">
            Registered customers
          </span>
        </div>
      </div>

      {/* Membership summary from backend summary (Stripe membership only) */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">Membership payments</h2>
            <p className="text-xs text-slate-500 mt-0.5">Stripe studio membership only. Customer order payments are offline.</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab && onNavigateTab('payments')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition cursor-pointer inline-flex items-center gap-1 self-start sm:self-auto"
          >
            <span>Open membership payments</span>
            <span>→</span>
          </button>
        </div>
        {financialError && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
            Membership summary unavailable: {financialError}
          </p>
        )}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-5">
          {financialCards.map((card) => (
            <div key={card.label} className="rounded-xl border border-slate-100 bg-slate-50/60 p-4">
              <div className="text-lg font-bold text-slate-900">
                {card.value === null ? '—' : card.count ? card.value.toLocaleString() : formatMoney(card.value, financialSummary?.currency || 'USD')}
              </div>
              <p className="text-[11.5px] text-slate-500 mt-1">{card.label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Studio Review Modal */}
      {reviewModalStudio && (
        <StudioReviewModal
          studio={reviewModalStudio}
          allStudios={studios}
          networkSettings={liveSettings || networkSettings}
          onClose={() => setReviewModalStudio(null)}
          onApprove={() => handleApproveStudio(reviewModalStudio.id)}
          onDecline={async (id) => {
            try {
              await adminDataService.updateStudioStatus(id, 'Declined');
              loadOverviewData();
            } catch (err) {
              console.warn('Failed to decline studio:', err);
            }
            setReviewModalStudio(null);
          }}
          onGrantWaiver={() => handleGrantWaiver(reviewModalStudio.id)}
          onSuspend={() => handleSuspendStudio(reviewModalStudio.id)}
        />
      )}

      {/* Studio Approved Confirmation Screen with Generated Credentials */}
      {approvedModalData && (
          <StudioApprovedScreen
            studio={approvedModalData.studio}
            credentials={approvedModalData.credentials}
            loading={Boolean(approvedModalData.loading)}
            onClose={() => setApprovedModalData(null)}
            onViewStudios={() => {
              setApprovedModalData(null);
              onNavigateTab && onNavigateTab('studios');
            }}
          />
      )}
    </div>
  );
}

