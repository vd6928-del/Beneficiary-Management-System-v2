import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './contexts/AuthContext';
import { PortalConfigProvider } from './contexts/PortalConfigContext';
import { ToastProvider } from './contexts/ToastContext';
import { UiConfigProvider } from './contexts/UiConfigContext';
import { AppUpdateProvider } from './contexts/AppUpdateContext';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <UiConfigProvider>
          <PortalConfigProvider>
            <ToastProvider>
              <AppUpdateProvider>
                <AppUpdateBanner />
                <App />
              </AppUpdateProvider>
            </ToastProvider>
          </PortalConfigProvider>
        </UiConfigProvider>
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>
);
