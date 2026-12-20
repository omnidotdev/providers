// node_modules/jose/dist/webapi/lib/buffer_utils.js
var encoder = new TextEncoder;
var decoder = new TextDecoder;
var MAX_INT32 = 2 ** 32;
function concat(...buffers) {
  const size = buffers.reduce((acc, { length }) => acc + length, 0);
  const buf = new Uint8Array(size);
  let i = 0;
  for (const buffer of buffers) {
    buf.set(buffer, i);
    i += buffer.length;
  }
  return buf;
}
function encode(string) {
  const bytes = new Uint8Array(string.length);
  for (let i = 0;i < string.length; i++) {
    const code = string.charCodeAt(i);
    if (code > 127) {
      throw new TypeError("non-ASCII string encountered in encode()");
    }
    bytes[i] = code;
  }
  return bytes;
}

// node_modules/jose/dist/webapi/lib/base64.js
function decodeBase64(encoded) {
  if (Uint8Array.fromBase64) {
    return Uint8Array.fromBase64(encoded);
  }
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0;i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// node_modules/jose/dist/webapi/util/base64url.js
function decode(input) {
  if (Uint8Array.fromBase64) {
    return Uint8Array.fromBase64(typeof input === "string" ? input : decoder.decode(input), {
      alphabet: "base64url"
    });
  }
  let encoded = input;
  if (encoded instanceof Uint8Array) {
    encoded = decoder.decode(encoded);
  }
  encoded = encoded.replace(/-/g, "+").replace(/_/g, "/");
  try {
    return decodeBase64(encoded);
  } catch {
    throw new TypeError("The input to be decoded is not correctly encoded.");
  }
}

// node_modules/jose/dist/webapi/util/errors.js
class JOSEError extends Error {
  static code = "ERR_JOSE_GENERIC";
  code = "ERR_JOSE_GENERIC";
  constructor(message, options) {
    super(message, options);
    this.name = this.constructor.name;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

class JWTClaimValidationFailed extends JOSEError {
  static code = "ERR_JWT_CLAIM_VALIDATION_FAILED";
  code = "ERR_JWT_CLAIM_VALIDATION_FAILED";
  claim;
  reason;
  payload;
  constructor(message, payload, claim = "unspecified", reason = "unspecified") {
    super(message, { cause: { claim, reason, payload } });
    this.claim = claim;
    this.reason = reason;
    this.payload = payload;
  }
}

class JWTExpired extends JOSEError {
  static code = "ERR_JWT_EXPIRED";
  code = "ERR_JWT_EXPIRED";
  claim;
  reason;
  payload;
  constructor(message, payload, claim = "unspecified", reason = "unspecified") {
    super(message, { cause: { claim, reason, payload } });
    this.claim = claim;
    this.reason = reason;
    this.payload = payload;
  }
}

class JOSEAlgNotAllowed extends JOSEError {
  static code = "ERR_JOSE_ALG_NOT_ALLOWED";
  code = "ERR_JOSE_ALG_NOT_ALLOWED";
}

class JOSENotSupported extends JOSEError {
  static code = "ERR_JOSE_NOT_SUPPORTED";
  code = "ERR_JOSE_NOT_SUPPORTED";
}
class JWSInvalid extends JOSEError {
  static code = "ERR_JWS_INVALID";
  code = "ERR_JWS_INVALID";
}

class JWTInvalid extends JOSEError {
  static code = "ERR_JWT_INVALID";
  code = "ERR_JWT_INVALID";
}
class JWKSInvalid extends JOSEError {
  static code = "ERR_JWKS_INVALID";
  code = "ERR_JWKS_INVALID";
}

class JWKSNoMatchingKey extends JOSEError {
  static code = "ERR_JWKS_NO_MATCHING_KEY";
  code = "ERR_JWKS_NO_MATCHING_KEY";
  constructor(message = "no applicable key found in the JSON Web Key Set", options) {
    super(message, options);
  }
}

class JWKSMultipleMatchingKeys extends JOSEError {
  [Symbol.asyncIterator];
  static code = "ERR_JWKS_MULTIPLE_MATCHING_KEYS";
  code = "ERR_JWKS_MULTIPLE_MATCHING_KEYS";
  constructor(message = "multiple matching keys found in the JSON Web Key Set", options) {
    super(message, options);
  }
}

class JWKSTimeout extends JOSEError {
  static code = "ERR_JWKS_TIMEOUT";
  code = "ERR_JWKS_TIMEOUT";
  constructor(message = "request timed out", options) {
    super(message, options);
  }
}

class JWSSignatureVerificationFailed extends JOSEError {
  static code = "ERR_JWS_SIGNATURE_VERIFICATION_FAILED";
  code = "ERR_JWS_SIGNATURE_VERIFICATION_FAILED";
  constructor(message = "signature verification failed", options) {
    super(message, options);
  }
}

// node_modules/jose/dist/webapi/lib/crypto_key.js
var unusable = (name, prop = "algorithm.name") => new TypeError(`CryptoKey does not support this operation, its ${prop} must be ${name}`);
var isAlgorithm = (algorithm, name) => algorithm.name === name;
function getHashLength(hash) {
  return parseInt(hash.name.slice(4), 10);
}
function getNamedCurve(alg) {
  switch (alg) {
    case "ES256":
      return "P-256";
    case "ES384":
      return "P-384";
    case "ES512":
      return "P-521";
    default:
      throw new Error("unreachable");
  }
}
function checkUsage(key, usage) {
  if (usage && !key.usages.includes(usage)) {
    throw new TypeError(`CryptoKey does not support this operation, its usages must include ${usage}.`);
  }
}
function checkSigCryptoKey(key, alg, usage) {
  switch (alg) {
    case "HS256":
    case "HS384":
    case "HS512": {
      if (!isAlgorithm(key.algorithm, "HMAC"))
        throw unusable("HMAC");
      const expected = parseInt(alg.slice(2), 10);
      const actual = getHashLength(key.algorithm.hash);
      if (actual !== expected)
        throw unusable(`SHA-${expected}`, "algorithm.hash");
      break;
    }
    case "RS256":
    case "RS384":
    case "RS512": {
      if (!isAlgorithm(key.algorithm, "RSASSA-PKCS1-v1_5"))
        throw unusable("RSASSA-PKCS1-v1_5");
      const expected = parseInt(alg.slice(2), 10);
      const actual = getHashLength(key.algorithm.hash);
      if (actual !== expected)
        throw unusable(`SHA-${expected}`, "algorithm.hash");
      break;
    }
    case "PS256":
    case "PS384":
    case "PS512": {
      if (!isAlgorithm(key.algorithm, "RSA-PSS"))
        throw unusable("RSA-PSS");
      const expected = parseInt(alg.slice(2), 10);
      const actual = getHashLength(key.algorithm.hash);
      if (actual !== expected)
        throw unusable(`SHA-${expected}`, "algorithm.hash");
      break;
    }
    case "Ed25519":
    case "EdDSA": {
      if (!isAlgorithm(key.algorithm, "Ed25519"))
        throw unusable("Ed25519");
      break;
    }
    case "ML-DSA-44":
    case "ML-DSA-65":
    case "ML-DSA-87": {
      if (!isAlgorithm(key.algorithm, alg))
        throw unusable(alg);
      break;
    }
    case "ES256":
    case "ES384":
    case "ES512": {
      if (!isAlgorithm(key.algorithm, "ECDSA"))
        throw unusable("ECDSA");
      const expected = getNamedCurve(alg);
      const actual = key.algorithm.namedCurve;
      if (actual !== expected)
        throw unusable(expected, "algorithm.namedCurve");
      break;
    }
    default:
      throw new TypeError("CryptoKey does not support this operation");
  }
  checkUsage(key, usage);
}

// node_modules/jose/dist/webapi/lib/invalid_key_input.js
function message(msg, actual, ...types) {
  types = types.filter(Boolean);
  if (types.length > 2) {
    const last = types.pop();
    msg += `one of type ${types.join(", ")}, or ${last}.`;
  } else if (types.length === 2) {
    msg += `one of type ${types[0]} or ${types[1]}.`;
  } else {
    msg += `of type ${types[0]}.`;
  }
  if (actual == null) {
    msg += ` Received ${actual}`;
  } else if (typeof actual === "function" && actual.name) {
    msg += ` Received function ${actual.name}`;
  } else if (typeof actual === "object" && actual != null) {
    if (actual.constructor?.name) {
      msg += ` Received an instance of ${actual.constructor.name}`;
    }
  }
  return msg;
}
var invalidKeyInput = (actual, ...types) => message("Key must be ", actual, ...types);
var withAlg = (alg, actual, ...types) => message(`Key for the ${alg} algorithm must be `, actual, ...types);

// node_modules/jose/dist/webapi/lib/is_key_like.js
var isCryptoKey = (key) => {
  if (key?.[Symbol.toStringTag] === "CryptoKey")
    return true;
  try {
    return key instanceof CryptoKey;
  } catch {
    return false;
  }
};
var isKeyObject = (key) => key?.[Symbol.toStringTag] === "KeyObject";
var isKeyLike = (key) => isCryptoKey(key) || isKeyObject(key);

// node_modules/jose/dist/webapi/lib/is_disjoint.js
function isDisjoint(...headers) {
  const sources = headers.filter(Boolean);
  if (sources.length === 0 || sources.length === 1) {
    return true;
  }
  let acc;
  for (const header of sources) {
    const parameters = Object.keys(header);
    if (!acc || acc.size === 0) {
      acc = new Set(parameters);
      continue;
    }
    for (const parameter of parameters) {
      if (acc.has(parameter)) {
        return false;
      }
      acc.add(parameter);
    }
  }
  return true;
}

// node_modules/jose/dist/webapi/lib/is_object.js
var isObjectLike = (value) => typeof value === "object" && value !== null;
function isObject(input) {
  if (!isObjectLike(input) || Object.prototype.toString.call(input) !== "[object Object]") {
    return false;
  }
  if (Object.getPrototypeOf(input) === null) {
    return true;
  }
  let proto = input;
  while (Object.getPrototypeOf(proto) !== null) {
    proto = Object.getPrototypeOf(proto);
  }
  return Object.getPrototypeOf(input) === proto;
}

// node_modules/jose/dist/webapi/lib/check_key_length.js
function checkKeyLength(alg, key) {
  if (alg.startsWith("RS") || alg.startsWith("PS")) {
    const { modulusLength } = key.algorithm;
    if (typeof modulusLength !== "number" || modulusLength < 2048) {
      throw new TypeError(`${alg} requires key modulusLength to be 2048 bits or larger`);
    }
  }
}

// node_modules/jose/dist/webapi/lib/jwk_to_key.js
function subtleMapping(jwk) {
  let algorithm;
  let keyUsages;
  switch (jwk.kty) {
    case "AKP": {
      switch (jwk.alg) {
        case "ML-DSA-44":
        case "ML-DSA-65":
        case "ML-DSA-87":
          algorithm = { name: jwk.alg };
          keyUsages = jwk.priv ? ["sign"] : ["verify"];
          break;
        default:
          throw new JOSENotSupported('Invalid or unsupported JWK "alg" (Algorithm) Parameter value');
      }
      break;
    }
    case "RSA": {
      switch (jwk.alg) {
        case "PS256":
        case "PS384":
        case "PS512":
          algorithm = { name: "RSA-PSS", hash: `SHA-${jwk.alg.slice(-3)}` };
          keyUsages = jwk.d ? ["sign"] : ["verify"];
          break;
        case "RS256":
        case "RS384":
        case "RS512":
          algorithm = { name: "RSASSA-PKCS1-v1_5", hash: `SHA-${jwk.alg.slice(-3)}` };
          keyUsages = jwk.d ? ["sign"] : ["verify"];
          break;
        case "RSA-OAEP":
        case "RSA-OAEP-256":
        case "RSA-OAEP-384":
        case "RSA-OAEP-512":
          algorithm = {
            name: "RSA-OAEP",
            hash: `SHA-${parseInt(jwk.alg.slice(-3), 10) || 1}`
          };
          keyUsages = jwk.d ? ["decrypt", "unwrapKey"] : ["encrypt", "wrapKey"];
          break;
        default:
          throw new JOSENotSupported('Invalid or unsupported JWK "alg" (Algorithm) Parameter value');
      }
      break;
    }
    case "EC": {
      switch (jwk.alg) {
        case "ES256":
          algorithm = { name: "ECDSA", namedCurve: "P-256" };
          keyUsages = jwk.d ? ["sign"] : ["verify"];
          break;
        case "ES384":
          algorithm = { name: "ECDSA", namedCurve: "P-384" };
          keyUsages = jwk.d ? ["sign"] : ["verify"];
          break;
        case "ES512":
          algorithm = { name: "ECDSA", namedCurve: "P-521" };
          keyUsages = jwk.d ? ["sign"] : ["verify"];
          break;
        case "ECDH-ES":
        case "ECDH-ES+A128KW":
        case "ECDH-ES+A192KW":
        case "ECDH-ES+A256KW":
          algorithm = { name: "ECDH", namedCurve: jwk.crv };
          keyUsages = jwk.d ? ["deriveBits"] : [];
          break;
        default:
          throw new JOSENotSupported('Invalid or unsupported JWK "alg" (Algorithm) Parameter value');
      }
      break;
    }
    case "OKP": {
      switch (jwk.alg) {
        case "Ed25519":
        case "EdDSA":
          algorithm = { name: "Ed25519" };
          keyUsages = jwk.d ? ["sign"] : ["verify"];
          break;
        case "ECDH-ES":
        case "ECDH-ES+A128KW":
        case "ECDH-ES+A192KW":
        case "ECDH-ES+A256KW":
          algorithm = { name: jwk.crv };
          keyUsages = jwk.d ? ["deriveBits"] : [];
          break;
        default:
          throw new JOSENotSupported('Invalid or unsupported JWK "alg" (Algorithm) Parameter value');
      }
      break;
    }
    default:
      throw new JOSENotSupported('Invalid or unsupported JWK "kty" (Key Type) Parameter value');
  }
  return { algorithm, keyUsages };
}
async function jwkToKey(jwk) {
  if (!jwk.alg) {
    throw new TypeError('"alg" argument is required when "jwk.alg" is not present');
  }
  const { algorithm, keyUsages } = subtleMapping(jwk);
  const keyData = { ...jwk };
  if (keyData.kty !== "AKP") {
    delete keyData.alg;
  }
  delete keyData.use;
  return crypto.subtle.importKey("jwk", keyData, algorithm, jwk.ext ?? (jwk.d || jwk.priv ? false : true), jwk.key_ops ?? keyUsages);
}

// node_modules/jose/dist/webapi/key/import.js
async function importJWK(jwk, alg, options) {
  if (!isObject(jwk)) {
    throw new TypeError("JWK must be an object");
  }
  let ext;
  alg ??= jwk.alg;
  ext ??= options?.extractable ?? jwk.ext;
  switch (jwk.kty) {
    case "oct":
      if (typeof jwk.k !== "string" || !jwk.k) {
        throw new TypeError('missing "k" (Key Value) Parameter value');
      }
      return decode(jwk.k);
    case "RSA":
      if ("oth" in jwk && jwk.oth !== undefined) {
        throw new JOSENotSupported('RSA JWK "oth" (Other Primes Info) Parameter value is not supported');
      }
      return jwkToKey({ ...jwk, alg, ext });
    case "AKP": {
      if (typeof jwk.alg !== "string" || !jwk.alg) {
        throw new TypeError('missing "alg" (Algorithm) Parameter value');
      }
      if (alg !== undefined && alg !== jwk.alg) {
        throw new TypeError("JWK alg and alg option value mismatch");
      }
      return jwkToKey({ ...jwk, ext });
    }
    case "EC":
    case "OKP":
      return jwkToKey({ ...jwk, alg, ext });
    default:
      throw new JOSENotSupported('Unsupported "kty" (Key Type) Parameter value');
  }
}

// node_modules/jose/dist/webapi/lib/validate_crit.js
function validateCrit(Err, recognizedDefault, recognizedOption, protectedHeader, joseHeader) {
  if (joseHeader.crit !== undefined && protectedHeader?.crit === undefined) {
    throw new Err('"crit" (Critical) Header Parameter MUST be integrity protected');
  }
  if (!protectedHeader || protectedHeader.crit === undefined) {
    return new Set;
  }
  if (!Array.isArray(protectedHeader.crit) || protectedHeader.crit.length === 0 || protectedHeader.crit.some((input) => typeof input !== "string" || input.length === 0)) {
    throw new Err('"crit" (Critical) Header Parameter MUST be an array of non-empty strings when present');
  }
  let recognized;
  if (recognizedOption !== undefined) {
    recognized = new Map([...Object.entries(recognizedOption), ...recognizedDefault.entries()]);
  } else {
    recognized = recognizedDefault;
  }
  for (const parameter of protectedHeader.crit) {
    if (!recognized.has(parameter)) {
      throw new JOSENotSupported(`Extension Header Parameter "${parameter}" is not recognized`);
    }
    if (joseHeader[parameter] === undefined) {
      throw new Err(`Extension Header Parameter "${parameter}" is missing`);
    }
    if (recognized.get(parameter) && protectedHeader[parameter] === undefined) {
      throw new Err(`Extension Header Parameter "${parameter}" MUST be integrity protected`);
    }
  }
  return new Set(protectedHeader.crit);
}

// node_modules/jose/dist/webapi/lib/validate_algorithms.js
function validateAlgorithms(option, algorithms) {
  if (algorithms !== undefined && (!Array.isArray(algorithms) || algorithms.some((s) => typeof s !== "string"))) {
    throw new TypeError(`"${option}" option must be an array of strings`);
  }
  if (!algorithms) {
    return;
  }
  return new Set(algorithms);
}

// node_modules/jose/dist/webapi/lib/is_jwk.js
var isJWK = (key) => isObject(key) && typeof key.kty === "string";
var isPrivateJWK = (key) => key.kty !== "oct" && (key.kty === "AKP" && typeof key.priv === "string" || typeof key.d === "string");
var isPublicJWK = (key) => key.kty !== "oct" && key.d === undefined && key.priv === undefined;
var isSecretJWK = (key) => key.kty === "oct" && typeof key.k === "string";

// node_modules/jose/dist/webapi/lib/normalize_key.js
var cache;
var handleJWK = async (key, jwk, alg, freeze = false) => {
  cache ||= new WeakMap;
  let cached = cache.get(key);
  if (cached?.[alg]) {
    return cached[alg];
  }
  const cryptoKey = await jwkToKey({ ...jwk, alg });
  if (freeze)
    Object.freeze(key);
  if (!cached) {
    cache.set(key, { [alg]: cryptoKey });
  } else {
    cached[alg] = cryptoKey;
  }
  return cryptoKey;
};
var handleKeyObject = (keyObject, alg) => {
  cache ||= new WeakMap;
  let cached = cache.get(keyObject);
  if (cached?.[alg]) {
    return cached[alg];
  }
  const isPublic = keyObject.type === "public";
  const extractable = isPublic ? true : false;
  let cryptoKey;
  if (keyObject.asymmetricKeyType === "x25519") {
    switch (alg) {
      case "ECDH-ES":
      case "ECDH-ES+A128KW":
      case "ECDH-ES+A192KW":
      case "ECDH-ES+A256KW":
        break;
      default:
        throw new TypeError("given KeyObject instance cannot be used for this algorithm");
    }
    cryptoKey = keyObject.toCryptoKey(keyObject.asymmetricKeyType, extractable, isPublic ? [] : ["deriveBits"]);
  }
  if (keyObject.asymmetricKeyType === "ed25519") {
    if (alg !== "EdDSA" && alg !== "Ed25519") {
      throw new TypeError("given KeyObject instance cannot be used for this algorithm");
    }
    cryptoKey = keyObject.toCryptoKey(keyObject.asymmetricKeyType, extractable, [
      isPublic ? "verify" : "sign"
    ]);
  }
  switch (keyObject.asymmetricKeyType) {
    case "ml-dsa-44":
    case "ml-dsa-65":
    case "ml-dsa-87": {
      if (alg !== keyObject.asymmetricKeyType.toUpperCase()) {
        throw new TypeError("given KeyObject instance cannot be used for this algorithm");
      }
      cryptoKey = keyObject.toCryptoKey(keyObject.asymmetricKeyType, extractable, [
        isPublic ? "verify" : "sign"
      ]);
    }
  }
  if (keyObject.asymmetricKeyType === "rsa") {
    let hash;
    switch (alg) {
      case "RSA-OAEP":
        hash = "SHA-1";
        break;
      case "RS256":
      case "PS256":
      case "RSA-OAEP-256":
        hash = "SHA-256";
        break;
      case "RS384":
      case "PS384":
      case "RSA-OAEP-384":
        hash = "SHA-384";
        break;
      case "RS512":
      case "PS512":
      case "RSA-OAEP-512":
        hash = "SHA-512";
        break;
      default:
        throw new TypeError("given KeyObject instance cannot be used for this algorithm");
    }
    if (alg.startsWith("RSA-OAEP")) {
      return keyObject.toCryptoKey({
        name: "RSA-OAEP",
        hash
      }, extractable, isPublic ? ["encrypt"] : ["decrypt"]);
    }
    cryptoKey = keyObject.toCryptoKey({
      name: alg.startsWith("PS") ? "RSA-PSS" : "RSASSA-PKCS1-v1_5",
      hash
    }, extractable, [isPublic ? "verify" : "sign"]);
  }
  if (keyObject.asymmetricKeyType === "ec") {
    const nist = new Map([
      ["prime256v1", "P-256"],
      ["secp384r1", "P-384"],
      ["secp521r1", "P-521"]
    ]);
    const namedCurve = nist.get(keyObject.asymmetricKeyDetails?.namedCurve);
    if (!namedCurve) {
      throw new TypeError("given KeyObject instance cannot be used for this algorithm");
    }
    if (alg === "ES256" && namedCurve === "P-256") {
      cryptoKey = keyObject.toCryptoKey({
        name: "ECDSA",
        namedCurve
      }, extractable, [isPublic ? "verify" : "sign"]);
    }
    if (alg === "ES384" && namedCurve === "P-384") {
      cryptoKey = keyObject.toCryptoKey({
        name: "ECDSA",
        namedCurve
      }, extractable, [isPublic ? "verify" : "sign"]);
    }
    if (alg === "ES512" && namedCurve === "P-521") {
      cryptoKey = keyObject.toCryptoKey({
        name: "ECDSA",
        namedCurve
      }, extractable, [isPublic ? "verify" : "sign"]);
    }
    if (alg.startsWith("ECDH-ES")) {
      cryptoKey = keyObject.toCryptoKey({
        name: "ECDH",
        namedCurve
      }, extractable, isPublic ? [] : ["deriveBits"]);
    }
  }
  if (!cryptoKey) {
    throw new TypeError("given KeyObject instance cannot be used for this algorithm");
  }
  if (!cached) {
    cache.set(keyObject, { [alg]: cryptoKey });
  } else {
    cached[alg] = cryptoKey;
  }
  return cryptoKey;
};
async function normalizeKey(key, alg) {
  if (key instanceof Uint8Array) {
    return key;
  }
  if (isCryptoKey(key)) {
    return key;
  }
  if (isKeyObject(key)) {
    if (key.type === "secret") {
      return key.export();
    }
    if ("toCryptoKey" in key && typeof key.toCryptoKey === "function") {
      try {
        return handleKeyObject(key, alg);
      } catch (err) {
        if (err instanceof TypeError) {
          throw err;
        }
      }
    }
    let jwk = key.export({ format: "jwk" });
    return handleJWK(key, jwk, alg);
  }
  if (isJWK(key)) {
    if (key.k) {
      return decode(key.k);
    }
    return handleJWK(key, key, alg, true);
  }
  throw new Error("unreachable");
}

// node_modules/jose/dist/webapi/lib/check_key_type.js
var tag = (key) => key?.[Symbol.toStringTag];
var jwkMatchesOp = (alg, key, usage) => {
  if (key.use !== undefined) {
    let expected;
    switch (usage) {
      case "sign":
      case "verify":
        expected = "sig";
        break;
      case "encrypt":
      case "decrypt":
        expected = "enc";
        break;
    }
    if (key.use !== expected) {
      throw new TypeError(`Invalid key for this operation, its "use" must be "${expected}" when present`);
    }
  }
  if (key.alg !== undefined && key.alg !== alg) {
    throw new TypeError(`Invalid key for this operation, its "alg" must be "${alg}" when present`);
  }
  if (Array.isArray(key.key_ops)) {
    let expectedKeyOp;
    switch (true) {
      case (usage === "sign" || usage === "verify"):
      case alg === "dir":
      case alg.includes("CBC-HS"):
        expectedKeyOp = usage;
        break;
      case alg.startsWith("PBES2"):
        expectedKeyOp = "deriveBits";
        break;
      case /^A\d{3}(?:GCM)?(?:KW)?$/.test(alg):
        if (!alg.includes("GCM") && alg.endsWith("KW")) {
          expectedKeyOp = usage === "encrypt" ? "wrapKey" : "unwrapKey";
        } else {
          expectedKeyOp = usage;
        }
        break;
      case (usage === "encrypt" && alg.startsWith("RSA")):
        expectedKeyOp = "wrapKey";
        break;
      case usage === "decrypt":
        expectedKeyOp = alg.startsWith("RSA") ? "unwrapKey" : "deriveBits";
        break;
    }
    if (expectedKeyOp && key.key_ops?.includes?.(expectedKeyOp) === false) {
      throw new TypeError(`Invalid key for this operation, its "key_ops" must include "${expectedKeyOp}" when present`);
    }
  }
  return true;
};
var symmetricTypeCheck = (alg, key, usage) => {
  if (key instanceof Uint8Array)
    return;
  if (isJWK(key)) {
    if (isSecretJWK(key) && jwkMatchesOp(alg, key, usage))
      return;
    throw new TypeError(`JSON Web Key for symmetric algorithms must have JWK "kty" (Key Type) equal to "oct" and the JWK "k" (Key Value) present`);
  }
  if (!isKeyLike(key)) {
    throw new TypeError(withAlg(alg, key, "CryptoKey", "KeyObject", "JSON Web Key", "Uint8Array"));
  }
  if (key.type !== "secret") {
    throw new TypeError(`${tag(key)} instances for symmetric algorithms must be of type "secret"`);
  }
};
var asymmetricTypeCheck = (alg, key, usage) => {
  if (isJWK(key)) {
    switch (usage) {
      case "decrypt":
      case "sign":
        if (isPrivateJWK(key) && jwkMatchesOp(alg, key, usage))
          return;
        throw new TypeError(`JSON Web Key for this operation must be a private JWK`);
      case "encrypt":
      case "verify":
        if (isPublicJWK(key) && jwkMatchesOp(alg, key, usage))
          return;
        throw new TypeError(`JSON Web Key for this operation must be a public JWK`);
    }
  }
  if (!isKeyLike(key)) {
    throw new TypeError(withAlg(alg, key, "CryptoKey", "KeyObject", "JSON Web Key"));
  }
  if (key.type === "secret") {
    throw new TypeError(`${tag(key)} instances for asymmetric algorithms must not be of type "secret"`);
  }
  if (key.type === "public") {
    switch (usage) {
      case "sign":
        throw new TypeError(`${tag(key)} instances for asymmetric algorithm signing must be of type "private"`);
      case "decrypt":
        throw new TypeError(`${tag(key)} instances for asymmetric algorithm decryption must be of type "private"`);
    }
  }
  if (key.type === "private") {
    switch (usage) {
      case "verify":
        throw new TypeError(`${tag(key)} instances for asymmetric algorithm verifying must be of type "public"`);
      case "encrypt":
        throw new TypeError(`${tag(key)} instances for asymmetric algorithm encryption must be of type "public"`);
    }
  }
};
function checkKeyType(alg, key, usage) {
  switch (alg.substring(0, 2)) {
    case "A1":
    case "A2":
    case "di":
    case "HS":
    case "PB":
      symmetricTypeCheck(alg, key, usage);
      break;
    default:
      asymmetricTypeCheck(alg, key, usage);
  }
}

// node_modules/jose/dist/webapi/lib/subtle_dsa.js
function subtleAlgorithm(alg, algorithm) {
  const hash = `SHA-${alg.slice(-3)}`;
  switch (alg) {
    case "HS256":
    case "HS384":
    case "HS512":
      return { hash, name: "HMAC" };
    case "PS256":
    case "PS384":
    case "PS512":
      return { hash, name: "RSA-PSS", saltLength: parseInt(alg.slice(-3), 10) >> 3 };
    case "RS256":
    case "RS384":
    case "RS512":
      return { hash, name: "RSASSA-PKCS1-v1_5" };
    case "ES256":
    case "ES384":
    case "ES512":
      return { hash, name: "ECDSA", namedCurve: algorithm.namedCurve };
    case "Ed25519":
    case "EdDSA":
      return { name: "Ed25519" };
    case "ML-DSA-44":
    case "ML-DSA-65":
    case "ML-DSA-87":
      return { name: alg };
    default:
      throw new JOSENotSupported(`alg ${alg} is not supported either by JOSE or your javascript runtime`);
  }
}

// node_modules/jose/dist/webapi/lib/get_sign_verify_key.js
async function getSigKey(alg, key, usage) {
  if (key instanceof Uint8Array) {
    if (!alg.startsWith("HS")) {
      throw new TypeError(invalidKeyInput(key, "CryptoKey", "KeyObject", "JSON Web Key"));
    }
    return crypto.subtle.importKey("raw", key, { hash: `SHA-${alg.slice(-3)}`, name: "HMAC" }, false, [usage]);
  }
  checkSigCryptoKey(key, alg, usage);
  return key;
}

// node_modules/jose/dist/webapi/lib/verify.js
async function verify(alg, key, signature, data) {
  const cryptoKey = await getSigKey(alg, key, "verify");
  checkKeyLength(alg, cryptoKey);
  const algorithm = subtleAlgorithm(alg, cryptoKey.algorithm);
  try {
    return await crypto.subtle.verify(algorithm, cryptoKey, signature, data);
  } catch {
    return false;
  }
}

// node_modules/jose/dist/webapi/jws/flattened/verify.js
async function flattenedVerify(jws, key, options) {
  if (!isObject(jws)) {
    throw new JWSInvalid("Flattened JWS must be an object");
  }
  if (jws.protected === undefined && jws.header === undefined) {
    throw new JWSInvalid('Flattened JWS must have either of the "protected" or "header" members');
  }
  if (jws.protected !== undefined && typeof jws.protected !== "string") {
    throw new JWSInvalid("JWS Protected Header incorrect type");
  }
  if (jws.payload === undefined) {
    throw new JWSInvalid("JWS Payload missing");
  }
  if (typeof jws.signature !== "string") {
    throw new JWSInvalid("JWS Signature missing or incorrect type");
  }
  if (jws.header !== undefined && !isObject(jws.header)) {
    throw new JWSInvalid("JWS Unprotected Header incorrect type");
  }
  let parsedProt = {};
  if (jws.protected) {
    try {
      const protectedHeader = decode(jws.protected);
      parsedProt = JSON.parse(decoder.decode(protectedHeader));
    } catch {
      throw new JWSInvalid("JWS Protected Header is invalid");
    }
  }
  if (!isDisjoint(parsedProt, jws.header)) {
    throw new JWSInvalid("JWS Protected and JWS Unprotected Header Parameter names must be disjoint");
  }
  const joseHeader = {
    ...parsedProt,
    ...jws.header
  };
  const extensions = validateCrit(JWSInvalid, new Map([["b64", true]]), options?.crit, parsedProt, joseHeader);
  let b64 = true;
  if (extensions.has("b64")) {
    b64 = parsedProt.b64;
    if (typeof b64 !== "boolean") {
      throw new JWSInvalid('The "b64" (base64url-encode payload) Header Parameter must be a boolean');
    }
  }
  const { alg } = joseHeader;
  if (typeof alg !== "string" || !alg) {
    throw new JWSInvalid('JWS "alg" (Algorithm) Header Parameter missing or invalid');
  }
  const algorithms = options && validateAlgorithms("algorithms", options.algorithms);
  if (algorithms && !algorithms.has(alg)) {
    throw new JOSEAlgNotAllowed('"alg" (Algorithm) Header Parameter value not allowed');
  }
  if (b64) {
    if (typeof jws.payload !== "string") {
      throw new JWSInvalid("JWS Payload must be a string");
    }
  } else if (typeof jws.payload !== "string" && !(jws.payload instanceof Uint8Array)) {
    throw new JWSInvalid("JWS Payload must be a string or an Uint8Array instance");
  }
  let resolvedKey = false;
  if (typeof key === "function") {
    key = await key(parsedProt, jws);
    resolvedKey = true;
  }
  checkKeyType(alg, key, "verify");
  const data = concat(jws.protected !== undefined ? encode(jws.protected) : new Uint8Array, encode("."), typeof jws.payload === "string" ? b64 ? encode(jws.payload) : encoder.encode(jws.payload) : jws.payload);
  let signature;
  try {
    signature = decode(jws.signature);
  } catch {
    throw new JWSInvalid("Failed to base64url decode the signature");
  }
  const k = await normalizeKey(key, alg);
  const verified = await verify(alg, k, signature, data);
  if (!verified) {
    throw new JWSSignatureVerificationFailed;
  }
  let payload;
  if (b64) {
    try {
      payload = decode(jws.payload);
    } catch {
      throw new JWSInvalid("Failed to base64url decode the payload");
    }
  } else if (typeof jws.payload === "string") {
    payload = encoder.encode(jws.payload);
  } else {
    payload = jws.payload;
  }
  const result = { payload };
  if (jws.protected !== undefined) {
    result.protectedHeader = parsedProt;
  }
  if (jws.header !== undefined) {
    result.unprotectedHeader = jws.header;
  }
  if (resolvedKey) {
    return { ...result, key: k };
  }
  return result;
}

// node_modules/jose/dist/webapi/jws/compact/verify.js
async function compactVerify(jws, key, options) {
  if (jws instanceof Uint8Array) {
    jws = decoder.decode(jws);
  }
  if (typeof jws !== "string") {
    throw new JWSInvalid("Compact JWS must be a string or Uint8Array");
  }
  const { 0: protectedHeader, 1: payload, 2: signature, length } = jws.split(".");
  if (length !== 3) {
    throw new JWSInvalid("Invalid Compact JWS");
  }
  const verified = await flattenedVerify({ payload, protected: protectedHeader, signature }, key, options);
  const result = { payload: verified.payload, protectedHeader: verified.protectedHeader };
  if (typeof key === "function") {
    return { ...result, key: verified.key };
  }
  return result;
}

// node_modules/jose/dist/webapi/lib/jwt_claims_set.js
var epoch = (date) => Math.floor(date.getTime() / 1000);
var minute = 60;
var hour = minute * 60;
var day = hour * 24;
var week = day * 7;
var year = day * 365.25;
var REGEX = /^(\+|\-)? ?(\d+|\d+\.\d+) ?(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)(?: (ago|from now))?$/i;
function secs(str) {
  const matched = REGEX.exec(str);
  if (!matched || matched[4] && matched[1]) {
    throw new TypeError("Invalid time period format");
  }
  const value = parseFloat(matched[2]);
  const unit = matched[3].toLowerCase();
  let numericDate;
  switch (unit) {
    case "sec":
    case "secs":
    case "second":
    case "seconds":
    case "s":
      numericDate = Math.round(value);
      break;
    case "minute":
    case "minutes":
    case "min":
    case "mins":
    case "m":
      numericDate = Math.round(value * minute);
      break;
    case "hour":
    case "hours":
    case "hr":
    case "hrs":
    case "h":
      numericDate = Math.round(value * hour);
      break;
    case "day":
    case "days":
    case "d":
      numericDate = Math.round(value * day);
      break;
    case "week":
    case "weeks":
    case "w":
      numericDate = Math.round(value * week);
      break;
    default:
      numericDate = Math.round(value * year);
      break;
  }
  if (matched[1] === "-" || matched[4] === "ago") {
    return -numericDate;
  }
  return numericDate;
}
var normalizeTyp = (value) => {
  if (value.includes("/")) {
    return value.toLowerCase();
  }
  return `application/${value.toLowerCase()}`;
};
var checkAudiencePresence = (audPayload, audOption) => {
  if (typeof audPayload === "string") {
    return audOption.includes(audPayload);
  }
  if (Array.isArray(audPayload)) {
    return audOption.some(Set.prototype.has.bind(new Set(audPayload)));
  }
  return false;
};
function validateClaimsSet(protectedHeader, encodedPayload, options = {}) {
  let payload;
  try {
    payload = JSON.parse(decoder.decode(encodedPayload));
  } catch {}
  if (!isObject(payload)) {
    throw new JWTInvalid("JWT Claims Set must be a top-level JSON object");
  }
  const { typ } = options;
  if (typ && (typeof protectedHeader.typ !== "string" || normalizeTyp(protectedHeader.typ) !== normalizeTyp(typ))) {
    throw new JWTClaimValidationFailed('unexpected "typ" JWT header value', payload, "typ", "check_failed");
  }
  const { requiredClaims = [], issuer, subject, audience, maxTokenAge } = options;
  const presenceCheck = [...requiredClaims];
  if (maxTokenAge !== undefined)
    presenceCheck.push("iat");
  if (audience !== undefined)
    presenceCheck.push("aud");
  if (subject !== undefined)
    presenceCheck.push("sub");
  if (issuer !== undefined)
    presenceCheck.push("iss");
  for (const claim of new Set(presenceCheck.reverse())) {
    if (!(claim in payload)) {
      throw new JWTClaimValidationFailed(`missing required "${claim}" claim`, payload, claim, "missing");
    }
  }
  if (issuer && !(Array.isArray(issuer) ? issuer : [issuer]).includes(payload.iss)) {
    throw new JWTClaimValidationFailed('unexpected "iss" claim value', payload, "iss", "check_failed");
  }
  if (subject && payload.sub !== subject) {
    throw new JWTClaimValidationFailed('unexpected "sub" claim value', payload, "sub", "check_failed");
  }
  if (audience && !checkAudiencePresence(payload.aud, typeof audience === "string" ? [audience] : audience)) {
    throw new JWTClaimValidationFailed('unexpected "aud" claim value', payload, "aud", "check_failed");
  }
  let tolerance;
  switch (typeof options.clockTolerance) {
    case "string":
      tolerance = secs(options.clockTolerance);
      break;
    case "number":
      tolerance = options.clockTolerance;
      break;
    case "undefined":
      tolerance = 0;
      break;
    default:
      throw new TypeError("Invalid clockTolerance option type");
  }
  const { currentDate } = options;
  const now = epoch(currentDate || new Date);
  if ((payload.iat !== undefined || maxTokenAge) && typeof payload.iat !== "number") {
    throw new JWTClaimValidationFailed('"iat" claim must be a number', payload, "iat", "invalid");
  }
  if (payload.nbf !== undefined) {
    if (typeof payload.nbf !== "number") {
      throw new JWTClaimValidationFailed('"nbf" claim must be a number', payload, "nbf", "invalid");
    }
    if (payload.nbf > now + tolerance) {
      throw new JWTClaimValidationFailed('"nbf" claim timestamp check failed', payload, "nbf", "check_failed");
    }
  }
  if (payload.exp !== undefined) {
    if (typeof payload.exp !== "number") {
      throw new JWTClaimValidationFailed('"exp" claim must be a number', payload, "exp", "invalid");
    }
    if (payload.exp <= now - tolerance) {
      throw new JWTExpired('"exp" claim timestamp check failed', payload, "exp", "check_failed");
    }
  }
  if (maxTokenAge) {
    const age = now - payload.iat;
    const max = typeof maxTokenAge === "number" ? maxTokenAge : secs(maxTokenAge);
    if (age - tolerance > max) {
      throw new JWTExpired('"iat" claim timestamp check failed (too far in the past)', payload, "iat", "check_failed");
    }
    if (age < 0 - tolerance) {
      throw new JWTClaimValidationFailed('"iat" claim timestamp check failed (it should be in the past)', payload, "iat", "check_failed");
    }
  }
  return payload;
}

// node_modules/jose/dist/webapi/jwt/verify.js
async function jwtVerify(jwt, key, options) {
  const verified = await compactVerify(jwt, key, options);
  if (verified.protectedHeader.crit?.includes("b64") && verified.protectedHeader.b64 === false) {
    throw new JWTInvalid("JWTs MUST NOT use unencoded payload");
  }
  const payload = validateClaimsSet(verified.protectedHeader, verified.payload, options);
  const result = { payload, protectedHeader: verified.protectedHeader };
  if (typeof key === "function") {
    return { ...result, key: verified.key };
  }
  return result;
}
// node_modules/jose/dist/webapi/jwks/local.js
function getKtyFromAlg(alg) {
  switch (typeof alg === "string" && alg.slice(0, 2)) {
    case "RS":
    case "PS":
      return "RSA";
    case "ES":
      return "EC";
    case "Ed":
      return "OKP";
    case "ML":
      return "AKP";
    default:
      throw new JOSENotSupported('Unsupported "alg" value for a JSON Web Key Set');
  }
}
function isJWKSLike(jwks) {
  return jwks && typeof jwks === "object" && Array.isArray(jwks.keys) && jwks.keys.every(isJWKLike);
}
function isJWKLike(key) {
  return isObject(key);
}

class LocalJWKSet {
  #jwks;
  #cached = new WeakMap;
  constructor(jwks) {
    if (!isJWKSLike(jwks)) {
      throw new JWKSInvalid("JSON Web Key Set malformed");
    }
    this.#jwks = structuredClone(jwks);
  }
  jwks() {
    return this.#jwks;
  }
  async getKey(protectedHeader, token) {
    const { alg, kid } = { ...protectedHeader, ...token?.header };
    const kty = getKtyFromAlg(alg);
    const candidates = this.#jwks.keys.filter((jwk) => {
      let candidate = kty === jwk.kty;
      if (candidate && typeof kid === "string") {
        candidate = kid === jwk.kid;
      }
      if (candidate && (typeof jwk.alg === "string" || kty === "AKP")) {
        candidate = alg === jwk.alg;
      }
      if (candidate && typeof jwk.use === "string") {
        candidate = jwk.use === "sig";
      }
      if (candidate && Array.isArray(jwk.key_ops)) {
        candidate = jwk.key_ops.includes("verify");
      }
      if (candidate) {
        switch (alg) {
          case "ES256":
            candidate = jwk.crv === "P-256";
            break;
          case "ES384":
            candidate = jwk.crv === "P-384";
            break;
          case "ES512":
            candidate = jwk.crv === "P-521";
            break;
          case "Ed25519":
          case "EdDSA":
            candidate = jwk.crv === "Ed25519";
            break;
        }
      }
      return candidate;
    });
    const { 0: jwk, length } = candidates;
    if (length === 0) {
      throw new JWKSNoMatchingKey;
    }
    if (length !== 1) {
      const error = new JWKSMultipleMatchingKeys;
      const _cached = this.#cached;
      error[Symbol.asyncIterator] = async function* () {
        for (const jwk of candidates) {
          try {
            yield await importWithAlgCache(_cached, jwk, alg);
          } catch {}
        }
      };
      throw error;
    }
    return importWithAlgCache(this.#cached, jwk, alg);
  }
}
async function importWithAlgCache(cache, jwk, alg) {
  const cached = cache.get(jwk) || cache.set(jwk, {}).get(jwk);
  if (cached[alg] === undefined) {
    const key = await importJWK({ ...jwk, ext: true }, alg);
    if (key instanceof Uint8Array || key.type !== "public") {
      throw new JWKSInvalid("JSON Web Key Set members must be public keys");
    }
    cached[alg] = key;
  }
  return cached[alg];
}
function createLocalJWKSet(jwks) {
  const set = new LocalJWKSet(jwks);
  const localJWKSet = async (protectedHeader, token) => set.getKey(protectedHeader, token);
  Object.defineProperties(localJWKSet, {
    jwks: {
      value: () => structuredClone(set.jwks()),
      enumerable: false,
      configurable: false,
      writable: false
    }
  });
  return localJWKSet;
}

// node_modules/jose/dist/webapi/jwks/remote.js
function isCloudflareWorkers() {
  return typeof WebSocketPair !== "undefined" || typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers" || typeof EdgeRuntime !== "undefined" && EdgeRuntime === "vercel";
}
var USER_AGENT;
if (typeof navigator === "undefined" || !navigator.userAgent?.startsWith?.("Mozilla/5.0 ")) {
  const NAME = "jose";
  const VERSION = "v6.1.3";
  USER_AGENT = `${NAME}/${VERSION}`;
}
var customFetch = Symbol();
async function fetchJwks(url, headers, signal, fetchImpl = fetch) {
  const response = await fetchImpl(url, {
    method: "GET",
    signal,
    redirect: "manual",
    headers
  }).catch((err) => {
    if (err.name === "TimeoutError") {
      throw new JWKSTimeout;
    }
    throw err;
  });
  if (response.status !== 200) {
    throw new JOSEError("Expected 200 OK from the JSON Web Key Set HTTP response");
  }
  try {
    return await response.json();
  } catch {
    throw new JOSEError("Failed to parse the JSON Web Key Set HTTP response as JSON");
  }
}
var jwksCache = Symbol();
function isFreshJwksCache(input, cacheMaxAge) {
  if (typeof input !== "object" || input === null) {
    return false;
  }
  if (!("uat" in input) || typeof input.uat !== "number" || Date.now() - input.uat >= cacheMaxAge) {
    return false;
  }
  if (!("jwks" in input) || !isObject(input.jwks) || !Array.isArray(input.jwks.keys) || !Array.prototype.every.call(input.jwks.keys, isObject)) {
    return false;
  }
  return true;
}

class RemoteJWKSet {
  #url;
  #timeoutDuration;
  #cooldownDuration;
  #cacheMaxAge;
  #jwksTimestamp;
  #pendingFetch;
  #headers;
  #customFetch;
  #local;
  #cache;
  constructor(url, options) {
    if (!(url instanceof URL)) {
      throw new TypeError("url must be an instance of URL");
    }
    this.#url = new URL(url.href);
    this.#timeoutDuration = typeof options?.timeoutDuration === "number" ? options?.timeoutDuration : 5000;
    this.#cooldownDuration = typeof options?.cooldownDuration === "number" ? options?.cooldownDuration : 30000;
    this.#cacheMaxAge = typeof options?.cacheMaxAge === "number" ? options?.cacheMaxAge : 600000;
    this.#headers = new Headers(options?.headers);
    if (USER_AGENT && !this.#headers.has("User-Agent")) {
      this.#headers.set("User-Agent", USER_AGENT);
    }
    if (!this.#headers.has("accept")) {
      this.#headers.set("accept", "application/json");
      this.#headers.append("accept", "application/jwk-set+json");
    }
    this.#customFetch = options?.[customFetch];
    if (options?.[jwksCache] !== undefined) {
      this.#cache = options?.[jwksCache];
      if (isFreshJwksCache(options?.[jwksCache], this.#cacheMaxAge)) {
        this.#jwksTimestamp = this.#cache.uat;
        this.#local = createLocalJWKSet(this.#cache.jwks);
      }
    }
  }
  pendingFetch() {
    return !!this.#pendingFetch;
  }
  coolingDown() {
    return typeof this.#jwksTimestamp === "number" ? Date.now() < this.#jwksTimestamp + this.#cooldownDuration : false;
  }
  fresh() {
    return typeof this.#jwksTimestamp === "number" ? Date.now() < this.#jwksTimestamp + this.#cacheMaxAge : false;
  }
  jwks() {
    return this.#local?.jwks();
  }
  async getKey(protectedHeader, token) {
    if (!this.#local || !this.fresh()) {
      await this.reload();
    }
    try {
      return await this.#local(protectedHeader, token);
    } catch (err) {
      if (err instanceof JWKSNoMatchingKey) {
        if (this.coolingDown() === false) {
          await this.reload();
          return this.#local(protectedHeader, token);
        }
      }
      throw err;
    }
  }
  async reload() {
    if (this.#pendingFetch && isCloudflareWorkers()) {
      this.#pendingFetch = undefined;
    }
    this.#pendingFetch ||= fetchJwks(this.#url.href, this.#headers, AbortSignal.timeout(this.#timeoutDuration), this.#customFetch).then((json) => {
      this.#local = createLocalJWKSet(json);
      if (this.#cache) {
        this.#cache.uat = Date.now();
        this.#cache.jwks = json;
      }
      this.#jwksTimestamp = Date.now();
      this.#pendingFetch = undefined;
    }).catch((err) => {
      this.#pendingFetch = undefined;
      throw err;
    });
    await this.#pendingFetch;
  }
}
function createRemoteJWKSet(url, options) {
  const set = new RemoteJWKSet(url, options);
  const remoteJWKSet = async (protectedHeader, token) => set.getKey(protectedHeader, token);
  Object.defineProperties(remoteJWKSet, {
    coolingDown: {
      get: () => set.coolingDown(),
      enumerable: true,
      configurable: false
    },
    fresh: {
      get: () => set.fresh(),
      enumerable: true,
      configurable: false
    },
    reload: {
      value: () => set.reload(),
      enumerable: true,
      configurable: false,
      writable: false
    },
    reloading: {
      get: () => set.pendingFetch(),
      enumerable: true,
      configurable: false
    },
    jwks: {
      value: () => set.jwks(),
      enumerable: true,
      configurable: false,
      writable: false
    }
  });
  return remoteJWKSet;
}
// node_modules/jose/dist/webapi/util/decode_protected_header.js
function decodeProtectedHeader(token) {
  let protectedB64u;
  if (typeof token === "string") {
    const parts = token.split(".");
    if (parts.length === 3 || parts.length === 5) {
      [protectedB64u] = parts;
    }
  } else if (typeof token === "object" && token) {
    if ("protected" in token) {
      protectedB64u = token.protected;
    } else {
      throw new TypeError("Token does not contain a Protected Header");
    }
  }
  try {
    if (typeof protectedB64u !== "string" || !protectedB64u) {
      throw new Error;
    }
    const result = JSON.parse(decoder.decode(decode(protectedB64u)));
    if (!isObject(result)) {
      throw new Error;
    }
    return result;
  } catch {
    throw new TypeError("Invalid Token or Protected Header formatting");
  }
}
// node_modules/jose/dist/webapi/util/decode_jwt.js
function decodeJwt(jwt) {
  if (typeof jwt !== "string")
    throw new JWTInvalid("JWTs must use Compact JWS serialization, JWT must be a string");
  const { 1: payload, length } = jwt.split(".");
  if (length === 5)
    throw new JWTInvalid("Only JWTs using Compact JWS serialization can be decoded");
  if (length !== 3)
    throw new JWTInvalid("Invalid JWT");
  if (!payload)
    throw new JWTInvalid("JWTs must contain a payload");
  let decoded;
  try {
    decoded = decode(payload);
  } catch {
    throw new JWTInvalid("Failed to base64url decode the payload");
  }
  let result;
  try {
    result = JSON.parse(decoder.decode(decoded));
  } catch {
    throw new JWTInvalid("Failed to parse the decoded payload as JSON");
  }
  if (!isObject(result))
    throw new JWTInvalid("Invalid JWT Claims Set");
  return result;
}
// src/auth/accessTokenChecks.ts
var normalizeIdentifier = (value) => value.replace(/\/+$/, "");
var toAudienceList = (audience) => (typeof audience === "string" ? [audience] : [...audience]).flatMap((value) => value.split(",")).map((value) => normalizeIdentifier(value.trim())).filter((value) => value.length > 0);
var DEFAULT_ACCESS_TOKEN_ALGORITHMS = ["EdDSA"];
var toAlgorithmList = (algorithms) => {
  if (algorithms === undefined)
    return [...DEFAULT_ACCESS_TOKEN_ALGORITHMS];
  const list = algorithms.map((value) => value.trim()).filter((value) => value.length > 0);
  if (list.length === 0) {
    throw new Error("Access token algorithms must name at least one algorithm");
  }
  return list;
};
var hasAcceptedAudience = (payload, audiences) => (Array.isArray(payload.aud) ? payload.aud : [payload.aud]).filter((value) => typeof value === "string").map(normalizeIdentifier).some((value) => audiences.includes(value));
var isAccessTokenType = (typ) => typ === undefined || /^(application\/)?(at\+)?jwt$/i.test(typ);
var hasScopeClaim = (payload) => typeof payload.scope === "string";
var KEY_SET_UNAVAILABLE_CODES = new Set([
  "ERR_JWKS_TIMEOUT",
  "ERR_JWKS_INVALID",
  "ERR_JOSE_GENERIC"
]);
var isTokenFault = (err) => {
  const code = err?.code;
  return typeof code === "string" && code.startsWith("ERR_J") && !KEY_SET_UNAVAILABLE_CODES.has(code);
};
var isUnknownSigningKey = (err) => err?.code === "ERR_JWKS_NO_MATCHING_KEY";
// node_modules/@tanstack/query-core/build/modern/timeoutManager.js
var defaultTimeoutProvider = {
  setTimeout: (callback, delay) => setTimeout(callback, delay),
  clearTimeout: (timeoutId) => clearTimeout(timeoutId),
  setInterval: (callback, delay) => setInterval(callback, delay),
  clearInterval: (intervalId) => clearInterval(intervalId)
};
var TimeoutManager = class {
  #provider = defaultTimeoutProvider;
  #providerCalled = false;
  setTimeoutProvider(provider) {
    if (false) {}
    this.#provider = provider;
    if (false) {}
  }
  setTimeout(callback, delay) {
    if (false) {}
    return this.#provider.setTimeout(callback, delay);
  }
  clearTimeout(timeoutId) {
    this.#provider.clearTimeout(timeoutId);
  }
  setInterval(callback, delay) {
    if (false) {}
    return this.#provider.setInterval(callback, delay);
  }
  clearInterval(intervalId) {
    this.#provider.clearInterval(intervalId);
  }
};
var timeoutManager = new TimeoutManager;
function systemSetTimeoutZero(callback) {
  setTimeout(callback, 0);
}

// node_modules/@tanstack/query-core/build/modern/utils.js
var isServer = typeof window === "undefined" || "Deno" in globalThis;
function noop() {}
function functionalUpdate(updater, input) {
  return typeof updater === "function" ? updater(input) : updater;
}
function isValidTimeout(value) {
  return typeof value === "number" && value >= 0 && value !== Infinity;
}
function timeUntilStale(updatedAt, staleTime) {
  return Math.max(updatedAt + (staleTime || 0) - Date.now(), 0);
}
function resolveStaleTime(staleTime, query) {
  return typeof staleTime === "function" ? staleTime(query) : staleTime;
}
function resolveEnabled(enabled, query) {
  return typeof enabled === "function" ? enabled(query) : enabled;
}
function matchQuery(filters, query) {
  const {
    type = "all",
    exact,
    fetchStatus,
    predicate,
    queryKey,
    stale
  } = filters;
  if (queryKey) {
    if (exact) {
      if (query.queryHash !== hashQueryKeyByOptions(queryKey, query.options)) {
        return false;
      }
    } else if (!partialMatchKey(query.queryKey, queryKey)) {
      return false;
    }
  }
  if (type !== "all") {
    const isActive = query.isActive();
    if (type === "active" && !isActive) {
      return false;
    }
    if (type === "inactive" && isActive) {
      return false;
    }
  }
  if (typeof stale === "boolean" && query.isStale() !== stale) {
    return false;
  }
  if (fetchStatus && fetchStatus !== query.state.fetchStatus) {
    return false;
  }
  if (predicate && !predicate(query)) {
    return false;
  }
  return true;
}
function matchMutation(filters, mutation) {
  const { exact, status, predicate, mutationKey } = filters;
  if (mutationKey) {
    if (!mutation.options.mutationKey) {
      return false;
    }
    if (exact) {
      if (hashKey(mutation.options.mutationKey) !== hashKey(mutationKey)) {
        return false;
      }
    } else if (!partialMatchKey(mutation.options.mutationKey, mutationKey)) {
      return false;
    }
  }
  if (status && mutation.state.status !== status) {
    return false;
  }
  if (predicate && !predicate(mutation)) {
    return false;
  }
  return true;
}
function hashQueryKeyByOptions(queryKey, options) {
  const hashFn = options?.queryKeyHashFn || hashKey;
  return hashFn(queryKey);
}
function hashKey(queryKey) {
  return JSON.stringify(queryKey, (_, val) => isPlainObject(val) ? Object.keys(val).sort().reduce((result, key) => {
    result[key] = val[key];
    return result;
  }, {}) : val);
}
function partialMatchKey(a, b) {
  if (a === b) {
    return true;
  }
  if (typeof a !== typeof b) {
    return false;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    return Object.keys(b).every((key) => partialMatchKey(a[key], b[key]));
  }
  return false;
}
var hasOwn = Object.prototype.hasOwnProperty;
function replaceEqualDeep(a, b, depth = 0) {
  if (a === b) {
    return a;
  }
  if (depth > 500)
    return b;
  const array = isPlainArray(a) && isPlainArray(b);
  if (!array && !(isPlainObject(a) && isPlainObject(b)))
    return b;
  const aItems = array ? a : Object.keys(a);
  const aSize = aItems.length;
  const bItems = array ? b : Object.keys(b);
  const bSize = bItems.length;
  const copy = array ? new Array(bSize) : {};
  let equalItems = 0;
  for (let i = 0;i < bSize; i++) {
    const key = array ? i : bItems[i];
    const aItem = a[key];
    const bItem = b[key];
    if (aItem === bItem) {
      copy[key] = aItem;
      if (array ? i < aSize : hasOwn.call(a, key))
        equalItems++;
      continue;
    }
    if (aItem === null || bItem === null || typeof aItem !== "object" || typeof bItem !== "object") {
      copy[key] = bItem;
      continue;
    }
    const v = replaceEqualDeep(aItem, bItem, depth + 1);
    copy[key] = v;
    if (v === aItem)
      equalItems++;
  }
  return aSize === bSize && equalItems === aSize ? a : copy;
}
function isPlainArray(value) {
  return Array.isArray(value) && value.length === Object.keys(value).length;
}
function isPlainObject(o) {
  if (!hasObjectPrototype(o)) {
    return false;
  }
  const ctor = o.constructor;
  if (ctor === undefined) {
    return true;
  }
  const prot = ctor.prototype;
  if (!hasObjectPrototype(prot)) {
    return false;
  }
  if (!prot.hasOwnProperty("isPrototypeOf")) {
    return false;
  }
  if (Object.getPrototypeOf(o) !== Object.prototype) {
    return false;
  }
  return true;
}
function hasObjectPrototype(o) {
  return Object.prototype.toString.call(o) === "[object Object]";
}
function sleep(timeout) {
  return new Promise((resolve) => {
    timeoutManager.setTimeout(resolve, timeout);
  });
}
function replaceData(prevData, data, options) {
  if (typeof options.structuralSharing === "function") {
    return options.structuralSharing(prevData, data);
  } else if (options.structuralSharing !== false) {
    if (false) {}
    return replaceEqualDeep(prevData, data);
  }
  return data;
}
function addToEnd(items, item, max = 0) {
  const newItems = [...items, item];
  return max && newItems.length > max ? newItems.slice(1) : newItems;
}
function addToStart(items, item, max = 0) {
  const newItems = [item, ...items];
  return max && newItems.length > max ? newItems.slice(0, -1) : newItems;
}
var skipToken = /* @__PURE__ */ Symbol();
function ensureQueryFn(options, fetchOptions) {
  if (false) {}
  if (!options.queryFn && fetchOptions?.initialPromise) {
    return () => fetchOptions.initialPromise;
  }
  if (!options.queryFn || options.queryFn === skipToken) {
    return () => Promise.reject(new Error(`Missing queryFn: '${options.queryHash}'`));
  }
  return options.queryFn;
}
function addConsumeAwareSignal(object, getSignal, onCancelled) {
  let consumed = false;
  let signal;
  Object.defineProperty(object, "signal", {
    enumerable: true,
    get: () => {
      signal ??= getSignal();
      if (consumed) {
        return signal;
      }
      consumed = true;
      if (signal.aborted) {
        onCancelled();
      } else {
        signal.addEventListener("abort", onCancelled, { once: true });
      }
      return signal;
    }
  });
  return object;
}

// node_modules/@tanstack/query-core/build/modern/notifyManager.js
var defaultScheduler = systemSetTimeoutZero;
function createNotifyManager() {
  let queue = [];
  let transactions = 0;
  let notifyFn = (callback) => {
    callback();
  };
  let batchNotifyFn = (callback) => {
    callback();
  };
  let scheduleFn = defaultScheduler;
  const schedule = (callback) => {
    if (transactions) {
      queue.push(callback);
    } else {
      scheduleFn(() => {
        notifyFn(callback);
      });
    }
  };
  const flush = () => {
    const originalQueue = queue;
    queue = [];
    if (originalQueue.length) {
      scheduleFn(() => {
        batchNotifyFn(() => {
          originalQueue.forEach((callback) => {
            notifyFn(callback);
          });
        });
      });
    }
  };
  return {
    batch: (callback) => {
      let result;
      transactions++;
      try {
        result = callback();
      } finally {
        transactions--;
        if (!transactions) {
          flush();
        }
      }
      return result;
    },
    batchCalls: (callback) => {
      return (...args) => {
        schedule(() => {
          callback(...args);
        });
      };
    },
    schedule,
    setNotifyFunction: (fn) => {
      notifyFn = fn;
    },
    setBatchNotifyFunction: (fn) => {
      batchNotifyFn = fn;
    },
    setScheduler: (fn) => {
      scheduleFn = fn;
    }
  };
}
var notifyManager = createNotifyManager();

// node_modules/@tanstack/query-core/build/modern/subscribable.js
var Subscribable = class {
  constructor() {
    this.listeners = /* @__PURE__ */ new Set;
    this.subscribe = this.subscribe.bind(this);
  }
  subscribe(listener) {
    this.listeners.add(listener);
    this.onSubscribe();
    return () => {
      this.listeners.delete(listener);
      this.onUnsubscribe();
    };
  }
  hasListeners() {
    return this.listeners.size > 0;
  }
  onSubscribe() {}
  onUnsubscribe() {}
};

// node_modules/@tanstack/query-core/build/modern/focusManager.js
var FocusManager = class extends Subscribable {
  #focused;
  #cleanup;
  #setup;
  constructor() {
    super();
    this.#setup = (onFocus) => {
      if (!isServer && window.addEventListener) {
        const listener = () => onFocus();
        window.addEventListener("visibilitychange", listener, false);
        return () => {
          window.removeEventListener("visibilitychange", listener);
        };
      }
      return;
    };
  }
  onSubscribe() {
    if (!this.#cleanup) {
      this.setEventListener(this.#setup);
    }
  }
  onUnsubscribe() {
    if (!this.hasListeners()) {
      this.#cleanup?.();
      this.#cleanup = undefined;
    }
  }
  setEventListener(setup) {
    this.#setup = setup;
    this.#cleanup?.();
    this.#cleanup = setup((focused) => {
      if (typeof focused === "boolean") {
        this.setFocused(focused);
      } else {
        this.onFocus();
      }
    });
  }
  setFocused(focused) {
    const changed = this.#focused !== focused;
    if (changed) {
      this.#focused = focused;
      this.onFocus();
    }
  }
  onFocus() {
    const isFocused = this.isFocused();
    this.listeners.forEach((listener) => {
      listener(isFocused);
    });
  }
  isFocused() {
    if (typeof this.#focused === "boolean") {
      return this.#focused;
    }
    return globalThis.document?.visibilityState !== "hidden";
  }
};
var focusManager = new FocusManager;

