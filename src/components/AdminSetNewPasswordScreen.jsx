import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, AlertCircle } from 'lucide-react';
import { adminAuthService } from '../services/adminAuthService';

export default function AdminSetNewPasswordScreen({ 
  onPasswordUpdated, 
  onBackToSignIn,
  email = 'admin@alterationconnect.com',
  resetCode = ''
}) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [codeMissing, setCodeMissing] = useState(!resetCode);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!password || !confirmPassword) {
      setError('Please fill in both password fields.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (!email || !resetCode) {
      setCodeMissing(true);
      setError('This password reset link is missing or expired. Please request a new reset code.');
      return;
    }
    setIsLoading(true);

    try {
      await adminAuthService.resetPassword(email, resetCode, password);
      setIsLoading(false);
      if (onPasswordUpdated) {
        onPasswordUpdated();
      }
    } catch (err) {
      setIsLoading(false);
      const msg = err.message || 'Failed to update admin password.';
      if (/reset code|expired|invalid/i.test(msg)) {
        setCodeMissing(true);
        setError('This reset code is invalid or expired. Please request a new reset code.');
      } else setError(msg);
    }
  };

  return (
    <div className="max-w-[390px] w-full mx-auto">
      {/* Title & Subheading - Centered matching Image 07 */}
      <div className="mb-7 text-center">
        <h2 className="text-2xl sm:text-[30px] font-bold text-slate-900 tracking-tight leading-tight">
          Choose a new password.
        </h2>
        <p className="text-[13.5px] text-slate-500 font-normal mt-2 leading-relaxed">
          Use a unique password you haven’t used here before.
        </p>
      </div>

      {error && (
        <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {codeMissing && onBackToSignIn && (
        <button type="button" onClick={onBackToSignIn} className="mb-4 w-full py-2.5 px-4 bg-white border border-slate-300 text-slate-900 font-bold text-sm rounded-lg cursor-pointer">
          Request a new reset code
        </button>
      )}

      {/* Set Password Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* New password */}
        <div>
          <label className="text-xs font-semibold text-slate-800 block mb-1.5">
            New password
          </label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="Enter password"
              required
              minLength={8}
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 outline-none text-xs sm:text-sm text-slate-900 transition shadow-2xs placeholder:text-slate-400 bg-white"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition cursor-pointer p-1"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {/* Helper note */}
          <p className="text-[11.5px] text-slate-500 mt-1.5">
            Use at least 8 characters. Avoid reusing a password.
          </p>
        </div>

        {/* Confirm new password */}
        <div>
          <label className="text-xs font-semibold text-slate-800 block mb-1.5">
            Confirm new password
          </label>
          <div className="relative">
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="Enter password"
              required
              minLength={8}
              className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 outline-none text-xs sm:text-sm text-slate-900 transition shadow-2xs placeholder:text-slate-400 bg-white"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition cursor-pointer p-1"
              aria-label={showConfirmPassword ? "Hide password" : "Show password"}
            >
              {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Primary Action Button matching Image 07: "Save new password" */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-2.5 sm:py-3 px-4 bg-[#0E3F48] hover:bg-[#0A333C] active:bg-[#0A2E35] text-white font-medium text-xs sm:text-sm rounded-lg transition shadow-xs cursor-pointer text-center flex items-center justify-center gap-2 disabled:opacity-75"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving password...</span>
              </>
            ) : (
              <span>Save new password</span>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
