import {isResourceSearch} from "@/lib/worship-song-resources";

const lisbonDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Lisbon",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const lisbonDateTime = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon",
  dateStyle: "medium",
  timeStyle: "short",
});

export function worshipDateKey(timestamp: string | Date) {
  const parts = lisbonDay.formatToParts(new Date(timestamp));
  const get = (type: string) => parts.find(part => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function formatWorshipDateTime(timestamp: string) {
  return lisbonDateTime.format(new Date(timestamp));
}

export function worshipResponseStatus(value: string | undefined) {
  if (value === "confirmed") return "confirmed";
  if (value === "declined") return "declined";
  return "pending";
}

const songResourceFields = [
  ["chord_url", "Cifra"],
  ["lyrics_url", "Letra"],
  ["youtube_url", "YouTube"],
  ["spotify_url", "Spotify"],
  ["apple_music_url", "Apple Music"],
  ["deezer_url", "Deezer"],
] as const;

type SongResources = Partial<Record<(typeof songResourceFields)[number][0], string | null>>;

export function worshipSongResources(song: SongResources | undefined) {
  return songResourceFields.flatMap(([field, label]) => {
    const value = song?.[field];
    if (!value) return [];

    try {
      const url = new URL(value);
      if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
        return [{ label: isResourceSearch(url.href)?"Pesquisar "+label:label, href: url.href }];
      }
    } catch {
      return [];
    }

    return [];
  });
}
