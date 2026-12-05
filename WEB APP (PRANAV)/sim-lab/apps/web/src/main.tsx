import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { useLab } from './lib/store';

// dev-only handle for debugging in the console
if (import.meta.env.DEV) (window as unknown as { __lab: typeof useLab }).__lab = useLab;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
