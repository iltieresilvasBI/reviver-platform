"use client";
import {useState} from "react";

type Person={id:string;name:string;role:string;ready:boolean};
type InstrumentGroup={id:string;name:string;people:Person[]};
export function WorshipGroupSelection({vocals,instruments}:{vocals:Record<string,Person[]>;instruments:InstrumentGroup[]}){
 const [vocal,setVocal]=useState("");
 const [instrument,setInstrument]=useState("");
 const selected=instruments.find(g=>g.id===instrument);
 return <div className="form-grid">
   <div className="grid grid-2">
     <div className="field">
       <label htmlFor="vocal-group">Grupo vocal</label>
       <select id="vocal-group" name="groupCode" value={vocal} onChange={e=>setVocal(e.target.value)}>
         <option value="">Sem grupo vocal</option>
         {["A","B","C","D"].map(g=><option key={g} value={g}>Grupo {g}</option>)}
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
       <strong>Vocais · Grupo {vocal}</strong>
       {!vocals[vocal]?.length?<p className="muted small">Este grupo ainda não tem integrantes. Configura a equipa antes de publicar.</p>:
         <ul>{vocals[vocal].map((p,i)=><li key={p.id+"-"+i}>{p.name} · {p.role}{!p.ready?" (a aguardar ativação)":""}</li>)}</ul>}
     </section>}
     {instrument&&<section className="card" aria-live="polite">
       <strong>Instrumentistas · {selected?.name}</strong>
       {!selected?.people.length?<p className="muted small">Este grupo ainda não tem instrumentistas.</p>:
         <ul>{selected.people.map((p,i)=><li key={p.id+"-"+i}>{p.name} · {p.role}{!p.ready?" (a aguardar ativação)":""}</li>)}</ul>}
     </section>}
   </div>}
   {(vocal||instrument)&&<p className="muted small">Ao criar a escala, os integrantes ativos e disponíveis serão adicionados automaticamente. Os pré-cadastrados são mostrados para consulta, mas só entram após ativarem a conta.</p>}
 </div>;
}
