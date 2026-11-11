const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function isPrivateIpv4(host: string): boolean {
  const match = IPV4.exec(host);
  if (!match) return false;
  const [a, b, c, d] = match.slice(1).map(Number);
  if ([a, b, c, d].some(n => n > 255)) return false;
  return (
    a === 127 ||
    a === 10 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    // Plage utilisée par Tailscale.
    (a === 100 && b >= 64 && b <= 127)
  );
}

/** Vrai seulement pour le téléphone lui-même, le réseau local ou un réseau Tailscale. */
export function isPrivateUrl(url: string): boolean {
  const match = /^https?:\/\/([a-z0-9.-]+)(?::\d+)?(?:\/|$)/i.exec(url);
  if (!match) return false;
  const host = match[1].toLowerCase();
  return (
    host === 'localhost' ||
    isPrivateIpv4(host) ||
    /^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/.test(host)
  );
}
