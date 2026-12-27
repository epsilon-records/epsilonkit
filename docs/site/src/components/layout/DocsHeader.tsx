import Link from 'next/link'
import Image from 'next/image'
import { Blocks, Download } from 'lucide-react'
import { GithubIcon } from '@/components/icons/BrandIcons'
import { DocsMobileSiteMenu } from '@/components/layout/DocsMobileSiteMenu'
import { ThemeSwitch } from './ThemeSwitch'
import siteChrome from './site-chrome.json'

const SITE_ORIGIN = siteChrome.brand.siteOrigin
const GITHUB_URL = siteChrome.header.social.github

async function getGithubStars(): Promise<number | undefined> {
  try {
    const response = await fetch('https://api.github.com/repos/epsilon-records/epsilonkit', {
      headers: { Accept: 'application/vnd.github+json' },
      next: { revalidate: 3600 }
    })
    if (!response.ok) {
      return undefined
    }
    const payload = (await response.json()) as { stargazers_count?: unknown }
    return typeof payload.stargazers_count === 'number' ? payload.stargazers_count : undefined
  } catch {
    return undefined
  }
}

function formatStars(stars: number): string {
  return stars >= 1000 ? `${Number.parseFloat((stars / 1000).toFixed(1))}k` : String(stars)
}

export async function DocsHeader() {
  const stars = await getGithubStars()
  const formattedStars = stars === undefined ? undefined : formatStars(stars)

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 border-b-2 border-border bg-card"
      />
      <div className="site-container flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-8">
          <a
            href={SITE_ORIGIN}
            className="flex items-center gap-2.5 text-foreground transition-opacity hover:opacity-80"
          >
            <Image src="/docs/logo.svg" alt="" width={28} height={24} preload className="brand-logo" />
            <span className="text-[15px] font-semibold tracking-[-0.02em]">
              {siteChrome.brand.name}
            </span>
          </a>

          <nav className="hidden items-center gap-1 sm:flex" aria-label="Primary">
            {siteChrome.header.nav.map((item) =>
              item.path === '/docs' ? (
                <Link
                  key={item.path}
                  href="/docs"
                  aria-current="page"
                  className={`${item.responsiveClass} h-8 items-center px-2.5 text-[13.5px] font-medium tracking-[-0.005em] text-foreground transition-colors`}
                >
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.path}
                  href={`${SITE_ORIGIN}${item.path}`}
                  className={`${item.responsiveClass} h-8 items-center px-2.5 text-[13.5px] font-medium tracking-[-0.005em] text-foreground transition-colors hover:text-foreground`}
                >
                  {item.label}
                </a>
              )
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden items-center gap-0.5 sm:flex">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <GithubIcon className="size-3.5" />
              {formattedStars ? (
                <span className="tabular-nums">{formattedStars}</span>
              ) : (
                <span>GitHub</span>
              )}
            </a>
          </div>

          <a
            href={`${SITE_ORIGIN}/plugins`}
            className="brand-button brand-button-quiet hidden h-8 items-center justify-center gap-1.5 whitespace-nowrap px-3 text-[13px] font-bold sm:inline-flex"
          >
            <Blocks className="size-3.5 shrink-0" aria-hidden="true" />
            Plugins
          </a>

          <a
            href={`${SITE_ORIGIN}/download`}
            className="brand-button brand-button-primary hidden h-8 items-center justify-center gap-2 whitespace-nowrap px-3.5 text-[13px] font-bold sm:inline-flex"
          >
            <Download className="size-4 shrink-0" aria-hidden="true" />
            Download
          </a>

          <ThemeSwitch />

          <DocsMobileSiteMenu formattedStars={formattedStars} />
        </div>
      </div>
    </header>
  )
}
