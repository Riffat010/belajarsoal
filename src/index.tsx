import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { LanguageProvider } from './contexts/LanguageContext';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

// Splash screen logic
const splashScreen = document.getElementById('splash-screen');
if (splashScreen) {
    setTimeout(() => {
        splashScreen.classList.add('hidden');
        if (rootElement) {
          rootElement.style.opacity = '1';
        }
    }, 2000); // Show splash for 2 seconds
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </React.StrictMode>
);

