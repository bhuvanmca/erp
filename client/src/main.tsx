import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp, ConfigProvider } from 'antd';
import enGB from 'antd/locale/en_GB';
import dayjs from 'dayjs';
import 'dayjs/locale/en-gb';
import { AuthProvider } from './auth/AuthContext';
import { ViewFilterProvider } from './lib/viewFilter';
import App from './App';
import './styles.css';

dayjs.locale('en-gb');

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfigProvider
      locale={enGB}
      theme={{ token: { colorPrimary: '#1f6feb', borderRadius: 6, fontFamily: 'Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif' } }}
    >
      <AntApp>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <AuthProvider>
              <ViewFilterProvider>
                <App />
              </ViewFilterProvider>
            </AuthProvider>
          </BrowserRouter>
        </QueryClientProvider>
      </AntApp>
    </ConfigProvider>
  </React.StrictMode>,
);
