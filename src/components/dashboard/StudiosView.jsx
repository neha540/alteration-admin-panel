import { isAwaitingReview, isPreloadedUnclaimed } from '../../utils/studioReview';
import React, { useState, useEffect, useMemo } from 'react';
import { adminDataService } from '../../services/adminDataService';
import { Search, Plus, Eye, Check, X, Building2, Upload } from 'lucide-react';
import { formatStudioLocation } from '../../utils/locationHelper';
import { formatMoney, membershipStatusInfo } from '../../utils/financial';
import StudioRegistrationModal from '../modals/StudioRegistrationModal';
import StudioReviewModal from './StudioReviewModal';
import StudioApprovedScreen from './StudioApprovedScreen';
import StudioProfilePreviewModal from './StudioProfilePreviewModal';
import { PHONE_MAX_DIGITS, phoneDigitCount } from '../common/CountryPhoneInput';
import { CITY_NAME_ERROR, cityAreaFromCsvValue, cityKey, isValidCityName, normalizeCityName } from '../../utils/cityName';


const PRELOAD_MIN = 1;
// City names: shared normalisation/validation (see utils/cityName).
const PRELOAD_MAX = 20;

// Same tolerant CSV parsing as the backend preload endpoint (quoted cells,
// commas/newlines inside quotes), used only for live count/city feedback;
// the backend re-validates everything on import.
function parseCsvRows(input) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  const source = String(input || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === '"' && quoted && source[i + 1] === '"') { value += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { row.push(value.trim()); value = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(value.trim());
      if (row.some((cell) => cell)) rows.push(row);
      row = []; value = '';
    } else value += char;
  }
  row.push(value.trim());
  if (row.some((cell) => cell)) rows.push(row);
  return rows;
}

const PRELOAD_HEADER_ALIASES = {
  name: ['name', 'businessname', 'business', 'studio', 'studioname', 'shopname', 'tailorname'],
  email: ['email', 'emailaddress', 'contactemail', 'businessemail'],
  city: ['city', 'town'],
  phone: ['phone', 'phonenumber', 'telephone', 'mobile', 'contactnumber', 'contactphone']
};
const PRELOAD_FIELD_BY_HEADER = {};
for (const [field, aliases] of Object.entries(PRELOAD_HEADER_ALIASES)) {
  for (const alias of aliases) PRELOAD_FIELD_BY_HEADER[alias] = field;
}

// Flexible headers, mirroring the backend preload endpoint: any
// subset/order of known columns, unknown columns ignored, only
// business name + city required, email optional.
function analyzePreloadCsv(csv) {
  const rows = parseCsvRows(csv);
  if (rows.length === 0) return { count: 0, city: '', cities: [], valid: false, problem: '', noEmailCount: 0 };
  const fields = rows[0].map((header) => PRELOAD_FIELD_BY_HEADER[String(header || '').toLowerCase().replace(/[^a-z0-9]/g, '')] || '');
  const missing = [];
  if (!fields.includes('name')) missing.push('Business name (or name)');
  if (!fields.includes('city')) missing.push('City');
  if (missing.length > 0) {
    return {
      count: 0, city: '', cities: [], valid: false, noEmailCount: 0,
      problem: `Missing header line (missing: ${missing.join(', ')}). The first line of the CSV must be a header row - for example: City,Business name,Category / specialty,Address,Phone,Website,Email,image - add that line above your business rows. Only Business name and City are required; every other column is optional.`
    };
  }
  const entries = rows.slice(1).map((cells) => {
    const entry = {};
    fields.forEach((field, index) => {
      if (field && !entry[field]) entry[field] = (cells[index] || '').trim();
    });
    return entry;
  }).filter((entry) => Object.values(entry).some(Boolean));
  const splitCity = cityAreaFromCsvValue;
  // One-city check is case-insensitive and ignores a state/country
  // suffix ("London, United Kingdom" / "london"), matching the backend.
  const cityByKey = new Map();
  for (const entry of entries) {
    const city = splitCity(entry.city);
    if (city && !cityByKey.has(city.toLowerCase())) cityByKey.set(city.toLowerCase(), city);
  }
  const cities = [...cityByKey.values()];
  const noEmailCount = entries.filter((entry) => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(entry.email || '').trim())).length;
  let problem = '';
  const badPhoneRow = entries.findIndex((entry) => phoneDigitCount(entry.phone) > PHONE_MAX_DIGITS);
  const badRow = entries.findIndex((entry) => !entry.name || !splitCity(entry.city));
  if (entries.length < PRELOAD_MIN) {
    problem = 'Add at least one business row below the header line.';
  } else if (entries.length > PRELOAD_MAX) {
    problem = `Import one city at a time, up to ${PRELOAD_MAX} businesses per batch (this file has ${entries.length} rows). Split it city by city.`;
  } else if (badRow >= 0) {
    problem = `Row ${badRow + 2} is missing a business name or city. Every row needs at least those two.`;
  } else if (badPhoneRow >= 0) {
    problem = `Phone numbers can have at most ${PHONE_MAX_DIGITS} digits, not counting the country code. Check row ${badPhoneRow + 2}.`;
  } else if (cities.length !== 1) {
    problem = 'Import one city per batch; every row must have the same city. Split the file city by city.';
  }
  return { count: entries.length, city: cities[0] || '', cities, valid: !problem, problem, noEmailCount };
}

