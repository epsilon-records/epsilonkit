const PERSON_WITH_TITLE = /^(\S+(?:\s+\S+)+)\s*\([^()]*\)$/

/** "First Last" of a bot named "First Last (Title)"; any other name as it is. */
function withoutTitle(name: string): string {
  return PERSON_WITH_TITLE.exec(name.trim())?.[1] ?? name
}

/** What chat apps call each bot, in order: its name without the title, unless two bots would then
 *  share one, when both keep their full names. */
export function botPersonNames(names: readonly string[]): string[] {
  const short = names.map(withoutTitle)
  const uses = new Map<string, number>()
  for (const name of short) {
    const key = name.toLowerCase()
    uses.set(key, (uses.get(key) ?? 0) + 1)
  }
  return names.map((name, index) => {
    const person = short[index] ?? name
    return uses.get(person.toLowerCase()) === 1 ? person : name
  })
}
