const resources = [
  ["youtube_url", "YouTube", "https://www.youtube.com/results?search_query="],
  ["spotify_url", "Spotify", "https://open.spotify.com/search/"],
  ["apple_music_url", "Apple Music", "https://music.apple.com/pt/search?term="],
  ["deezer_url", "Deezer", "https://www.deezer.com/search/"],
  ["chord_url", "Cifra", "https://www.google.com/search?q=site%3Acifraclub.com.br+"],
  ["lyrics_url", "Letra", "https://www.google.com/search?q=site%3Aletras.mus.br+"],
] as const;

type Song = {
  title: string;
  artist?: string | null;
  version_name?: string | null;
} & Partial<Record<(typeof resources)[number][0], string | null>>;

export function worshipSongResources(song: Song) {
  const title = song.title.trim();
  const version = song.version_name?.trim();
  const query = encodeURIComponent([
    title,
    song.artist?.trim(),
    version && !title.toLowerCase().includes(version.toLowerCase()) ? version : "",
  ].filter(Boolean).join(" "));

  return resources.map(([field, label, search]) => {
    const direct = song[field]?.trim();
    const href = direct && /^https?:\/\//i.test(direct) ? direct : search + query;
    return { field, label, href, isSearch: href.startsWith(search) ||
      /^https?:\/\/(www\.)?google\.[^/]+\/search\?/i.test(href) };
  });
}
