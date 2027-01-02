/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { hasActiveBackLayers } from './hooks/useBackNavigation';
import { BrandLogo } from './components/BrandLogo';
import { NetworkStatusBanner } from './components/NetworkStatusBanner';
import { PopupAnnouncementModal } from './components/PopupAnnouncementModal';
import { PwaUpdateBanner } from './components/PwaUpdateBanner';
import { SplashScreen } from './components/SplashScreen';
import { applyAudioSettings, initSoundUnlockListeners } from './lib/soundEffects';
import { getSupabaseClient } from './lib/supabase/client';
import { AdminDashboard } from './pages/AdminDashboard';
import { LoginPage } from './pages/LoginPage';
import { MemberDashboard } from './pages/MemberDashboard';
import { RegisterPage } from './pages/RegisterPage';
import {
  loadCurrentSessionProfile,
  resolveDashboardRouteForRole,
  signOutSession,
} from './services/authService';
import { fetchAppAudioSettings } from './services/memberService';
import { type AppRoute, type UserProfile } from './types/domain';

const VALID_ROUTES = new Set<AppRoute>(['/login', '/register', '/member', '/admin']);
const SPLASH_SESSION_KEY = 'pdd_splash_seen';
export const REFERRAL_SESSION_KEY = 'pdd_pending_ref_code';

function captureReferralCodeFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('ref')?.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (raw && raw.length >= 3 && raw.length <= 32) {
      window.sessionStorage.setItem(REFERRAL_SESSION_KEY, raw);
      return raw;
    }
  } catch {
    // Ignore URL/storage restrictions
  }
  return null;
}

function normalizeRoute(pathname: string): AppRoute {
  const cleaned = pathname.replace(/\/+$/, '') || '/login';
  if (VALID_ROUTES.has(cleaned as AppRoute)) {
    return cleaned as AppRoute;
  }
  return '/login';
}

