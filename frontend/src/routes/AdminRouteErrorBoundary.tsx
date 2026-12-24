import { Component, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { messages } from '@/lib/messages'

interface State {
  hasError: boolean
}

export class AdminRouteErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <main className="mx-auto max-w-lg px-4 py-12 text-neutral-900 sm:px-6">
        <div role="alert">
          <h1 className="text-2xl font-semibold tracking-tight">{messages.adminLoadErrorTitle}</h1>
          <p className="mt-2 text-sm leading-relaxed text-neutral-600">
            {messages.adminLoadErrorDescription}
          </p>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 rounded-sm bg-orange-500 px-4 text-sm font-semibold text-neutral-900 hover:bg-orange-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-800"
          >
            {messages.adminReload}
          </button>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded-sm border border-neutral-200 px-4 text-sm font-medium hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-800"
          >
            {messages.backHome}
          </Link>
        </div>
      </main>
    )
  }
}
