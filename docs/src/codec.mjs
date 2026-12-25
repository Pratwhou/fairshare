/**
 * URL-safe UTF-8 Base64url encoder/decoder so an entire trip lives inside `#s=...`
 * with zero backend storage or accounts required.
 */

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input) {
  const norm = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

export function encodeStateToHash(state) {
  const json = JSON.stringify(state);
  const bytes = new TextEncoder().encode(json);
  return `#s=${bytesToBase64Url(bytes)}`;
}

export function decodeStateFromHash(hash) {
  if (!hash || typeof hash !== 'string') return null;
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  const match = /(?:^|&)s=([A-Za-z0-9\-_]+)/.exec(cleaned);
  if (!match) return null;
  try {
    const bytes = base64UrlToBytes(match[1]);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.people) || !Array.isArray(parsed.expenses)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
