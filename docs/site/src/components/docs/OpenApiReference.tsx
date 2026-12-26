'use client'

import { useEffect, useState } from 'react'
import { ApiReferenceReact } from '@scalar/api-reference-react'

export function OpenApiReference({ content }: { content: string }) {
  const [dark, setDark] = useState(true)

  // Follow the root theme so the reference matches in light and dark.
  useEffect(() => {
    const root = document.documentElement
    const apply = () => setDark(root.classList.contains('dark'))
    apply()
    const observer = new MutationObserver(apply)
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  return (
    <div className="docs-open-api-reference -mx-2">
      <ApiReferenceReact
        configuration={{
          spec: { content },
          theme: dark ? 'deepSpace' : 'alternate',
          darkMode: dark,
          hideTestRequestButton: true,
          hideModels: true
        }}
      />
    </div>
  )
}
