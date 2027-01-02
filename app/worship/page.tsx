import {groupMemberBackups} from "@/lib/worship-member-backups";
import {worshipRoleLabel} from "@/lib/worship-roles";
import {canReviewWorshipAvailability} from "@/lib/worship-availability-access";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { SubmitButton } from "@/components/submit-button";
import { getAccessContext } from "@/lib/auth";
import { formatWorshipDateTime, worshipDateKey, worshipResponseStatus, worshipSongResources } from "@/lib/worship-schedule";
import {
  acceptWorshipInvite, createWorshipUnavailability, deleteWorshipUnavailability,
  requestWorshipAccess, respondToWorshipAssignment
} from "./actions";


function roleLabel(value:string|null|undefined){
  return worshipRoleLabel(value,"Função não definida");
}

function scheduleDateParts(value:string){
  const date=new Date(value);
  const parts=new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",day:"2-digit",month:"short",weekday:"short"}).formatToParts(date);
  const get=(type:string)=>parts.find(part=>part.type===type)?.value??"";
  return {day:get("day"),month:get("month").replace(".","").toUpperCase(),weekday:get("weekday")};
}

export default async function WorshipPage({searchParams}:{searchParams:Promise<{message?:string;view?:string}>}){
  const qs=await searchParams;
  const ctx=await getAccessContext();
  // Verified preregistered members join their assigned group automatically on first visit.
  // The RPC only acts on an exact, confirmed email from the administration's roster.
  const {error:onboardingError}=await ctx.supabase.rpc("join_preregistered_worship");
  const {data:network}=await ctx.supabase.from("networks").select("id").eq("slug","worship").single();
  const {data:membership}=network
    ?await ctx.supabase.from("network_memberships").select("id,role,status,requested_at,approved_at").eq("user_id",ctx.userId).eq("network_id",network.id).maybeSingle()
    :{data:null as any};

  const canRead=ctx.isAdmin||membership?.status==="active";
  const canLead=ctx.isAdmin||(membership?.status==="active"&&membership?.role==="leader");

  if(!canRead){
    return <AppShell title="Gestão do Louvor" active="/worship" email={ctx.email} variant="worship-leader">
      {qs.message&&<div className="notice" style={{marginBottom:16}}>{qs.message}</div>}
      {onboardingError&&<div className="notice warn" role="status">Não foi possível concluir o vínculo automático. Contacta a gestão do Louvor para ativar o teu acesso.</div>}
      <section className="hero-card">
        <p className="eyebrow">ACESSO INTERNO</p><h2>Recursos do Ministério de Louvor</h2>
        <p>Escalas, ensaios, repertório, formação e documentos são reservados a membros aprovados.</p>
        {!ctx.profile?.email_verified_at&&<p className="notice warn">O email precisa de verificação administrativa para ativar o acesso ao ministério.</p>}
        {membership?.status==="pending"
          ?<span className="pill gold">Pedido em análise</span>
          :membership?.status==="invited"
            ?<form action={acceptWorshipInvite}><button className="button primary">Aceitar convite</button></form>
            :<form action={requestWorshipAccess}><button className="button primary">Pedir acesso</button></form>}
      </section>
    </AppShell>;
  }

  if (qs.view === "all") {
    type PublishedSchedule = {
      id: string; title: string; starts_at: string; call_time: string|null;
      group_code: string|null; location: string|null;
      participants: {name: string; role: string|null}[];
    };
    const {data,error}=await ctx.supabase.rpc("worship_published_schedule_overview");
    const published=(data??[]) as PublishedSchedule[];
    return <AppShell title="Todas as escalas" active="/worship" email={ctx.email} variant="worship-member" isGeneralAdmin={ctx.isAdmin} showRoleSwitcher={canLead} currentWorshipView="member">
      <section className="hero-card">
        <p className="eyebrow">MINISTÉRIO DE LOUVOR</p>
        <h2>Todas as próximas escalas</h2>
        <p>Consulta todos os cultos publicados, incluindo aqueles em que não vais servir. As presenças e trocas continuam disponíveis apenas nas tuas escalas.</p>
        <div className="button-row" style={{marginTop:18}}>
          <Link className="button" href="/worship?view=mine">Minhas escalas</Link>
          {canLead&&<Link className="button" href="/worship">Voltar à gestão</Link>}
        </div>
      </section>
      <div className="worship-tabs"><Link href="/worship?view=mine">Minhas escalas</Link><Link href="/worship?view=all" aria-current="page">Todas as escalas</Link><Link href="/worship/repertoire?view=mine">Repertório</Link><Link href="/worship/substitutions?view=mine">Trocas</Link></div>
      {error?<p className="notice warn" role="status">Não foi possível carregar as escalas. Tenta novamente.</p>:
      <section aria-label="Escalas publicadas" style={{marginTop:18}}>
        <div className="section-title"><h2>Próximos cultos</h2><span className="muted small">{published.length} publicados</span></div>
        <div className="list">{published.length===0?<div className="empty">Ainda não existem escalas futuras publicadas.</div>:published.map(schedule=>
          <article className="card worship-service-card" key={schedule.id}>
            <div className="list-row" style={{padding:0,border:0,background:"transparent"}}>
              <div className="worship-service-date" aria-label={formatWorshipDateTime(schedule.starts_at)}>
                <span>{scheduleDateParts(schedule.starts_at).weekday.toUpperCase()}</span>
                <strong>{scheduleDateParts(schedule.starts_at).day}</strong>
                <small>{scheduleDateParts(schedule.starts_at).month}</small>
              </div>
              <div className="worship-service-details">
                <div className="button-row">{schedule.group_code&&<span className="pill gold">Grupo {schedule.group_code}</span>}<span className="pill ok">Publicada</span></div>
                <h3>{schedule.title}</h3>
                <p className="muted small">{formatWorshipDateTime(schedule.starts_at)}{schedule.call_time?" · chegada "+formatWorshipDateTime(schedule.call_time):""}{schedule.location?" · "+schedule.location:""}</p>
              </div>
            </div>
            <details style={{marginTop:14}}>
              <summary style={{cursor:"pointer"}}><strong>Ver equipa e funções ({schedule.participants.length})</strong></summary>
              <div className="list" style={{marginTop:10}}>
                {schedule.participants.length===0?<p className="muted small">Equipa ainda não indicada.</p>:schedule.participants.map((person,index)=><div className="list-row" key={person.name+"-"+person.role+"-"+index}><strong>{person.name}</strong><span className="muted small">{roleLabel(person.role)}</span></div>)}
              </div>
            </details>
          </article>)}</div>
      </section>}
    </AppShell>;
  }

  const memberView = !canLead || qs.view === "mine";
  const memberId = membership?.id;
  const canReviewAvailability = !memberView && await canReviewWorshipAvailability(ctx);
  const now = new Date();
  const scheduleFields = "id,title,starts_at,call_time,group_code,notes,location,publication_state";
  const scheduleQuery = memberView
    ? memberId
      ? ctx.supabase.from("worship_schedules")
        .select(`${scheduleFields},worship_schedule_members!inner(membership_id)` as const)
        .eq("worship_schedule_members.membership_id", memberId)
        .eq("publication_state", "published")
      : null
    : ctx.supabase.from("worship_schedules").select(scheduleFields);
  const { data: schedules, error: scheduleError } = scheduleQuery
    ? await scheduleQuery.gte("starts_at", now.toISOString()).in("status", ["planned", "confirmed"])
      .order("starts_at").limit(100)
    : { data: [], error: null };
  const upcomingSchedules = schedules ?? [];
  const scheduleIds = upcomingSchedules.map(schedule => schedule.id);
  const emptyList = { data: [], error: null };
  const assignmentQuery = memberView||canReviewAvailability
    ? ctx.supabase.from("worship_schedule_members").select("id,schedule_id,membership_id,role,worship_assignment_responses(response_status,note)")
    : ctx.supabase.from("worship_schedule_members").select("id,schedule_id,membership_id,role");
  const [{ data: assignments, error: assignmentError }, { data: scheduleSongs, error: songError }] = scheduleIds.length
    ? await Promise.all([
      (memberView ? assignmentQuery.eq("membership_id", memberId) : assignmentQuery)
        .in("schedule_id", scheduleIds).order("created_at"),
      ctx.supabase.from("worship_schedule_songs")
        .select("id,schedule_id,key_override,worship_songs(title,artist,recommended_key,default_key,chord_url,lyrics_url,youtube_url,spotify_url,apple_music_url,deezer_url)")
        .in("schedule_id", scheduleIds).order("position"),
    ])
    : [emptyList, emptyList];

  const [{data:plannedParticipants,error:plannedError},{data:managerDirectory,error:directoryError},{data:teamAvailability,error:teamAvailabilityError}]=await Promise.all([
      !memberView&&scheduleIds.length ? ctx.supabase.from("worship_schedule_pending_people").select("schedule_id,person_id,ministry_people!inner(full_name)").in("schedule_id",scheduleIds) : emptyList,
      !memberView&&(scheduleIds.length||canReviewAvailability) ? ctx.supabase.rpc("worship_member_directory") : emptyList,
      canReviewAvailability ? ctx.supabase.from("worship_member_unavailability").select("id,membership_id,starts_on,ends_on")
        .gte("ends_on",worshipDateKey(now)).order("starts_on").limit(100) : emptyList,
    ]);
  const linkedNames=new Map<string,string>((managerDirectory??[]).map((person:{membership_id:string;display_name?:string;email?:string})=>
    [person.membership_id,person.display_name||person.email||"Integrante"]));

  const responseByAssignment = new Map((assignments ?? []).map(assignment => {
    const response = (assignment as {worship_assignment_responses?: {response_status?:string;note?:string|null}|{response_status?:string;note?:string|null}[]}).worship_assignment_responses;
    return [assignment.id, Array.isArray(response) ? response[0] : response];
  }));
  const scheduleDataError = scheduleError || assignmentError || songError || plannedError || directoryError;

  if (memberView) {
    const [{ data: rehearsals }, { data: unavailability }, { data: myBackups, error: myBackupsError }] = await Promise.all([
      scheduleIds.length
        ? ctx.supabase.from("worship_rehearsals").select("schedule_id,starts_at,location")
          .in("schedule_id", scheduleIds).order("starts_at")
        : emptyList,
      memberId
        ? ctx.supabase.from("worship_member_unavailability").select("id,starts_on,ends_on,reason")
          .eq("membership_id", memberId).gte("ends_on", worshipDateKey(now)).order("starts_on")
        : emptyList,
      memberId ? ctx.supabase.rpc("my_worship_backups") : emptyList,
    ]);
    const memberSchedules = upcomingSchedules;
    const myUnavailability = unavailability ?? [];
    return <AppShell title="Meu Louvor" active="/worship" email={ctx.email} variant="worship-member" isGeneralAdmin={ctx.isAdmin} showRoleSwitcher={canLead} currentWorshipView="member">
      {qs.message&&<div className="notice" role="status" style={{marginBottom:16}}>{qs.message}</div>}
      {scheduleDataError&&<p className="notice warn" role="status">Não foi possível carregar todos os dados das escalas. Tenta novamente.</p>}
      <div className="member-readonly">
        {canLead&&<div className="button-row" style={{marginBottom:16}}><Link className="button" href="/worship">← Voltar à gestão</Link></div>}
        <section className="hero-card">
          <p className="eyebrow">MINHAS ESCALAS</p>
          <h2>Onde vais servir.</h2>
          <p className="readonly-note">Consulta a tua escala, confirma a presença ou pede uma troca. A liderança organiza os cultos.</p>
          <div className="button-row" style={{marginTop:18}}>
            <a className="button primary" href="#my-schedules">Ver minhas escalas</a>
            <Link className="button primary" href="/worship?view=all">Todas as escalas</Link>
            <a className="button" href="/worship/substitutions?view=mine">Pedir ou aceitar troca</a>
            <a className="button" href="/worship/repertoire?view=mine">Ver repertório</a>
          </div>
        </section>

        <div className="worship-tabs"><a href="#my-schedules" aria-current="page">Minhas escalas</a><Link href="/worship?view=all">Todas as escalas</Link><Link href="/worship/repertoire?view=mine">Repertório</Link><Link href="/worship/substitutions?view=mine">Trocas</Link></div>
        <section id="my-backups" className="card" style={{marginTop:16}}>
          <h2>Os meus backups</h2>
          <p className="muted small">Se não puderes servir, contacta diretamente os teus backups pela ordem de prioridade. Em Trocas, seleciona um backup e regista o pedido com a opção de abrir o WhatsApp. Depois toca em Enviar e aguarda a aceitação no Portal. O envio automático continua desativado.</p>
          <Link className="muted small" href="/worship/share">Autorizar WhatsApp direto e definir contacto</Link>
          {myBackupsError?<p className="notice warn" role="status">Não foi possível carregar os teus backups.</p>:
            !(myBackups??[]).length?<p className="muted">A gestão ainda não atribuiu backups às tuas funções.</p>:
            <div className="list">{groupMemberBackups(myBackups??[]).map(backup=>{
              const samePriority=backup.functions.every(entry=>entry.priority===backup.functions[0]?.priority);
              const functions=backup.functions.map(entry=>roleLabel(entry.role)).join(" / ");
              return <div className="list-row" key={backup.key}>
                <div>
                  <strong>{backup.name}</strong>
                  {samePriority
                    ? <p className="muted small">{functions} · Grupo {backup.group} · {backup.functions[0]?.priority}.ª prioridade</p>
                    : <><p className="muted small">Grupo {backup.group}</p>{backup.functions.map(entry=>
                      <p className="muted small" key={entry.role}>{roleLabel(entry.role)} · {entry.priority}.ª prioridade</p>)}</>}
                </div>
                {!backup.ready&&<span className="pill gold">Conta por ativar</span>}
              </div>;
            })}</div>}
        </section>
        <div id="my-schedules" className="section-title"><div><p className="eyebrow">ESCALAS</p><h2>Minhas próximas participações</h2></div><span className="muted small">Definidas pela gestão do Louvor</span></div>
        <div className="list">{memberSchedules.length===0?<div className="empty">Não tens nenhuma escala futura atribuída.</div>:memberSchedules.map(schedule=>{
          const myRoles = (assignments ?? []).filter(assignment => assignment.schedule_id === schedule.id);
          const setlist = (scheduleSongs ?? []).filter(item => item.schedule_id === schedule.id);
          const rehearsal = (rehearsals ?? []).find(item => item.schedule_id === schedule.id);
          return <article className="card" id={"schedule-"+schedule.id} key={schedule.id}>
            <div className="list-row" style={{padding:0,border:0,background:"transparent"}}>
              <div className="worship-service-date" aria-label={formatWorshipDateTime(schedule.starts_at)}>
                <span>{scheduleDateParts(schedule.starts_at).weekday.toUpperCase()}</span>
                <strong>{scheduleDateParts(schedule.starts_at).day}</strong>
                <small>{scheduleDateParts(schedule.starts_at).month}</small>
              </div>
              <div className="worship-service-details">
                {schedule.group_code&&<span className="pill gold">Grupo {schedule.group_code}</span>}
                <h3 style={{fontSize:19,margin:"10px 0 5px"}}>{schedule.title}</h3>
                <div className="muted small">{formatWorshipDateTime(schedule.starts_at)}{schedule.call_time?" · chegada "+formatWorshipDateTime(schedule.call_time):""}{schedule.location?" · "+schedule.location:""}</div>
              </div>
              {schedule.publication_state==="published"&&<a className="button" href={"/worship/calendar?schedule="+encodeURIComponent(schedule.id)}>Adicionar ao calendário</a>}
            </div>
            {schedule.notes&&<p className="muted" style={{marginTop:14}}>{schedule.notes}</p>}
            {rehearsal&&<div className="notice" style={{marginTop:14}}>Ensaio: {formatWorshipDateTime(rehearsal.starts_at)}{rehearsal.location?" · "+rehearsal.location:""}</div>}
            {myRoles.map(assignment => {
              const response = responseByAssignment.get(assignment.id);
              const status = worshipResponseStatus(response?.response_status);
              return <div className="card" key={assignment.id} style={{marginTop:14}}>
                <div className="button-row">
                  <strong>{roleLabel(assignment.role)}</strong>
                  <span className={status==="confirmed"?"pill ok":"pill gold"}>
                    {status==="confirmed"?"Presença confirmada":status==="declined"?"Indisponível":"Resposta pendente"}
                  </span>
                </div>
                <div className="button-row">
                  <form action={respondToWorshipAssignment}>
                    <input type="hidden" name="assignmentId" value={assignment.id}/>
                    <input type="hidden" name="responseStatus" value="confirmed"/>
                    <SubmitButton className="button primary" pendingText="A confirmar…">Confirmar presença</SubmitButton>
                  </form>
                  <form action={respondToWorshipAssignment} className="button-row">
                    <input type="hidden" name="assignmentId" value={assignment.id}/>
                    <input type="hidden" name="responseStatus" value="declined"/>
                    <input name="note" className="inline-input" aria-label="Motivo da indisponibilidade (opcional)" placeholder="Motivo opcional"/>
                    <SubmitButton className="button danger" pendingText="A registar…">Não posso servir</SubmitButton>
                  </form>
                  <a className="button" href={"/worship/substitutions?view=mine&schedule="+schedule.id+"#request-change"}>Procurar substituto</a>
                </div>
                {response?.note&&<p className="muted small" style={{marginTop:10}}>Motivo indicado: {response.note}</p>}
              </div>;
            })}
            <p className="muted small">Alterações à escala não atualizam automaticamente o evento importado no calendário.</p>
            <div className="card" style={{marginTop:14}}>
              <p className="eyebrow">REPERTÓRIO DESTA ESCALA</p>
              <ol>{setlist.length===0?<li className="muted">{songError?"Repertório temporariamente indisponível.":"A gestão ainda não publicou músicas para esta escala."}</li>:setlist.map(item=>{
                const song = Array.isArray(item.worship_songs) ? item.worship_songs[0] : item.worship_songs;
                const referenceKey = song?.recommended_key || song?.default_key;
                const selectedKey = item.key_override || referenceKey;
                const links = worshipSongResources(song);
                return <li key={item.id} style={{marginBottom:12}}>
                  <strong>{song?.title??"Música"}</strong>{song?.artist&&<span className="muted"> · {song.artist}</span>}
                  <div className="muted small">{referenceKey&&<span>Tom de referência {referenceKey}</span>}{referenceKey&&selectedKey&&" · "}{selectedKey&&<span>Tom neste culto {selectedKey}</span>}</div>
                  {links.length>0&&<div className="button-row" style={{marginTop:6}}>{links.map(({label,href})=>
                    <a className="button" key={label} href={href} target="_blank" rel="noreferrer" aria-label={label+" de "+(song?.title??"música")}>{label}</a>
                  )}</div>}
                </li>;
              })}</ol>
            </div>
          </article>;
        })}</div>

        <details className="card" style={{marginTop:24}}>
          <summary style={{cursor:"pointer",padding:"6px 0"}}><strong>Indisponibilidades futuras</strong> <span className="muted small">— opcional, para ajudar a liderança a planear</span></summary>
        <div id="my-availability" className="section-title"><div><p className="eyebrow">DISPONIBILIDADE</p><h2>Quando não posso servir</h2></div><span className="muted small">Só o Adm Geral vê as indisponibilidades da equipa.</span></div>
        <div className="grid grid-2">
          <form action={createWorshipUnavailability} className="card form-grid">
            <div className="grid grid-2">
              <div className="field"><label>Primeiro dia</label><input name="startsOn" type="date" required/></div>
              <div className="field"><label>Último dia</label><input name="endsOn" type="date" required/></div>
            </div>
            <div className="field"><label>Motivo opcional</label><input name="reason" placeholder="Viagem, trabalho, compromisso..."/></div>
            <button className="button">Registar indisponibilidade</button>
          </form>
          <div className="card">
            <p className="eyebrow">PRÓXIMOS PERÍODOS</p>
            <div className="list">{myUnavailability.length===0?<div className="empty">Nenhuma indisponibilidade futura registada.</div>:myUnavailability.map((u:any)=><div className="list-row" key={u.id}>
              <div><strong>{new Date(u.starts_on+"T00:00:00").toLocaleDateString("pt-PT")} → {new Date(u.ends_on+"T00:00:00").toLocaleDateString("pt-PT")}</strong>{u.reason&&<div className="muted small">{u.reason}</div>}</div>
              <form action={deleteWorshipUnavailability}><input type="hidden" name="unavailabilityId" value={u.id}/><button className="button danger">Remover</button></form>
            </div>)}</div>
          </div>
        </div>


        </details>
      </div>
    </AppShell>;
  }

  return <AppShell title="Gestão do Louvor" active="/worship" email={ctx.email} variant="worship-leader" isGeneralAdmin={ctx.isAdmin} showRoleSwitcher={canLead} currentWorshipView="manager">
    {qs.message&&<div className="notice" role="status" style={{marginBottom:16}}>{qs.message}</div>}
    {scheduleDataError&&<p className="notice warn" role="status">Não foi possível carregar todos os dados das escalas. Tenta novamente.</p>}
    <section className="hero-card">
      <p className="eyebrow">ORGANIZAÇÃO DA EQUIPA</p>
      <h2>Escalas do ministério, num só lugar.</h2>
      <p>Crie uma escala, escolha a equipa e as músicas, publique e acompanhe as respostas.</p>
      <div className="button-row" style={{marginTop:18}}>
        <a className="button primary" href="/worship/schedules/new">+ Nova escala</a>
        <Link className="button" href="/worship/rotacao/lote">Criar escalas em lote</Link>
        <a className="button" href="/worship/repertoire">Gerir músicas</a>
        <a className="button" href="/worship/team">Equipa e grupos</a>
        <a className="button" href="/worship/substitutions">Trocas</a>
        {canReviewAvailability&&<Link className="button primary" href="/worship/management">Painel de gestão</Link>}
        {canReviewAvailability&&<a className="button" href="#team-availability">Ver disponibilidade</a>}
      </div>
    </section>
    <div className="worship-tabs" aria-label="Atalhos do ministério"><Link href="/worship" aria-current="page">Próximas escalas</Link><Link href="/worship?view=all">Todas as escalas</Link><Link href="/worship/annual-calendar">Calendário anual</Link><Link href="/worship/rotacao">Rotação de grupos</Link><Link href="/worship/team">Integrantes</Link><Link href="/worship/repertoire">Músicas</Link></div>
    {canReviewAvailability&&<section id="team-availability" className="card" style={{marginTop:18}}>
      <p className="eyebrow">EXCLUSIVO · ADM GERAL</p>
      <h2>Disponibilidade da equipa</h2>
      <p className="muted small">Períodos sinalizados pelos integrantes. Datas sem registo não significam disponibilidade confirmada.</p>
      {teamAvailabilityError||directoryError?<p className="notice warn" role="status">Não foi possível carregar a disponibilidade da equipa.</p>
        :!(teamAvailability??[]).length?<p className="muted">Nenhuma indisponibilidade futura registada.</p>
        :<div className="list">{(teamAvailability??[]).map(u=><div className="list-row" key={u.id}>
          <div><strong>{linkedNames.get(u.membership_id)??"Integrante"}</strong>
            <p className="muted small">{u.starts_on.split("-").reverse().join("/")}{u.ends_on!==u.starts_on?" a "+u.ends_on.split("-").reverse().join("/"):""}</p></div>
          <span className="pill gold">Indisponível</span>
        </div>)}</div>}
    </section>}
    <section aria-labelledby="leader-schedules-heading" style={{marginTop:18}}>
      <div className="section-title"><div><p className="eyebrow">ESCALAS</p><h2 id="leader-schedules-heading">Próximos cultos</h2></div><span className="muted small">{upcomingSchedules.length} agendado{upcomingSchedules.length===1?"":"s"}</span></div>
      <div className="list">
        {upcomingSchedules.length===0?<div className="card"><p>Ainda não existem escalas futuras.</p><Link className="button primary" href="/worship/schedules/new">Criar a primeira escala</Link></div>
          :upcomingSchedules.map(schedule=>{
          const team=(assignments??[]).filter(assignment=>assignment.schedule_id===schedule.id);
          const plannedTeam=(plannedParticipants??[]).filter(person=>person.schedule_id===schedule.id);
          const names=new Map<string,string>();
          for(const participant of team) names.set(participant.membership_id,linkedNames.get(participant.membership_id)??"Integrante");
          for(const participant of plannedTeam){
            const person=Array.isArray(participant.ministry_people)?participant.ministry_people[0]:participant.ministry_people;
            names.set(participant.person_id,person?.full_name??"Integrante");
          }
          const counts = { confirmed: 0, declined: 0, pending: 0 };
          for (const assignment of team) {
            counts[worshipResponseStatus(responseByAssignment.get(assignment.id)?.response_status)]++;
          }
          const musicCount=(scheduleSongs??[]).filter(song=>song.schedule_id===schedule.id).length;
          return <article className="card worship-service-card" key={schedule.id}>
            <div className="list-row" style={{padding:0,border:0,background:"transparent"}}>
              <div className="worship-service-date" aria-label={formatWorshipDateTime(schedule.starts_at)}>
                <span>{scheduleDateParts(schedule.starts_at).weekday.toUpperCase()}</span>
                <strong>{scheduleDateParts(schedule.starts_at).day}</strong>
                <small>{scheduleDateParts(schedule.starts_at).month}</small>
              </div>
              <div className="worship-service-details">
                <div className="button-row"><span className="pill gold">Grupo {schedule.group_code??"—"}</span><span className={schedule.publication_state==="published"?"pill ok":"pill"}>{schedule.publication_state==="published"?"Publicada":"Por publicar"}</span></div>
                <h3>{schedule.title}</h3>
                <p className="muted small">{formatWorshipDateTime(schedule.starts_at)} · {names.size} {names.size===1?"integrante":"integrantes"} · {musicCount} músicas</p>
                {names.size>0&&<p className="muted small">{[...names.values()].sort((a,b)=>a.localeCompare(b,"pt-PT")).join(" · ")}</p>}
                {plannedTeam.length>0&&<p className="muted small">{new Set(plannedTeam.map(person=>person.person_id)).size} com conta por ativar</p>}
                {canReviewAvailability&&schedule.publication_state==="published"&&team.length>0&&<div className="worship-service-progress" aria-label="Respostas da equipa">
                  <span>✓ {counts.confirmed} confirmadas</span>
                  <span>◷ {counts.pending} pendentes</span>
                  {counts.declined>0&&<span>! {counts.declined} indisponíveis</span>}
                </div>}
              </div>
              <div className="button-row">
                <a className="button primary" href={"/worship/schedules/new?schedule="+schedule.id+"&step=participants"}>Gerir escala</a>
                {schedule.publication_state==="published"&&<a className="button" href={"/worship/share?schedule="+schedule.id}>Comunicar</a>}
              </div>
            </div>
          </article>;
        })}
      </div>
    </section>
    <section className="card" style={{marginTop:24}}>
      <h2>Equipa e grupos</h2>
      <p className="muted">Adiciona integrantes, organiza os grupos A–D, define funções e associa backups numa única página.</p>
      <div className="button-row">
        <Link className="button primary" href="/worship/team">Gerir equipa e backups</Link>
        <Link className="button" href="/worship?view=mine">Ver como integrante</Link>
      </div>
    </section>
  </AppShell>;
}
