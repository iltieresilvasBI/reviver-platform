import Link from "next/link";
import {AppShell} from "@/components/app-shell";
import {SubmitButton} from "@/components/submit-button";
import {getAccessContext} from "@/lib/auth";
import {listVocalGroups} from "@/lib/worship-groups";
import {currentLisbonMonth,readBatchSettings,weeklyServices} from "./settings";
import {createScheduleBatch} from "./actions";

type Params=Record<string,string|string[]|undefined>;
type BatchRow={service_date:string;service_type:string;starts_at:string;group_code:string;band_id:string|null;existing_id:string|null};

export default async function WorshipBatchPage({searchParams}:{searchParams:Promise<Params>}){
  const ctx=await getAccessContext();
  const canLead=ctx.isAdmin||ctx.isWorshipLeader;
  if(!canLead) return <AppShell title="Escalas em lote" active="/worship/rotacao" variant="worship-member" email={ctx.email}>
    <p>Área reservada à liderança.</p><Link className="button" href="/worship?view=mine">Minhas escalas</Link>
  </AppShell>;

  const qs=await searchParams;
  const get=(name:string)=>typeof qs[name]==="string"?qs[name] as string:"";
  const getAll=(name:string)=>[qs[name]??[]].flat();
  const [groups,{data:bands,error:bandsError},{data:configured}]=await Promise.all([
    listVocalGroups(ctx.supabase),
    ctx.supabase.from("worship_instrument_groups").select("id,name").eq("active",true).order("name"),
    ctx.supabase.from("worship_rotation_service_slots").select("weekday,service_time,service_type,call_offset_minutes").eq("active",true).order("sort_order").order("service_time"),
  ]);
  const previewRequested=get("preview")==="1";
  const settings=previewRequested?readBatchSettings(get,getAll):null;
  const preview=settings?await ctx.supabase.rpc("worship_batch_plan",settings):null;
  const rows=(preview?.data??[]) as BatchRow[];
  const bandNames=new Map((bands??[]).map(band=>[band.id,band.name]));
  const groupNames=new Map(groups.map(group=>[group.code,group.name]));
  const dates=new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",dateStyle:"full",timeStyle:"short"});
  const toCreate=rows.filter(row=>!row.existing_id).length;

  return <AppShell title="Criar escalas para 4 meses" active="/worship/rotacao" variant="worship-leader" email={ctx.email} showRoleSwitcher isGeneralAdmin={ctx.isAdmin}>
    <div className="button-row"><Link className="button" href="/worship/rotacao">Voltar à rotação</Link><Link className="button" href="/worship">Ver escalas</Link></div>
    {get("message")&&<p className="notice" role="status">{get("message")}</p>}
    <section className="hero-card">
      <h2>Cultos de terça, sexta e domingo</h2>
      <p>Escolhe o mês inicial e revê os quatro meses antes de criar os rascunhos. Os grupos vocais rodam por ordem de culto. Podes também incluir bandas fixas.</p>
    </section>
    <form method="get" className="card form-grid">
      <input type="hidden" name="preview" value="1"/>
      <div className="grid grid-2">
        <div className="field"><label htmlFor="batch-start">Primeiro mês</label><input id="batch-start" name="start" type="month" min={currentLisbonMonth()} defaultValue={get("start")||currentLisbonMonth()} required/></div>
        <div className="field"><label htmlFor="batch-group">Grupo vocal inicial</label><select id="batch-group" name="group" defaultValue={get("group")||groups[0]?.code} required>{groups.map(group=><option key={group.code} value={group.code}>{group.name}</option>)}</select></div>
      </div>
      {weeklyServices.map(service=>{
        const day=service.weekday;
        const existing=(configured??[]).find(slot=>slot.weekday===day);
        return <fieldset className="card" key={day}>
          <legend>{service.label}</legend>
          <div className="grid grid-3">
            <div className="field"><label htmlFor={"time"+day}>Hora do culto</label><input id={"time"+day} name={"time"+day} type="time" required defaultValue={get("time"+day)||existing?.service_time?.slice(0,5)||service.time}/></div>
            <div className="field"><label htmlFor={"type"+day}>Nome do culto</label><input id={"type"+day} name={"type"+day} maxLength={80} required defaultValue={get("type"+day)||existing?.service_type||service.name}/></div>
            <div className="field"><label htmlFor={"call"+day}>Chegada (minutos antes)</label><input id={"call"+day} name={"call"+day} type="number" min={0} max={360} required defaultValue={get("call"+day)||(existing?.call_offset_minutes??60)}/></div>
          </div>
        </fieldset>;
      })}
      {(bands??[]).length>0&&<fieldset className="card">
        <legend>Bandas a rodar (opcional)</legend>
        <div className="button-row">{(bands??[]).map(band=><label key={band.id}><input name="band" type="checkbox" value={band.id} defaultChecked={getAll("band").includes(band.id)}/> {band.name}</label>)}</div>
      </fieldset>}
      {bandsError&&<p className="notice warn">As bandas não puderam ser carregadas.</p>}
      <button className="button primary">Pré-visualizar quatro meses</button>
    </form>
    {previewRequested&&(!settings||preview?.error)&&<p className="notice warn" role="alert">{preview?.error?.message??"Revê o mês, os horários e os grupos."}</p>}
    {preview?.data&&<section className="form-grid" id="batch-preview">
      <div className="section-title"><h2>Pré-visualização</h2><span>{toCreate} a criar · {rows.length-toCreate} já existentes</span></div>
      <div className="button-row">{groups.map(group=><span className="pill" key={group.code}>{group.name} · {rows.filter(row=>!row.existing_id&&row.group_code===group.code).length}</span>)}</div>
      <div className="list">{rows.map(row=><div key={row.starts_at} className="card list-row">
        <div><strong>{row.service_type}</strong><p className="muted small">{dates.format(new Date(row.starts_at))}</p></div>
        {row.existing_id?<span className="pill">Já existe</span>:<div><span className="pill">{groupNames.get(row.group_code)}</span>{row.band_id&&<span className="pill">{bandNames.get(row.band_id)}</span>}</div>}
      </div>)}</div>
      {settings&&toCreate>0&&<form action={createScheduleBatch}>
        {Object.entries(qs).flatMap(([key,value])=>[value??[]].flat().map((entry,index)=><input key={key+index} type="hidden" name={key} value={entry}/>))}
        <SubmitButton className="button primary" pendingText="A criar rascunhos…">Criar {toCreate} escalas em rascunho</SubmitButton>
      </form>}
    </section>}
  </AppShell>;
}
