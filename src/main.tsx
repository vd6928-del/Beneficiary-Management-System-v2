import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './contexts/AuthContext';
import { PortalConfigProvider } from './contexts/PortalConfigContext';
import { ToastProvider } from './contexts/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <PortalConfigProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </PortalConfigProvider>
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>
);
