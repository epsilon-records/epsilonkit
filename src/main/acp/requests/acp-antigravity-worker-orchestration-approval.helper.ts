export type SubcommandFlags = {
  readonly valueFlags: ReadonlySet<string>
  readonly booleanFlags: ReadonlySet<string>
}

export const flags = (value: string, bool = 'json'): SubcommandFlags => ({
  valueFlags: new Set(value.split(' ')),
  booleanFlags: new Set(bool.split(' '))
})
