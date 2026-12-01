import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './contexts/AuthContext';
import { PortalConfigProvider } from './contexts/PortalConfigContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <PortalConfigProvider>
          <App />
        </PortalConfigProvider>
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>
);
