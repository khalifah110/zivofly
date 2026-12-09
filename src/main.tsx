import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initClientBackend } from './lib/clientBackend';
import { handleInstagramPopupReturn } from './lib/instagramLogin';

// Initialize full client-side storage and API mock engine
initClientBackend();

// Instagram login popup: hand the result back to the main window and close.
if (!handleInstagramPopupReturn()) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
