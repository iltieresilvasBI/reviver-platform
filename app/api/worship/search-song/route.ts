import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

import {exactCatalogLinks,searchMusicCatalogs,songIdentity} from "./catalog";

function splitVersion(value:string){
  const match=value.match(/\s*[\[(]([^\])]+)[\])]\s*$/);
  if(!match)return {composition:value.trim(),version:""};
  const version=match[1].trim();
  const composition=value.slice(0,match.index).trim();
  return {composition:composition||value.trim(),version};
}

export async function GET(request:Request){
  const url=new URL(request.url);
  const q=(url.searchParams.get("q")??"").trim();
  if(q.length<3||q.length>150)return NextResponse.json({error:"Indique entre 3 e 150 caracteres."},{status:400});

  const supabase=await createClient();
  const {data:claimsData}=await supabase.auth.getClaims();
  const userId=claimsData?.claims?.sub?String(claimsData.claims.sub):"";
  if(!userId)return NextResponse.json({error:"Sessão necessária."},{status:401});

  const [{data:profile},{data:network}]=await Promise.all([
    supabase.from("profiles").select("global_role").eq("id",userId).maybeSingle(),
    supabase.from("networks").select("id").eq("slug","worship").maybeSingle(),
  ]);
  const {data:membership}=network
    ?await supabase.from("network_memberships").select("role,status").eq("user_id",userId).eq("network_id",network.id).maybeSingle()
    :{data:null as any};
  const canLead=profile?.global_role==="admin"||(membership?.status==="active"&&membership?.role==="leader");
  if(!canLead)return NextResponse.json({error:"Apenas gestão do Louvor pode pesquisar e cadastrar músicas."},{status:403});

  try{
    const catalogs=await searchMusicCatalogs(q);
    if(!catalogs.available) throw new Error("Catálogos indisponíveis");
    const spotify=catalogs.spotify.map(track=>({
      title:track.name,artist:track.artists.map(item=>item.name).join(", "),
      album:track.album.name,releaseYear:Number(track.album.release_date?.slice(0,4))||null,
      genre:"",artwork:track.album.images[0]?.url??"",previewUrl:"",
      duration:Math.round(track.duration_ms/1000),
      source:"spotify",sourceUrl:track.external_urls.spotify,
    }));
    const deezer=catalogs.deezer.map(track=>({
      title:track.title??q,artist:track.artist?.name??"",
      album:track.album?.title??"",releaseYear:null,genre:"",
      artwork:track.album?.cover_big??track.album?.cover_medium??"",
      previewUrl:track.preview??"",duration:track.duration??null,source:"deezer",sourceUrl:track.link??"",
    }));
    const itunes=catalogs.itunes.map(track=>({
      title:track.trackName??q,artist:track.artistName??"",
      album:track.collectionName??"",releaseYear:Number(track.releaseDate?.slice(0,4))||null,
      genre:track.primaryGenreName??"",artwork:track.artworkUrl100?.replace("100x100bb","300x300bb")??"",
      previewUrl:track.previewUrl??"",duration:null,source:"itunes",sourceUrl:track.trackViewUrl??"",
    }));
    const seen=new Set<string>();
    const results=[...spotify,...deezer,...itunes].flatMap(item=>{
      const key=songIdentity(item.title,item.artist);
      if(!item.sourceUrl||seen.has(key)) return [];
      seen.add(key);
      const parsed=splitVersion(item.title);
      return [{...item,compositionTitle:parsed.composition,versionName:parsed.version,
        links:exactCatalogLinks(item.title,item.artist,catalogs)}];
    }).slice(0,10);
    if(!results.length)return NextResponse.json({error:"Nenhuma correspondência encontrada nos catálogos musicais."},{status:404});
    return NextResponse.json({ok:true,results});
  }catch{
    return NextResponse.json({error:"Não foi possível consultar os catálogos musicais agora."},{status:502});
  }
}
