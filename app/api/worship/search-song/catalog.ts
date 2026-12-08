import {searchSpotify} from "./spotify";

export type DeezerTrack={
  title?:string;title_short?:string;link?:string;preview?:string;duration?:number;
  artist?:{name?:string};album?:{title?:string;cover_medium?:string;cover_big?:string};
};
export type ItunesTrack={
  trackName?:string;artistName?:string;collectionName?:string;trackViewUrl?:string;
  artworkUrl100?:string;previewUrl?:string;releaseDate?:string;primaryGenreName?:string;
};

function normalise(value:string){
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}

export function songIdentity(title:string,artist:string){
  return normalise(title.replace(/\s*[-–(]\s*(?:ao vivo|live)\s*\)?$/i," (live)"))+"|"+normalise(artist);
}

export async function searchMusicCatalogs(query:string){
  const q=encodeURIComponent(query);
  const responses=await Promise.allSettled([
    searchSpotify(query),
    fetch("https://api.deezer.com/search?q="+q+"&limit=12",{cache:"no-store",signal:AbortSignal.timeout(6000)})
      .then(async r=>{if(!r.ok) throw new Error("Deezer indisponível");return (await r.json() as {data?:DeezerTrack[]}).data??[];}),
    fetch("https://itunes.apple.com/search?entity=song&limit=12&country=PT&term="+q,{cache:"no-store",signal:AbortSignal.timeout(6000)})
      .then(async r=>{if(!r.ok) throw new Error("Apple Music indisponível");return (await r.json() as {results?:ItunesTrack[]}).results??[];}),
  ]);
  const [spotify,deezer,itunes]=responses;
  return {
    spotify:spotify.status==="fulfilled"?(spotify.value??[]):[],
    deezer:deezer.status==="fulfilled"?deezer.value:[],
    itunes:itunes.status==="fulfilled"?itunes.value:[],
    available:(spotify.status==="fulfilled"&&Boolean(spotify.value))||deezer.status==="fulfilled"||itunes.status==="fulfilled",
  };
}

export function exactCatalogLinks(title:string,artist:string,catalogs:Awaited<ReturnType<typeof searchMusicCatalogs>>){
  const identity=songIdentity(title,artist);
  const spotify=catalogs.spotify.find(t=>songIdentity(t.name,t.artists.map(a=>a.name).join(", "))===identity);
  const deezer=catalogs.deezer.find(t=>songIdentity(t.title??"",t.artist?.name??"")===identity);
  const apple=catalogs.itunes.find(t=>songIdentity(t.trackName??"",t.artistName??"")===identity);
  return {spotify:spotify?.external_urls.spotify??"",deezer:deezer?.link??"",appleMusic:apple?.trackViewUrl??""};
}
