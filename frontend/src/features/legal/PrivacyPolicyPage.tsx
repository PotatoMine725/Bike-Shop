import { Link } from 'react-router-dom'

import { messages } from '@/lib/messages'

export function PrivacyPolicyPage() {
  const { privacyPolicy } = messages

  return (
    <section className="mx-auto max-w-3xl py-8 sm:py-12">
      <div className="rounded-3xl border border-neutral-200/90 bg-white px-6 py-8 shadow-sm sm:px-10 sm:py-12">
        <h1 className="text-2xl font-black tracking-tight text-neutral-950 sm:text-3xl">
          {privacyPolicy.title}
        </h1>
        <p className="mt-2 text-xs font-medium text-neutral-500">{privacyPolicy.updatedAt}</p>
        <p className="mt-5 text-sm leading-relaxed text-neutral-700">{privacyPolicy.intro}</p>

        <div className="mt-8 space-y-6">
          {privacyPolicy.sections.map((section) => (
            <div key={section.heading}>
              <h2 className="text-base font-bold text-neutral-900">{section.heading}</h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600">{section.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 border-t border-neutral-200 pt-6">
          <Link
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-neutral-300 bg-white px-5 py-2 text-sm font-semibold text-neutral-800 transition-colors hover:border-neutral-500 hover:bg-neutral-50"
            to="/"
          >
            {messages.backHome}
          </Link>
        </div>
      </div>
    </section>
  )
}
