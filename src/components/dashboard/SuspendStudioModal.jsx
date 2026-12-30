import React from 'react';
import { Info, X, Loader2 } from 'lucide-react';
import AdminLogo from '../AdminLogo';

export default function SuspendStudioModal({
  onClose,
  onConfirmSuspension,
  onKeepActive,
  isSuspending = false
}) {
  return (
    <div className="min-h-screen bg-[#F4F8F8] text-slate-800 flex items-center justify-center p-4 sm:p-6 lg:p-10 select-none font-['Arial',sans-serif]">
      {/* Main Full-Size Confirmation Card matching Figma 30 */}
      <div className="w-full max-w-[1040px] mx-auto bg-white rounded-2xl shadow-xl shadow-slate-200/60 border border-slate-200/70 overflow-hidden flex flex-col min-h-[600px]">
        {/* Top Navbar */}
        <div className="px-6 sm:px-8 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AdminLogo className="h-6" />
          </div>

          <button
            type="button"
            disabled={isSuspending}
            onClick={onClose || onKeepActive}
            className="w-10 h-10 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-800 transition cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5 stroke-[2]" />
          </button>
        </div>

        {/* Center Content Area */}
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center my-auto">
          {/* Amber Info Icon Box */}
          <div className="w-12 h-12 rounded-xl bg-[#F0F6F4] text-[#1E6A56] flex items-center justify-center shadow-2xs">
            <Info className="w-5 h-5 stroke-[2.2]" />
          </div>

          {/* Title */}
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-5 tracking-tight">
            Suspend this studio?
          </h1>

          {/* Subtitle */}
          <p className="text-xs sm:text-[13px] text-slate-500 max-w-sm mt-2.5 leading-relaxed font-normal">
            The studio will no longer appear in customer discovery. Existing order records remain available for support.
          </p>

          {/* Action CTAs (Stacked) */}
          <div className="mt-6 w-full max-w-xs flex flex-col gap-2.5">
            <button
              type="button"
              disabled={isSuspending}
              onClick={onConfirmSuspension}
              className="w-full py-2.5 bg-[#0E3F48] hover:bg-[#0A333C] active:bg-[#0A2E35] text-white text-xs font-semibold rounded-lg transition shadow-xs cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              {isSuspending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Suspending...</span>
                </>
              ) : (
                <span>Confirm suspension</span>
              )}
            </button>

            <button
              type="button"
              disabled={isSuspending}
              onClick={onKeepActive || onClose}
              className="w-full py-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-[#0E3F48] text-xs font-semibold rounded-lg transition shadow-2xs cursor-pointer disabled:opacity-60"
            >
              Keep studio active
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
