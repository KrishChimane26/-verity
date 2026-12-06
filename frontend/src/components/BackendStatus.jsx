
import React, { useEffect, useState } from 'react';

export default function BackendStatus() {
  const [status, setStatus] = useState('checking');
  const [version, setVersion] = useState(null);

  useEffect(() => {
    let active = true;

    async function checkBackend() {
      try {
        const response = await fetch('/api/health', {
          cache: 'no-store',
          signal: AbortSignal.timeout(5000)
        });

        if (!response.ok) {
          throw new Error('Backend unavailable');
        }

        const data = await response.json();

        if (!active) return;

        if (data.status !== 'healthy') {
          throw new Error('Backend unhealthy');
        }

        setStatus('online');
        setVersion(data.version);

      } catch (error) {
        if (!active) return;

        setStatus('offline');
        setVersion(null);
      }
    }

    checkBackend();

    const interval = setInterval(
      checkBackend,
      10000
    );

    return () => {
      active = false;
      clearInterval(interval);
    };

  }, []);

  const labels = {
    checking: 'Connecting to backend...',
    online: 'Backend connected',
    offline: 'Backend disconnected'
  };

  return (
    <div className="backend-status" role="status">
      <div className="workspace-info">
        <span className={`backend-dot ${status}`} />
        <span>{labels[status]}</span>
      </div>

      {version && (
        <div className="backend-version">
          API v{version}
        </div>
      )}
    </div>
  );
}
