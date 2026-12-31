// Admin Data Service for Central Admin Workspace
import { normalizeCityName } from '../utils/cityName';
const LIVE_RENDER_API = 'https://alterations-connect-backend.onrender.com/api';
const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || (isLocal ? 'http://localhost:5000/api' : LIVE_RENDER_API);

// Attach the admin JWT (saved at sign-in) to every admin API call
const authHeaders = (extra = {}) => {
  let token = null;
  try { token = localStorage.getItem('ac_admin_token'); } catch (e) { }
  return token ? { ...extra, Authorization: `Bearer ${token}` } : { ...extra };
};

// Deduplicate concurrent getStudios requests so multiple views polling don't stack multi-MB downloads
let inFlightStudiosPromise = null;


// ---- Admin membership payments (Stripe studio membership only) ----
// Customer order payments are offline and never appear here.
// Contract: GET /admin/payments?type=membership|subscription&status=&search=&page=&limit=
// and GET /admin/payments/summary. The list reader is tolerant about the
// envelope/field names, but it never invents records: a failed request
// throws the backend's real error and an empty success stays empty.

const PAYMENT_TYPE_PATHS = {
  membership: 'subscriptions',
  memberships: 'subscriptions',
  history: 'subscriptions',
  subscription: 'subscriptions',
  subscriptions: 'subscriptions'
};

const readJsonSafe = async (res) => {
  try { return await res.json(); } catch (e) { return {}; }
};

const paymentError = (data, res, fallback) => {
  const message = data?.message || data?.error?.message || data?.error || fallback;
  const err = new Error(typeof message === 'string' ? message : fallback);
  err.status = res?.status;
  err.data = data;
  return err;
};

const extractPaymentList = (data) => {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return null;
  const keys = [
    'payments', 'items', 'records', 'results', 'data', 'subscriptions',
    'membershipPayments', 'memberships', 'invoices', 'transactions'
  ];
  for (const key of keys) {
    if (Array.isArray(data[key])) return data[key];
    if (data[key] && typeof data[key] === 'object') {
      const nested = extractPaymentList(data[key]);
      if (nested) return nested;
    }
  }
  return null;
};

const normalizePaymentPage = (data, params = {}) => {
  const items = extractPaymentList(data);
  if (!items) return null;
  const pagination = data?.pagination || data?.meta || data?.paging || {};
  const limit = Number(params.limit) || Number(pagination.limit || pagination.perPage || data?.limit) || items.length || 20;
  const total = Number(
    pagination.total ?? pagination.totalCount ?? pagination.count ??
    data?.total ?? data?.totalCount ?? data?.count
  );
  const page = Number(pagination.page ?? pagination.currentPage ?? data?.page ?? params.page) || 1;
  const totalPages = Number(
    pagination.totalPages ?? pagination.pages ?? data?.totalPages ??
    (Number.isFinite(total) && limit > 0 ? Math.ceil(total / limit) : NaN)
  );
  return {
    items,
    total: Number.isFinite(total) ? total : items.length,
    page,
    limit,
    totalPages: Number.isFinite(totalPages) && totalPages > 0 ? totalPages : 1,
    summary: data?.summary || data?.totals || null,
    raw: data
  };
};

