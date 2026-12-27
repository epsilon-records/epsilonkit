'use client'

import { useEffect, useRef, useState } from 'react'

let mermaidPromise: Promise<typeof import('mermaid').default> | null = null

async function getMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then((m) => {
      const mermaid = m.default
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'neutral',
        fontFamily: 'var(--font-sans, ui-sans-serif, system-ui, sans-serif)'
      })
      return mermaid
    })
  }
  return mermaidPromise
}

export function Mermaid({ chart }: { chart: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const id = `mermaid-${Math.random().toString(36).slice(2, 10)}`
    getMermaid()
      .then(async (mermaid) => {
        const { svg } = await mermaid.render(id, chart)
        if (!cancelled && ref.current) {
          ref.current.innerHTML = svg
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [chart])

  if (error) {
    return (
      <div className="my-5 overflow-x-auto rounded-md border-2 border-border bg-card shadow-[var(--shadow)] p-4">
        <p className="mb-2 text-sm text-muted-foreground">Could not render diagram: {error}</p>
        <pre className="font-mono text-[13px]">{chart}</pre>
      </div>
    )
  }

  return (
    <div
      ref={ref}
      aria-label="Diagram"
      className="my-5 overflow-x-auto rounded-md border-2 border-border bg-card shadow-[var(--shadow)] p-4 [&_svg]:mx-auto [&_svg]:max-w-full"
    />
  )
}
