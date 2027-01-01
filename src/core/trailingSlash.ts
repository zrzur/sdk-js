/**
 * The address without the slashes it ends with. A loop rather than
 * `/\/+$/`: that pattern takes quadratic time on a long run of slashes.
 */
export function withoutTrailingSlashes(address: string): string {
  let end = address.length;
  while (end > 0 && address.charCodeAt(end - 1) === 47 /* "/" */) end--;
  return address.slice(0, end);
}
