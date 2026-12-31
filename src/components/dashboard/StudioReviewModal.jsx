import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  X,
  Check,
  CheckCircle2,
  CreditCard,
  Eye,
  ShieldAlert,
  ShieldCheck,
  AlertCircle,
  Loader2,
  KeyRound
} from 'lucide-react';
import {
  resolveStudioCoordinates,
  formatStudioLocation
} from '../../utils/locationHelper';
import { computeTerritory, sanitizeSpacingMiles, storedStudioCoordinates } from '../../utils/territory';
import StudioLocationFields from '../common/StudioLocationFields';
import { adminDataService } from '../../services/adminDataService';
import { formatMoney } from '../../utils/financial';
import StudioProfilePreviewModal from './StudioProfilePreviewModal';
import SuspendStudioModal from './SuspendStudioModal';
import ImageLightbox from './ImageLightbox';
import StudioApprovedScreen from './StudioApprovedScreen';

export default function StudioReviewModal({
  studio,
  allStudios = [],
  networkSettings,
  onClose,
  onBack,
  onApprove,
  onDecline,
  onSuspend,
  onGrantWaiver,
  onSaveDetails
}) {
  if (!studio) return null;

  const [studiosList, setStudiosList] = useState(Array.isArray(allStudios) && allStudios.length > 0 ? allStudios : []);
  const [isDeclining, setIsDeclining] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [isGrantingWaiver, setIsGrantingWaiver] = useState(false);
  const [isSuspending, setIsSuspending] = useState(false);
  const [showSuspendConfirm, setShowSuspendConfirm] = useState(false);
  const [waiverActive, setWaiverActive] = useState(Boolean(studio.waiverGranted));
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [businessDocuments, setBusinessDocuments] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [isRegeneratingPassword, setIsRegeneratingPassword] = useState(false);
  const [regeneratedCredentials, setRegeneratedCredentials] = useState(null);

  // Edit-location form (address autocomplete + map pin). Admin had no studio
  // edit form before; this is it, saved through onSaveDetails when the
  // parent provides it, otherwise directly through the admin API.
  const [editingLocation, setEditingLocation] = useState(false);
  const [locationForm, setLocationForm] = useState(null);
  const [locationSaving, setLocationSaving] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationSaved, setLocationSaved] = useState(false);

  useEffect(() => {
    setEditingLocation(false);
    setLocationError('');
    setLocationSaved(false);
    const coords = storedStudioCoordinates(studio);
    setLocationForm({
      address: studio.address || studio.streetAddress || '',
      zip: studio.zip || studio.zipCode || studio.postalCode || '',
      city: studio.city || '',
      state: studio.state || '',
      latitude: coords ? coords.lat : null,
      longitude: coords ? coords.lng : null,
    });
    // Reset only when a different studio is opened, not on parent polls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio.id]);

  const handleSaveLocation = async () => {
    if (!locationForm) return;
    const address = locationForm.address.trim();
    const city = locationForm.city.trim();
    if (!address && !city) {
      setLocationError('Enter a street address or a city before saving.');
      return;
    }
    const { latitude, longitude } = locationForm;
    const hasLat = latitude !== null && latitude !== undefined && latitude !== '';
    const hasLng = longitude !== null && longitude !== undefined && longitude !== '';
    if (!hasLat || !hasLng
      || !Number.isFinite(Number(latitude)) || Math.abs(Number(latitude)) > 90
      || !Number.isFinite(Number(longitude)) || Math.abs(Number(longitude)) > 180
      || (Number(latitude) === 0 && Number(longitude) === 0)) {
      setLocationError('Set the shop pin on the map before saving - drag the pin, use current location, or select an address suggestion.');
      return;
    }
    setLocationSaving(true);
    setLocationError('');
    setLocationSaved(false);
    const updates = {
      address,
      city,
      state: locationForm.state.trim(),
      zip: locationForm.zip.trim(),
      latitude: hasLat ? Number(latitude) : null,
      longitude: hasLng ? Number(longitude) : null,
    };
    try {
      if (onSaveDetails) await onSaveDetails(studio.id, updates);
      else await adminDataService.updateStudio(studio.id, updates);
      window.dispatchEvent(new Event('admin_studios_updated'));
      setLocationSaved(true);
      setEditingLocation(false);
    } catch (err) {
      setLocationError(err?.message || 'Failed to save studio location.');
    } finally {
      setLocationSaving(false);
    }
  };

  // Snapshot the studios list once per reviewed studio. Parent polling
  // recreates the allStudios array, and re-syncing on every identity change
  // made the territory result flicker while the modal was open.
  const snapshotStudioIdRef = useRef(null);
  useEffect(() => {
    if (snapshotStudioIdRef.current === studio.id) return;
    snapshotStudioIdRef.current = studio.id;
    if (Array.isArray(allStudios) && allStudios.length > 0) {
      setStudiosList(allStudios);
    } else {
      adminDataService.getStudios().then(data => {
        if (Array.isArray(data)) setStudiosList(data);
      }).catch(() => { });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio.id]);

  useEffect(() => {
    let cancelled = false;
    adminDataService.getStudioDocuments(studio.id).then((docs) => { if (!cancelled) setBusinessDocuments(docs); }).catch(() => { if (!cancelled) setBusinessDocuments([]); });
    return () => { cancelled = true; };
  }, [studio.id]);

  useEffect(() => {
    if (studio.waiverGranted !== undefined) {
      setWaiverActive(Boolean(studio.waiverGranted));
    }
  }, [studio.waiverGranted]);

  const activeSpacing = sanitizeSpacingMiles(networkSettings?.studioSpacing);

  const isPending = studio.status === 'In review' || studio.reviewStatus === 'In review';
  const isPaid = Boolean(studio.membershipPaid === true || studio.paymentStatus === 'paid' || studio.membership === 'Paid' || waiverActive);
  const [membershipActive, setMembershipActive] = useState(isPaid);
  // Parents pass the approval state under different field names
  // (status / reviewStatus / approval); a suspended studio must show
  // Suspended + Reactivate on reopen whichever one carries it.
  const propStatus = [studio.status, studio.reviewStatus, studio.approval, studio.approvalStatus, studio.studioStatus]
    .find((value) => ['Suspended', 'Declined', 'Approved', 'In review'].includes(value));
  const [studioStatus, setStudioStatus] = useState(propStatus || (isPending ? 'In review' : 'Approved'));
  const [isReactivating, setIsReactivating] = useState(false);

  useEffect(() => {
    if (propStatus) setStudioStatus(propStatus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio.id, propStatus]);

  useEffect(() => {
    setMembershipActive(Boolean(studio.membershipPaid === true || studio.paymentStatus === 'paid' || studio.membership === 'Paid' || waiverActive));
  }, [studio.membershipPaid, studio.paymentStatus, studio.membership, waiverActive]);

  const [resolvedCoords, setResolvedCoords] = useState({});
  const [territoryChecking, setTerritoryChecking] = useState(true);
  const attemptedGeoIdsRef = useRef(new Set());

  // Resolve coordinates for all studios in one batch and publish them in a
  // single state update. Updating one studio at a time flipped the territory
  // label between passed/conflict as each geocode result arrived.
  useEffect(() => {
    let mounted = true;
    const all = [studio, ...(studiosList || [])].filter(Boolean);
    const pending = all.filter((st) => st && st.id && !attemptedGeoIdsRef.current.has(st.id));
    if (pending.length === 0) {
      setTerritoryChecking(false);
      return undefined;
    }
    pending.forEach((st) => attemptedGeoIdsRef.current.add(st.id));
    setTerritoryChecking(true);
    Promise.all(pending.map(async (st) => {
      try {
        const coords = await resolveStudioCoordinates(st);
        return coords ? [st.id, coords] : null;
      } catch {
        return null;
      }
    })).then((entries) => {
      if (!mounted) return;
      const found = entries.filter(Boolean);
      if (found.length > 0) {
        setResolvedCoords(prev => ({ ...prev, ...Object.fromEntries(found) }));
      }
      setTerritoryChecking(false);
    });
    return () => { mounted = false; };
    // studio identity changes on parent polls; key on its id + list snapshot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio.id, studiosList]);

  // Parse location cleanly from address & PIN
  const loc = formatStudioLocation(studio);
  const streetAddr = studio.address || studio.streetAddress || loc.primary;
  const studioCity = loc.primary;
  const studioState = (studio.state && studio.state !== 'TX') ? studio.state : '';
  const studioZip = studio.zip || studio.postalCode || '';

  // 1. Territory verdict: same shared computation as Overview/Territories.
  const territoryInfo = useMemo(() => {
    const result = computeTerritory(
      { ...studio, waiverGranted: waiverActive || studio.waiverGranted },
      studiosList,
      activeSpacing,
      resolvedCoords
    );
    if (territoryChecking && !result.hasWaiver && result.verdict === 'pending') {
      return {
        ...result,
        territoryLabel: 'Checking territory...',
        territoryDistance: 'Verifying distance from nearby studios',
        isPassed: false,
        isChecking: true
      };
    }
    return {
      ...result,
      territoryLabel: result.verdict === 'clear' ? 'Territory check passed' : result.label,
      territoryDistance: result.detail,
      isChecking: false
    };
  }, [studio, studiosList, activeSpacing, waiverActive, resolvedCoords, territoryChecking]);

  // 2. DYNAMIC MEMBERSHIP CHECK CALCULATION
  const membershipFee = studio.paidAmount || studio.fee || studio.membershipFee || networkSettings?.membershipFee || '';
  const membershipCurrency = studio.membershipCurrency || studio.currencyCode || studio.currency || studio.pricing?.currencyCode || 'USD';

  // 3. DYNAMIC STUDIO APPROVAL STATUS
  const isApproved = studioStatus === 'Approved';
  const isDeclined = studioStatus === 'Declined';
  const isSuspended = studioStatus === 'Suspended';

  const currentDetails = {
    name: studio.name || 'Tailoring Studio',
    tagline: studio.tagline || (isPending ? 'A new studio applying to join the network.' : 'Thoughtful tailoring. A beautiful fit.'),
    initials: studio.initials || (studio.name ? studio.name.split(' ').filter(Boolean).map(n => n[0]).join('').slice(0, 2).toUpperCase() : 'ST'),
    avatarBg: studio.avatarBg || 'bg-[#E6F0EF] text-[#2F554A]',
    owner: studio.owner || 'Owner',
    email: studio.email || 'studio@example.com',
    phone: studio.phone || '(512) 555-0100',
    address: streetAddr,
    city: studioCity,
    state: studioState,
    zip: studioZip,
    specialties: Array.isArray(studio.specialties) && studio.specialties.length > 0
      ? studio.specialties.join(', ')
      : (studio.specialties || 'Everyday'),
    image: studio.image || '',
    about: studio.about || studio.bio || 'A new neighborhood alteration studio applying to join the network.'
  };

  const handleApprovePublish = async () => {
    setIsApproving(true);
    try {
      setStudioStatus('Approved');
      setMembershipActive(true);
      if (onApprove) {
        await onApprove(studio.id);
      } else {
        await adminDataService.updateStudioStatus(studio.id, 'Approved');
        window.dispatchEvent(new Event('admin_studios_updated'));
        onClose();
      }
    } catch (err) {
      console.warn('Approve studio error:', err);
      alert(err.message || 'Failed to approve studio.');
    } finally {
      setIsApproving(false);
    }
  };

  const handleDecline = async () => {
    setIsDeclining(true);
    try {
      setStudioStatus('Declined');
      if (onDecline) {
        await onDecline(studio.id);
      } else {
        await adminDataService.updateStudioStatus(studio.id, 'Declined');
        window.dispatchEvent(new Event('admin_studios_updated'));
        onClose();
      }
    } catch (err) {
      console.warn('Decline studio error:', err);
      alert(err.message || 'Failed to decline studio application.');
    } finally {
      setIsDeclining(false);
    }
  };

  const handleGrantPilotWaiver = async () => {
    setIsGrantingWaiver(true);
    try {
      if (onGrantWaiver) {
        await onGrantWaiver(studio.id);
      } else {
        await adminDataService.updateStudio(studio.id, {
          waiverGranted: true,
          waiverReason: 'Pilot waiver 90 days',
          waiverDate: new Date().toISOString()
        });
        window.dispatchEvent(new Event('admin_studios_updated'));
      }
      setWaiverActive(true);
      setMembershipActive(true);
    } catch (err) {
      console.warn('Grant pilot waiver error:', err);
      alert(err.message || 'Failed to grant pilot waiver.');
    } finally {
      setIsGrantingWaiver(false);
    }
  };

  // Already-approved studios (e.g. approved before unique temporary
  // passwords existed) have no showable password - only its hash is
  // stored. Regenerating issues a fresh unique one; the modal then shows
  // the real password that signs in, never a hardcoded placeholder.
  const handleRegeneratePassword = async () => {
    if (!window.confirm('Generate a new temporary password for this studio? The old password will stop working, and the new one will be emailed to the studio.')) return;
    setIsRegeneratingPassword(true);
    // Loading state first: never flash the old/default password.
    setRegeneratedCredentials({ studio, credentials: null, loading: true });
    try {
      const res = await adminDataService.regenerateStudioTemporaryPassword(studio.id);
      setRegeneratedCredentials({ studio: res.studio || studio, credentials: res.credentials });
    } catch (err) {
      setRegeneratedCredentials(null);
      alert(err?.message || 'Failed to regenerate the temporary password.');
    } finally {
      setIsRegeneratingPassword(false);
    }
  };

  const handlePreviewProfile = () => {
    setIsPreviewOpen(true);
  };

  // Portal to <body>: the page-entrance animation on <main> children creates a
  // stacking context that traps this fixed overlay under the sticky header.
  return createPortal(
    <div className="fixed inset-0 bg-slate-900/45 flex p-3 sm:p-6 z-[100] overflow-y-auto overscroll-contain select-none font-['Inter',Arial,sans-serif]">
      <div
        className="bg-white rounded-3xl max-w-3xl w-full m-auto shadow-2xl border border-slate-200/80 overflow-hidden flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)]"
        onClick={(e) => e.stopPropagation()}
      >

        {/* Modal Top Header Bar matching Figma Image 21 & 22 */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to membership details"
                title="Back to membership details"
                className="w-10 h-10 rounded-full border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 transition cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 stroke-[2.2]" />
              </button>
            )}
            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              Studio review
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-500 hover:text-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-8 space-y-6 overflow-y-auto overscroll-contain flex-1 min-h-0">

          {/* Studio Profile Top Header matching Figma Image 21 & 22 */}
          <div className="flex items-start gap-4 min-w-0">
            {currentDetails.image ? (
              <button
                type="button"
                onClick={() => setLightboxImage({ src: currentDetails.image, alt: currentDetails.name })}
                className="w-14 h-14 rounded-2xl shrink-0 shadow-2xs overflow-hidden cursor-zoom-in p-0 border-0 bg-transparent"
                title="View full image"
                aria-label={`View full image of ${currentDetails.name}`}
              >
                <img src={currentDetails.image} alt={currentDetails.name} className="w-full h-full object-cover" />
              </button>
            ) : (
              <div className={`w-14 h-14 rounded-2xl ${currentDetails.avatarBg} font-bold text-lg flex items-center justify-center shrink-0 shadow-2xs overflow-hidden`}>
                {currentDetails.initials}
              </div>
            )}

            <div className="flex-1 min-w-0">
              <h3 className="text-xl sm:text-2xl font-bold text-slate-900 leading-tight wrap-anywhere">
                {currentDetails.name}
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5 font-normal wrap-anywhere">
                {currentDetails.tagline}
              </p>

              {/* Status Badges matching Figma Image 21 & 22 */}
              <div className="flex items-center gap-2 mt-2.5">
                {isApproved ? (
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-[#E2F1EC] text-[#14705C] border border-emerald-200">
                    Approved
                  </span>
                ) : isDeclined ? (
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                    Declined
                  </span>
                ) : isSuspended ? (
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                    Suspended
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-[#F0F6F4] text-[#2F554A] border border-[#BED8D1]">
                    In review
                  </span>
                )}

                {membershipActive ? (
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-[#E2F1EC] text-[#14705C] border border-emerald-200">
                    Paid
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-[#F0F6F4] text-[#2F554A] border border-[#BED8D1]">
                    Payment required
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Two-Column Grid: Business Details & Publication Requirements */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-1 items-stretch">

            {/* Left Column: Business details */}
            <div className="md:col-span-6 space-y-4 min-w-0">
              <h4 className="text-xs font-bold text-slate-900">
                Business details
              </h4>

              <div className="space-y-3.5 text-xs">
                {/* Owner */}
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 border-b border-slate-50 pb-2.5">
                  <span className="text-slate-400 font-normal">Owner</span>
                  <span className="font-semibold text-slate-900 text-right wrap-anywhere">{currentDetails.owner}</span>
                </div>

                {/* Email */}
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 border-b border-slate-50 pb-2.5">
                  <span className="text-slate-400 font-normal">Email</span>
                  <span className="font-normal text-slate-700 text-right select-all wrap-anywhere">{currentDetails.email}</span>
                </div>

                {/* Phone */}
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 border-b border-slate-50 pb-2.5">
                  <span className="text-slate-400 font-normal">Phone</span>
                  <span className="font-normal text-slate-700 text-right wrap-anywhere">{currentDetails.phone}</span>
                </div>

                {/* Address */}
                <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-4 border-b border-slate-50 pb-2.5">
                  <span className="text-slate-400 font-normal">Address</span>
                  <span className="font-normal text-slate-700 text-right leading-relaxed wrap-anywhere">
                    {currentDetails.address || currentDetails.city}
                    {currentDetails.zip && (
                      <span className="block text-slate-500 text-[11px] mt-0.5 wrap-anywhere">
                        PIN {currentDetails.zip}
                      </span>
                    )}
                  </span>
                </div>

                {/* Specialties */}
                <div className="flex justify-between items-baseline gap-4 pb-1 min-w-0">
                  <span className="text-slate-400 font-normal shrink-0">Specialties</span>
                  <span className="font-normal text-slate-700 text-right min-w-0 flex-1 wrap-anywhere">
                    {currentDetails.specialties}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Column: Publication Requirements Box matching Figma Image 21 & 22 */}
            <div className="md:col-span-6 flex min-w-0">
              <div className="w-full h-full bg-[#F4F9F8] border border-slate-200/80 rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5 min-w-0">
                <h4 className="text-xs font-bold text-slate-600">
                  Publication requirements
                </h4>

                <div className="space-y-5 text-xs flex-1 flex flex-col justify-center">
                  {/* 1. DYNAMIC TERRITORY CHECK */}
                  <div className="flex items-start gap-3">
                    {territoryInfo.hasConflict ? (
                      <ShieldAlert className="w-5 h-5 text-[#3B685A] shrink-0 mt-0.5" strokeWidth={1.75} />
                    ) : (
                      <CheckCircle2 className="w-5 h-5 text-[#14705C] shrink-0 mt-0.5" strokeWidth={1.75} />
                    )}
                    <div className="flex-1 min-w-0">
                      <span className={`font-semibold block leading-tight ${territoryInfo.hasConflict ? 'text-[#3B685A]' : 'text-[#14705C]'}`}>
                        {territoryInfo.territoryLabel}
                      </span>
                      <span className="text-[11.5px] text-slate-500 block mt-0.5 leading-relaxed wrap-anywhere">
                        {territoryInfo.territoryDistance}
                      </span>
                    </div>
                  </div>

                  {/* 2. DYNAMIC MEMBERSHIP CHECK */}
                  <div className="flex items-start gap-3">
                    {membershipActive ? (
                      <CheckCircle2 className="w-5 h-5 text-[#14705C] shrink-0 mt-0.5" strokeWidth={1.75} />
                    ) : (
                      <CreditCard className="w-5 h-5 text-[#3B685A] shrink-0 mt-0.5" strokeWidth={1.75} />
                    )}
                    <div>
                      <span className={`font-semibold block leading-tight ${membershipActive ? 'text-[#14705C]' : 'text-[#3B685A]'}`}>
                        {membershipActive ? 'Membership paid' : 'Membership is not active'}
                      </span>
                      <span className="text-[11.5px] text-slate-500 block mt-0.5">
                        {membershipFee ? `${formatMoney(membershipFee, membershipCurrency)} per month` : 'Monthly membership'}
                      </span>
                    </div>
                  </div>

                  {/* 3. DYNAMIC STUDIO APPROVAL CHECK */}
                  <div className="flex items-start gap-3">
                    {isApproved ? (
                      <CheckCircle2 className="w-5 h-5 text-[#14705C] shrink-0 mt-0.5" strokeWidth={1.75} />
                    ) : isDeclined ? (
                      <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.75} />
                    ) : (
                      <Eye className="w-5 h-5 text-[#3B685A] shrink-0 mt-0.5" strokeWidth={1.75} />
                    )}
                    <div>
                      <span className={`font-semibold block leading-tight ${isApproved ? 'text-[#14705C]' : isDeclined ? 'text-rose-700' : 'text-[#3B685A]'
                        }`}>
                        {isApproved
                          ? 'Studio approved'
                          : isDeclined
                            ? 'Studio declined'
                            : 'Business review required'}
                      </span>
                      <span className="text-[11.5px] text-slate-500 block mt-0.5">
                        Confirm quality, identity and storefront details.
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>

          {/* Edit studio location: Places Autocomplete + draggable map pin */}
          {studio.id && locationForm && (
            <div className="mt-5 border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900">Studio location</h4>
                {!editingLocation && (
                  <button
                    type="button"
                    onClick={() => { setEditingLocation(true); setLocationSaved(false); setLocationError(''); }}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-blue-700"
                  >
                    Edit location
                  </button>
                )}
              </div>
              {locationSaved && !editingLocation && (
                <p role="status" className="text-xs font-medium text-emerald-700">Location saved.</p>
              )}
              {editingLocation ? (
                <>
                  <StudioLocationFields
                    required
                    idPrefix="edit-studio-location"
                    value={locationForm}
                    onChange={(patch) => setLocationForm((prev) => ({ ...prev, ...patch }))}
                  />
                  {locationError && <p role="alert" className="text-xs font-medium text-rose-600">{locationError}</p>}
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={locationSaving}
                      onClick={() => { setEditingLocation(false); setLocationError(''); }}
                      className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={locationSaving}
                      onClick={handleSaveLocation}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {locationSaving ? 'Saving...' : 'Save location'}
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-500 leading-relaxed wrap-anywhere">
                  {[locationForm.address, locationForm.city, [locationForm.state, locationForm.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'No address recorded yet.'}
                  {locationForm.latitude !== null && locationForm.longitude !== null
                    ? ` (${Number(locationForm.latitude).toFixed(5)}, ${Number(locationForm.longitude).toFixed(5)})`
                    : ' No map pin recorded yet - territory spacing cannot be verified until one is set.'}
                </p>
              )}
            </div>
          )}

                    <div className="mt-5 border border-slate-200 rounded-2xl p-5">
            <h4 className="text-sm font-bold text-slate-900">Business documents for verification ({businessDocuments === null ? '...' : businessDocuments.length})</h4>
            {businessDocuments === null ? <p className="text-xs text-slate-500 mt-2">Loading documents...</p>
              : businessDocuments.length === 0 ? <p className="text-xs text-amber-700 mt-2">No documents uploaded. At least 2 business documents are required for new registrations.</p>
              : <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">{businessDocuments.map((doc, i) => (
                  String(doc.type || '').startsWith('image/') ? (
                  <button key={i} type="button" onClick={() => setLightboxImage({ src: doc.dataUrl, alt: doc.name || 'Business document' })} title="View full image" className="flex items-center gap-3 border border-slate-200 rounded-xl p-3 hover:border-blue-400 min-w-0 text-left bg-white cursor-zoom-in w-full">
                    <img src={doc.dataUrl} alt={doc.name || 'Business document'} className="w-12 h-12 object-cover rounded-lg shrink-0" />
                    <span className="text-xs font-semibold text-slate-700 break-all min-w-0">{doc.name || `Document ${i + 1}`}</span>
                  </button>
                  ) : (
                  <a key={i} href={doc.dataUrl} target="_blank" rel="noreferrer" download={doc.name || undefined} className="flex items-center gap-3 border border-slate-200 rounded-xl p-3 hover:border-blue-400 min-w-0">
                    <span className="w-12 h-12 rounded-lg bg-red-50 text-red-600 text-xs font-bold flex items-center justify-center shrink-0">PDF</span>
                    <span className="text-xs font-semibold text-slate-700 break-all min-w-0">{doc.name || `Document ${i + 1}`}</span>
                  </a>
                  )))}</div>}
          </div>

{/* About the studio Section matching Figma Image 21 & 22 */}
          <div className="space-y-2 pt-2">
            <h4 className="text-xs font-bold text-slate-900">
              About the studio
            </h4>
            <p className="text-xs text-slate-500 leading-relaxed font-normal wrap-anywhere">
              {currentDetails.about}
            </p>
          </div>

          {/* Notice Callout Box matching Figma Image 21 & 22 */}
          <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70 flex items-center gap-2.5 text-xs text-slate-500 font-normal">
            <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Approval requires an active paid membership or pilot waiver and a clear {activeSpacing}-mile territory check.</span>
          </div>

        </div>

        {/* Modal Bottom Actions Bar matching Figma Image 21 & 22 */}
        <div className="px-4 sm:px-8 py-4 bg-white border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {/* Left Action Buttons: Preview profile & Grant pilot waiver */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handlePreviewProfile}
              className="px-4 py-2 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl transition shadow-2xs cursor-pointer"
            >
              Preview profile
            </button>

            <button
              type="button"
              disabled={isGrantingWaiver}
              onClick={handleGrantPilotWaiver}
              className={`px-4 py-2 border text-xs font-semibold rounded-xl transition shadow-2xs cursor-pointer inline-flex items-center gap-1.5 ${waiverActive
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-800'
                }`}
            >
              {isGrantingWaiver ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-600" />
                  <span>Granting...</span>
                </>
              ) : waiverActive ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[2.5]" />
                  <span>Pilot waiver active</span>
                </>
              ) : (
                <span>Grant pilot waiver</span>
              )}
            </button>
          </div>

          {/* Right Action Buttons: Decline & Approve & publish */}
          <div>
            {isPending ? (
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  disabled={isDeclining || isApproving}
                  onClick={handleDecline}
                  className="text-xs font-semibold text-[#3B685A] hover:text-rose-700 transition cursor-pointer disabled:opacity-50"
                >
                  {isDeclining ? 'Declining...' : 'Decline'}
                </button>
                <button
                  type="button"
                  disabled={isApproving || isDeclining}
                  onClick={handleApprovePublish}
                  className="px-5 py-2.5 bg-[#0E3F48] hover:bg-[#0A333C] text-white text-xs font-bold rounded-xl transition shadow-xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isApproving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Publishing...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Approve &amp; publish</span>
                    </>
                  )}
                </button>
              </div>
            ) : isDeclined ? (
              <div className="flex items-center gap-3">
                <span className="text-xs text-rose-600 font-semibold">
                  Declined
                </span>
                <button
                  type="button"
                  disabled={isApproving}
                  onClick={handleApprovePublish}
                  className="px-5 py-2.5 bg-[#0E3F48] hover:bg-[#0A333C] text-white text-xs font-bold rounded-xl transition shadow-xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isApproving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Publishing...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Approve &amp; Publish</span>
                    </>
                  )}
                </button>
              </div>
            ) : isSuspended ? (
              <div className="flex items-center gap-3">
                <span className="text-xs text-rose-600 font-semibold">Suspended</span>
                <button
                  type="button"
                  disabled={isReactivating}
                  onClick={async () => {
                    setIsReactivating(true);
                    try {
                      if (onApprove) {
                        await onApprove(studio.id);
                      } else {
                        await adminDataService.updateStudioStatus(studio.id, 'Approved');
                        window.dispatchEvent(new Event('admin_studios_updated'));
                        onClose();
                      }
                      setStudioStatus('Approved');
                    } catch (err) {
                      alert(err?.message || 'Could not reactivate this studio.');
                    } finally {
                      setIsReactivating(false);
                    }
                  }}
                  className="px-5 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold rounded-xl transition cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isReactivating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isReactivating ? 'Reactivating...' : 'Unsuspend / reactivate listing'}
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                {!(studio.isPreloaded && !studio.isClaimed) && (
                  <button
                    type="button"
                    disabled={isRegeneratingPassword}
                    onClick={handleRegeneratePassword}
                    className="px-5 py-2.5 bg-[#0E3F48] hover:bg-[#0A333C] text-white text-xs font-bold rounded-xl transition shadow-xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isRegeneratingPassword ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <KeyRound className="w-3.5 h-3.5" />
                    )}
                    <span>{isRegeneratingPassword ? 'Generating...' : 'Regenerate temporary password'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowSuspendConfirm(true)}
                  className="px-5 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/70 text-xs font-bold rounded-xl transition cursor-pointer"
                >
                  Suspend listing
                </button>
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Suspend Listing Confirmation Overlay (Screen 30) */}
      {showSuspendConfirm && (
        <div className="fixed inset-0 z-[60] bg-[#F4F8F8] overflow-y-auto">
          <SuspendStudioModal
            isSuspending={isSuspending}
            onClose={() => setShowSuspendConfirm(false)}
            onKeepActive={() => setShowSuspendConfirm(false)}
            onConfirmSuspension={async () => {
              setIsSuspending(true);
              try {
                if (onSuspend) {
                  await onSuspend(studio.id);
                } else {
                  await adminDataService.updateStudioStatus(studio.id, 'Suspended');
                }
                setStudioStatus('Suspended');
                setShowSuspendConfirm(false);
                onClose();
              } catch (err) {
                console.warn('Failed to suspend studio:', err);
              } finally {
                setIsSuspending(false);
              }
            }}
          />
        </div>
      )}

      {/* In-app Studio Profile Preview Popup */}
      {lightboxImage && (
        <ImageLightbox src={lightboxImage.src} alt={lightboxImage.alt} onClose={() => setLightboxImage(null)} />
      )}

      {regeneratedCredentials && (
          <StudioApprovedScreen
            studio={regeneratedCredentials.studio}
            credentials={regeneratedCredentials.credentials}
            loading={Boolean(regeneratedCredentials.loading)}
            onClose={() => setRegeneratedCredentials(null)}
            onViewStudios={() => setRegeneratedCredentials(null)}
          />
      )}

      {isPreviewOpen && (
        <StudioProfilePreviewModal
          isOpen={isPreviewOpen}
          studio={studio}
          onClose={() => setIsPreviewOpen(false)}
          onApprove={isPending ? handleApprovePublish : undefined}
          onDecline={isPending ? handleDecline : undefined}
        />
      )}
    </div>,
    document.body
  );
}
