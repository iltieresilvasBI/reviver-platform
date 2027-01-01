import {worshipRoleLabel} from "@/lib/worship-roles";
import Link from "next/link";
import {AppShell} from "@/components/app-shell";
import {SubmitButton} from "@/components/submit-button";
import {getAccessContext} from "@/lib/auth";
import {requestAutomaticSubstitution,respondAutomaticSubstitution,openBackupWhatsApp,cancelAutomaticSubstitution} from "./actions";

function roleLabel(value:string|null|undefined){
  return worshipRoleLabel(value,"Função por definir");
}

export default async function WorshipSubstitutionsPage({
  searchParams
}:{searchParams:Promise<{message?:string;schedule?:string;view?:string}>}){
  const qs=await searchParams;
  const ctx=await getAccessContext();
  const {data:network}=await ctx.supabase.from("networks").select("id").eq("slug","worship").maybeSingle();
  const {data:membership}=network
    ?await ctx.supabase.from("network_memberships").select("id,role,status").eq("network_id",network.id).eq("user_id",ctx.userId).maybeSingle()
    :{data:null as any};

  const canRead=ctx.isAdmin||membership?.status==="active";
  const canLead=ctx.isAdmin||(membership?.status==="active"&&membership?.role==="leader");
  const memberMode=!canLead||qs.view==="mine";
  if(!canRead){
    return <AppShell title="Trocas e substituições" active="/worship/substitutions" email={ctx.email} variant={memberMode?"worship-member":"worship-leader"} showRoleSwitcher={canLead} currentWorshipView={memberMode?"member":"manager"} isGeneralAdmin={ctx.isAdmin}>
      <section className="hero-card"><h2>Acesso ativo ao Louvor necessário.</h2><Link className="button" href="/worship">Voltar</Link></section>
    </AppShell>;
  }

  const now=new Date().toISOString();
  const [{data:schedules},{data:assignments},{data:requests},{data:offers},{data:events},{data:candidates,error:candidateError}]=await Promise.all([
    ctx.supabase.from("worship_schedules").select("id,title,starts_at,group_code,status,publication_state").gte("starts_at",now).eq("publication_state","published").neq("status","cancelled").neq("status","completed").order("starts_at"),
    ctx.supabase.from("worship_schedule_members").select("id,schedule_id,membership_id,role,attendance_status"),
    ctx.supabase.from("worship_substitution_requests").select("*").order("created_at",{ascending:false}),
    ctx.supabase.from("worship_substitution_offers").select("*").order("priority"),
    ctx.supabase.from("worship_substitution_events").select("*").order("created_at",{ascending:false}).limit(100),
    membership?.status==="active"?ctx.supabase.rpc("my_worship_substitution_candidates"):{data:[],error:null},
  ]);

  const scheduleById=new Map((schedules??[]).map((s:any)=>[s.id,s]));
  const assignmentById=new Map((assignments??[]).map((a:any)=>[a.id,a]));
  const myAssignments=(assignments??[]).filter((a:any)=>a.membership_id===membership?.id&&scheduleById.has(a.schedule_id)).sort((a:any,b:any)=>Number(b.schedule_id===qs.schedule)-Number(a.schedule_id===qs.schedule));
  const myOffers=(offers??[]).filter((o:any)=>o.proposed_membership_id===membership?.id&&o.status==="pending"&&((requests??[]).some((req:any)=>req.id===o.request_id&&req.status==="requested")));

  const directory=canLead?(await ctx.supabase.rpc("worship_member_directory")).data??[]:[];
  const personByMembership=new Map((directory??[]).map((p:any)=>[p.membership_id,p]));

  return <AppShell title="Trocas e substituições" active="/worship/substitutions" email={ctx.email} variant={memberMode?"worship-member":"worship-leader"} showRoleSwitcher={canLead} currentWorshipView={memberMode?"member":"manager"} isGeneralAdmin={ctx.isAdmin}>
    {qs.message&&<div className="notice" style={{marginBottom:16}}>{qs.message}</div>}
    <div className="button-row" style={{marginBottom:18}}>
      <a className="button" href={memberMode?"/worship?view=mine":"/worship"}>← Voltar ao Louvor</a>
      {canLead&&!memberMode&&<Link className="button" href="/worship/band-rotation">Combinações e backups</Link>}
    </div>

    <section className="hero-card">
      <p className="eyebrow">SUBSTITUIÇÃO · CONTACTO DIRETO</p>
      <h2>Peça uma troca ou responda como backup.</h2>
      <p>Se não puderes servir, contacta diretamente o teu backup seguindo a ordem de prioridade. Seleciona o backup e clica em “Registar e abrir WhatsApp”: a mensagem já vai escrita, basta tocar em Enviar. O backup aceita em “Trocas” e só então a escala muda. O envio automático por API continua desativado.</p><div className="button-row" style={{marginTop:16}}><a className="button primary" href="#request-change">Preciso de substituição</a><a className="button" href="#backup-offers">Responder a pedido</a></div>
    </section>

    <p className="muted small">Para receber pedidos por WhatsApp direto, autoriza esse canal nas <Link href="/worship/share">preferências de contacto</Link> e indica o teu número com indicativo internacional.</p>

    {candidateError&&<p className="notice warn" role="status">Não foi possível carregar os teus backups disponíveis.</p>}
    <div id="request-change" className="section-title"><div><p className="eyebrow">MINHAS ESCALAS</p><h2>Preciso de substituição</h2></div></div>
    <div className="list">{myAssignments.length===0?<div className="empty">Não tens escalas futuras atribuídas.</div>:myAssignments.map((a:any)=>{
      const schedule=scheduleById.get(a.schedule_id) as any;
      const availableBackups=(candidates??[]).filter((backup:{assignment_id:string})=>backup.assignment_id===a.id);
      const existing=(requests??[]).find((r:any)=>r.assignment_id===a.id&&!["rejected","cancelled","approved"].includes(r.status));
      const completed=(requests??[]).find((r:any)=>r.assignment_id===a.id&&r.status==="approved");
      const latestOwnRequest=(requests??[]).find((r:any)=>r.assignment_id===a.id&&r.requested_by_membership_id===membership?.id);
      const canCancel=membership?.status==="active"&&existing?.status==="requested"&&existing.requested_by_membership_id===membership.id;
      return <article className={qs.schedule===a.schedule_id?"card worship-focused":"card"} key={a.id}>
        <div className="list-row" style={{padding:0,border:0,background:"transparent"}}>
          <div>
            <h3>{schedule?.title??"Culto"}</h3>
            <p className="muted">{schedule?new Date(schedule.starts_at).toLocaleString("pt-PT"):""} · {roleLabel(a.role)}</p>
          </div>
          {completed&&<span className="pill ok">substituído</span>}
        </div>
        {!existing&&latestOwnRequest?.status==="cancelled"&&<p className="muted small" role="status">Último pedido cancelado. A escala permanece contigo.</p>}
        {existing
          ?<div className="notice">Pedido em aberto. Contacta diretamente o backup e pede-lhe que responda no Portal.
              <form action={openBackupWhatsApp} style={{marginTop:8}}>
                <input type="hidden" name="requestId" value={existing.id}/>
                <input type="hidden" name="scheduleId" value={a.schedule_id}/>
                {memberMode&&<input type="hidden" name="view" value="mine"/>}
                <SubmitButton className="button" pendingText="A abrir…">Abrir WhatsApp do backup</SubmitButton>
              </form>
              {canCancel&&<details style={{marginTop:10}}>
                <summary className="button">Cancelar pedido</summary>
                <p className="muted small" style={{marginTop:10}}>O pedido será encerrado, o backup deixará de o poder aceitar e a tua escala permanecerá contigo.</p>
                <form action={cancelAutomaticSubstitution} style={{marginTop:8}}>
                  <input type="hidden" name="requestId" value={existing.id}/>
                  <input type="hidden" name="scheduleId" value={a.schedule_id}/>
                  {memberMode&&<input type="hidden" name="view" value="mine"/>}
                  <SubmitButton className="button" pendingText="A cancelar…">Confirmar cancelamento</SubmitButton>
                </form>
              </details>}
            </div>
          :completed
            ?<div className="notice">Esta posição já foi substituída automaticamente.</div>
            :availableBackups.length===0
              ?<p className="muted small">Nenhum dos teus backups está disponível para esta função neste culto. Contacta a liderança.</p>
              :<form action={requestAutomaticSubstitution} className="form-grid" style={{marginTop:12}}>
                <input type="hidden" name="assignmentId" value={a.id}/>
                <input type="hidden" name="scheduleId" value={a.schedule_id}/>
                {memberMode&&<input type="hidden" name="view" value="mine"/>}
                <div className="field">
                  <label htmlFor={"substitute-"+a.id}>Escolher backup</label>
                  <select name="backupMembershipId" id={"substitute-"+a.id} required defaultValue="">
                    <option value="" disabled>Selecionar backup</option>
                    {availableBackups.map((backup:{membership_id:string;backup_name:string;backup_group:string;priority:number})=>
                      <option key={backup.membership_id} value={backup.membership_id}>{backup.backup_name} · Grupo {backup.backup_group} · {backup.priority}.ª prioridade</option>)}
                  </select>
                </div>
                <div className="field"><label>Observação opcional</label><input name="requesterNote" maxLength={500} placeholder="Ex.: viagem, trabalho, compromisso"/></div>
                <div className="button-row">
                  <SubmitButton className="button primary" name="delivery" value="whatsapp" pendingText="A registar…">Registar e abrir WhatsApp</SubmitButton>
                  <SubmitButton className="button" name="delivery" value="portal" pendingText="A registar…">Registar apenas no Portal</SubmitButton>
                </div>
              </form>}
      </article>;
    })}</div>

    <div id="backup-offers" className="section-title"><div><p className="eyebrow">PEDIDOS PARA MIM</p><h2>Posso substituir?</h2></div></div>
    <div className="list">{myOffers.length===0?<div className="empty">Nenhum pedido de backup pendente.</div>:myOffers.map((offer:any)=>{
      const req=(requests??[]).find((r:any)=>r.id===offer.request_id);
      const assignment=req?assignmentById.get(req.assignment_id) as any:null;
      const schedule=assignment?scheduleById.get(assignment.schedule_id) as any:null;
      return <article className="card" key={offer.id}>
        <div className="list-row" style={{padding:0,border:0,background:"transparent"}}>
          <div>
            <span className="pill gold">Pedido de substituição</span>
            <h3 style={{marginTop:10}}>{schedule?.title??"Culto"}</h3>
            <p className="muted">{schedule?new Date(schedule.starts_at).toLocaleString("pt-PT"):""} · {roleLabel(assignment?.role)}</p>
          </div>
        </div>
        <div className="button-row" style={{marginTop:12}}>
          <form action={respondAutomaticSubstitution}>
            <input type="hidden" name="offerId" value={offer.id}/>
            {memberMode&&<input type="hidden" name="view" value="mine"/>}
            <input type="hidden" name="decision" value="accept"/>
            <SubmitButton className="button primary" pendingText="A confirmar…">Posso substituir</SubmitButton>
          </form>
          <form action={respondAutomaticSubstitution}>
            <input type="hidden" name="offerId" value={offer.id}/>
            {memberMode&&<input type="hidden" name="view" value="mine"/>}
            <input type="hidden" name="decision" value="decline"/>
            <SubmitButton className="button" pendingText="A registar…">Não posso</SubmitButton>
          </form>
        </div>
      </article>;
    })}</div>

    {canLead&&!memberMode&&<>
      <div className="section-title"><div><p className="eyebrow">REGISTO</p><h2>Histórico automático</h2></div><span className="muted small">A liderança acompanha; não precisa aprovar.</span></div>
      <div className="list">{(events??[]).length===0?<div className="empty">Ainda não há eventos de substituição.</div>:(events??[]).map((event:any)=>{
        const from=personByMembership.get(event.from_membership_id) as any;
        const to=personByMembership.get(event.to_membership_id) as any;
        return <div className="list-row" key={event.id}>
          <div>
            <strong>{event.event_type==="auto_replaced"?"Substituição concluída":event.event_type==="backup_declined"?"Backup recusou":event.event_type==="request_cancelled"?"Pedido cancelado pelo integrante":"Pedido criado"}</strong>
            <div className="muted small">
              {from&&(from.display_name||from.email)}
              {to?" → "+(to.display_name||to.email):""}
              {event.details?.role?" · "+roleLabel(event.details.role):""}
            </div>
          </div>
          <span className="muted small">{new Date(event.created_at).toLocaleString("pt-PT")}</span>
        </div>;
      })}</div>
    </>}
  </AppShell>;
}
