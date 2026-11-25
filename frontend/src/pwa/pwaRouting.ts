export function parseStandalonePwaRoute(pathname: string, search = ''): string | null {
  const pathMatch = /^\/app\/([a-zA-Z0-9_-]+)\/?$/.exec(pathname.trim());
  if (pathMatch?.[1]) {
    return pathMatch[1];
  }
  if (search) {
    const params = new URLSearchParams(search);
    const qPwa = params.get('pwa')?.trim();
    if (qPwa) return qPwa;
  }
  return null;
}
