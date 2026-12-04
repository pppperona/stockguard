import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { StockProvider } from '@/store/stock'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider>
      <StockProvider>
        <App />
        <Toaster theme="light" position="top-center" richColors closeButton />
      </StockProvider>
    </TooltipProvider>
  </StrictMode>,
)
