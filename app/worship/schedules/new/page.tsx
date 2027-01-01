import {worshipRoles as roles,worshipRoleLabel as roleLabel,vocalRole} from "@/lib/worship-roles";
import Link from "next/link";
import {AppShell} from "@/components/app-shell";
import {SubmitButton} from "@/components/submit-button";
import {getAccessContext} from "@/lib/auth";
import {getWhatsAppConfigStatus} from "@/lib/whatsapp";
import {formatWorshipDateTime,worshipDateKey,worshipResponseStatus} from "@/lib/worship-schedule";
import {createScheduleAndContinue,fillScheduleGroup,removePendingParticipant} from "./actions";
import {listVocalGroups} from "@/lib/worship-groups";
import {WorshipGroupSelection} from "./group-selection";
import {
  assignWorshipMember,
  removeWorshipAssignment,
  removeSongFromWorshipSchedule,
  updateWorshipPublication
} from "../../actions";
import {ScheduleSongPicker} from "../../schedule-song-picker";
import {canReviewWorshipAvailability} from "@/lib/worship-availability-access";
import {autoFillBand} from "../../band-rotation/actions";
import {sendScheduleWhatsApp} from "../../share/actions";



function tabHref(schedule:string|undefined,step:string){
  return schedule?"/worship/schedules/new?schedule="+schedule+"&step="+step:"/worship/schedules/new?step="+step;
}

