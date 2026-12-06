
import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';

import App from './App.jsx';
import Auth from './components/Auth.jsx';
import { supabase } from './lib/supabase.js';

import './index.css';

function Root() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange(
      (event, currentSession) => {
        setSession(currentSession);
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
    return <Auth />;
  }

  return (
    <App
      key={session.user.id}
      session={session}
    />
  );
}

ReactDOM.createRoot(
  document.getElementById('root')
).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
