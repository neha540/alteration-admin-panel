import React from 'react';
import { Check, X } from 'lucide-react';
import AdminLogo from '../AdminLogo';

export default function SupportTicketResolvedScreen({ 
  onClose, 
  onBackToSupport 
}) {
  return (
    <div className="min-h-screen bg-[#F4F8F8] text-slate-800 flex flex-col justify-between p-3 sm:p-6 lg:p-10 select-none font-['Arial',sans-serif]">
      {/* Top Figma Frame Label */}
      <div className="w-full max-w-[1080px] mx-auto mb-2 px-2 sm:px-3">
        <div className="text-[13px] font-semibold text-slate-400 tracking-tight">
          31 · Support ticket resolved.
        </div>
      </div>

      {/* Main Full-Size Card matching Image 31 */}
      <div className="w-full max-w-[1080px] mx-auto bg-white rounded-2xl shadow-xl shadow-slate-200/60 border border-slate-200/70 overflow-hidden flex flex-col min-h-[640px]">
        {/* Top Navbar */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AdminLogo className="h-6" />
          </div>

          <button
            type="button"
            onClick={onClose || onBackToSupport}
            className="w-10 h-10 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5 stroke-[2]" />
          </button>
        </div>

        {/* Center Content Area */}
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center my-auto">
          {/* Green Check Box */}
          <div className="w-12 h-12 rounded-xl bg-[#E4F3EE] text-[#12805F] flex items-center justify-center shadow-2xs">
            <Check className="w-6 h-6 stroke-[2.5]" />
          </div>

          {/* Title */}
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-5 tracking-tight">
            Support ticket resolved
          </h1>

          {/* Subtitle */}
          <p className="text-xs sm:text-[13px] text-slate-500 max-w-sm mt-2.5 leading-relaxed font-normal">
            The response is saved to the ticket. The customer can see the update in Support requests.
          </p>

          {/* Action CTA Button */}
          <button
            type="button"
            onClick={onBackToSupport}
            className="mt-6 px-8 py-2.5 bg-[#0E3F48] hover:bg-[#0A333C] active:bg-[#0A2E35] text-white text-xs font-semibold rounded-lg transition shadow-xs cursor-pointer"
          >
            Back to support
          </button>
        </div>
      </div>

      {/* Footer copyright */}
      <div className="w-full max-w-[1080px] mx-auto mt-4 px-3 flex items-center justify-between text-xs text-slate-400">
        <span>Alteration Connect</span>
        <span>Platform Admin Console</span>
      </div>
    </div>
  );
}

