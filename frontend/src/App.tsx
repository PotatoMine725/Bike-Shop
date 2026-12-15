import { messages } from '@/lib/messages'

export default function App() {
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-bold">{messages.appName}</h1>
      <p className="mt-2 text-gray-600">{messages.tagline}</p>
    </main>
  )
}
