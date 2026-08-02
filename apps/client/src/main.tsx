import { StrictMode, useEffect, useState, type JSX } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App.js';
import { EngineContext } from './engine/context.js';
import { EngineClient } from './engine/client.js';
import { resolveConnection } from './bootstrap.js';
import './styles/app.css';

/**
 * Connect first, render second. A client that cannot reach its engine should
 * say so plainly rather than rendering empty modules that look like data loss.
 */
function Root(): JSX.Element {
  const [client, setClient] = useState<EngineClient | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    resolveConnection()
      .then((connection) => setClient(new EngineClient(connection)))
      .catch((cause: unknown) => setError((cause as Error).message));
  }, []);

  if (error !== undefined) {
    return (
      <div className="main">
        <div className="main__body">
          <div className="panel">
            <p className="empty">{error}</p>
          </div>
        </div>
      </div>
    );
  }
  if (client === undefined) return <div className="main" />;

  return (
    <EngineContext.Provider value={client}>
      <App />
    </EngineContext.Provider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
