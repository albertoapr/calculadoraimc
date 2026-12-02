/** Public links only use the last saved slug, never an unsaved form value. */
export function trainerPublicPath(slug: string): string {
  return /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug) ? '/personal/' + encodeURIComponent(slug) : ''
}
