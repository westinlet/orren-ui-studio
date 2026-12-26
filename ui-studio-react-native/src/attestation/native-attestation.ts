import { NativeModules, Platform } from "react-native";
import type {
  OrrenAttestationProvider,
  OrrenEcP256PublicJwk,
  OrrenStorageAdapter,
} from "../types";

interface NativeOrrenAttestationBridge {
  isSupported(): Promise<boolean>;
  randomBytesBase64Url?(byteCount: number): Promise<string>;
  iosGenerateKey?(): Promise<string>;
  iosAttestKey?(keyId: string, challenge: string): Promise<string>;
  iosGenerateAssertion?(keyId: string, clientDataUtf8: string): Promise<string>;
  androidEnsureKey?(alias: string): Promise<{
    keyId: string;
    jkt: string;
    publicKeyJwk: OrrenEcP256PublicJwk;
  }>;
  androidRequestPlayIntegrityToken?(
    nonce: string,
    cloudProjectNumber: string | null
  ): Promise<string>;
  androidSignEs256?(alias: string, dataUtf8: string): Promise<string>;
}

// Pure JS SHA-256 (RFC 6234) so PoP access-token hashing & Play Integrity nonce
// computation work in every RN runtime (Hermes/JSC/Expo Go) without crypto polyfills.
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function utf8Encode(str: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str);
  }
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) {
      bytes.push(c);
    } else if (c < 0x800) {
      bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      const cp = 0x10000 + ((c - 0xd800) << 10) + (next - 0xdc00);
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

export function sha256Bytes(input: string | Uint8Array): Uint8Array {
  const data = typeof input === "string" ? utf8Encode(input) : input;
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

const B64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function bytesToBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(triplet >> 18) & 0x3f];
    out += B64_CHARS[(triplet >> 12) & 0x3f];
    if (i + 1 < bytes.length) out += B64_CHARS[(triplet >> 6) & 0x3f];
    if (i + 2 < bytes.length) out += B64_CHARS[triplet & 0x3f];
  }
  return out.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function utf8ToBase64Url(str: string): string {
  return bytesToBase64Url(utf8Encode(str));
}

export function base64ToBase64Url(b64: string): string {
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function sha256Base64Url(input: string): string {
  return bytesToBase64Url(sha256Bytes(input));
}

async function generateNonce(
  bridge?: NativeOrrenAttestationBridge | null
): Promise<string> {
  const g = globalThis as unknown as {
    crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array };
  };
  if (g.crypto?.getRandomValues) {
    const bytes = new Uint8Array(16);
    g.crypto.getRandomValues(bytes);
    return bytesToBase64Url(bytes);
  }
  if (bridge?.randomBytesBase64Url) {
    return await bridge.randomBytesBase64Url(16);
  }
  throw new Error(
    "Cryptographically secure random number generator unavailable for X-Orren-PoP nonce. Link the OrrenAttestation native module or install a Web Crypto getRandomValues polyfill."
  );
}

function getNativeBridge(): NativeOrrenAttestationBridge | null {
  const mod = NativeModules?.OrrenAttestation as unknown as
    | NativeOrrenAttestationBridge
    | undefined;
  if (mod && typeof mod.isSupported === "function") {
    return mod;
  }
  return null;
}

const memoryStorage = new Map<string, string>();
const defaultMemoryStorage: OrrenStorageAdapter = {
  getItem: (k) => memoryStorage.get(k) ?? null,
  setItem: (k, v) => {
    memoryStorage.set(k, v);
  },
  removeItem: (k) => {
    memoryStorage.delete(k);
  },
};

