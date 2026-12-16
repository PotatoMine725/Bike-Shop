import { Route, Routes } from 'react-router-dom'

import { StoreLayout } from '@/layouts/StoreLayout'
import { messages } from '@/lib/messages'

function HomePage() {
  return (
    <>
      <h1 className="text-5xl font-bold tracking-tight sm:text-6xl">{messages.appName}</h1>
      <p className="mt-3 text-lg text-slate-600">{messages.tagline}</p>
    </>
  )
}

export function StoreRoutes() {
  return (
    <Routes>
      <Route element={<StoreLayout />}>
        <Route index element={<HomePage />} />
      </Route>
    </Routes>
  )
}
