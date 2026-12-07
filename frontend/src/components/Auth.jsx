
import React, { useState } from 'react';
import {
  ShieldCheck,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowRight,
  LoaderCircle
} from 'lucide-react';

import { supabase } from '../lib/supabase';

export default function Auth({
  initialMode = "login",
  onBack
}) {
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const isLogin = mode === 'login';

  function switchMode() {
    setMode(isLogin ? 'register' : 'login');
    setError('');
    setMessage('');
    setPassword('');
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setError('');
    setMessage('');
    setLoading(true);

    try {
      if (isLogin) {
        const { error } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password
          });

        if (error) throw error;

      } else {
        const { data, error } =
          await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
              emailRedirectTo: window.location.origin
            }
          });

        if (error) throw error;

        if (!data.session) {
          setMessage(
            'Check your email to confirm your account.'
          );
        }
      }
    } catch (err) {
      setError(
        err.message || 'Authentication failed.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">

        {onBack && (
          <button
            type="button"
            disabled={loading}
            onClick={onBack}
            style={{
              background: "transparent",
              border: "1px solid #555",
              color: "inherit",
              borderRadius: "24px",
              padding: "9px 15px",
              marginBottom: "20px",
              cursor: "pointer"
            }}
          >
            ← Back to Verity
          </button>
        )}

        <div className="auth-logo">
          <ShieldCheck size={36} />
        </div>

        <span className="auth-eyebrow">
          EVIDENCE-FIRST INTELLIGENCE
        </span>

        <h1>
          Verity<span>.</span>
        </h1>

        <h2>
          {isLogin
            ? 'Welcome back'
            : 'Create your account'}
        </h2>

        <p className="auth-description">
          {isLogin
            ? 'Sign in to your intelligence workspace.'
            : 'Start exploring the evidence behind information.'}
        </p>

        <form
          className="auth-form"
          onSubmit={handleSubmit}
        >

          <label htmlFor="auth-email">
            Email address
          </label>

          <div className="auth-input">
            <Mail size={19} />

            <input
              id="auth-email"
              type="email"
              placeholder="Enter your email"
              autoComplete="email"
              required
              value={email}
              onChange={event =>
                setEmail(event.target.value)
              }
            />
          </div>

          <label htmlFor="auth-password">
            Password
          </label>

          <div className="auth-input">
            <LockKeyhole size={19} />

            <input
              id="auth-password"
              type={
                showPassword ? 'text' : 'password'
              }
              placeholder="Enter your password"
              autoComplete={
                isLogin
                  ? 'current-password'
                  : 'new-password'
              }
              minLength={isLogin ? undefined : 8}
              required
              value={password}
              onChange={event =>
                setPassword(event.target.value)
              }
            />

            <button
              type="button"
              className="password-toggle"
              aria-label={
                showPassword
                  ? 'Hide password'
                  : 'Show password'
              }
              onClick={() =>
                setShowPassword(!showPassword)
              }
            >
              {showPassword
                ? <EyeOff size={18} />
                : <Eye size={18} />}
            </button>
          </div>

          {!isLogin && (
            <p className="password-hint">
              Use at least 8 characters.
            </p>
          )}

          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}

          {message && (
            <div className="auth-success" role="status">
              {message}
            </div>
          )}

          <button
            className="auth-submit"
            type="submit"
            disabled={loading}
          >
            {loading ? (
              <>
                <LoaderCircle
                  size={19}
                  className="auth-spinner"
                />
                Processing...
              </>
            ) : (
              <>
                {isLogin
                  ? 'Sign in'
                  : 'Create account'}
                <ArrowRight size={19} />
              </>
            )}
          </button>

        </form>

        <div className="auth-switch">
          <span>
            {isLogin
              ? "Don't have an account?"
              : 'Already have an account?'}
          </span>

          <button
            type="button"
            disabled={loading}
            onClick={switchMode}
          >
            {isLogin ? 'Sign up' : 'Sign in'}
          </button>
        </div>

        <div className="auth-footer">
          <ShieldCheck size={15} />
          Evidence before conclusions.
        </div>

      </section>
    </main>
  );
}
