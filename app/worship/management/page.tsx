import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { SubmitButton } from "@/components/submit-button";
import { getAccessContext } from "@/lib/auth";
import { canReviewWorshipAvailability } from "@/lib/worship-availability-access";
import { vocalRoles } from "@/lib/worship-roles";
import { formatWorshipDateTime,worshipDateKey } from "@/lib/worship-schedule";
import {inviteManagementBackup,recordManagementPresence} from "./actions";
import styles from "./panel.module.css";

type Candidate={membership_id:string;display_name:string;group_code:string|null;source:"same_group"|"backup";last_sang:string|null};
const roleNames:Record<string,string>={ministro:"Ministro",cantor_principal:"Vocalista",backing_vocal:"Back vocal"};
const instrumentRoles=["teclado","guitarra","bateria","baixo","violao"] as const;
const instrumentNames:Record<string,string>={teclado:"Piano",guitarra:"Guitarra",bateria:"Bateria",baixo:"Baixo",violao:"Violão"};
const isVocal=(role:string)=>vocalRoles.some(x=>x===role);
const rank=(role:string)=>vocalRoles.indexOf(role as typeof vocalRoles[number]);

export default async function WorshipManagement({searchParams}:{searchParams:Promise<{schedule?:string;message?:string}>}){
  const ctx=await getAccessContext();
  if(!await canReviewWorshipAvailability(ctx)) redirect("/worship");
  const qs=await searchParams;
  const now=new Date();
  const recent=new Date(now.getTime()-45*86400000).toISOString();
  const [{data:recentServices,error:pastError},{data:upcomingServices,error:futureError}]=await Promise.all([
    ctx.supabase.from("worship_schedules").select("id,title,starts_at,group_code,instrumental_group_id,publication_state,status").gte("starts_at",recent)
      .lte("starts_at",now.toISOString()).eq("publication_state","published").neq("status","cancelled").order("starts_at",{ascending:false}).limit(26),
    ctx.supabase.from("worship_schedules").select("id,title,starts_at,group_code,instrumental_group_id,publication_state,status").gt("starts_at",now.toISOString())
      .neq("status","cancelled").order("starts_at").limit(80),
  ]);
  const scheduleList=[...(upcomingServices??[]),...(recentServices??[])];
  const selected=(qs.schedule?scheduleList.find(x=>x.id===qs.schedule):undefined)??scheduleList[0];
  const day=selected?worshipDateKey(selected.starts_at):"";
  const past=!!selected&&new Date(selected.starts_at)<=now;
  const published=selected?.publication_state==="published";
  const empty={data:[],error:null};
  const availabilityQuery=ctx.supabase.from("worship_member_unavailability").select("membership_id,starts_on,ends_on").order("starts_on").limit(100);
  const [roster,blocks,assignments,preregistered,vocalGroup,bandGroup]=await Promise.all([
    ctx.supabase.from("worship_backup_roster").select("membership_id,display_name,group_code").not("membership_id","is",null),
    selected?availabilityQuery.lte("starts_on",day).gte("ends_on",day):availabilityQuery.gte("ends_on",worshipDateKey(now)),
    selected?ctx.supabase.from("worship_schedule_members").select("id,membership_id,role,attendance_status,worship_assignment_responses(response_status)").eq("schedule_id",selected.id).in("role",[...vocalRoles,...instrumentRoles]):empty,
    selected?ctx.supabase.from("worship_schedule_pending_people").select("person_id,role,ministry_people!inner(full_name)").eq("schedule_id",selected.id).in("role",[...vocalRoles,...instrumentRoles]):empty,
    selected?.group_code?ctx.supabase.from("worship_vocal_groups").select("name").eq("code",selected.group_code).maybeSingle():{data:null,error:null},
    selected?.instrumental_group_id?ctx.supabase.from("worship_instrument_groups").select("name").eq("id",selected.instrumental_group_id).maybeSingle():{data:null,error:null},
  ]);
  const names=new Map((roster.data??[]).map(r=>[r.membership_id,r.display_name]));
  const unavailable=new Set((blocks.data??[]).map(r=>r.membership_id));
  const voices=(assignments.data??[]).filter(a=>isVocal(a.role)).sort((a,b)=>rank(a.role)-rank(b.role));
  const pendingVoice=(preregistered.data??[]).filter(a=>isVocal(a.role));
  const pendingName=(a:(typeof pendingVoice)[number])=>(Array.isArray(a.ministry_people)?a.ministry_people[0]:a.ministry_people)?.full_name??"Integrante";
  const total=voices.length+pendingVoice.length;
  const overviewRows=[
    ...(assignments.data??[]).map(a=>({key:a.id,name:names.get(a.membership_id)??"Integrante",role:a.role,pending:false})),
    ...(preregistered.data??[]).map(a=>({key:a.person_id+a.role,name:pendingName(a),role:a.role,pending:true})),
  ];
  const overviewVoices=overviewRows.filter(a=>isVocal(a.role)).sort((a,b)=>rank(a.role)-rank(b.role)||a.name.localeCompare(b.name,"pt"));
  const slots=instrumentRoles.map(role=>({role,names:overviewRows.filter(a=>a.role===role)}));
  const ids=voices.map(a=>a.id);
  const requests=ids.length?await ctx.supabase.from("worship_substitution_requests")
    .select("id,assignment_id,proposed_membership_id,status,created_at").in("assignment_id",ids).order("created_at",{ascending:false}):empty;
  const latest=new Map<string,(NonNullable<typeof requests.data>)[number]>();
  for(const item of requests.data??[]) if(!latest.has(item.assignment_id)) latest.set(item.assignment_id,item);
  const response=(voice:typeof voices[number])=>{
    const a=voice.worship_assignment_responses;
    return (Array.isArray(a)?a[0]:a)?.response_status;
  };
  const declined=(voice:typeof voices[number])=>response(voice)==="declined"||unavailable.has(voice.membership_id);
  const confirmed=voices.filter(a=>!declined(a)&&(response(a)==="confirmed"||latest.get(a.id)?.status==="approved")).length;
  const canInvite=published&&!past&&["planned","confirmed"].includes(selected?.status??"")&&!requests.error&&!assignments.error&&!blocks.error;
  const vacant=canInvite?voices.filter(a=>declined(a)&&!["requested","accepted"].includes(latest.get(a.id)?.status??"")):[];
  const suggestions=new Map(await Promise.all(vacant.map(async a=>{
    const x=await ctx.supabase.rpc("worship_management_candidates",{p_assignment_id:a.id});
    return [a.id,{data:(x.data??[]) as Candidate[],error:!!x.error}] as const;
  })));

  return <AppShell title="Painel de gestão" active="/worship" variant="worship-leader" email={ctx.email} currentWorshipView="manager" showRoleSwitcher isGeneralAdmin>
    <div className={styles.page}>
      <section className={styles.hero}>
        <div><p className={styles.kicker}>REVIVER · LOUVOR · EXCLUSIVO DO ADM GERAL</p><h2>Gerenciar escala</h2><p>Disponibilidade, substituições e presença no mesmo lugar.</p></div>
        <div className="button-row"><Link className="button primary" href="/worship/annual-calendar">Calendário anual</Link><Link className="button" href="/worship">Voltar ao Louvor</Link></div>
      </section>
      {qs.message&&<p className="notice" role="status">{qs.message}</p>}
      {(pastError||futureError||roster.error||blocks.error||assignments.error||preregistered.error||requests.error||vocalGroup.error||bandGroup.error)&&
        <p className="notice warn" role="status">Não foi possível carregar todos os dados. Atualize antes de tomar uma decisão.</p>}
      {scheduleList.length>0&&<form className={"card "+styles.selector} method="get">
        <div className="field"><label htmlFor="management-service">Escolher culto</label><select name="schedule" id="management-service" defaultValue={selected?.id}>
          {scheduleList.map(s=><option key={s.id} value={s.id}>{formatWorshipDateTime(s.starts_at)} · {s.title}{s.group_code?" · Grupo "+s.group_code:""}{s.publication_state!=="published"?" · Rascunho":""}</option>)}
        </select></div><button className="button primary">Ver culto</button>
      </form>}
      {selected&&<section className="card" aria-labelledby="schedule-overview-title">
        <p className="eyebrow">COMPOSIÇÃO DO CULTO</p>
        <h3 id="schedule-overview-title">Panorama da escala</h3>
        <p className="muted">{formatWorshipDateTime(selected.starts_at)} · {selected.title} · {published?"Publicada":selected.publication_state==="approved"?"Aprovada":"Rascunho"}</p>
        {assignments.error||preregistered.error||roster.error?<p className="notice warn">Não foi possível carregar a composição completa. Atualize antes de conferir os lugares.</p>:
          <div className={styles.overviewGrid}>
            <article className={styles.overviewCard} aria-label="Grupo vocal">
              <p className="eyebrow">GRUPO VOCAL · {overviewVoices.length}/4</p>
              <h4>{vocalGroup.data?.name??(selected.group_code?"Grupo "+selected.group_code:"Sem grupo vocal")}</h4>
              <ul className={styles.overviewList}>
                {overviewVoices.map(a=><li key={a.key}><span>{roleNames[a.role]??a.role}</span><strong>{a.name}{a.pending&&<small>Conta por ativar</small>}</strong></li>)}
                {Array.from({length:Math.max(0,4-overviewVoices.length)},(_,i)=><li key={"open-"+i}><span>Vocal</span><strong>Em aberto</strong></li>)}
              </ul>
            </article>
            <article className={styles.overviewCard} aria-label="Banda">
              <p className="eyebrow">BANDA · {slots.filter(s=>s.names.length>0).length}/5 INSTRUMENTOS</p>
              <h4>{bandGroup.data?.name??(selected.instrumental_group_id?"Banda vinculada":"Sem banda vinculada")}</h4>
              <ul className={styles.overviewList}>
                {slots.map(s=><li key={s.role}><span>{instrumentNames[s.role]}</span><div>{s.names.length?s.names.map(a=><strong key={a.key}>{a.name}{a.pending&&<small>Conta por ativar</small>}</strong>):<strong>Em aberto</strong>}</div></li>)}
              </ul>
            </article>
          </div>}
      </section>}
      <section className="card">
        <p className="eyebrow">DISPONIBILIDADE DA EQUIPE</p>
        <h3>{selected?"Indisponibilidades na data":"Próximas indisponibilidades"}</h3>
        <p className="muted small">Sem registro não significa presença confirmada. Os motivos pessoais não aparecem aqui.</p>
        {blocks.error?<p className="muted">Dados temporariamente indisponíveis.</p>:!(blocks.data??[]).length?<p className="muted">Nenhum bloqueio registrado.</p>:
          <ul className={styles.blocks}>{(blocks.data??[]).map((u,i)=><li key={u.membership_id+u.starts_on+i}>
            <strong>{names.get(u.membership_id)??"Integrante"}</strong>{!selected&&<span>{u.starts_on.split("-").reverse().join("/")}{u.ends_on!==u.starts_on?" a "+u.ends_on.split("-").reverse().join("/"):""}</span>}
          </li>)}</ul>}
      </section>
      {!selected?<section className="card"><h3>Nenhum culto para exibir</h3><p className="muted">Assim que uma escala for criada, ela poderá ser acompanhada aqui.</p><Link className="button" href="/worship/schedules/new">Preparar escala</Link></section>:<>
      <section className="card">
        <p className="eyebrow">1 · CONFIRMAÇÕES</p><h3>{selected.title}</h3>
        <p className="muted">{formatWorshipDateTime(selected.starts_at)}{selected.group_code?" · Grupo "+selected.group_code:""} · {published?"Publicada":"Rascunho"}</p>
        <p><strong>{confirmed} de {total} vozes confirmadas</strong> · Meta: quatro vozes</p>
        {total>4&&<p className="notice warn">Há mais de quatro vozes registradas. Revise a composição antes de fechar a escala.</p>}
        <div className="list">{voices.map(a=>{
          const request=latest.get(a.id);
          const isOpen=declined(a);
          const pending=["requested","accepted"].includes(request?.status??"");
          const status=pending?"Aguardando substituto":isOpen?"Vaga em aberto":request?.status==="approved"?"Substituição confirmada":response(a)==="confirmed"?"Confirmado":"Aguardando resposta";
          return <div key={a.id} className={styles.row}><div><strong>{names.get(a.membership_id)??"Integrante"}</strong><p className="muted small">{roleNames[a.role]??a.role}</p></div><span className={"pill "+(isOpen?"gold":status.includes("confirmad")?"ok":"")}>{status}</span></div>;
        })}
        {pendingVoice.map(a=><div key={a.person_id+a.role} className={styles.row}>
          <div><strong>{(Array.isArray(a.ministry_people)?a.ministry_people[0]:a.ministry_people)?.full_name??"Integrante"}</strong><p className="muted small">{roleNames[a.role]??a.role}</p></div><span className="pill gold">Conta por ativar</span>
        </div>)}
        {Array.from({length:Math.max(0,4-total)},(_,i)=><div className={styles.row} key={"vacancy-"+i}><strong>Vaga sem titular</strong><span className="pill gold">Em aberto</span></div>)}</div>
        <Link className="button" href={"/worship/schedules/new?"+new URLSearchParams({schedule:selected.id,step:"participants"})}>Editar composição da escala</Link>
      </section>
      <section className="card">
        <p className="eyebrow">2 · SUBSTITUIÇÕES</p><h3>Convidar um substituto</h3>
        <p className="muted small">Primeiro o próprio grupo, depois os backups da mesma função. Quem está há 28 dias ou mais sem cantar ganha prioridade entre as pessoas elegíveis do mesmo grupo de opções.</p>
        {!published?<p className="muted">Os convites ficam disponíveis depois de publicar a escala.</p>:past?<p className="muted">Este culto já começou. Não é possível enviar novos convites.</p>:vacant.length===0?
          <p className="muted">Não há ausência com vaga aberta para novo convite. Vagas sem titular são preenchidas em “Editar composição da escala”.</p>:
          vacant.map(a=>{
            const options=suggestions.get(a.id);
            return <form className={styles.invite} action={inviteManagementBackup} key={a.id}>
              <input type="hidden" name="scheduleId" value={selected.id}/><input type="hidden" name="assignmentId" value={a.id}/>
              <div className="field"><label htmlFor={"management-backup-"+a.id}>{roleNames[a.role]??a.role} · no lugar de {names.get(a.membership_id)??"integrante"}</label>
              {options?.error?<p className="notice warn">Não foi possível localizar substitutos.</p>:!(options?.data.length)?<p className="muted">Nenhum substituto elegível com conta ativa e sem bloqueio conhecido.</p>:
                <select id={"management-backup-"+a.id} name="backupId" defaultValue="" required>
                  <option value="" disabled>Escolher quem convidar</option>
                  {options.data.map(b=>{
                    const days=b.last_sang?Math.floor((now.getTime()-new Date(b.last_sang).getTime())/86400000):null;
                    return <option key={b.membership_id} value={b.membership_id}>{b.display_name} · {b.source==="same_group"?"Mesmo grupo":"Backup "+(b.group_code??"")} · {days===null?"Sem histórico registrado":days+" dias sem cantar"+(days>=28?" · prioridade":"")}</option>;
                  })}
                </select>}</div>
              {!!options?.data.length&&<SubmitButton className="button primary" pendingText="A convidar…">Convidar no Portal</SubmitButton>}
            </form>;
          })}
        <p className="muted small">O convite aparece em “Trocas” para o substituto. A escala só muda depois do aceite. Não envia WhatsApp nem e-mail.</p>
      </section>
      <section className="card">
        <p className="eyebrow">3 · PRESENÇA REAL</p><h3>Quem cantou?</h3>
        {!past||!published?<p className="muted">Disponível a partir do início do culto publicado. Confirmar presença antes do culto não conta como ter cantado.</p>:
          <div className="list">{voices.map(a=><form key={a.id} className={styles.row} action={recordManagementPresence}>
            <input type="hidden" name="scheduleId" value={selected.id}/><input type="hidden" name="assignmentId" value={a.id}/>
            <input type="hidden" name="present" value={a.attendance_status==="completed"?"no":"yes"}/>
            <div><strong>{names.get(a.membership_id)??"Integrante"}</strong><p className="muted small">{a.attendance_status==="completed"?"Cantou":"Sem presença registrada"}</p></div>
            <SubmitButton className="button" pendingText="A guardar…">{a.attendance_status==="completed"?"Desfazer presença":"Marcar que cantou"}</SubmitButton>
          </form>)}</div>}
        <p className="muted small">Esse registro é o que conta para a prioridade de quem está há mais tempo sem cantar.</p>
      </section></>}
    </div>
  </AppShell>;
}
