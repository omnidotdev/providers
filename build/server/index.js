var __require = typeof require !== "undefined" ? require : (await import("node:module")).createRequire(import.meta.url);
// src/server/headers.ts
var SECURITY_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-XSS-Protection": "1; mode=block",
  "Referrer-Policy": "strict-origin-when-cross-origin"
};
var headers_default = SECURITY_HEADERS;
// src/server/identity.ts
var { isIP } = __require("node:net");
var DEFAULT_TRUSTED_PROXY_HOPS = 1;
var csvEntries = (value) => (value ?? "").split(",").map((entry) => entry.trim()).filter((entry) => entry.length > 0);
var rightmostUntrusted = (value, hops) => {
  const entries = csvEntries(value);
  if (entries.length === 0)
    return;
  return entries[Math.max(0, entries.length - hops)];
};
var normalizeHops = (hops) => Number.isInteger(hops) && hops > 0 ? hops : 0;
var clientIp = ({
  headers,
  socketIp,
  trustProxy = true,
  trustedProxyHops = DEFAULT_TRUSTED_PROXY_HOPS
}) => {
  const hops = trustProxy ? normalizeHops(trustedProxyHops) : 0;
  if (hops > 0) {
    const forwarded = rightmostUntrusted(headers.get("x-forwarded-for"), hops);
    if (forwarded)
      return forwarded;
  }
  const socket = socketIp?.trim();
  if (socket)
    return socket;
  return "unknown";
};
var ipv6Groups = (ip) => {
  if (isIP(ip) !== 6)
    return null;
  let text = ip;
  const tail = text.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (tail) {
    const [a = 0, b = 0, c = 0, d = 0] = tail.slice(1).map(Number);
    text = `${text.slice(0, tail.index)}${(a << 8 | b).toString(16)}:${(c << 8 | d).toString(16)}`;
  }
  const [head = "", rest] = text.split("::");
  const front = head ? head.split(":") : [];
  const back = rest ? rest.split(":") : [];
  const zeros = rest === undefined ? [] : Array(8 - front.length - back.length).fill("0");
  return [...front, ...zeros, ...back].map((group) => Number.parseInt(group, 16));
};
var rateLimitAddress = (ip) => {
  const address = ip.replace(/%.*$/, "");
  const groups = ipv6Groups(address);
  if (!groups)
    return ip;
  const mapped = groups.slice(0, 6).join(",") === "0,0,0,0,0,65535";
  if (mapped) {
    const [high = 0, low = 0] = groups.slice(6);
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
  }
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(":")}::/64`;
};
var clientIpKey = (source) => `ip:${rateLimitAddress(clientIp(source))}`;
var identityKey = ({
  verifiedSubject,
  ...source
}) => {
  const subject = verifiedSubject?.trim();
  if (subject)
    return `user:${subject}`;
  return clientIpKey(source);
};
export {
  DEFAULT_TRUSTED_PROXY_HOPS,
  headers_default as SECURITY_HEADERS,
  clientIp,
  clientIpKey,
  identityKey,
  rateLimitAddress
};