const fetchPaymentList = async (url, params) => {
  const res = await fetch(url, { headers: authHeaders() });
  const data = await readJsonSafe(res);
  if (!res.ok || data?.success === false) {
    throw paymentError(data, res, `Could not load payment records (${res.status}).`);
  }
  const page = normalizePaymentPage(data, params);
  if (!page) {
    const err = new Error('The payments endpoint returned an unexpected response shape.');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return page;
};

export const adminDataService = {
  // 1. Studios
  async getStudios() {
    if (inFlightStudiosPromise) return inFlightStudiosPromise;
    inFlightStudiosPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/admin/studios`, { headers: authHeaders() });
        const data = await res.json();
        if (res.ok && data.success && Array.isArray(data.studios)) {
          return data.studios;
        }
        // If admin endpoint returned 401 or failed, try public studios endpoint as fallback
        try {
          const pubRes = await fetch(`${API_BASE_URL}/studios`);
          if (pubRes.ok) {
            const pubData = await pubRes.json();
            if (pubData.success && Array.isArray(pubData.studios)) {
              return pubData.studios;
            }
          }
        } catch (e) { }
        return [];
      } catch (err) {
        console.warn('Could not fetch admin studios:', err);
        try {
          const pubRes = await fetch(`${API_BASE_URL}/studios`);
          if (pubRes.ok) {
            const pubData = await pubRes.json();
            if (pubData.success && Array.isArray(pubData.studios)) {
              return pubData.studios;
            }
          }
        } catch (e) { }
        return [];
      } finally {
        inFlightStudiosPromise = null;
      }
    })();
    return inFlightStudiosPromise;
  },

  async getStudioDocuments(id) {
    const res = await fetch(`${API_BASE_URL}/admin/studios/${encodeURIComponent(id)}/documents`, { headers: authHeaders() });
    const data = await res.json().catch(() => ({}));
    return res.ok && data.success && Array.isArray(data.documents) ? data.documents : [];
  },

  async updateStudioStatus(id, status, hasConflict = false) {
    // 1. Try Admin Endpoint with timeout so requests never hang indefinitely
    try {
      const res = await fetch(`${API_BASE_URL}/admin/studios/${id}/status`, {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status, hasConflict }),
        signal: AbortSignal.timeout(10000)
      });
      if (res.ok) {
        return await res.json();
      }
      if (res.status !== 401 && res.status !== 403 && res.status !== 404) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to update studio status');
      }
    } catch (err) {
      if (err.name === 'Error' && !err.message.includes('fetch')) throw err;
      console.warn('Admin status patch failed, trying studio endpoint fallback:', err);
    }

    // 2. Direct Studio Endpoint Fallback
    try {
      const fallbackRes = await fetch(`${API_BASE_URL}/studios/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, hasConflict }),
        signal: AbortSignal.timeout(10000)
      });
      if (fallbackRes.ok) {
        return await fallbackRes.json();
      }
    } catch (e) { }

    // 3. Direct Studio PATCH Fallback
    const res2 = await fetch(`${API_BASE_URL}/studios/${id}`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status, hasConflict }),
      signal: AbortSignal.timeout(10000)
    });
    const data2 = await res2.json();
    if (!res2.ok) throw new Error(data2.message || 'Failed to update studio status');
    return data2;
  },

  async regenerateStudioTemporaryPassword(id) {
    const res = await fetch(`${API_BASE_URL}/admin/studios/${encodeURIComponent(id)}/regenerate-temporary-password`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(15000)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.credentials?.password) {
      throw new Error(data.message || 'Failed to regenerate the temporary password.');
    }
    return data;
  },

  async updateStudio(id, updates) {
    try {
      const res = await fetch(`${API_BASE_URL}/admin/studios/${id}`, {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(updates)
      });
      if (res.ok) {
        return await res.json();
      }
    } catch (e) { }

    const res2 = await fetch(`${API_BASE_URL}/studios/${id}`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates)
    });
    const data2 = await res2.json();
    if (!res2.ok) throw new Error(data2.message || 'Failed to update studio details');
    return data2;
  },

  async registerStudio(payload) {
    const res = await fetch(`${API_BASE_URL}/studios/register`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    });
    const data = await readJsonSafe(res);
    if (!res.ok || data?.success === false) throw paymentError(data, res, 'Failed to register studio.');
    return data;
  },

  // Registration membership checkout: the studio was just created (still
  // pending admin approval in review); the backend verifies the signed
  // registration token and returns a Stripe Hosted Checkout subscription URL
  // (card upfront, trial first when configured in settings, then monthly
  // auto-debit until canceled in the Stripe customer portal). returnSurface
  // tells the backend to send Stripe's return back to the admin Studios page.
  async createRegistrationMembershipCheckout(registrationToken, returnSurface = 'admin', selectedPlan = 'monthly_trial') {
    if (!registrationToken) throw new Error('Registration session expired. Please register the studio again to add the membership card.');
    let res;
    try {
      res = await fetch(`${API_BASE_URL}/payments/checkout/membership/registration`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ registrationToken, returnSurface, selectedPlan })
      });
    } catch {
      throw new Error('Could not reach the membership payment server. Please check your connection and try again.');
    }
    const data = await readJsonSafe(res);
    if (!res.ok || data?.success === false) {
      throw paymentError(data, res, 'Membership checkout could not be started. Please try again.');
    }
    const url = data?.url || data?.checkoutUrl || data?.sessionUrl
      || data?.data?.url || data?.data?.checkoutUrl || data?.data?.sessionUrl;
    if (!url) throw new Error('The payment server did not return a checkout link. Please try again.');
    return { ...data, url };
  },

  // Stripe return: backend verifies the Checkout session with Stripe and
  // marks the trial/membership (webhook alone must not be the only path).
  async confirmMembershipCheckout(sessionId) {
    if (!sessionId) return null;
    const res = await fetch(`${API_BASE_URL}/payments/checkout/membership/confirm`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ sessionId })
    });
    const data = await readJsonSafe(res);
    if (!res.ok || data?.success === false) {
      throw paymentError(data, res, 'Membership checkout could not be confirmed. Please try again.');
    }
    return data;
  },

  async preloadCityStudios(csv) {
    const res = await fetch(`${API_BASE_URL}/admin/studios/preload`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ csv })
    });
    const data = await readJsonSafe(res);
    if (!res.ok || data?.success === false) {
      throw new Error(data?.message || data?.error || 'Failed to preload city listings.');
    }
    return data;
  },

  // City launch flags live in network settings so the customer web can read
  // them from the same settings API:
  //   cityLaunch: { "<city lowercase>": { city, launched, updatedAt } }
  //   launchedCities: ["City", ...]  (explicitly launched city names)
  // A city with no entry has never been toggled and is not launched yet;
  // only an explicit launched:true / launchedCities entry launches it.
  normalizeCityLaunch(settings) {
    const raw = settings?.cityLaunch;
    const map = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [key, value] of Object.entries(raw)) {
        const city = normalizeCityName(value?.city || key || '');
        if (!city) continue;
        const launched = typeof value === 'boolean'
          ? value
          : value?.launched !== undefined
            ? Boolean(value.launched)
            : value?.enabled !== undefined
              ? Boolean(value.enabled)
              : value?.isLaunched !== undefined
                ? Boolean(value.isLaunched)
                : true;
        map[city.toLowerCase()] = { city, launched, updatedAt: value?.updatedAt || null };
      }
    }
    if (Array.isArray(settings?.launchedCities)) {
      for (const name of settings.launchedCities) {
        const city = normalizeCityName(name || '');
        if (city && !map[city.toLowerCase()]) {
          map[city.toLowerCase()] = { city, launched: true, updatedAt: null };
        }
      }
    }
    return map;
  },

  async getCityLaunch() {
    try {
      const settings = await adminDataService.getSettings();
      return adminDataService.normalizeCityLaunch(settings);
    } catch (err) {
      console.warn('Failed to load city launch settings:', err);
      return {};
    }
  },

  // Toggle one city. Only explicitly configured cities are saved:
  // untoggled cities are NOT materialised as launched. The payload carries
  // only the city-launch fields, never the whole settings object, so a
  // stale/invalid unrelated setting (e.g. a legacy negative fee) cannot
  // make the backend reject the toggle.
  async setCityLaunched(city, launched) {
    const cityName = normalizeCityName(city);
    if (!cityName) throw new Error('City name is required.');
    const settings = await adminDataService.getSettings().catch(() => ({}));
    const cityLaunch = adminDataService.normalizeCityLaunch(settings);
    cityLaunch[cityName.toLowerCase()] = {
      city: cityName,
      launched: Boolean(launched),
      updatedAt: new Date().toISOString()
    };
    const launchedCities = Object.values(cityLaunch)
      .filter((entry) => entry.launched)
      .map((entry) => entry.city)
      .sort((a, b) => a.localeCompare(b));
    const updated = await adminDataService.updateSettings({ cityLaunch, launchedCities });
    return {
      cityLaunch,
      launchedCities,
      settings: updated,
      offlineSaved: Boolean(updated?._offlineSaved)
    };
  },

  // 2. Orders
  async getOrders() {
    try {
      const res = await fetch(`${API_BASE_URL}/admin/orders`, { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.orders)) {
        return data.orders;
      }
      return [];
    } catch (err) {
      console.warn('Could not fetch admin orders:', err);
      return [];
    }
  },

  async updateOrderStatus(id, status) {
    const res = await fetch(`${API_BASE_URL}/admin/orders/${id}/status`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to update order status');
    return data;
  },

  // 3. Customers
  async getCustomers() {
    try {
      const res = await fetch(`${API_BASE_URL}/admin/customers`, { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.customers) && data.customers.length > 0) {
        return data.customers;
      }
      if (res.ok && data.success && Array.isArray(data.customers)) {
        // If server returned 0 customers, seamlessly derive from orders
        const orders = await this.getOrders();
        if (Array.isArray(orders) && orders.length > 0) {
          return this.deriveCustomersFromOrders(orders);
        }
        return data.customers;
      }
      const orders = await this.getOrders();
      if (Array.isArray(orders) && orders.length > 0) {
        return this.deriveCustomersFromOrders(orders);
      }
      return [];
    } catch (err) {
      console.warn('Could not fetch admin customers:', err);
      try {
        const orders = await this.getOrders();
        if (Array.isArray(orders) && orders.length > 0) {
          return this.deriveCustomersFromOrders(orders);
        }
      } catch (e) {}
      return [];
    }
  },

  async deleteCustomer(id, email) {
    try {
      const query = email ? `?email=${encodeURIComponent(email)}` : '';
      const res = await fetch(`${API_BASE_URL}/admin/customers/${id}${query}`, {
        method: 'DELETE',
        headers: authHeaders()
      });
      return await res.json();
    } catch (err) {
      console.warn('Failed to delete customer:', err);
      return { success: false, message: err.message };
    }
  },

  deriveCustomersFromOrders(orders) {
    const customerMap = new Map();
    orders.forEach(o => {
      if (!o.customerEmail && !o.customerName) return;
      const email = (o.customerEmail || `${(o.customerName || 'customer').replace(/\s+/g, '').toLowerCase()}@client.example`).toLowerCase();
      if (!customerMap.has(email)) {
        const cName = o.customerName || 'Customer';
        const initials = cName.split(' ').filter(Boolean).map(n => n[0]).join('').slice(0, 2).toUpperCase() || 'CU';
        customerMap.set(email, {
          id: 'cust_' + email.replace(/[^a-z0-9]/gi, '_'),
          fullName: cName,
          name: cName,
          email: o.customerEmail || email,
          phone: o.customerPhone || '',
          initials,
          measurements: o.measurements || {},
          createdAt: o.createdAt || new Date().toISOString(),
          orders: [o]
        });
      } else {
        const existing = customerMap.get(email);
        existing.orders.push(o);
        if ((!existing.measurements || Object.keys(existing.measurements).length === 0) && o.measurements) {
          existing.measurements = o.measurements;
        }
      }
    });

    return Array.from(customerMap.values()).map(c => {
      const userOrders = c.orders;
      const studiosSet = new Set();
      userOrders.forEach(o => {
        if (o.studioName) studiosSet.add(o.studioName);
        else if (o.studioId) studiosSet.add(o.studioId);
      });
      const paidValue = userOrders
        .filter(o => o.isPaid)
        .reduce((sum, o) => sum + (Number(o.price) || 0), 0);
      const completedCount = userOrders.filter(o => o.status === 'Completed').length;
      const activeCount = userOrders.filter(o => o.status !== 'Completed' && o.status !== 'Cancelled').length;

      return {
        ...c,
        ordersCount: userOrders.length,
        studiosVisited: studiosSet.size,
        paidValue: '$' + paidValue,
        completedCount,
        activeOrders: activeCount
      };
    });
  },

  // 4. Support Tickets
  async getSupportTickets() {
    try {
      const res = await fetch(`${API_BASE_URL}/admin/support`, { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.tickets)) {
        return data.tickets;
      }
      return [];
    } catch (err) {
      console.warn('Could not fetch admin support tickets:', err);
      return [];
    }
  },

  async resolveTicket(id, resolution) {
    const res = await fetch(`${API_BASE_URL}/admin/support/${id}/resolve`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ resolution: resolution || '' })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to resolve ticket');
    return data;
  },

  // 5. Reviews
  async getReviews() {
    try {
      const res = await fetch(`${API_BASE_URL}/admin/reviews`, { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && data.success) {
        return data;
      }
      return null;
    } catch (err) {
      console.warn('Could not fetch admin reviews:', err);
      return null;
    }
  },

  async updateReviewStatus(id, status) {
    const res = await fetch(`${API_BASE_URL}/admin/reviews/${id}/status`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to update review status');
    return data;
  },

  async deleteReview(id) {
    const res = await fetch(`${API_BASE_URL}/admin/reviews/${id}`, {
      method: 'DELETE',
      headers: authHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to delete review');
    return data;
  },

  // 6. Network Settings
  async getSettings() {
    const endpoints = [
      `${API_BASE_URL}/admin/settings`,
      `${API_BASE_URL}/settings`,
      `${LIVE_RENDER_API}/settings`
    ];
    for (const url of endpoints) {
      try {
        const res = await fetch(url, { headers: authHeaders() });
        const data = await res.json();
        if (res.ok && data && (data.settings || data.success)) {
          const s = { ...(data.settings || data) };
          // Older backends may not persist cityLaunch yet; keep the locally
          // saved flag instead of silently dropping it on every load.
          if (s.cityLaunch === undefined || s.launchedCities === undefined) {
            try {
              const cached = JSON.parse(
                localStorage.getItem('alteration_network_settings') ||
                localStorage.getItem('alteration_admin_network_settings') || 'null'
              );
              if (s.cityLaunch === undefined && cached?.cityLaunch !== undefined) s.cityLaunch = cached.cityLaunch;
              if (s.launchedCities === undefined && cached?.launchedCities !== undefined) s.launchedCities = cached.launchedCities;
            } catch (e) { }
          }
          localStorage.setItem('alteration_network_settings', JSON.stringify(s));
          localStorage.setItem('alteration_admin_network_settings', JSON.stringify(s));
          return s;
        }
      } catch (err) {
        // continue to next endpoint
      }
    }
    try {
      const cached = localStorage.getItem('alteration_network_settings') || localStorage.getItem('alteration_admin_network_settings');
      if (cached) return JSON.parse(cached);
    } catch (e) { }
    return {
      membershipFee: '',
      annualMembershipFee: '1500',
      trialDays: '',
      discoveryRadius: '15',
      studioSpacing: '5',
      supportEmail: 'support@alterationconnect.example',
      cityLaunch: {},
      launchedCities: []
    };
  },

  async updateSettings(settings) {
    let cachedSettings = {};
    try {
      cachedSettings = JSON.parse(
        localStorage.getItem('alteration_network_settings') ||
        localStorage.getItem('alteration_admin_network_settings') || '{}'
      ) || {};
    } catch (e) { }
    // Only carry city-launch flags from cache; resending every cached field
    // would re-submit stale values (e.g. old fees) on partial saves.
    const payload = {};
    if (cachedSettings.cityLaunch !== undefined) payload.cityLaunch = cachedSettings.cityLaunch;
    if (cachedSettings.launchedCities !== undefined) payload.launchedCities = cachedSettings.launchedCities;
    Object.assign(payload, settings || {});
    delete payload._offlineSaved;
    settings = payload;
    try {
      localStorage.setItem('alteration_network_settings', JSON.stringify(settings));
      localStorage.setItem('alteration_admin_network_settings', JSON.stringify(settings));
    } catch (e) { }

    const endpoints = [
      { url: `${API_BASE_URL}/admin/settings`, method: 'PATCH', auth: true },
      { url: `${API_BASE_URL}/settings`, method: 'PATCH', auth: false },
      { url: `${LIVE_RENDER_API}/admin/settings`, method: 'PATCH', auth: true },
      { url: `${LIVE_RENDER_API}/settings`, method: 'PATCH', auth: false }
    ];

    for (const ep of endpoints) {
      try {
        const headers = ep.auth
          ? authHeaders({ 'Content-Type': 'application/json' })
          : { 'Content-Type': 'application/json' };
        const res = await fetch(ep.url, {
          method: ep.method,
          headers,
          body: JSON.stringify(settings)
        });
        if (res.ok) {
          const data = await res.json();
          if (data && (data.success || data.settings)) {
            const finalSettings = { ...settings, ...(data.settings || {}) };
            // Backend accepted the save but did not return/persist the city
            // launch fields yet: keep them locally and say so via
            // _offlineSaved instead of pretending they are live.
            const launchNotPersisted = settings.cityLaunch !== undefined &&
              data.settings && data.settings.cityLaunch === undefined;
            if (launchNotPersisted) {
              finalSettings.cityLaunch = settings.cityLaunch;
              finalSettings.launchedCities = settings.launchedCities;
            }
            localStorage.setItem('alteration_network_settings', JSON.stringify(finalSettings));
            localStorage.setItem('alteration_admin_network_settings', JSON.stringify(finalSettings));
            return launchNotPersisted ? { ...finalSettings, _offlineSaved: true } : finalSettings;
          }
        }
      } catch (err) {
        // continue to fallback
      }
    }

    // Settings are already saved safely in localStorage
    return { ...settings, _offlineSaved: true };
  },


  // 7. Membership payments / Stripe subscriptions (membership only)
  async getAdminPayments(params = {}) {
    const query = new URLSearchParams();
    const type = params.type && params.type !== 'all' ? String(params.type) : '';
    if (type) query.set('type', type);
    if (params.status && params.status !== 'all') query.set('status', params.status);
    if (params.search) query.set('search', params.search);
    if (params.studioId) query.set('studioId', params.studioId);
    query.set('page', String(params.page || 1));
    query.set('limit', String(params.limit || 20));
    const qs = query.toString();

    try {
      return await fetchPaymentList(`${API_BASE_URL}/admin/payments?${qs}`, params);
    } catch (err) {
      // Only a missing-route response falls through to the per-type list;
      // auth/validation/server errors are real and must be shown as-is.
      const segment = PAYMENT_TYPE_PATHS[type.toLowerCase()];
      if (!segment || ![404, 405, 501].includes(err.status)) throw err;
      return fetchPaymentList(`${API_BASE_URL}/admin/payments/${segment}?${qs}`, params);
    }
  },

  async getPaymentSummary(params = {}) {
    const query = new URLSearchParams();
    if (params.from) query.set('from', params.from);
    if (params.to) query.set('to', params.to);
    const qs = query.toString();
    const res = await fetch(`${API_BASE_URL}/admin/payments/summary${qs ? `?${qs}` : ''}`, {
      headers: authHeaders()
    });
    const data = await readJsonSafe(res);
    if (!res.ok || data?.success === false) {
      throw paymentError(data, res, `Could not load the membership summary (${res.status}).`);
    }
    const summary = data?.summary || data?.totals || data?.data || data;
    if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
      throw new Error('The membership summary endpoint returned an unexpected response shape.');
    }
    return summary;
  },


  // 9. FAQ Management
  async getFaqs(params = {}) {
    try {
      const query = new URLSearchParams();
      if (params.category && params.category !== 'All') query.append('category', params.category);
      if (params.search) query.append('search', params.search);
      const res = await fetch(`${API_BASE_URL}/admin/faqs?${query.toString()}`, { headers: authHeaders() });
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.faqs)) {
        return data.faqs;
      }
      return [];
    } catch (err) {
      console.warn('Could not fetch admin faqs:', err);
      return [];
    }
  },

  async createFaq(faq) {
    const res = await fetch(`${API_BASE_URL}/admin/faqs`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(faq)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to create FAQ');
    return data.faq;
  },

  async updateFaq(id, updates) {
    const res = await fetch(`${API_BASE_URL}/admin/faqs/${id}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to update FAQ');
    return data.faq;
  },

  async deleteFaq(id) {
    const res = await fetch(`${API_BASE_URL}/admin/faqs/${id}`, {
      method: 'DELETE',
      headers: authHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Failed to delete FAQ');
    return data;
  }
};
