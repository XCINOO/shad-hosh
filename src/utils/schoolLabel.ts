/** The school's name is shown to the admin account only. */
export function schoolLabel(viewer: { username: string } | null | undefined, name: string | undefined): string {
  return viewer?.username === 'admin' ? (name ?? '') : '';
}