// node_modules/@tanstack/query-core/build/modern/onlineManager.js
var OnlineManager = class extends Subscribable {
  #online = true;
  #cleanup;
  #setup;
  constructor() {
    super();
    this.#setup = (onOnline) => {
      if (!isServer && window.addEventListener) {
        const onlineListener = () => onOnline(true);
        const offlineListener = () => onOnline(false);
        window.addEventListener("online", onlineListener, false);
        window.addEventListener("offline", offlineListener, false);
        return () => {
          window.removeEventListener("online", onlineListener);
          window.removeEventListener("offline", offlineListener);
        };
      }
      return;
    };
  }
  onSubscribe() {
    if (!this.#cleanup) {
      this.setEventListener(this.#setup);
    }
  }
  onUnsubscribe() {
    if (!this.hasListeners()) {
      this.#cleanup?.();
      this.#cleanup = undefined;
    }
  }
  setEventListener(setup) {
    this.#setup = setup;
    this.#cleanup?.();
    this.#cleanup = setup(this.setOnline.bind(this));
  }
  setOnline(online) {
    const changed = this.#online !== online;
    if (changed) {
      this.#online = online;
      this.listeners.forEach((listener) => {
        listener(online);
      });
    }
  }
  isOnline() {
    return this.#online;
  }
};
var onlineManager = new OnlineManager;

