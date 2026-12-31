// Production frontend origins. Build-env overrides are honoured only when
// they point at the production domain (or localhost): a stale preview-host
// value left in a hosting dashboard must never become a customer/panel link.
export const PRODUCTION_FRONTEND_URLS = {
  customer: 'https://alterationconnect.com',
  panel: 'https://studio.alterationconnect.com',
  admin: 'https://admin.alterationconnect.com',
};

export function sanitizeFrontendUrl(value, fallback) {
  const raw = String(value || '').trim().replace(/\/+$/, '');
  if (!raw) return fallback;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    const allowed = host === 'alterationconnect.com'
      || host.endsWith('.alterationconnect.com')
      || host === 'localhost'
      || host === '127.0.0.1';
    return allowed && ['http:', 'https:'].includes(url.protocol) ? url.origin : fallback;
  } catch {
    return fallback;
  }
}

export const customerWebUrl = () => sanitizeFrontendUrl(
  import.meta.env.VITE_CUSTOMER_WEB_URL, PRODUCTION_FRONTEND_URLS.customer);
export const studioPanelUrl = (value) => sanitizeFrontendUrl(
  value || import.meta.env.VITE_STUDIO_PANEL_URL, PRODUCTION_FRONTEND_URLS.panel);
