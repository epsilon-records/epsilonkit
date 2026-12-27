'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { Blocks, ChevronRight, Download, Menu, X } from 'lucide-react'
import { GithubIcon } from '@/components/icons/BrandIcons'
import siteChrome from './site-chrome.json'

const SITE_ORIGIN = siteChrome.brand.siteOrigin
const GITHUB_URL = siteChrome.header.social.github

const primaryLinks = [
  { href: `${SITE_ORIGIN}/bots`, label: 'Bots', internal: false },
  { href: '/docs', label: 'Docs', internal: true },
  { href: `${SITE_ORIGIN}/changelog`, label: 'Changelog', internal: false },
  { href: `${SITE_ORIGIN}/enterprise`, label: 'Enterprise', internal: false }
] as const

const socials = [{ href: GITHUB_URL, label: 'Star on GitHub', Icon: GithubIcon }] as const

export function DocsMobileSiteMenu({ formattedStars }: { formattedStars?: string }) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  useEffect(() => {
    if (!open) {
      return
    }
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prev
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <>
      <button
        type="button"
        aria-label={open ? 'Close site menu' : 'Open site menu'}
        aria-expanded={open}
        aria-controls="mobile-site-menu"
        onClick={() => setOpen((prev) => !prev)}
        className="relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md border-2 border-border bg-card text-foreground transition-colors after:absolute after:-inset-1.5 hover:border-border hover:text-foreground sm:hidden"
      >
        {open ? (
          <X className="size-4" aria-hidden="true" />
        ) : (
          <Menu className="size-4" aria-hidden="true" />
        )}
      </button>

      {open
        ? createPortal(
            <>
              <button
                type="button"
                aria-label="Close site menu"
                className="fixed inset-0 z-[60] bg-black/70 sm:hidden"
                onClick={close}
              />
              <nav
                id="mobile-site-menu"
                aria-label="Site"
                className="fixed inset-y-0 right-0 z-[70] flex w-[min(100vw-2.5rem,20rem)] flex-col border-s-2 border-border bg-background shadow-[var(--elev-pop)] sm:hidden"
              >
                <div className="flex items-center justify-between border-b-2 border-border py-1.5 pe-1.5 ps-4">
                  <span className="text-[13px] font-semibold tracking-wide text-foreground">
                    Menu
                  </span>
                  <button
                    type="button"
                    aria-label="Close site menu"
                    onClick={close}
                    className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md text-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <X className="size-5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-3 py-4">
                  <div className="grid grid-cols-2 gap-2 px-1">
                    <a
                      href={`${SITE_ORIGIN}/plugins`}
                      onClick={close}
                      className="brand-button brand-button-quiet inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap px-3 text-[14px] font-bold"
                    >
                      <Blocks className="size-3.5 shrink-0" aria-hidden="true" />
                      Plugins
                    </a>
                    <a
                      href={`${SITE_ORIGIN}/download`}
                      onClick={close}
                      className="inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap brand-button brand-button-primary px-3 text-[14px] font-bold"
                    >
                      <Download className="size-4 shrink-0" aria-hidden="true" />
                      Download
                    </a>
                  </div>

                  <ul className="mt-4 space-y-0.5">
                    {primaryLinks.map(({ href, label, internal }) => (
                      <li key={href}>
                        {internal ? (
                          <Link
                            href={href}
                            aria-current="page"
                            onClick={close}
                            className="flex min-h-12 items-center justify-between rounded-md bg-accent px-3 text-[15px] font-medium text-foreground"
                          >
                            {label}
                            <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                          </Link>
                        ) : (
                          <a
                            href={href}
                            onClick={close}
                            className="flex min-h-12 items-center justify-between rounded-md px-3 text-[15px] font-medium text-foreground transition-colors hover:bg-accent hover:text-foreground"
                          >
                            {label}
                            <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>

                  <div className="my-3 h-0.5 bg-border" />

                  <ul className="space-y-0.5">
                    {socials.map(({ href, label, Icon }) => (
                      <li key={href}>
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={close}
                          className="flex min-h-11 items-center gap-3 rounded-md px-3 text-[14px] text-foreground transition-colors hover:bg-accent hover:text-foreground"
                        >
                          <Icon className="size-4 shrink-0" />
                          {label}
                          {href === GITHUB_URL && formattedStars ? (
                            <span className="ms-auto text-[12px] tabular-nums text-foreground">
                              {formattedStars}
                            </span>
                          ) : null}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              </nav>
            </>,
            document.body
          )
        : null}
    </>
  )
}
