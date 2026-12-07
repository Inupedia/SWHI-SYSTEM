import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { createWorkspaceApp } from './bootstrap/createWorkspaceApp';
import './styles/index.css';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

const controller = createWorkspaceApp();
window.addEventListener('beforeunload', () => {
  void controller.dispose();
});

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <App controller={controller} />
  </React.StrictMode>
);
