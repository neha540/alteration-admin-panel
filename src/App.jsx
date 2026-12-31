import React, { useState, useEffect } from 'react';
import { adminAuthService } from './services/adminAuthService';
import AdminAuthLayout from './components/AdminAuthLayout';
import AdminSignInScreen from './components/AdminSignInScreen';
import AdminTwoFactorScreen from './components/AdminTwoFactorScreen';
import AdminActivateAccountScreen from './components/AdminActivateAccountScreen';
import AdminAccessDeniedScreen from './components/AdminAccessDeniedScreen';
import AdminForgotPasswordScreen from './components/AdminForgotPasswordScreen';
import AdminPasswordResetSentScreen from './components/AdminPasswordResetSentScreen';
import AdminSetNewPasswordScreen from './components/AdminSetNewPasswordScreen';
import AdminPasswordResetCompleteScreen from './components/AdminPasswordResetCompleteScreen';
import AdminSignInErrorScreen from './components/AdminSignInErrorScreen';
import AdminRecoveryCodeScreen from './components/AdminRecoveryCodeScreen';
import AdminDashboard from './components/AdminDashboard';

export default function App() {
  const [currentScreen, setCurrentScreen] = useState(() => {
    const token = typeof adminAuthService !== 'undefined' ? adminAuthService.getToken() : null;
    const admin = typeof adminAuthService !== 'undefined' ? adminAuthService.getCurrentAdmin() : null;
    if (token && admin) return 'dashboard';
    return 'sign-in';
  });
  const [adminUser, setAdminUser] = useState(() => {
    return typeof adminAuthService !== 'undefined' ? adminAuthService.getCurrentAdmin() : null;
  });
  const [authEmail, setAuthEmail] = useState(() => {
    const admin = typeof adminAuthService !== 'undefined' ? adminAuthService.getCurrentAdmin() : null;
    return admin?.email || 'alterationconnect@gmail.com';
  });
  const [serverOtp, setServerOtp] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [twoFactorToken, setTwoFactorToken] = useState('');
  const [dashboardTab, setDashboardTab] = useState('overview');
  const [dashboardModal, setDashboardModal] = useState(null);
  // Restore persistent admin session on mount
  useEffect(() => {
    const admin = adminAuthService.getCurrentAdmin();
    const token = adminAuthService.getToken();
    if (admin && token) {
      setAdminUser(admin);
      setDashboardTab('overview');
      setCurrentScreen('dashboard');
      // Fetch live admin profile from GET /api/admin/auth/me
      adminAuthService.getProfile().then(liveUser => {
        if (liveUser) setAdminUser(liveUser);
      }).catch(() => {});
      // Background silent refresh
      adminAuthService.refreshToken().catch(() => {});
    }
  }, []);


  const handleSignInSubmit = (userData) => {
    setAuthEmail(userData.email);
    setTwoFactorToken(userData.twoFactorToken || '');
    setServerOtp(userData.otp || userData.code || '123456');
    setCurrentScreen('two-factor');
  };

  const handleTwoFactorVerified = (verifiedData) => {
    const user = verifiedData?.user || adminAuthService.getCurrentAdmin() || {
      name: 'Platform Admin',
      email: authEmail,
      role: 'Platform Admin'
    };
    setAdminUser(user);
    setDashboardTab('overview');
    setCurrentScreen('dashboard');
    adminAuthService.getProfile().then(liveUser => {
      if (liveUser) setAdminUser(liveUser);
    }).catch(() => {});
  };

  const handleBack = () => {
    switch (currentScreen) {
      case 'two-factor':
      case 'activate-account':
      case 'access-denied':
      case 'forgot-password':
      case 'password-reset-complete':
      case 'sign-in-error':
        setCurrentScreen('sign-in');
        break;
      case 'recovery-code':
        setCurrentScreen('two-factor');
        break;
      case 'password-reset-sent':
        setCurrentScreen('forgot-password');
        break;
      case 'create-new-password':
        setCurrentScreen('password-reset-sent');
        break;
      case 'sign-in':
      default:
        window.history.back?.();
        break;
    }
  };

  const handleNavigateScreen = (key) => {
    if (key.startsWith('modal-')) {
      const modalKey = key.replace('modal-', '');
      setDashboardModal(modalKey);
      setCurrentScreen('dashboard');
    } else if (key.startsWith('dash-')) {
      const tab = key.replace('dash-', '');
      setDashboardTab(tab);
      setDashboardModal(null);
      setCurrentScreen('dashboard');
    } else if (key === 'dashboard') {
      setDashboardTab('overview');
      setDashboardModal(null);
      setCurrentScreen('dashboard');
    } else {
      setCurrentScreen(key);
    }
  };

  // If viewing Product Screens (Dashboard Console)
  if (currentScreen === 'dashboard') {
    return (
      <AdminDashboard 
        user={adminUser} 
        initialTab={dashboardTab}
        initialModal={dashboardModal}
        onSignOut={() => {
          adminAuthService.logout();
          setAdminUser(null);
          setCurrentScreen('sign-in');
        }}
        onBackToAuth={() => setCurrentScreen('sign-in')}
      />
    );
  }

  return (
    <AdminAuthLayout 
      onBack={currentScreen === 'sign-in' ? null : handleBack}
      showBackButton={currentScreen !== 'sign-in' && currentScreen !== 'sign-in-error'}
      backText="Back"
    >
      {/* 01 · Access / Sign in */}
      {currentScreen === 'sign-in' && (
        <AdminSignInScreen
          initialEmail={authEmail}
          onRequireTwoFactor={handleSignInSubmit}
          onSignIn={handleSignInSubmit}
          onForgotPassword={() => setCurrentScreen('forgot-password')}
          onActivateAccount={() => setCurrentScreen('activate-account')}
          onAccessDenied={(email) => {
            setAuthEmail(email);
            setCurrentScreen('access-denied');
          }}
        />
      )}

      {/* 02 · Access / Two-factor verification */}
      {currentScreen === 'two-factor' && (
        <AdminTwoFactorScreen
          email={authEmail}
          twoFactorToken={twoFactorToken}
          serverOtp={serverOtp}
          onVerify={handleTwoFactorVerified}
          onUseDifferentEmail={() => setCurrentScreen('sign-in')}
          onUseRecoveryCode={() => setCurrentScreen('recovery-code')}
        />
      )}

      {/* 03 · Access / Accept admin invitation */}
      {currentScreen === 'activate-account' && (
        <AdminActivateAccountScreen
          onBackToSignIn={() => setCurrentScreen('sign-in')}
          onActivated={(userData) => {
            setAuthEmail(userData.email);
            setServerOtp(userData.otp || userData.code || '123456');
            setCurrentScreen('two-factor');
          }}
        />
      )}

      {/* 04 · Access / Access denied */}
      {currentScreen === 'access-denied' && (
        <AdminAccessDeniedScreen
          userEmail={authEmail}
          onReturnToSignIn={() => setCurrentScreen('sign-in')}
        />
      )}

      {/* 05 · Access / Forgot password */}
      {currentScreen === 'forgot-password' && (
        <AdminForgotPasswordScreen
          onBackToSignIn={() => setCurrentScreen('sign-in')}
          onSendResetLink={(email, resData) => {
            setAuthEmail(email);
            setServerOtp(resData?.otp || resData?.code || '123456');
            setCurrentScreen('password-reset-sent');
          }}
        />
      )}

      {/* 06 · Access / Password reset email sent */}
      {currentScreen === 'password-reset-sent' && (
        <AdminPasswordResetSentScreen
          email={authEmail}
          serverOtp={serverOtp}
          onContinueToReset={(data) => {
            if (data?.email) setAuthEmail(data.email);
            if (data?.code) setResetCode(data.code);
            setCurrentScreen('create-new-password');
          }}
          onResendLink={async () => {
            const res = await adminAuthService.forgotPassword(authEmail);
            setServerOtp(res?.otp || res?.code || '123456');
          }}
        />
      )}

      {/* 07 · Access / Create new password */}
      {currentScreen === 'create-new-password' && (
        <AdminSetNewPasswordScreen
          email={authEmail}
          resetCode={resetCode}
          onPasswordUpdated={() => setCurrentScreen('password-reset-complete')}
          onBackToSignIn={() => setCurrentScreen('forgot-password')}
        />
      )}

      {/* 08 · Access / Password reset complete */}
      {currentScreen === 'password-reset-complete' && (
        <AdminPasswordResetCompleteScreen
          onReturnToSignIn={() => setCurrentScreen('sign-in')}
        />
      )}

      {/* 09 · Access / Sign-in error */}
      {currentScreen === 'sign-in-error' && (
        <AdminSignInErrorScreen
          initialEmail={authEmail}
          onSignIn={handleSignInSubmit}
          onForgotPassword={() => setCurrentScreen('forgot-password')}
          onActivateAccount={() => setCurrentScreen('activate-account')}
        />
      )}

      {/* 10 · Access / Recovery code */}
      {currentScreen === 'recovery-code' && (
        <AdminRecoveryCodeScreen
          onVerify={handleTwoFactorVerified}
          onUseAuthenticator={() => setCurrentScreen('two-factor')}
        />
      )}
    </AdminAuthLayout>
  );
}
