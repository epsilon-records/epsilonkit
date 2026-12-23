/** JSX element factory for the guest `epsilonkit` module. Elements are plain data until rendered. */

export const ORCA_ELEMENT = Symbol.for('epsilonkit.declarative.element')
export const Fragment = Symbol.for('epsilonkit.declarative.fragment')

export type EpsilonKitProps = Record<string, unknown>
/** Loosely typed on purpose: author-facing prop types live in the published `eki` typings. */
export type EpsilonKitComponent = (props: EpsilonKitProps) => unknown
export type EpsilonKitElementType = string | typeof Fragment | EpsilonKitComponent

export type EpsilonKitElement = {
  readonly $$typeof: typeof ORCA_ELEMENT
  readonly type: EpsilonKitElementType
  readonly props: EpsilonKitProps
  readonly key: string | undefined
}

export function isEpsilonKitElement(value: unknown): value is EpsilonKitElement {
  return (
    typeof value === 'object' &&
    value !== null &&
    '$$typeof' in value &&
    value.$$typeof === ORCA_ELEMENT
  )
}

function createElement(
  type: EpsilonKitElementType,
  props: EpsilonKitProps,
  key: unknown
): EpsilonKitElement {
  return Object.freeze({
    $$typeof: ORCA_ELEMENT,
    type,
    props,
    key: key === undefined || key === null ? undefined : String(key)
  })
}

/** Automatic runtime (`jsx`/`jsxs`/`jsxDEV`): children arrive inside `props`. */
export function jsx(
  type: EpsilonKitElementType,
  props: EpsilonKitProps | null,
  key?: unknown
): EpsilonKitElement {
  const { key: propKey, ...rest } = props ?? {}
  return createElement(type, rest, key ?? propKey)
}

/** Classic runtime (`h`, `jsxFactory`): children arrive as trailing arguments. */
export function h(
  type: EpsilonKitElementType,
  props: EpsilonKitProps | null,
  ...children: unknown[]
): EpsilonKitElement {
  const { key, ...rest } = props ?? {}
  if (children.length > 0) {
    rest.children = children.length === 1 ? children[0] : children
  }
  return createElement(type, rest, key)
}
