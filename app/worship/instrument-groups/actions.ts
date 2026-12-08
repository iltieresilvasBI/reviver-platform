"use server";
import {getAccessContext} from "@/lib/auth";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";

function back(message:string,groupId=""):never{
 redirect("/worship/instrument-groups?message="+encodeURIComponent(message)+(groupId?"&group="+encodeURIComponent(groupId)+"#band-members":""));
}
async function leader(){
 const ctx=await getAccessContext();
 if(!ctx.isAdmin&&!ctx.isWorshipLeader) back("Acesso reservado à liderança.");
 return ctx.supabase;
}
import {bandInstruments,formationSeed,suggestBandGroups} from "@/lib/worship-groups";
const instruments=Object.keys(bandInstruments);
export async function createInstrumentGroup(form:FormData){
 const supabase=await leader();
 const name=String(form.get("name")??"").trim();
 if(name.length<2||name.length>80) back("Indica um nome entre 2 e 80 caracteres.");
 const {data,error}=await supabase.from("worship_instrument_groups").insert({name,active:true}).select("id").single();
 if(error) back("Não foi possível criar o grupo: "+error.message);
 revalidatePath("/worship/instrument-groups");
 revalidatePath("/worship/schedules/new");
 back("Grupo de instrumentistas criado.",data?.id);
}
export async function addInstrumentGroupMember(form:FormData){
 const supabase=await leader();
 const groupId=String(form.get("groupId")??"");
 const membershipId=String(form.get("membershipId")??"");
 const instrument=String(form.get("instrument")??"");
 if(!instruments.includes(instrument)) back("Instrumento inválido.");
 if(membershipId.startsWith("person:")){
  const {error}=await supabase.rpc("add_worship_pending_instrumentalist",{
   p_group_id:groupId,p_person_id:membershipId.slice(7),p_instrument:instrument
  });
  if(error) back("Não foi possível adicionar: "+error.message,groupId);
  revalidatePath("/worship/instrument-groups");
  revalidatePath("/worship/schedules/new");
  back("Instrumentista adicionado ao grupo.",groupId);
 }
 const [{data:group},{data:membership},{data:profile}]=await Promise.all([
  supabase.from("worship_instrument_groups").select("id").eq("id",groupId).eq("active",true).maybeSingle(),
  supabase.from("network_memberships").select("id,status,network_id").eq("id",membershipId).maybeSingle(),
  supabase.from("worship_member_profiles").select("active,roles").eq("membership_id",membershipId).maybeSingle()
 ]);
 const {data:network}=await supabase.from("networks").select("id").eq("slug","worship").maybeSingle();
 if(!group||!membership||membership.network_id!==network?.id||membership.status!=="active"||!profile?.active||!profile.roles?.includes(instrument)) back("Seleciona um integrante ativo com esse instrumento configurado.");
 const {error}=await supabase.from("worship_instrument_group_members").upsert({group_id:groupId,membership_id:membershipId,instrument},{onConflict:"group_id,membership_id,instrument"});
 if(error) back("Não foi possível adicionar: "+error.message,groupId);
 revalidatePath("/worship/instrument-groups");
 revalidatePath("/worship/schedules/new");
 back("Instrumentista adicionado ao grupo.",groupId);
}
export async function removeInstrumentGroupMember(form:FormData){
 const supabase=await leader();
 const groupId=String(form.get("groupId")??"");
 const membershipId=String(form.get("membershipId")??"");
 if(!membershipId||!groupId) back("Seleciona um integrante e uma banda válidos.",groupId);
 const {error,count}=membershipId.startsWith("person:")
  ?await supabase.from("worship_instrument_group_people").delete({count:"exact"}).eq("group_id",groupId).eq("person_id",membershipId.slice(7))
  :await supabase.from("worship_instrument_group_members").delete({count:"exact"}).eq("group_id",groupId).eq("membership_id",membershipId);
 if(error) back("Não foi possível retirar: "+error.message,groupId);
 if(!count) back("A composição da banda mudou. Confirma a lista atual.",groupId);
 revalidatePath("/worship/instrument-groups");
 revalidatePath("/worship/schedules/new");
 back("Instrumentista retirado do grupo.",groupId);
}

export async function saveBandFormation(form:FormData){
 const supabase=await leader();
 const name=String(form.get("name")??"").trim();
 const index=Number(form.get("index"));
 if(name.length<2||name.length>80||!Number.isInteger(index)||index<0||index>=4) back("Indica um nome e uma proposta válidos.");
 const {data:people,error}=await supabase.from("worship_backup_roster").select("identity,display_name,group_code,roles").order("display_name");
 if(error) back(error.message);
 const suggestion=suggestBandGroups(people??[],4,formationSeed(form.get("seed")))[index];
 const formation=suggestion?.lineup.map(({person,instrument})=>({identity:person.identity,instrument}));
 if(!formation||JSON.stringify(formation)!==form.get("formation")) back("A equipa mudou. Volta a gerar as combinações.");
 const {data,error:saveError}=await supabase.rpc("save_worship_band_formation",{p_name:name,p_formation:formation});
 if(saveError) back(saveError.code==="23505"?"Já existe uma banda com esse nome.":saveError.message);
 revalidatePath("/worship/instrument-groups");
 revalidatePath("/worship/schedules/new");
 revalidatePath("/worship/rotacao");
 back("Combinação guardada como grupo de banda.",data);
}
