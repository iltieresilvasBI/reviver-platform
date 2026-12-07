"use client";

import {useState} from "react";

type Candidate={
  title:string;artist:string;compositionTitle:string;versionName:string;album:string;releaseYear:number|null;
  genre:string;artwork:string;previewUrl:string;duration?:number|null;source?:"spotify"|"deezer"|"itunes";sourceUrl?:string;
  links:{youtube?:string;youtubeSearch?:string;spotify?:string;appleMusic?:string;deezer?:string;chord?:string;lyrics?:string};
};

const empty={
  title:"",artist:"",compositionTitle:"",versionName:"",themes:"",serviceTypes:"",originalKey:"",recommendedKey:"",bpm:"",
  youtubeUrl:"",spotifyUrl:"",appleMusicUrl:"",deezerUrl:"",chordUrl:"",lyricsUrl:"",notes:""
};

export function SongAutoFillFields(){
  const [fields,setFields]=useState(empty);
  const [results,setResults]=useState<Candidate[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [query,setQuery]=useState("");
  const [resolving,setResolving]=useState(false);

  function change(key:keyof typeof empty,value:string){
    setFields(current=>({...current,[key]:value}));
  }

  async function apply(item:Candidate){
    setResults([]);
    setResolving(true);
    setMessage("A procurar links para a versão selecionada…");

    let equivalent:Candidate["links"]={};
    if(item.sourceUrl){
      try{
        const response=await fetch("/api/worship/resolve-song-links?url="+encodeURIComponent(item.sourceUrl),{
          signal:AbortSignal.timeout(7500),
        });
        if(response.ok)equivalent=(await response.json()).links??{};
      }catch{}
    }

    const sourceDetails=[
      item.album?"Álbum: "+item.album:"",
      item.releaseYear?"Ano: "+item.releaseYear:"",
      item.genre?"Género: "+item.genre:"",
    ].filter(Boolean).join(" · ");
    setFields(current=>({
      ...current,
      title:item.title,
      artist:item.artist,
      compositionTitle:item.compositionTitle||item.title,
      versionName:item.versionName,
      youtubeUrl:item.links.youtube||equivalent.youtube||"",
      spotifyUrl:item.links.spotify||equivalent.spotify||"",
      appleMusicUrl:item.links.appleMusic||equivalent.appleMusic||"",
      deezerUrl:item.links.deezer||equivalent.deezer||"",
      chordUrl:"",
      lyricsUrl:"",
      notes:current.notes||sourceDetails,
    }));
    setResolving(false);
    setMessage("Música selecionada. Pode rever os links antes de guardar.");
  }

  async function search(){
    if(busy||resolving||query.trim().length<3)return;
    setResults([]);
    setBusy(true);
    setMessage("A pesquisar nos catálogos musicais…");
    try{
      const response=await fetch("/api/worship/search-song?q="+encodeURIComponent(query.trim()),{
        cache:"no-store",signal:AbortSignal.timeout(25000),
      });
      const body=await response.json();
      setResults(response.ok?body.results??[]:[]);
      setMessage(response.ok?"":body.error||"Não foi possível pesquisar.");
    }catch{
      setMessage("Não foi possível pesquisar agora. Pode preencher a música manualmente.");
    }finally{
      setBusy(false);
    }
  }

  return <>
    <div className="song-search-box">
      <div className="field">
        <label htmlFor="song-catalog-search">Buscar música</label>
        <div className="song-catalog-search-row">
          <input id="song-catalog-search" placeholder="Título ou artista" value={query} maxLength={150}
            disabled={busy||resolving} onChange={event=>setQuery(event.target.value)}
            onKeyDown={event=>{
              if(event.key==="Enter"&&!event.nativeEvent.isComposing){
                event.preventDefault();
                void search();
              }
            }}/>
          <button type="button" className="button" disabled={busy||resolving||query.trim().length<3}
            onClick={search}>Buscar</button>
        </div>
      </div>
      {message&&<div className="notice" role="status" style={{marginTop:10}}>{message}</div>}
      {results.length>0&&<div className="song-candidates">{results.map((item,index)=><div className="song-candidate" key={item.title+"|"+item.artist+"|"+index}>
        <button type="button" className="song-candidate-main" onClick={()=>apply(item)}>
          {item.artwork?<img src={item.artwork} alt="" loading="lazy"/>:<span className="song-art-placeholder">♪</span>}
          <span><strong>{item.title}</strong><small>{item.artist}{item.album?" · "+item.album:""}{item.releaseYear?" · "+item.releaseYear:""}</small><small className="muted">{item.source==="spotify"?"Spotify":item.source==="deezer"?"Deezer":"Apple/iTunes"}{item.duration?" · "+Math.floor(item.duration/60)+":"+String(item.duration%60).padStart(2,"0"):""}</small></span>
          <span className="pill gold">Selecionar</span>
        </button>
        <div className="button-row song-candidate-links">
          {item.links.deezer&&<a className="button small" href={item.links.deezer} target="_blank" rel="noreferrer">Deezer</a>}
          {item.links.youtube&&<a className="button small" href={item.links.youtube} target="_blank" rel="noreferrer">YouTube</a>}
          {!item.links.youtube&&item.links.youtubeSearch&&<a className="button small" href={item.links.youtubeSearch} target="_blank" rel="noreferrer">Procurar no YouTube</a>}
          {item.links.spotify&&<a className="button small" href={item.links.spotify} target="_blank" rel="noreferrer">Spotify</a>}
          {item.previewUrl&&<audio controls preload="none" src={item.previewUrl} style={{height:32,maxWidth:220}} aria-label={"Prévia de "+item.title}/>} 
        </div>
      </div>)}</div>}
    </div>

    <fieldset className="song-catalog-fields" disabled={resolving}>
    <div className="grid grid-2">
      <div className="field"><label htmlFor="song-title">Música</label><input id="song-title" name="title" required value={fields.title} onChange={e=>change("title",e.target.value)}/></div>
      <div className="field"><label htmlFor="song-artist">Artista</label><input id="song-artist" name="artist" value={fields.artist} onChange={e=>change("artist",e.target.value)}/></div>
    </div>
    <div className="grid grid-3">
      <div className="field"><label>Composição</label><input name="compositionTitle" value={fields.compositionTitle} onChange={e=>change("compositionTitle",e.target.value)} placeholder="Nome da composição"/></div>
      <div className="field"><label>Versão / arranjo</label><input name="versionName" value={fields.versionName} onChange={e=>change("versionName",e.target.value)} placeholder="Original / Ao vivo / Reviver"/></div>
      <div className="field"><label>Temas</label><input name="themes" value={fields.themes} onChange={e=>change("themes",e.target.value)} placeholder="Adoração, Gratidão, Missões"/></div>
    </div>

    <div className="field">
      <label>Tipo de culto / pasta</label>
      <input name="serviceTypes" list="worship-service-type-suggestions" value={fields.serviceTypes} onChange={e=>change("serviceTypes",e.target.value)} placeholder="Domingo, Ceia, Jovens, Vigília"/>
      <datalist id="worship-service-type-suggestions">
        <option value="Culto de domingo"/>
        <option value="Ceia"/>
        <option value="Jovens"/>
        <option value="Mulheres"/>
        <option value="Homens"/>
        <option value="Kids"/>
        <option value="Vigília"/>
        <option value="Oração"/>
        <option value="Evangelístico"/>
        <option value="Conferência"/>
        <option value="Especial"/>
      </datalist>
      <span className="muted small">Pode indicar mais de uma pasta separando por vírgulas.</span>
    </div>

    <div className="grid grid-3">
      <div className="field"><label>Tom original</label><input name="originalKey" value={fields.originalKey} onChange={e=>change("originalKey",e.target.value)}/></div>
      <div className="field"><label>Tom recomendado</label><input name="recommendedKey" value={fields.recommendedKey} onChange={e=>change("recommendedKey",e.target.value)}/></div>
      <div className="field"><label>BPM</label><input name="bpm" type="number" min="30" max="300" value={fields.bpm} onChange={e=>change("bpm",e.target.value)}/></div>
    </div>
    <p className="muted small">Tom, BPM e temas são campos ministeriais: o sistema só os preenche quando houver fonte verificável; nunca inventa valores.</p>

    <p className="muted small">Os campos de links vazios ficam disponíveis como atalhos de pesquisa no repertório.</p>
    <input type="hidden" name="defaultKey" value=""/>
    <div className="grid grid-3">
      <div className="field"><label>YouTube</label><input name="youtubeUrl" type="url" value={fields.youtubeUrl} onChange={e=>change("youtubeUrl",e.target.value)}/></div>
      <div className="field"><label>Spotify</label><input name="spotifyUrl" type="url" value={fields.spotifyUrl} onChange={e=>change("spotifyUrl",e.target.value)}/></div>
      <div className="field"><label>Apple Music</label><input name="appleMusicUrl" type="url" value={fields.appleMusicUrl} onChange={e=>change("appleMusicUrl",e.target.value)}/></div>
      <div className="field"><label>Deezer</label><input name="deezerUrl" type="url" value={fields.deezerUrl} onChange={e=>change("deezerUrl",e.target.value)}/></div>
      <div className="field"><label>Cifra</label><input name="chordUrl" type="url" value={fields.chordUrl} onChange={e=>change("chordUrl",e.target.value)}/></div>
      <div className="field"><label>Letra</label><input name="lyricsUrl" type="url" value={fields.lyricsUrl} onChange={e=>change("lyricsUrl",e.target.value)}/></div>
    </div>
    <div className="field"><label>Notas</label><textarea name="notes" value={fields.notes} onChange={e=>change("notes",e.target.value)}/></div>
    <button className="button primary">Adicionar ao repertório</button>
    </fieldset>
  </>;
}
