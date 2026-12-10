import React from 'react';
import ReactDOM from 'react-dom/client';
import { SystemUIProvider } from '@swhi/system-ui';
import { App } from './App';
import './index.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('App template requires a #root element in index.html');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <SystemUIProvider>
      <App />
    </SystemUIProvider>
  </React.StrictMode>
);
