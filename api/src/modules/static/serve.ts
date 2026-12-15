export function shouldServeSpa(method: string, path: string): boolean {
  if (method !== 'GET') return false
  return !path.startsWith('/api')
}