export default function StudiosView({ networkSettings }) {
  const [filterTab, setFilterTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [preloadModalOpen, setPreloadModalOpen] = useState(false);
  const [preloadCsv, setPreloadCsv] = useState('');
  const [preloadBusy, setPreloadBusy] = useState(false);
  const [preloadError, setPreloadError] = useState('');
  const [preloadLaunch, setPreloadLaunch] = useState(false);
  const resetPreloadForm = () => {
    setPreloadCsv('');
    setPreloadLaunch(false);
    setPreloadError('');
    setPreloadFileKey((key) => key + 1);
  };
  const closePreloadModal = () => {
    resetPreloadForm();
    setPreloadModalOpen(false);
  };
  const openPreloadModal = () => {
    resetPreloadForm();
    setPreloadModalOpen(true);
  };
  // Leaving the Studios page clears any half-filled preload form.
  useEffect(() => () => {
    setPreloadCsv('');
    setPreloadLaunch(false);
    setPreloadError('');
    setPreloadModalOpen(false);
  }, []);
  const [cityLaunch, setCityLaunch] = useState({});
  const [cityLaunchBusyKey, setCityLaunchBusyKey] = useState('');
  const [cityLaunchError, setCityLaunchError] = useState('');
  const [newLaunchCity, setNewLaunchCity] = useState('');
  const [newLaunchCityError, setNewLaunchCityError] = useState('');
  const [cityLaunchSearch, setCityLaunchSearch] = useState('');
  const [cityLaunchFilter, setCityLaunchFilter] = useState('all');
  const [cityLaunchPage, setCityLaunchPage] = useState(1);
  const cityLaunchPerPage = 10;
  const [preloadFileKey, setPreloadFileKey] = useState(0);
  const [toastMessage, setToastMessage] = useState('');
  // Stripe membership checkout return (?payment=success|cancel on the Studios
  // page). Success only means the card was saved: the application is still
  // pending admin approval in review (never auto-approved here). On cancel,
  // the registration token kept in sessionStorage lets the admin resume card
  // setup for the same studio instead of registering it again.
  const [paymentReturn, setPaymentReturn] = useState(null); // 'success' | 'cancel' | null
  const [resumeBusy, setResumeBusy] = useState(false);
  const [resumeError, setResumeError] = useState('');
  const [hasRegistrationToken, setHasRegistrationToken] = useState(false);

  useEffect(() => {
    let outcome = null;
    let returnSessionId = null;
    try {
      const params = new URLSearchParams(window.location.search);
      const payment = params.get('payment');
      returnSessionId = params.get('session_id');
      if (payment === 'success' || payment === 'cancel') outcome = payment;
      if (outcome) {
        params.delete('payment');
        params.delete('session_id');
        const query = params.toString();
        window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
      }
    } catch (e) { }
    if (!outcome) return;
    if (outcome === 'success') {
      try { sessionStorage.removeItem('registrationToken'); } catch (e) { }
      setHasRegistrationToken(false);
    } else {
      try { setHasRegistrationToken(Boolean(sessionStorage.getItem('registrationToken'))); } catch (e) { setHasRegistrationToken(false); }
    }
    setResumeError('');
    setPaymentReturn(outcome);
    // Verify the Checkout session with the backend (Stripe retrieve) so
    // the trial is marked even if the webhook was missed, then refresh.
    if (outcome === 'success' && returnSessionId) {
      adminDataService.confirmMembershipCheckout(returnSessionId)
        .catch(() => { })
        .finally(() => fetchStudios());
    } else {
      fetchStudios();
    }
  }, []);

  const handleResumeCardSetup = async () => {
    let registrationToken = null;
    try { registrationToken = sessionStorage.getItem('registrationToken'); } catch (e) { }
    if (!registrationToken) {
      setHasRegistrationToken(false);
      setResumeError('The saved registration session has expired. Please register the studio again to add the membership card.');
      return;
    }
    setResumeBusy(true);
    setResumeError('');
    try {
      // Keep the token stored before redirecting so a second cancel can resume again.
      try { sessionStorage.setItem('registrationToken', registrationToken); } catch (e) { }
      const selectedPlan = sessionStorage.getItem('selectedPlan') || 'monthly_trial';
      const { url } = await adminDataService.createRegistrationMembershipCheckout(registrationToken, 'admin', selectedPlan);
      window.location.href = url;
    } catch (err) {
      setResumeError(err.message || 'Stripe checkout could not be opened. Please try again.');
      setResumeBusy(false);
    }
  };
  const [activeReviewStudio, setActiveReviewStudio] = useState(null);
  const [activePreviewStudio, setActivePreviewStudio] = useState(null);
  const [approvedConfirmationData, setApprovedConfirmationData] = useState(null);
  const [liveStudios, setLiveStudios] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  const fetchStudios = () => {
    return adminDataService.getStudios().then(data => {
      if (Array.isArray(data)) {
        setLiveStudios(data);
        window.dispatchEvent(new Event('admin_studios_updated'));
      } else {
        setLiveStudios([]);
      }
    }).catch((err) => {
      console.warn('Failed to load studios:', err);
      setLiveStudios([]);
    }).finally(() => {
      setIsLoading(false);
    });
  };

  useEffect(() => {
    fetchStudios();
    const interval = setInterval(() => {
      if (!activeReviewStudio && !activePreviewStudio && !registerModalOpen && !preloadModalOpen) {
        fetchStudios();
      }
    }, 15000);
    return () => clearInterval(interval);
  }, [activeReviewStudio, activePreviewStudio, registerModalOpen, preloadModalOpen]);

  useEffect(() => {
    setCurrentPage(1);
  }, [filterTab, searchQuery]);

  // City launch flags from backend network settings. A city with no saved
  // flag has not been launched yet and shows Launch off.
  useEffect(() => {
    let mounted = true;
    adminDataService.getCityLaunch()
      .then((map) => { if (mounted) setCityLaunch(map || {}); })
      .catch(() => { if (mounted) setCityLaunch({}); });
    return () => { mounted = false; };
  }, []);

  // Map live studios from backend into UI shape
  const currentStudios = (liveStudios || []).map(s => {
    const isApproved = s.status === 'Approved';
    const isSuspended = s.status === 'Suspended' || s.status === 'Declined';
    return {
      ...s,
      id: s.id,
      name: s.name,
      owner: s.owner || 'Owner',
      initials: s.initials || (s.name ? s.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() : 'ST'),
      avatarBg: s.bgTeal ? 'bg-[#E6F0EF] text-[#2F554A]' : 'bg-slate-100 text-slate-700',
      city: s.city || '',
      zip: s.zip || ((s.address && s.address.match(/\b\d{5,6}\b/)) ? s.address.match(/\b\d{5,6}\b/)[0] : (s.city && s.city.match(/\b\d{5,6}\b/) ? s.city.match(/\b\d{5,6}\b/)[0] : '')),
      startingPrice: s.startingPrice,
      turnaround: s.turnaround,
      hours: s.hours,
      image: s.image,
      reviewStatus: isPreloadedUnclaimed(s) ? 'Preloaded' : (s.status || 'In review'),
      reviewColor: isApproved
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
        : isSuspended
          ? 'bg-rose-50 text-rose-700 border-rose-200/80'
          : 'bg-amber-50 text-amber-700 border-amber-200/80',
      // Backend effective state: trialing (trial end date), active/paid
      // (expiry date), past due, canceled, or expired/basic.
      membership: (() => {
        const info = membershipStatusInfo(s);
        const fmt = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        const cancelNote = info.cancelAtPeriodEnd ? ' - cancels at period end' : '';
        if (info.status === 'trialing') return `Trialing${info.trialEnd ? ` \u00b7 until ${fmt(info.trialEnd)}` : ''}${info.cancelAtPeriodEnd ? ' \u00b7 cancels' : ''}`;
        if (info.status === 'past_due') return 'Past due (basic)';
        if (info.status === 'canceled') return 'Canceled (basic)';
        if (info.status === 'expired') return `Expired (basic)${info.periodEnd ? ` \u00b7 ${fmt(info.periodEnd)}` : ''}`;
        if (s.membershipActive === true || info.status === 'active') {
          return `Paid${s.paidAmount || s.membershipFee ? ` (${formatMoney(s.paidAmount || s.membershipFee, s.membershipCurrency || s.currencyCode || s.currency || 'USD')})` : ''}${info.periodEnd ? ` \u00b7 expires ${fmt(info.periodEnd)}` : ''}${info.cancelAtPeriodEnd ? ' \u00b7 cancels' : ''}`;
        }
        if (s.membershipActive === false) return 'Not paid (basic)';
        if (s.membershipPaid === true || s.paymentStatus === 'paid' || s.membership === 'Paid') {
          return s.paidAmount || s.membershipFee ? `Paid (${formatMoney(s.paidAmount || s.membershipFee, s.membershipCurrency || s.currencyCode || s.currency || 'USD')})` : 'Paid';
        }
        return 'Not paid';
      })(),
      membershipColor: (s.trialActive || s.membershipActive === true ||
          membershipStatusInfo(s).status === 'trialing' ||
          (s.membershipActive === undefined && Boolean(s.membershipPaid === true || s.paymentStatus === 'paid' || s.membership === 'Paid')))
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
        : 'bg-rose-50 text-rose-700 border-rose-200/80 font-bold',
      membershipTitle: (() => {
        const info = membershipStatusInfo(s);
        const fmt = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        if (info.status === 'trialing') return `Trialing (card added) - free trial active${info.trialEnd ? ` until ${fmt(info.trialEnd)}` : ''}${info.cancelAtPeriodEnd ? ' - cancels at period end' : ''}`;
        if (s.membershipActive === true || info.status === 'active') return `Paid membership${info.periodEnd ? ` - expires ${fmt(info.periodEnd)}` : ''}${info.cancelAtPeriodEnd ? ' - cancels at period end' : ''}`;
        return '';
      })(),
      // Basic visibility is separate from approval: a preloaded
      // unclaimed studio shows 'Basic (public)' while still In review.
      listing: s.effectiveListingStatus === 'Basic' || s.basicListing
        ? 'Basic (public)'
        : (isApproved ? 'Live' : 'Hidden'),
      listingColor: s.effectiveListingStatus === 'Basic' || s.basicListing
        ? 'text-amber-600'
        : (isApproved ? 'text-emerald-600' : 'text-slate-400'),
      action: isApproved ? 'Manage' : (isPreloadedUnclaimed(s) ? 'View' : 'Review'),
      phone: s.phone,
      email: s.email,
      address: s.address,
      bio: s.bio,
      specialties: s.specialties,
      hasConflict: Boolean(s.hasConflict)
    };
  });

  // Network total (subtitle / footer total only)
  const allCount = currentStudios.length;

  // Search-matched studios: tab badge counts must reflect the active
  // search, so a search with no matches shows 0 in every tab.
  const searchMatchedStudios = currentStudios.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.owner.toLowerCase().includes(q) ||
      (s.city && s.city.toLowerCase().includes(q)) ||
      (s.zip && s.zip.includes(q)) ||
      (s.websiteDomain && s.websiteDomain.toLowerCase().includes(q)) ||
      (s.websiteStatus && s.websiteStatus.toLowerCase().includes(q))
    );
  });

  const tabAllCount = searchMatchedStudios.length;
  const awaitingCount = searchMatchedStudios.filter(isAwaitingReview).length;
  const preloadedCount = searchMatchedStudios.filter(isPreloadedUnclaimed).length;
  const approvedCount = searchMatchedStudios.filter(s => s.reviewStatus === 'Approved').length;
  const declinedCount = searchMatchedStudios.filter(s => s.reviewStatus === 'Declined' || s.reviewStatus === 'Suspended').length;
  const websiteCount = searchMatchedStudios.filter(s => s.websiteOfferAccepted || s.selectedPlan === 'annual_website').length;

  // Filter based on active tab (search already applied above)
  const filteredStudios = searchMatchedStudios.filter((s) => {
    if (filterTab === 'awaiting' && !isAwaitingReview(s)) return false;
    if (filterTab === 'preloaded' && !isPreloadedUnclaimed(s)) return false;
    if (filterTab === 'approved' && s.reviewStatus !== 'Approved') return false;
    if (filterTab === 'declined' && s.reviewStatus !== 'Declined' && s.reviewStatus !== 'Suspended') return false;
    if (filterTab === 'website' && !(s.websiteOfferAccepted || s.selectedPlan === 'annual_website')) return false;
    return true;
  });

  const preloadInfo = useMemo(() => analyzePreloadCsv(preloadCsv), [preloadCsv]);

  // Every city in the network (from studios) plus any city that only has a
  // launch flag so far (e.g. added before its preload import).
  const launchCities = useMemo(() => {
    const byKey = new Map();
    for (const studio of currentStudios) {
      const city = normalizeCityName(studio.city);
      if (!city) continue;
      const key = city.toLowerCase();
      const existing = byKey.get(key) || { city, key, studioCount: 0 };
      existing.studioCount += 1;
      byKey.set(key, existing);
    }
    for (const entry of Object.values(cityLaunch || {})) {
      const city = normalizeCityName(entry?.city);
      if (!city) continue;
      const key = city.toLowerCase();
      if (!byKey.has(key)) byKey.set(key, { city, key, studioCount: 0 });
    }
    return [...byKey.values()]
      .map((item) => {
        const flag = cityLaunch?.[item.key] ||
          Object.values(cityLaunch || {}).find((entry) => cityKey(entry?.city) === item.key);
        return {
          ...item,
          hasFlag: Boolean(flag),
          // Never toggled = not launched. Only an explicitly saved
          // launched:true (or launchedCities entry) shows Launched.
          launched: flag ? Boolean(flag.launched) : false
        };
      })
      .sort((a, b) => a.city.localeCompare(b.city));
  }, [currentStudios, cityLaunch]);

  const filteredLaunchCities = launchCities.filter((item) => {
    const q = cityLaunchSearch.trim().toLowerCase();
    if (q && !item.city.toLowerCase().includes(q)) return false;
    if (cityLaunchFilter === 'launched' && !item.launched) return false;
    if (cityLaunchFilter === 'off' && item.launched) return false;
    return true;
  });
  const cityLaunchTotalPages = Math.max(1, Math.ceil(filteredLaunchCities.length / cityLaunchPerPage));
  const safeCityLaunchPage = Math.min(cityLaunchPage, cityLaunchTotalPages);
  const pagedLaunchCities = filteredLaunchCities.slice(
    (safeCityLaunchPage - 1) * cityLaunchPerPage,
    safeCityLaunchPage * cityLaunchPerPage
  );

  const showToast = (message) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(''), 4500);
  };

  const handleToggleCityLaunch = async (city, launched) => {
    const key = city.toLowerCase();
    setCityLaunchBusyKey(key);
    setCityLaunchError('');
    try {
      const result = await adminDataService.setCityLaunched(city, launched);
      setCityLaunch(result.cityLaunch);
      window.dispatchEvent(new CustomEvent('admin_settings_updated', { detail: result.settings }));
      showToast(result.offlineSaved
        ? `${city} launch ${launched ? 'on' : 'off'} saved locally only — the backend settings API could not confirm it yet.`
        : `${city} is now ${launched ? 'launched for customers' : 'held back (launch off)'}.`);
    } catch (error) {
      setCityLaunchError(error.message || `Could not update the launch flag for ${city}.`);
    } finally {
      setCityLaunchBusyKey('');
    }
  };

  const handleWebsiteUpdate = async (studio, updates) => {
    try {
      await adminDataService.updateStudio(studio.id, updates);
      setLiveStudios((prev) => prev.map((s) => (s.id === studio.id ? { ...s, ...updates } : s)));
      showToast(`Website updated for ${studio.name}.`);
    } catch (err) {
      alert(err?.message || 'Failed to update studio website.');
      fetchStudios();
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[32px] font-bold text-slate-900 tracking-tight leading-tight">
            Studios
          </h1>
          <p className="text-[13.5px] text-slate-500 font-normal mt-1 leading-relaxed">
            Review applicants and manage listed businesses.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={openPreloadModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Preload city CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setRegisterModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.2]" />
            <span>Register a studio</span>
          </button>
        </div>
      </div>

      {/* Stripe membership checkout return notice */}
      {paymentReturn === 'success' && (
        <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 flex items-start justify-between gap-4">
          <div className="text-sm text-emerald-900 leading-relaxed">
            <p className="font-bold">Application submitted - approval pending</p>
            <p className="mt-1 text-emerald-800">The membership card has been saved with Stripe. The studio application is now waiting for admin approval in review; it is not approved or live yet. Please review and approve it below when ready.</p>
          </div>
          <button type="button" aria-label="Dismiss" onClick={() => setPaymentReturn(null)} className="text-emerald-700 hover:text-emerald-900 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>
        </div>
      )}
      {paymentReturn === 'cancel' && (
        <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="text-sm text-amber-900 leading-relaxed">
            <p className="font-bold">Membership card setup cancelled</p>
            <p className="mt-1 text-amber-800">The studio application was submitted, but no card was added, so the membership is not active yet. Resume card setup for the same studio - do not register it again. The application still needs admin approval in review.</p>
            {resumeError && <p className="mt-2 text-rose-700 font-medium">{resumeError}</p>}
            {!hasRegistrationToken && !resumeError && <p className="mt-2 text-amber-800">The saved registration session is no longer available in this browser, so card setup cannot be resumed from here.</p>}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {hasRegistrationToken && (
              <button type="button" disabled={resumeBusy} onClick={handleResumeCardSetup} className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-xs font-semibold cursor-pointer">
                {resumeBusy ? 'Opening Stripe...' : 'Resume card setup'}
              </button>
            )}
            <button type="button" aria-label="Dismiss" onClick={() => setPaymentReturn(null)} className="text-amber-700 hover:text-amber-900 cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        </div>
      )}

      {/* City launch on/off */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-2xs p-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">City launch</h2>
            <p className="text-xs text-slate-500 mt-0.5 max-w-xl leading-relaxed">
              Turn a city on when its 12–20 preloaded businesses are ready for customers.
              Off holds the city back while you review it; its studios stay visible here in admin.
              Cities never toggled are not launched yet and show Launch off.
            </p>
          </div>
          <form
            className="flex gap-2 shrink-0"
            onSubmit={(event) => {
              event.preventDefault();
              const city = normalizeCityName(newLaunchCity);
              if (!city) return;
              if (!isValidCityName(city)) {
                setNewLaunchCityError(CITY_NAME_ERROR);
                return;
              }
              setNewLaunchCityError('');
              setNewLaunchCity('');
              handleToggleCityLaunch(city, false);
            }}
          >
            <input
              type="text"
              value={newLaunchCity}
              onChange={(event) => { setNewLaunchCity(event.target.value); if (newLaunchCityError) setNewLaunchCityError(''); }}
              placeholder="Add a city (starts off)"
              aria-label="Add a city to launch controls"
              aria-invalid={Boolean(newLaunchCityError)}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={!newLaunchCity.trim() || Boolean(cityLaunchBusyKey)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition cursor-pointer disabled:opacity-50"
            >
              Add city
            </button>
          </form>
        </div>

        {newLaunchCityError && (
          <p className="mt-3 rounded-lg bg-rose-50 p-3 text-xs text-rose-700" role="alert">{newLaunchCityError}</p>
        )}
        {cityLaunchError && (
          <p className="mt-4 rounded-lg bg-rose-50 p-3 text-xs text-rose-700 min-w-0 wrap-anywhere">{cityLaunchError}</p>
        )}

        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={cityLaunchSearch}
            onChange={(event) => { setCityLaunchSearch(event.target.value); setCityLaunchPage(1); }}
            placeholder="Search city..."
            aria-label="Search launch cities"
            className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs placeholder:text-slate-400"
          />
          <select
            value={cityLaunchFilter}
            onChange={(event) => { setCityLaunchFilter(event.target.value); setCityLaunchPage(1); }}
            aria-label="Filter launch cities"
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs cursor-pointer"
          >
            <option value="all">All cities</option>
            <option value="launched">Launched</option>
            <option value="off">Launch off</option>
          </select>
        </div>

        {launchCities.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">
            No cities yet. Preload a city CSV above, or add a city here and keep it off until its businesses are imported.
          </p>
        ) : filteredLaunchCities.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No cities match this search.</p>
        ) : (
          <>
          <ul className="mt-4 divide-y divide-slate-100">
            {pagedLaunchCities.map((item) => (
              <li key={item.key} className="py-3 flex items-start justify-between gap-4 min-w-0">
                <div className="min-w-0 flex-1 max-w-full overflow-hidden">
                  <span className="block max-w-full text-xs font-bold text-slate-900 break-words [overflow-wrap:anywhere]">{item.city}</span>
                  <span className="block text-[11px] text-slate-400 mt-0.5">
                    {item.studioCount} {item.studioCount === 1 ? 'studio' : 'studios'}
                    {item.hasFlag ? '' : ' · not toggled yet'}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className={`inline-flex shrink-0 whitespace-nowrap items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${item.launched
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                    : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                    {item.launched ? 'Launched' : 'Launch off'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.launched}
                    aria-label={`Launch ${item.city} for customers`}
                    disabled={cityLaunchBusyKey === item.key}
                    onClick={() => handleToggleCityLaunch(item.city, !item.launched)}
                    style={{ width: 44, height: 24, minWidth: 44, minHeight: 24, maxWidth: 44, maxHeight: 24, padding: 0, flex: '0 0 44px', borderRadius: 999, boxSizing: 'border-box' }}
                    className={`relative rounded-full transition cursor-pointer disabled:opacity-50 ${item.launched ? 'bg-emerald-500' : 'bg-slate-300'}`}
                  >
                    <span
                      style={{ width: 20, height: 20, top: 2, left: item.launched ? 22 : 2, borderRadius: 999, boxSizing: 'border-box' }}
                      className="absolute rounded-full bg-white shadow transition-all"
                    />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">
              {`Showing ${(safeCityLaunchPage - 1) * cityLaunchPerPage + 1} to ${Math.min(safeCityLaunchPage * cityLaunchPerPage, filteredLaunchCities.length)} of ${filteredLaunchCities.length} cities`}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeCityLaunchPage === 1}
                onClick={() => setCityLaunchPage((page) => Math.max(1, page - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <span className="text-xs font-semibold text-slate-600">{safeCityLaunchPage} / {cityLaunchTotalPages}</span>
              <button
                type="button"
                disabled={safeCityLaunchPage >= cityLaunchTotalPages}
                onClick={() => setCityLaunchPage((page) => Math.min(cityLaunchTotalPages, page + 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
          </>
        )}
      </div>

      {/* Main Card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-2xs overflow-hidden">

        {/* Card Header & Search */}
        <div className="p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Registered studios
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {allCount} {allCount === 1 ? 'business' : 'businesses'} in the network
            </p>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search studio, owner or ZIP..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs placeholder:text-slate-400"
            />
          </div>
        </div>

        {/* Dynamic Filter Tabs */}
        <div className="px-6 border-b border-slate-100 flex items-center gap-6 overflow-x-auto text-xs font-semibold">
          <button
            type="button"
            onClick={() => setFilterTab('all')}
            className={`py-3.5 border-b-2 transition cursor-pointer flex items-center gap-2 whitespace-nowrap ${filterTab === 'all'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
          >
            <span>All studios</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${filterTab === 'all' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>
              {tabAllCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFilterTab('awaiting')}
            className={`py-3.5 border-b-2 transition cursor-pointer flex items-center gap-2 whitespace-nowrap ${filterTab === 'awaiting'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
          >
            <span>Awaiting review</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${filterTab === 'awaiting' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
              {awaitingCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFilterTab('preloaded')}
            className={`py-3.5 border-b-2 transition cursor-pointer flex items-center gap-2 whitespace-nowrap ${filterTab === 'preloaded'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
          >
            <span>Preloaded</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${filterTab === 'preloaded' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>
              {preloadedCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFilterTab('approved')}
            className={`py-3.5 border-b-2 transition cursor-pointer flex items-center gap-2 whitespace-nowrap ${filterTab === 'approved'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
          >
            <span>Approved</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${filterTab === 'approved' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
              {approvedCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFilterTab('website')}
            className={`py-3.5 border-b-2 transition cursor-pointer flex items-center gap-2 whitespace-nowrap ${filterTab === 'website'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
          >
            <span>Free website requests</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${filterTab === 'website' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
              {websiteCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFilterTab('declined')}
            className={`py-3.5 border-b-2 transition cursor-pointer flex items-center gap-2 whitespace-nowrap ${filterTab === 'declined'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
          >
            <span>Paused / declined</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${filterTab === 'declined' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600'}`}>
              {declinedCount}
            </span>
          </button>
        </div>

        {/* Studios Table */}
        <div className="overflow-x-auto">
          <table className="admin-table w-full min-w-[1180px] text-left text-xs">
              <colgroup><col style={{ width: '19%' }} /><col style={{ width: '15%' }} /><col style={{ width: '12%' }} /><col style={{ width: '17%' }} /><col style={{ width: '16%' }} /><col style={{ width: '9%' }} /><col style={{ width: '12%' }} /></colgroup>
            <thead>
              <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-400 font-semibold bg-slate-50/50">
                <th className="py-3 px-4">Studio</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4 whitespace-nowrap">Review status</th>
                <th className="py-3 px-4">Membership</th>
                <th className="py-3 px-4">Plan</th>
                <th className="py-3 px-4">Listing</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading && liveStudios.length === 0 ? (
                [1, 2, 3, 4].map((k) => (
                  <tr key={k} className="animate-pulse">
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-slate-200 shrink-0" />
                        <div className="space-y-1.5">
                          <div className="h-4 bg-slate-200 rounded w-36" />
                          <div className="h-3 bg-slate-100 rounded w-24" />
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4 space-y-1.5">
                      <div className="h-4 bg-slate-200 rounded w-28" />
                      <div className="h-3 bg-slate-100 rounded w-16" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-5 bg-slate-200 rounded-md w-24" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-5 bg-slate-200 rounded-md w-20" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-5 bg-slate-200 rounded-md w-16" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-5 bg-slate-200 rounded-md w-14" />
                    </td>
                    <td className="py-4 px-4 text-right whitespace-nowrap align-top">
                      <div className="h-7 bg-slate-100 rounded-lg w-16 ml-auto" />
                    </td>
                  </tr>
                ))
              ) : filteredStudios.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center">
                    <div className="max-w-md mx-auto flex flex-col items-center justify-center space-y-3 px-4">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200/70 flex items-center justify-center text-slate-400">
                        <Building2 className="w-6 h-6 stroke-[1.5]" />
                      </div>
                      <div className="space-y-1 text-center">
                        <p className="text-slate-800 font-bold text-sm">
                          {allCount === 0
                            ? 'No studios registered yet'
                            : `No studios found in "${filterTab === 'all' ? 'All studios' : filterTab === 'awaiting' ? 'Awaiting review' : filterTab === 'preloaded' ? 'Preloaded' : filterTab === 'approved' ? 'Approved' : 'Paused / declined'}"`}
                        </p>
                        <p className="text-slate-500 text-xs leading-relaxed max-w-sm min-w-0 wrap-anywhere">
                          {allCount === 0
                            ? 'There are currently no tailoring or alteration studios registered in the network. You can register one directly or wait for businesses to apply.'
                            : (searchQuery ? `No studios match "${searchQuery}". Try clearing your search query.` : 'Try selecting another tab or clearing your filters.')}
                        </p>
                      </div>
                      {allCount === 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setRegisterError('');
                            setRegisterModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer mt-1"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[2.2]" />
                          <span>Register a studio</span>
                        </button>
                      ) : (
                        (searchQuery || filterTab !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setFilterTab('all');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer mt-1"
                          >
                            <span>Clear filters</span>
                          </button>
                        )
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredStudios.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/60 transition group">
                    {/* Studio Name + Owner */}
                    <td className="py-4 px-4 align-top">
                      <div className="flex items-start gap-3 min-w-0">
                        {s.image ? (
                          <img
                            src={s.image}
                            alt={s.name}
                            className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-200 mt-0.5"
                          />
                        ) : (
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 ${s.avatarBg}`}>
                            {s.initials}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <span className="font-bold text-slate-900 block group-hover:text-blue-600 transition whitespace-normal wrap-anywhere">
                            {s.name}
                          </span>
                          <span className="text-[11px] text-slate-400 block whitespace-normal wrap-anywhere mt-0.5">
                            {s.owner}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Location */}
                    <td className="py-4 px-4 text-slate-700 align-top">
                      {(() => {
                        const loc = formatStudioLocation(s);
                        return (
                          <>
                            <span className="block font-medium text-slate-800 whitespace-normal wrap-anywhere">{loc.primary}</span>
                            <span className="text-[11px] text-slate-400 block whitespace-normal wrap-anywhere">{loc.secondary}</span>
                          </>
                        );
                      })()}
                    </td>

                    {/* Review Status */}
                    <td className="py-4 px-4 whitespace-nowrap align-top">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${s.reviewColor}`}>
                        {s.reviewStatus}
                      </span>
                    </td>

                    {/* Membership */}
                    <td className="py-4 px-4 align-top">
                      <span title={s.membershipTitle || s.membership} className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${s.membershipColor}`}>
                        {s.membership}
                      </span>
                    </td>

                    {/* Free website offer */}
                    <td className="py-4 px-4 align-top">
                      {(s.websiteOfferAccepted || s.selectedPlan === 'annual_website') ? (
                        <div className="space-y-2">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200/80">
                            Annual plan
                          </span>
                          <select
                            value={s.websiteStatus || 'requested'}
                            onChange={(e) => handleWebsiteUpdate(s, { websiteStatus: e.target.value })}
                            className="block w-full border border-slate-300 rounded-lg px-2 py-1.5 text-[11px] bg-white"
                            aria-label={`Website status for ${s.name}`}
                          >
                            <option value="pending_payment">Pending payment</option>
                            <option value="requested">Requested</option>
                            <option value="in_progress">In progress</option>
                            <option value="live">Live</option>
                            <option value="hosting_ended">Hosting ended</option>
                          </select>
                          <input
                            key={`${s.id}-${s.websiteDomain || ''}`}
                            defaultValue={s.websiteDomain || ''}
                            placeholder="studio domain, e.g. yourstudio.com"
                            onBlur={(e) => {
                              const domain = e.target.value.trim().toLowerCase();
                              if (domain !== (s.websiteDomain || '')) handleWebsiteUpdate(s, { websiteDomain: domain });
                            }}
                            className="block w-full border border-slate-300 rounded-lg px-2 py-1.5 text-[11px] bg-white"
                            aria-label={`Website domain for ${s.name}`}
                          />
                          {s.websiteDomain ? (
                            <a href={`https://${s.websiteDomain}`} target="_blank" rel="noreferrer" className="block text-[11px] font-semibold text-blue-700 hover:underline wrap-anywhere">{s.websiteDomain}</a>
                          ) : (
                            <span className="block text-[11px] text-slate-400">Domain not connected yet</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Monthly plan</span>
                      )}
                    </td>

                    {/* Listing */}
                    <td className="py-4 px-4 font-semibold whitespace-nowrap align-top">
                      <span className={s.listingColor}>
                        {s.listing}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-4 px-4 text-right">
                      <div className="inline-flex items-center gap-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setActiveReviewStudio(s)}
                          className="px-3 py-1.5 min-w-[76px] whitespace-nowrap shrink-0 rounded-lg border border-slate-300 hover:bg-slate-100 font-semibold text-slate-800 transition cursor-pointer text-xs"
                        >
                          {s.action}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActivePreviewStudio(s)}
                          className="p-1.5 shrink-0 text-slate-400 hover:text-slate-700 transition cursor-pointer"
                          title="Preview profile"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Card Footer with Pagination */}
        <div className="p-4 sm:px-6 bg-slate-50/50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            {filteredStudios.length === 0
              ? 'Showing 0 studios (0 total)'
              : `Showing ${(currentPage - 1) * itemsPerPage + 1} to ${Math.min(currentPage * itemsPerPage, filteredStudios.length)} of ${filteredStudios.length} studios (${allCount} total)`
            }
          </span>
          {filteredStudios.length > itemsPerPage && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition font-semibold cursor-pointer"
              >
                Previous
              </button>
              <span className="px-2 font-mono font-medium text-slate-700">
                {currentPage} / {Math.ceil(filteredStudios.length / itemsPerPage)}
              </span>
              <button
                type="button"
                disabled={currentPage >= Math.ceil(filteredStudios.length / itemsPerPage)}
                onClick={() => setCurrentPage(p => Math.min(Math.ceil(filteredStudios.length / itemsPerPage), p + 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition font-semibold cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>

      </div>

      {preloadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="preload-city-title">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 id="preload-city-title" className="text-lg font-bold text-slate-900">Preload a city</h2>
                <p className="mt-1 text-xs text-slate-500">Import up to 20 businesses for one city. Only Business name and City are required - whichever other columns the CSV has will be used, the rest stay blank. City may be written as "London, United Kingdom" or "Toronto, ON"; the country comes from the Country column or the city suffix.</p>
              </div>
              <button type="button" onClick={closePreloadModal} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 cursor-pointer" aria-label="Close" title="Close"><X className="h-6 w-6" /></button>
            </div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-700" htmlFor="city-preload-csv">CSV headers (any order, extra columns are ignored): City, Country, Business name, Category / specialty, Address, Phone, Website, Email, image</label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 shadow-2xs transition cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose CSV file</span>
                <input
                  key={preloadFileKey}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (!file) return;
                    try {
                      setPreloadCsv(await file.text());
                      setPreloadError('');
                    } catch (error) {
                      setPreloadError('Could not read that CSV file. Paste the CSV instead.');
                    }
                  }}
                />
              </label>
            </div>
            <textarea
              id="city-preload-csv"
              value={preloadCsv}
              onChange={(event) => setPreloadCsv(event.target.value)}
              placeholder={'City,Country,Business name,Category / specialty,Address,Phone,Website,Email,image\nPaste one city\'s business rows here'}
              rows={9}
              className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs outline-none focus:border-blue-500"
            />
            <p className={`mt-2 rounded-lg px-3 py-2 text-xs font-medium leading-relaxed ${!preloadCsv.trim() ? 'text-slate-500' : preloadInfo.valid ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
              {preloadCsv.trim()
                ? preloadInfo.valid
                  ? `${preloadInfo.count} businesses in ${preloadInfo.city} - ready to import.${preloadInfo.noEmailCount ? ` ${preloadInfo.noEmailCount} without email (imported basic/unclaimed).` : ''}`
                  : preloadInfo.count === 0 ? preloadInfo.problem : `${preloadInfo.count} businesses - ${preloadInfo.problem}`
                : 'Paste or choose a CSV for one city (up to 20 businesses). Email is optional.'}
            </p>
            <p className="mt-2 text-[11px] text-slate-500">Address columns are imported as written. After import, open a studio and use Edit location to pick its address from Google suggestions and set the exact map pin.</p>
            <p className="mt-2 text-[11px] text-slate-500">Email is optional and used for listing claims. Businesses without an email are imported basic and unclaimed - no email is invented for them.</p>
            <label className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={preloadLaunch}
                onChange={(event) => setPreloadLaunch(event.target.checked)}
                className="mt-0.5"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <span className="font-semibold text-slate-900">Launch this city for customers after import</span>
                <br />
                Leave off to review the imported businesses first, then turn the city on in City launch above.
              </span>
            </label>
            {preloadError && <p className="mt-3 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{preloadError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={closePreloadModal} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
              <button
                type="button"
                disabled={preloadBusy || !preloadInfo.valid}
                onClick={async () => {
                  setPreloadBusy(true);
                  setPreloadError('');
                  try {
                    const result = await adminDataService.preloadCityStudios(preloadCsv);
                    const importedCity = String(result?.city || preloadInfo.city || '').trim();
                    const importedCount = result?.count ?? preloadInfo.count;
                    let launchNote = '';
                    if (importedCity) {
                      try {
                        const launchResult = await adminDataService.setCityLaunched(importedCity, preloadLaunch);
                        setCityLaunch(launchResult.cityLaunch);
                        window.dispatchEvent(new CustomEvent('admin_settings_updated', { detail: launchResult.settings }));
                        launchNote = launchResult.offlineSaved
                          ? ` Launch ${preloadLaunch ? 'on' : 'off'} saved locally only — the backend settings API could not confirm it yet.`
                          : preloadLaunch
                            ? ' City is launched for customers.'
                            : ' City launch is off until you turn it on above.';
                      } catch (launchError) {
                        launchNote = ' Businesses imported, but the launch flag could not be saved — set it in City launch above.';
                      }
                    }
                    showToast(`Preloaded ${importedCount} businesses${importedCity ? ` in ${importedCity}` : ''}.${result?.skippedCount ? ` ${result.skippedCount} already listed, skipped.` : ''}${result?.noEmailCount ? ` ${result.noEmailCount} without email (basic/unclaimed).` : ''}${launchNote}`);
                    resetPreloadForm();
                    setPreloadModalOpen(false);
                    fetchStudios();
                  } catch (error) {
                    setPreloadError(error.message || 'Could not preload this city.');
                  } finally {
                    setPreloadBusy(false);
                  }
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >{preloadBusy ? 'Importing…' : 'Import city businesses'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Studio Registration Modal matching Web app ditto */}
      <StudioRegistrationModal
        isOpen={registerModalOpen}
        onClose={() => {
          setRegisterModalOpen(false);
          fetchStudios();
        }}
        membershipFee={networkSettings?.membershipFee || ''}
        annualMembershipFee={networkSettings?.annualMembershipFee || '1500'}
        trialDays={networkSettings?.trialDays}
        studioSpacing={networkSettings?.studioSpacing || '5'}
      />

      {/* Studio Review Modal connected to backend APIs */}
      {activeReviewStudio && (
        <StudioReviewModal
          studio={activeReviewStudio}
          allStudios={liveStudios}
          networkSettings={networkSettings}
          onClose={() => setActiveReviewStudio(null)}
          onApprove={async (id) => {
            const approvingStudio = activeReviewStudio;
            setLiveStudios((prev) =>
              prev.map((s) =>
                s.id === id
                  ? { ...s, status: 'Approved', reviewStatus: 'Approved', hasConflict: false }
                  : s
              )
            );
            setActiveReviewStudio(null);
            // Show the credentials modal in a loading state right away so
            // no old/default password can flash before the backend reply.
            setApprovedConfirmationData({ studio: approvingStudio, credentials: null, loading: true });
            try {
              const res = await adminDataService.updateStudioStatus(id, 'Approved');
              if (res?.studio) {
                setLiveStudios((prev) =>
                  prev.map((s) => (s.id === id ? { ...s, ...res.studio } : s))
                );
              }
              // Credentials (unique temporary password) come from the
              // backend; never invent one locally. If none came back
              // (studio was already approved before unique passwords
              // existed), regenerate a real one so the password shown
              // is the password that signs in.
              if (res?.credentials?.password) {
                setApprovedConfirmationData({
                  studio: res.studio || approvingStudio,
                  credentials: res.credentials
                });
              } else {
                const regen = await adminDataService.regenerateStudioTemporaryPassword(id);
                setApprovedConfirmationData({
                  studio: regen.studio || approvingStudio,
                  credentials: regen.credentials
                });
              }
              window.dispatchEvent(new Event('admin_studios_updated'));
            } catch (err) {
              console.warn('Failed to approve studio:', err);
              setApprovedConfirmationData(null);
              fetchStudios();
              alert(err?.message || 'Failed to approve studio.');
            }
          }}
          onDecline={async (id) => {
            try {
              await adminDataService.updateStudioStatus(id, 'Declined');
              fetchStudios();
              setToastMessage(`Studio "${activeReviewStudio.name}" application declined.`);
              setTimeout(() => setToastMessage(''), 5000);
            } catch (err) {
              console.warn('Failed to decline studio:', err);
              alert('Failed to decline studio application.');
            }
            setActiveReviewStudio(null);
          }}
          onSuspend={async (id) => {
            try {
              await adminDataService.updateStudioStatus(id, 'Suspended');
              // Show the suspended state at once (and refresh) so
              // reopening offers Unsuspend/Reactivate, not Suspend again.
              setLiveStudios((prev) => prev.map((s) => (String(s.id) === String(id)
                ? { ...s, status: 'Suspended', reviewStatus: 'Suspended' } : s)));
              await fetchStudios();
              setToastMessage(`Studio "${activeReviewStudio.name}" has been suspended.`);
              setTimeout(() => setToastMessage(''), 5000);
            } catch (err) {
              console.warn('Failed to suspend studio:', err);
            }
            setActiveReviewStudio(null);
          }}
          onGrantWaiver={async (id) => {
            try {
              await adminDataService.updateStudio(id, {
                status: 'Approved',
                membership: 'Paid',
                membershipPaid: true,
                paymentStatus: 'paid',
                waiverGranted: true,
                waiverReason: 'Pilot waiver 90 days',
                waiverDate: new Date().toISOString()
              });
              setToastMessage('Pilot waiver granted for 90 days. Membership requirement fulfilled.');
              setTimeout(() => setToastMessage(''), 4000);
              fetchStudios();
            } catch (err) {
              console.warn('Failed to grant waiver:', err);
            }
            setActiveReviewStudio(null);
          }}
          onSaveDetails={async (id, updates) => {
            try {
              await adminDataService.updateStudio(id, updates);
              fetchStudios();
            } catch (err) {
              console.warn('Failed to update studio details:', err);
              throw err;
            }
          }}
        />
      )}

      {/* Studio Approved Confirmation Screen with Generated Credentials */}
      {approvedConfirmationData && (
          <StudioApprovedScreen
            studio={approvedConfirmationData.studio}
            credentials={approvedConfirmationData.credentials}
            loading={Boolean(approvedConfirmationData.loading)}
            onClose={() => setApprovedConfirmationData(null)}
            onViewStudios={() => {
              setApprovedConfirmationData(null);
              fetchStudios();
            }}
          />
      )}

      {/* In-app Studio Profile Preview Modal */}
      {activePreviewStudio && (
        <StudioProfilePreviewModal
          isOpen={Boolean(activePreviewStudio)}
          studio={activePreviewStudio}
          onClose={() => setActivePreviewStudio(null)}
        />
      )}

      {/* Floating Status Notification Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 left-6 sm:left-auto z-50 max-w-md bg-slate-900 text-white text-xs px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom-3 duration-200 border border-slate-700">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="flex-1 min-w-0 wrap-anywhere leading-snug">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage('')}
            className="text-slate-400 hover:text-white ml-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
