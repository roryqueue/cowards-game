// Preserve the recorded Vanguard link. Only allow known local entry points
// through the sign-in and registration redirects.
export function workshopEntry(value: string | undefined) {
  return value === "1" || value === "new" || value === "classic" ? value : ""
}
