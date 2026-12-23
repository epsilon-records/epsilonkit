// No `node:module` import here: `eki plugin test` loads this on Node 20.6, which has no registerHooks.

export const isEpsilonKitSpecifier = (specifier: string): boolean =>
  specifier === 'epsilonkit' || specifier.startsWith('epsilonkit/')

/** Why a worker cannot import `epsilonkit` at run time; `eki plugin test` says the same. */
export function pluginWorkerEpsilonKitImportMessage(specifier: string): string {
  return `cannot import "${specifier}" at run time: it only provides types. Write \`import type { EpsilonKitWorkerApi } from 'epsilonkit/worker'\` and use the \`epsilonkit\` object passed to activate(epsilonkit).`
}
