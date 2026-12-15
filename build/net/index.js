var __require = typeof require !== "undefined" ? require : (await import("node:module")).createRequire(import.meta.url);
// src/net/addresses.ts
var { isIPv4, isIPv6 } = __require("node:net");
var BLOCKED_V4 = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
  ["168.63.129.16", 32]
];
var v4ToNumber = (address) => address.split(".").reduce((value, octet) => value * 256 + Number(octet), 0);
var BLOCKED_V4_RANGES = BLOCKED_V4.map(([network, prefix]) => {
  const start = v4ToNumber(network);
  return { start, end: start + 2 ** (32 - prefix) - 1 };
});
var isPublicV4 = (value) => !BLOCKED_V4_RANGES.some(({ start, end }) => value >= start && value <= end);
var v6Groups = (address) => {
  if (!isIPv6(address))
    return null;
  let text = address.toLowerCase();
  const dotted = text.match(/(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (dotted) {
    const value = v4ToNumber(dotted);
    const high = Math.floor(value / 65536).toString(16);
    const low = (value % 65536).toString(16);
    text = `${text.slice(0, -dotted.length)}${high}:${low}`;
  }
  const [head = "", tail, extra] = text.split("::");
  if (extra !== undefined)
    return null;
  const parse = (part) => part ? part.split(":").map((group) => Number.parseInt(group, 16)) : [];
  const front = parse(head);
  const back = parse(tail ?? "");
  const missing = 8 - front.length - back.length;
  if (tail === undefined ? missing !== 0 : missing < 1)
    return null;
  const groups = [...front, ...new Array(missing).fill(0), ...back];
  return groups.every((group) => Number.isInteger(group) && group >= 0 && group <= 65535) ? groups : null;
};
var isPublicV6 = (groups) => {
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = groups;
  const embeddedV4 = g6 * 65536 + g7;
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 65535)
    return isPublicV4(embeddedV4);
  if (g0 === 100 && g1 === 65435 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0)
    return isPublicV4(embeddedV4);
  if ((g0 & 57344) !== 8192)
    return false;
  if (g0 === 8193 && g1 < 512)
    return false;
  if (g0 === 8193 && g1 === 3512)
    return false;
  if (g0 === 16383 && g1 < 4096)
    return false;
  if (g0 === 8194)
    return false;
  return true;
};
var isPublicAddress = (address) => {
  if (address.includes("%"))
    return false;
  if (isIPv4(address))
    return isPublicV4(v4ToNumber(address));
  const groups = v6Groups(address);
  return groups ? isPublicV6(groups) : false;
};
var PRIVATE_TLDS = new Set([
  "arpa",
  "corp",
  "default",
  "home",
  "internal",
  "intranet",
  "invalid",
  "lan",
  "local",
  "localdomain",
  "localhost",
  "private",
  "svc"
]);
var METADATA_NAMES = ["metadata.goog"];
var isLocalHostname = (host) => {
  if (!host.includes("."))
    return true;
  if (METADATA_NAMES.some((name) => host === name || host.endsWith(`.${name}`)))
    return true;
  return PRIVATE_TLDS.has(host.slice(host.lastIndexOf(".") + 1));
};
// src/net/errors.ts
class SafeFetchError extends Error {
  code;
  status;
  constructor(code, message, options = {}) {
    super(message, { cause: options.cause });
    this.name = "SafeFetchError";
    this.code = code;
    if (options.status !== undefined)
      this.status = options.status;
  }
}
var formatBytes = (bytes) => {
  const MB = 1024 * 1024;
  if (bytes >= MB)
    return `${Number((bytes / MB).toPrecision(3))} MB`;
  if (bytes >= 1024)
    return `${Number((bytes / 1024).toPrecision(3))} KB`;
  return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
};
var formatSeconds = (ms) => {
  const seconds = Number((ms / 1000).toPrecision(2));
  return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
};
// src/net/host.ts
var { lookup } = __require("node:dns/promises");
var { isIP: isIP2 } = __require("node:net");
var { networkInterfaces } = __require("node:os");

// src/net/url.ts
var { isIP } = __require("node:net");
var bareHost = (hostname) => hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
var isTrustedHost = (url, trustedHosts) => {
  if (!trustedHosts?.length)
    return false;
  const host = bareHost(url.hostname);
  return trustedHosts.some((trusted) => bareHost(trusted) === host);
};
var STANDARD_PORTS = { "https:": 443, "http:": 80 };
var checkUrl = (raw, policy = {}) => {
  const requireHttps = policy.requireHttps ?? true;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new SafeFetchError("invalid_url", "Enter a valid URL");
  }
  const web = url.protocol === "https:" || url.protocol === "http:";
  const trusted = web && isTrustedHost(url, policy.trustedHosts);
  if (!web || requireHttps && url.protocol !== "https:" && !trusted)
    throw new SafeFetchError("scheme_not_allowed", requireHttps ? "Use an https:// URL" : "Use an http:// or https:// URL");
  if (url.username || url.password)
    throw new SafeFetchError("credentials_in_url", "Remove the user name and password from the URL");
  if (policy.allowQuery === false && /[?#]/.test(url.href))
    throw new SafeFetchError("query_not_allowed", "Remove the ?query and #fragment from the URL");
  if (trusted)
    return url;
  const { allowedPorts } = policy;
  if (url.port && allowedPorts !== "any" && !allowedPorts?.includes(Number(url.port)))
    throw new SafeFetchError("port_not_allowed", `Use the standard ${url.protocol.slice(0, -1)} port (${STANDARD_PORTS[url.protocol]})`);
  const host = bareHost(url.hostname);
  const unreachable = "This address is not reachable";
  if (isIP(host)) {
    if (!policy.allowIpLiterals)
      throw new SafeFetchError("blocked_host", unreachable);
    if (!isPublicAddress(host))
      throw new SafeFetchError("blocked_address", unreachable);
    return url;
  }
  if (isLocalHostname(host))
    throw new SafeFetchError("blocked_host", unreachable);
  return url;
};

// src/net/host.ts
var resolveWithDns = async (hostname) => (await lookup(`${hostname}.`, { all: true })).map(({ address }) => address);
var ownAddresses = null;
var isOwnAddress = (address) => {
  ownAddresses ??= new Set(Object.values(networkInterfaces()).flat().map((entry) => entry?.address.split("%")[0]).filter((entry) => !!entry));
  return ownAddresses.has(address);
};
var UNREACHABLE = "This address is not reachable";
var assertPublicHost = async (host, { resolve = resolveWithDns } = {}) => {
  const name = bareHost(typeof host === "string" ? host : host.hostname);
  let addresses;
  if (isIP2(name))
    addresses = [name];
  else {
    if (isLocalHostname(name))
      throw new SafeFetchError("blocked_host", UNREACHABLE);
    try {
      addresses = await resolve(name);
    } catch (err) {
      throw new SafeFetchError("dns_failed", "The host name could not be resolved", { cause: err });
    }
  }
  if (addresses.length === 0)
    throw new SafeFetchError("dns_failed", "The host name could not be resolved");
  if (!addresses.every((address) => isPublicAddress(address) && !isOwnAddress(address)))
    throw new SafeFetchError("blocked_address", UNREACHABLE);
  return [
    ...addresses.filter((address) => isIP2(address) === 4),
    ...addresses.filter((address) => isIP2(address) === 6)
  ];
};
// src/net/transport.ts
var { request: httpRequest } = __require("node:http");
var { request: httpsRequest } = __require("node:https");
var { isIP: isIP3 } = __require("node:net");
var { pipeline } = __require("node:stream");
var { createBrotliDecompress, createGunzip, createInflate } = __require("node:zlib");
var pinnedLookup = (addresses) => {
  const entries = addresses.map((address) => ({
    address,
    family: isIP3(address)
  }));
  return (_hostname, options, callback) => {
    const family = options.family === "IPv4" ? 4 : options.family === "IPv6" ? 6 : options.family;
    const matching = family === 4 || family === 6 ? entries.filter((entry) => entry.family === family) : entries;
    const first = matching[0];
    if (!first)
      callback(new Error("No checked address"), "", 4);
    else if (options.all)
      callback(null, matching);
    else
      callback(null, first.address, first.family);
  };
};
var decode = (body, encoding) => {
  const done = () => {};
  switch (encoding) {
    case "":
    case "identity":
      return body;
    case "gzip":
    case "x-gzip":
      return pipeline(body, createGunzip(), done);
    case "deflate":
      return pipeline(body, createInflate(), done);
    case "br":
      return pipeline(body, createBrotliDecompress(), done);
    default:
      throw new Error(`Unsupported content encoding: ${encoding}`);
  }
};
var toHeaders = (incoming) => {
  const headers = new Headers;
  for (const [name, value] of Object.entries(incoming)) {
    if (value === undefined)
      continue;
    for (const item of Array.isArray(value) ? value : [value])
      headers.append(name, item);
  }
  return headers;
};
var nodeTransport = ({
  url,
  addresses,
  method,
  headers,
  body,
  signal
}) => new Promise((resolve, reject) => {
  const secure = url.protocol === "https:";
  const host = bareHost(url.hostname);
  const request = (secure ? httpsRequest : httpRequest)({
    protocol: url.protocol,
    hostname: host,
    port: url.port || (secure ? 443 : 80),
    path: `${url.pathname}${url.search}`,
    method,
    headers: { ...headers, host: url.host },
    agent: false,
    ...addresses ? { lookup: pinnedLookup(addresses) } : {},
    ...secure ? {
      rejectUnauthorized: true,
      ...isIP3(host) ? {} : { servername: host }
    } : {}
  }, (response) => {
    try {
      resolve({
        status: response.statusCode ?? 0,
        headers: toHeaders(response.headers),
        body: decode(response, String(response.headers["content-encoding"] ?? "").trim().toLowerCase()),
        close: () => request.destroy()
      });
    } catch (err) {
      request.destroy();
      reject(err);
    }
  });
  signal.addEventListener("abort", () => request.destroy(), { once: true });
  request.on("error", reject);
  request.end(body);
});

// src/net/safeFetch.ts
var DEFAULT_TIMEOUT_MS = 1e4;
var DEFAULT_MAX_BYTES = 1024 * 1024;
var DEFAULT_HEADERS = {
  accept: "*/*",
  "user-agent": "Mozilla/5.0 (compatible; OmniFetch/1.0; +https://omni.dev)"
};
var ACCEPT_ENCODING = "gzip, deflate, br";
var CREDENTIAL_HEADERS = ["authorization", "cookie", "proxy-authorization"];
var REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
var untilAborted = (promise, signal, timedOut) => new Promise((resolve, reject) => {
  const onAbort = () => reject(timedOut());
  if (signal.aborted) {
    onAbort();
    return;
  }
  signal.addEventListener("abort", onAbort, { once: true });
  promise.then(resolve, reject).finally(() => {
    signal.removeEventListener("abort", onAbort);
  });
});
var readBody = async (response, { maxBytes, truncate }, signal, stopped) => {
  const tooLarge = () => new SafeFetchError("too_large", `The response is larger than ${formatBytes(maxBytes)}`);
  const declared = Number(response.headers.get("content-length") ?? "");
  if (!truncate && Number.isFinite(declared) && declared > maxBytes)
    throw tooLarge();
  const chunks = [];
  let total = 0;
  let truncated = false;
  const iterator = response.body[Symbol.asyncIterator]();
  for (;; ) {
    const { done, value } = await untilAborted(iterator.next(), signal, stopped);
    if (done)
      break;
    if (total + value.byteLength > maxBytes) {
      if (!truncate)
        throw tooLarge();
      chunks.push(value.subarray(0, maxBytes - total));
      total = maxBytes;
      truncated = true;
      break;
    }
    total += value.byteLength;
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes, truncated };
};
var charsetOf = (contentType) => contentType.match(/charset\s*=\s*["']?([\w.:-]+)/i)?.[1]?.toLowerCase() ?? null;
var decodeText = (bytes, charset) => {
  try {
    return new TextDecoder(charset ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
};
var matchesType = (mediaType, patterns) => patterns.some((pattern) => {
  const wanted = pattern.toLowerCase();
  return wanted.endsWith("/*") ? mediaType.startsWith(wanted.slice(0, -1)) : mediaType === wanted;
});
var withoutHeaders = (headers, names) => Object.fromEntries(Object.entries(headers).filter(([name]) => !names.includes(name)));
var requestHeaders = (headers) => {
  const merged = { ...DEFAULT_HEADERS };
  for (const [name, value] of Object.entries(headers ?? {}))
    merged[name.toLowerCase()] = value;
  delete merged.host;
  delete merged["content-length"];
  merged["accept-encoding"] = ACCEPT_ENCODING;
  return merged;
};
var safeFetch = async (input, options = {}) => {
  const {
    maxRedirects = 0,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = DEFAULT_MAX_BYTES,
    truncate = false,
    requireOk = false,
    contentTypes,
    resolve = resolveWithDns,
    transport = nodeTransport
  } = options;
  let url = checkUrl(input, options);
  let trusted = isTrustedHost(url, options.trustedHosts);
  let method = (options.method ?? "GET").toUpperCase();
  let body = typeof options.body === "string" ? new TextEncoder().encode(options.body) : options.body;
  let headers = requestHeaders(options.headers);
  const deadline = new AbortController;
  const timer = setTimeout(() => deadline.abort(), timeoutMs);
  const signal = options.signal ? AbortSignal.any([deadline.signal, options.signal]) : deadline.signal;
  const stopped = () => options.signal?.aborted && !deadline.signal.aborted ? new SafeFetchError("aborted", "The request was stopped") : new SafeFetchError("timeout", `The address did not answer within ${formatSeconds(timeoutMs)}`);
  let response = null;
  try {
    for (let redirects = 0;; redirects++) {
      const addresses = trusted ? null : await untilAborted(assertPublicHost(url, { resolve }), signal, stopped);
      response = await untilAborted(transport({
        url,
        addresses,
        method,
        headers: {
          ...headers,
          ...body ? { "content-length": String(body.byteLength) } : {}
        },
        body,
        signal
      }), signal, stopped);
      const { status } = response;
      if (status < 300 || status >= 400)
        break;
      const location = response.headers.get("location");
      response.close();
      response = null;
      if (maxRedirects === 0)
        throw new SafeFetchError("redirect", "The address redirected; use its final URL", { status });
      if (!REDIRECT_STATUSES.has(status) || !location)
        throw new SafeFetchError("bad_status", `The address answered with status ${status}`, { status });
      if (redirects >= maxRedirects)
        throw new SafeFetchError("too_many_redirects", "The address redirected too many times", { status });
      let next;
      try {
        next = new URL(location, url);
      } catch {
        throw new SafeFetchError("invalid_url", "The address redirected to an invalid URL");
      }
      next = checkUrl(next, trusted ? options : { ...options, trustedHosts: undefined });
      trusted = trusted && isTrustedHost(next, options.trustedHosts);
      if (next.origin !== url.origin)
        headers = withoutHeaders(headers, CREDENTIAL_HEADERS);
      if (status === 303 && method !== "HEAD" || (status === 301 || status === 302) && method === "POST") {
        method = "GET";
        body = undefined;
        headers = withoutHeaders(headers, ["content-type"]);
      }
      url = next;
    }
    const { status } = response;
    if (requireOk && (status < 200 || status >= 300))
      throw new SafeFetchError("bad_status", `The address answered with status ${status}`, { status });
    const rawType = response.headers.get("content-type") ?? "";
    const contentType = rawType.split(";")[0]?.trim().toLowerCase() ?? "";
    if (contentTypes && !matchesType(contentType, contentTypes))
      throw new SafeFetchError("content_type", "The address returned a kind of content that cannot be read here", { status });
    const cap = typeof maxBytes === "function" ? maxBytes(contentType) : maxBytes;
    const { bytes, truncated } = method === "HEAD" ? { bytes: new Uint8Array, truncated: false } : await readBody(response, { maxBytes: cap, truncate }, signal, stopped);
    const charset = charsetOf(rawType);
    return {
      status,
      headers: response.headers,
      url,
      contentType,
      charset,
      body: bytes,
      truncated,
      text: () => decodeText(bytes, charset)
    };
  } catch (err) {
    if (err instanceof SafeFetchError)
      throw err;
    if (signal.aborted)
      throw stopped();
    throw new SafeFetchError("network", "The address could not be reached", {
      cause: err
    });
  } finally {
    clearTimeout(timer);
    response?.close();
  }
};
export {
  SafeFetchError,
  assertPublicHost,
  checkUrl,
  isPublicAddress,
  pinnedLookup,
  safeFetch
};
