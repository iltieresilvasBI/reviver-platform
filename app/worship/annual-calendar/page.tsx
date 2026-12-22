import Link from "next/link";
import {redirect} from "next/navigation";
import {AppShell} from "@/components/app-shell";
import {getAccessContext} from "@/lib/auth";
import {buildAnnualCalendar,parseCalendarYear} from "@/lib/worship-annual-calendar";
import styles from "./calendar.module.css";

const weekdays=["DOM","SEG","TER","QUA","QUI","SEX","SÁB"];
const monthLabel=new Intl.DateTimeFormat("pt-PT",{month:"long",timeZone:"UTC"});
const colorClass:Record<string,string>={A:styles.a,B:styles.b,C:styles.c,D:styles.d};

export default async function AnnualCalendarPage({searchParams}:{searchParams:Promise<{year?:string}>}){
  const ctx=await getAccessContext();
  const {data:network}=await ctx.supabase.from("networks").select("id").eq("slug","worship").single();
  const {data:member}=network?await ctx.supabase.from("network_memberships").select("role,status").eq("user_id",ctx.userId).eq("network_id",network.id).maybeSingle():{data:null};
  const canLead=ctx.isAdmin||(member?.status==="active"&&member?.role==="leader");
  if(!canLead) redirect("/worship?view=mine");
  const {year:requested}=await searchParams;
  const now=new Date();
  const defaultYear=Number(new Intl.DateTimeFormat("en",{year:"numeric",timeZone:"Europe/Lisbon"}).format(now))+(new Intl.DateTimeFormat("en",{month:"numeric",timeZone:"Europe/Lisbon"}).format(now)==="12"?1:0);
  const year=parseCalendarYear(requested,defaultYear);
  const [services,bands]=await Promise.all([
    ctx.supabase.from("worship_schedules").select("id,title,starts_at,group_code,instrumental_group_id,publication_state,status").gte("starts_at",year+"-01-01T00:00:00Z").lt("starts_at",(year+1)+"-01-01T00:00:00Z").neq("status","cancelled").order("starts_at").limit(1000),
    ctx.supabase.from("worship_instrument_groups").select("id,name"),
  ]);
  const names=new Map((bands.data??[]).map(b=>[b.id,b.name]));
  const months=buildAnnualCalendar(year,services.data??[]);
  const count=months.reduce((sum,m)=>sum+m.days.reduce((n,d)=>n+(d?.services.length??0),0),0);
  return <AppShell title="Calendário anual" active="/worship/annual-calendar" email={ctx.email} variant="worship-leader" isGeneralAdmin={ctx.isAdmin} showRoleSwitcher currentWorshipView="manager">
    <div className={styles.header}>
      <div><p className="eyebrow">GESTÃO · MINISTÉRIO DE LOUVOR</p><h2>{year} · Grupos e bandas</h2><p className="muted">{count} cultos registados no ano · Todas as escalas, incluindo rascunhos.</p></div>
      <div className="button-row"><Link className="button" href="/worship">Voltar às escalas</Link>{year>2000&&<Link className="button" href={`?year=${year-1}`} aria-label="Ano anterior">← {year-1}</Link>}{year<2100&&<Link className="button" href={`?year=${year+1}`} aria-label="Ano seguinte">{year+1} →</Link>}</div>
    </div>
    {(services.error||bands.error)&&<p className="notice warn" role="status">Não foi possível carregar todos os dados do calendário. Atualiza antes de tomar decisões.</p>}
    <div className={styles.legend}><strong>Voz:</strong>{["A","B","C","D"].map(g=><span className={`${styles.vocal} ${colorClass[g]}`} key={g}>Grupo {g}</span>)}<span className={styles.band}>Banda: B-1, B-2…</span><span className={styles.draft}>Rascunho</span><span className="muted small">Seleciona um culto para gerir a escala.</span></div>
    <div className={styles.year}>
      {months.map(({month,days})=>{
        const total=days.reduce((n,d)=>n+(d?.services.length??0),0);
        const title=monthLabel.format(new Date(Date.UTC(year,month,1)));
        return <section className={styles.month} key={month} aria-label={title}>
          <div className={styles.monthTitle}><h3>{title}</h3><span>{total} {total===1?"culto":"cultos"}</span></div>
          <div className={styles.grid}>
            {weekdays.map(d=><div className={styles.weekday} key={d}>{d}</div>)}
            {days.map((day,i)=>day?<div key={day.date} className={day.services.length?styles.day+" "+styles.serviceDay:styles.day}>
              <span className={styles.date}>{day.day}</span>
              {day.services.map(s=>{
                const group=s.group_code??"—";
                const band=s.instrumental_group_id?(names.get(s.instrumental_group_id)??"Não identificada"):"—";
                return <Link key={s.id} className={styles.service} href={`/worship/schedules/new?schedule=${encodeURIComponent(s.id)}&step=participants`} aria-label={`${day.date}, ${s.time}, ${s.title}, vocal ${group}, banda ${band}, ${s.publication_state==="published"?"publicada":"por publicar"}`} title={s.title}>
                  <span className={styles.time}>{s.time}</span>
                  <span className={`${styles.vocal} ${colorClass[group]??""}`}>V {group}</span>
                  <span className={styles.band}>{band==="—"?"B —":band}</span>
                  {s.publication_state!=="published"&&<span className={styles.draft}>Rasc.</span>}
                </Link>;
              })}
            </div>:<div key={i} className={styles.blank} aria-hidden="true"/>)}
          </div>
          {total===0&&<p className={styles.empty}>Sem escalas registadas.</p>}
        </section>;
      })}
    </div>
  </AppShell>;
}