function hasSeenSplash(): boolean {
  try {
    return window.sessionStorage.getItem(SPLASH_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => {
    const refCode = captureReferralCodeFromUrl();
    if (refCode) {
      return '/register';
    }
    return normalizeRoute(window.location.pathname);
  });
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [showSplash, setShowSplash] = useState<boolean>(() => !hasSeenSplash());
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const profileRef = useRef<UserProfile | null>(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const replaceRoute = useCallback((nextRoute: AppRoute) => {
    if (window.location.pathname !== nextRoute) {
      try {
        window.history.replaceState({}, '', nextRoute);
      } catch {
        // Ignore history restriction in sandboxed WebViews
      }
    }
    setRoute(nextRoute);
    try {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      // Ignore scroll error in restricted WebViews
    }
  }, []);

  const navigate = useCallback((nextRoute: AppRoute) => {
    if (window.location.pathname !== nextRoute) {
      try {
        window.history.pushState({}, '', nextRoute);
      } catch {
        // Ignore history restriction in sandboxed WebViews
      }
    }
    setRoute(nextRoute);
    try {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      // Ignore scroll error in restricted WebViews
    }
  }, []);

  // Unlock Web Audio API & hydrate Admin-configured background music on boot
  useEffect(() => {
    const cleanup = initSoundUnlockListeners();
    let active = true;
    void fetchAppAudioSettings().then((res) => {
      if (!active || !res.data) return;
      applyAudioSettings(res.data);
    });
    return () => {
      active = false;
      cleanup();
    };
  }, []);

  const handleSplashComplete = useCallback(() => {
    try {
      window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }
    setShowSplash(false);
  }, []);

  // Keep signed-in users on their verified dashboard when pressing Back
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      // Ignore popstate events managed by the overlay/modal back stack
      if (
        hasActiveBackLayers() ||
        (event.state &&
          typeof event.state === 'object' &&
          ((event.state as { pddBackGuard?: unknown }).pddBackGuard === true ||
            typeof (event.state as { pddLayerId?: unknown }).pddLayerId === 'string'))
      ) {
        return;
      }
      const next = normalizeRoute(window.location.pathname);
      const activeProfile = profileRef.current;
      if (activeProfile && activeProfile.status === 'active') {
        const home = resolveDashboardRouteForRole(activeProfile.role);
        if (next === '/login' || next === '/register' || next !== home) {
          replaceRoute(home);
          return;
        }
      }
      setRoute(next);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [replaceRoute]);

  // Hydrate active Supabase session & server-verified role on boot and resume
  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      const { profile: verified, errorMessage } = await loadCurrentSessionProfile();
      if (!active) return;

      if (verified && verified.status === 'active') {
        profileRef.current = verified;
        setProfile(verified);
        const dest = resolveDashboardRouteForRole(verified.role);
        replaceRoute(dest);
      } else {
        profileRef.current = null;
        setProfile(null);
        if (errorMessage) setAuthNotice(errorMessage);
      }
      setBooting(false);
    };

    void hydrate();

    const supabase = getSupabaseClient();
    const subscription = supabase?.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        profileRef.current = null;
        setProfile(null);
        replaceRoute('/login');
      } else if (
        (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') &&
        session?.user &&
        !profileRef.current
      ) {
        void hydrate();
      }
    }).data.subscription;

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [replaceRoute]);

  const handleAuthSuccess = useCallback(
    (verifiedProfile: UserProfile, destination: AppRoute) => {
      setAuthNotice(null);
      profileRef.current = verifiedProfile;
      setProfile(verifiedProfile);
      // Replace /login or /register in history so Back never flashes Sign In
      replaceRoute(destination);
    },
    [replaceRoute],
  );

  const handleLogout = useCallback(async () => {
    await signOutSession();
    profileRef.current = null;
    setProfile(null);
    setAuthNotice(null);
    replaceRoute('/login');
  }, [replaceRoute]);

  const renderMainContent = () => {
    if (booting) {
      return (
        <div className="min-h-screen min-h-[100dvh] flex flex-col items-center justify-center auth-crimson-bg px-4 text-white">
          <BrandLogo tone="light" size="lg" />
          <p className="mt-4 text-[13px] text-[#F2D58A]">Verifying account session…</p>
        </div>
      );
    }

    // Always keep signed-in active sessions on their verified dashboard (never flash Sign In)
    if (profile && profile.status === 'active') {
      if (profile.role === 'admin') {
        return (
          <AdminDashboard
            profile={profile}
            onProfileChange={setProfile}
            onNavigate={navigate}
            onLogout={handleLogout}
          />
        );
      }
      return (
        <MemberDashboard
          profile={profile}
          onProfileChange={setProfile}
          onLogout={handleLogout}
        />
      );
    }

    if (route === '/admin') {
      return (
        <LoginPage
          onNavigate={navigate}
          onAuthSuccess={handleAuthSuccess}
          externalMessage={
            authNotice || 'Sign in with a verified Admin account to access the Admin Console.'
          }
        />
      );
    }

    if (route === '/register') {
      return <RegisterPage onNavigate={navigate} onAuthSuccess={handleAuthSuccess} />;
    }

    return (
      <LoginPage
        onNavigate={navigate}
        onAuthSuccess={handleAuthSuccess}
        externalMessage={authNotice}
      />
    );
  };

  return (
    <div className="min-h-dvh w-full bg-gradient-to-br from-[#5B0613] via-[#750919] to-[#8B0D1E] flex justify-center">
      <div className="w-full max-w-[430px] mx-auto min-h-dvh relative overflow-x-clip shadow-[0_0_50px_rgba(32,2,7,0.6)] app-canvas-texture flex flex-col">
        <NetworkStatusBanner />
        <PwaUpdateBanner />
        {renderMainContent()}
        <PopupAnnouncementModal ready={!showSplash && !booting} />
        {showSplash ? <SplashScreen onComplete={handleSplashComplete} durationMs={5000} /> : null}
      </div>
    </div>
  );
}
