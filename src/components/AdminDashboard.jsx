import React, { useState, useEffect, useRef } from 'react';
import { adminDataService } from '../services/adminDataService';
import { 
  LayoutGrid, 
  Building2, 
  FileText, 
  Map, 
  CreditCard, 
  Users, 
  Star, 
  Clock, 
  Settings, 
  ShieldCheck, 
  HelpCircle, 
  ExternalLink, 
  Bell, 
  LogOut,
  ChevronDown,
  ArrowLeft
} from 'lucide-react';
import AdminLogo from './AdminLogo';
import OverviewView from './dashboard/OverviewView';
import StudiosView from './dashboard/StudiosView';
import OrdersView from './dashboard/OrdersView';
import TerritoriesView from './dashboard/TerritoriesView';
import SubscriptionsView from './dashboard/SubscriptionsView';
import PaymentsView from './dashboard/PaymentsView';
import CustomersView from './dashboard/CustomersView';
import ReviewsView from './dashboard/ReviewsView';
import FaqsView from './dashboard/FaqsView';
import ActivitySupportView from './dashboard/ActivitySupportView';
import NetworkSettingsView from './dashboard/NetworkSettingsView';
import AboutUsView from './dashboard/AboutUsView';

import StudioReviewModal from './dashboard/StudioReviewModal';
import StudioMembershipModal from './dashboard/StudioMembershipModal';
import CustomerDetailsModal from './dashboard/CustomerDetailsModal';
import OrderDetailModal from './dashboard/OrderDetailModal';
import SupportTicketModal from './dashboard/SupportTicketModal';
import OrderRequestDetailsModal from './dashboard/OrderRequestDetailsModal';
import OrderTimelineModal from './dashboard/OrderTimelineModal';
import StudioApprovedScreen from './dashboard/StudioApprovedScreen';
import SuspendStudioModal from './dashboard/SuspendStudioModal';
import SupportTicketResolvedScreen from './dashboard/SupportTicketResolvedScreen';