// node_modules/@tanstack/query-core/build/modern/thenable.js
function pendingThenable() {
  let resolve;
  let reject;
  const thenable = new Promise((_resolve, _reject) => {
    resolve = _resolve;
    reject = _reject;
  });
  thenable.status = "pending";
  thenable.catch(() => {});
  function finalize(data) {
    Object.assign(thenable, data);
    delete thenable.resolve;
    delete thenable.reject;
  }
  thenable.resolve = (value) => {
    finalize({
      status: "fulfilled",
      value
    });
    resolve(value);
  };
  thenable.reject = (reason) => {
    finalize({
      status: "rejected",
      reason
    });
    reject(reason);
  };
  return thenable;
}

// node_modules/@tanstack/query-core/build/modern/retryer.js
function defaultRetryDelay(failureCount) {
  return Math.min(1000 * 2 ** failureCount, 30000);
}
function canFetch(networkMode) {
  return (networkMode ?? "online") === "online" ? onlineManager.isOnline() : true;
}
var CancelledError = class extends Error {
  constructor(options) {
    super("CancelledError");
    this.revert = options?.revert;
    this.silent = options?.silent;
  }
};
function createRetryer(config) {
  let isRetryCancelled = false;
  let failureCount = 0;
  let continueFn;
  const thenable = pendingThenable();
  const isResolved = () => thenable.status !== "pending";
  const cancel = (cancelOptions) => {
    if (!isResolved()) {
      const error = new CancelledError(cancelOptions);
      reject(error);
      config.onCancel?.(error);
    }
  };
  const cancelRetry = () => {
    isRetryCancelled = true;
  };
  const continueRetry = () => {
    isRetryCancelled = false;
  };
  const canContinue = () => focusManager.isFocused() && (config.networkMode === "always" || onlineManager.isOnline()) && config.canRun();
  const canStart = () => canFetch(config.networkMode) && config.canRun();
  const resolve = (value) => {
    if (!isResolved()) {
      continueFn?.();
      thenable.resolve(value);
    }
  };
  const reject = (value) => {
    if (!isResolved()) {
      continueFn?.();
      thenable.reject(value);
    }
  };
  const pause = () => {
    return new Promise((continueResolve) => {
      continueFn = (value) => {
        if (isResolved() || canContinue()) {
          continueResolve(value);
        }
      };
      config.onPause?.();
    }).then(() => {
      continueFn = undefined;
      if (!isResolved()) {
        config.onContinue?.();
      }
    });
  };
  const run = () => {
    if (isResolved()) {
      return;
    }
    let promiseOrValue;
    const initialPromise = failureCount === 0 ? config.initialPromise : undefined;
    try {
      promiseOrValue = initialPromise ?? config.fn();
    } catch (error) {
      promiseOrValue = Promise.reject(error);
    }
    Promise.resolve(promiseOrValue).then(resolve).catch((error) => {
      if (isResolved()) {
        return;
      }
      const retry = config.retry ?? (isServer ? 0 : 3);
      const retryDelay = config.retryDelay ?? defaultRetryDelay;
      const delay = typeof retryDelay === "function" ? retryDelay(failureCount, error) : retryDelay;
      const shouldRetry = retry === true || typeof retry === "number" && failureCount < retry || typeof retry === "function" && retry(failureCount, error);
      if (isRetryCancelled || !shouldRetry) {
        reject(error);
        return;
      }
      failureCount++;
      config.onFail?.(failureCount, error);
      sleep(delay).then(() => {
        return canContinue() ? undefined : pause();
      }).then(() => {
        if (isRetryCancelled) {
          reject(error);
        } else {
          run();
        }
      });
    });
  };
  return {
    promise: thenable,
    status: () => thenable.status,
    cancel,
    continue: () => {
      continueFn?.();
      return thenable;
    },
    cancelRetry,
    continueRetry,
    canStart,
    start: () => {
      if (canStart()) {
        run();
      } else {
        pause().then(run);
      }
      return thenable;
    }
  };
}

