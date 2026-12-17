import '@fontsource-variable/archivo/standard.css'
import '@fontsource-variable/jetbrains-mono'
import './index.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'

import App from './App'
import { PresentationProvider } from './lib/presentation'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 5_000, refetchOnWindowFocus: false, retry: 1, placeholderData: (prev: unknown) => prev },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <PresentationProvider>
          <App />
        </PresentationProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
