import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { registerSW } from 'virtual:pwa-register';
import { Layout } from './components/Layout';
import { ToastProvider } from './components/ui';
import './index.css';
import { DashboardPage } from './pages/Dashboard';
import { ImpostazioniPage } from './pages/Impostazioni';
import { InboxPage } from './pages/Inbox';
import { NuovaRichiestaPage } from './pages/NuovaRichiesta';
import { PraticaPage } from './pages/Pratica';
import { PratichePage } from './pages/Pratiche';
import { PreventivoPage } from './pages/Preventivo';

registerSW({ immediate: true });

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <DashboardPage /> },
      { path: '/pratiche', element: <PratichePage /> },
      { path: '/pratiche/:id', element: <PraticaPage /> },
      { path: '/inbox', element: <InboxPage /> },
      { path: '/nuova', element: <NuovaRichiestaPage /> },
      { path: '/preventivo', element: <PreventivoPage /> },
      { path: '/impostazioni', element: <ImpostazioniPage /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  </StrictMode>,
);
