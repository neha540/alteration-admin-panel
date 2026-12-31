import React, { useState, useEffect } from 'react';
import { Check, Loader2, AlertCircle } from 'lucide-react';
import { adminDataService } from '../../services/adminDataService';

const PLACEHOLDER_BODY = [
  'Alteration Connect helps customers find independent local tailors and alteration specialists, and gives alteration studios a simple way to reach new customers.',
  'Share photos of your garment, describe the fit you want and tell the studio when you need it. Review the quote before you approve the work, message your specialist, and pay the studio directly.',
  'Every alteration is performed by an independent local studio. We make it simple to find the right specialist, compare services, request a free quote and follow your order in one place.'
].join('\n\n');

export default function AboutUsView() {
  const [title, setTitle] = useState('About Alteration Connect');
  const [body, setBody] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const settings = await adminDataService.getSettings();
        if (mounted && settings) {
          if (settings.aboutTitle) setTitle(String(settings.aboutTitle));
          setBody(settings.aboutBody ? String(settings.aboutBody) : PLACEHOLDER_BODY);
        }
      } catch (err) {
        if (mounted) setBody(PLACEHOLDER_BODY);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    load();
    return () => { mounted = false; };
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setSaveError('Title and About Us text are both required.');
      return;
    }
    setIsSaving(true);
    setSaveError('');
    try {
      await adminDataService.updateSettings({ aboutTitle: title.trim(), aboutBody: body.trim() });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (err) {
      setSaveError(err.message || 'Failed to save About Us content');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-[32px] font-bold text-slate-900 tracking-tight leading-tight">About Us</h1>
        <p className="text-[13.5px] text-slate-500 font-normal mt-1 leading-relaxed">
          This content is shown on the website About page. Edit it here and save — the website updates automatically.
        </p>
      </div>

      {saveSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600 stroke-[2.5]" />
          <span>About Us content saved successfully.</span>
        </div>
      )}
      {saveError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 stroke-[2.5]" />
          <span>{saveError}</span>
        </div>
      )}

      {isLoading ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-10 shadow-2xs flex items-center justify-center gap-3 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading About Us content...
        </div>
      ) : (
        <form onSubmit={handleSave} className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 shadow-2xs space-y-6">
          <div>
            <label className="text-xs font-semibold text-slate-800 block mb-2">Page title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              disabled={isSaving}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs text-slate-900 disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-800 block mb-2">About Us text</label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
              rows={12}
              disabled={isSaving}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-xs leading-relaxed outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition shadow-2xs text-slate-900 disabled:bg-slate-50"
            />
            <p className="text-[11px] text-slate-500 mt-1.5">Leave a blank line between paragraphs. Each paragraph shows separately on the website.</p>
          </div>
          <div className="pt-5 border-t border-slate-100 flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 bg-[#0E3F48] hover:bg-[#0A333C] active:bg-[#0A2E35] text-white text-xs font-semibold rounded-lg transition shadow-xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSaving ? (<><Loader2 className="w-4 h-4 stroke-[2.2] animate-spin" /><span>Saving...</span></>) : (<><span>Save About Us</span><Check className="w-4 h-4 stroke-[2.2]" /></>)}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
