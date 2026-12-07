"use client";

import {useState} from "react";
import {SubmitButton} from "@/components/submit-button";
import {addManualBackup} from "./actions";

type Candidate={id:string;name:string;roles:string[]};
type Role={id:string;label:string};

export function BackupPicker({primaryId,returnGroup="",roles,candidates}:{
  primaryId:string;returnGroup?:string;roles:Role[];candidates:Candidate[];
}){
  const [role,setRole]=useState(roles[0]?.id??"");
  const eligible=candidates.filter(c=>c.id!==primaryId&&c.roles.includes(role));
  return <form action={addManualBackup} className="form-grid" style={{marginTop:16}}>
    <input type="hidden" name="primaryMembershipId" value={primaryId}/><input type="hidden" name="returnGroup" value={returnGroup}/>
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
          {eligible.map(candidate=><option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor={"priority-"+primaryId}>Prioridade</label>
        <select name="priority" id={"priority-"+primaryId}>
          <option value="1">1.º backup</option><option value="2">2.º backup</option><option value="3">3.º backup</option><option value="4">4.º backup</option><option value="5">5.º backup</option>
        </select>
      </div>
    </div>
    <p className="muted small">A lista mostra apenas integrantes ativos com a função selecionada. Se ninguém estiver disponível, atribui primeiro essa função a outro integrante.</p>
    <SubmitButton className="button" disabled={!role||eligible.length===0} pendingText="A atribuir…">+ Atribuir backup</SubmitButton>
  </form>;
}