// node_modules/@tanstack/query-core/build/modern/removable.js
var Removable = class {
  #gcTimeout;
  destroy() {
    this.clearGcTimeout();
  }
  scheduleGc() {
    this.clearGcTimeout();
    if (isValidTimeout(this.gcTime)) {
      this.#gcTimeout = timeoutManager.setTimeout(() => {
        this.optionalRemove();
      }, this.gcTime);
    }
  }
  updateGcTime(newGcTime) {
    this.gcTime = Math.max(this.gcTime || 0, newGcTime ?? (isServer ? Infinity : 5 * 60 * 1000));
  }
  clearGcTimeout() {
    if (this.#gcTimeout) {
      timeoutManager.clearTimeout(this.#gcTimeout);
      this.#gcTimeout = undefined;
    }
  }
};

// node_modules/@tanstack/query-core/build/modern/query.js
var Query = class extends Removable {
  #initialState;
  #revertState;
  #cache;
  #client;
  #retryer;
  #defaultOptions;
  #abortSignalConsumed;
  constructor(config) {
    super();
    this.#abortSignalConsumed = false;
    this.#defaultOptions = config.defaultOptions;
    this.setOptions(config.options);
    this.observers = [];
    this.#client = config.client;
    this.#cache = this.#client.getQueryCache();
    this.queryKey = config.queryKey;
    this.queryHash = config.queryHash;
    this.#initialState = getDefaultState(this.options);
    this.state = config.state ?? this.#initialState;
    this.scheduleGc();
  }
  get meta() {
    return this.options.meta;
  }
  get promise() {
    return this.#retryer?.promise;
  }
  setOptions(options) {
    this.options = { ...this.#defaultOptions, ...options };
    this.updateGcTime(this.options.gcTime);
    if (this.state && this.state.data === undefined) {
      const defaultState = getDefaultState(this.options);
      if (defaultState.data !== undefined) {
        this.setState(successState(defaultState.data, defaultState.dataUpdatedAt));
        this.#initialState = defaultState;
      }
    }
  }
  optionalRemove() {
    if (!this.observers.length && this.state.fetchStatus === "idle") {
      this.#cache.remove(this);
    }
  }
  setData(newData, options) {
    const data = replaceData(this.state.data, newData, this.options);
    this.#dispatch({
      data,
      type: "success",
      dataUpdatedAt: options?.updatedAt,
      manual: options?.manual
    });
    return data;
  }
  setState(state, setStateOptions) {
    this.#dispatch({ type: "setState", state, setStateOptions });
  }
  cancel(options) {
    const promise = this.#retryer?.promise;
    this.#retryer?.cancel(options);
    return promise ? promise.then(noop).catch(noop) : Promise.resolve();
  }
  destroy() {
    super.destroy();
    this.cancel({ silent: true });
  }
  reset() {
    this.destroy();
    this.setState(this.#initialState);
  }
  isActive() {
    return this.observers.some((observer) => resolveEnabled(observer.options.enabled, this) !== false);
  }
  isDisabled() {
    if (this.getObserversCount() > 0) {
      return !this.isActive();
    }
    return this.options.queryFn === skipToken || this.state.dataUpdateCount + this.state.errorUpdateCount === 0;
  }
  isStatic() {
    if (this.getObserversCount() > 0) {
      return this.observers.some((observer) => resolveStaleTime(observer.options.staleTime, this) === "static");
    }
    return false;
  }
  isStale() {
    if (this.getObserversCount() > 0) {
      return this.observers.some((observer) => observer.getCurrentResult().isStale);
    }
    return this.state.data === undefined || this.state.isInvalidated;
  }
  isStaleByTime(staleTime = 0) {
    if (this.state.data === undefined) {
      return true;
    }
    if (staleTime === "static") {
      return false;
    }
    if (this.state.isInvalidated) {
      return true;
    }
    return !timeUntilStale(this.state.dataUpdatedAt, staleTime);
  }
  onFocus() {
    const observer = this.observers.find((x) => x.shouldFetchOnWindowFocus());
    observer?.refetch({ cancelRefetch: false });
    this.#retryer?.continue();
  }
  onOnline() {
    const observer = this.observers.find((x) => x.shouldFetchOnReconnect());
    observer?.refetch({ cancelRefetch: false });
    this.#retryer?.continue();
  }
  addObserver(observer) {
    if (!this.observers.includes(observer)) {
      this.observers.push(observer);
      this.clearGcTimeout();
      this.#cache.notify({ type: "observerAdded", query: this, observer });
    }
  }
  removeObserver(observer) {
    if (this.observers.includes(observer)) {
      this.observers = this.observers.filter((x) => x !== observer);
      if (!this.observers.length) {
        if (this.#retryer) {
          if (this.#abortSignalConsumed) {
            this.#retryer.cancel({ revert: true });
          } else {
            this.#retryer.cancelRetry();
          }
        }
        this.scheduleGc();
      }
      this.#cache.notify({ type: "observerRemoved", query: this, observer });
    }
  }
  getObserversCount() {
    return this.observers.length;
  }
  invalidate() {
    if (!this.state.isInvalidated) {
      this.#dispatch({ type: "invalidate" });
    }
  }
  async fetch(options, fetchOptions) {
    if (this.state.fetchStatus !== "idle" && this.#retryer?.status() !== "rejected") {
      if (this.state.data !== undefined && fetchOptions?.cancelRefetch) {
        this.cancel({ silent: true });
      } else if (this.#retryer) {
        this.#retryer.continueRetry();
        return this.#retryer.promise;
      }
    }
    if (options) {
      this.setOptions(options);
    }
    if (!this.options.queryFn) {
      const observer = this.observers.find((x) => x.options.queryFn);
      if (observer) {
        this.setOptions(observer.options);
      }
    }
    if (false) {}
    const abortController = new AbortController;
    const addSignalProperty = (object) => {
      Object.defineProperty(object, "signal", {
        enumerable: true,
        get: () => {
          this.#abortSignalConsumed = true;
          return abortController.signal;
        }
      });
    };
    const fetchFn = () => {
      const queryFn = ensureQueryFn(this.options, fetchOptions);
      const createQueryFnContext = () => {
        const queryFnContext2 = {
          client: this.#client,
          queryKey: this.queryKey,
          meta: this.meta
        };
        addSignalProperty(queryFnContext2);
        return queryFnContext2;
      };
      const queryFnContext = createQueryFnContext();
      this.#abortSignalConsumed = false;
      if (this.options.persister) {
        return this.options.persister(queryFn, queryFnContext, this);
      }
      return queryFn(queryFnContext);
    };
    const createFetchContext = () => {
      const context2 = {
        fetchOptions,
        options: this.options,
        queryKey: this.queryKey,
        client: this.#client,
        state: this.state,
        fetchFn
      };
      addSignalProperty(context2);
      return context2;
    };
    const context = createFetchContext();
    this.options.behavior?.onFetch(context, this);
    this.#revertState = this.state;
    if (this.state.fetchStatus === "idle" || this.state.fetchMeta !== context.fetchOptions?.meta) {
      this.#dispatch({ type: "fetch", meta: context.fetchOptions?.meta });
    }
    this.#retryer = createRetryer({
      initialPromise: fetchOptions?.initialPromise,
      fn: context.fetchFn,
      onCancel: (error) => {
        if (error instanceof CancelledError && error.revert) {
          this.setState({
            ...this.#revertState,
            fetchStatus: "idle"
          });
        }
        abortController.abort();
      },
      onFail: (failureCount, error) => {
        this.#dispatch({ type: "failed", failureCount, error });
      },
      onPause: () => {
        this.#dispatch({ type: "pause" });
      },
      onContinue: () => {
        this.#dispatch({ type: "continue" });
      },
      retry: context.options.retry,
      retryDelay: context.options.retryDelay,
      networkMode: context.options.networkMode,
      canRun: () => true
    });
    try {
      const data = await this.#retryer.start();
      if (data === undefined) {
        if (false) {}
        throw new Error(`${this.queryHash} data is undefined`);
      }
      this.setData(data);
      this.#cache.config.onSuccess?.(data, this);
      this.#cache.config.onSettled?.(data, this.state.error, this);
      return data;
    } catch (error) {
      if (error instanceof CancelledError) {
        if (error.silent) {
          return this.#retryer.promise;
        } else if (error.revert) {
          if (this.state.data === undefined) {
            throw error;
          }
          return this.state.data;
        }
      }
      this.#dispatch({
        type: "error",
        error
      });
      this.#cache.config.onError?.(error, this);
      this.#cache.config.onSettled?.(this.state.data, error, this);
      throw error;
    } finally {
      this.scheduleGc();
    }
  }
  #dispatch(action) {
    const reducer = (state) => {
      switch (action.type) {
        case "failed":
          return {
            ...state,
            fetchFailureCount: action.failureCount,
            fetchFailureReason: action.error
          };
        case "pause":
          return {
            ...state,
            fetchStatus: "paused"
          };
        case "continue":
          return {
            ...state,
            fetchStatus: "fetching"
          };
        case "fetch":
          return {
            ...state,
            ...fetchState(state.data, this.options),
            fetchMeta: action.meta ?? null
          };
        case "success":
          const newState = {
            ...state,
            ...successState(action.data, action.dataUpdatedAt),
            dataUpdateCount: state.dataUpdateCount + 1,
            ...!action.manual && {
              fetchStatus: "idle",
              fetchFailureCount: 0,
              fetchFailureReason: null
            }
          };
          this.#revertState = action.manual ? newState : undefined;
          return newState;
        case "error":
          const error = action.error;
          return {
            ...state,
            error,
            errorUpdateCount: state.errorUpdateCount + 1,
            errorUpdatedAt: Date.now(),
            fetchFailureCount: state.fetchFailureCount + 1,
            fetchFailureReason: error,
            fetchStatus: "idle",
            status: "error",
            isInvalidated: true
          };
        case "invalidate":
          return {
            ...state,
            isInvalidated: true
          };
        case "setState":
          return {
            ...state,
            ...action.state
          };
      }
    };
    this.state = reducer(this.state);
    notifyManager.batch(() => {
      this.observers.forEach((observer) => {
        observer.onQueryUpdate();
      });
      this.#cache.notify({ query: this, type: "updated", action });
    });
  }
};
function fetchState(data, options) {
  return {
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchStatus: canFetch(options.networkMode) ? "fetching" : "paused",
    ...data === undefined && {
      error: null,
      status: "pending"
    }
  };
}
function successState(data, dataUpdatedAt) {
  return {
    data,
    dataUpdatedAt: dataUpdatedAt ?? Date.now(),
    error: null,
    isInvalidated: false,
    status: "success"
  };
}
function getDefaultState(options) {
  const data = typeof options.initialData === "function" ? options.initialData() : options.initialData;
  const hasData = data !== undefined;
  const initialDataUpdatedAt = hasData ? typeof options.initialDataUpdatedAt === "function" ? options.initialDataUpdatedAt() : options.initialDataUpdatedAt : 0;
  return {
    data,
    dataUpdateCount: 0,
    dataUpdatedAt: hasData ? initialDataUpdatedAt ?? Date.now() : 0,
    error: null,
    errorUpdateCount: 0,
    errorUpdatedAt: 0,
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchMeta: null,
    isInvalidated: false,
    status: hasData ? "success" : "pending",
    fetchStatus: "idle"
  };
}

