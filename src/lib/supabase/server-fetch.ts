/** Keep public Auth URLs/cookie names while sending server requests over the Docker network. */
export function createSupabaseServerFetch(
  publicUrl: string,
  internalUrl?: string,
  fetcher: typeof fetch = globalThis.fetch,
): typeof fetch {
  if (!internalUrl) return fetcher;
  const external = new URL(publicUrl);
  const internal = new URL(internalUrl);
  const publicPath = external.pathname.replace(/\/$/, "");
  const internalPath = internal.pathname.replace(/\/$/, "");
  return (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const matches = url.origin === external.origin
      && (url.pathname === publicPath || url.pathname.startsWith(`${publicPath}/`));
    if (!matches) return fetcher(input, init);
    const target = new URL(internal);
    target.pathname = internalPath + url.pathname.slice(publicPath.length);
    target.search = url.search;
    const request = input instanceof Request ? new Request(target, input) : target;
    return fetcher(request, init);
  };
}
