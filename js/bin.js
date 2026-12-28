// Binary assets are stored as base64 in JSON, because the host only offers unknown file types as downloads.
import { DefaultLoadingManager } from 'three';

/** Adds the version that the publishing script writes into index.html, so a browser never mixes old assets with new code. */
export const asset = (url) => (window.ASSET_V && url.startsWith('./assets/') ? `${url}?v=${window.ASSET_V}` : url);
DefaultLoadingManager.setURLModifier(asset); // every texture loader

export async function fetchJson(url) { const res = await fetch(asset(url)); if (!res.ok) throw new Error(`${url} ${res.status}`); return res.json(); }

export async function fetchBinary(url) {
  const res = await fetch(asset(url));
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  const [text] = await res.json(), raw = atob(text), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}
