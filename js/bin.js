// Binary assets are stored as base64 in JSON, because the host only offers unknown file types as downloads.
export async function fetchBinary(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  const [text] = await res.json(), raw = atob(text), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}
