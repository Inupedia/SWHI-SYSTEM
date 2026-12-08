import React from 'react';
import ReactDOM from 'react-dom/client';
import { SystemUIProvider } from '@swhi/system-ui';
import { App } from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SystemUIProvider toasterTopOffset={64}>
      <App />
    </SystemUIProvider>
  </React.StrictMode>
);
