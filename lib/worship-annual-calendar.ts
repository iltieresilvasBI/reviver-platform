export type CalendarService = {
  id:string; title:string; starts_at:string; group_code:string|null;
  instrumental_group_id:string|null; publication_state:string|null; status:string;
};
type CalendarDay={day:number;date:string;services:(CalendarService&{time:string})[]};
const lisbon=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const pad=(n:number)=>String(n).padStart(2,"0");

export function parseCalendarYear(value:string|undefined,fallback:number){
  const n=Number(value);
  return value&&/^\d{4}$/.test(value)&&n>=2000&&n<=2100?n:fallback;
}

export function buildAnnualCalendar(year:number,services:CalendarService[]){
  const byDay=new Map<string,CalendarDay["services"]>();
  for(const s of [...services].sort((a,b)=>a.starts_at.localeCompare(b.starts_at))){
    if(s.status==="cancelled")continue;
    const parts=Object.fromEntries(lisbon.formatToParts(new Date(s.starts_at)).map(p=>[p.type,p.value]));
    if(Number(parts.year)!==year)continue;
    const date=parts.year+"-"+parts.month+"-"+parts.day;
    const row={...s,time:parts.hour+":"+parts.minute};
    byDay.set(date,[...(byDay.get(date)??[]),row]);
  }
  return Array.from({length:12},(_,month)=>{
    const start=new Date(Date.UTC(year,month,1)).getUTCDay();
    const length=new Date(Date.UTC(year,month+1,0)).getUTCDate();
    const days=Array.from({length:42},(_,i):CalendarDay|null=>{
      const day=i-start+1;
      if(day<1||day>length)return null;
      const date=year+"-"+pad(month+1)+"-"+pad(day);
      return {day,date,services:byDay.get(date)??[]};
    });
    return {month,days};
  });
}
