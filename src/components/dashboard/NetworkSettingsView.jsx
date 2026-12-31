import React, { useState, useEffect } from 'react';
import { Check, Loader2, AlertCircle, Plus, Trash2 } from 'lucide-react';
import { adminDataService } from '../../services/adminDataService';
import { toPricingFormRows, pricingRowError, toPricingPayload } from '../../utils/countryPricing';

export default function NetworkSettingsView() {
  const [membershipFee, setMembershipFee] = useState('');
  const [trialDays, setTrialDays] = useState('');
  const [annualMembershipFee, setAnnualMembershipFee] = useState('1500');
  const [discoveryRadius, setDiscoveryRadius] = useState('');
  const [studioSpacing, setStudioSpacing] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [countryPricing, setCountryPricing] = useState(() => toPricingFormRows(null));
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveMessage, setSaveMessage] = useState('Network settings saved successfully.');
  const [saveError, setSaveError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function loadSettings() {
      setIsLoading(true);
      try {
        const settings = await adminDataService.getSettings();
        if (mounted && settings) {
          if (settings.membershipFee !== undefined) setMembershipFee(String(settings.membershipFee));
          if (settings.trialDays !== undefined) setTrialDays(String(settings.trialDays));
          if (settings.annualMembershipFee !== undefined) setAnnualMembershipFee(String(settings.annualMembershipFee));
          if (settings.discoveryRadius !== undefined) setDiscoveryRadius(String(settings.discoveryRadius));
          if (settings.studioSpacing !== undefined) setStudioSpacing(String(settings.studioSpacing));
          if (settings.supportEmail !== undefined) setSupportEmail(String(settings.supportEmail));
          setCountryPricing(toPricingFormRows(
            settings.countryPricing, settings.membershipFee, settings.annualMembershipFee));
        }
      } catch (err) {
        console.warn('Failed to load network settings:', err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    loadSettings();
    return () => {
      mounted = false;
    };
  }, []);

  const positiveError = (value, label) => {
    if (value === '' || value === null || value === undefined) return `${label} is required.`;
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return `${label} must be greater than 0.`;
    return '';
  };
  const fieldErrors = {
    membershipFee: positiveError(membershipFee, 'Monthly membership fee'),
    annualMembershipFee: positiveError(annualMembershipFee, 'Annual membership fee'),
    discoveryRadius: positiveError(discoveryRadius, 'Discovery radius'),
    studioSpacing: positiveError(studioSpacing, 'Minimum studio spacing'),
    trialDays: (() => {
      if (trialDays === '' || trialDays === null || trialDays === undefined) return 'Free trial days is required.';
      const num = Number(trialDays);
      if (!Number.isFinite(num) || num < 0 || num > 365) return 'Free trial days must be between 0 and 365.';
      return '';
    })()
  };
  const pricingErrors = countryPricing.map(pricingRowError);
  const duplicateCodes = countryPricing
    .map((row) => String(row.countryCode || '').trim().toUpperCase())
    .filter((code, index, all) => code && all.indexOf(code) !== index);
  const hasPricingErrors = pricingErrors.some(Boolean) || duplicateCodes.length > 0;
  const hasFieldErrors = Object.values(fieldErrors).some(Boolean) || hasPricingErrors;

  // US row and the global fee fields are the same price; keep them in sync.
  const syncUsRow = (patch) => setCountryPricing((rows) => rows.map((row) =>
    (String(row.countryCode).toUpperCase() === 'US' ? { ...row, ...patch } : row)));
  const handleMembershipFeeChange = (value) => { setMembershipFee(value); syncUsRow({ monthly: value }); };
  const handleAnnualFeeChange = (value) => { setAnnualMembershipFee(value); syncUsRow({ annual: value }); };

  const updatePricingRow = (index, field, value) => {
    setCountryPricing((rows) => rows.map((row, i) => {
      if (i !== index) return row;
      const next = { ...row, [field]: value };
      // Annual auto = monthly x 10 when monthly changes; annual stays editable.
      if (field === 'monthly') next.annual = Number(value) > 0 ? String(Number(value) * 10) : '';
      return next;
    }));
    const row = countryPricing[index];
    if (row && String(row.countryCode).toUpperCase() === 'US') {
      if (field === 'monthly') {
        setMembershipFee(value);
        setAnnualMembershipFee(Number(value) > 0 ? String(Number(value) * 10) : '');
      }
      if (field === 'annual') setAnnualMembershipFee(value);
    }
  };
  const addPricingRow = () => setCountryPricing((rows) => [
    ...rows, { country: '', countryCode: '', currency: '', monthly: '', annual: '' }
  ]);
  const removePricingRow = (index) =>
    setCountryPricing((rows) => rows.filter((_, i) => i !== index));

  const handleSave = async (e) => {
    e.preventDefault();
    if (hasFieldErrors) {
      setSaveError('Please fix the highlighted fields before saving.');
      return;
    }
    setIsSaving(true);
    setSaveError('');
    try {
      const payload = {
        membershipFee: String(membershipFee),
        annualMembershipFee: String(annualMembershipFee || '1500'),
        trialDays: Math.min(365, Math.max(0, Math.floor(Number(trialDays) || 0))),
        discoveryRadius: String(discoveryRadius),
        studioSpacing: String(studioSpacing),
        supportEmail: String(supportEmail),
        countryPricing: toPricingPayload(countryPricing)
      };
      try {
        localStorage.setItem('alteration_network_settings', JSON.stringify(payload));
        localStorage.setItem('alteration_admin_network_settings', JSON.stringify(payload));
      } catch (e) {}

      const updated = await adminDataService.updateSettings(payload);
      if (updated?.countryPricing) {
        setCountryPricing(toPricingFormRows(
          updated.countryPricing, updated.membershipFee, updated.annualMembershipFee));
      }
      window.dispatchEvent(new CustomEvent('admin_settings_updated', { detail: updated || payload }));
      setSaveMessage(updated?._offlineSaved ? 'Network settings saved locally in your browser.' : 'Network settings saved successfully.');
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (err) {
      console.error('Failed to save settings:', err);
      setSaveError(err.message || 'Failed to save network settings');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl sm:text-[32px] font-bold text-slate-900 tracking-tight leading-tight">
          Network settings
        </h1>
        <p className="text-[13.5px] text-slate-500 font-normal mt-1 leading-relaxed">
          Shared defaults for new studio applications and customer discovery.
        </p>
      </div>

      {saveSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2 animate-in fade-in duration-200">
          <Check className="w-4 h-4 text-emerald-600 stroke-[2.5]" />
          <span>{saveMessage}</span>
        </div>
      )}

      {saveError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 stroke-[2.5]" />
          <span>{saveError}</span>
        </div>
      )}

      {/* Form Card or Loading State */}
      {isLoading ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 sm:p-14 shadow-2xs flex flex-col items-center justify-center min-h-[380px] text-center space-y-4 animate-in fade-in duration-150">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
            <Loader2 className="w-6 h-6 animate-spin stroke-[2.2]" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Loading network settings...
            </h3>
            <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
              Fetching current studio spacing, discovery radius, and membership rules from database.
            </p>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSave} className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 shadow-2xs space-y-6 animate-in fade-in duration-200">
        
        {/* Form Grid 2 columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Default monthly studio membership ($) */}
          <div>
            <label className="text-xs font-semibold text-slate-800 block mb-2">
              Default monthly studio membership ($)
            </label>
            <input
              type="number"
              value={membershipFee}
              onChange={(e) => handleMembershipFeeChange(e.target.value)}
              min="0.01"
              step="any"
              required
              disabled={isSaving}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs text-slate-900 disabled:bg-slate-50"
            />
            {fieldErrors.membershipFee && <p className="text-[11px] text-rose-600 font-semibold mt-1.5">{fieldErrors.membershipFee}</p>}
            <p className="text-[11px] text-slate-500 mt-1.5">Default / United States price. Charged by Stripe auto-debit every month after the free trial, until the studio cancels in the Stripe billing portal. Other countries use the country pricing table below.</p>
          </div>

          {/* Prepaid annual membership with free website ($) */}
          <div>
            <label className="text-xs font-semibold text-slate-800 block mb-2">
              Prepaid annual membership + free website ($)
            </label>
            <input
              type="number"
              min="0"
              value={annualMembershipFee}
              onChange={(e) => handleAnnualFeeChange(e.target.value)}
              step="any"
              required
              disabled={isSaving}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs text-slate-900 disabled:bg-slate-50"
            />
            {fieldErrors.annualMembershipFee && <p className="text-[11px] text-rose-600 font-semibold mt-1.5">{fieldErrors.annualMembershipFee}</p>}
            <p className="text-[11px] text-slate-500 mt-1.5">Charged by Stripe for 12 months prepaid (pay for 10 months, get 12). Includes a custom studio website built and hosted for the prepaid year at no extra charge. No free trial on this plan.</p>
          </div>

          {/* Free trial days */}
          <div>
            <label className="text-xs font-semibold text-slate-800 block mb-2">
              Free trial for new studios (days)
            </label>
            <input
              type="number"
              min="0"
              max="365"
              value={trialDays}
              onChange={(e) => setTrialDays(e.target.value)}
              required
              disabled={isSaving}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs text-slate-900 disabled:bg-slate-50"
            />
            {fieldErrors.trialDays && <p className="text-[11px] text-rose-600 font-semibold mt-1.5">{fieldErrors.trialDays}</p>}
            <p className="text-[11px] text-slate-500 mt-1.5">The studio adds its card upfront in Stripe Checkout, pays nothing during the trial, then the monthly membership fee is auto-debited when the trial ends. 0 = no trial (first payment at checkout). Applies to new trials.</p>
          </div>

          {/* Default discovery radius (miles) */}
          <div>
            <label className="text-xs font-semibold text-slate-800 block mb-2">
              Default discovery radius (miles)
            </label>
            <input
              type="number"
              value={discoveryRadius}
              onChange={(e) => setDiscoveryRadius(e.target.value)}
              min="0.01"
              step="any"
              required
              disabled={isSaving}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs text-slate-900 disabled:bg-slate-50"
            />
            {fieldErrors.discoveryRadius && <p className="text-[11px] text-rose-600 font-semibold mt-1.5">{fieldErrors.discoveryRadius}</p>}
          </div>

          {/* Minimum studio spacing (miles) */}
          <div>
            <label className="text-xs font-semibold text-slate-800 block mb-2">
              Minimum studio spacing (miles)
            </label>
            <input
              type="number"
              value={studioSpacing}
              onChange={(e) => setStudioSpacing(e.target.value)}
              min="0.01"
              step="any"
              required
              disabled={isSaving}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs text-slate-900 disabled:bg-slate-50"
            />
            {fieldErrors.studioSpacing && <p className="text-[11px] text-rose-600 font-semibold mt-1.5">{fieldErrors.studioSpacing}</p>}
          </div>

          {/* Support email */}
          <div>
            <label className="text-xs font-semibold text-slate-800 block mb-2">
              Support email
            </label>
            <input
              type="email"
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              required
              disabled={isSaving}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs text-slate-900 disabled:bg-slate-50"
            />
          </div>
        </div>

        {/* Country-wise membership pricing */}
        <div className="pt-5 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Country-wise membership pricing</h2>
              <p className="text-[11.5px] text-slate-500 mt-1 leading-relaxed max-w-xl">
                A studio pays the price for its own country, in that currency, at Stripe checkout.
                Annual auto-fills as monthly x 10 and can be edited. Countries not listed use the
                default monthly/annual fee above (USD). Saving also moves existing subscriptions
                in the same currency to the new price from their next renewal.
              </p>
            </div>
            <button
              type="button"
              onClick={addPricingRow}
              disabled={isSaving}
              className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg transition shadow-2xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" /> Add country
            </button>
          </div>
          {duplicateCodes.length > 0 && (
            <p className="text-[11px] text-rose-600 font-semibold">
              Duplicate country code: {[...new Set(duplicateCodes)].join(', ')}. Each country can appear once.
            </p>
          )}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs min-w-[640px]">
              <thead>
                <tr className="bg-slate-50 text-left text-slate-500">
                  <th className="px-3 py-2.5 font-semibold">Country</th>
                  <th className="px-3 py-2.5 font-semibold w-20">Code</th>
                  <th className="px-3 py-2.5 font-semibold w-24">Currency</th>
                  <th className="px-3 py-2.5 font-semibold w-32">Monthly</th>
                  <th className="px-3 py-2.5 font-semibold w-32">Annual (x10)</th>
                  <th className="px-3 py-2.5 font-semibold w-12"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody>
                {countryPricing.map((row, index) => (
                  <tr key={index} className="border-t border-slate-100 align-top">
                    <td className="px-3 py-2">
                      <input
                        type="text" value={row.country} disabled={isSaving}
                        onChange={(e) => updatePricingRow(index, 'country', e.target.value)}
                        placeholder="e.g. Japan"
                        className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 text-slate-900 disabled:bg-slate-50"
                      />
                      {pricingErrors[index] && (
                        <p className="text-[11px] text-rose-600 font-semibold mt-1">{pricingErrors[index]}</p>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text" value={row.countryCode} disabled={isSaving} maxLength={2}
                        onChange={(e) => updatePricingRow(index, 'countryCode', e.target.value.toUpperCase())}
                        placeholder="JP"
                        className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-xs uppercase outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 text-slate-900 disabled:bg-slate-50"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text" value={row.currency} disabled={isSaving} maxLength={3}
                        onChange={(e) => updatePricingRow(index, 'currency', e.target.value.toUpperCase())}
                        placeholder="JPY"
                        className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-xs uppercase outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 text-slate-900 disabled:bg-slate-50"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number" value={row.monthly} disabled={isSaving} min="0.01" step="any"
                        onChange={(e) => updatePricingRow(index, 'monthly', e.target.value)}
                        className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 text-slate-900 disabled:bg-slate-50"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number" value={row.annual} disabled={isSaving} min="0.01" step="any"
                        onChange={(e) => updatePricingRow(index, 'annual', e.target.value)}
                        className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 text-slate-900 disabled:bg-slate-50"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => removePricingRow(index)}
                        disabled={isSaving}
                        aria-label={`Remove ${row.country || 'country'} pricing row`}
                        className="w-9 h-9 rounded-lg border border-slate-200 hover:bg-rose-50 hover:text-rose-600 text-slate-500 inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
                {countryPricing.length === 0 && (
                  <tr className="border-t border-slate-100">
                    <td colSpan={6} className="px-3 py-4 text-slate-500">
                      No country rows. Every studio will pay the default fee above. Use Add country to add one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Action Button matching Image 19 */}
        <div className="pt-5 border-t border-slate-100 flex justify-end">
          <button
            type="submit"
            disabled={isSaving || hasFieldErrors}
            className="px-5 py-2.5 bg-[#0E3F48] hover:bg-[#0A333C] active:bg-[#0A2E35] text-white text-xs font-semibold rounded-lg transition shadow-xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 stroke-[2.2] animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <span>Save network settings</span>
                <Check className="w-4 h-4 stroke-[2.2]" />
              </>
            )}
          </button>
        </div>
      </form>
      )}
    </div>
  );
}
