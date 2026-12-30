import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, createMemoryRouter, RouterProvider } from 'react-router';
import { registerSW } from 'virtual:pwa-register';
import { Layout } from './components/Layout';
import { ToastProvider } from './components/ui';
import { AuthGate } from './auth';
import { avviaTema } from './tema';
import { UtentiPage } from './pages/Utenti';
import { ProfiloPage } from './pages/Profilo';
import './index.css';
import { AgentePage } from './pages/Agente';
import { AgentiPage } from './pages/Agenti';
import { ClientePage } from './pages/Cliente';
import { ClientiPage } from './pages/Clienti';
import { DashboardPage } from './pages/Dashboard';
import { ImpostazioniPage } from './pages/Impostazioni';
import { InboxPage } from './pages/Inbox';
import { ManualePage } from './pages/Manuale';
import { NuovaRichiestaPage } from './pages/NuovaRichiesta';
import { PraticaPage } from './pages/Pratica';
import { PratichePage } from './pages/Pratiche';
import { PreventivoPage } from './pages/Preventivo';

avviaTema();

const DEMO = import.meta.env.VITE_DEMO === '1';
if (DEMO) (await import('./demo/mock')).installDemoApi();
else registerSW({ immediate: true });

const routes = [
  {
    element: <Layout />,
    children: [
      { path: '/', element: <DashboardPage /> },
      { path: '/pratiche', element: <PratichePage /> },
      { path: '/pratiche/:id', element: <PraticaPage /> },
      { path: '/clienti', element: <ClientiPage /> },
      { path: '/clienti/:id', element: <ClientePage /> },
      { path: '/agenti', element: <AgentiPage /> },
      { path: '/agenti/:id', element: <AgentePage /> },
      { path: '/inbox', element: <InboxPage /> },
      { path: '/nuova', element: <NuovaRichiestaPage /> },
      { path: '/preventivo', element: <PreventivoPage /> },
      { path: '/impostazioni', element: <ImpostazioniPage /> },
      { path: '/utenti', element: <UtentiPage /> },
      { path: '/profilo', element: <ProfiloPage /> },
      { path: '/manuale', element: <ManualePage /> },
    ],
  },
];
// Nella demo (pagina ospitata in un frame) la navigazione resta in memoria.
const router = DEMO ? createMemoryRouter(routes) : createBrowserRouter(routes);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <AuthGate>
        <RouterProvider router={router} />
      </AuthGate>
    </ToastProvider>
  </StrictMode>,
);
