import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { messages } from '@/lib/messages'

export class AdminChunkLoadError extends Error {
  constructor(cause: unknown) {
    super('Failed to load admin route', { cause })
    this.name = 'AdminChunkLoadError'
  }
}

interface State {
  kind: 'chunk' | 'render' | null
}

export class AdminRouteErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { kind: null }

  static getDerivedStateFromError(error: unknown): State {
    return { kind: error instanceof AdminChunkLoadError ? 'chunk' : 'render' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Admin route error', error, info.componentStack)
  }

  render() {
    if (this.state.kind === null) return this.props.children
    const chunkFailed = this.state.kind === 'chunk'

    return (
      <main className="mx-auto max-w-lg px-4 py-12 text-neutral-900 sm:px-6">
        <div role="alert">
          <h1 className="text-2xl font-semibold tracking-tight">
            {chunkFailed ? messages.adminLoadErrorTitle : messages.adminRenderErrorTitle}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-neutral-600">
            {chunkFailed
              ? messages.adminLoadErrorDescription
              : messages.adminRenderErrorDescription}
          </p>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (chunkFailed) window.location.reload()
              else this.setState({ kind: null })
            }}
            className="min-h-11 rounded-sm bg-orange-500 px-4 text-sm font-semibold text-neutral-900 hover:bg-orange-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-800"
          >
            {chunkFailed ? messages.adminReload : messages.adminRenderRetry}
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
