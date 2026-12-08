export const songResourceFields = [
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
} & Partial<Record<(typeof songResourceFields)[number][0], string | null>>;

export function isResourceSearch(href:string){
  return songResourceFields.some(([, ,search])=>href.startsWith(search)) ||
    /^https?:\/\/(www\.)?google\.[^/]+\/search\?/i.test(href);
}

export const songResourceFormNames={
  youtube_url:"youtubeUrl",spotify_url:"spotifyUrl",apple_music_url:"appleMusicUrl",
  deezer_url:"deezerUrl",chord_url:"chordUrl",lyrics_url:"lyricsUrl",
} as const;

export function worshipSongResources(song: Song) {
  const title = song.title.trim();
  const version = song.version_name?.trim();
  const query = encodeURIComponent([
    title,
    song.artist?.trim(),
    version && !title.toLowerCase().includes(version.toLowerCase()) ? version : "",
  ].filter(Boolean).join(" "));

  return songResourceFields.map(([field, label, search]) => {
    const direct = song[field]?.trim();
    let href=search+query;
    if(direct){
      try{
        const url=new URL(direct);
        if(["https:","http:"].includes(url.protocol)&&!url.username&&!url.password) href=url.href;
      }catch{}
    }
    return { field, label, href, isSearch: isResourceSearch(href) };
  });
}
