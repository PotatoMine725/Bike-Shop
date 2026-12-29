import type { ReactNode } from 'react'

import { messages } from '@/lib/messages'

export function RecoveryShell({
  activeStep,
  children,
}: {
  activeStep: 1 | 2 | 3
  children: ReactNode
}) {
  const steps = [
    { number: '01', title: messages.recoveryStep1Title, desc: messages.recoveryStep1Desc },
    { number: '02', title: messages.recoveryStep2Title, desc: messages.recoveryStep2Desc },
    { number: '03', title: messages.recoveryStep3Title, desc: messages.recoveryStep3Desc },
  ] as const

  return (
    <div className="mx-auto max-w-5xl overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-sm">
      <div className="grid lg:grid-cols-[400px_minmax(0,1fr)]">
        <aside className="flex flex-col justify-between bg-neutral-950 p-8 text-white sm:p-10">
          <div>
            <h2 className="text-2xl font-black tracking-tight sm:text-3xl">
              {messages.recoveryBrandTitle}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-neutral-300">
              {messages.recoveryBrandSubtitle}
            </p>

            <ol className="mt-8 space-y-5">
              {steps.map((step, index) => {
                const stepNumber = (index + 1) as 1 | 2 | 3
                const isDone = stepNumber < activeStep
                const isCurrent = stepNumber === activeStep
                return (
                  <li key={step.number} className="flex items-start gap-3.5">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                        isCurrent
                          ? 'bg-orange-500 text-white'
                          : isDone
                            ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                            : 'bg-neutral-900 text-neutral-500 ring-1 ring-neutral-800'
                      }`}
                    >
                      {isDone ? '✓' : step.number}
                    </span>
                    <div>
                      <p
                        className={`text-sm font-bold ${
                          isCurrent || isDone ? 'text-white' : 'text-neutral-400'
                        }`}
                      >
                        {step.title}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-neutral-400">{step.desc}</p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>

          <div className="mt-10 space-y-3 border-t border-neutral-800 pt-6 text-xs text-neutral-400">
            <p className="leading-relaxed">{messages.recoverySecurityNote}</p>
            <p>
              {messages.recoveryNeedHelp}{' '}
              <span className="font-semibold text-neutral-200">{messages.footerHotline}</span>
            </p>
          </div>
        </aside>

        <div className="p-8 sm:p-10 lg:p-12">{children}</div>
      </div>
    </div>
  )
}