export default function AdminDashboard({ user, onSignOut, onBackToAuth, initialTab = 'overview', initialModal = null }) {
  const [activeNav, setActiveNav] = useState(initialTab);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const notificationRef = useRef(null);
  const [activeModal, setActiveModal] = useState(initialModal);
  const [awaitingCount, setAwaitingCount] = useState(0);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [liveTickets, setLiveTickets] = useState([]);
  const [targetSuspendStudioId, setTargetSuspendStudioId] = useState(null);
  const [networkSettings, setNetworkSettings] = useState({
    membershipFee: '',
    trialDays: '',
    studioSpacing: '5',
    supportEmail: 'support@alterationconnect.example'
  });

  const fetchTickets = () => {
    adminDataService.getSupportTickets().then(t => {
      if (Array.isArray(t)) setLiveTickets(t);
    }).catch(() => {});
  };

  const fetchAwaitingCount = () => {
    adminDataService.getStudios().then(studios => {
      if (Array.isArray(studios)) {
        const count = studios.filter(s => s.status === 'In review' || s.reviewStatus === 'In review').length;
        setAwaitingCount(count);
      }
    }).catch(() => {});
  };

  const fetchSettings = () => {
    adminDataService.getSettings().then(s => {
      if (s) {
        const nextFee = s.membershipFee !== undefined && s.membershipFee !== null && s.membershipFee !== '' ? String(s.membershipFee) : '';
        const nextTrialDays = s.trialDays !== undefined && s.trialDays !== null && s.trialDays !== '' ? Number(s.trialDays) : '';
        const nextSpacing = String(s.studioSpacing || '5');
        const nextEmail = s.supportEmail || 'support@alterationconnect.example';
        setNetworkSettings(prev => {
          if (
            prev.membershipFee === nextFee &&
            prev.trialDays === nextTrialDays &&
            prev.studioSpacing === nextSpacing &&
            prev.supportEmail === nextEmail
          ) {
            return prev;
          }
          return {
            membershipFee: nextFee,
            trialDays: nextTrialDays,
            studioSpacing: nextSpacing,
            supportEmail: nextEmail
          };
        });
      }
    }).catch(() => {});
  };

  useEffect(() => {
    fetchAwaitingCount();
    fetchSettings();
    fetchTickets();
    const interval = setInterval(() => {
      fetchAwaitingCount();
      fetchSettings();
      fetchTickets();
    }, 20000);
    const handleStudiosUpdate = () => fetchAwaitingCount();
    const handleSettingsUpdate = (e) => {
      if (e?.detail) {
        setNetworkSettings({
          membershipFee: e.detail.membershipFee !== undefined && e.detail.membershipFee !== null && e.detail.membershipFee !== '' ? String(e.detail.membershipFee) : '',
          trialDays: e.detail.trialDays !== undefined && e.detail.trialDays !== null && e.detail.trialDays !== '' ? Number(e.detail.trialDays) : '',
          studioSpacing: String(e.detail.studioSpacing || '5'),
          supportEmail: e.detail.supportEmail || 'support@alterationconnect.example'
        });
      } else {
        fetchSettings();
      }
    };
    window.addEventListener('admin_studios_updated', handleStudiosUpdate);
    window.addEventListener('admin_settings_updated', handleSettingsUpdate);

    // Initial URL sync and popstate listener
    const validTabs = ['overview', 'studios', 'orders', 'territories', 'subscriptions', 'payments', 'customers', 'reviews', 'faqs', 'activity', 'settings'];
    const path = window.location.pathname.replace(/^\/+/, '').split('/')[0];
    if (validTabs.includes(path)) {
      setActiveNav(path);
      document.title = `${path.charAt(0).toUpperCase() + path.slice(1)} | Admin Workspace`;
    }

    const handlePopState = () => {
      const p = window.location.pathname.replace(/^\/+/, '').split('/')[0];
      if (validTabs.includes(p)) {
        setActiveNav(p);
      } else {
        setActiveNav('overview');
      }
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      clearInterval(interval);
      window.removeEventListener('admin_studios_updated', handleStudiosUpdate);
      window.removeEventListener('admin_settings_updated', handleSettingsUpdate);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Notifications panel closes on outside click and Escape.
  useEffect(() => {
    if (!notificationOpen) return undefined;
    const onPointerDown = (e) => {
      if (notificationRef.current && !notificationRef.current.contains(e.target)) {
        setNotificationOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setNotificationOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [notificationOpen]);

  const openTicketsCount = liveTickets.filter(t => t.status === 'Open' || t.status === 'open').length;
  const notificationCount = awaitingCount + openTicketsCount;

  const handleInteractivePreview = () => {
    const isLocal = typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    const customerWebUrl = (isLocal
      ? 'http://localhost:5173'
      : (import.meta.env.VITE_CUSTOMER_WEB_URL || 'https://alterationconnect.com')
    ).replace(/\/+$/, '');
    window.open(customerWebUrl, '_blank', 'noopener,noreferrer');
  };

  const handleNavClick = (key) => {
    setActiveNav(key);
    setActiveModal(null);
    if (typeof window !== 'undefined') {
      const targetPath = key === 'overview' ? '/' : `/${key}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ tab: key }, '', targetPath);
      }
      document.title = `${key.charAt(0).toUpperCase() + key.slice(1)} | Admin Workspace`;
    }
  };

  const navItems = [
    { key: 'overview', label: 'Overview', icon: LayoutGrid, breadcrumb: 'Overview' },
    { key: 'studios', label: 'Studios', icon: Building2, badge: awaitingCount > 0 ? String(awaitingCount) : null, breadcrumb: 'Studios' },
    { key: 'orders', label: 'All orders', icon: FileText, breadcrumb: 'All orders' },
    { key: 'territories', label: 'Territories', icon: Map, breadcrumb: 'Territories' },
    { key: 'subscriptions', label: 'Subscriptions', icon: CreditCard, breadcrumb: 'Subscriptions' },
    { key: 'payments', label: 'Membership payments', icon: CreditCard, breadcrumb: 'Membership payments' },
    { key: 'customers', label: 'Customers', icon: Users, breadcrumb: 'Customers' },
    { key: 'reviews', label: 'Reviews', icon: Star, breadcrumb: 'Reviews' },
    { key: 'faqs', label: 'FAQs & Help', icon: HelpCircle, breadcrumb: 'FAQs & Help' },
    { key: 'activity', label: 'Activity & support', icon: Clock, breadcrumb: 'Activity & support' },
    { key: 'settings', label: 'Network settings', icon: Settings, breadcrumb: 'Network settings' },
    { key: 'about', label: 'About Us', icon: FileText, breadcrumb: 'About Us' },
  ];

  const currentItem = navItems.find((n) => n.key === activeNav) || navItems[0];

  return (
    <div className="h-screen w-full flex bg-[#F4F8F8] text-slate-800 font-['Arial',sans-serif] antialiased select-none overflow-hidden">
      
      {/* ==================== LEFT DARK GREEN SIDEBAR (ADMIN EXCLUSIVE) ==================== */}
      <aside 
        style={{ backgroundColor: '#0A2E35' }}
        className="w-64 xl:w-72 text-white shrink-0 flex flex-col justify-between p-5 select-none h-screen sticky top-0 overflow-y-auto no-scrollbar border-r border-[#0A2E35]"
      >
        <div>
          {/* Brand Logo & Operations Header */}
          <div className="pb-5 border-b border-emerald-800/40">
            {/* Transparent Brand Logo Image */}
            <div className="flex items-center">
              <AdminLogo className="h-9 sm:h-10" />
            </div>

            {/* Platform Admin Tag */}
            <div className="mt-4 flex items-center justify-between">
              <span className="text-[10.5px] font-bold text-emerald-400 tracking-[0.2em] uppercase block">
                PLATFORM ADMIN
              </span>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Admin view
              </span>
            </div>

            {/* Operations Status indicator */}
            <div className="mt-3.5 flex items-center gap-2 text-xs text-emerald-100/90">
              <span className="w-2 h-2 rounded-full bg-[#1F9D74] shrink-0" />
              <span className="font-medium text-[12px] text-emerald-100">Network operations</span>
            </div>
          </div>

          {/* Navigation Items */}
          <nav className="mt-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleNavClick(item.key)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-[13px] font-medium transition cursor-pointer ${
                    isActive
                      ? 'bg-[#14505C] text-white font-semibold shadow-xs'
                      : 'text-emerald-100/80 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className="w-4 h-4 stroke-[2]" />
                    <span>{item.label}</span>
                  </div>
                  {Boolean(item.badge) && item.badge !== '0' && (
                    <span className="bg-white text-slate-900 font-bold text-[11px] px-2 py-0.5 rounded-full">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Bottom Box & Footer */}
        <div className="pt-6 mt-6 border-t border-emerald-800/40 space-y-3.5">
          {/* Thoughtfully Local Box */}
          <div className="bg-[#062027]/90 border border-emerald-900/60 rounded-xl p-3.5">
            <div className="flex items-center gap-1.5 text-white font-bold text-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-400 stroke-[2.2]" />
              <span>Thoughtfully local</span>
            </div>
            <div className="text-[11.5px] text-emerald-100/90 mt-1.5 space-y-0.5 font-normal">
              <p>{networkSettings.studioSpacing}-mile studio spacing</p>
              <p>{networkSettings.membershipFee ? `$${networkSettings.membershipFee} monthly membership` : 'Monthly membership'}</p>
            </div>
          </div>

          {/* Partner support link */}
          <div className="flex items-center justify-between text-xs text-emerald-200/70 pt-1">
            <button
              type="button"
              onClick={() => handleNavClick('activity')}
              className="inline-flex items-center gap-1.5 hover:text-white transition cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Partner support</span>
              <ExternalLink className="w-3 h-3 ml-0.5 opacity-70" />
            </button>

            <button
              type="button"
              onClick={() => setShowLogoutModal(true)}
              title="Sign out"
              className="hover:text-red-400 transition cursor-pointer p-1"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* ==================== RIGHT MAIN DASHBOARD CONTENT ==================== */}
      <div className="flex-1 flex flex-col h-screen overflow-y-auto overflow-x-hidden bg-[#F4F8F8]">
        {/* Top Bar Header */}
        <header className="bg-white border-b border-slate-100 sticky top-0 z-30 shrink-0 px-6 sm:px-10 h-16 flex items-center justify-between">
          {/* Breadcrumb with Back button */}
          <div className="text-xs text-slate-400 font-medium flex items-center gap-2">
            {activeNav !== 'overview' && (
              <button
                type="button"
                onClick={() => handleNavClick('overview')}
                className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-slate-200 bg-white hover:bg-slate-100 hover:border-slate-300 text-slate-600 hover:text-slate-900 mr-2 transition cursor-pointer shadow-2xs group"
                title="Back to Overview"
                aria-label="Back to Overview"
              >
                <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition" />
              </button>
            )}
            <span>Platform console</span>
            <span>/</span>
            <span className="text-slate-700 font-semibold">{currentItem.breadcrumb}</span>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-3">
            {/* Interactive preview pill */}
            <button
              type="button"
              onClick={handleInteractivePreview}
              title="Open the customer website preview in a new tab"
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 cursor-pointer shadow-2xs select-none transition"
            >
              Interactive preview
            </button>

            {/* Bell Notification */}
            <div className="relative" ref={notificationRef}>
              <button
                type="button"
                onClick={() => setNotificationOpen(!notificationOpen)}
                className="relative w-8 h-8 rounded-full border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600 transition cursor-pointer"
                aria-label="Notifications"
                aria-expanded={notificationOpen}
              >
                <Bell className="w-4 h-4" />
                {notificationCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {notificationCount}
                  </span>
                )}
              </button>
              {notificationOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-lg border border-slate-200 p-2 z-30 text-xs">
                  <div className="font-bold text-slate-900 px-2 py-1.5">Notifications</div>
                  {notificationCount === 0 ? (
                    <div className="text-slate-500 px-2 pb-2">No new notifications.</div>
                  ) : (
                    <div className="space-y-1">
                      {awaitingCount > 0 && (
                        <button
                          type="button"
                          onClick={() => { setNotificationOpen(false); handleNavClick('studios'); }}
                          className="w-full text-left px-2 py-2 rounded-lg hover:bg-slate-50 text-slate-700 transition cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900 block">
                            {awaitingCount} studio application{awaitingCount === 1 ? '' : 's'} waiting for review
                          </span>
                          <span className="text-slate-500">Open Studios to review</span>
                        </button>
                      )}
                      {openTicketsCount > 0 && (
                        <button
                          type="button"
                          onClick={() => { setNotificationOpen(false); handleNavClick('activity'); }}
                          className="w-full text-left px-2 py-2 rounded-lg hover:bg-slate-50 text-slate-700 transition cursor-pointer"
                        >
                          <span className="font-semibold text-slate-900 block">
                            {openTicketsCount} open support request{openTicketsCount === 1 ? '' : 's'}
                          </span>
                          <span className="text-slate-500">Open Activity &amp; support</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Vertical divider */}
            <div className="h-6 w-px bg-slate-200 mx-0.5" />

            {/* User Profile Pill */}
            <div className="flex items-center gap-2.5 pl-1">
              <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-100 flex items-center justify-center font-bold text-xs text-blue-900">
                {user?.initials || (user?.name || 'Platform Admin').split(' ').filter(Boolean).map(n=>n[0]).join('').slice(0, 2).toUpperCase() || 'PA'}
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <span className="font-bold text-xs text-slate-900 block">
                  {user?.name || 'Platform Admin'}
                </span>
                <span className="text-[11px] text-slate-500 block truncate max-w-[160px]">
                  Network management
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Dynamic View Content Slot */}
        <main className="flex-1 p-6 sm:p-10 bg-[#F4F8F8]">
          {activeNav === 'overview' && <OverviewView onNavigateTab={handleNavClick} networkSettings={networkSettings} />}
          {activeNav === 'studios' && <StudiosView networkSettings={networkSettings} />}
          {activeNav === 'orders' && <OrdersView networkSettings={networkSettings} />}
          {activeNav === 'territories' && <TerritoriesView networkSettings={networkSettings} />}
          {activeNav === 'subscriptions' && <SubscriptionsView networkSettings={networkSettings} />}
          {activeNav === 'payments' && <PaymentsView />}
          {activeNav === 'customers' && <CustomersView networkSettings={networkSettings} />}
          {activeNav === 'reviews' && <ReviewsView networkSettings={networkSettings} />}
          {activeNav === 'faqs' && <FaqsView networkSettings={networkSettings} />}
          {activeNav === 'activity' && <ActivitySupportView networkSettings={networkSettings} />}
          {activeNav === 'settings' && <NetworkSettingsView networkSettings={networkSettings} />}
          {activeNav === 'about' && <AboutUsView />}
        </main>

        {/* Bottom Footer */}
        <footer className="px-6 sm:px-10 py-4 border-t border-slate-200/60 bg-[#F4F8F8] flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-2 shrink-0">
          <span className="font-medium text-slate-500">
            Alteration Connect
          </span>
          <div className="flex items-center gap-4">
            <span>Made for a better fit.</span>
            <span aria-hidden="true" className="h-4 w-px bg-slate-300" />
            <span className="hover:text-slate-600 transition cursor-pointer">
              Need a hand?
            </span>
          </div>
        </footer>
      </div>

      {/* ==================== MODALS 20 TO 26 ==================== */}

      {/* Screen 20: Active studio details */}
      {activeModal === '20-active' && (
        <StudioReviewModal
          studio={{ name: 'The Modern Hem', status: 'Approved', initials: 'MH', reviewStatus: 'Approved' }}
          onClose={() => setActiveModal(null)}
          onSuspend={() => {
            setActiveModal(null);
            setActiveNav('studios');
          }}
        />
      )}

      {/* Screen 21: Pending studio application */}
      {activeModal === '21-pending' && (
        <StudioReviewModal
          studio={{ 
            name: 'Round Rock Stitch', 
            status: 'In review', 
            initials: 'RS', 
            reviewStatus: 'In review',
            tagline: 'A closer fit for Round Rock.',
            owner: 'Emma Hayes',
            email: 'emma@roundrockstitch.example',
            phone: '(512) 555-0189',
            address: '32 Needle Park',
            city: 'Round Rock',
            state: 'TX',
            zip: '78664',
            specialties: ['Everyday', 'Repairs'],
            about: 'A new neighborhood alteration studio applying to join the network.',
            distanceText: '8.18 miles to Northline Tailoring',
            membershipPaid: false,
            paymentStatus: 'unpaid',
            membership: 'Payment required'
          }}
          onClose={() => setActiveModal(null)}
          onApprove={() => setActiveModal('29-approved')}
          onDecline={() => setActiveModal(null)}
          onGrantWaiver={() => alert("Pilot waiver granted.")}
        />
      )}

      {/* Screen 22: Application with territory conflict */}
      {activeModal === '22-conflict' && (
        <StudioReviewModal
          studio={{ 
            name: 'Congress Clothing Care', 
            status: 'In review', 
            initials: 'CC', 
            hasConflict: true,
            tagline: 'Local care for your wardrobe.',
            owner: 'Noah Ellis',
            email: 'noah@congresscare.example',
            phone: '(512) 555-0193',
            address: '16 Button Street',
            city: 'South Congress',
            state: 'TX',
            zip: '78704',
            specialties: ['Everyday'],
            about: 'A new applicant awaiting vetting and territory review.',
            distanceText: '2.10 miles to The Modern Hem',
            membershipPaid: false,
            paymentStatus: 'unpaid',
            membership: 'Payment required'
          }}
          onClose={() => setActiveModal(null)}
          onApprove={() => setActiveModal('29-approved')}
          onDecline={() => setActiveModal(null)}
          onGrantWaiver={() => alert("Pilot waiver granted.")}
        />
      )}

      {/* Screen 23: Studio membership details */}
      {activeModal === '23-membership' && (
        <StudioMembershipModal
          studio={null}
          onClose={() => setActiveModal(null)}
          onReviewStudio={() => setActiveModal('20-active')}
        />
      )}

      {/* Screen 24: Customer account details */}
      {activeModal === '24-customer' && (
        <CustomerDetailsModal
          customer={{ name: 'Alexandra Morgan', email: 'alexandra@example.com', initials: 'AM', ordersCount: 3, paidValue: '$132', completedCount: 1 }}
          onClose={() => setActiveModal(null)}
          onViewOrder={() => setActiveModal('25-order')}
        />
      )}

      {/* Screen 25: Cross-studio order detail */}
      {activeModal === '25-order' && (
        <OrderDetailModal
          order={{ id: 'AC-1041', title: 'Denim hemming', studio: 'The Modern Hem', amount: '$36', status: 'In progress', completionDate: 'Oct 28, 2026' }}
          onClose={() => setActiveModal(null)}
          onReviewStudio={() => setActiveModal('20-active')}
          onOpenRequestDetails={() => setActiveModal('27-request')}
          onOpenTimeline={() => setActiveModal('28-timeline')}
        />
      )}

      {/* Screen 26: Support ticket detail */}
      {activeModal === '26-support' && (
        <SupportTicketModal
          ticket={(() => {
            const t = liveTickets.find(x => x.status === 'Open') || liveTickets[0];
            if (t) {
              return {
                id: t.id,
                from: t.customerName || 'Customer',
                email: t.customerEmail || 'customer@example.com',
                received: t.createdAt ? new Date(t.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Recent',
                message: t.message || 'Support inquiry',
                status: t.status || 'Open',
                resolution: t.resolution || ''
              };
            }
            return { id: 'TICK-431', from: 'Customer Support', email: 'support@alterationconnect.com', received: 'Recent', message: 'No pending support tickets at this time.', status: 'Open' };
          })()}
          onClose={() => setActiveModal(null)}
          onResolve={async (ticketId, resolutionText) => {
            const t = liveTickets.find(x => x.status === 'Open') || liveTickets[0];
            if (t?.id) {
              try { await adminDataService.resolveTicket(ticketId || t.id, resolutionText); } catch {}
              fetchTickets();
            }
            setActiveModal('31-resolved');
          }}
        />
      )}

      {/* Screen 27: Cross-studio order detail / Request details */}
      {activeModal === '27-request' && (
        <OrderRequestDetailsModal
          order={{ 
            id: 'AC-1041', 

            requestNote: 'Keep the original hem on my straight-leg jeans.',
            measurementNote: 'No measurements shared with this order.',
            service: 'Original denim hem',
            qty: 1,
            amount: '$36',
            total: '$36'
          }}
          onClose={() => setActiveModal(null)}
          onBackToOrder={() => setActiveModal('25-order')}
        />
      )}

      {/* Screen 28: Cross-studio order detail / Order timeline */}
      {activeModal === '28-timeline' && (
        <OrderTimelineModal
          order={{ id: 'AC-1041' }}
          onClose={() => setActiveModal(null)}
          onBackToOrder={() => setActiveModal('25-order')}
        />
      )}

      {/* Screen 29: Studio approved confirmation */}
      {activeModal === '29-approved' && (
          <StudioApprovedScreen
            onClose={() => setActiveModal(null)}
            onViewStudios={() => {
              setActiveModal(null);
              setActiveNav('studios');
            }}
          />
        )}

      {/* Screen 30: Suspend studio confirmation */}
      {activeModal === '30-suspend' && (
        <div className="fixed inset-0 z-50 bg-[#F4F8F8] overflow-y-auto">
          <SuspendStudioModal
            onClose={() => setActiveModal(null)}
            onConfirmSuspension={async () => {
              if (targetSuspendStudioId) {
                try {
                  await adminDataService.updateStudioStatus(targetSuspendStudioId, 'Suspended');
                  window.dispatchEvent(new Event('admin_studios_updated'));
                } catch (err) {
                  console.warn('Failed to suspend studio:', err);
                }
              }
              setActiveModal(null);
              setActiveNav('studios');
            }}
            onKeepActive={() => setActiveModal(null)}
          />
        </div>
      )}

      {/* Screen 31: Support ticket resolved confirmation */}
      {activeModal === '31-resolved' && (
        <div className="fixed inset-0 z-50 bg-[#F4F8F8] overflow-y-auto">
          <SupportTicketResolvedScreen
            onClose={() => setActiveModal(null)}
            onBackToSupport={() => {
              setActiveModal(null);
              setActiveNav('activity');
            }}
          />
        </div>
      )}

      {/* Logout Confirmation Modal */}
      {showLogoutModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl text-center space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <LogOut className="w-6 h-6 stroke-[2.2]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Are you sure you want to log out?
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                You will need to sign in again to access the platform admin console.
              </p>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowLogoutModal(false)}
                className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLogoutModal(false);
                  onSignOut();
                }}
                className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer shadow-xs"
              >
                Log out
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

