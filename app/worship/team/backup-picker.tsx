"use client";

import {useState} from "react";
import {SubmitButton} from "@/components/submit-button";
import {bandInstruments} from "@/lib/worship-groups";
import {addManualBackup} from "./actions";

type Candidate={id:string;name:string;roles:string[];group:string|null;ready:boolean;bands:string[];bandNames:string};
type Role={id:string;label:string};

export function BackupPicker({primaryId,primaryGroup,primaryBands,returnMemberId,returnGroup="",roles,candidates}:{
  primaryId:string;primaryGroup:string|null;primaryBands:string[];returnMemberId:string;returnGroup?:string;roles:Role[];candidates:Candidate[];
}){
  const [role,setRole]=useState(roles[0]?.id??"");
  const isBandRole=Object.hasOwn(bandInstruments,role);
  const usesBands=(candidate:Candidate)=>isBandRole&&primaryBands.length>0&&candidate.bands.length>0;
  const eligible=candidates.filter(candidate=>{
    if(candidate.id===primaryId||!candidate.roles.includes(role)) return false;
    return usesBands(candidate)?!candidate.bands.some(band=>primaryBands.includes(band)):
      Boolean(primaryGroup&&candidate.group&&candidate.group!==primaryGroup);
  });
  return <form action={addManualBackup} className="form-grid" style={{marginTop:16}}>
    <input type="hidden" name="primaryMembershipId" value={primaryId}/><input type="hidden" name="returnMemberId" value={returnMemberId}/><input type="hidden" name="returnGroup" value={returnGroup}/>
    <div className="grid grid-3">
      <div className="field">
        <label htmlFor={"role-"+primaryId}>Função</label>
        <select id={"role-"+primaryId} name="role" value={role} onChange={e=>setRole(e.target.value)}>
          {roles.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor={"backup-"+primaryId}>Substituto</label>
        <select key={role} id={"backup-"+primaryId} name="backupMembershipId" defaultValue="" required disabled={eligible.length===0}>
          <option value="" disabled>{eligible.length?"Selecionar integrante":"Sem candidatos disponíveis"}</option>
          {eligible.map(candidate=><option key={candidate.id} value={candidate.id}>{candidate.name} · {usesBands(candidate)?candidate.bandNames:"Grupo "+candidate.group}{!candidate.ready?" · conta por ativar":""}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor={"priority-"+primaryId}>Prioridade</label>
        <select name="priority" id={"priority-"+primaryId}>
          <option value="1">1.º backup</option><option value="2">2.º backup</option><option value="3">3.º backup</option><option value="4">4.º backup</option><option value="5">5.º backup</option>
        </select>
      </div>
    </div>
    <p className="muted small">{primaryGroup||isBandRole&&primaryBands.length?"São elegíveis os integrantes da mesma função que pertencem a outro grupo.":"Atribui primeiro um grupo ao integrante."}</p>
    <SubmitButton className="button" disabled={!role||eligible.length===0} pendingText="A atribuir…">+ Atribuir backup</SubmitButton>
  </form>;
}
