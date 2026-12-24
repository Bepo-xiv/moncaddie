// Requêtes vers OpenStreetMap : seul endroit de l'app qui utilise Internet.

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

async function fetchText(url, init, timeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { ...init, signal: ctrl.signal });
    if (!r.ok) throw new Error(`le serveur a répondu ${r.status}`);
    return await r.text();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('délai dépassé');
    if (e instanceof TypeError) throw new Error('serveur injoignable');
    throw e;
  } finally {
    clearTimeout(t);
  }
}

/** Recherche d'un lieu par son nom (service Nominatim d'OpenStreetMap). */
export function places(name) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=15&accept-language=fr&q=${encodeURIComponent(name)}`;
  return fetchText(url, { headers: { Accept: 'application/json' } }, 30000);
}

/** Requête Overpass, en essayant les serveurs l'un après l'autre. */
export async function query(q) {
  let last = null;
  for (const server of SERVERS) {
    try {
      return await fetchText(server, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(q)}`,
      }, 100000);
    } catch (e) {
      last = e;
    }
  }
  throw last ?? new Error('serveur OpenStreetMap injoignable');
}
