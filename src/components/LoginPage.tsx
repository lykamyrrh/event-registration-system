import React, { useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  User
} from 'lucide-react';

import { AuthUser, loginWithCredentials } from '../lib/auth';

interface LoginPageProps {
  onAuthenticated: (user: AuthUser) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onAuthenticated
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError('');

    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }

    setIsSubmitting(true);

    // Small timeout for smooth UI feedback
    setTimeout(() => {
      const { user, error: loginError } = loginWithCredentials(
        username,
        password
      );

      setIsSubmitting(false);

      if (loginError || !user) {
        setError(loginError || 'Invalid credentials.');
        return;
      }

      onAuthenticated(user);
    }, 300);
  };

  return (
    <div className="min-h-screen min-h-dvh bg-slate-950 flex items-center justify-center px-4 py-10 font-sans animate-fadeIn">
      <div className="w-full max-w-md">
        
        {/* Branding */}
        <div className="text-center mb-8">
          <div className="mx-auto h-16 w-16 rounded-2xl bg-amber-500 flex items-center justify-center shadow-lg shadow-amber-500/20 mb-5">
            <ShieldCheck className="w-8 h-8 text-slate-950" />
          </div>
          <h1 className="text-3xl font-display font-bold text-white">
            MYRRH Registry
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Secure Authorized Access
          </p>
        </div>

        {/* Login Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden">
          <form onSubmit={handleLogin} className="p-7 sm:p-8">
            
            <div className="mb-7">
              <div className="flex items-center gap-2 mb-2">
                <LockKeyhole className="w-5 h-5 text-amber-500" />
                <h2 className="text-xl font-bold text-white">
                  Staff Sign In
                </h2>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed">
                Enter your assigned username and password to access the registry dashboard.
              </p>
            </div>

            {/* Username */}
            <label
              htmlFor="username"
              className="block mb-2 text-xs font-bold uppercase tracking-wider text-slate-400"
            >
              Username
            </label>
            <div className="relative mb-5">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                id="username"
                type="text"
                value={username}
                autoComplete="username"
                autoFocus
                disabled={isSubmitting}
                placeholder="e.g. joshua, kaye, joy"
                onChange={e => {
                  setUsername(e.target.value);
                  setError('');
                }}
                className="w-full pl-11 pr-4 py-3.5 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-600 outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 disabled:opacity-60"
              />
            </div>

            {/* Password */}
            <label
              htmlFor="password"
              className="block mb-2 text-xs font-bold uppercase tracking-wider text-slate-400"
            >
              Password
            </label>
            <div className="relative">
              <LockKeyhole className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                autoComplete="current-password"
                disabled={isSubmitting}
                placeholder="••••••••"
                onChange={e => {
                  setPassword(e.target.value);
                  setError('');
                }}
                className="w-full pl-11 pr-11 py-3.5 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-600 outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 disabled:opacity-60"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword(prev => !prev)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* Error */}
            {error && (
              <div className="mt-5 p-3.5 rounded-xl border border-red-900/50 bg-red-950/30 text-sm text-red-400">
                {error}
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={isSubmitting || !username.trim() || !password}
              className="mt-6 w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 disabled:cursor-not-allowed text-slate-950 font-bold transition"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                <>
                  Sign In
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Security Footer */}
          <div className="px-7 sm:px-8 py-4 bg-slate-950 border-t border-slate-800">
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 mt-0.5 text-amber-500 shrink-0" />
              <p className="text-[11px] leading-relaxed text-slate-500">
                Protected administrator area. Access is restricted based on your assigned role.
              </p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

export default LoginPage;
