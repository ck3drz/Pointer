import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { migrateLegacyStorage } from './lib/brand';

migrateLegacyStorage(window.localStorage);
import { applyTheme, readStoredTheme, resolveTheme } from './lib/theme';

applyTheme(resolveTheme(readStoredTheme(), window.matchMedia('(prefers-color-scheme: dark)').matches));

const container = document.getElementById('root');
if (!container) throw new Error('Не найден контейнер #root');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
