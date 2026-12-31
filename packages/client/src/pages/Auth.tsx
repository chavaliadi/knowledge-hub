import React, { useState } from 'react';
import { BookOpen, AlertCircle, CheckCircle2, Lock, Mail, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../lib/supabase.ts';

export default function Auth() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');

    if (!email.trim() || password.length === 0) {
      setError('Please fill in all fields.');
      return;
    }

    setLoading(true);
    try {
      if (isLogin) {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          throw signInError;
        }
      } else {
        const { error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpError) {
          throw signUpError;
        }
        setSuccessMessage('Account created. Check your email if verification is enabled.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error && err.message ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface text-accent-text">
            <BookOpen size={20} strokeWidth={1.5} />
          </div>
          <h1 className="text-2xl font-medium tracking-tight text-ink">KnowledgeHub</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Personal notes, bookmarks, snippets and references
          </p>
        </div>

        <div className="panel p-6">
          <div role="tablist" aria-label="Authentication mode" className="mb-6 flex border-b border-line">
            <button
              type="button"
              role="tab"
              aria-selected={isLogin}
              onClick={() => { setIsLogin(true); setError(''); setSuccessMessage(''); }}
              className={`flex-1 min-h-[40px] border-b-2 pb-2 text-sm font-medium transition-colors duration-150 ease-ui ${
                isLogin
                  ? 'border-accent-text text-ink'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!isLogin}
              onClick={() => { setIsLogin(false); setError(''); setSuccessMessage(''); }}
              className={`flex-1 min-h-[40px] border-b-2 pb-2 text-sm font-medium transition-colors duration-150 ease-ui ${
                !isLogin
                  ? 'border-accent-text text-ink'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger">
                <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {successMessage && (
              <div role="status" className="flex items-start gap-2 rounded-lg border border-success/30 bg-success-soft p-3 text-xs text-success">
                <CheckCircle2 size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-ink-secondary">
                Email address
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
                  <Mail size={16} strokeWidth={1.5} />
                </span>
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  placeholder="name@domain.com"
                  className="input-control min-h-[40px] pl-9"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-ink-secondary">
                Password
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-ink-muted">
                  <Lock size={16} strokeWidth={1.5} />
                </span>
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                  placeholder="Enter password"
                  className="input-control min-h-[40px] pl-9 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-ink-muted transition-colors duration-150 ease-ui hover:text-ink"
                >
                  {showPassword ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary min-h-[40px] w-full"
            >
              {loading ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-accent-ink border-t-transparent" />
              ) : (
                <span>{isLogin ? 'Sign in' : 'Create account'}</span>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-xs leading-relaxed text-ink-muted">
            Your entries stay private in your Supabase database.
          </p>
        </div>
      </div>
    </div>
  );
}
