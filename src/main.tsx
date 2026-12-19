import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { SchoolProvider } from './context/SchoolContext.tsx';
import './hooks/usePWAInstall.ts';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <SchoolProvider>
      <App />
    </SchoolProvider>
  </BrowserRouter>
);
