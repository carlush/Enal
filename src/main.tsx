import React from 'react';
import ReactDOM from 'react-dom/client';
import { getEnalRuntime } from '@providers/bootstrap';
import { App } from '@ui/App';
import './index.css';

// Инициализируем PlatformBridge, PluginRegistry и провайдеров до рендера
getEnalRuntime();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