// node_modules/@tanstack/query-core/build/modern/queryCache.js
var QueryCache = class extends Subscribable {
  constructor(config = {}) {
    super();
    this.config = config;
    this.#queries = /* @__PURE__ */ new Map;
  }
  #queries;
  build(client, options, state) {
    const queryKey = options.queryKey;
    const queryHash = options.queryHash ?? hashQueryKeyByOptions(queryKey, options);
    let query = this.get(queryHash);
    if (!query) {
      query = new Query({
        client,
        queryKey,
        queryHash,
        options: client.defaultQueryOptions(options),
        state,
        defaultOptions: client.getQueryDefaults(queryKey)
      });
      this.add(query);
    }
    return query;
  }
  add(query) {
    if (!this.#queries.has(query.queryHash)) {
      this.#queries.set(query.queryHash, query);
      this.notify({
        type: "added",
        query
      });
    }
  }
  remove(query) {
    const queryInMap = this.#queries.get(query.queryHash);
    if (queryInMap) {
      query.destroy();
      if (queryInMap === query) {
        this.#queries.delete(query.queryHash);
      }
      this.notify({ type: "removed", query });
    }
  }
  clear() {
    notifyManager.batch(() => {
      this.getAll().forEach((query) => {
        this.remove(query);
      });
    });
  }
  get(queryHash) {
    return this.#queries.get(queryHash);
  }
  getAll() {
    return [...this.#queries.values()];
  }
  find(filters) {
    const defaultedFilters = { exact: true, ...filters };
    return this.getAll().find((query) => matchQuery(defaultedFilters, query));
  }
  findAll(filters = {}) {
    const queries = this.getAll();
    return Object.keys(filters).length > 0 ? queries.filter((query) => matchQuery(filters, query)) : queries;
  }
  notify(event) {
    notifyManager.batch(() => {
      this.listeners.forEach((listener) => {
        listener(event);
      });
    });
  }
  onFocus() {
    notifyManager.batch(() => {
      this.getAll().forEach((query) => {
        query.onFocus();
      });
    });
  }
  onOnline() {
    notifyManager.batch(() => {
      this.getAll().forEach((query) => {
        query.onOnline();
      });
    });
  }
};

// node_modules/@tanstack/query-core/build/modern/mutation.js
var Mutation = class extends Removable {
  #client;
  #observers;
  #mutationCache;
  #retryer;
  constructor(config) {
    super();
    this.#client = config.client;
    this.mutationId = config.mutationId;
    this.#mutationCache = config.mutationCache;
    this.#observers = [];
    this.state = config.state || getDefaultState2();
    this.setOptions(config.options);
    this.scheduleGc();
  }
  setOptions(options) {
    this.options = options;
    this.updateGcTime(this.options.gcTime);
  }
  get meta() {
    return this.options.meta;
  }
  addObserver(observer) {
    if (!this.#observers.includes(observer)) {
      this.#observers.push(observer);
      this.clearGcTimeout();
      this.#mutationCache.notify({
        type: "observerAdded",
        mutation: this,
        observer
      });
    }
  }
  removeObserver(observer) {
    this.#observers = this.#observers.filter((x) => x !== observer);
    this.scheduleGc();
    this.#mutationCache.notify({
      type: "observerRemoved",
      mutation: this,
      observer
    });
  }
  optionalRemove() {
    if (!this.#observers.length) {
      if (this.state.status === "pending") {
        this.scheduleGc();
      } else {
        this.#mutationCache.remove(this);
      }
    }
  }
  continue() {
    return this.#retryer?.continue() ?? this.execute(this.state.variables);
  }
  async execute(variables) {
    const onContinue = () => {
      this.#dispatch({ type: "continue" });
    };
    const mutationFnContext = {
      client: this.#client,
      meta: this.options.meta,
      mutationKey: this.options.mutationKey
    };
    this.#retryer = createRetryer({
      fn: () => {
        if (!this.options.mutationFn) {
          return Promise.reject(new Error("No mutationFn found"));
        }
        return this.options.mutationFn(variables, mutationFnContext);
      },
      onFail: (failureCount, error) => {
        this.#dispatch({ type: "failed", failureCount, error });
      },
      onPause: () => {
        this.#dispatch({ type: "pause" });
      },
      onContinue,
      retry: this.options.retry ?? 0,
      retryDelay: this.options.retryDelay,
      networkMode: this.options.networkMode,
      canRun: () => this.#mutationCache.canRun(this)
    });
    const restored = this.state.status === "pending";
    const isPaused = !this.#retryer.canStart();
    try {
      if (restored) {
        onContinue();
      } else {
        this.#dispatch({ type: "pending", variables, isPaused });
        if (this.#mutationCache.config.onMutate) {
          await this.#mutationCache.config.onMutate(variables, this, mutationFnContext);
        }
        const context = await this.options.onMutate?.(variables, mutationFnContext);
        if (context !== this.state.context) {
          this.#dispatch({
            type: "pending",
            context,
            variables,
            isPaused
          });
        }
      }
      const data = await this.#retryer.start();
      await this.#mutationCache.config.onSuccess?.(data, variables, this.state.context, this, mutationFnContext);
      await this.options.onSuccess?.(data, variables, this.state.context, mutationFnContext);
      await this.#mutationCache.config.onSettled?.(data, null, this.state.variables, this.state.context, this, mutationFnContext);
      await this.options.onSettled?.(data, null, variables, this.state.context, mutationFnContext);
      this.#dispatch({ type: "success", data });
      return data;
    } catch (error) {
      try {
        await this.#mutationCache.config.onError?.(error, variables, this.state.context, this, mutationFnContext);
      } catch (e) {
        Promise.reject(e);
      }
      try {
        await this.options.onError?.(error, variables, this.state.context, mutationFnContext);
      } catch (e) {
        Promise.reject(e);
      }
      try {
        await this.#mutationCache.config.onSettled?.(undefined, error, this.state.variables, this.state.context, this, mutationFnContext);
      } catch (e) {
        Promise.reject(e);
      }
      try {
        await this.options.onSettled?.(undefined, error, variables, this.state.context, mutationFnContext);
      } catch (e) {
        Promise.reject(e);
      }
      this.#dispatch({ type: "error", error });
      throw error;
    } finally {
      this.#mutationCache.runNext(this);
    }
  }
  #dispatch(action) {
    const reducer = (state) => {
      switch (action.type) {
        case "failed":
          return {
            ...state,
            failureCount: action.failureCount,
            failureReason: action.error
          };
        case "pause":
          return {
            ...state,
            isPaused: true
          };
        case "continue":
          return {
            ...state,
            isPaused: false
          };
        case "pending":
          return {
            ...state,
            context: action.context,
            data: undefined,
            failureCount: 0,
            failureReason: null,
            error: null,
            isPaused: action.isPaused,
            status: "pending",
            variables: action.variables,
            submittedAt: Date.now()
          };
        case "success":
          return {
            ...state,
            data: action.data,
            failureCount: 0,
            failureReason: null,
            error: null,
            status: "success",
            isPaused: false
          };
        case "error":
          return {
            ...state,
            data: undefined,
            error: action.error,
            failureCount: state.failureCount + 1,
            failureReason: action.error,
            isPaused: false,
            status: "error"
          };
      }
    };
    this.state = reducer(this.state);
    notifyManager.batch(() => {
      this.#observers.forEach((observer) => {
        observer.onMutationUpdate(action);
      });
      this.#mutationCache.notify({
        mutation: this,
        type: "updated",
        action
      });
    });
  }
};
function getDefaultState2() {
  return {
    context: undefined,
    data: undefined,
    error: null,
    failureCount: 0,
    failureReason: null,
    isPaused: false,
    status: "idle",
    variables: undefined,
    submittedAt: 0
  };
}

// node_modules/@tanstack/query-core/build/modern/mutationCache.js
var MutationCache = class extends Subscribable {
  constructor(config = {}) {
    super();
    this.config = config;
    this.#mutations = /* @__PURE__ */ new Set;
    this.#scopes = /* @__PURE__ */ new Map;
    this.#mutationId = 0;
  }
  #mutations;
  #scopes;
  #mutationId;
  build(client, options, state) {
    const mutation = new Mutation({
      client,
      mutationCache: this,
      mutationId: ++this.#mutationId,
      options: client.defaultMutationOptions(options),
      state
    });
    this.add(mutation);
    return mutation;
  }
  add(mutation) {
    this.#mutations.add(mutation);
    const scope = scopeFor(mutation);
    if (typeof scope === "string") {
      const scopedMutations = this.#scopes.get(scope);
      if (scopedMutations) {
        scopedMutations.push(mutation);
      } else {
        this.#scopes.set(scope, [mutation]);
      }
    }
    this.notify({ type: "added", mutation });
  }
  remove(mutation) {
    if (this.#mutations.delete(mutation)) {
      const scope = scopeFor(mutation);
      if (typeof scope === "string") {
        const scopedMutations = this.#scopes.get(scope);
        if (scopedMutations) {
          if (scopedMutations.length > 1) {
            const index = scopedMutations.indexOf(mutation);
            if (index !== -1) {
              scopedMutations.splice(index, 1);
            }
          } else if (scopedMutations[0] === mutation) {
            this.#scopes.delete(scope);
          }
        }
      }
    }
    this.notify({ type: "removed", mutation });
  }
  canRun(mutation) {
    const scope = scopeFor(mutation);
    if (typeof scope === "string") {
      const mutationsWithSameScope = this.#scopes.get(scope);
      const firstPendingMutation = mutationsWithSameScope?.find((m) => m.state.status === "pending");
      return !firstPendingMutation || firstPendingMutation === mutation;
    } else {
      return true;
    }
  }
  runNext(mutation) {
    const scope = scopeFor(mutation);
    if (typeof scope === "string") {
      const foundMutation = this.#scopes.get(scope)?.find((m) => m !== mutation && m.state.isPaused);
      return foundMutation?.continue() ?? Promise.resolve();
    } else {
      return Promise.resolve();
    }
  }
  clear() {
    notifyManager.batch(() => {
      this.#mutations.forEach((mutation) => {
        this.notify({ type: "removed", mutation });
      });
      this.#mutations.clear();
      this.#scopes.clear();
    });
  }
  getAll() {
    return Array.from(this.#mutations);
  }
  find(filters) {
    const defaultedFilters = { exact: true, ...filters };
    return this.getAll().find((mutation) => matchMutation(defaultedFilters, mutation));
  }
  findAll(filters = {}) {
    return this.getAll().filter((mutation) => matchMutation(filters, mutation));
  }
  notify(event) {
    notifyManager.batch(() => {
      this.listeners.forEach((listener) => {
        listener(event);
      });
    });
  }
  resumePausedMutations() {
    const pausedMutations = this.getAll().filter((x) => x.state.isPaused);
    return notifyManager.batch(() => Promise.all(pausedMutations.map((mutation) => mutation.continue().catch(noop))));
  }
};
function scopeFor(mutation) {
  return mutation.options.scope?.id;
}

// node_modules/@tanstack/query-core/build/modern/infiniteQueryBehavior.js
function infiniteQueryBehavior(pages) {
  return {
    onFetch: (context, query) => {
      const options = context.options;
      const direction = context.fetchOptions?.meta?.fetchMore?.direction;
      const oldPages = context.state.data?.pages || [];
      const oldPageParams = context.state.data?.pageParams || [];
      let result = { pages: [], pageParams: [] };
      let currentPage = 0;
      const fetchFn = async () => {
        let cancelled = false;
        const addSignalProperty = (object) => {
          addConsumeAwareSignal(object, () => context.signal, () => cancelled = true);
        };
        const queryFn = ensureQueryFn(context.options, context.fetchOptions);
        const fetchPage = async (data, param, previous) => {
          if (cancelled) {
            return Promise.reject();
          }
          if (param == null && data.pages.length) {
            return Promise.resolve(data);
          }
          const createQueryFnContext = () => {
            const queryFnContext2 = {
              client: context.client,
              queryKey: context.queryKey,
              pageParam: param,
              direction: previous ? "backward" : "forward",
              meta: context.options.meta
            };
            addSignalProperty(queryFnContext2);
            return queryFnContext2;
          };
          const queryFnContext = createQueryFnContext();
          const page = await queryFn(queryFnContext);
          const { maxPages } = context.options;
          const addTo = previous ? addToStart : addToEnd;
          return {
            pages: addTo(data.pages, page, maxPages),
            pageParams: addTo(data.pageParams, param, maxPages)
          };
        };
        if (direction && oldPages.length) {
          const previous = direction === "backward";
          const pageParamFn = previous ? getPreviousPageParam : getNextPageParam;
          const oldData = {
            pages: oldPages,
            pageParams: oldPageParams
          };
          const param = pageParamFn(options, oldData);
          result = await fetchPage(oldData, param, previous);
        } else {
          const remainingPages = pages ?? oldPages.length;
          do {
            const param = currentPage === 0 ? oldPageParams[0] ?? options.initialPageParam : getNextPageParam(options, result);
            if (currentPage > 0 && param == null) {
              break;
            }
            result = await fetchPage(result, param);
            currentPage++;
          } while (currentPage < remainingPages);
        }
        return result;
      };
      if (context.options.persister) {
        context.fetchFn = () => {
          return context.options.persister?.(fetchFn, {
            client: context.client,
            queryKey: context.queryKey,
            meta: context.options.meta,
            signal: context.signal
          }, query);
        };
      } else {
        context.fetchFn = fetchFn;
      }
    }
  };
}
function getNextPageParam(options, { pages, pageParams }) {
  const lastIndex = pages.length - 1;
  return pages.length > 0 ? options.getNextPageParam(pages[lastIndex], pages, pageParams[lastIndex], pageParams) : undefined;
}
function getPreviousPageParam(options, { pages, pageParams }) {
  return pages.length > 0 ? options.getPreviousPageParam?.(pages[0], pages, pageParams[0], pageParams) : undefined;
}

// node_modules/@tanstack/query-core/build/modern/queryClient.js
var QueryClient = class {
  #queryCache;
  #mutationCache;
  #defaultOptions;
  #queryDefaults;
  #mutationDefaults;
  #mountCount;
  #unsubscribeFocus;
  #unsubscribeOnline;
  constructor(config = {}) {
    this.#queryCache = config.queryCache || new QueryCache;
    this.#mutationCache = config.mutationCache || new MutationCache;
    this.#defaultOptions = config.defaultOptions || {};
    this.#queryDefaults = /* @__PURE__ */ new Map;
    this.#mutationDefaults = /* @__PURE__ */ new Map;
    this.#mountCount = 0;
  }
  mount() {
    this.#mountCount++;
    if (this.#mountCount !== 1)
      return;
    this.#unsubscribeFocus = focusManager.subscribe(async (focused) => {
      if (focused) {
        await this.resumePausedMutations();
        this.#queryCache.onFocus();
      }
    });
    this.#unsubscribeOnline = onlineManager.subscribe(async (online) => {
      if (online) {
        await this.resumePausedMutations();
        this.#queryCache.onOnline();
      }
    });
  }
  unmount() {
    this.#mountCount--;
    if (this.#mountCount !== 0)
      return;
    this.#unsubscribeFocus?.();
    this.#unsubscribeFocus = undefined;
    this.#unsubscribeOnline?.();
    this.#unsubscribeOnline = undefined;
  }
  isFetching(filters) {
    return this.#queryCache.findAll({ ...filters, fetchStatus: "fetching" }).length;
  }
  isMutating(filters) {
    return this.#mutationCache.findAll({ ...filters, status: "pending" }).length;
  }
  getQueryData(queryKey) {
    const options = this.defaultQueryOptions({ queryKey });
    return this.#queryCache.get(options.queryHash)?.state.data;
  }
  ensureQueryData(options) {
    const defaultedOptions = this.defaultQueryOptions(options);
    const query = this.#queryCache.build(this, defaultedOptions);
    const cachedData = query.state.data;
    if (cachedData === undefined) {
      return this.fetchQuery(options);
    }
    if (options.revalidateIfStale && query.isStaleByTime(resolveStaleTime(defaultedOptions.staleTime, query))) {
      this.prefetchQuery(defaultedOptions);
    }
    return Promise.resolve(cachedData);
  }
  getQueriesData(filters) {
    return this.#queryCache.findAll(filters).map(({ queryKey, state }) => {
      const data = state.data;
      return [queryKey, data];
    });
  }
  setQueryData(queryKey, updater, options) {
    const defaultedOptions = this.defaultQueryOptions({ queryKey });
    const query = this.#queryCache.get(defaultedOptions.queryHash);
    const prevData = query?.state.data;
    const data = functionalUpdate(updater, prevData);
    if (data === undefined) {
      return;
    }
    return this.#queryCache.build(this, defaultedOptions).setData(data, { ...options, manual: true });
  }
  setQueriesData(filters, updater, options) {
    return notifyManager.batch(() => this.#queryCache.findAll(filters).map(({ queryKey }) => [
      queryKey,
      this.setQueryData(queryKey, updater, options)
    ]));
  }
  getQueryState(queryKey) {
    const options = this.defaultQueryOptions({ queryKey });
    return this.#queryCache.get(options.queryHash)?.state;
  }
  removeQueries(filters) {
    const queryCache = this.#queryCache;
    notifyManager.batch(() => {
      queryCache.findAll(filters).forEach((query) => {
        queryCache.remove(query);
      });
    });
  }
  resetQueries(filters, options) {
    const queryCache = this.#queryCache;
    return notifyManager.batch(() => {
      queryCache.findAll(filters).forEach((query) => {
        query.reset();
      });
      return this.refetchQueries({
        type: "active",
        ...filters
      }, options);
    });
  }
  cancelQueries(filters, cancelOptions = {}) {
    const defaultedCancelOptions = { revert: true, ...cancelOptions };
    const promises = notifyManager.batch(() => this.#queryCache.findAll(filters).map((query) => query.cancel(defaultedCancelOptions)));
    return Promise.all(promises).then(noop).catch(noop);
  }
  invalidateQueries(filters, options = {}) {
    return notifyManager.batch(() => {
      this.#queryCache.findAll(filters).forEach((query) => {
        query.invalidate();
      });
      if (filters?.refetchType === "none") {
        return Promise.resolve();
      }
      return this.refetchQueries({
        ...filters,
        type: filters?.refetchType ?? filters?.type ?? "active"
      }, options);
    });
  }
  refetchQueries(filters, options = {}) {
    const fetchOptions = {
      ...options,
      cancelRefetch: options.cancelRefetch ?? true
    };
    const promises = notifyManager.batch(() => this.#queryCache.findAll(filters).filter((query) => !query.isDisabled() && !query.isStatic()).map((query) => {
      let promise = query.fetch(undefined, fetchOptions);
      if (!fetchOptions.throwOnError) {
        promise = promise.catch(noop);
      }
      return query.state.fetchStatus === "paused" ? Promise.resolve() : promise;
    }));
    return Promise.all(promises).then(noop);
  }
  fetchQuery(options) {
    const defaultedOptions = this.defaultQueryOptions(options);
    if (defaultedOptions.retry === undefined) {
      defaultedOptions.retry = false;
    }
    const query = this.#queryCache.build(this, defaultedOptions);
    return query.isStaleByTime(resolveStaleTime(defaultedOptions.staleTime, query)) ? query.fetch(defaultedOptions) : Promise.resolve(query.state.data);
  }
  prefetchQuery(options) {
    return this.fetchQuery(options).then(noop).catch(noop);
  }
  fetchInfiniteQuery(options) {
    options.behavior = infiniteQueryBehavior(options.pages);
    return this.fetchQuery(options);
  }
  prefetchInfiniteQuery(options) {
    return this.fetchInfiniteQuery(options).then(noop).catch(noop);
  }
  ensureInfiniteQueryData(options) {
    options.behavior = infiniteQueryBehavior(options.pages);
    return this.ensureQueryData(options);
  }
  resumePausedMutations() {
    if (onlineManager.isOnline()) {
      return this.#mutationCache.resumePausedMutations();
    }
    return Promise.resolve();
  }
  getQueryCache() {
    return this.#queryCache;
  }
  getMutationCache() {
    return this.#mutationCache;
  }
  getDefaultOptions() {
    return this.#defaultOptions;
  }
  setDefaultOptions(options) {
    this.#defaultOptions = options;
  }
  setQueryDefaults(queryKey, options) {
    this.#queryDefaults.set(hashKey(queryKey), {
      queryKey,
      defaultOptions: options
    });
  }
  getQueryDefaults(queryKey) {
    const defaults = [...this.#queryDefaults.values()];
    const result = {};
    defaults.forEach((queryDefault) => {
      if (partialMatchKey(queryKey, queryDefault.queryKey)) {
        Object.assign(result, queryDefault.defaultOptions);
      }
    });
    return result;
  }
  setMutationDefaults(mutationKey, options) {
    this.#mutationDefaults.set(hashKey(mutationKey), {
      mutationKey,
      defaultOptions: options
    });
  }
  getMutationDefaults(mutationKey) {
    const defaults = [...this.#mutationDefaults.values()];
    const result = {};
    defaults.forEach((queryDefault) => {
      if (partialMatchKey(mutationKey, queryDefault.mutationKey)) {
        Object.assign(result, queryDefault.defaultOptions);
      }
    });
    return result;
  }
  defaultQueryOptions(options) {
    if (options._defaulted) {
      return options;
    }
    const defaultedOptions = {
      ...this.#defaultOptions.queries,
      ...this.getQueryDefaults(options.queryKey),
      ...options,
      _defaulted: true
    };
    if (!defaultedOptions.queryHash) {
      defaultedOptions.queryHash = hashQueryKeyByOptions(defaultedOptions.queryKey, defaultedOptions);
    }
    if (defaultedOptions.refetchOnReconnect === undefined) {
      defaultedOptions.refetchOnReconnect = defaultedOptions.networkMode !== "always";
    }
    if (defaultedOptions.throwOnError === undefined) {
      defaultedOptions.throwOnError = !!defaultedOptions.suspense;
    }
    if (!defaultedOptions.networkMode && defaultedOptions.persister) {
      defaultedOptions.networkMode = "offlineFirst";
    }
    if (defaultedOptions.queryFn === skipToken) {
      defaultedOptions.enabled = false;
    }
    return defaultedOptions;
  }
  defaultMutationOptions(options) {
    if (options?._defaulted) {
      return options;
    }
    return {
      ...this.#defaultOptions.mutations,
      ...options?.mutationKey && this.getMutationDefaults(options.mutationKey),
      ...options,
      _defaulted: true
    };
  }
  clear() {
    this.#queryCache.clear();
    this.#mutationCache.clear();
  }
};
// src/auth/types.ts
var OMNI_CLAIMS_NAMESPACE = "https://manifold.omni.dev/@omni/claims/organizations";

