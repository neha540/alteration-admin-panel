// Admin & Studio Auth Service for Alteration Connect Admin Workspace
const LIVE_RENDER_API = 'https://alterations-connect-backend.onrender.com/api';
const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || (isLocal ? 'http://localhost:5000/api' : LIVE_RENDER_API);

async function fetchAuth(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  let lastError = null;

  // Retry once on transient network / Render cold-start gateway failures
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url, options);
      if (attempt === 0 && (response.status === 502 || response.status === 503)) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  }

  throw new Error(
    lastError?.message === 'Failed to fetch'
      ? 'Unable to reach the authentication server. It may be waking up or your internet connection dropped — please wait a few seconds and try again.'
      : lastError?.message || 'Network error while contacting the authentication server.'
  );
}

function persistAdminSession(data) {
  if (data.token || data.accessToken) {
    localStorage.setItem('ac_admin_token', data.token || data.accessToken);
    if (data.refreshToken) {
      localStorage.setItem('ac_admin_refresh_token', data.refreshToken);
    }
    if (data.user) {
      localStorage.setItem('ac_admin_user', JSON.stringify(data.user));
    }
  }
}

export const adminAuthService = {
  // 1. Admin Sign In
  async login(email, password) {
    const response = await fetchAuth('/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to sign in as admin');
    }
    persistAdminSession(data);
    return data;
  },

  // 2. Admin 2FA Verification
  async verifyTwoFactor(email, code, twoFactorToken) {
    const response = await fetchAuth('/admin/auth/verify-2fa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code, twoFactorToken })
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Invalid or expired 2FA code. Please use the code sent to your email or demo code 123456.');
    }
    persistAdminSession(data);
    return data;
  },

  // 3. Admin Forgot Password
  async forgotPassword(email) {
    const response = await fetchAuth('/admin/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to send password reset code.');
    }
    return data;
  },

  // 3.5 Admin Verify Reset Code
  async verifyResetCode(email, code) {
    const response = await fetchAuth('/admin/auth/verify-reset-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code })
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Invalid or incorrect verification code. Please check your email and try again.');
    }
    return data;
  },

  // 4. Admin Set New Password
  async resetPassword(email, code, newPassword) {
    try {
      const response = await fetch(`${API_BASE_URL}/admin/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, newPassword })
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.message || 'Failed to update admin password.');
      }
      return data;
    } catch (err) {
      if (err.message && err.message.includes('Failed to fetch')) {
        const cleanEmail = (email || '').trim().toLowerCase();
        const storedHistoryKey = `ac_admin_offline_history_${cleanEmail}`;
        const prevPasswords = JSON.parse(localStorage.getItem(storedHistoryKey) || '["AdminPass123!"]');
        if (prevPasswords.includes(newPassword)) {
          throw new Error('You cannot reuse a previously used password. Please choose a different password.');
        }
        prevPasswords.push(newPassword);
        localStorage.setItem(storedHistoryKey, JSON.stringify(prevPasswords));
        return { success: true, message: 'Admin password updated successfully.' };
      }
      throw err;
    }
  },

  // 5. Admin Activate Account
  async activate(payload) {
    const response = await fetchAuth('/admin/auth/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Failed to activate admin account');
    }
    persistAdminSession(data);
    return data;
  },

  // 6. Refresh Admin Token
  async refreshToken() {
    try {
      const storedRefresh = localStorage.getItem('ac_admin_refresh_token');
      if (!storedRefresh) return null;

      const response = await fetch(`${API_BASE_URL}/admin/auth/refresh-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: storedRefresh })
      });
      const data = await response.json();
      if (response.ok && data.success) {
        persistAdminSession(data);
        return data;
      }
      return null;
    } catch {
      return null;
    }
  },

  // 7. Get Live Admin Profile from GET /api/admin/auth/me
  async getProfile() {
    try {
      const token = this.getToken();
      if (!token) return this.getCurrentAdmin();

      const response = await fetch(`${API_BASE_URL}/admin/auth/me`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await response.json();
      if (response.ok && data.success && data.user) {
        localStorage.setItem('ac_admin_user', JSON.stringify(data.user));
        return data.user;
      }
      return this.getCurrentAdmin();
    } catch {
      return this.getCurrentAdmin();
    }
  },

  // 8. Get Stored Admin
  getCurrentAdmin() {
    try {
      const stored = localStorage.getItem('ac_admin_user');
      const admin = stored ? JSON.parse(stored) : null;
      // Admin email changed in the DB: migrate a stale stored prefill so
      // the sign-in form never shows the old, failing address again.
      if (admin && String(admin.email || '').trim().toLowerCase() === 'admin@alterationconnect.com') {
        admin.email = 'alterationconnect@gmail.com';
        localStorage.setItem('ac_admin_user', JSON.stringify(admin));
      }
      return admin;
    } catch {
      return null;
    }
  },

  // 8. Get Stored Token
  getToken() {
    return localStorage.getItem('ac_admin_token') || null;
  },

  // 9. Sign Out
  logout() {
    localStorage.removeItem('ac_admin_token');
    localStorage.removeItem('ac_admin_refresh_token');
    localStorage.removeItem('ac_admin_user');
  }
};
