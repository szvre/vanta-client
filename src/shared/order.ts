/**
 * The instance list keeps its order while the launcher is open: starting a game makes that instance the last played one,
 * and a list that moves then puts another instance where you just clicked. New instances go to the top.
 */
export function keepOrder<T extends { id: string }>(before: readonly string[], list: readonly T[]): T[] {
  if (!before.length) return [...list]
  const at = new Map(before.map((id, i) => [id, i]))
  return [...list.filter((x) => !at.has(x.id)), ...list.filter((x) => at.has(x.id)).sort((a, b) => at.get(a.id)! - at.get(b.id)!)]
}

/** Which instance is selected: the one you are on, else the chosen default, else the one you had last, else the first. */
export function pickInstance(ids: readonly string[], ...wanted: (string | undefined)[]): string | undefined {
  return wanted.find((id) => id && ids.includes(id)) ?? ids[0]
}
