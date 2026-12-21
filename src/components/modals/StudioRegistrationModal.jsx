import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { studioService } from '../../services/studioService';
import { geocodeAddress } from '../../utils/locationHelper';
import ImageCropZoomModal from '../common/ImageCropZoomModal';
import CountryPhoneInput from '../common/CountryPhoneInput';
import AddressAutocomplete from '../common/AddressAutocomplete';
import StudioLocationPicker from '../common/StudioLocationPicker';
import {
  ArrowLeft,
  X,
  Briefcase,
  MapPin,
  ArrowRight,
  CheckCircle2,
  Upload,
  Trash2,
  Check,
  AlertCircle,
  ShieldCheck,
  CreditCard,
  Lock,
  Loader2,
  Crop,
  Mail,
  Building2
} from 'lucide-react';

const ABOUT_WORD_LIMIT = 100;
const countWords = (value) => (value || '').trim().split(/\s+/).filter(Boolean).length;

/**
 * Membership step (admin-created studio). No card is collected here: the
 * studio is registered unpaid with a basic listing. The owner then adds a
 * card upfront through Stripe Checkout in the Studio Panel, gets the free
 * trial, and the monthly fee auto-debits after the trial until the studio
 * cancels in the Stripe billing portal.
 */
function StudioMembershipStep({ formData, fee, trialDays = 14, spacing = '5', setStep, handleExecuteRegistration, isSubmitting }) {
  const trial = Number(trialDays);
  const hasTrial = Number.isFinite(trial) && trial > 0;
  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden font-['HelveticaCustom','Helvetica',Arial,sans-serif]">
      <div className="p-5 sm:p-6 space-y-4 min-h-0 overflow-y-auto overscroll-contain flex-1">
        <div className="bg-[#F0F6F4] border border-[#BED8D1] rounded-2xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded border border-blue-200">Studio Membership</span>
              <h3 className="font-bold text-base sm:text-lg text-slate-900 mt-1">{formData.studioName || 'Your Alteration Studio'}</h3>
              <p className="text-xs text-slate-600">{formData.streetAddress ? `${formData.streetAddress}, ZIP ${formData.zipCode}` : 'Protected territory network listing'}</p>
            </div>
            <div className="text-right shrink-0"><span className="text-2xl sm:text-3xl font-extrabold text-slate-900">${fee}</span><span className="text-[11px] text-slate-500 block font-normal">/ month flat</span></div>
          </div>
          <div className="pt-2 border-t border-blue-200/60 text-xs text-slate-700 space-y-1.5 font-normal">
            <div className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /><span>{spacing}-mile protected territory radius spacing</span></div>
            <div className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /><span>{hasTrial ? `${trial}-day free trial, card taken upfront in Stripe Checkout` : 'Card taken upfront in Stripe Checkout, first payment due at checkout'}</span></div>
            <div className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /><span>{hasTrial ? `Then $${fee}/month auto-debits after the trial, every month until the studio cancels in the Stripe billing portal` : `$${fee}/month auto-debits every month until the studio cancels in the Stripe billing portal`}</span></div>
          </div>
        </div>
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2 text-xs text-slate-600 leading-relaxed font-normal">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>This studio will be registered <strong>unpaid</strong> with a basic public listing. No card is collected in admin. The studio owner starts {hasTrial ? `the ${trial}-day free trial` : 'the membership'} by adding a card in Stripe Checkout in the Studio Panel; premium unlocks after Stripe confirms the subscription.</span>
        </div>
      </div>
      <div className="px-5 sm:px-6 py-3.5 sm:py-4 border-t border-slate-100 bg-slate-50/80 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
        <button type="button" onClick={() => setStep('details')} className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer self-start sm:self-center inline-flex items-center gap-1"><ArrowLeft className="w-3.5 h-3.5" /><span>Back to details</span></button>
        <button type="button" disabled={isSubmitting} onClick={() => handleExecuteRegistration(false)} className="w-full sm:w-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs sm:text-sm rounded-xl transition cursor-pointer shadow-xs inline-flex items-center justify-center gap-1.5 disabled:bg-emerald-400">
          {isSubmitting ? (<><Loader2 className="w-3.5 h-3.5 animate-spin" /><span>Submitting...</span></>) : (<><Lock className="w-3.5 h-3.5" /><span>Register studio (unpaid)</span></>)}
        </button>
      </div>
    </div>
  );
}

