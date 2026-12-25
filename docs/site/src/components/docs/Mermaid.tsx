'use client'

import { useEffect, useState } from 'react'

// Renders Mermaid diagrams in docs MDX. The library is loaded from a CDN as a
// classic script (no bundler resolution of remote URLs); if loading or
// rendering fails we fall back to showing the diagram source, which stays
// useful to the reader.

declare global {
  interface Window {
    mermaid?: {
      initialize: (config: Record<string, unknown>) => void
      render: (id: string, code: string) => Promise<{ svg: string }>
    }
  }
}

const MERMAID_SRC = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js'

let mermaidLoader: Promise<void> | null = null

function loadMermaid(): Promise<void> {
  if (window.mermaid) return Promise.resolve()
  if (!mermaidLoader) {
    mermaidLoader = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = MERMAID_SRC
      script.async = true
      script.onload = () =>
        window.mermaid ? resolve() : reject(new Error('mermaid global missing'))
      script.onerror = () => {
        mermaidLoader = null
        reject(new Error('mermaid failed to load'))
      }
      document.head.appendChild(script)
    })
  }
  return mermaidLoader
}

let idCounter = 0

export function Mermaid({ source }: { source: string }) {
  const [svg, setSvg] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    loadMermaid()
      .then(() => {
        const mermaid = window.mermaid
        if (!mermaid) throw new Error('mermaid global missing')
        mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'strict' })
        return mermaid.render(`mermaid-${++idCounter}`, source)
      })
      .then(({ svg: rendered }) => {
        if (!cancelled) setSvg(rendered)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [source])

  if (failed) {
    return (
      <pre className="my-5 overflow-x-auto rounded-lg border border-border bg-card p-4 font-mono text-[13px]">
        <code>{source}</code>
      </pre>
    )
  }
  if (!svg) {
    return <div className="my-5 h-24 animate-pulse rounded-lg border border-border bg-muted/40" />
  }
  return (
    <div
      className="my-6 overflow-x-auto text-center [&_svg]:mx-auto [&_svg]:max-w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
