import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { RootProvider } from 'fumadocs-ui/provider/next'
import '@scalar/api-reference-react/style.css'
import { themeInitScript } from '@/components/layout/ThemeSwitch'
import './globals.css'

const siteUrl = 'https://docs.epsilonkit.co'

export const metadata: Metadata = {
  title: 'Epsilon Code Docs — Agent Development Environment Documentation',
  description:
    'Product documentation for Epsilon Code — the open-source Agent Development Environment (ADE) for running Claude Code, Codex, Gemini CLI, Cursor CLI, and other AI coding agents across isolated git worktrees.',
  metadataBase: new URL(siteUrl),
  applicationName: 'Epsilon Code',
  authors: [{ name: 'Epsilon Records', url: 'https://epsilonkit.co' }],
  creator: 'Epsilon Records',
  publisher: 'Epsilon Records',
  category: 'Developer Tools',
  icons: {
    icon: '/docs/favicon.ico',
    shortcut: '/docs/favicon.ico'
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: `${siteUrl}/docs`,
    siteName: 'Epsilon Code',
    title: 'Epsilon Code Docs',
    description:
      'Product documentation for Epsilon Code — the open-source Agent Development Environment (ADE) for AI coding agents.',
    images: [
      {
        url: '/docs/og',
        width: 1200,
        height: 630,
        alt: 'Epsilon Code Docs'
      }
    ]
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Epsilon Code Docs',
    description:
      'Product documentation for Epsilon Code — the open-source Agent Development Environment (ADE) for AI coding agents.',
    images: ['/docs/og']
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1
    }
  },
  alternates: {
    canonical: `${siteUrl}/docs`
  }
}

export default function RootLayout({
  children
}: Readonly<{
  children: ReactNode
}>) {
  return (
    <html
      lang="en"
      className="bg-background text-foreground"
      data-product="epsilonkit"
      data-theme="light"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="font-sans antialiased" suppressHydrationWarning>
        <RootProvider theme={{ enabled: false }} search={{ enabled: false }}>
          {children}
        </RootProvider>
      </body>
    </html>
  )
}
