import type {SupabaseClient} from "@supabase/supabase-js";

export const vocalGroupCode = /^[A-Z][A-Z0-9]{0,7}$/;
export const bandInstruments = {
  violao:"Violão", guitarra:"Guitarra", baixo:"Baixo", bateria:"Bateria", teclado:"Teclado/Piano",
};
type Instrument = keyof typeof bandInstruments;
export type FormationPerson = {identity:string; display_name:string; group_code:string|null; roles:string[]};
export type VocalGroup = {code:string; name:string};

export async function listVocalGroups(supabase:SupabaseClient):Promise<VocalGroup[]> {
  const {data,error}=await supabase.from("worship_vocal_groups").select("code,name").order("sort_order").order("code");
  if(error) throw new Error(error.message);
  return data??[];
}

export function vocalRole(roles:string[]){
  if(roles.includes("cantor_principal")) return "cantor_principal";
  return roles.includes("backing_vocal")?"backing_vocal":null;
}

export function suggestVocalGroups(groups:VocalGroup[],people:FormationPerson[]){
  const teams=groups.map(group=>({...group,people:people.flatMap(person=>{
    const role=vocalRole(person.roles);
    return person.group_code===group.code&&role?[{person,role,proposed:false}]:[];
  })}));
  const unassigned=people.filter(person=>!person.group_code).sort((a,b)=>a.display_name.localeCompare(b.display_name,"pt-PT"));
  for(const person of unassigned){
    const role=vocalRole(person.roles);
    if(!role||!teams.length) continue;
    const ranks=(team:(typeof teams)[number])=>team.people.filter(entry=>entry.role===role).length;
    const team=[...teams].sort((a,b)=>ranks(a)-ranks(b)||a.people.length-b.people.length)[0];
    team.people.push({person,role,proposed:true});
  }
  return teams;
}

export function suggestBandGroups(people:FormationPerson[],count:number){
  const instruments=Object.keys(bandInstruments) as Instrument[];
  const eligible=new Map(instruments.map(instrument=>[instrument,people.filter(p=>p.roles.includes(instrument))]));
  const used=new Map<string,number>();
  const suggestions=[];
  const signatures=new Set<string>();
  for(let n=0;n<count;n++){
    const order=[...instruments].sort((a,b)=>eligible.get(a)!.length-eligible.get(b)!.length);
    const members=new Map<Instrument,FormationPerson>();
    const position=new Map<string,Instrument>();
    function assign(instrument:Instrument,seen:Set<string>):boolean{
      const candidates=[...eligible.get(instrument)!].sort((a,b)=>(used.get(a.identity)??0)-(used.get(b.identity)??0)||a.display_name.localeCompare(b.display_name,"pt-PT"));
      for(const person of candidates){
        if(seen.has(person.identity)) continue;
        seen.add(person.identity);
        const previous=position.get(person.identity);
        if(previous&&!assign(previous,seen)) continue;
        members.set(instrument,person);
        position.set(person.identity,instrument);
        return true;
      }
      return false;
    }
    for(const instrument of order) assign(instrument,new Set());
    const lineup=instruments.flatMap(instrument=>{
      const person=members.get(instrument);
      return person?[{instrument,person}]:[];
    });
    if(!lineup.length) break;
    const signature=lineup.map(entry=>entry.instrument+":"+entry.person.identity).join("|");
    if(signatures.has(signature)) break;
    signatures.add(signature);
    for(const {person} of lineup) used.set(person.identity,(used.get(person.identity)??0)+1);
    suggestions.push({lineup,missing:instruments.filter(instrument=>!members.has(instrument))});
  }
  return suggestions;
}
