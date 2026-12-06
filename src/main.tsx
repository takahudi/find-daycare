import { StrictMode } from 'react';
import { NuqsAdapter } from 'nuqs/adapters/react';
import { createRoot } from 'react-dom/client';
import { loadDataset } from './lib/dataset';
import DatasetErrorScreen from './app/DatasetErrorScreen.tsx';
import App from './app/App.tsx';
import AppErrorScreen from './app/AppErrorScreen.tsx';
import { ErrorBoundary } from './app/ErrorBoundary.tsx';
import { initTheme } from './app/theme';
import './index.css';

initTheme();

const root = createRoot(document.getElementById('root')!);

loadDataset(document.querySelector<HTMLLinkElement>('#facilities-data')?.href ?? null).then(
  (data) => {
    root.render(
      <StrictMode>
        <ErrorBoundary fallback={({ error }) => <AppErrorScreen error={error} />}>
          <NuqsAdapter defaultOptions={{ history: 'replace', clearOnDefault: true }}>
            <App data={data} />
          </NuqsAdapter>
        </ErrorBoundary>
      </StrictMode>,
    );
  },
  (reason: unknown) => {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    root.render(
      <StrictMode>
        <DatasetErrorScreen error={error} />
      </StrictMode>,
    );
  },
);