export default async function NewWorshipSchedulePage({
  searchParams
}:{
  searchParams:Promise<{schedule?:string;step?:string;message?:string}>
}){
  const qs=await searchParams;
  const ctx=await getAccessContext();
  const whatsappIntegration=getWhatsAppConfigStatus();
  const {data:network}=await ctx.supabase.from("networks").select("id").eq("slug","worship").maybeSingle();
  const {data:membership}=network
    ?await ctx.supabase.from("network_memberships").select("id,role,status").eq("network_id",network.id).eq("user_id",ctx.userId).maybeSingle()
    :{data:null as any};
  const canLead=ctx.isAdmin||(membership?.status==="active"&&membership?.role==="leader");

  if(!canLead){
    return <AppShell title="Nova escala" active="/worship/schedules/new" email={ctx.email} variant="worship-leader" showRoleSwitcher={canLead} isGeneralAdmin={ctx.isAdmin}>
      <section className="hero-card"><h2>Acesso de liderança necessário.</h2><Link className="button" href="/worship">Voltar</Link></section>
    </AppShell>;
  }

  const [{data:allProfiles},{data:allDirectory},{data:fixedGroups},{data:fixedMembers},{data:preRegistered},{data:pendingInstrumentalists},vocalGroups]=await Promise.all([
    ctx.supabase.from("worship_member_profiles").select("membership_id,group_code,roles,active").eq("active",true),
    ctx.supabase.rpc("worship_member_directory"),
    ctx.supabase.from("worship_instrument_groups").select("id,name").eq("active",true).order("name"),
    ctx.supabase.from("worship_instrument_group_members").select("group_id,membership_id,instrument"),
    ctx.supabase.from("ministry_person_assignments").select("group_code,roles,active,ministry_people!inner(id,full_name,linked_user_id,active)").eq("network_id",network?.id??"00000000-0000-0000-0000-000000000000").eq("active",true).eq("ministry_people.active",true),
    ctx.supabase.from("worship_instrument_group_people").select("group_id,person_id,instrument,ministry_people!inner(full_name,linked_user_id,active)").eq("ministry_people.active",true).is("ministry_people.linked_user_id",null),
    listVocalGroups(ctx.supabase)
  ]);
  const previewPerson=new Map((allDirectory??[]).map((person:any)=>[person.membership_id,person]));
  const vocalPreview:Record<string,{id:string;name:string;role:string;ready:boolean}[]>=Object.fromEntries(vocalGroups.map(group=>[group.code,[]]));
  for(const p of allProfiles??[]){
    if(!p.group_code||!vocalPreview[p.group_code]) continue;
    const m=previewPerson.get(p.membership_id) as any;
    if(m?.status!=="active") continue;
    const role=vocalRole(p.roles??[]);
    if(role) vocalPreview[p.group_code].push({id:p.membership_id,name:m.display_name||m.email||"Integrante",role:roleLabel(role),ready:true});
  }
  for(const entry of preRegistered??[]){
    if(!entry.group_code||!vocalPreview[entry.group_code]) continue;
    const person=Array.isArray(entry.ministry_people)?entry.ministry_people[0]:entry.ministry_people;
    if(!person||person.linked_user_id) continue;
    const role=vocalRole(entry.roles??[]);
    if(role) vocalPreview[entry.group_code].push({id:person.id,name:person.full_name||"Integrante",role:roleLabel(role),ready:false});
  }
  const instrumentPreview=(fixedGroups??[]).map(g=>({
    id:g.id,name:g.name,
    people:[
      ...(fixedMembers??[]).filter(m=>m.group_id===g.id).map(m=>{
        const person=previewPerson.get(m.membership_id) as any;
        return {id:m.membership_id,name:person?.display_name||person?.email||"Integrante",role:roleLabel(m.instrument),ready:person?.status==="active"};
      }),
      ...(pendingInstrumentalists??[]).filter(m=>m.group_id===g.id).map(m=>{
        const person=Array.isArray(m.ministry_people)?m.ministry_people[0]:m.ministry_people;
        return {id:m.person_id,name:person?.full_name||"Integrante",role:roleLabel(m.instrument),ready:false};
      })
    ]
  }));

  const scheduleId=qs.schedule??"";
  const step=scheduleId&&["details","participants","songs","run-sheet","review"].includes(qs.step??"")?(qs.step as string):"details";

  const {data:schedule}=scheduleId
    ?await ctx.supabase.from("worship_schedules").select("*").eq("id",scheduleId).maybeSingle()
    :{data:null as any};
  if(scheduleId&&!schedule){
    return <AppShell title="Escala indisponível" active="/worship/schedules/new" email={ctx.email} variant="worship-leader" showRoleSwitcher={canLead} isGeneralAdmin={ctx.isAdmin}><section className="hero-card"><h2>Esta escala não está disponível.</h2><p>O registo pode ter sido removido ou já não estar acessível.</p><a className="button primary" href="/worship">Voltar aos cultos</a></section></AppShell>;
  }

  const [{data:directory},{data:profiles},{data:assignments},{data:songs},{data:scheduleSongs},{data:executions},{data:bandTemplates}]=schedule?await Promise.all([
    ctx.supabase.rpc("worship_member_directory"),
    ctx.supabase.from("worship_member_profiles").select("membership_id,group_code,roles,active").eq("active",true),
    ctx.supabase.from("worship_schedule_members").select("*").eq("schedule_id",schedule.id).order("created_at"),
    ctx.supabase.from("worship_songs").select("*").eq("active",true).is("archived_at",null).order("title"),
    ctx.supabase.from("worship_schedule_songs").select("*").eq("schedule_id",schedule.id).order("position"),
    ctx.supabase.from("worship_song_executions").select("song_id,worship_schedules!inner(starts_at,status)"),
    ctx.supabase.from("worship_band_templates").select("id,name,service_types").eq("active",true).order("name")
  ]):[{data:[]},{data:[]},{data:[]},{data:[]},{data:[]},{data:[]},{data:[]}];

  const {data:pendingParticipants,error:pendingError}=schedule
    ?await ctx.supabase.from("worship_schedule_pending_people")
      .select("person_id,role,ministry_people!inner(full_name)").eq("schedule_id",schedule.id).order("created_at")
    :{data:[],error:null};
  const participants = assignments ?? [];
  const planned = pendingParticipants ?? [];
  const canReviewAvailability = await canReviewWorshipAvailability(ctx);
  const participantStep = canReviewAvailability && schedule && step === "participants" && participants.length > 0;
  const emptyList = { data: [], error: null };
  const date = participantStep ? worshipDateKey(schedule.starts_at) : "";
  const [{ data: responses, error: responseError }, { data: unavailable, error: availabilityError }] = participantStep
    ? await Promise.all([
      schedule.publication_state === "published"
        ? ctx.supabase.from("worship_assignment_responses").select("assignment_id,response_status")
          .in("assignment_id", participants.map(assignment => assignment.id))
        : emptyList,
      ctx.supabase.from("worship_member_unavailability").select("membership_id")
        .in("membership_id", [...new Set(participants.map(assignment => assignment.membership_id))])
        .lte("starts_on", date).gte("ends_on", date),
    ])
    : [emptyList, emptyList];
  const responseByAssignment = new Map((responses ?? []).map(row => [row.assignment_id, row.response_status]));
  const unavailableMembers = new Set((unavailable ?? []).map(row => row.membership_id));

  const profileByMembership=new Map((profiles??[]).map((p:any)=>[p.membership_id,p]));
  const personByMembership=new Map((directory??[]).map((p:any)=>[p.membership_id,p]));
  const songById=new Map((songs??[]).map((s:any)=>[s.id,s]));

  const relationOne=(value:any)=>Array.isArray(value)?value[0]:value;

  const candidates=(songs??[]).map((song:any)=>{
    const serviceType=String(schedule?.service_type??"").trim().toLocaleLowerCase("pt-PT");
    const songTypes=(Array.isArray(song.service_types)?song.service_types:[]).map((x:string)=>x.toLocaleLowerCase("pt-PT"));
    const folderMatch=Boolean(serviceType)&&songTypes.some((x:string)=>x===serviceType||x.includes(serviceType)||serviceType.includes(x));
    const scheduleThemes=((schedule?.themes??[]) as string[]).map(x=>x.toLocaleLowerCase("pt-PT"));
    const songThemes=(Array.isArray(song.themes)?song.themes:[]).map((x:string)=>x.toLocaleLowerCase("pt-PT"));
    const themeMatches=scheduleThemes.filter(t=>songThemes.includes(t)).length;
    const cutoff=new Date(schedule?.starts_at??Date.now()); cutoff.setMonth(cutoff.getMonth()-4);
    const history=(executions??[]).filter((e:any)=>{
      const s=relationOne(e.worship_schedules);
      return e.song_id===song.id&&s?.status==="completed"&&new Date(s.starts_at)>=cutoff&&new Date(s.starts_at)<new Date(schedule?.starts_at??Date.now());
    }).sort((a:any,b:any)=>new Date(relationOne(b.worship_schedules)?.starts_at??0).getTime()-new Date(relationOne(a.worship_schedules)?.starts_at??0).getTime());
    return {
      id:song.id,title:song.title,artist:song.artist??null,
      defaultKey:song.default_key??null,recommendedKey:song.recommended_key??null,
      serviceTypes:Array.isArray(song.service_types)?song.service_types:[],
      themes:Array.isArray(song.themes)?song.themes:[],
      usageCount:history.length,lastUsedAt:relationOne(history[0]?.worship_schedules)?.starts_at??null,
      folderMatch,themeMatches,score:(folderMatch?100:0)+themeMatches*25-history.length
    };
  }).sort((a:any,b:any)=>b.score-a.score||a.usageCount-b.usageCount||a.title.localeCompare(b.title,"pt-PT"));

  const availablePreRegistrations=(preRegistered??[]).flatMap(entry=>{
    const person=relationOne(entry.ministry_people);
    return person&&!person.linked_user_id?[person]:[];
  }).sort((a,b)=>a.full_name.localeCompare(b.full_name,"pt-PT"));
  const participantCount=participants.length+planned.length;
  const eligibleTemplates=(bandTemplates??[]).filter((t:any)=>!t.service_types?.length||t.service_types.includes(schedule?.service_type));
  const songCount=(scheduleSongs??[]).length;

  const shareText=schedule?[
    "Escala Reviver — "+schedule.title,
    formatWorshipDateTime(schedule.starts_at),
    schedule.service_type?"Tipo: "+schedule.service_type:"",
    schedule.group_code?"Grupo vocal: "+schedule.group_code:"",
    "Participantes: "+participantCount,
    "Músicas: "+songCount
  ].filter(Boolean).join("\n"):"";

  return <AppShell title="Nova escala" active="/worship/schedules/new" email={ctx.email} variant="worship-leader" showRoleSwitcher={canLead} isGeneralAdmin={ctx.isAdmin}>
    {qs.message&&<div className="notice" style={{marginBottom:16}}>{qs.message}</div>}
    <div className="button-row" style={{marginBottom:18}}>
      <Link className="button" href="/worship">← Voltar às escalas</Link>{!schedule&&<Link className="button" href="/worship/rotacao/lote">Criar escalas em lote</Link>}
      {schedule&&<span className="pill gold">{schedule.publication_state==="published"?"Publicada":schedule.publication_state==="approved"?"Aprovada":"Rascunho"}</span>}
    </div>

    <div className="card worship-wizard" style={{maxWidth:1020,margin:"0 auto"}}>
      <nav className="worship-wizard-steps" aria-label="Etapas da escala" style={{marginBottom:24}}>
        {[
          ["details","Detalhes","ⓘ"],
          ["participants","Participantes","♟"],
          ["songs","Músicas","♫"],
          ["run-sheet","Roteiro","◷"],
          ["review","Revisão","✓"],
        ].map(([id,label,icon])=>!schedule&&id!=="details"?<div key={id} className="worship-wizard-step disabled" aria-disabled="true"><div className="worship-wizard-step-icon">{icon}</div><strong>{label}</strong><div className="muted small">Crie primeiro a escala</div></div>:<Link
          href={tabHref(schedule?.id,id)}
          key={id}
          aria-current={step===id?"step":undefined}
          className={step===id?"worship-wizard-step active":"worship-wizard-step"}
        >
          <div style={{fontSize:22}}>{icon}</div>
          <strong>{label}</strong>
          <div className="muted small">{id==="participants"?participantCount:id==="songs"?songCount:""}</div>
        </Link>)}
      </nav>

      {step==="details"&&(!schedule?<form action={createScheduleAndContinue} className="form-grid">
        <div className="field"><label>Título da escala</label><input name="title" required placeholder="Culto de domingo"/></div>
        <div className="grid grid-2">
          <div className="field"><label>Tipo de culto</label><select name="serviceType" required defaultValue=""><option value="" disabled>Selecionar</option>{["Culto de domingo","Ceia","Jovens","Mulheres","Homens","Kids","Vigília","Oração","Evangelístico","Conferência","Especial"].map(x=><option key={x}>{x}</option>)}</select></div>
          </div>
        <WorshipGroupSelection vocals={vocalPreview} groups={vocalGroups} instruments={instrumentPreview}/>
        <div className="grid grid-2">
          <div className="field"><label>Data e hora</label><input name="startsAt" type="datetime-local" required/></div>
          <div className="field"><label>Hora de chegada</label><input name="callTime" type="datetime-local"/></div>
        </div>
        <div className="field"><label>Temas</label><input name="themes" placeholder="Graça, Família, Missões"/></div>
        <div className="field"><label>Observações</label><textarea name="notes" maxLength={500}/></div>
        <SubmitButton className="button primary" pendingText="A criar escala…">Criar e continuar</SubmitButton>
      </form>:<div className="form-grid">
        <p className="eyebrow">DETALHES</p>
        <h2>{schedule.title}</h2>
        <div className="grid grid-3">
          <div className="metric"><span>Tipo de culto</span><strong>{schedule.service_type??"—"}</strong></div>
          <div className="metric"><span>Grupo vocal</span><strong>{schedule.group_code??"—"}</strong></div>
          <div className="metric"><span>Data</span><strong>{new Date(schedule.starts_at).toLocaleDateString("pt-PT")}</strong></div>
        </div>
        <div className="button-row"><Link className="button primary" href={tabHref(schedule.id,"participants")}>Continuar para participantes →</Link></div>
      </div>)}

      {step==="participants"&&schedule&&<div className="form-grid">
        <div className="list-row" style={{padding:0,border:0,background:"transparent"}}>
          <div><p className="eyebrow">PARTICIPANTES</p><h2>{participantCount} pessoa{participantCount===1?"":"s"} na escala</h2></div>
          <div className="button-row">
            <form action={fillScheduleGroup}><input type="hidden" name="scheduleId" value={schedule.id}/><SubmitButton className="button primary" disabled={!schedule.group_code} pendingText="A preencher vocais…">Repor vocais · Grupo {schedule.group_code??"—"}</SubmitButton></form>
          </div>
        </div>

        <section className="card form-grid" aria-label="Instrumentistas da escala">
          <div className="list-row" style={{padding:0,border:0}}>
            <h3>Instrumentistas</h3>
            <Link className="button" href="/worship/instrument-groups">Gerir grupos instrumentais</Link>
          </div>
          {instrumentPreview.length>0&&<form action={fillScheduleGroup} className="form-grid">
            <input type="hidden" name="scheduleId" value={schedule.id}/>
            <div className="field">
              <label htmlFor="fixed-band">Grupo instrumental fixo</label>
              <select id="fixed-band" name="instrumentalGroupId" defaultValue={schedule.instrumental_group_id??""} required>
                <option value="">Selecionar grupo</option>
                {instrumentPreview.map(group=><option key={group.id} value={group.id}>{group.name} · {group.people.length} funções</option>)}
              </select>
            </div>
            <SubmitButton className="button primary" pendingText="A preencher banda…">Adicionar grupo à escala</SubmitButton>
          </form>}
          <details>
            <summary>Distribuir instrumentos por rotatividade</summary>
            {!canReviewAvailability?<p className="muted small">O preenchimento automático que usa disponibilidades é reservado ao Adm Geral.</p>:eligibleTemplates.length===0
              ?<p className="muted small">Ainda não existe uma combinação para este tipo de culto.</p>
              :<form action={autoFillBand} className="form-grid">
                <input type="hidden" name="scheduleId" value={schedule.id}/>
                <input type="hidden" name="returnToParticipants" value="true"/>
                <div className="field">
                  <label htmlFor="band-template">Combinação de instrumentistas</label>
                  <select id="band-template" name="templateId" required defaultValue=""><option value="" disabled>Selecionar combinação</option>{eligibleTemplates.map((t:any)=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
                </div>
                <SubmitButton className="button" pendingText="A preencher banda…">Preencher banda automaticamente</SubmitButton>
              </form>}
            <Link className="button" href={"/worship/band-rotation?schedule="+schedule.id}>Gerir combinações</Link>
          </details>
        </section>

        <form action={assignWorshipMember} className="card form-grid">
          <input type="hidden" name="scheduleId" value={schedule.id}/>
          <div className="grid grid-2">
            <div className="field"><label>Adicionar participante</label><select name="membershipId" required><option value="">Selecionar</option>{(directory??[]).filter((m:any)=>m.status==="active").map((m:any)=><option value={m.membership_id} key={m.membership_id}>{m.display_name||m.email} · G{(profileByMembership.get(m.membership_id) as any)?.group_code??"—"}</option>)}{availablePreRegistrations.map(person=><option value={"person:"+person.id} key={person.id}>{person.full_name} · conta por ativar</option>)}</select></div>
            <div className="field"><label>Função</label><select name="role"><option value="">Selecionar</option>{roles.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></div>
          </div>
          <SubmitButton className="button" pendingText="A adicionar…">+ Adicionar</SubmitButton>
        </form>
        {(responseError||availabilityError||pendingError)&&<p className="notice warn" role="status">Não foi possível carregar todos os estados de presença e disponibilidade.</p>}
        <div className="list">
          {participantCount===0&&<div className="empty">Ainda não existem participantes nesta escala.</div>}
          {planned.map(assignment=>{
            const person=relationOne(assignment.ministry_people);
            return <div className="list-row" key={assignment.person_id+"-"+assignment.role}>
              <div>
                <strong>{person?.full_name??"Integrante"}</strong>
                <div className="muted small">{roleLabel(assignment.role)}</div>
                <span className="pill gold">Conta por ativar</span>
              </div>
              <form action={removePendingParticipant}>
                <input type="hidden" name="scheduleId" value={schedule.id}/>
                <input type="hidden" name="personId" value={assignment.person_id}/>
                <input type="hidden" name="role" value={assignment.role}/>
                <SubmitButton className="button" pendingText="A remover…">Remover</SubmitButton>
              </form>
            </div>;
          })}
          {participants.map(assignment=>{
            const person = personByMembership.get(assignment.membership_id) as any;
            const status = worshipResponseStatus(responseByAssignment.get(assignment.id));
            return <div className="list-row" key={assignment.id}>
              <div>
                <strong>{person?.display_name||person?.email||"Integrante"}</strong>
                <div className="muted small">{roleLabel(assignment.role)}</div>
                <div className="button-row" style={{marginTop:6}}>
                  {canReviewAvailability&&schedule.publication_state==="published"&&!responseError&&
                    <span className={status==="confirmed"?"pill ok":"pill gold"}>
                      {status==="confirmed"?"Presença confirmada":status==="declined"?"Não pode servir":"Resposta pendente"}
                    </span>
                  }
                  {canReviewAvailability&&unavailableMembers.has(assignment.membership_id)&&<span className="pill gold">Indisponibilidade para esta data</span>}
                </div>
              </div>
              <form action={removeWorshipAssignment}>
                <input type="hidden" name="assignmentId" value={assignment.id}/>
                <button className="button" aria-label={"Remover "+(person?.display_name||person?.email||"integrante")+" da escala"}>Remover</button>
              </form>
            </div>;
          })}
        </div>
        <div className="button-row"><Link className="button primary" href={tabHref(schedule.id,"songs")}>Continuar para músicas →</Link></div>
      </div>}

      {step==="songs"&&schedule&&<div className="form-grid">
        <div><p className="eyebrow">MÚSICAS</p><h2>Repertório para {schedule.service_type}</h2><p className="muted">Aqui aparecem apenas músicas classificadas para este tipo de culto.</p></div>
        <ScheduleSongPicker
          scheduleId={schedule.id}
          serviceType={schedule.service_type??null}
          scheduleThemes={(((schedule.themes??[]) as string[]).length?(schedule.themes??[]):schedule.theme?[schedule.theme]:[]) as string[]}
          songs={candidates}
        />
        <div className="card">
          <p className="eyebrow">SELECIONADAS</p>
          <div className="list">{songCount===0?<div className="empty">Nenhuma música adicionada.</div>:(scheduleSongs??[]).map((x:any)=>{const song=songById.get(x.song_id) as any;return <div className="list-row" key={x.id}><div><strong>{song?.title??"Música"}</strong><div className="muted small">Tom {x.key_override||song?.recommended_key||song?.default_key||"—"}</div></div><form action={removeSongFromWorshipSchedule}><input type="hidden" name="scheduleSongId" value={x.id}/><button className="button">Remover</button></form></div>})}</div>
        </div>
        <div className="button-row"><Link className="button primary" href={tabHref(schedule.id,"run-sheet")}>Continuar para roteiro →</Link></div>
      </div>}

      {step==="run-sheet"&&schedule&&<div className="form-grid">
        <p className="eyebrow">ROTEIRO</p>
        <h2>Preparar o culto</h2>
        <div className="grid grid-3">
          <div className="metric"><span>Participantes</span><strong>{participantCount}</strong></div>
          <div className="metric"><span>Músicas</span><strong>{songCount}</strong></div>
          <div className="metric"><span>Tipo</span><strong>{schedule.service_type??"—"}</strong></div>
        </div>
        <Link className="button" href={"/worship/run-sheet/"+schedule.id}>Editar roteiro do culto</Link>
        <p className="muted small">O roteiro pode ser ajustado posteriormente sem publicar a escala.</p>
        <Link className="button primary" href={tabHref(schedule.id,"review")}>Continuar para revisão →</Link>
      </div>}

      {step==="review"&&schedule&&<div className="form-grid">
        <p className="eyebrow">REVISÃO</p>
        <h2>Rever e decidir a publicação</h2>
        <div className="grid grid-3">
          <div className="metric"><span>Participantes</span><strong>{participantCount}</strong></div>
          <div className="metric"><span>Músicas</span><strong>{songCount}</strong></div>
          <div className="metric"><span>Estado</span><strong>{schedule.publication_state==="published"?"Publicada":schedule.publication_state==="approved"?"Aprovada":"Rascunho"}</strong></div>
        </div>
        {participantCount===0&&<div className="notice warn" role="status">Antes de publicar, atribui pelo menos um participante à escala.</div>}
        {songCount===0&&<div className="notice" role="status">O repertório poderá ser definido depois. A equipa pode consultar a escala logo após a publicação.</div>}
        <p className="muted small">A publicação não envia mensagens automaticamente.</p>
        <p className="muted small">Guardar rascunho, aprovar e publicar são operações distintas. Confirmar presença é uma ação posterior dos integrantes.</p>
        <div className="card">
          <p className="eyebrow">FINALIZAR</p>
          <div className="button-row">
            {schedule.publication_state==="draft"&&<form action={updateWorshipPublication}><input type="hidden" name="scheduleId" value={schedule.id}/><input type="hidden" name="publicationAction" value="approve"/><SubmitButton className="button" pendingText="A aprovar…">Aprovar escala</SubmitButton></form>}
            {schedule.publication_state!=="published"&&<form action={updateWorshipPublication}><input type="hidden" name="scheduleId" value={schedule.id}/><input type="hidden" name="publicationAction" value="publish"/><SubmitButton className="button primary" disabled={participantCount===0} pendingText="A publicar…">Publicar escala</SubmitButton></form>}
            {schedule.publication_state==="published"&&<form action={sendScheduleWhatsApp}><input type="hidden" name="scheduleId" value={schedule.id}/><SubmitButton className="button primary" pendingText="A enviar pela Meta…" disabled={!whatsappIntegration.configured||participants.length===0}>Enviar WhatsApp pela Meta</SubmitButton></form>}
            <Link className="button" href={"/worship/share?schedule="+schedule.id}>Comunicação e estados</Link>
            {schedule.publication_state==="published"&&whatsappIntegration.enabled&&<a className="button" href={"https://wa.me/?text="+encodeURIComponent(shareText)} target="_blank" rel="noreferrer">Partilhar no grupo</a>}
          </div>
          <p className="muted small">{whatsappIntegration.configured?"Depois de Publicar, pode disparar as mensagens individuais pela API oficial. A página Comunicação mostra enviado, entregue, lido e falhas.":"WhatsApp temporariamente desativado até validação. Os integrantes devem contactar diretamente os seus backups e registar as trocas no Portal."}</p>
        </div>
      </div>}
    </div>
  </AppShell>;
}
