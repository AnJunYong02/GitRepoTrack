/** Use the configured public origin when Docker is behind an HTTPS reverse proxy. */
export function getAppOrigin(requestUrl: string): string {
  return new URL(process.env.NEXT_PUBLIC_APP_URL || requestUrl).origin;
}
