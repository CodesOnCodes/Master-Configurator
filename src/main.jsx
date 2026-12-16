import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import iconUrl from './assets/brand/crest-64.png';

// the tab icon: the house crest (set here so the one-file build carries it inline)
const icon = document.createElement('link');
icon.rel = 'icon';
icon.type = 'image/png';
icon.href = iconUrl;
document.head.appendChild(icon);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
