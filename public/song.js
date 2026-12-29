// Canción para festejar: se guarda qué tema es, nunca el audio. Suena en el reproductor oficial de YouTube o Spotify.

/** Reconoce un link de YouTube o de Spotify y se queda solo con lo que lo identifica: "youtube:ID" o "spotify:track/ID". */
export function songFrom(text) {
  let url;
  try {
    url = new URL(String(text).trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const path = url.pathname.split('/').filter(Boolean);
  if (host === 'youtube.com' || host === 'youtu.be') {
    const id = host === 'youtu.be' ? path[0] : ['shorts', 'embed', 'live'].includes(path[0]) ? path[1] : url.searchParams.get('v');
    return /^[\w-]{11}$/.test(id ?? '') ? `youtube:${id}` : null;
  }
  if (host === 'open.spotify.com') {
    const [kind, id] = path.slice(-2);
    return ['track', 'album', 'playlist'].includes(kind) && /^[A-Za-z0-9]{22}$/.test(id ?? '') ? `spotify:${kind}/${id}` : null;
  }
  return null;
}

export function songUrls(song) {
  const [site, id] = song.split(':');
  return site === 'youtube'
    ? { link: `https://www.youtube.com/watch?v=${id}`, embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0` }
    : { link: `https://open.spotify.com/${id}`, embed: `https://open.spotify.com/embed/${id}` };
}
