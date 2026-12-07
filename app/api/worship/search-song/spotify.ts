type SpotifyTrack = {
  name: string;
  artists: { name: string }[];
  album: { name: string; release_date: string; images: { url: string }[] };
  external_urls: { spotify: string };
  duration_ms: number;
};

let token: { value: string; expiresAt: number } | undefined;

export async function searchSpotify(query: string) {
  const id = process.env.SPOTIFY_CLIENT_ID;
  const secret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!id || !secret) return null;

  if (!token || token.expiresAt <= Date.now()) {
    const response = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(id + ":" + secret).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error("Spotify authentication failed");
    const { access_token, expires_in } = await response.json() as {
      access_token: string;
      expires_in: number;
    };
    token = { value: access_token, expiresAt: Date.now() + (expires_in - 60) * 1000 };
  }

  const params = new URLSearchParams({ q: query, type: "track", market: "PT", limit: "8" });
  const response = await fetch("https://api.spotify.com/v1/search?" + params, {
    headers: { Authorization: "Bearer " + token.value },
    cache: "no-store",
    signal: AbortSignal.timeout(3500),
  });
  if (response.status === 401) token = undefined;
  if (!response.ok) throw new Error("Spotify search failed");
  const body = await response.json() as { tracks?: { items?: SpotifyTrack[] } };
  return (body.tracks?.items ?? []).filter(track => track?.external_urls?.spotify);
}
