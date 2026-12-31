import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { StatusNotice } from '../components/StatusNotice';
import { normalizePhilippinePhone } from '../config/phoneAuth';
import { getSupabaseConfig } from '../lib/supabase/config';
import { registerMemberAccount } from '../services/authService';
import {
  registerReferralInvite,
  syncProfileLastDeviceId,
} from '../services/memberService';
import { getOrCreateDeviceId } from '../utils/deviceId';
import { WELCOME_VOUCHER_POPUP_KEY } from '../components/member/WelcomeVoucherCard';
import { type AppRoute, type UserProfile } from '../types/domain';

const REFERRAL_SESSION_KEY = 'pdd_pending_ref_code';

function loadInitialReferralCode(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('ref')?.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (fromUrl) {
      window.sessionStorage.setItem(REFERRAL_SESSION_KEY, fromUrl);
      return fromUrl;
    }
    return window.sessionStorage.getItem(REFERRAL_SESSION_KEY)?.trim().toUpperCase() ?? '';
  } catch {
    return '';
  }
}

interface RegisterPageProps {
  onNavigate: (route: AppRoute) => void;
  onAuthSuccess: (profile: UserProfile, destination: AppRoute) => void;
}

export function RegisterPage({ onNavigate, onAuthSuccess }: RegisterPageProps) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState<string>(() => loadInitialReferralCode());
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const supabaseConfig = getSupabaseConfig();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (firstName.trim().length < 2) {
      setErrorMessage('Enter your first name.');
      return;
    }

    if (lastName.trim().length < 1) {
      setErrorMessage('Enter your last name.');
      return;
    }

    if (!normalizePhilippinePhone(phoneNumber)) {
      setErrorMessage('Enter a valid Philippine mobile number (e.g. 0917 123 4567).');
      return;
    }

    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    if (!acceptedTerms) {
      setErrorMessage('Accept the membership terms before continuing.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await registerMemberAccount({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phoneNumber: phoneNumber.trim(),
        password,
        acceptedTerms,
        referralCode: referralCode.trim().toUpperCase() || undefined,
      });

      if (result.status !== 'success') {
        setErrorMessage(result.message ?? 'Could not create your Member account.');
        return;
      }

      if (result.data?.profile) {
        const deviceId = getOrCreateDeviceId();
        void syncProfileLastDeviceId(result.data.profile.id, deviceId);
        const cleanedRef = referralCode.trim().toUpperCase();
        if (cleanedRef) {
          try {
            await registerReferralInvite(cleanedRef, deviceId);
          } catch {
            // Do not block signup if referral RPC isn't enabled yet
          }
          try {
            window.sessionStorage.removeItem(REFERRAL_SESSION_KEY);
          } catch {
            // Ignore storage restrictions
          }
        }
        try {
          window.sessionStorage.setItem(WELCOME_VOUCHER_POPUP_KEY, '1');
        } catch {
          // Ignore storage restrictions
        }
        onAuthSuccess(result.data.profile, '/member');
        return;
      }

      setSuccessMessage(
        result.message ?? 'Account created! You can now return to Sign In.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      activeRoute="/register"
      onNavigate={onNavigate}
      onBack={() => onNavigate('/login')}
      backLabel="Back"
      title="Member registration"
      subtitle="Register with your mobile number and password. Public sign-ups always start as Member accounts."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {!supabaseConfig.isConfigured ? (
          <StatusNotice
            tone="warning"
            title="Supabase environment not detected"
            message={
              supabaseConfig.configurationError ??
              'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment Secrets to enable live registration.'
            }
          />
        ) : null}

        <div className="grid grid-cols-1 gap-4">
          <div>
            <label
              htmlFor="reg-firstname"
              className="mb-1.5 block text-[13px] font-medium text-[#1A1615]"
            >
              First name
            </label>
            <input
              id="reg-firstname"
              name="firstName"
              type="text"
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Juan"
              className="h-12 w-full rounded-xl border border-[#DDD6D2] bg-white px-4 text-[15px] text-[#1A1615] placeholder:text-[#9A908C] transition-colors focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
            />
          </div>

          <div>
            <label
              htmlFor="reg-lastname"
              className="mb-1.5 block text-[13px] font-medium text-[#1A1615]"
            >
              Last name
            </label>
            <input
              id="reg-lastname"
              name="lastName"
              type="text"
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Dela Cruz"
              className="h-12 w-full rounded-xl border border-[#DDD6D2] bg-white px-4 text-[15px] text-[#1A1615] placeholder:text-[#9A908C] transition-colors focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="reg-mobile"
            className="mb-1.5 block text-[13px] font-medium text-[#1A1615]"
          >
            Philippine mobile number
          </label>
          <input
            id="reg-mobile"
            name="phoneNumber"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="0917 123 4567"
            className="h-12 w-full rounded-xl border border-[#DDD6D2] bg-white px-4 text-[15px] text-[#1A1615] placeholder:text-[#9A908C] tabular-nums transition-colors focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
          <p className="mt-1 text-[12px] text-[#827874]">
            Normalized automatically to +63 format for login and duplicate protection.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4">
          <div>
            <label
              htmlFor="reg-password"
              className="mb-1.5 block text-[13px] font-medium text-[#1A1615]"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="reg-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 8 characters"
                className="h-12 w-full rounded-xl border border-[#DDD6D2] bg-white pl-4 pr-11 text-[15px] text-[#1A1615] placeholder:text-[#9A908C] transition-colors focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded-lg text-[#5E5552] hover:bg-[#F5F1EE] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-confirm"
              className="mb-1.5 block text-[13px] font-medium text-[#1A1615]"
            >
              Confirm password
            </label>
            <input
              id="reg-confirm"
              name="confirmPassword"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="h-12 w-full rounded-xl border border-[#DDD6D2] bg-white px-4 text-[15px] text-[#1A1615] placeholder:text-[#9A908C] transition-colors focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="reg-referral"
            className="mb-1.5 block text-[13px] font-medium text-[#1A1615]"
          >
            Referral / Invite Code <span className="font-normal text-[#827874]">(optional)</span>
          </label>
          <input
            id="reg-referral"
            name="referralCode"
            type="text"
            value={referralCode}
            onChange={(e) => setReferralCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
            placeholder="e.g. PDD8K2M"
            maxLength={32}
            className="h-12 w-full rounded-xl border border-[#DDD6D2] bg-white px-4 font-mono text-[14px] uppercase tracking-wider text-[#1A1615] placeholder:text-[#9A908C] placeholder:font-sans placeholder:normal-case placeholder:tracking-normal transition-colors focus:border-[#B8142C] focus:outline-none focus:ring-2 focus:ring-[#B8142C]/15"
          />
          {referralCode ? (
            <p className="mt-1 text-[11px] font-medium text-[#0F7B55]">
              Invite code applied! It will be submitted for Seller review right after signup.
            </p>
          ) : null}
        </div>

        <label className="flex cursor-pointer items-start gap-3 pt-1 text-[13px] leading-snug text-[#5E5552]">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#CFC7C2] text-[#B8142C] accent-[#B8142C] focus:ring-[#B8142C]"
          />
          <span>
            I agree to the program terms. New registrations receive the{' '}
            <strong className="font-semibold text-[#1A1615]">Member</strong> role automatically.
          </span>
        </label>

        {errorMessage ? <StatusNotice tone="warning" message={errorMessage} /> : null}
        {successMessage ? <StatusNotice title="Almost ready" message={successMessage} /> : null}

        <button
          type="submit"
          disabled={submitting}
          className="btn-shimmer-gold press-tactile mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#C71A34] to-[#990F23] px-5 text-[15px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(153,15,35,0.65)] transition-colors duration-150 hover:brightness-105 disabled:opacity-60 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B8142C] focus-visible:ring-offset-2"
        >
          <span>{submitting ? 'Creating account…' : 'Create Member Account'}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="pt-2 text-center text-[13px] text-[#5E5552]">
          Already have an account?{' '}
          <button
            type="button"
            onClick={() => onNavigate('/login')}
            className="font-semibold text-[#B8142C] underline-offset-4 hover:underline cursor-pointer"
          >
            Sign in
          </button>
        </div>
      </form>
    </AuthShell>
  );
}
