import {vocalRole} from "./worship-roles";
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

const maxSeed=2_147_483_647;

export function formationSeed(value:unknown){
  const seed=Number(value??0);
  return Number.isInteger(seed)&&seed>=0&&seed<=maxSeed?seed:0;
}

function randomOrder(seed:number,value:string){
  let hash=0x811c9dc5;
  for(let i=0;i<value.length;i++) hash=Math.imul(hash^value.charCodeAt(i),0x01000193);
  hash^=Math.imul(seed+1,0x9e3779b1);
  hash=Math.imul(hash^(hash>>>16),0x21f0aaad);
  hash=Math.imul(hash^(hash>>>15),0x735a2d97);
  return (hash^(hash>>>15))>>>0;
}

export function nextFormationSeed(seed:number,current:string,signature:(candidate:number)=>string){
  for(let offset=1;offset<=32;offset++){
    const candidate=(seed+offset)%(maxSeed+1);
    if(signature(candidate)!==current) return candidate;
  }
  return null;
}

export function suggestVocalGroups(groups:VocalGroup[],people:FormationPerson[],seed=0,includeAssigned=false){
  const teams=groups.map(group=>({...group,people:people.flatMap(person=>{
    const role=vocalRole(person.roles);
    return !includeAssigned&&person.group_code===group.code&&role?[{person,role,proposed:false}]:[];
  })}));
  const candidates=people.filter(person=>includeAssigned||!person.group_code)
    .sort((a,b)=>randomOrder(seed,a.identity)-randomOrder(seed,b.identity)||a.identity.localeCompare(b.identity));
  for(const person of candidates){
    const role=vocalRole(person.roles);
    if(!role||!teams.length) continue;
    const ranks=(team:(typeof teams)[number])=>team.people.filter(entry=>entry.role===role).length;
    const team=[...teams].sort((a,b)=>ranks(a)-ranks(b)||a.people.length-b.people.length||
      randomOrder(seed,person.identity+a.code)-randomOrder(seed,person.identity+b.code))[0];
    team.people.push({person,role,proposed:person.group_code!==team.code});
  }
  return teams;
}

export function vocalFormationChanges(formation:ReturnType<typeof suggestVocalGroups>){
  return formation.flatMap(group=>group.people.filter(entry=>entry.proposed).map(({person})=>({
    identity:person.identity,group_code:group.code,previous_group:person.group_code,
  }))).sort((a,b)=>a.identity.localeCompare(b.identity));
}

export function suggestBandGroups(people:FormationPerson[],count:number,seed=0){
  const instruments=Object.keys(bandInstruments) as Instrument[];
  const eligible=new Map(instruments.map(instrument=>[instrument,people.filter(p=>p.roles.includes(instrument))]));
  const used=new Map<string,number>();
  const suggestions=[];
  const signatures=new Set<string>();
  for(let n=0;n<count*6&&suggestions.length<count;n++){
    const order=[...instruments].sort((a,b)=>eligible.get(a)!.length-eligible.get(b)!.length||
      randomOrder(seed+n,a)-randomOrder(seed+n,b));
    const members=new Map<Instrument,FormationPerson>();
    const position=new Map<string,Instrument>();
    function assign(instrument:Instrument,seen:Set<string>):boolean{
      const candidates=[...eligible.get(instrument)!].sort((a,b)=>(used.get(a.identity)??0)-(used.get(b.identity)??0)||randomOrder(seed+n,instrument+a.identity)-randomOrder(seed+n,instrument+b.identity)||a.identity.localeCompare(b.identity));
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
    if(signatures.has(signature)) continue;
    signatures.add(signature);
    for(const {person} of lineup) used.set(person.identity,(used.get(person.identity)??0)+1);
    suggestions.push({lineup,missing:instruments.filter(instrument=>!members.has(instrument))});
  }
  return suggestions;
}

export function bandFormationSignature(bands:ReturnType<typeof suggestBandGroups>){
  return JSON.stringify(bands.map(({lineup})=>lineup.map(({instrument,person})=>[instrument,person.identity])).map(item=>JSON.stringify(item)).sort());
}