/**
 * Main Studio Registration Modal Component
 */
export default function StudioRegistrationModal({
  isOpen,
  onClose,
  membershipFee = '300',
  trialDays = 14,
  studioSpacing = '5'
}) {
  const fileInputRef = useRef(null);

  const initialFormState = {
    studioName: '',
    ownerName: '',
    email: '',
    countryCode: '+1',
    countryIso: 'us',
    phone: '',
    streetAddress: '',
    zipCode: '',
    primarySpecialty: 'Everyday',
    about: '',
    image: '',
    businessDocuments: [],
    latitude: null,
    longitude: null,
    agreed: false
  };

  const [fee, setFee] = useState(membershipFee || '300');
  const [trial, setTrial] = useState(trialDays !== undefined && trialDays !== null ? Number(trialDays) : 14);
  const [spacing, setSpacing] = useState(studioSpacing || '5');
  const [step, setStep] = useState('details'); // 'details' | 'payment'
  const [formData, setFormData] = useState(initialFormState);
  const [imageError, setImageError] = useState('');
  const [documentsError, setDocumentsError] = useState('');
  const [aboutError, setAboutError] = useState('');
  const documentsInputRef = useRef(null);
  const [isLocationPickerOpen, setIsLocationPickerOpen] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [submittedStudio, setSubmittedStudio] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Crop / Zoom Modal state
  const [rawImageForCrop, setRawImageForCrop] = useState('');
  const [isCropModalOpen, setIsCropModalOpen] = useState(false);

  // Auto-geocode address dynamically via Photon API when user fills address / zip
  const lookupCoordinates = async (address, zip) => {
    const fullQuery = [address, zip, 'India'].filter(Boolean).join(', ').trim();
    if (fullQuery.length < 3) return;
    try {
      const geo = await geocodeAddress(fullQuery) || await geocodeAddress([address, zip].filter(Boolean).join(', '));
      if (geo && geo.lat && geo.lng) {
        setFormData((prev) => ({
          ...prev,
          latitude: geo.lat,
          longitude: geo.lng
        }));
      }
    } catch {
      // silent fallback
    }
  };

  const resolveCityState = (address, zip) => {
    const text = [address, zip].filter(Boolean).join(' ').toLowerCase();

    const CITY_STATE_MAP = {
      'raigarh': { city: 'Raigarh', state: 'Chhattisgarh' },
      'raipur': { city: 'Raipur', state: 'Chhattisgarh' },
      'bilaspur': { city: 'Bilaspur', state: 'Chhattisgarh' },
      'bhilai': { city: 'Bhilai', state: 'Chhattisgarh' },
      'durg': { city: 'Durg', state: 'Chhattisgarh' },
      'korba': { city: 'Korba', state: 'Chhattisgarh' },
      'noida': { city: 'Noida', state: 'Uttar Pradesh' },
      'greater noida': { city: 'Greater Noida', state: 'Uttar Pradesh' },
      'delhi': { city: 'Delhi', state: 'Delhi' },
      'gurgaon': { city: 'Gurgaon', state: 'Haryana' },
      'gurugram': { city: 'Gurugram', state: 'Haryana' },
      'faridabad': { city: 'Faridabad', state: 'Haryana' },
      'ghaziabad': { city: 'Ghaziabad', state: 'Haryana' },
      'mumbai': { city: 'Mumbai', state: 'Maharashtra' },
      'pune': { city: 'Pune', state: 'Maharashtra' },
      'bengaluru': { city: 'Bengaluru', state: 'Karnataka' },
      'bangalore': { city: 'Bengaluru', state: 'Karnataka' },
      'hyderabad': { city: 'Hyderabad', state: 'Telangana' },
      'chennai': { city: 'Chennai', state: 'Tamil Nadu' },
      'kolkata': { city: 'Kolkata', state: 'West Bengal' },
      'austin': { city: 'Austin', state: 'TX' }
    };

    for (const [key, mapping] of Object.entries(CITY_STATE_MAP)) {
      if (text.includes(key)) {
        return mapping;
      }
    }

    const digits = String(zip || '').replace(/\D/g, '');
    if (digits.startsWith('49')) return { city: 'Raigarh', state: 'Chhattisgarh' };
    if (digits.startsWith('201')) return { city: 'Noida', state: 'Uttar Pradesh' };
    if (digits.startsWith('110') || digits.startsWith('11')) return { city: 'Delhi', state: 'Delhi' };
    if (digits.startsWith('121') || digits.startsWith('122')) return { city: 'Gurgaon', state: 'Haryana' };
    if (digits.startsWith('400')) return { city: 'Mumbai', state: 'Maharashtra' };
    if (digits.startsWith('560')) return { city: 'Bengaluru', state: 'Karnataka' };

    const parts = (address || '').split(',').map(p => p.trim()).filter(Boolean);
    if (parts.length > 1) {
      return { city: parts[parts.length - 1], state: '' };
    }
    return { city: address || 'Current Location', state: '' };
  };

  // Reset form whenever modal is opened
  useEffect(() => {
    if (isOpen) {
      setFormData(initialFormState);
      setImageError('');
      setSubmittedStudio(null);
      setIsSubmitting(false);
      setStep('details');
      setRawImageForCrop('');
      setIsCropModalOpen(false);
      if (membershipFee) {
        setFee(String(membershipFee));
      }
      if (studioSpacing) {
        setSpacing(String(studioSpacing));
      }
      if (trialDays !== undefined && trialDays !== null) {
        setTrial(Number(trialDays));
      }
      studioService.getSettings().then((s) => {
        if (s?.membershipFee) setFee(String(s.membershipFee));
        if (s?.trialDays !== undefined && s?.trialDays !== null) setTrial(Number(s.trialDays));
        if (s?.studioSpacing) setSpacing(String(s.studioSpacing));
      });
    }
  }, [isOpen, membershipFee, trialDays, studioSpacing]);

  if (!isOpen) return null;

  // Image file handling & open Crop/Zoom modal
  const handleImageFile = (file) => {
    if (!file) return;
    setImageError('');
    const reader = new FileReader();
    reader.onload = (e) => {
      setRawImageForCrop(e.target.result);
      setIsCropModalOpen(true);
    };
    reader.readAsDataURL(file);
  };

  // Drag & drop handlers
  const handleDocumentFiles = (files) => {
    const selected = Array.from(files || []);
    const valid = selected.filter((f) => /^(image\/(png|jpe?g|webp)|application\/pdf)$/.test(f.type) && f.size <= 2 * 1024 * 1024);
    if (valid.length !== selected.length) { setDocumentsError('Documents must be PDF or image files, 2 MB or smaller each.'); return; }
    Promise.all(valid.map((file) => new Promise((resolve) => { const r = new FileReader(); r.onload = (e) => resolve({ name: file.name, type: file.type, size: file.size, dataUrl: e.target.result }); r.readAsDataURL(file); })))
      .then((docs) => setFormData((prev) => { const merged = [...(prev.businessDocuments || []), ...docs].slice(0, 5); if (merged.length >= 2) setDocumentsError(''); return { ...prev, businessDocuments: merged }; }));
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDraggingOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleImageFile(e.dataTransfer.files[0]);
    }
  };

  // Proceed to payment step
  const handleProceedToPayment = (e) => {
    e.preventDefault();
    if (!formData.agreed) return;
    const aboutWords = countWords(formData.about);
    if (aboutWords > ABOUT_WORD_LIMIT) {
      setAboutError(`About your studio must be ${ABOUT_WORD_LIMIT} words or fewer (currently ${aboutWords} words).`);
      return;
    }
    setAboutError('');

    if (!formData.businessDocuments || formData.businessDocuments.length < 2) {
      setDocumentsError('Please upload at least 2 business documents for verification.');
      return;
    }
    setDocumentsError('');
    // Validate required studio storefront image
    if (!formData.image || !formData.image.trim()) {
      setImageError('Studio image is required. Please upload a storefront or workshop photo.');
      return;
    }
    setImageError('');
    setStep('payment');
  };

  // Final Registration Execution
  const handleExecuteRegistration = async (isPaid = false, stripePaymentIntentId = null) => {
    setIsSubmitting(true);
    try {
      const { city: resolvedCity, state: resolvedState } = resolveCityState(formData.streetAddress, formData.zipCode);
      const rawPhone = (formData.phone || '').trim();
      const code = formData.countryCode || '+1';
      const formattedPhone = rawPhone
        ? (rawPhone.startsWith('+') ? rawPhone : `${code} ${rawPhone}`)
        : '';

      await studioService.registerStudio({
        name: formData.studioName.trim(),
        owner: formData.ownerName.trim() || 'Owner',
        email: formData.email.trim(),
        phone: formattedPhone,
        address: formData.streetAddress.trim(),
        zip: formData.zipCode.trim(),
        city: resolvedCity,
        state: resolvedState,
        specialties: [formData.primarySpecialty || 'Everyday'],
        services: [],
        startingPrice: '$25',
        turnaround: '2â€“3 business days',
        hours: 'Monâ€“Sat 9:30 AM â€“ 7:30 PM',
        image: formData.image,
        businessDocuments: formData.businessDocuments || [],
        bio: formData.about.trim(),
        latitude: formData.latitude,
        longitude: formData.longitude,
        membershipPaid: isPaid,
        paymentStatus: isPaid ? 'paid' : 'unpaid',
        membership: isPaid ? 'Paid' : 'Payment required',
        paidAmount: isPaid ? String(fee) : '0',
        stripePaymentIntentId: stripePaymentIntentId || null
      });

      window.dispatchEvent(new Event('studios_updated'));
      window.dispatchEvent(new Event('admin_studios_updated'));
      setSubmittedStudio({
        name: formData.studioName.trim(),
        owner: formData.ownerName.trim(),
        email: formData.email.trim(),
        phone: formattedPhone,
        address: formData.streetAddress.trim(),
        zip: formData.zipCode.trim(),
        isPaid,
        fee
      });
      setStep('details');
    } catch (err) {
      console.warn('Studio registration error:', err.message);
      alert(err.message || 'Failed to submit application. Please check your details.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Portal to <body>: the page-entrance animation on <main> children creates a
  // stacking context that traps this fixed overlay under the sticky header.
  return createPortal(
    <>
      <div
        style={{ fontFamily: "'Helvetica', 'HelveticaCustom', Arial, sans-serif" }}
        className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex p-3 sm:p-4 overflow-y-auto overscroll-contain"
      >
        <div
          className="bg-white rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden m-auto max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] flex flex-col animate-in fade-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Header Bar matching user's image */}
          <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0 bg-white">
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 transition cursor-pointer shrink-0"
              title="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <h2 className="font-bold text-base sm:text-lg text-slate-900 tracking-tight text-center px-2 truncate min-w-0">
              Bring your craft to the neighborhood
            </h2>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 transition cursor-pointer shrink-0"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* =========================================================================
              SCREEN 1: SUBMITTED SUCCESS / CONFIRMATION SCREEN (PROFESSIONAL MESSAGE)
             ========================================================================= */}
          {submittedStudio ? (
            <div className="p-4 sm:p-8 text-center space-y-5 overflow-y-auto overscroll-contain flex-1 min-h-0">
              {/* Success Badge & Icon */}
              <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 mx-auto shadow-sm">
                <CheckCircle2 className="w-9 h-9 stroke-[2.2]" />
              </div>

              <div>
                <span
                  className={`text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full border inline-block ${
                    submittedStudio.isPaid
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                      : 'text-amber-700 bg-amber-50 border-amber-200'
                  }`}
                >
                  {submittedStudio.isPaid
                    ? `Membership Paid ($${submittedStudio.fee || fee}) Â· Sent to Admin for Review`
                    : 'Application Submitted Â· Sent to Admin for Review'}
                </span>

                <h3 className="font-bold text-xl sm:text-2xl text-slate-900 mt-3 tracking-tight">
                  Studio Request Sent for Review!
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto mt-2 leading-relaxed">
                  Thank you, <strong className="text-slate-900">{submittedStudio.name}</strong>! Your
                  studio listing application has been successfully submitted to the{' '}
                  <strong>Alterations Connect</strong> administrative team.
                </p>
              </div>

              {/* Professional Notice Cards */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-left space-y-4 max-w-md mx-auto text-xs">
                {/* 1. Admin Review & Email Notification */}
                <div className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 mt-0.5 font-bold">
                    <Mail className="w-4 h-4 text-blue-600" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-bold text-slate-900 text-xs">
                      Admin Verification & Confirmation Email
                    </h4>
                    <p className="text-slate-600 text-[11.5px] leading-relaxed">
                      Hamari admin team aapke storefront photo, craftsmanship details aur {spacing}-mile
                      exclusive territory ko verify karegi. Request <strong>accept hote hi</strong>,
                      aapko direct confirmation email prapt hoga:
                    </p>
                    <div className="font-mono font-semibold text-slate-900 bg-white border border-slate-200 px-2.5 py-1 rounded-md text-[11px] inline-block mt-0.5">
                      {submittedStudio.email}
                    </div>
                  </div>
                </div>

                {/* 2. Studio Panel Login Credentials */}
                <div className="flex items-start gap-3 pt-3 border-t border-slate-200/70">
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5 font-bold">
                    <Building2 className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="font-bold text-slate-900 text-xs">
                      Live Website Listing & Studio Panel Access
                    </h4>
                    <p className="text-slate-600 text-[11.5px] leading-relaxed">
                      Admin se approve hone ke baad aapka studio <strong>turant live website</strong>{' '}
                      par public directory me show hoga. Email me aapko <strong>Studio Panel</strong>{' '}
                      ka login ID aur password milega, jahan se aap baaki saare services, custom
                      rates aur portfolio pictures manage kar sakenge.
                    </p>
                  </div>
                </div>
              </div>

              {/* Close Button */}
              <div className="pt-2 max-w-md mx-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer shadow-sm"
                >
                  Understood, Return to Home
                </button>
              </div>
            </div>
          ) : step === 'payment' ? (
            /* =========================================================================
                SCREEN 2: STRIPE MEMBERSHIP PAYMENT STEP
               ========================================================================= */
            <StudioMembershipStep
                formData={formData}
                fee={fee}
                trialDays={trial}
                spacing={spacing}
                setStep={setStep}
                handleExecuteRegistration={handleExecuteRegistration}
                isSubmitting={isSubmitting}
            />
          ) : (
            /* =========================================================================
                SCREEN 3: MAIN REGISTRATION DETAILS FORM (MATCHING USER IMAGE + PHOTO)
               ========================================================================= */
            <form
              onSubmit={handleProceedToPayment}
              autoComplete="off"
              className="flex flex-col flex-1 min-h-0 overflow-hidden"
            >
              {/* Scrollable Form Body */}
              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto overscroll-contain flex-1 min-h-0">
                {/* 1. Membership Pricing Banner matching user image */}
                <div className="bg-[#F0F6F4] border border-[#BED8D1] rounded-lg p-3 text-xs text-[#0E3F48] flex items-start gap-2.5 leading-relaxed">
                  <Briefcase className="w-4 h-4 text-[#0E3F48] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-900">${fee}/month</span> for your studio
                    listing, quotes, chat, and order management.{trial > 0 ? ` Includes a ${trial}-day free trial: the owner adds a card upfront in Stripe Checkout, then the fee auto-debits monthly after the trial until canceled in the Stripe billing portal.` : ' The owner adds a card upfront in Stripe Checkout and the fee auto-debits monthly until canceled in the Stripe billing portal.'} Your listing goes live after
                    approval, a clear territory, and an active membership.
                  </div>
                </div>

                {/* 2. Input Grid Row 1: Studio name | Owner / primary contact */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Studio name
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.studioName}
                      onChange={(e) => setFormData({ ...formData, studioName: e.target.value })}
                      placeholder=""
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 transition bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Owner / primary contact
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.ownerName}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^a-zA-Z\s.\-']/g, '');
                        setFormData({ ...formData, ownerName: val });
                      }}
                      placeholder=""
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 transition bg-white"
                    />
                  </div>
                </div>

                {/* 3. Input Grid Row 2: Business email | Business phone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Business email
                    </label>
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder=""
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 transition bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Business phone
                    </label>
                    <CountryPhoneInput
                      phone={formData.phone}
                      countryCode={formData.countryCode}
                      countryIso={formData.countryIso}
                      required
                      onChange={({ phone, countryCode, countryIso }) => {
                        setFormData((prev) => ({
                          ...prev,
                          phone,
                          countryCode,
                          countryIso
                        }));
                      }}
                    />
                  </div>
                </div>

                {/* 4. Input Grid Row 3: Street address | ZIP code */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Street address
                    </label>
                    <AddressAutocomplete
                      required
                      value={formData.streetAddress}
                      onChange={(value) => { setFormData((prev) => ({ ...prev, streetAddress: value })); lookupCoordinates(value, formData.zipCode); }}
                      onPlaceSelect={(place) => { setFormData((prev) => ({ ...prev, streetAddress: place.address || prev.streetAddress, zipCode: place.zip ? String(place.zip).replace(/\D/g, '').slice(0, 10) : prev.zipCode, city: place.city || prev.city, state: place.state || prev.state, latitude: place.latitude, longitude: place.longitude })); setIsLocationPickerOpen(true); }}
                      placeholder="Start typing your address..."
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 transition bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      ZIP code
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.zipCode}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setFormData({ ...formData, zipCode: val });
                        lookupCoordinates(formData.streetAddress, val);
                      }}
                      placeholder="e.g. 10012 or 90210"
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 transition bg-white"
                    />
                  </div>
                </div>

                {/* 5. Blue Territory Hint Box matching user image */}
                <div className="bg-[#F0F6F4] border border-[#BED8D1] rounded-lg p-3 text-xs text-[#0E3F48] flex items-start gap-2.5 leading-relaxed">
                  <MapPin className="w-4 h-4 text-[#0E3F48] shrink-0 mt-0.5" />
                  <div>
                    Choose a ZIP to check the sample territory. Try 78664 (Round Rock) for an
                    available area or 78704 for a territory conflict.
                  </div>
                </div>

                {/* 6. STUDIO IMAGE UPLOAD (WITH DRAG & DROP, EDIT, ZOOM IN/OUT) */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-700">
                      Studio storefront photo <span className="text-rose-500 font-bold">*</span>
                    </label>
                    {formData.image && (
                      <span className="text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>Ready</span>
                      </span>
                    )}
                  </div>

                  {formData.image ? (
                    <div className="relative rounded-xl overflow-hidden border border-slate-200 aspect-[16/9] bg-slate-900 group shadow-xs">
                      <img
                        src={formData.image}
                        alt="Studio preview"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-slate-950/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRawImageForCrop(formData.image);
                            setIsCropModalOpen(true);
                          }}
                          className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                        >
                          <Crop className="w-3.5 h-3.5 text-blue-600" />
                          <span>Edit & Zoom</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5 text-slate-600" />
                          <span>Replace</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormData({ ...formData, image: '' });
                            setImageError('Studio image is required.');
                          }}
                          className="p-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg shadow-sm transition cursor-pointer"
                          title="Remove photo"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`border-2 border-dashed ${
                        isDraggingOver
                          ? 'border-blue-600 bg-blue-50/60 scale-[1.01]'
                          : imageError
                          ? 'border-rose-400 bg-rose-50/30'
                          : 'border-slate-200 hover:border-blue-400 bg-slate-50/60 hover:bg-blue-50/20'
                      } rounded-xl p-4 sm:p-5 text-center cursor-pointer transition flex flex-col items-center justify-center group`}
                    >
                      <div
                        className={`w-10 h-10 rounded-full ${
                          imageError
                            ? 'bg-rose-100 text-rose-600'
                            : isDraggingOver
                            ? 'bg-blue-200 text-blue-700'
                            : 'bg-blue-50 group-hover:bg-blue-100 text-blue-600'
                        } flex items-center justify-center transition mb-2`}
                      >
                        <Upload className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-semibold text-slate-800">
                        {isDraggingOver
                          ? 'Drop your photo here'
                          : 'Click to upload photo or drag & drop'}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        JPG, PNG, WEBP (storefront, tailoring station) Â· Includes zoom & crop
                      </p>
                    </div>
                  )}

                  {imageError && !formData.image && (
                    <div className="flex items-center gap-1.5 text-xs text-rose-600 font-medium pt-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{imageError}</span>
                    </div>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleImageFile(e.target.files[0]);
                      }
                    }}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700">Shop location (optional)</span>
                    <button type="button" onClick={() => setIsLocationPickerOpen((o) => !o)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-blue-700">{isLocationPickerOpen ? 'Hide map' : 'Select on map'}</button>
                  </div>
                  {isLocationPickerOpen && <StudioLocationPicker latitude={formData.latitude} longitude={formData.longitude} address={formData.streetAddress} zip={formData.zipCode} onConfirm={({ lat, lng }) => { setFormData((prev) => ({ ...prev, latitude: lat, longitude: lng })); setIsLocationPickerOpen(false); }} />}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <input type="number" step="any" aria-label="Latitude (optional)" value={formData.latitude ?? ''} onChange={(e) => setFormData((prev) => ({ ...prev, latitude: e.target.value === '' ? null : Number(e.target.value) }))} placeholder="Latitude (optional)" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs sm:text-sm" />
                    <input type="number" step="any" aria-label="Longitude (optional)" value={formData.longitude ?? ''} onChange={(e) => setFormData((prev) => ({ ...prev, longitude: e.target.value === '' ? null : Number(e.target.value) }))} placeholder="Longitude (optional)" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs sm:text-sm" />
                  </div>
                </div>
                <div className="space-y-1.5 pt-1">
                  <label className="block text-xs font-semibold text-slate-700">Business documents for verification <span className="text-rose-500 font-bold">*</span></label>
                  <p className="text-[11px] text-slate-500">Upload at least 2 business documents. PDF or image, max 2 MB each.</p>
                  <button type="button" onClick={() => documentsInputRef.current?.click()} className="w-full border-2 border-dashed border-slate-200 rounded-xl p-4 text-center cursor-pointer"><Upload className="w-5 h-5 mx-auto text-blue-600" /><p className="text-xs font-semibold mt-1">Upload documents ({formData.businessDocuments?.length || 0}/2 minimum)</p></button>
                  <input ref={documentsInputRef} type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" className="hidden" onChange={(e) => { handleDocumentFiles(e.target.files); e.target.value = ''; }} />
                  {(formData.businessDocuments || []).map((doc, index) => (<div key={index} className="flex items-center justify-between gap-2 border border-slate-200 rounded-lg px-3 py-2"><span className="text-xs truncate">{doc.name}</span><button type="button" aria-label="Remove document" onClick={() => setFormData((prev) => ({ ...prev, businessDocuments: prev.businessDocuments.filter((_, i) => i !== index) }))} className="text-rose-600"><Trash2 className="w-4 h-4" /></button></div>))}
                  {documentsError && <p role="alert" className="text-xs text-rose-600">{documentsError}</p>}
                </div>

                {/* 7. Primary specialty dropdown matching user image */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Primary specialty
                  </label>
                  <select
                    value={formData.primarySpecialty}
                    onChange={(e) => setFormData({ ...formData, primarySpecialty: e.target.value })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 transition bg-white cursor-pointer"
                  >
                    <option value="Everyday">Everyday</option>
                    <option value="Suits">Suits</option>
                    <option value="Bridal">Bridal</option>
                    <option value="Designer">Designer</option>
                    <option value="Repairs">Repairs</option>
                    <option value="Leather">Leather</option>
                  </select>
                </div>

                {/* 8. Tell customers about your studio textarea matching user image */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Tell customers about your studio
                  </label>
                  <textarea
                    rows={3}
                    value={formData.about}
                    onChange={(e) => { setFormData({ ...formData, about: e.target.value }); if (countWords(e.target.value) <= ABOUT_WORD_LIMIT) setAboutError(''); }}
                    placeholder="Your craft, experience, and the garments you specialize in."
                    className="w-full border border-slate-200 rounded-lg p-3 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 transition resize-none"
                  />
                  <p className={`text-[11px] mt-1 text-right ${countWords(formData.about) >= ABOUT_WORD_LIMIT ? 'text-rose-600 font-semibold' : 'text-slate-500 font-medium'}`}>
                    {countWords(formData.about)}/{ABOUT_WORD_LIMIT} words
                  </p>
                  {aboutError && <p className="text-[11px] mt-1 text-rose-600 font-semibold">{aboutError}</p>}
                </div>

                {/* 9. Agreement Checkbox matching user image */}
                <div className="flex items-start gap-2.5 pt-1">
                  <input
                    type="checkbox"
                    id="modal-terms-checkbox"
                    required
                    checked={formData.agreed}
                    onChange={(e) => setFormData({ ...formData, agreed: e.target.checked })}
                    className="mt-0.5 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                  />
                  <label
                    htmlFor="modal-terms-checkbox"
                    className="text-xs text-slate-600 leading-tight cursor-pointer"
                  >
                    My business operates in the United States. I understand the {spacing}-mile minimum
                    spacing and the ${fee}/month membership{trial > 0 ? ` after the ${trial}-day free trial (card upfront, auto-debit monthly until canceled in the Stripe billing portal)` : ' (card upfront, auto-debit monthly until canceled in the Stripe billing portal)'}.
                  </label>
                </div>
              </div>

              {/* 10. Sticky Footer Buttons matching user image */}
              <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 border border-slate-200 hover:bg-white text-slate-700 font-medium text-xs sm:text-sm rounded-lg transition cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={!formData.agreed || isSubmitting}
                  className="px-6 py-2.5 bg-[#0E3F48] hover:bg-[#0A333C] disabled:bg-slate-300 text-white font-medium text-xs sm:text-sm rounded-lg transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <span>Submit studio application</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Interactive Crop / Zoom / Pan Modal */}
      <ImageCropZoomModal
        isOpen={isCropModalOpen}
        imageSrc={rawImageForCrop}
        onClose={() => setIsCropModalOpen(false)}
        onSave={(croppedDataUrl) => {
          setFormData((prev) => ({ ...prev, image: croppedDataUrl }));
          setImageError('');
        }}
        aspectRatio={16 / 9}
      />
    </>,
    document.body
  );
}
