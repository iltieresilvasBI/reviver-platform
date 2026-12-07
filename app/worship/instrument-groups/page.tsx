import Link from "next/link";
import {AppShell} from "@/components/app-shell";
import {SubmitButton} from "@/components/submit-button";
import {getAccessContext} from "@/lib/auth";
import {createInstrumentGroup,addInstrumentGroupMember,removeInstrumentGroupMember} from "./actions";
const instrumentLabels:Record<string,string>={violao:"Violão",guitarra:"Guitarra",baixo:"Baixo",bateria:"Bateria",teclado:"Teclado/Piano"};
export default async function InstrumentGroupsPage({searchParams}:{searchParams:Promise<{message?:string}>}){
 const qs=await searchParams;
 const ctx=await getAccessContext();
 if(!ctx.isAdmin&&!ctx.isWorshipLeader) return <AppShell title="Grupos instrumentais" active="/worship" email={ctx.email} variant="worship-member"><section className="hero-card"><h2>Área reservada à liderança.</h2><Link className="button" href="/worship">Voltar</Link></section></AppShell>;
 const [{data:groups,error:groupsError},{data:rows,error:rowsError},{data:directory},{data:profiles},{data:pending,error:pendingError},{data:preRegistered}]=await Promise.all([
  ctx.supabase.from("worship_instrument_groups").select("id,name,active").eq("active",true).order("name"),
  ctx.supabase.from("worship_instrument_group_members").select("group_id,membership_id,instrument"),
  ctx.supabase.rpc("worship_member_directory"),
  ctx.supabase.from("worship_member_profiles").select("membership_id,roles,active").eq("active",true),
  ctx.supabase.from("worship_instrument_group_people").select("group_id,person_id,instrument,ministry_people!inner(full_name)"),
  ctx.supabase.from("ministry_person_assignments").select("instruments,networks!inner(slug),ministry_people!inner(id,full_name,active,linked_user_id)")
   .eq("active",true).eq("networks.slug","worship").eq("ministry_people.active",true).is("ministry_people.linked_user_id",null)
 ]);
 const pendingMembers=(preRegistered??[]).flatMap(row=>{
  const person=Array.isArray(row.ministry_people)?row.ministry_people[0]:row.ministry_people;
  return person&&(row.instruments??[]).some((instrument:string)=>instrumentLabels[instrument])?[person]:[];
 });
 const person=new Map<string,any>((directory??[]).map((m:any)=>[m.membership_id,m]));
 const members=(profiles??[]).filter(p=>(person.get(p.membership_id)?.status==="active")&&(p.roles??[]).some((r:string)=>Boolean(instrumentLabels[r])));
 return <AppShell title="Grupos instrumentais" active="/worship/team" email={ctx.email} variant="worship-leader" isGeneralAdmin={ctx.isAdmin} showRoleSwitcher={true}>
  <div className="button-row"><Link className="button" href="/worship/team">← Voltar à equipa</Link><Link className="button" href="/worship/schedules/new">Nova escala</Link></div>
  {qs.message&&<p className="notice" role="status">{qs.message}</p>}
  {(groupsError||rowsError||pendingError)&&<p className="notice warn">Não foi possível carregar todos os grupos.</p>}
  <section className="hero-card"><p className="eyebrow">MINISTÉRIO DE LOUVOR</p><h2>Grupos de instrumentistas</h2><p>Cria bandas fixas e associa os músicos e instrumentos. Ao selecionar uma banda na escala, os integrantes elegíveis entram automaticamente.</p></section>
  <form action={createInstrumentGroup} className="card form-grid"><div className="field"><label htmlFor="instrument-group-name">Novo grupo</label><input id="instrument-group-name" name="name" required maxLength={80} placeholder="Banda 1"/></div><SubmitButton className="button primary" pendingText="A criar…">Criar grupo</SubmitButton></form>
  <div className="form-grid" style={{marginTop:18}}>
  {(groups??[]).map(g=><section className="card form-grid" key={g.id}>
    <h2>{g.name}</h2>
    <div className="list">
      {(rows??[]).filter(r=>r.group_id===g.id).map(r=><div className="list-row" key={r.membership_id+"-"+r.instrument}>
        <div><strong>{person.get(r.membership_id)?.display_name||person.get(r.membership_id)?.email||"Integrante"}</strong><p className="muted small">{instrumentLabels[r.instrument]??r.instrument}</p></div>
        <form action={removeInstrumentGroupMember}><input type="hidden" name="groupId" value={g.id}/><input type="hidden" name="membershipId" value={r.membership_id}/><input type="hidden" name="instrument" value={r.instrument}/><SubmitButton className="button" pendingText="A retirar…">Retirar</SubmitButton></form>
      </div>)}
      {(pending??[]).filter(r=>r.group_id===g.id).map(r=>{
        const musician=Array.isArray(r.ministry_people)?r.ministry_people[0]:r.ministry_people;
        return <div className="list-row" key={r.person_id+"-"+r.instrument}>
          <div><strong>{musician?.full_name??"Integrante"}</strong><p className="muted small">{instrumentLabels[r.instrument]??r.instrument} · conta por ativar</p></div>
          <form action={removeInstrumentGroupMember}>
            <input type="hidden" name="groupId" value={g.id}/>
            <input type="hidden" name="membershipId" value={"person:"+r.person_id}/>
            <input type="hidden" name="instrument" value={r.instrument}/>
            <SubmitButton className="button" pendingText="A retirar…">Retirar</SubmitButton>
          </form>
        </div>;
      })}
      {!(rows??[]).some(r=>r.group_id===g.id)&&!(pending??[]).some(r=>r.group_id===g.id)&&<p className="muted">Sem instrumentistas neste grupo.</p>}
    </div>
    <form action={addInstrumentGroupMember} className="form-grid">
      <input type="hidden" name="groupId" value={g.id}/>
      <div className="grid grid-2"><div className="field"><label>Integrante</label><select name="membershipId" required defaultValue=""><option value="" disabled>Selecionar músico</option>{members.map(p=><option key={p.membership_id} value={p.membership_id}>{person.get(p.membership_id)?.display_name||person.get(p.membership_id)?.email||"Integrante"}</option>)}{pendingMembers.map(p=><option key={p.id} value={"person:"+p.id}>{p.full_name} · conta por ativar</option>)}</select></div>
      <div className="field"><label>Instrumento</label><select name="instrument" required defaultValue=""><option value="" disabled>Selecionar</option>{Object.entries(instrumentLabels).map(([v,label])=><option value={v} key={v}>{label}</option>)}</select></div></div>
      <SubmitButton className="button primary" pendingText="A adicionar…">Adicionar ao grupo</SubmitButton>
    </form>
  </section>)}
  {!(groups??[]).length&&<div className="empty">Ainda não existem grupos instrumentais. Cria o primeiro grupo acima.</div>}
  </div>
 </AppShell>;
}
