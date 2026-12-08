export function matchesWorkspaceSearch(query: string, ...fields: (string | undefined)[]) {
  const term = query.trim().toLowerCase()
  return !term || fields.some((field) => field?.toLowerCase().includes(term))
}
