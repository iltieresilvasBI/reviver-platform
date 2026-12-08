import Link from "next/link";
import {AppShell} from "@/components/app-shell";
import {SubmitButton} from "@/components/submit-button";
import {getAccessContext} from "@/lib/auth";
import {createInstrumentGroup,addInstrumentGroupMember,removeInstrumentGroupMember,saveBandFormation} from "./actions";
import {bandInstruments,bandFormationSignature,formationSeed,nextFormationSeed,suggestBandGroups} from "@/lib/worship-groups";
const instrumentLabels:Record<string,string>=bandInstruments;
export default async function InstrumentGroupsPage({searchParams}:{searchParams:Promise<{message?:string;group?:string;create?:string;formation?:string;seed?:string}>}){
 const qs=await searchParams;
 const ctx=await getAccessContext();
 if(!ctx.isAdmin&&!ctx.isWorshipLeader) return <AppShell title="Grupos instrumentais" active="/worship" email={ctx.email} variant="worship-member"><section className="hero-card"><h2>Área reservada à liderança.</h2><Link className="button" href="/worship">Voltar</Link></section></AppShell>;
 const [{data:groups,error:groupsError},{data:rows,error:rowsError},{data:directory},{data:profiles},{data:pending,error:pendingError},{data:preRegistered},{data:backupRoster}]=await Promise.all([
  ctx.supabase.from("worship_instrument_groups").select("id,name,active").eq("active",true).order("name"),
  ctx.supabase.from("worship_instrument_group_members").select("group_id,membership_id,instrument"),
  ctx.supabase.rpc("worship_member_directory"),
  ctx.supabase.from("worship_member_profiles").select("membership_id,roles,active").eq("active",true),
  ctx.supabase.from("worship_instrument_group_people").select("group_id,person_id,instrument,ministry_people!inner(full_name)"),
  ctx.supabase.from("ministry_person_assignments").select("instruments,networks!inner(slug),ministry_people!inner(id,full_name,active,linked_user_id)")
   .eq("active",true).eq("networks.slug","worship").eq("ministry_people.active",true).is("ministry_people.linked_user_id",null),
  ctx.supabase.from("worship_backup_roster").select("identity,display_name,group_code,roles").order("display_name"),
 ]);
 const pendingMembers=(preRegistered??[]).flatMap(row=>{
  const person=Array.isArray(row.ministry_people)?row.ministry_people[0]:row.ministry_people;
  return person&&(row.instruments??[]).some((instrument:string)=>instrumentLabels[instrument])?[person]:[];
 });
 const selectedGroup=(groups??[]).find(group=>group.id===qs.group);
 const showProposals=qs.formation==="band";
 const seed=formationSeed(qs.seed);
 const proposals=(value:number)=>suggestBandGroups(backupRoster??[],4,value);
 const proposedBands=showProposals?proposals(seed):[];
 const otherSeed=showProposals&&proposedBands.length>0?nextFormationSeed(seed,bandFormationSignature(proposedBands),value=>bandFormationSignature(proposals(value))):null;
 const person=new Map<string,any>((directory??[]).map((m:any)=>[m.membership_id,m]));
 const members=(profiles??[]).filter(p=>(person.get(p.membership_id)?.status==="active")&&(p.roles??[]).some((r:string)=>Boolean(instrumentLabels[r])));
 const bandAssignments=[
  ...(rows??[]).filter(row=>row.group_id===selectedGroup?.id).map(row=>({
    identity:row.membership_id,name:person.get(row.membership_id)?.display_name||person.get(row.membership_id)?.email||"Integrante",
    pending:false,instrument:row.instrument,
  })),
  ...(pending??[]).filter(row=>row.group_id===selectedGroup?.id).map(row=>{
    const musician=Array.isArray(row.ministry_people)?row.ministry_people[0]:row.ministry_people;
    return {identity:"person:"+row.person_id,name:musician?.full_name??"Integrante",pending:true,instrument:row.instrument};
  }),
 ];
 const bandMembers=Array.from(new Map(bandAssignments.map(entry=>[entry.identity,entry])).values())
  .map(entry=>({...entry,instruments:bandAssignments.filter(row=>row.identity===entry.identity).map(row=>row.instrument)}))
  .sort((a,b)=>a.name.localeCompare(b.name,"pt-PT"));
 return <AppShell title="Grupos instrumentais" active="/worship/team" email={ctx.email} variant="worship-leader" isGeneralAdmin={ctx.isAdmin} showRoleSwitcher={true}>
  <nav className="worship-tabs" aria-label="Secções da equipa"><Link href="/worship/team#vocal-groups">Grupos vocais</Link><Link href="/worship/instrument-groups" aria-current="page">Bandas</Link><Link href="/worship/team#directory">Integrantes e funções</Link><Link href="/worship">Escalas</Link></nav>
  {qs.message&&<p className="notice" role="status">{qs.message}</p>}
  {(groupsError||rowsError||pendingError)&&<p className="notice warn">Não foi possível carregar todos os grupos.</p>}
  <div className="section-title"><h2>Bandas</h2><span className="muted small">{groups?.length??0} grupos</span></div>
  <nav className="button-row" aria-label="Abrir grupo de banda">
    {(groups??[]).map(group=><Link className={selectedGroup?.id===group.id?"button primary":"button"} aria-current={selectedGroup?.id===group.id?"page":undefined} key={group.id} href={"/worship/instrument-groups?group="+group.id+"#band-members"}>{group.name}</Link>)}
  </nav>
  <div className="button-row" style={{margin:"14px 0"}}>
    <Link className="button primary" href="/worship/instrument-groups?create=1#new-band">Criar grupo de banda</Link>
    <Link className="button" href="/worship/instrument-groups?formation=band#band-formation">Gerar combinações de banda</Link>
  </div>
  {qs.formation==="band"&&<section className="card form-grid" id="band-formation">
    <h3>Combinações propostas</h3>
    {otherSeed!==null&&<div className="button-row"><Link className="button" href={"/worship/instrument-groups?formation=band&seed="+otherSeed+"#band-formation"}>Gerar outra proposta</Link></div>}
    {otherSeed===null&&proposedBands.length>0&&<p className="muted small">A equipa atual produziu as mesmas combinações.</p>}
    {proposedBands.length===0&&<p className="muted">Atribui instrumentos aos integrantes para gerar combinações.</p>}
    <div className="grid grid-2">{proposedBands.map(({lineup,missing},index)=><article className="card form-grid" key={index}>
      <h4>Combinação {index+1}</h4>
      <ul>{lineup.map(({instrument,person})=><li key={person.identity}>{bandInstruments[instrument]} · {person.display_name}</li>)}</ul>
      {missing.length>0&&<p className="muted small">Sem cobertura: {missing.map(instrument=>bandInstruments[instrument]).join(", ")}.</p>}
      <form className="form-grid" action={saveBandFormation}>
        <input type="hidden" name="index" value={index}/>
        <input type="hidden" name="seed" value={seed}/>
        <input type="hidden" name="formation" value={JSON.stringify(lineup.map(({person,instrument})=>({identity:person.identity,instrument})))}/>
        <div className="field"><label htmlFor={"suggested-band-"+index}>Nome do grupo</label><input id={"suggested-band-"+index} name="name" minLength={2} maxLength={80} required placeholder={"Banda "+(index+1)}/></div>
        <SubmitButton className="button" pendingText="A guardar…">Guardar como grupo</SubmitButton>
      </form>
    </article>)}</div>
  </section>}
  {qs.create==="1"&&<form id="new-band" action={createInstrumentGroup} className="card form-grid"><div className="field"><label htmlFor="instrument-group-name">Novo grupo</label><input id="instrument-group-name" name="name" required maxLength={80} placeholder="Banda 1"/></div><SubmitButton className="button primary" pendingText="A criar…">Criar grupo</SubmitButton></form>}
  <div id="band-members" className="form-grid" style={{marginTop:18}}>
  {(selectedGroup?[selectedGroup]:[]).map(g=><section className="card form-grid" key={g.id}>
    <h2>{g.name}</h2>
    <div className="list worship-group-roster">
      {bandMembers.length===0&&<p className="muted">Sem instrumentistas neste grupo.</p>}
      {bandMembers.map(musician=><div className="list-row" key={musician.identity}>
        <div><strong>{musician.name}</strong><p className="muted small">{musician.instruments.map(role=>instrumentLabels[role]??role).join(" · ")}{musician.pending?" · conta por ativar":""}</p></div>
        <div className="button-row">
          <Link className="button" href={"/worship/team?member="+encodeURIComponent(musician.identity)+"#backup-"+musician.identity.replace(/^person:/,"")}>Funções e backups</Link>
          <form action={removeInstrumentGroupMember}>
            <input type="hidden" name="groupId" value={g.id}/>
            <input type="hidden" name="membershipId" value={musician.identity}/>
            <SubmitButton className="button" aria-label={"Retirar "+musician.name+" do grupo"} pendingText="A retirar…">Retirar do grupo</SubmitButton>
          </form>
        </div>
      </div>)}
    </div>
    <form action={addInstrumentGroupMember} className="form-grid">
      <input type="hidden" name="groupId" value={g.id}/>
      <div className="grid grid-2"><div className="field"><label>Integrante</label><select name="membershipId" required defaultValue=""><option value="" disabled>Selecionar músico</option>{members.map(p=><option key={p.membership_id} value={p.membership_id}>{person.get(p.membership_id)?.display_name||person.get(p.membership_id)?.email||"Integrante"}</option>)}{pendingMembers.map(p=><option key={p.id} value={"person:"+p.id}>{p.full_name} · conta por ativar</option>)}</select></div>
      <div className="field"><label>Instrumento</label><select name="instrument" required defaultValue=""><option value="" disabled>Selecionar</option>{Object.entries(instrumentLabels).map(([v,label])=><option value={v} key={v}>{label}</option>)}</select></div></div>
      <SubmitButton className="button primary" pendingText="A adicionar…">Adicionar ao grupo</SubmitButton>
    </form>
  </section>)}
  {!!groups?.length&&!selectedGroup&&qs.create!=="1"&&qs.formation!=="band"&&<p className="muted">Seleciona uma banda para ver os integrantes e configurar os backups.</p>}
  {!(groups??[]).length&&<div className="empty">Ainda não existem grupos instrumentais. Cria o primeiro grupo acima.</div>}
  </div>
 </AppShell>;
}