// src/graphql/authentication.ts
class AuthenticationError extends Error {
  code;
  constructor(message, code) {
    super(message);
    this.name = "AuthenticationError";
    this.code = code;
  }
}
var validateClaims = (claims, config) => {
  const now = Math.floor(Date.now() / 1000);
  if (claims.exp !== undefined && claims.exp < now) {
    throw new AuthenticationError("Token has expired", "TOKEN_EXPIRED");
  }
  if (claims.iat !== undefined && claims.iat > now + 60) {
    throw new AuthenticationError("Token issued in the future", "INVALID_TOKEN_IAT");
  }
  const issuer = config?.expectedIssuer;
  if (issuer && claims.iss !== undefined && claims.iss !== issuer) {
    throw new AuthenticationError("Token issuer mismatch", "INVALID_TOKEN_ISSUER");
  }
};
var isIntrospectionQuery = (query) => {
  if (!query)
    return false;
  return query.includes("__schema") || query.includes("IntrospectionQuery");
};
var extractBearerToken = (header) => {
  return header?.split("Bearer ")[1];
};
var createAuthQueryClient = () => {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 30000,
        gcTime: 5 * 60000
      }
    }
  });
};
var createGetOrganizationClaimsFromCache = (queryClient) => {
  return (accessToken) => {
    const cached = queryClient.getQueryData([
      "UserInfo",
      { accessToken }
    ]);
    return cached?.[OMNI_CLAIMS_NAMESPACE] ?? [];
  };
};

// src/graphql/accessToken.ts
var ACCESS_TOKEN_ERROR = {
  invalidToken: "INVALID_TOKEN",
  invalidAudience: "INVALID_TOKEN_AUDIENCE",
  notAccessToken: "NOT_AN_ACCESS_TOKEN",
  userinfoRejected: "USERINFO_REJECTED",
  userinfoUnavailable: "USERINFO_UNAVAILABLE",
  subjectMismatch: "SUBJECT_MISMATCH",
  invalidClient: "INVALID_TOKEN_CLIENT"
};

class PolicyRefusal extends AuthenticationError {
  payload;
  constructor(message, code, payload) {
    super(message, code);
    this.payload = payload;
  }
}
var MAX_WARNED_MISMATCHES_PER_REASON = 200;

class SigningKeysUnavailable extends AuthenticationError {
  constructor() {
    super("Identity provider signing keys are unavailable", ACCESS_TOKEN_ERROR.userinfoUnavailable);
  }
}

class UnknownSigningKey extends AuthenticationError {
  constructor() {
    super("No identity provider signing key matches the token", ACCESS_TOKEN_ERROR.invalidToken);
  }
}
var resolveAccessTokenMode = (value, name = "AUTH_AUDIENCE_MODE") => {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) {
    console.warn(`${name} not set, access tokens for other APIs or clients are logged, not refused`);
    return "log";
  }
  if (normalized === "log" || normalized === "enforce")
    return normalized;
  console.warn(`${name} is "${value}", expected "log" or "enforce"; using "log", so access tokens for other APIs or clients are logged, not refused`);
  return "log";
};
var OUTAGE_GRACE_MS = 5 * 60000;
var OUTAGE_WARNING_INTERVAL_MS = 60000;
var isJwtFormat = (token) => token.split(".").length === 3;
var createAccessTokenVerifier = (config) => {
  const baseUrl = normalizeIdentifier(config.authBaseUrl);
  const issuer = config.issuer ?? baseUrl;
  const userinfoUrl = config.userinfoUrl ?? `${baseUrl}/oauth2/userinfo`;
  const audiences = toAudienceList(config.audience ?? []);
  const algorithms = toAlgorithmList(config.algorithms);
  const queryClient = config.queryClient ?? createAuthQueryClient();
  const doFetch = config.fetch ?? fetch;
  const mode = config.mode ?? "enforce";
  const logger = config.logger ?? console;
  const clientIds = (typeof config.clientIds === "string" ? config.clientIds.split(",") : [...config.clientIds ?? []]).map((value) => value.trim()).filter((value) => value.length > 0);
  const anyOpaqueClient = clientIds.length === 0 && config.opaqueClients === "any";
  const opaqueUnbound = anyOpaqueClient || clientIds.length === 0 && config.mode === undefined;
  const opted = config.mode !== undefined || config.clientIds !== undefined || config.opaqueClients !== undefined;
  if (opted) {
    logger.info(`[auth] Access token check: mode=${mode} audiences=${audiences.join(",") || "(none, every JWT refused)"} clients=${clientIds.join(",") || (anyOpaqueClient ? "(any)" : "(none)")}`);
  }
  if (clientIds.length === 0 && !anyOpaqueClient) {
    if (mode === "enforce") {
      const message = config.mode === "enforce" ? `[auth] AUTH_CLIENT_IDS is not set, so every opaque access token is refused (enforce mode). Set it to this API's sign-in client ids, or pass opaqueClients: "any" for an API with no client of its own` : `[auth] AUTH_CLIENT_IDS is not set, so opaque access tokens from any client are accepted. Set it to this API's sign-in client ids, or pass opaqueClients: "any" for an API with no client of its own; with mode "enforce" they are refused`;
      if (logger.error)
        logger.error(message);
      else
        logger.warn(message);
    } else {
      logger.warn("[auth] AUTH_CLIENT_IDS is not set: opaque access tokens are logged now and refused once this API enforces");
    }
  }
  const warned = new Map;
  const warnOnce = (code, aud, azp) => {
    const audience = Array.isArray(aud) ? aud.join(",") : String(aud ?? "-");
    const client = String(azp ?? "-");
    const key = `${audience}|${client}`;
    let seen = warned.get(code);
    if (!seen) {
      seen = new Set;
      warned.set(code, seen);
    }
    if (seen.has(key))
      return;
    if (seen.size >= MAX_WARNED_MISMATCHES_PER_REASON) {
      if (seen.size === MAX_WARNED_MISMATCHES_PER_REASON) {
        seen.add("\x00capped");
        logger.warn(`[auth] ${MAX_WARNED_MISMATCHES_PER_REASON} distinct ${code} mismatches logged, further ones suppressed`);
      }
      return;
    }
    seen.add(key);
    logger.warn(`[auth] ${code} (log mode, accepted): aud=${audience} azp=${client}`);
  };
  const outageWarnedAt = new Map;
  const warnOutage = (message) => {
    const now = Date.now();
    const last = outageWarnedAt.get(message);
    if (last !== undefined && now - last < OUTAGE_WARNING_INTERVAL_MS)
      return;
    outageWarnedAt.set(message, now);
    logger.warn(message);
  };
  let jwks = config.jwks;
  const getJwks = () => {
    jwks ??= createRemoteJWKSet(new URL(config.jwksUrl ?? `${baseUrl}/jwks`));
    return jwks;
  };
  const verifyJwt = async (token) => {
    if (mode === "enforce" && audiences.length === 0) {
      throw new AuthenticationError("This API accepts no JWT access tokens", ACCESS_TOKEN_ERROR.invalidAudience);
    }
    let typ;
    try {
      ({ typ } = decodeProtectedHeader(token));
    } catch {
      throw new AuthenticationError("Access token is malformed", ACCESS_TOKEN_ERROR.invalidToken);
    }
    let payload;
    try {
      ({ payload } = await jwtVerify(token, getJwks(), {
        issuer,
        algorithms,
        requiredClaims: ["exp"]
      }));
    } catch (err) {
      if (!isTokenFault(err))
        throw new SigningKeysUnavailable;
      if (isUnknownSigningKey(err))
        throw new UnknownSigningKey;
      throw new AuthenticationError("Access token signature, issuer or expiry is invalid", ACCESS_TOKEN_ERROR.invalidToken);
    }
    checkPolicy(payload, typ);
    return payload;
  };
  const checkPolicy = (payload, typ) => {
    if (!isAccessTokenType(typ)) {
      throw new PolicyRefusal(`Unexpected token type ${typ}`, ACCESS_TOKEN_ERROR.invalidToken, payload);
    }
    if (typeof payload.sub !== "string" || payload.sub.length === 0) {
      throw new PolicyRefusal("Missing required 'sub' claim", ACCESS_TOKEN_ERROR.invalidToken, payload);
    }
    if (audiences.length === 0) {
      throw new PolicyRefusal("This API accepts no JWT access tokens", ACCESS_TOKEN_ERROR.invalidAudience, payload);
    }
    if (!hasAcceptedAudience(payload, audiences)) {
      throw new PolicyRefusal("Access token audience is not accepted by this API", ACCESS_TOKEN_ERROR.invalidAudience, payload);
    }
    if (!hasScopeClaim(payload)) {
      throw new PolicyRefusal("Token is not an access token", ACCESS_TOKEN_ERROR.notAccessToken, payload);
    }
  };
  const fetchClaims = async (token) => {
    let response;
    try {
      response = await doFetch(userinfoUrl, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(1e4)
      });
    } catch {
      throw new AuthenticationError("Userinfo is unreachable", ACCESS_TOKEN_ERROR.userinfoUnavailable);
    }
    if (response.status >= 500 || response.status === 429) {
      throw new AuthenticationError(`Userinfo request failed (${response.status})`, ACCESS_TOKEN_ERROR.userinfoUnavailable);
    }
    if (!response.ok) {
      throw new AuthenticationError(`Userinfo refused the token (${response.status})`, ACCESS_TOKEN_ERROR.userinfoRejected);
    }
    const claims = await response.json();
    if (typeof claims?.sub !== "string" || claims.sub.length === 0) {
      throw new AuthenticationError("Userinfo returned no subject", ACCESS_TOKEN_ERROR.userinfoRejected);
    }
    return claims;
  };
  const queryKey = (accessToken) => ["UserInfo", { accessToken }];
  const getCachedClaims = (token) => queryClient.getQueryData(queryKey(token));
  const readClaims = async (token) => {
    try {
      return await queryClient.fetchQuery({
        queryKey: queryKey(token),
        queryFn: () => fetchClaims(token)
      });
    } catch (err) {
      const unavailable = err instanceof AuthenticationError && err.code === ACCESS_TOKEN_ERROR.userinfoUnavailable;
      if (!unavailable) {
        queryClient.removeQueries({ queryKey: queryKey(token), exact: true });
        throw err;
      }
      const state = queryClient.getQueryState(queryKey(token));
      if (state?.data !== undefined && Date.now() - state.dataUpdatedAt <= OUTAGE_GRACE_MS) {
        warnOutage("[auth] Identity provider unavailable, serving the token's last verified claims");
        return state.data;
      }
      throw err;
    }
  };
  const applyPolicy = (token, refusal, aud, azp) => {
    if (mode === "enforce") {
      if (refusal.code === ACCESS_TOKEN_ERROR.subjectMismatch) {
        queryClient.removeQueries({ queryKey: queryKey(token), exact: true });
      }
      throw refusal;
    }
    warnOnce(refusal.code, aud, azp);
  };
  const readUnverifiedJwt = (token) => {
    let payload;
    let typ;
    let alg;
    try {
      payload = decodeJwt(token);
      ({ typ, alg } = decodeProtectedHeader(token));
    } catch {
      throw new AuthenticationError("Access token is malformed", ACCESS_TOKEN_ERROR.invalidToken);
    }
    const now = Date.now();
    if (alg === undefined || !algorithms.includes(alg) || payload.iss !== issuer || typeof payload.exp !== "number" || payload.exp * 1000 <= now || payload.nbf !== undefined && (typeof payload.nbf !== "number" || payload.nbf * 1000 > now)) {
      throw new AuthenticationError("Access token algorithm, issuer or validity period is invalid", ACCESS_TOKEN_ERROR.invalidToken);
    }
    return { payload, typ };
  };
  const verifyJwtWithGrace = async (token) => {
    try {
      return await verifyJwt(token);
    } catch (err) {
      if (!(err instanceof SigningKeysUnavailable))
        throw err;
      const state = queryClient.getQueryState(queryKey(token));
      if (state?.data === undefined || Date.now() - state.dataUpdatedAt > OUTAGE_GRACE_MS) {
        throw err;
      }
      let unverified;
      try {
        unverified = readUnverifiedJwt(token);
      } catch (invalid) {
        queryClient.removeQueries({ queryKey: queryKey(token), exact: true });
        throw invalid;
      }
      const { payload, typ } = unverified;
      checkPolicy(payload, typ);
      warnOutage("[auth] Identity provider signing keys unavailable, checking the token against its last verified claims");
      return payload;
    }
  };
  const verify = async (token) => {
    if (!isJwtFormat(token)) {
      if (clientIds.length === 0 && !opaqueUnbound && mode === "enforce") {
        throw new PolicyRefusal("This API names no sign-in client, so it accepts no opaque access tokens", ACCESS_TOKEN_ERROR.invalidClient);
      }
      const claims = await readClaims(token);
      const azp = claims.azp;
      if (!opaqueUnbound && (typeof azp !== "string" || !clientIds.includes(azp))) {
        applyPolicy(token, new PolicyRefusal("Access token was not issued to this API's client", ACCESS_TOKEN_ERROR.invalidClient), undefined, azp);
      }
      return { claims, jwt: null };
    }
    let jwt;
    try {
      jwt = await verifyJwtWithGrace(token);
    } catch (err) {
      if (mode === "log" && (err instanceof SigningKeysUnavailable || err instanceof UnknownSigningKey)) {
        const { payload, typ } = readUnverifiedJwt(token);
        const claims = await readClaims(token);
        warnOutage("[auth] Signing key unavailable or unknown, the token was checked by userinfo alone (log mode)");
        if (payload.sub !== claims.sub) {
          queryClient.removeQueries({ queryKey: queryKey(token), exact: true });
          throw new AuthenticationError("Userinfo subject does not match the token", ACCESS_TOKEN_ERROR.subjectMismatch);
        }
        try {
          checkPolicy(payload, typ);
        } catch (policy) {
          if (!(policy instanceof PolicyRefusal))
            throw policy;
          warnOnce(policy.code, payload.aud, payload.azp);
        }
        return { claims, jwt: payload };
      }
      if (!(err instanceof PolicyRefusal) || !err.payload)
        throw err;
      const { payload } = err;
      applyPolicy(token, err, payload.aud, payload.azp);
      const claims = await readClaims(token);
      if (typeof payload.sub === "string" && payload.sub !== claims.sub) {
        warnOnce(ACCESS_TOKEN_ERROR.subjectMismatch, payload.aud, payload.azp);
      }
      return { claims, jwt: payload };
    }
    const claims = await readClaims(token);
    if (jwt.sub !== claims.sub) {
      applyPolicy(token, new PolicyRefusal("Userinfo subject does not match the token", ACCESS_TOKEN_ERROR.subjectMismatch), jwt.aud, jwt.azp);
    }
    return { claims, jwt };
  };
  return { verify, getCachedClaims, queryClient };
};
// node_modules/@escape.tech/graphql-armor-block-field-suggestions/dist/graphql-armor-block-field-suggestions.esm.js
import { GraphQLError } from "graphql";
var blockFieldSuggestionsDefaultOptions = {
  mask: "[Suggestion hidden]"
};
var formatter = (error, mask) => {
  if (error instanceof GraphQLError) {
    error.message = error.message.replace(/Did you mean ".+"\?/g, mask).trim();
  }
  return error;
};
var blockFieldSuggestionsPlugin = (options) => {
  var _options$mask;
  const mask = (_options$mask = options?.mask) !== null && _options$mask !== undefined ? _options$mask : blockFieldSuggestionsDefaultOptions.mask;
  return {
    onValidate: () => {
      return function onValidateEnd({
        valid,
        result,
        setResult
      }) {
        if (!valid) {
          setResult(result.map((error) => formatter(error, mask)));
        }
      };
    }
  };
};

