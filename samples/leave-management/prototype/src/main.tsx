import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { App } from './App';
import { SessionProvider } from './lib/session';
import { ToastProvider } from './ui/kit';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <HashRouter><ToastProvider><SessionProvider><App /></SessionProvider></ToastProvider></HashRouter>,
);
