import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import '@servigov/ui/styles.css';
import './app.css';
import './styles/public.css';
import './styles/portal.css';
import './styles/admin.css';
import './styles/voz.css';
import './styles/lesson.css';
import './styles/gestion.css';
import './styles/programa.css';
import './styles/agenda.css';
import { routes } from './routes';

const router = createBrowserRouter(routes);
const root = document.getElementById('root');
if (!root) throw new Error('Falta #root');

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
