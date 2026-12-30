import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Download, Eye, EyeOff } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { StatusNotice } from '../components/StatusNotice';
import {
  CustomerServiceWidget,
  type CustomerServiceTrigger,
} from '../components/member/CustomerServiceWidget';
import { getSupabaseConfig } from '../lib/supabase/config';
import { signInWithCredentials } from '../services/authService';
import { type AppRoute, type UserProfile } from '../types/domain';

interface LoginPageProps {
  onNavigate: (route: AppRoute) => void;
  onAuthSuccess: (profile: UserProfile, destination: AppRoute) => void;
  externalMessage?: string | null;
}

const FORGOT_PASSWORD_MESSAGE = 'Nakalimot ko sa akong password sa akong mobile number.';
const ANDROID_APK_URL =
  'https://github.com/jamesmellibo12-arch/PinduoduoPHPisoDeals/releases/download/v1.0.0/com.app.apinduoduopisodeals-1.0.0-1.apk';

function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  const androidAppReferrer =
    typeof document !== 'undefined' && document.referrer.startsWith('android-app://');
  return Boolean(mediaStandalone || iosStandalone || androidAppReferrer);
}

export function LoginPage({ onNavigate, onAuthSuccess, externalMessage }: LoginPageProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [chatTrigger, setChatTrigger] = useState<CustomerServiceTrigger | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => isStandaloneDisplayMode());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(display-mode: standalone)');
    const handleChange = () => setIsStandalone(isStandaloneDisplayMode());
    handleChange();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    return undefined;
  }, []);

  const supabaseConfig = getSupabaseConfig();

  const handleForgotPassword = () => {
    setChatTrigger({
      id: Date.now(),
      message: FORGOT_PASSWORD_MESSAGE,
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!identifier.trim()) {
      setErrorMessage('Enter your registered mobile number.');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Enter your account password (minimum 6 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const result = await signInWithCredentials({
        identifier: identifier.trim(),
        password,
      });

      if (result.status === 'success' && result.data) {
        onAuthSuccess(result.data.profile, result.data.destination);
        return;
      }

      setErrorMessage(result.message ?? 'Unable to sign in. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <AuthShell
        activeRoute="/login"
        onNavigate={onNavigate}
        title="Sign in to your account"
        subtitle="Welcome back! Sign in with your registered mobile number to check in daily and redeem rewards."
        afterCard={
          !isStandalone ? (
            <div className="flex flex-col items-center gap-1.5 px-1">
              <a
                href={ANDROID_APK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="press-tactile flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#E6C782] bg-[#5E0613]/75 px-4 text-[13px] font-semibold text-[#FFF5E4] shadow-[0_8px_20px_-10px_rgba(0,0,0,0.5)] backdrop-blur-sm transition-colors hover:bg-[#7A0918]/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFE59B]"
              >
                <Download className="h-4 w-4 shrink-0 text-[#FFE59B]" aria-hidden="true" />
                <span>Download Android App (.apk)</span>
              </a>
              <p className="text-center text-[11px] text-[#FFF5E4]/80">
                Android only • Live auto-updating app
              </p>
            </div>
          ) : null
        }
      >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {!supabaseConfig.isConfigured ? (
          <StatusNotice
            tone="warning"
            title="Supabase environment not detected"
            message={
              supabaseConfig.configurationError ??
              'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment Secrets to enable live login.'
            }
          />
        ) : null}

        {externalMessage ? <StatusNotice tone="warning" message={externalMessage} /> : null}

        <div>
          <label
            htmlFor="login-identifier"
            className="mb-1.5 block text-[13px] font-medium text-[#1A1615]"
          >
            Mobile number
          </label>
          <input
            id="login-identifier"
            name="identifier"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            autoCapitalize="none"
            autoCorrect="off"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="0917 123 4567"
            className="h-12 w-full rounded-xl border border-[#DDD6D2] bg-white px-4 text-[15px] text-[#1A1615] tabular-nums placeholder:text-[#9A908C] transition-colors focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="login-password" className="text-[13px] font-medium text-[#1A1615]">
              Password
            </label>
            <button
              type="button"
              onClick={handleForgotPassword}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#B8142C] hover:underline cursor-pointer"
            >
              <span>Forgot password?</span>
            </button>
          </div>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="h-12 w-full rounded-xl border border-[#DDD6D2] bg-white pl-4 pr-12 text-[15px] text-[#1A1615] placeholder:text-[#9A908C] transition-colors focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded-lg text-[#5E5552] hover:bg-[#F5F1EE] hover:text-[#1A1615] transition-colors cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {errorMessage ? <StatusNotice tone="warning" message={errorMessage} /> : null}

        <button
          type="submit"
          disabled={submitting}
          className="btn-shimmer-gold press-tactile mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[15px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(153,15,35,0.65)] transition-colors duration-150 hover:brightness-105 disabled:opacity-60 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8142C] focus-visible:ring-offset-2"
        >
          <span>{submitting ? 'Signing in…' : 'Sign In'}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="pt-3 text-center text-[13px] text-[#5E5552]">
          New to PINDUODUO PH?{' '}
          <button
            type="button"
            onClick={() => onNavigate('/register')}
            className="font-semibold text-[#B8142C] underline-offset-4 hover:underline cursor-pointer"
          >
            Register as a Member
          </button>
        </div>

        <p className="border-t border-[#E9E4E1] pt-4 text-[12px] leading-relaxed text-[#827874]">
          Security note: Account roles are strictly verified server-side from your Supabase profile
          after login. Typing a phone number alone never grants Admin access.
        </p>
      </form>
      </AuthShell>

      <CustomerServiceWidget variant="auth" triggerRequest={chatTrigger} />
    </>
  );
}
