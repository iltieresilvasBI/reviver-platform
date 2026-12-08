import {NextRequest} from "next/server";
import {getAccessContext} from "@/lib/auth";
import {exactCatalogLinks,searchMusicCatalogs} from "../search-song/catalog";

export async function GET(request:NextRequest){
  const ctx=await getAccessContext();
  if(!ctx.isAdmin&&!ctx.isWorshipLeader) return Response.json({error:"Acesso reservado à gestão do Louvor."},{status:403});

  const title=request.nextUrl.searchParams.get("title")?.trim()??"";
  const artist=request.nextUrl.searchParams.get("artist")?.trim()??"";
  if(!title||!artist||title.length>200||artist.length>200)
    return Response.json({error:"Confirma o título e o artista antes de procurar."},{status:400});
  const catalogs=await searchMusicCatalogs(title+" "+artist);
  if(!catalogs.available) return Response.json({error:"Os catálogos musicais estão indisponíveis."},{status:502});
  const links=exactCatalogLinks(title,artist,catalogs);
  if(!Object.values(links).some(Boolean))
    return Response.json({error:"Não foi encontrada uma correspondência para este título e artista."},{status:404});
  return Response.json({ok:true,title,artist,links});
}
