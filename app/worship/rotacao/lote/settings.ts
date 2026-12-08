import {vocalGroupCode} from "@/lib/worship-groups";

export const weeklyServices=[
  {weekday:2,label:"Terça-feira",time:"20:00",name:"Culto de terça-feira"},
  {weekday:5,label:"Sexta-feira",time:"20:00",name:"Culto de sexta-feira"},
  {weekday:0,label:"Domingo",time:"10:00",name:"Culto"},
] as const;

export function currentLisbonMonth(){
  const parts=new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit"}).formatToParts(new Date());
  return parts.find(part=>part.type==="year")!.value+"-"+parts.find(part=>part.type==="month")!.value;
}

export function readBatchSettings(get:(name:string)=>string,getAll:(name:string)=>string[]){
  const month=get("start");
  const group=get("group");
  const bands=[...new Set(getAll("band").filter(Boolean))];
  const weekly=weeklyServices.map(({weekday})=>({
    weekday,
    service_time:get("time"+weekday),
    service_type:get("type"+weekday).trim(),
    call_offset:get("call"+weekday)===""?NaN:Number(get("call"+weekday)),
  }));
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month<currentLisbonMonth()||!vocalGroupCode.test(group)||
    bands.some(band=>!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(band))||
    weekly.some(slot=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.service_time)||
      !slot.service_type||slot.service_type.length>80||!Number.isInteger(slot.call_offset)||slot.call_offset<0||slot.call_offset>360))
    return null;
  return {p_start_month:month+"-01",p_starting_group:group,p_weekly:weekly,p_bands:bands};
}
