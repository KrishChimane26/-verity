import LandingPage from "./components/LandingPage.jsx";
import GlobalAnalysisManager from "./components/GlobalAnalysisManager.jsx";

import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';

import App from './App.jsx';
import Auth from './components/Auth.jsx';
import { supabase } from './lib/supabase.js';

import './index.css';
import "./components/PremiumBlackTheme.css";

function Root() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState(null);

  useEffect(() => {
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange(
      (event, currentSession) => {
        setSession(currentSession);
        if (currentSession) setAuthMode(null);
        setLoading(false);
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  if (loading) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <h1>Verity<span>.</span></h1>

          <p className="auth-description">
            Loading your workspace...
          </p>
        </section>
      </main>
    );
  }

  if (!session) {
    return authMode ? (
      <Auth
        key={authMode}
        initialMode={authMode}
        onBack={() => setAuthMode(null)}
      />
    ) : (
      <LandingPage
        onSignIn={() => setAuthMode("login")}
        onSignUp={() => setAuthMode("register")}
      />
    );
  }

  return (
    <>
<App
      key={session.user.id}
      session={session}
    />
<GlobalAnalysisManager key={"analysis-" + session.user.id} />
</>
  );
}

ReactDOM.createRoot(
  document.getElementById('root')
).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
