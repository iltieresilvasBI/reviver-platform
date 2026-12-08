"use client";
import type {VocalGroup} from "@/lib/worship-groups";
import {useState} from "react";

type Person={id:string;name:string;role:string;ready:boolean};
type InstrumentGroup={id:string;name:string;people:Person[]};
export function WorshipGroupSelection({vocals,groups,instruments}:{vocals:Record<string,Person[]>;groups:VocalGroup[];instruments:InstrumentGroup[]}){
 const [vocal,setVocal]=useState("");
 const [instrument,setInstrument]=useState("");
 const selected=instruments.find(g=>g.id===instrument);
 return <div className="form-grid">
   <div className="grid grid-2">
     <div className="field">
       <label htmlFor="vocal-group">Grupo vocal</label>
       <select id="vocal-group" name="groupCode" value={vocal} onChange={e=>setVocal(e.target.value)}>
         <option value="">Sem grupo vocal</option>
         {groups.map(g=><option key={g.code} value={g.code}>{g.name}</option>)}
       </select>
     </div>
     <div className="field">
       <label htmlFor="instrument-group">Grupo de instrumentistas</label>
       <select id="instrument-group" name="instrumentalGroupId" value={instrument} onChange={e=>setInstrument(e.target.value)}>
         <option value="">Sem grupo instrumental</option>
         {instruments.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}
       </select>
     </div>
   </div>
   {(vocal||instrument)&&<div className="grid grid-2">
     {vocal&&<section className="card" aria-live="polite">
       <strong>Vocais · {groups.find(group=>group.code===vocal)?.name}</strong>
       {!vocals[vocal]?.length?<p className="muted small">Este grupo ainda não tem integrantes. Configura a equipa antes de publicar.</p>:
         <ul>{vocals[vocal].map((p,i)=><li key={p.id+"-"+i}>{p.name} · {p.role}{!p.ready?" (conta por ativar)":""}</li>)}</ul>}
     </section>}
     {instrument&&<section className="card" aria-live="polite">
       <strong>Instrumentistas · {selected?.name}</strong>
       {!selected?.people.length?<p className="muted small">Este grupo ainda não tem instrumentistas.</p>:
         <ul>{selected.people.map((p,i)=><li key={p.id+"-"+i}>{p.name} · {p.role}{!p.ready?" (conta por ativar)":""}</li>)}</ul>}
     </section>}
   </div>}
   {(vocal||instrument)&&<p className="muted small">Os integrantes ativos entram na escala ao criar. Quem ainda não tem conta pode ser escalado e confirma a presença depois de ativar o acesso.</p>}
 </div>;
}
