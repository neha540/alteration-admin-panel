import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X, Copy, Mail, ExternalLink, Loader2 } from 'lucide-react';
import AdminLogo from '../AdminLogo';
import { studioPanelUrl } from '../../utils/frontendUrls';

export default function StudioApprovedScreen({
  studio,
  credentials,
  loading = false,
  onClose,
  onViewStudios
}) {
  const [copied, setCopied] = useState(false);

  const studioName = studio?.name || 'Studio';
  const studioId = credentials?.studioId || studio?.id || '—';
  const loginEmail = credentials?.email || studio?.email || '—';
  const tempPassword = credentials?.password || '';
  const portalUrl = studioPanelUrl(credentials?.portalUrl);

  const handleCopy = () => {
    if (!tempPassword) return;
    const text = `Alteration Connect - Studio Login Credentials\nStudio: ${studioName}\nStudio ID: ${studioId}\nLogin Email: ${loginEmail}\nPassword: ${tempPassword}\nPanel URL: ${portalUrl}`;
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  // Portal to <body> with a fixed full-viewport overlay: rendered inline
  // inside the dashboard, page ancestors (entrance animation / transforms)
  // trapped the fixed layer so a strip of the page behind showed at the
  // top. The overlay now always covers the whole viewport and dims the
  // page behind it.
  return createPortal(
    <div
      className="fixed inset-0 z-[200] overflow-y-auto overscroll-contain bg-[rgba(5,28,34,0.55)] text-slate-800 select-none font-['Arial',sans-serif]"
      style={{ height: '100dvh', width: '100vw' }}
      role="dialog"
      aria-modal="true"
      aria-label="Studio partner credentials"
    >
     <div className="flex min-h-full items-center justify-center p-4 sm:p-6">
      {/* Main Full-Size Card */}
      <div className="w-full max-w-xl mx-auto bg-white rounded-2xl shadow-xl shadow-slate-200/60 border border-slate-200/70 overflow-hidden flex flex-col">
        {/* Top Navbar with Logo & Close Button */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AdminLogo className="h-7" />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onClose || onViewStudios}
            className="w-10 h-10 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-800 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <X className="w-5 h-5 stroke-[2]" />
          </button>
        </div>

        {/* Content Area with Credentials Details */}
        <div className="p-6 sm:p-8 space-y-6">
          {/* Credentials Display Box */}
          <div className="w-full bg-slate-50 border border-slate-200 rounded-xl p-5 text-left space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-3">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-blue-600" />
                Studio Partner Credentials
              </span>
              <button
                type="button"
                disabled={loading || !tempPassword}
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Studio ID:</span>
                <span className="font-mono font-bold text-slate-900 bg-white px-2.5 py-1 rounded border border-slate-200 select-all">{studioId}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Login Email / ID:</span>
                <span className="font-mono font-bold text-slate-900 bg-white px-2.5 py-1 rounded border border-slate-200 select-all">{loginEmail}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Temporary Password:</span>
                {loading ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-500 bg-white px-2.5 py-1 rounded border border-slate-200">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Generating secure password...
                  </span>
                ) : (
                <span className="font-mono font-bold text-emerald-700 bg-white px-2.5 py-1 rounded border border-slate-200 select-all">{tempPassword || 'Not available — regenerate a temporary password from Manage'}</span>
                )}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200/60">
                <span className="text-slate-500 font-medium">Studio Portal:</span>
                <a
                  href={portalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 hover:underline font-semibold inline-flex items-center gap-1"
                >
                  <span>Open panel</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>

          {/* Action CTA Buttons */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={loading || !tempPassword}
              onClick={handleCopy}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {copied ? 'Credentials copied' : 'Copy credentials'}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={onViewStudios || onClose}
              className="px-6 py-2.5 bg-[#0E3F48] hover:bg-[#0A333C] active:bg-[#0A2E35] text-white text-xs font-semibold rounded-lg transition shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              View studio directory
            </button>
          </div>
        </div>
      </div>
     </div>
    </div>,
    document.body
  );
}
