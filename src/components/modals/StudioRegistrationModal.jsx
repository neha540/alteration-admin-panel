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
  Upload,
  Trash2,
  Check,
  AlertCircle,
  ShieldCheck,
  CreditCard,
  Lock,
  Loader2,
  Crop
} from 'lucide-react';

const ABOUT_WORD_LIMIT = 100;
const countWords = (value) => (value || '').trim().split(/\s+/).filter(Boolean).length;

/**
 * Stripe Hosted Checkout membership step (same flow as the customer web).
 * The studio is registered first (still pending admin approval in review),
 * then a card is taken upfront in Stripe Checkout: the free trial from
 * settings runs first when configured, then the monthly fee from settings
 * auto-debits until the studio cancels in the Stripe customer portal.
 * Membership is confirmed by the backend from Stripe, never from this flow.
 */
function StudioMembershipStep({ formData, fee, annualFee = '1500', trialDays = 0, spacing = '5', setStep, selectedPlan, setSelectedPlan, handleRegisterAndCheckout, isSubmitting, checkoutError }) {
  const trial = Number(trialDays) || 0;
  const hasTrial = trial > 0;
  const feeLabel = fee ? `$${fee}` : '\u2014';
  const annual = selectedPlan === 'annual_website';
  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden font-['HelveticaCustom','Helvetica',Arial,sans-serif]">
      <div className="p-5 sm:p-6 space-y-4 min-h-0 register-stable-scroll overflow-y-auto overscroll-contain flex-1">
        <div className="bg-[#F0F6F4] border border-[#BED8D1] rounded-2xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded border border-blue-200">Studio Membership</span>
              <h3 className="font-bold text-base sm:text-lg text-slate-900 mt-1">{formData.studioName || 'Your Alteration Studio'}</h3>
              <p className="text-xs text-slate-600">{formData.streetAddress ? `${formData.streetAddress}, ZIP ${formData.zipCode}` : 'Protected territory network listing'}</p>
            </div>
            <div className="text-right shrink-0"><span className="text-2xl sm:text-3xl font-extrabold text-slate-900">{annual ? `$${annualFee}` : feeLabel}</span><span className="text-[11px] text-slate-500 block font-normal">{annual ? '/ prepaid year' : '/ month flat'}</span></div>
          </div>
          <div className="pt-2 border-t border-blue-200/60 text-xs text-slate-700 space-y-1.5 font-normal">
            <div className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /><span>{spacing}-mile protected territory radius spacing</span></div>
            <div className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /><span>{hasTrial ? `${trial}-day free trial, card taken upfront in Stripe Checkout` : 'Card taken upfront in Stripe Checkout, first payment due at checkout'}</span></div>
            <div className="flex items-center gap-2"><Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /><span>{hasTrial ? `Then ${feeLabel}/month auto-debits after the trial, every month until the studio cancels in the Stripe customer portal` : `${feeLabel}/month auto-debits every month until the studio cancels in the Stripe customer portal`}</span></div>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Membership plan">
          <button type="button" role="radio" aria-checked={!annual} onClick={() => setSelectedPlan('monthly_trial')} className={`text-left rounded-2xl border p-4 cursor-pointer ${!annual ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600' : 'border-slate-200 bg-white'}`}>
            <span className="block font-bold text-slate-900">Claim with free trial</span>
            <span className="block text-xl font-extrabold text-slate-900 mt-2">{feeLabel}<span className="text-xs font-normal text-slate-500"> / month</span></span>
            <span className="block text-xs text-slate-600 mt-2">{hasTrial ? `${trial}-day free trial first, then monthly auto-debit.` : 'Monthly auto-debit.'}</span>
          </button>
          <button type="button" role="radio" aria-checked={annual} onClick={() => setSelectedPlan('annual_website')} className={`text-left rounded-2xl border p-4 cursor-pointer ${annual ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600' : 'border-slate-200 bg-white'}`}>
            <span className="block font-bold text-slate-900">Claim + custom website FREE</span>
            <span className="block text-xl font-extrabold text-slate-900 mt-2">${annualFee}<span className="text-xs font-normal text-slate-500"> / prepaid year</span></span>
            <span className="block text-xs text-slate-600 mt-2">Pay for 10 months, get 12. Website built and hosted for the prepaid year. Domain in the studio's name; ranking unchanged.</span>
          </button>
        </div>
        <div className="space-y-3 bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><CreditCard className="w-4 h-4 text-[#0E3F48]" /><span>Add the membership card securely with Stripe</span></label>
            <div className="flex items-center gap-1 text-[11px] text-slate-500"><Lock className="w-3 h-3 text-emerald-600" /><span>Stripe Hosted Checkout</span></div>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            A card is required upfront to register this studio. You will be redirected to Stripe to add it; card details are entered only on Stripe, never in admin.{' '}
            {annual
              ? <>The <strong>prepaid annual membership is ${annualFee} for 12 months</strong>, charged today, with the custom studio website and hosting included.</>
              : hasTrial
                ? <>The <strong>{trial}-day free trial</strong> starts today and no membership charge is taken during the trial. After the trial, <strong>{feeLabel}/month auto-debits</strong> from the saved card every month until the studio cancels.</>
                : <>Membership is <strong>{feeLabel}/month</strong> and auto-debits from the saved card every month until the studio cancels.</>}{' '}
            The studio can cancel anytime in the Stripe customer portal.
          </p>
        </div>
        {checkoutError && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" /><p className="leading-tight">{checkoutError}</p>
          </div>
        )}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2 text-xs text-slate-600 leading-relaxed font-normal">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>Saving the card does not approve the studio. The application stays pending until an admin approves it in review; the listing goes live only after approval and an active membership.</span>
        </div>
      </div>
      <div className="register-stable-footer px-5 sm:px-6 py-3.5 sm:py-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-end gap-3 shrink-0">
        <button type="button" disabled={isSubmitting} onClick={handleRegisterAndCheckout} className="w-full sm:w-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs sm:text-sm rounded-xl cursor-pointer shadow-xs inline-flex items-center justify-center gap-1.5 disabled:bg-emerald-400">
          {isSubmitting ? (<><Loader2 className="w-3.5 h-3.5 animate-spin" /><span>Opening Stripe...</span></>) : (<><Lock className="w-3.5 h-3.5" /><span>{annual ? `Pay $${annualFee} \u00b7 claim + free website` : (hasTrial ? `Add card \u00b7 start ${trial}-day free trial` : `Add card \u00b7 ${feeLabel}/month`)}</span></>)}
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
  membershipFee = '',
  annualMembershipFee = '',
  trialDays = '',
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
    city: '',
    state: '',
    primarySpecialty: 'Everyday',
    about: '',
    image: '',
    businessDocuments: [],
    latitude: null,
    longitude: null,
    agreed: false
  };

  const [fee, setFee] = useState(membershipFee || '');
  const [annualFee, setAnnualFee] = useState(annualMembershipFee || '1500');
  const [selectedPlan, setSelectedPlan] = useState('monthly_trial');
  const [trial, setTrial] = useState(trialDays !== undefined && trialDays !== null && trialDays !== '' ? Number(trialDays) || 0 : 0);
  const [spacing, setSpacing] = useState(studioSpacing || '5');
  const [step, setStep] = useState('details'); // 'details' | 'payment'
  const [formData, setFormData] = useState(initialFormState);
  const [imageError, setImageError] = useState('');
  const [documentsError, setDocumentsError] = useState('');
  const [aboutError, setAboutError] = useState('');
  const documentsInputRef = useRef(null);
  const [isLocationPickerOpen, setIsLocationPickerOpen] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  // Once-guard: register the studio only once per modal session so retrying
  // Stripe checkout never creates a duplicate. Reset on open and on close so
  // a genuinely new registration can still be made afterwards.
  const registeredStudioRef = useRef(null);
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
      registeredStudioRef.current = null;
      setFormData(initialFormState);
      setImageError('');
      setDocumentsError('');
      setAboutError('');
      setCheckoutError('');
      setIsSubmitting(false);
      setStep('details');
      setRawImageForCrop('');
      setIsCropModalOpen(false);
      setFee(membershipFee ? String(membershipFee) : '');
      setAnnualFee(annualMembershipFee ? String(annualMembershipFee) : '1500');
      setSelectedPlan('monthly_trial');
      if (studioSpacing) {
        setSpacing(String(studioSpacing));
      }
      setTrial(trialDays !== undefined && trialDays !== null && trialDays !== '' ? Number(trialDays) || 0 : 0);
      studioService.getSettings().then((s) => {
        if (s?.membershipFee !== undefined && s?.membershipFee !== null && s?.membershipFee !== '') setFee(String(s.membershipFee));
        if (s?.annualMembershipFee) setAnnualFee(String(s.annualMembershipFee));
        if (s?.trialDays !== undefined && s?.trialDays !== null && s?.trialDays !== '') setTrial(Number(s.trialDays) || 0);
        if (s?.studioSpacing) setSpacing(String(s.studioSpacing));
      });
    }
  }, [isOpen, membershipFee, annualMembershipFee, trialDays, studioSpacing]);

  if (!isOpen) return null;

  // Closing ends this registration session: clear the once-guard and errors
  // so the next open starts a fresh registration instead of reusing this one.
  const handleClose = () => {
    registeredStudioRef.current = null;
    setCheckoutError('');
    setImageError('');
    setDocumentsError('');
    setAboutError('');
    setIsSubmitting(false);
    setStep('details');
    onClose();
  };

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
    setCheckoutError('');
    setStep('payment');
  };

  // Register once, then redirect to Stripe membership checkout to add the
  // card upfront (same flow as the customer web). The studio stays pending
  // admin approval in review; success is reported only on the Studios page
  // after Stripe returns with ?payment=success.
  const registerStudioOnce = async () => {
    if (registeredStudioRef.current) return registeredStudioRef.current;
    const { city: resolvedCity, state: resolvedState } = resolveCityState(formData.streetAddress, formData.zipCode);
    const rawPhone = (formData.phone || '').trim();
    const code = formData.countryCode || '+1';
    const formattedPhone = rawPhone
      ? (rawPhone.startsWith('+') ? rawPhone : `${code} ${rawPhone}`)
      : '';

    const response = await studioService.registerStudio({
      name: formData.studioName.trim(),
      owner: formData.ownerName.trim() || 'Owner',
      email: formData.email.trim(),
      phone: formattedPhone,
      address: formData.streetAddress.trim(),
      zip: formData.zipCode.trim(),
      // City/state picked from the address place select win; the resolver is
      // only a fallback for a manually typed address.
      city: formData.city || resolvedCity,
      state: formData.state || resolvedState,
      specialties: [formData.primarySpecialty || 'Everyday'],
      selectedPlan,
      services: [],
      startingPrice: '$25',
      turnaround: '2\u20133 business days',
      hours: 'Mon\u2013Sat 9:30 AM \u2013 7:30 PM',
      image: formData.image,
      businessDocuments: formData.businessDocuments || [],
      bio: formData.about.trim(),
      latitude: formData.latitude,
      longitude: formData.longitude
    });
    registeredStudioRef.current = { response, formattedPhone };
    window.dispatchEvent(new Event('studios_updated'));
    window.dispatchEvent(new Event('admin_studios_updated'));
    return registeredStudioRef.current;
  };

  const handleRegisterAndCheckout = async () => {
    setCheckoutError('');
    setIsSubmitting(true);
    try {
      const { response } = await registerStudioOnce();
      const registrationToken = response?.membershipCheckoutToken
        || response?.data?.membershipCheckoutToken
        || response?.registrationToken
        || response?.data?.registrationToken;
      if (!registrationToken) {
        throw new Error('The application was submitted, but the membership checkout session was not returned. Please check the studio in review before registering again.');
      }
      // Store the token before redirecting to Stripe so cancelling there can
      // resume card setup for this same studio from the Studios page.
      try { sessionStorage.setItem('registrationToken', registrationToken); sessionStorage.setItem('selectedPlan', selectedPlan); } catch (e) { }
      const { url } = await studioService.createRegistrationMembershipCheckout(registrationToken, 'admin', selectedPlan);
      window.location.href = url;
    } catch (err) {
      console.warn('Membership checkout error:', err.message);
      setCheckoutError(registeredStudioRef.current
        ? (err.message && err.message.includes('checkout session was not returned')
          ? err.message
          : 'Your application is submitted, but Stripe checkout could not be opened. Please try again below to add the card \u2014 a card is required upfront to activate membership.')
        : (err.message || 'Failed to submit application. Please check your details.'));
      setIsSubmitting(false);
    }
  };

  // Portal to <body>: the page-entrance animation on <main> children creates a
  // stacking context that traps this fixed overlay under the sticky header.
  return createPortal(
    <>
      <div
        style={{ fontFamily: "'Helvetica', 'HelveticaCustom', Arial, sans-serif" }}
        className="register-stable fixed inset-0 z-[100] flex p-3 sm:p-4 overflow-hidden"
      >
        <div
          className="register-stable-card bg-white rounded-2xl max-w-xl w-full overflow-hidden m-auto flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Header Bar matching user's image */}
          <div className="register-stable-header px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0 bg-white">
            <button
              type="button"
              onClick={() => { if (step === 'payment') { setCheckoutError(''); setStep('details'); } else { handleClose(); } } }
              className="w-10 h-10 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
              title="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <h2 className="font-bold text-base sm:text-lg text-slate-900 tracking-tight text-center px-2 truncate min-w-0">
              Bring your craft to the neighborhood
            </h2>

            <button
              type="button"
              onClick={handleClose}
              className="w-10 h-10 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* =========================================================================
              SCREEN 1: SUBMITTED SUCCESS / CONFIRMATION SCREEN (PROFESSIONAL MESSAGE)
             ========================================================================= */}
          {step === 'payment' ? (
            /* =========================================================================
                SCREEN 2: STRIPE MEMBERSHIP PAYMENT STEP
               ========================================================================= */
            <StudioMembershipStep
                formData={formData}
                fee={fee}
                annualFee={annualFee}
                trialDays={trial}
                selectedPlan={selectedPlan}
                setSelectedPlan={setSelectedPlan}
                spacing={spacing}
                setStep={(nextStep) => { setCheckoutError(''); setStep(nextStep); }}
                handleRegisterAndCheckout={handleRegisterAndCheckout}
                isSubmitting={isSubmitting}
                checkoutError={checkoutError}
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
              <div className="p-4 sm:p-6 space-y-4 register-stable-scroll overflow-y-auto overscroll-contain flex-1 min-h-0">
                {/* 1. Membership Pricing Banner matching user image */}
                <div className="bg-[#F0F6F4] border border-[#BED8D1] rounded-lg p-3 text-xs text-[#0E3F48] flex items-start gap-2.5 leading-relaxed">
                  <Briefcase className="w-4 h-4 text-[#0E3F48] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-slate-900">{fee ? `$${fee}/month` : 'Monthly membership'}</span> for your studio
                    listing, quotes, chat, and order management.{trial > 0 ? ` Includes a ${trial}-day free trial: a card is added upfront in Stripe Checkout, then the fee auto-debits monthly after the trial until canceled in the Stripe customer portal.` : ' A card is added upfront in Stripe Checkout and the fee auto-debits monthly until canceled in the Stripe customer portal.'} Your listing goes live after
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
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 bg-white"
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
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 bg-white"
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
                      onChange={(e) => { setFormData({ ...formData, email: e.target.value }); setCheckoutError(''); }}
                      placeholder=""
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 bg-white"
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
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 bg-white"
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
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 bg-white"
                    />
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
                    <div className="relative rounded-xl overflow-hidden border border-slate-300 h-[180px] sm:h-[200px] shrink-0 bg-slate-900 group">
                      <img
                        src={formData.image}
                        alt="Studio preview"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-slate-950/50 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRawImageForCrop(formData.image);
                            setIsCropModalOpen(true);
                          }}
                          className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg shadow-sm flex items-center gap-1.5 cursor-pointer"
                        >
                          <Crop className="w-3.5 h-3.5 text-blue-600" />
                          <span>Edit & Zoom</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg shadow-sm flex items-center gap-1.5 cursor-pointer"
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
                          className="p-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg shadow-sm cursor-pointer"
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
                          ? 'border-blue-600 bg-blue-50/60 '
                          : imageError
                          ? 'border-rose-400 bg-rose-50/30'
                          : 'border-slate-200 hover:border-blue-400 bg-slate-50/60 hover:bg-blue-50/20'
                      } rounded-xl h-[180px] sm:h-[200px] shrink-0 p-4 sm:p-5 text-center cursor-pointer flex flex-col items-center justify-center group`}
                    >
                      <div
                        className={`w-10 h-10 rounded-full ${
                          imageError
                            ? 'bg-rose-100 text-rose-600'
                            : isDraggingOver
                            ? 'bg-blue-200 text-blue-700'
                            : 'bg-blue-50 group-hover:bg-blue-100 text-blue-600'
                        } flex items-center justify-center mb-2`}
                      >
                        <Upload className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-semibold text-slate-800">
                        {isDraggingOver
                          ? 'Drop your photo here'
                          : 'Click to upload photo or drag & drop'}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        JPG, PNG, WEBP (storefront, tailoring station) · Includes zoom & crop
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
                    <input type="number" step="any" aria-label="Latitude (optional)" value={formData.latitude ?? ''} onChange={(e) => setFormData((prev) => ({ ...prev, latitude: e.target.value === '' ? null : Number(e.target.value) }))} placeholder="Latitude (optional)" className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm" />
                    <input type="number" step="any" aria-label="Longitude (optional)" value={formData.longitude ?? ''} onChange={(e) => setFormData((prev) => ({ ...prev, longitude: e.target.value === '' ? null : Number(e.target.value) }))} placeholder="Longitude (optional)" className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm" />
                  </div>
                </div>
                <div className="space-y-1.5 pt-1">
                  <label className="block text-xs font-semibold text-slate-700">Business documents for verification <span className="text-rose-500 font-bold">*</span></label>
                  <p className="text-[11px] text-slate-500">Upload at least 2 business documents. PDF or image, max 2 MB each.</p>
                  <button type="button" onClick={() => documentsInputRef.current?.click()} className="w-full border-2 border-dashed border-slate-200 rounded-xl p-4 text-center cursor-pointer"><Upload className="w-5 h-5 mx-auto text-blue-600" /><p className="text-xs font-semibold mt-1">Upload documents ({formData.businessDocuments?.length || 0}/2 minimum)</p></button>
                  <input ref={documentsInputRef} type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" className="hidden" onChange={(e) => { handleDocumentFiles(e.target.files); e.target.value = ''; }} />
                  {(formData.businessDocuments || []).map((doc, index) => (<div key={index} className="flex items-center justify-between gap-2 border border-slate-300 rounded-lg px-3 py-2"><span className="text-xs truncate">{doc.name}</span><button type="button" aria-label="Remove document" onClick={() => setFormData((prev) => ({ ...prev, businessDocuments: prev.businessDocuments.filter((_, i) => i !== index) }))} className="text-rose-600"><Trash2 className="w-4 h-4" /></button></div>))}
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
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-blue-600 bg-white cursor-pointer"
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
                    className="w-full border border-slate-300 rounded-lg p-3 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 resize-none"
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
                    spacing and the {fee ? `$${fee}/month membership` : 'monthly membership'}{trial > 0 ? ` after the ${trial}-day free trial (card upfront, auto-debit monthly until canceled in the Stripe customer portal)` : ' (card upfront, auto-debit monthly until canceled in the Stripe customer portal)'}.
                  </label>
                </div>
              </div>

              {/* 10. Sticky Footer Buttons matching user image */}
              <div className="register-stable-footer px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-5 py-2.5 border border-slate-200 hover:bg-white text-slate-700 font-medium text-xs sm:text-sm rounded-lg cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={!formData.agreed || isSubmitting}
                  className="px-6 py-2.5 bg-[#0E3F48] hover:bg-[#0A333C] disabled:bg-slate-300 text-white font-medium text-xs sm:text-sm rounded-lg flex items-center gap-1.5 cursor-pointer shadow-xs"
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
