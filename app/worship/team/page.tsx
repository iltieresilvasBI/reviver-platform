import Link from "next/link";
import {AppShell} from "@/components/app-shell";
import {SubmitButton} from "@/components/submit-button";
import {getAccessContext} from "@/lib/auth";
import {createWorshipMember,decideWorship} from "../actions";
import {addManualBackup,removeManualBackup,saveTeamMember} from "./actions";

const roles=[
  ["cantor_principal","Cantor principal"],["backing_vocal","Backing vocal"],
  ["violao","Violão"],["guitarra","Guitarra"],["baixo","Baixo"],
  ["bateria","Bateria"],["teclado","Teclado/Piano"],
  ["tecnico_som","Técnico de som"],["iluminacao","Iluminação"]
] as const;
const labelRole=(value:string)=>roles.find(([id])=>id===value)?.[1]??value;
const groups=["A","B","C","D"] as const;

export default async function WorshipTeamPage({searchParams}:{
  searchParams:Promise<{message?:string;group?:string}>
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
  const profileById=new Map((profiles??[]).map((p:any)=>[p.membership_id,p]));
  const people=(directory??[]).filter((m:any)=>["active","pending","invited"].includes(m.status));
  const personById=new Map(people.map((p:any)=>[p.membership_id,p]));
  const active=people.filter((m:any)=>m.status==="active"&&(profileById.get(m.membership_id)?.active!==false));
  const selectedGroup=groups.includes(qs.group as typeof groups[number])?qs.group:"";
  const displayed=active.filter((m:any)=>!selectedGroup||profileById.get(m.membership_id)?.group_code===selectedGroup)
    .sort((a:any,b:any)=>String(a.display_name||a.email).localeCompare(String(b.display_name||b.email),"pt-PT"));
  const pending=people.filter((m:any)=>m.status==="pending");
  const countFor=(g:string)=>active.filter((m:any)=>profileById.get(m.membership_id)?.group_code===g).length;

  return <AppShell title="Equipa e grupos" active="/worship/team" email={ctx.email} variant="worship-leader">
    {qs.message&&<div className="notice" role="status">{qs.message}</div>}
    {(dirError||profileError||backupError)&&<div className="notice warn">Alguns dados da equipa não puderam ser carregados. Confirma as permissões e tenta novamente.</div>}
    <section className="hero-card">
      <p className="eyebrow">GESTÃO · MINISTÉRIO DE LOUVOR</p>
      <h2>Uma equipa, quatro grupos e backups por função.</h2>
      <p>Adiciona uma conta existente, escolhe o grupo A/B/C/D e assinala o que cada pessoa pode fazer. Em seguida, atribui backups com a mesma função.</p>
      <div className="button-row" style={{marginTop:16}}>
        <a className="button primary" href="#add-member">+ Adicionar integrante</a>
        <a className="button" href="#members">Organizar grupos e funções</a>
        <Link className="button" href="/worship">Voltar às escalas</Link>
      </div>
    </section>

    <section aria-label="Grupos vocais" style={{marginTop:22}}>
      <div className="section-title"><h2>Grupos</h2><span className="muted small">{active.length} integrantes ativos</span></div>
      <div className="grid grid-5">
        <Link href="/worship/team" className={selectedGroup?"card metric":"card metric worship-focused"}><span>Todos</span><strong>{active.length}</strong></Link>
        {groups.map(g=><Link className={selectedGroup===g?"card metric worship-focused":"card metric"} href={"/worship/team?group="+g+"#members"} key={g}><span>Grupo {g}</span><strong>{countFor(g)}</strong></Link>)}
      </div>
      <p className="muted small" style={{marginTop:10}}>Para criar ou reorganizar um grupo vocal, atribui os integrantes ao respetivo grupo abaixo. A rotação dos cultos mantém-se na configuração da escala.</p>
    </section>

    {pending.length>0&&<section style={{marginTop:24}}>
      <div className="section-title"><h2>Pedidos de acesso</h2></div>
      <div className="list">{pending.map((m:any)=><article className="card list-row" key={m.membership_id}>
        <strong>{m.display_name||m.email}</strong>
        <div className="button-row">
          <form action={decideWorship}><input type="hidden" name="membershipId" value={m.membership_id}/><input type="hidden" name="decision" value="approve"/><SubmitButton className="button primary" pendingText="A aprovar…">Aprovar</SubmitButton></form>
          <form action={decideWorship}><input type="hidden" name="membershipId" value={m.membership_id}/><input type="hidden" name="decision" value="reject"/><SubmitButton className="button" pendingText="A rejeitar…">Recusar</SubmitButton></form>
        </div>
      </article>)}</div>
    </section>}

    <section id="add-member" className="card" style={{marginTop:24}}>
      <details>
        <summary style={{cursor:"pointer",padding:"8px 0"}}><strong>+ Adicionar integrante</strong> <span className="muted small">— usar uma conta que já existe no Portal Reviver</span></summary>
        <form action={createWorshipMember} className="form-grid" style={{marginTop:18}}>
          <div className="field"><label htmlFor="new-member-email">Email da conta</label><input id="new-member-email" name="email" type="email" required placeholder="integrante@exemplo.pt"/></div>
          <div className="grid grid-2">
            <div className="field"><label htmlFor="new-member-group">Grupo</label><select id="new-member-group" name="groupCode"><option value="">Sem grupo (instrumentista)</option>{groups.map(g=><option key={g} value={g}>Grupo {g}</option>)}</select></div>
            <div className="field"><label htmlFor="new-member-role">Acesso</label><select id="new-member-role" name="role"><option value="member">Integrante — consulta e trocas</option>{ctx.isAdmin&&<option value="leader">Gestor — pode editar</option>}</select></div>
          </div>
          <div className="field"><label htmlFor="new-member-roles">Funções</label><p className="muted small">Seleciona uma ou várias funções. Para várias, separa por vírgula.</p><input id="new-member-roles" name="roles" placeholder="backing_vocal, teclado"/></div>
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
          return <details className="card" key={member.membership_id}>
            <summary style={{cursor:"pointer",padding:"6px 0"}}>
              <div><strong>{member.display_name||member.email}</strong><p className="muted small">Grupo {profile?.group_code??"—"} · {memberRoles.length?memberRoles.map(labelRole).join(", "):"Sem função"} · {memberBackups.length} backup{memberBackups.length===1?"":"s"}</p></div>
            </summary>
            <form action={saveTeamMember} className="form-grid" style={{marginTop:16}}>
              <input type="hidden" name="membershipId" value={member.membership_id}/>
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
                <form action={removeManualBackup}><input type="hidden" name="primaryMembershipId" value={member.membership_id}/><input type="hidden" name="backupMembershipId" value={b.backup_membership_id}/><input type="hidden" name="role" value={b.role}/><SubmitButton className="button" pendingText="A remover…">Remover</SubmitButton></form>
              </div>;
            })}</div>
            {memberRoles.length>0&&<form action={addManualBackup} className="form-grid" style={{marginTop:16}}>
              <input type="hidden" name="primaryMembershipId" value={member.membership_id}/>
              <div className="grid grid-3">
                <div className="field"><label>Função</label><select name="role" required>{memberRoles.filter(r=>roles.some(([id])=>id===r)).map(r=><option value={r} key={r}>{labelRole(r)}</option>)}</select></div>
                <div className="field"><label>Backup</label><select name="backupMembershipId" required defaultValue=""><option value="" disabled>Selecionar</option>{active.filter((p:any)=>p.membership_id!==member.membership_id&&memberRoles.some(r=>(profileById.get(p.membership_id)?.roles??[]).includes(r))).map((p:any)=><option value={p.membership_id} key={p.membership_id}>{p.display_name||p.email}</option>)}</select></div>
                <div className="field"><label>Prioridade</label><select name="priority"><option value="1">1.º backup</option><option value="2">2.º backup</option><option value="3">3.º backup</option><option value="4">4.º backup</option><option value="5">5.º backup</option></select></div>
              </div>
              <p className="muted small">O backup tem de estar ativo e possuir a função escolhida. A disponibilidade é verificada no momento da substituição.</p>
              <SubmitButton className="button" pendingText="A atribuir…">+ Atribuir backup</SubmitButton>
            </form>}
          </details>;
        })}
      </div>
    </section>
    <div className="button-row" style={{marginTop:24}}><Link className="button" href="/worship/band-rotation">Rotatividade avançada</Link><Link className="button" href="/worship/import">Importar várias contas</Link></div>
  </AppShell>;
}