function androidAliasForEmbed(embedId: string): string {
  return `orren_attest_${embedId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

export function createNativeAttestationProvider(
  storage: OrrenStorageAdapter = defaultMemoryStorage
): OrrenAttestationProvider {
  const platform: "ios" | "android" = Platform.OS === "ios" ? "ios" : "android";

  const requireBridge = (): NativeOrrenAttestationBridge => {
    const bridge = getNativeBridge();
    if (!bridge) {
      throw new Error(
        "OrrenAttestation native module is not linked. Mobile App Attestation requires an Expo Development Build (npx expo prebuild / eas build) or a bare React Native native build. In Expo Go or Simulators, use getClientToken or designPreview mode."
      );
    }
    return bridge;
  };

  return {
    platform,

    async isSupported() {
      const bridge = getNativeBridge();
      if (!bridge) return false;
      try {
        return Boolean(await bridge.isSupported());
      } catch {
        return false;
      }
    },

    async ensureDeviceKey(
      embedId: string,
      options?: { forceRegenerate?: boolean }
    ) {
      const bridge = requireBridge();
      if (platform === "ios") {
        const storageKey = `orren_ios_attest_key_${embedId}`;
        if (options?.forceRegenerate) {
          await storage.removeItem?.(storageKey);
        } else {
          const existing = await storage.getItem(storageKey);
          if (existing) {
            return { keyId: existing };
          }
        }
        if (!bridge.iosGenerateKey) {
          throw new Error("iOS App Attest key generation is unavailable.");
        }
        const keyId = await bridge.iosGenerateKey();
        await storage.setItem(storageKey, keyId);
        return { keyId };
      }

      if (!bridge.androidEnsureKey) {
        throw new Error("Android Keystore key generation is unavailable.");
      }
      const res = await bridge.androidEnsureKey(androidAliasForEmbed(embedId));
      return {
        keyId: res.keyId,
        jkt: res.jkt,
        publicKeyJwk: res.publicKeyJwk,
      };
    },

    async resetDeviceKey(embedId: string) {
      if (platform === "ios") {
        await storage.removeItem?.(`orren_ios_attest_key_${embedId}`);
      }
    },

    async attest({ embedId, keyId, challenge, jkt, androidCloudProjectNumber }) {
      const bridge = requireBridge();
      if (platform === "ios") {
        if (!bridge.iosAttestKey) {
          throw new Error("iOS App Attest is unavailable.");
        }
        const attestationObject = await bridge.iosAttestKey(keyId, challenge);
        return { attestationObject };
      }

      if (
        !bridge.androidEnsureKey ||
        !bridge.androidRequestPlayIntegrityToken ||
        !bridge.androidSignEs256
      ) {
        throw new Error("Android Play Integrity native methods are unavailable.");
      }
      const alias = androidAliasForEmbed(embedId);
      const ensured = await bridge.androidEnsureKey(alias);
      const effectiveJkt = jkt || ensured.jkt;
      const requestHash = sha256Base64Url(`${challenge}:${effectiveJkt}`);
      const [integrityToken, challengeSignature] = await Promise.all([
        bridge.androidRequestPlayIntegrityToken(
          requestHash,
          androidCloudProjectNumber ?? null
        ),
        bridge.androidSignEs256(alias, challenge),
      ]);
      return {
        integrityToken,
        challengeSignature,
        publicKeyJwk: ensured.publicKeyJwk,
      };
    },

    async signChallenge({ embedId, keyId, challenge }) {
      const bridge = requireBridge();
      if (platform === "ios") {
        if (!bridge.iosGenerateAssertion) {
          throw new Error("iOS App Attest assertion is unavailable.");
        }
        return await bridge.iosGenerateAssertion(keyId, challenge);
      }
      if (!bridge.androidSignEs256) {
        throw new Error("Android Keystore signing is unavailable.");
      }
      return await bridge.androidSignEs256(
        androidAliasForEmbed(embedId),
        challenge
      );
    },

    async createPoPHeader({ embedId, keyId, method, pathname, accessToken }) {
      const bridge = requireBridge();
      const normalizedPath = pathname.split("?")[0].replace(/\/+$/, "") || "/";
      const payloadJson = JSON.stringify({
        htm: method.toUpperCase(),
        htu: normalizedPath,
        iat: Math.floor(Date.now() / 1000),
        jti: await generateNonce(bridge),
        ath: sha256Base64Url(accessToken),
      });
      const payloadB64 = utf8ToBase64Url(payloadJson);

      if (platform === "ios") {
        if (!bridge.iosGenerateAssertion) {
          throw new Error("iOS App Attest assertion is unavailable.");
        }
        const assertionB64 = await bridge.iosGenerateAssertion(keyId, payloadJson);
        return `appattest.${payloadB64}.${base64ToBase64Url(assertionB64)}`;
      }

      if (!bridge.androidSignEs256) {
        throw new Error("Android Keystore signing is unavailable.");
      }
      const headerB64 = utf8ToBase64Url(
        JSON.stringify({ alg: "ES256", typ: "orren-pop+jwt" })
      );
      const signingInput = `${headerB64}.${payloadB64}`;
      const sigB64Url = await bridge.androidSignEs256(
        androidAliasForEmbed(embedId),
        signingInput
      );
      return `${signingInput}.${sigB64Url}`;
    },
  };
}
