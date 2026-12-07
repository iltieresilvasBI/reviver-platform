import Link from "next/link";
import {AppShell} from "@/components/app-shell";
import {SubmitButton} from "@/components/submit-button";
import {getAccessContext} from "@/lib/auth";
import {createWorshipMember,decideWorship} from "../actions";
import {removeManualBackup,saveTeamMember} from "./actions";
import {BackupPicker} from "./backup-picker";
import {activatePreregisteredWorshipPerson} from "./preregistration-actions";

const roles=[
  ["cantor_principal","Cantor principal"],["backing_vocal","Backing vocal"],
  ["violao","Violão"],["guitarra","Guitarra"],["baixo","Baixo"],
  ["bateria","Bateria"],["teclado","Teclado/Piano"],
  ["tecnico_som","Técnico de som"],["iluminacao","Iluminação"]
] as const;
const labelRole=(value:string)=>roles.find(([id])=>id===value)?.[1]??value;
const groups=["A","B","C","D"] as const;

export default async function WorshipTeamPage({searchParams}:{
  searchParams:Promise<{message?:string;group?:string;member?:string;add?:string}>
}){
  const qs=await searchParams;
  const ctx=await getAccessContext();
  const canLead=ctx.isAdmin||ctx.isWorshipLeader;
  if(!canLead) return <AppShell title="Equipa do Louvor" active="/worship/team" email={ctx.email} variant="worship-member">
    <section className="hero-card"><h2>Área de gestão reservada à liderança.</h2><Link className="button" href="/worship">Voltar às minhas escalas</Link></section>
  </AppShell>;

  const [{data:directory,error:dirError},{data:profiles,error:profileError},{data:backups,error:backupError}]=await Promise.all([
    ctx.supabase.rpc("worship_member_directory"),
    ctx.supabase.from("worship_member_profiles").select("membership_id,group_code,roles,active"),
    ctx.supabase.from("worship_member_backup_pool").select("primary_membership_id,backup_membership_id,role,priority").eq("active",true).order("priority")
  ]);
  const {data:worshipNetwork}=await ctx.supabase.from("networks").select("id").eq("slug","worship").maybeSingle();
  const {data:preRegistered,error:preRegistrationError}=worshipNetwork
    ?await ctx.supabase.from("ministry_person_assignments")
      .select("person_id,roles,group_code,active,ministry_people!inner(id,full_name,email,linked_user_id)")
      .eq("network_id",worshipNetwork.id).eq("active",true)
    :{data:[],error:null};
  const pendingRegistrations=(preRegistered??[])
    .filter((entry:any)=>entry.ministry_people&&!entry.ministry_people.linked_user_id)
    .sort((a:any,b:any)=>String(a.ministry_people.full_name).localeCompare(String(b.ministry_people.full_name),"pt-PT"));
  const profileById=new Map((profiles??[]).map((p:any)=>[p.membership_id,p]));
  const people=(directory??[]).filter((m:any)=>["active","pending","invited"].includes(m.status));
  const personById=new Map(people.map((p:any)=>[p.membership_id,p]));
  const active=people.filter((m:any)=>m.status==="active"&&(profileById.get(m.membership_id)?.active!==false));
  const selectedGroup=groups.includes(qs.group as typeof groups[number])?qs.group:"";
  const displayed=active.filter((m:any)=>!selectedGroup||profileById.get(m.membership_id)?.group_code===selectedGroup)
    .sort((a:any,b:any)=>String(a.display_name||a.email).localeCompare(String(b.display_name||b.email),"pt-PT"));
  const pending=people.filter((m:any)=>m.status==="pending");
  const countFor=(g:string)=>active.filter((m:any)=>profileById.get(m.membership_id)?.group_code===g).length
    +pendingRegistrations.filter((m:any)=>m.group_code===g).length;
  const totalWithPending=active.length+pendingRegistrations.length;
  const displayedPending=pendingRegistrations.filter((m:any)=>!selectedGroup||m.group_code===selectedGroup);

  return <AppShell title="Equipa e grupos" active="/worship/team" email={ctx.email} variant="worship-leader" isGeneralAdmin={ctx.isAdmin} showRoleSwitcher={canLead}>
    {qs.message&&<div className="notice" role="status">{qs.message}</div>}
    {(dirError||profileError||backupError||preRegistrationError)&&<div className="notice warn">Alguns dados da equipa não puderam ser carregados. Confirma as permissões e tenta novamente.</div>}
    <section className="hero-card">
      <p className="eyebrow">PESSOAS E FUNÇÕES</p>
      <h2>A tua equipa, organizada.</h2>
      <p>Consulta as pessoas pré-cadastradas, ativa o acesso depois da confirmação do email e organiza grupos, funções e backups.</p>
      <div className="button-row" style={{marginTop:16}}>
        <Link className="button primary" href="/worship/team?add=1#add-member">+ Adicionar integrante</Link>
        <a className="button" href="#pre-registered">Pré-cadastrados ({pendingRegistrations.length})</a>
        <a className="button" href="#members">Grupos e funções</a>
        <Link className="button" href="/worship/instrument-groups">Grupos instrumentais</Link>
        <Link className="button" href="/worship">Voltar às escalas</Link>
      </div>
    </section>

    <nav className="worship-tabs" aria-label="Secções do ministério"><Link href="/worship">Escalas</Link><Link href="/worship/team" aria-current="page">Integrantes</Link><Link href="/worship/rotacao">Grupos</Link><Link href="/worship/repertoire">Repertório</Link></nav>
    <section aria-label="Grupos vocais" style={{marginTop:22}}>
      <div className="section-title"><h2>Grupos</h2><span className="muted small">{active.length} ativos · {pendingRegistrations.length} pré-cadastrados</span></div>
      <div className="grid grid-5 worship-group-filter">
        <Link href="/worship/team" className={selectedGroup?"card metric":"card metric worship-focused"}><span>Todos</span><strong>{totalWithPending}</strong></Link>
        {groups.filter(g=>countFor(g)>0).map(g=><Link className={selectedGroup===g?"card metric worship-focused":"card metric"} href={"/worship/team?group="+g+"#pre-registered"} key={g}><span>Grupo {g}</span><strong>{countFor(g)}</strong></Link>)}
      </div>
      <p className="muted small" style={{marginTop:10}}>Para criar ou reorganizar um grupo vocal, atribui os integrantes ao respetivo grupo abaixo. A rotação dos cultos mantém-se na configuração da escala.</p>
    </section>

    {pending.length>0&&<section style={{marginTop:24}}>
      <div className="section-title"><h2>Pedidos de acesso</h2></div>
      <div className="list">{pending.map((m:any)=><article className="card list-row" key={m.membership_id}>
        <div className="worship-person-summary"><span className="worship-avatar" aria-hidden="true">?</span><strong>{m.display_name||m.email}</strong></div>
        <div className="button-row">
          <form action={decideWorship}><input type="hidden" name="membershipId" value={m.membership_id}/><input type="hidden" name="decision" value="approve"/><SubmitButton className="button primary" pendingText="A aprovar…">Aprovar</SubmitButton></form>
          <form action={decideWorship}><input type="hidden" name="membershipId" value={m.membership_id}/><input type="hidden" name="decision" value="reject"/><SubmitButton className="button" pendingText="A rejeitar…">Recusar</SubmitButton></form>
        </div>
      </article>)}</div>
    </section>}

    <section id="pre-registered" style={{marginTop:24}}>
      <div className="section-title"><div><p className="eyebrow">REGISTOS DO MINISTÉRIO</p><h2>À espera de criação de conta</h2></div><span className="muted small">{displayedPending.length} pessoa{displayedPending.length===1?"":"s"}</span></div>
      <p className="muted small" style={{marginBottom:14}}>Estas pessoas já estão no diretório e distribuídas pelos grupos de teste. Ao criarem e confirmarem a conta com o mesmo email, o acesso e as escalas serão associados automaticamente na primeira visita ao Louvor. O botão de ativação manual é uma alternativa. Gestor do Louvor não significa Administrador Geral.</p>
      <div className="list">
        {displayedPending.length===0
          ?<div className="empty">Nenhuma pessoa com registo pendente. Os cadastros ativados aparecem na lista de integrantes.</div>
          :displayedPending.map((entry:any)=>{
            const person=entry.ministry_people as any;
            const manager=(entry.roles??[]).includes("gestor_louvor");
            const name=String(person.full_name||person.email||"Integrante");
            const initials=name.trim().split(/\s+/).slice(0,2).map((part:string)=>part.charAt(0).toUpperCase()).join("");
            return <article className="card list-row" key={entry.person_id}>
              <div className="worship-person-summary">
                <span className="worship-avatar" aria-hidden="true">{initials}</span>
                <div>
                  <strong>{name}</strong>
                  <p className="muted small">{person.email}</p>
                  <div className="worship-person-tags">
                    <span className="pill gold">Grupo {entry.group_code??"—"}</span><span className={manager?"pill gold":"pill"}>{manager?"Gestor do Louvor (pendente)":"Integrante (pendente)"}</span>
                    <span className="muted small">Conta ainda não vinculada</span>
                  </div>
                </div>
              </div>
              {ctx.isAdmin&&<form action={activatePreregisteredWorshipPerson}>
                <input type="hidden" name="personId" value={entry.person_id}/>
                <SubmitButton className="button" pendingText="A verificar…">Ativar após registo</SubmitButton>
              </form>}
            </article>;
          })}
      </div>
    </section>

    <section id="add-member" className="card" style={{marginTop:24}}>
      <details key={qs.add==="1"?"add-open":"add-closed"} open={qs.add==="1"}>
        <summary style={{cursor:"pointer",padding:"8px 0"}}><strong>+ Adicionar integrante</strong> <span className="muted small">— usar uma conta que já existe no Portal Reviver</span></summary>
        <form action={createWorshipMember} className="form-grid" style={{marginTop:18}}>
          <div className="field"><label htmlFor="new-member-email">Email da conta</label><input id="new-member-email" name="email" type="email" required placeholder="integrante@exemplo.pt"/></div>
          <div className="grid grid-2">
            <div className="field"><label htmlFor="new-member-group">Grupo</label><select id="new-member-group" name="groupCode"><option value="">Sem grupo (instrumentista)</option>{groups.map(g=><option key={g} value={g}>Grupo {g}</option>)}</select></div>
            <div className="field"><label htmlFor="new-member-role">Acesso</label><select id="new-member-role" name="role"><option value="member">Integrante — consulta e trocas</option>{ctx.isAdmin&&<option value="leader">Gestor — pode editar</option>}</select></div>
          </div>
          <fieldset className="card"><legend>Funções deste integrante</legend><div className="grid grid-3">{roles.map(([id,label])=><label className="button-row" key={id}><input type="checkbox" name="roles" value={id}/> {label}</label>)}</div></fieldset>
          <SubmitButton className="button primary" pendingText="A adicionar…">Adicionar à equipa</SubmitButton>
        </form>
      </details>
    </section>

    <section id="members" style={{marginTop:24}}>
      <div className="section-title"><h2>{selectedGroup?"Grupo "+selectedGroup:"Integrantes e backups"}</h2><span className="muted small">{displayed.length} integrante{displayed.length===1?"":"s"}</span></div>
      <div className="list">
        {displayed.length===0&&<div className="empty">Nenhum integrante neste grupo. Abre «Adicionar integrante» ou escolhe outro grupo.</div>}
        {displayed.map((member:any)=>{
          const profile=profileById.get(member.membership_id) as any;
          const memberRoles=(profile?.roles??[]) as string[];
          const memberBackups=(backups??[]).filter((b:any)=>b.primary_membership_id===member.membership_id);
          const memberName=String(member.display_name||member.email||"Membro");
          const initials=memberName.trim().split(/\s+/).slice(0,2).map((part:string)=>part.charAt(0).toUpperCase()).join("");
          return <details className="card worship-person-card" key={member.membership_id} open={qs.member===member.membership_id?true:undefined}>
            <summary style={{cursor:"pointer",padding:"6px 0"}}>
              <div className="worship-person-summary"><span className="worship-avatar" aria-hidden="true">{initials}</span><div><strong>{memberName}</strong><div className="worship-person-tags"><span className="pill gold">Grupo {profile?.group_code??"—"}</span><span className="muted small">{memberRoles.length?memberRoles.map(labelRole).join(" · "):"Funções por definir"}</span><span className="muted small">· {memberBackups.length} backups</span></div></div></div>
            </summary>
            <form action={saveTeamMember} className="form-grid" style={{marginTop:16}}>
              <input type="hidden" name="membershipId" value={member.membership_id}/><input type="hidden" name="returnGroup" value={selectedGroup}/>
              <div className="field"><label>Grupo vocal</label><select name="groupCode" defaultValue={profile?.group_code??""}><option value="">Sem grupo</option>{groups.map(g=><option key={g} value={g}>Grupo {g}</option>)}</select></div>
              <fieldset className="card"><legend>Funções que pode exercer</legend><div className="grid grid-3">
                {roles.map(([id,label])=><label className="button-row" key={id}><input type="checkbox" name="roles" value={id} defaultChecked={memberRoles.includes(id)}/> {label}</label>)}
              </div></fieldset>
              <SubmitButton className="button primary" pendingText="A guardar…">Guardar grupo e funções</SubmitButton>
            </form>

            <div className="section-title"><h3>Backups deste integrante</h3></div>
            <div className="list">{memberBackups.length===0?<p className="muted small">Ainda não tem backups atribuídos.</p>:memberBackups.map((b:any)=>{
              const backup=personById.get(b.backup_membership_id) as any;
              return <div className="list-row" key={b.role+"-"+b.backup_membership_id}>
                <span>{labelRole(b.role)}: <strong>{backup?.display_name||backup?.email||"Integrante"}</strong> · prioridade {b.priority}</span>
                <form action={removeManualBackup}><input type="hidden" name="primaryMembershipId" value={member.membership_id}/><input type="hidden" name="returnGroup" value={selectedGroup}/><input type="hidden" name="backupMembershipId" value={b.backup_membership_id}/><input type="hidden" name="role" value={b.role}/><SubmitButton className="button" pendingText="A remover…">Remover</SubmitButton></form>
              </div>;
            })}</div>
            {memberRoles.length>0&&<BackupPicker
              primaryId={member.membership_id}
              returnGroup={selectedGroup}
              roles={roles.filter(([id])=>memberRoles.includes(id)).map(([id,label])=>({id,label}))}
              candidates={active.map((p:any)=>({
                id:p.membership_id,
                name:String(p.display_name||p.email),
                roles:profileById.get(p.membership_id)?.roles??[]
              }))}
            />}
          </details>;
        })}
      </div>
    </section>
    <div className="button-row" style={{marginTop:24}}><Link className="button" href="/worship/band-rotation">Rotatividade avançada</Link><Link className="button" href="/worship/import">Importar várias contas</Link></div>
  </AppShell>;
}