// node_modules/@escape.tech/graphql-armor-cost-limit/dist/graphql-armor-cost-limit.esm.js
import { GraphQLError as GraphQLError2, Kind } from "graphql";
function _toPrimitive(input, hint) {
  if (typeof input !== "object" || input === null)
    return input;
  var prim = input[Symbol.toPrimitive];
  if (prim !== undefined) {
    var res = prim.call(input, hint || "default");
    if (typeof res !== "object")
      return res;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return (hint === "string" ? String : Number)(input);
}
function _toPropertyKey(arg) {
  var key = _toPrimitive(arg, "string");
  return typeof key === "symbol" ? key : String(key);
}
function _defineProperty(obj, key, value) {
  key = _toPropertyKey(key);
  if (key in obj) {
    Object.defineProperty(obj, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  } else {
    obj[key] = value;
  }
  return obj;
}
var costLimitDefaultOptions = {
  maxCost: 5000,
  objectCost: 2,
  scalarCost: 1,
  depthCostFactor: 1.5,
  flattenFragments: false,
  fragmentRecursionCost: 1000,
  ignoreIntrospection: true,
  exposeLimits: true,
  errorMessage: "Query validation error.",
  onAccept: [],
  onReject: [],
  propagateOnRejection: true
};

class CostLimitVisitor {
  constructor(context, options) {
    _defineProperty(this, "OperationDefinition", undefined);
    _defineProperty(this, "context", undefined);
    _defineProperty(this, "config", undefined);
    _defineProperty(this, "visitedFragments", undefined);
    this.context = context;
    this.config = Object.assign({}, costLimitDefaultOptions, ...Object.entries(options !== null && options !== undefined ? options : {}).map(([k, v]) => v === undefined ? {} : {
      [k]: v
    }));
    this.visitedFragments = new Map;
    this.OperationDefinition = {
      enter: this.onOperationDefinitionEnter.bind(this)
    };
  }
  onOperationDefinitionEnter(operation) {
    const complexity = this.computeComplexity(operation);
    if (complexity > this.config.maxCost) {
      const message = this.config.exposeLimits ? `Query Cost limit of ${this.config.maxCost} exceeded, found ${complexity}.` : this.config.errorMessage;
      const err = new GraphQLError2(`Syntax Error: ${message}`);
      for (const handler of this.config.onReject) {
        handler(this.context, err);
      }
      if (this.config.propagateOnRejection) {
        throw err;
      }
    } else {
      for (const handler of this.config.onAccept) {
        handler(this.context, {
          n: complexity
        });
      }
    }
  }
  computeComplexity(node, depth = 0) {
    if (this.config.ignoreIntrospection && "name" in node && node.name?.value === "__schema" && node.kind === Kind.FIELD) {
      return 0;
    }
    if (node.kind === Kind.OPERATION_DEFINITION) {
      return node.selectionSet.selections.reduce((v, child) => v + this.computeComplexity(child, depth + 1), 0);
    }
    let cost = this.config.scalarCost;
    if ("selectionSet" in node && node.selectionSet) {
      cost = this.config.objectCost;
      let setMultiplier = 1;
      if ("arguments" in node && node.arguments) {
        for (const arg of node.arguments) {
          if (arg.name.value === "first" || arg.name.value === "last") {
            if (arg.value.kind === "IntValue") {
              var _parseInt;
              setMultiplier = Math.max((_parseInt = parseInt(arg.value.value, 10)) !== null && _parseInt !== undefined ? _parseInt : 1, setMultiplier);
            }
            break;
          }
        }
      }
      for (const child of node.selectionSet.selections) {
        if (this.config.flattenFragments && (child.kind === Kind.INLINE_FRAGMENT || child.kind === Kind.FRAGMENT_SPREAD)) {
          cost += this.computeComplexity(child, depth);
        } else {
          cost += this.config.depthCostFactor * this.computeComplexity(child, depth + 1);
        }
      }
      cost *= setMultiplier;
    } else if (node.kind === Kind.FRAGMENT_SPREAD) {
      if (this.visitedFragments.has(node.name.value)) {
        var _this$visitedFragment;
        const visitCost = (_this$visitedFragment = this.visitedFragments.get(node.name.value)) !== null && _this$visitedFragment !== undefined ? _this$visitedFragment : 0;
        return cost + this.config.depthCostFactor * visitCost;
      } else {
        this.visitedFragments.set(node.name.value, -1);
      }
      const fragment = this.context.getFragment(node.name.value);
      if (fragment) {
        let fragmentCost;
        if (this.config.flattenFragments) {
          fragmentCost = this.computeComplexity(fragment, depth);
          cost += fragmentCost;
        } else {
          fragmentCost = this.computeComplexity(fragment, depth + 1);
          cost += this.config.depthCostFactor * fragmentCost;
        }
        if (this.visitedFragments.get(node.name.value) === -1) {
          this.visitedFragments.set(node.name.value, fragmentCost);
        }
      }
    }
    return cost;
  }
}
var costLimitRule = (options) => (context) => new CostLimitVisitor(context, options);
var costLimitPlugin = (options) => {
  return {
    onValidate({
      addValidationRule
    }) {
      addValidationRule(costLimitRule(options));
    }
  };
};

// node_modules/@escape.tech/graphql-armor/dist/graphql-armor.esm.js
import { GraphQLError as GraphQLError7 } from "graphql";

// node_modules/@escape.tech/graphql-armor-max-aliases/dist/graphql-armor-max-aliases.esm.js
import { GraphQLError as GraphQLError3, Kind as Kind2 } from "graphql";
function _toPrimitive2(input, hint) {
  if (typeof input !== "object" || input === null)
    return input;
  var prim = input[Symbol.toPrimitive];
  if (prim !== undefined) {
    var res = prim.call(input, hint || "default");
    if (typeof res !== "object")
      return res;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return (hint === "string" ? String : Number)(input);
}
function _toPropertyKey2(arg) {
  var key = _toPrimitive2(arg, "string");
  return typeof key === "symbol" ? key : String(key);
}
function _defineProperty2(obj, key, value) {
  key = _toPropertyKey2(key);
  if (key in obj) {
    Object.defineProperty(obj, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  } else {
    obj[key] = value;
  }
  return obj;
}
var maxAliasesDefaultOptions = {
  n: 15,
  allowList: ["__typename"],
  exposeLimits: true,
  errorMessage: "Query validation error.",
  onAccept: [],
  onReject: [],
  propagateOnRejection: true
};

class MaxAliasesVisitor {
  constructor(context, options) {
    _defineProperty2(this, "OperationDefinition", undefined);
    _defineProperty2(this, "context", undefined);
    _defineProperty2(this, "config", undefined);
    _defineProperty2(this, "visitedFragments", undefined);
    this.context = context;
    this.config = Object.assign({}, maxAliasesDefaultOptions, ...Object.entries(options !== null && options !== undefined ? options : {}).map(([k, v]) => v === undefined ? {} : {
      [k]: v
    }));
    this.visitedFragments = new Map;
    this.OperationDefinition = {
      enter: this.onOperationDefinitionEnter.bind(this)
    };
  }
  onOperationDefinitionEnter(operation) {
    const aliases = this.countAliases(operation);
    if (aliases > this.config.n) {
      const message = this.config.exposeLimits ? `Aliases limit of ${this.config.n} exceeded, found ${aliases}.` : this.config.errorMessage;
      const err = new GraphQLError3(`Syntax Error: ${message}`);
      for (const handler of this.config.onReject) {
        handler(this.context, err);
      }
      if (this.config.propagateOnRejection) {
        throw err;
      }
    } else {
      for (const handler of this.config.onAccept) {
        handler(this.context, {
          n: aliases
        });
      }
    }
  }
  countAliases(node) {
    let aliases = 0;
    if ("alias" in node && node.alias && !this.config.allowList.includes(node.alias.value) && !this.config.allowList.includes(node.name.value)) {
      ++aliases;
    }
    if ("selectionSet" in node && node.selectionSet) {
      for (const child of node.selectionSet.selections) {
        aliases += this.countAliases(child);
      }
    } else if (node.kind === Kind2.FRAGMENT_SPREAD) {
      if (this.visitedFragments.has(node.name.value)) {
        var _this$visitedFragment;
        return (_this$visitedFragment = this.visitedFragments.get(node.name.value)) !== null && _this$visitedFragment !== undefined ? _this$visitedFragment : 0;
      } else {
        this.visitedFragments.set(node.name.value, -1);
      }
      const fragment = this.context.getFragment(node.name.value);
      if (fragment) {
        const additionalAliases = this.countAliases(fragment);
        if (this.visitedFragments.get(node.name.value) === -1) {
          this.visitedFragments.set(node.name.value, additionalAliases);
        }
        aliases += additionalAliases;
      }
    }
    return aliases;
  }
}
var maxAliasesRule = (options) => (context) => new MaxAliasesVisitor(context, options);
var maxAliasesPlugin = (options) => {
  return {
    onValidate({
      addValidationRule
    }) {
      addValidationRule(maxAliasesRule(options));
    }
  };
};

// node_modules/@escape.tech/graphql-armor-max-depth/dist/graphql-armor-max-depth.esm.js
import { GraphQLError as GraphQLError4, Kind as Kind3 } from "graphql";
function _toPrimitive3(input, hint) {
  if (typeof input !== "object" || input === null)
    return input;
  var prim = input[Symbol.toPrimitive];
  if (prim !== undefined) {
    var res = prim.call(input, hint || "default");
    if (typeof res !== "object")
      return res;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return (hint === "string" ? String : Number)(input);
}
function _toPropertyKey3(arg) {
  var key = _toPrimitive3(arg, "string");
  return typeof key === "symbol" ? key : String(key);
}
function _defineProperty3(obj, key, value) {
  key = _toPropertyKey3(key);
  if (key in obj) {
    Object.defineProperty(obj, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  } else {
    obj[key] = value;
  }
  return obj;
}
var maxDepthDefaultOptions = {
  n: 6,
  ignoreIntrospection: true,
  flattenFragments: false,
  exposeLimits: true,
  errorMessage: "Query validation error.",
  onAccept: [],
  onReject: [],
  propagateOnRejection: true
};

class MaxDepthVisitor {
  constructor(context, options) {
    _defineProperty3(this, "OperationDefinition", undefined);
    _defineProperty3(this, "context", undefined);
    _defineProperty3(this, "config", undefined);
    _defineProperty3(this, "visitedFragments", undefined);
    this.context = context;
    this.config = Object.assign({}, maxDepthDefaultOptions, ...Object.entries(options !== null && options !== undefined ? options : {}).map(([k, v]) => v === undefined ? {} : {
      [k]: v
    }));
    this.visitedFragments = new Map;
    this.OperationDefinition = {
      enter: this.onOperationDefinitionEnter
    };
  }
  onOperationDefinitionEnter(operation) {
    const depth = this.countDepth(operation);
    if (depth > this.config.n) {
      const message = this.config.exposeLimits ? `Query depth limit of ${this.config.n} exceeded, found ${depth}.` : this.config.errorMessage;
      const err = new GraphQLError4(`Syntax Error: ${message}`);
      for (const handler of this.config.onReject) {
        handler(this.context, err);
      }
      if (this.config.propagateOnRejection) {
        throw err;
      }
    } else {
      for (const handler of this.config.onAccept) {
        handler(this.context, {
          n: depth
        });
      }
    }
  }
  countDepth(node, parentDepth = 0) {
    if (this.config.ignoreIntrospection && "name" in node && node.name?.value === "__schema" && node.kind === Kind3.FIELD) {
      return 0;
    }
    let depth = parentDepth;
    if ("selectionSet" in node && node.selectionSet) {
      for (const child of node.selectionSet.selections) {
        if (this.config.flattenFragments && (child.kind === Kind3.INLINE_FRAGMENT || child.kind === Kind3.FRAGMENT_SPREAD)) {
          depth = Math.max(depth, this.countDepth(child, parentDepth));
        } else {
          depth = Math.max(depth, this.countDepth(child, parentDepth + 1));
        }
      }
    } else if (node.kind == Kind3.FRAGMENT_SPREAD) {
      if (!this.config.flattenFragments) {
        parentDepth += 1;
      }
      if (this.visitedFragments.has(node.name.value)) {
        var _this$visitedFragment;
        return parentDepth + ((_this$visitedFragment = this.visitedFragments.get(node.name.value)) !== null && _this$visitedFragment !== undefined ? _this$visitedFragment : 0);
      } else {
        this.visitedFragments.set(node.name.value, -1);
      }
      const fragment = this.context.getFragment(node.name.value);
      if (fragment) {
        let fragmentDepth = this.countDepth(fragment, 0);
        depth = Math.max(depth, parentDepth + fragmentDepth);
        if (this.visitedFragments.get(node.name.value) === -1) {
          this.visitedFragments.set(node.name.value, fragmentDepth);
        }
      }
    }
    return depth;
  }
}
var maxDepthRule = (options) => (context) => new MaxDepthVisitor(context, options);
var maxDepthPlugin = (options) => {
  return {
    onValidate({
      addValidationRule
    }) {
      addValidationRule(maxDepthRule(options));
    }
  };
};

// node_modules/@escape.tech/graphql-armor-max-directives/dist/graphql-armor-max-directives.esm.js
import { GraphQLError as GraphQLError5, Kind as Kind4 } from "graphql";
function _toPrimitive4(input, hint) {
  if (typeof input !== "object" || input === null)
    return input;
  var prim = input[Symbol.toPrimitive];
  if (prim !== undefined) {
    var res = prim.call(input, hint || "default");
    if (typeof res !== "object")
      return res;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return (hint === "string" ? String : Number)(input);
}
function _toPropertyKey4(arg) {
  var key = _toPrimitive4(arg, "string");
  return typeof key === "symbol" ? key : String(key);
}
function _defineProperty4(obj, key, value) {
  key = _toPropertyKey4(key);
  if (key in obj) {
    Object.defineProperty(obj, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  } else {
    obj[key] = value;
  }
  return obj;
}
var maxDirectivesDefaultOptions = {
  n: 50,
  exposeLimits: true,
  errorMessage: "Query validation error.",
  onAccept: [],
  onReject: [],
  propagateOnRejection: true
};

class MaxDirectivesVisitor {
  constructor(context, options) {
    _defineProperty4(this, "OperationDefinition", undefined);
    _defineProperty4(this, "context", undefined);
    _defineProperty4(this, "config", undefined);
    _defineProperty4(this, "visitedFragments", undefined);
    this.context = context;
    this.config = Object.assign({}, maxDirectivesDefaultOptions, ...Object.entries(options !== null && options !== undefined ? options : {}).map(([k, v]) => v === undefined ? {} : {
      [k]: v
    }));
    this.visitedFragments = new Map;
    this.OperationDefinition = {
      enter: this.onOperationDefinitionEnter.bind(this)
    };
  }
  onOperationDefinitionEnter(operation) {
    const directives = this.countDirectives(operation);
    if (directives > this.config.n) {
      const message = this.config.exposeLimits ? `Directives limit of ${this.config.n} exceeded, found ${directives}.` : this.config.errorMessage;
      const err = new GraphQLError5(`Syntax Error: ${message}`);
      for (const handler of this.config.onReject) {
        handler(this.context, err);
      }
      if (this.config.propagateOnRejection) {
        throw err;
      }
    } else {
      for (const handler of this.config.onAccept) {
        handler(this.context, {
          n: directives
        });
      }
    }
  }
  countDirectives(node) {
    let directives = 0;
    if (node.directives) {
      directives += node.directives.length;
    }
    if ("selectionSet" in node && node.selectionSet) {
      for (const child of node.selectionSet.selections) {
        directives += this.countDirectives(child);
      }
    } else if (node.kind === Kind4.FRAGMENT_SPREAD) {
      if (this.visitedFragments.has(node.name.value)) {
        var _this$visitedFragment;
        return (_this$visitedFragment = this.visitedFragments.get(node.name.value)) !== null && _this$visitedFragment !== undefined ? _this$visitedFragment : 0;
      } else {
        this.visitedFragments.set(node.name.value, -1);
      }
      const fragment = this.context.getFragment(node.name.value);
      if (fragment) {
        const additionalDirectives = this.countDirectives(fragment);
        if (this.visitedFragments.get(node.name.value) === -1) {
          this.visitedFragments.set(node.name.value, additionalDirectives);
        }
        directives += additionalDirectives;
      }
    }
    return directives;
  }
}
var maxDirectivesRule = (options) => (context) => new MaxDirectivesVisitor(context, options);
var maxDirectivesPlugin = (options) => {
  return {
    onValidate({
      addValidationRule
    }) {
      addValidationRule(maxDirectivesRule(options));
    }
  };
};

// node_modules/@escape.tech/graphql-armor-max-tokens/dist/graphql-armor-max-tokens.esm.js
import { TokenKind, GraphQLError as GraphQLError6 } from "graphql";
import { Parser } from "graphql/language/parser";
function _toPrimitive5(input, hint) {
  if (typeof input !== "object" || input === null)
    return input;
  var prim = input[Symbol.toPrimitive];
  if (prim !== undefined) {
    var res = prim.call(input, hint || "default");
    if (typeof res !== "object")
      return res;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return (hint === "string" ? String : Number)(input);
}
function _toPropertyKey5(arg) {
  var key = _toPrimitive5(arg, "string");
  return typeof key === "symbol" ? key : String(key);
}
function _defineProperty5(obj, key, value) {
  key = _toPropertyKey5(key);
  if (key in obj) {
    Object.defineProperty(obj, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  } else {
    obj[key] = value;
  }
  return obj;
}
var maxTokenDefaultOptions = {
  n: 1000,
  exposeLimits: true,
  errorMessage: "Query validation error.",
  onAccept: [],
  onReject: [],
  propagateOnRejection: true
};

class MaxTokensParserWLexer extends Parser {
  get tokenCount() {
    return this._tokenCount;
  }
  constructor(source, options) {
    super(source, options);
    _defineProperty5(this, "_tokenCount", 0);
    _defineProperty5(this, "config", undefined);
    this.config = Object.assign({}, maxTokenDefaultOptions, ...Object.entries(options !== null && options !== undefined ? options : {}).map(([k, v]) => v === undefined ? {} : {
      [k]: v
    }));
    const lexer = this._lexer;
    this._lexer = new Proxy(lexer, {
      get: (target, prop, receiver) => {
        if (prop === "advance") {
          return () => {
            const token = target.advance();
            if (token.kind !== TokenKind.EOF) {
              this._tokenCount++;
            }
            if (this._tokenCount > this.config.n) {
              const message = this.config.exposeLimits ? `Token limit of ${this.config.n} exceeded.` : this.config.errorMessage;
              const err = new GraphQLError6(`Syntax Error: ${message}`);
              for (const handler of this.config.onReject) {
                handler(null, err);
              }
              if (this.config.propagateOnRejection) {
                throw err;
              }
            }
            for (const handler of this.config.onAccept) {
              handler(null, {
                n: this._tokenCount
              });
            }
            return token;
          };
        }
        return Reflect.get(target, prop, receiver);
      }
    });
  }
}
function maxTokensPlugin(config) {
  function parseWithTokenLimit(source, options) {
    const parser = new MaxTokensParserWLexer(source, Object.assign({}, options, config));
    return parser.parseDocument();
  }
  return {
    onParse({
      setParseFn
    }) {
      setParseFn(parseWithTokenLimit);
    }
  };
}

// node_modules/@escape.tech/graphql-armor/dist/graphql-armor.esm.js
function _toPrimitive6(input, hint) {
  if (typeof input !== "object" || input === null)
    return input;
  var prim = input[Symbol.toPrimitive];
  if (prim !== undefined) {
    var res = prim.call(input, hint || "default");
    if (typeof res !== "object")
      return res;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return (hint === "string" ? String : Number)(input);
}
function _toPropertyKey6(arg) {
  var key = _toPrimitive6(arg, "string");
  return typeof key === "symbol" ? key : String(key);
}
function _defineProperty6(obj, key, value) {
  key = _toPropertyKey6(key);
  if (key in obj) {
    Object.defineProperty(obj, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  } else {
    obj[key] = value;
  }
  return obj;
}
class EnvelopProtection {
  constructor(config) {
    _defineProperty6(this, "config", undefined);
    _defineProperty6(this, "enabledByDefault", true);
    this.config = config;
  }
}

class EnvelopBlockFieldSuggestionProtection extends EnvelopProtection {
  get isEnabled() {
    var _this$config$blockFie;
    if (!this.config.blockFieldSuggestion) {
      return this.enabledByDefault;
    }
    return (_this$config$blockFie = this.config.blockFieldSuggestion.enabled) !== null && _this$config$blockFie !== undefined ? _this$config$blockFie : this.enabledByDefault;
  }
  protect() {
    return {
      plugins: [blockFieldSuggestionsPlugin(this.config.blockFieldSuggestion)]
    };
  }
}

class EnvelopCostLimitProtection extends EnvelopProtection {
  get isEnabled() {
    var _this$config$costLimi;
    if (!this.config.costLimit) {
      return this.enabledByDefault;
    }
    return (_this$config$costLimi = this.config.costLimit.enabled) !== null && _this$config$costLimi !== undefined ? _this$config$costLimi : this.enabledByDefault;
  }
  protect() {
    return {
      plugins: [costLimitPlugin(this.config.costLimit)]
    };
  }
}

class EnvelopMaxAliasesProtection extends EnvelopProtection {
  get isEnabled() {
    var _this$config$maxAlias;
    if (!this.config.maxAliases) {
      return this.enabledByDefault;
    }
    return (_this$config$maxAlias = this.config.maxAliases.enabled) !== null && _this$config$maxAlias !== undefined ? _this$config$maxAlias : this.enabledByDefault;
  }
  protect() {
    return {
      plugins: [maxAliasesPlugin(this.config.maxAliases)]
    };
  }
}

class EnvelopMaxDepthProtection extends EnvelopProtection {
  get isEnabled() {
    var _this$config$maxDepth;
    if (!this.config.maxDepth) {
      return this.enabledByDefault;
    }
    return (_this$config$maxDepth = this.config.maxDepth.enabled) !== null && _this$config$maxDepth !== undefined ? _this$config$maxDepth : this.enabledByDefault;
  }
  protect() {
    return {
      plugins: [maxDepthPlugin(this.config.maxDepth)]
    };
  }
}

class EnvelopMaxDirectivesProtection extends EnvelopProtection {
  get isEnabled() {
    var _this$config$maxDirec;
    if (!this.config.maxDirectives) {
      return this.enabledByDefault;
    }
    return (_this$config$maxDirec = this.config.maxDirectives.enabled) !== null && _this$config$maxDirec !== undefined ? _this$config$maxDirec : this.enabledByDefault;
  }
  protect() {
    return {
      plugins: [maxDirectivesPlugin(this.config.maxDirectives)]
    };
  }
}

class EnvelopMaxTokensProtection extends EnvelopProtection {
  get isEnabled() {
    var _this$config$maxToken;
    if (!this.config.maxTokens) {
      return this.enabledByDefault;
    }
    return (_this$config$maxToken = this.config.maxTokens.enabled) !== null && _this$config$maxToken !== undefined ? _this$config$maxToken : this.enabledByDefault;
  }
  protect() {
    return {
      plugins: [maxTokensPlugin(this.config.maxTokens)]
    };
  }
}
class EnvelopArmor {
  constructor(config = {}) {
    _defineProperty6(this, "protections", undefined);
    this.protections = [new EnvelopBlockFieldSuggestionProtection(config), new EnvelopMaxTokensProtection(config), new EnvelopMaxDirectivesProtection(config), new EnvelopMaxAliasesProtection(config), new EnvelopCostLimitProtection(config), new EnvelopMaxDepthProtection(config)];
  }
  protect() {
    const plugins = [];
    for (const protection of this.protections) {
      if (protection.isEnabled) {
        const enhancements = protection.protect();
        plugins.push(...enhancements.plugins);
      }
    }
    return {
      plugins
    };
  }
}

// src/graphql/queryLimits.ts
import { GraphQLError as GraphQLError8, Kind as Kind5, visit } from "graphql";
var DEFAULT_MAX_PAGE_SIZE = 100;
var DEFAULT_MAX_COST = 1000;
var DEFAULT_MAX_TOKENS = 1000;
var ROWLESS_CONNECTION_FIELDS = new Set([
  "totalCount",
  "pageInfo",
  "__typename"
]);
var positiveInt = (value, fallback) => value !== undefined && Number.isInteger(value) && value > 0 ? value : fallback;
var resolveMaxCost = (maxCost) => {
  if (Number.isFinite(maxCost) && maxCost > 0)
    return maxCost;
  console.warn(`GraphQL maxCost ${maxCost} is not a positive number, using the default query cost limit of ${DEFAULT_MAX_COST}`);
  return DEFAULT_MAX_COST;
};
var resolveMaxTokens = (maxTokens) => {
  if (maxTokens === false)
    return null;
  if (maxTokens === undefined)
    return DEFAULT_MAX_TOKENS;
  if (Number.isInteger(maxTokens) && maxTokens > 0)
    return maxTokens;
  console.warn(`GraphQL maxTokens ${maxTokens} is not a positive integer, using the default token limit of ${DEFAULT_MAX_TOKENS}`);
  return DEFAULT_MAX_TOKENS;
};
var resolvePageSizes = (config) => {
  const maxPageSize = positiveInt(config.maxPageSize, DEFAULT_MAX_PAGE_SIZE);
  const defaultPageSize = Math.min(positiveInt(config.defaultPageSize, maxPageSize), maxPageSize);
  return { maxPageSize, defaultPageSize };
};
var selectOperation = (document, operationName) => {
  const operations = document.definitions.filter((d) => d.kind === Kind5.OPERATION_DEFINITION);
  if (operationName) {
    return operations.find((op) => op.name?.value === operationName);
  }
  return operations.length === 1 ? operations[0] : undefined;
};
var fragmentsOf = (document) => new Map(document.definitions.filter((d) => d.kind === Kind5.FRAGMENT_DEFINITION).map((d) => [d.name.value, d]));
var spreadsOf = (selectionSet) => {
  const names = new Set;
  const collect = (set) => {
    for (const selection of set.selections) {
      if (selection.kind === Kind5.FRAGMENT_SPREAD)
        names.add(selection.name.value);
      else if (selection.selectionSet)
        collect(selection.selectionSet);
    }
  };
  collect(selectionSet);
  return names;
};
var hasFragmentCycle = (fragments) => {
  const state = new Map;
  const cyclesFrom = (name) => {
    const seen = state.get(name);
    if (seen)
      return seen === "open";
    const fragment = fragments.get(name);
    if (!fragment)
      return false;
    state.set(name, "open");
    for (const next of spreadsOf(fragment.selectionSet))
      if (cyclesFrom(next))
        return true;
    state.set(name, "done");
    return false;
  };
  for (const name of fragments.keys())
    if (cyclesFrom(name))
      return true;
  return false;
};
var fragmentKey = (name, type) => `${name}\x00${type?.name ?? ""}`;
var variablesWithDefaults = (operation, variables) => {
  const values = { ...variables };
  for (const definition of operation.variableDefinitions ?? []) {
    const name = definition.variable.name.value;
    if (values[name] === undefined && definition.defaultValue) {
      values[name] = definition.defaultValue.kind === Kind5.INT ? Number(definition.defaultValue.value) : null;
    }
  }
  return values;
};
var intArg = (field, name, variables) => {
  const arg = field.arguments?.find((a) => a.name.value === name);
  if (!arg)
    return null;
  if (arg.value.kind === Kind5.INT)
    return Number(arg.value.value);
  if (arg.value.kind === Kind5.VARIABLE) {
    const value = variables[arg.value.name.value];
    return typeof value === "number" ? value : null;
  }
  return null;
};
var fieldDefinition = (parentType, name) => parentType && ("getFields" in parentType) && !("parseValue" in parentType) ? parentType.getFields()[name] : undefined;
var namedType = (type) => {
  let named = type;
  while ("ofType" in named)
    named = named.ofType;
  return named;
};
var narrowType = (schema, typeName, fallback) => (schema && typeName ? schema.getType(typeName) : undefined) ?? fallback;
var rootType = (schema, operation) => {
  if (!schema)
    return;
  if (operation.operation === "mutation")
    return schema.getMutationType() ?? undefined;
  if (operation.operation === "subscription")
    return schema.getSubscriptionType() ?? undefined;
  return schema.getQueryType() ?? undefined;
};
var walkFields = (operation, fragments, schema, onField) => {
  const walked = new Set;
  const walk = (selectionSet, parentType) => {
    for (const selection of selectionSet.selections) {
      if (selection.kind === Kind5.FIELD) {
        const definition = fieldDefinition(parentType, selection.name.value);
        onField({ field: selection, parentType, definition });
        if (selection.selectionSet) {
          walk(selection.selectionSet, definition ? namedType(definition.type) : undefined);
        }
      } else if (selection.kind === Kind5.INLINE_FRAGMENT) {
        walk(selection.selectionSet, narrowType(schema, selection.typeCondition?.name.value, parentType));
      } else {
        const fragment = fragments.get(selection.name.value);
        if (!fragment)
          continue;
        const type = narrowType(schema, fragment.typeCondition.name.value, parentType);
        const key = fragmentKey(selection.name.value, type);
        if (walked.has(key))
          continue;
        walked.add(key);
        walk(fragment.selectionSet, type);
      }
    }
  };
  walk(operation.selectionSet, rootType(schema, operation));
};
var takesFirst = (definition) => !!definition?.args.some((a) => a.name === "first");
var isPaginated = ({ field, definition }, hasSchema) => {
  if (hasSchema)
    return takesFirst(definition);
  if (field.arguments?.some((a) => a.name.value === "first" || a.name.value === "last"))
    return true;
  return !!field.selectionSet?.selections.some((s) => s.kind === Kind5.FIELD && (s.name.value === "nodes" || s.name.value === "edges"));
};
var pageSizeOf = (field, variables, maxPageSize, defaultPageSize) => {
  const sizes = [
    intArg(field, "first", variables),
    intArg(field, "last", variables)
  ].filter((n) => n !== null);
  if (!sizes.length)
    return defaultPageSize;
  return Math.max(Math.min(...sizes, maxPageSize), 0);
};
var computeQueryCost = (document, options = {}) => {
  const operation = selectOperation(document, options.operationName);
  if (!operation)
    return null;
  const fragments = fragmentsOf(document);
  if (hasFragmentCycle(fragments))
    return Number.POSITIVE_INFINITY;
  const { schema } = options;
  const { maxPageSize, defaultPageSize } = resolvePageSizes(options);
  const objectCost = options.objectCost ?? 2;
  const scalarCost = options.scalarCost ?? 1;
  const depthCostFactor = options.depthCostFactor ?? 1.5;
  const ignoreIntrospection = options.ignoreIntrospection ?? true;
  const variables = variablesWithDefaults(operation, options.variables);
  const fragmentCosts = new Map;
  const fragmentRows = new Map;
  const selectionCost = (selectionSet, parentType) => {
    let cost = 0;
    for (const selection of selectionSet.selections) {
      if (selection.kind === Kind5.FIELD) {
        cost += fieldCost(selection, parentType);
      } else if (selection.kind === Kind5.INLINE_FRAGMENT) {
        cost += selectionCost(selection.selectionSet, narrowType(schema, selection.typeCondition?.name.value, parentType));
      } else {
        const fragment = fragments.get(selection.name.value);
        if (!fragment)
          continue;
        const type = narrowType(schema, fragment.typeCondition.name.value, parentType);
        const key = fragmentKey(selection.name.value, type);
        let fragmentCost = fragmentCosts.get(key);
        if (fragmentCost === undefined) {
          fragmentCost = selectionCost(fragment.selectionSet, type);
          fragmentCosts.set(key, fragmentCost);
        }
        cost += fragmentCost;
      }
    }
    return cost;
  };
  const readsRows = (selectionSet) => selectionSet.selections.some((selection) => {
    if (selection.kind === Kind5.FIELD)
      return !ROWLESS_CONNECTION_FIELDS.has(selection.name.value);
    if (selection.kind === Kind5.INLINE_FRAGMENT)
      return readsRows(selection.selectionSet);
    const name = selection.name.value;
    const fragment = fragments.get(name);
    if (!fragment)
      return false;
    let rows = fragmentRows.get(name);
    if (rows === undefined) {
      rows = readsRows(fragment.selectionSet);
      fragmentRows.set(name, rows);
    }
    return rows;
  });
  const fieldCost = (field, parentType) => {
    const name = field.name.value;
    if (ignoreIntrospection && (name === "__schema" || name === "__type"))
      return 0;
    if (!field.selectionSet)
      return scalarCost;
    const definition = fieldDefinition(parentType, name);
    const childType = definition ? namedType(definition.type) : undefined;
    const rows = isPaginated({ field, parentType, definition }, !!schema) && readsRows(field.selectionSet) ? Math.max(pageSizeOf(field, variables, maxPageSize, defaultPageSize), 1) : 1;
    return (objectCost + depthCostFactor * selectionCost(field.selectionSet, childType)) * rows;
  };
  return selectionCost(operation.selectionSet, rootType(schema, operation));
};
var REFUSED = { status: 400 };
var MAX_REWRITES_PER_DOCUMENT = 32;
var createPlanner = () => {
  const cache = new WeakMap;
  return (schema, document, operationName) => {
    let bySchema = cache.get(schema);
    if (!bySchema) {
      bySchema = new WeakMap;
      cache.set(schema, bySchema);
    }
    let byOperation = bySchema.get(document);
    if (!byOperation) {
      byOperation = new Map;
      bySchema.set(document, byOperation);
    }
    const key = operationName ?? "";
    const cached = byOperation.get(key);
    if (cached !== undefined)
      return cached;
    const operation = selectOperation(document, operationName);
    let plan = null;
    if (operation) {
      const fragments = fragmentsOf(document);
      const sites = [];
      const seen = new Set;
      walkFields(operation, fragments, schema, (visit) => {
        const { field, parentType, definition } = visit;
        if (seen.has(field) || !isPaginated(visit, true))
          return;
        seen.add(field);
        sites.push({
          field,
          label: `${parentType?.name ?? "?"}.${field.name.value}`,
          takesFirst: takesFirst(definition)
        });
      });
      plan = {
        operation,
        cyclic: hasFragmentCycle(fragments),
        sites,
        rewrites: new Map
      };
    }
    byOperation.set(key, plan);
    return plan;
  };
};
var withDefaultPageSize = (document, fields, pageSize) => visit(document, {
  Field(node) {
    if (!fields.has(node))
      return;
    const first = {
      kind: Kind5.ARGUMENT,
      name: { kind: Kind5.NAME, value: "first" },
      value: { kind: Kind5.INT, value: String(pageSize) }
    };
    return {
      ...node,
      arguments: [
        ...(node.arguments ?? []).filter((a) => a.name.value !== "first"),
        first
      ]
    };
  }
});
var createQueryLimitsPlugin = (config) => {
  const maxCost = resolveMaxCost(config.maxCost);
  const maxTokens = resolveMaxTokens(config.maxTokens);
  const { maxPageSize, defaultPageSize } = resolvePageSizes(config);
  const planFor = createPlanner();
  const enforce = (args) => {
    const { schema, document, operationName, variableValues } = args;
    const plan = planFor(schema, document, operationName);
    if (!plan)
      return { document };
    if (plan.cyclic) {
      return {
        errors: [
          new GraphQLError8("Fragments must not spread each other in a cycle", {
            extensions: { code: "GRAPHQL_VALIDATION_FAILED", http: REFUSED }
          })
        ]
      };
    }
    const variables = variablesWithDefaults(plan.operation, variableValues);
    const errors = [];
    const needDefault = [];
    plan.sites.forEach((site, index) => {
      const first = intArg(site.field, "first", variables);
      const last = intArg(site.field, "last", variables);
      for (const [name, value] of [
        ["first", first],
        ["last", last]
      ]) {
        if (value !== null && (value < 0 || value > maxPageSize)) {
          errors.push(new GraphQLError8(`\`${name}\` on ${site.label} must be between 0 and ${maxPageSize}, got ${value}. Request more rows a page at a time with \`after: pageInfo.endCursor\``, {
            nodes: [site.field],
            extensions: {
              code: "PAGE_SIZE_LIMIT",
              maxPageSize,
              http: REFUSED
            }
          }));
        }
      }
      if (first === null && last === null && site.takesFirst)
        needDefault.push(index);
    });
    if (errors.length)
      return { errors };
    const cost = computeQueryCost(document, {
      schema,
      operationName,
      variables: variableValues,
      maxPageSize,
      defaultPageSize,
      objectCost: config.objectCost,
      scalarCost: config.scalarCost,
      depthCostFactor: config.depthCostFactor,
      ignoreIntrospection: config.ignoreIntrospection
    });
    if (cost !== null && !(cost <= maxCost)) {
      const found = Number.isFinite(cost) ? Math.ceil(cost) : "more";
      return {
        errors: [
          new GraphQLError8(`Query Cost limit of ${maxCost} exceeded, found ${found}. Request fewer rows per page (\`first\`) or fewer fields`, {
            extensions: { code: "QUERY_COST_LIMIT", maxCost, http: REFUSED }
          })
        ]
      };
    }
    if (!needDefault.length)
      return { document };
    const key = needDefault.join(",");
    const cached = plan.rewrites.get(key);
    if (cached)
      return { document: cached };
    const rewritten = withDefaultPageSize(document, new Set(needDefault.map((i) => plan.sites[i].field)), defaultPageSize);
    if (plan.rewrites.size < MAX_REWRITES_PER_DOCUMENT)
      plan.rewrites.set(key, rewritten);
    return { document: rewritten };
  };
  return {
    onParse({ parseFn, setParseFn }) {
      if (maxTokens === null)
        return;
      setParseFn((source, options) => parseFn(source, {
        ...options,
        maxTokens: Math.min(options?.maxTokens ?? maxTokens, maxTokens)
      }));
    },
    onExecute({ args, setResultAndStopExecution }) {
      const result = enforce(args);
      if (result.errors)
        setResultAndStopExecution({ errors: result.errors });
      else
        args.document = result.document;
    },
    onSubscribe({ args, setResultAndStopExecution }) {
      const result = enforce(args);
      if (result.errors)
        setResultAndStopExecution({ errors: result.errors });
      else
        args.document = result.document;
    }
  };
};

// src/graphql/armor.ts
var createArmorPlugins = (config) => {
  const armor = new EnvelopArmor({
    blockFieldSuggestion: {
      enabled: config.blockFieldSuggestions ?? false
    },
    maxDepth: {
      enabled: true,
      n: config.maxDepth ?? 10,
      flattenFragments: true
    },
    costLimit: {
      enabled: false
    },
    maxTokens: {
      enabled: false
    }
  });
  return [
    ...armor.protect().plugins,
    createQueryLimitsPlugin(config)
  ];
};
// src/graphql/noRelationFilters.ts
var relationKey = (relation, build) => {
  const registry = build.input.pgRegistry;
  const codec = relation.localCodec;
  const relations = registry.pgRelations[codec.name] ?? {};
  const relationName = Object.keys(relations).find((name) => relations[name] === relation);
  if (!relationName)
    return null;
  const details = { registry, codec, relationName };
  const { inflection } = build;
  const field = !relation.isReferencee ? inflection.singleRelation(details) : relation.isUnique ? inflection.singleRelationBackwards(details) : inflection._manyRelation(details);
  return `${inflection.tableType(codec)}.${field}`;
};
var createNoRelationFiltersPlugin = ({
  whitelist = {}
} = {}) => {
  const keep = new Set(Object.keys(whitelist));
  return {
    name: "NoRelationFiltersPlugin",
    version: "1.0.0",
    schema: {
      entityBehavior: {
        pgCodecRelation: {
          override: {
            provides: ["NoRelationFiltersPlugin"],
            callback: (behavior, relation, build) => {
              if (keep.size) {
                const key = relationKey(relation, build);
                if (key && keep.has(key))
                  return behavior;
              }
              return [behavior, "-filterBy"];
            }
          }
        }
      }
    }
  };
};
var NoRelationFiltersPlugin = createNoRelationFiltersPlugin();
// src/graphql/observer.ts
import { EXPORTABLE } from "graphile-export/helpers";
import { context, lambda } from "postgraphile/grafast";
import { extendSchema, gql } from "postgraphile/utils";
var baseFields = (identityProviderIdType) => [
  { name: "rowId", type: "UUID!" },
  { name: "identityProviderId", type: identityProviderIdType },
  { name: "name", type: "String!" },
  { name: "email", type: "String!" }
];
var createObserverPlugin = (config) => {
  const allFields = [
    ...baseFields(config?.identityProviderIdType ?? "UUID!"),
    ...config?.extraFields ?? []
  ];
  const fieldDefs = allFields.map((f) => `      ${f.name}: ${f.type}`).join(`
`);
  return extendSchema({
    typeDefs: gql`
    """
    The currently authenticated user.
    """
    type Observer {
${fieldDefs}
    }

    extend type Query {
      """
      Returns the currently authenticated user (observer).
      Returns null if not authenticated.
      """
      observer: Observer
    }
  `,
    plans: {
      Query: {
        observer: EXPORTABLE((context, lambda, allFields) => function observer() {
          const $observer = context().get("observer");
          return lambda($observer, (observer) => {
            if (!observer)
              return null;
            const result = {};
            for (const field of allFields) {
              const key = field.contextKey ?? field.name;
              if (key === "rowId") {
                result[key] = observer.id;
              } else {
                result[key] = observer[key];
              }
            }
            return result;
          });
        }, [context, lambda, allFields])
      }
    }
  });
};
// src/graphql/organizations.ts
var createOrganizationsPlugin = (config) => {
  return {
    onContextBuilding({ extendContext, context }) {
      const accessToken = context.request.headers.get("authorization")?.split("Bearer ")[1];
      if (!accessToken) {
        extendContext({
          organizations: []
        });
        return;
      }
      const organizations = config.getOrganizationClaimsFromCache(accessToken);
      extendContext({ organizations });
    }
  };
};
// src/graphql/primaryKeyMutationsOnly.ts
var PrimaryKeyMutationsOnlyPlugin = {
  name: "PrimaryKeyMutationsOnlyPlugin",
  version: "0.0.0",
  gather: {
    hooks: {
      pgIntrospection_introspection(_info, event) {
        const { introspection } = event;
        for (const pgConstraint of introspection.constraints) {
          if (pgConstraint.contype === "u") {
            const tags = pgConstraint.getTags();
            const newBehavior = ["-update", "-delete"];
            if (typeof tags.behavior === "string") {
              newBehavior.push(tags.behavior);
            } else if (Array.isArray(tags.behavior)) {
              newBehavior.push(...tags.behavior);
            }
            tags.behavior = newBehavior;
          }
        }
      }
    }
  }
};
export {
  ACCESS_TOKEN_ERROR,
  AuthenticationError,
  DEFAULT_MAX_PAGE_SIZE,
  DEFAULT_MAX_TOKENS,
  NoRelationFiltersPlugin,
  PrimaryKeyMutationsOnlyPlugin,
  computeQueryCost,
  createAccessTokenVerifier,
  createArmorPlugins,
  createAuthQueryClient,
  createGetOrganizationClaimsFromCache,
  createNoRelationFiltersPlugin,
  createObserverPlugin,
  createOrganizationsPlugin,
  createQueryLimitsPlugin,
  extractBearerToken,
  isIntrospectionQuery,
  isJwtFormat,
  resolveAccessTokenMode,
  validateClaims
};
