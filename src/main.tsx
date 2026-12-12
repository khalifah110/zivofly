import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initClientBackend } from './lib/clientBackend';
import { handleInstagramLoginReturn } from './lib/instagramLogin';
import { handleMessengerLoginReturn } from './lib/messengerLogin';

// Initialize full client-side storage and API mock engine
initClientBackend();

// Returning from Instagram or Facebook login: save the result and go back to the connect page.
if (!handleInstagramLoginReturn() && !handleMessengerLoginReturn()) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
