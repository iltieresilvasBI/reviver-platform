"use server";
import {getAccessContext} from "@/lib/auth";
import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";

function back(message:string):never{
 redirect("/worship/instrument-groups?message="+encodeURIComponent(message));
}
async function leader(){
 const ctx=await getAccessContext();
 if(!ctx.isAdmin&&!ctx.isWorshipLeader) back("Acesso reservado à liderança.");
 return ctx.supabase;
}
const instruments=["violao","guitarra","baixo","bateria","teclado"];
export async function createInstrumentGroup(form:FormData){
 const supabase=await leader();
 const name=String(form.get("name")??"").trim();
 if(name.length<2||name.length>80) back("Indica um nome entre 2 e 80 caracteres.");
 const {error}=await supabase.from("worship_instrument_groups").insert({name,active:true});
 if(error) back("Não foi possível criar o grupo: "+error.message);
 revalidatePath("/worship/instrument-groups");
 revalidatePath("/worship/schedules/new");
 back("Grupo de instrumentistas criado.");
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
  if(error) back("Não foi possível adicionar: "+error.message);
  revalidatePath("/worship/instrument-groups");
  revalidatePath("/worship/schedules/new");
  back("Instrumentista adicionado ao grupo.");
 }
 const [{data:group},{data:membership},{data:profile}]=await Promise.all([
  supabase.from("worship_instrument_groups").select("id").eq("id",groupId).eq("active",true).maybeSingle(),
  supabase.from("network_memberships").select("id,status,network_id").eq("id",membershipId).maybeSingle(),
  supabase.from("worship_member_profiles").select("active,roles").eq("membership_id",membershipId).maybeSingle()
 ]);
 const {data:network}=await supabase.from("networks").select("id").eq("slug","worship").maybeSingle();
 if(!group||!membership||membership.network_id!==network?.id||membership.status!=="active"||!profile?.active||!profile.roles?.includes(instrument)) back("Seleciona um integrante ativo com esse instrumento configurado.");
 const {error}=await supabase.from("worship_instrument_group_members").upsert({group_id:groupId,membership_id:membershipId,instrument},{onConflict:"group_id,membership_id,instrument"});
 if(error) back("Não foi possível adicionar: "+error.message);
 revalidatePath("/worship/instrument-groups");
 revalidatePath("/worship/schedules/new");
 back("Instrumentista adicionado ao grupo.");
}
export async function removeInstrumentGroupMember(form:FormData){
 const supabase=await leader();
 const groupId=String(form.get("groupId")??"");
 const membershipId=String(form.get("membershipId")??"");
 const instrument=String(form.get("instrument")??"");
 if(!instruments.includes(instrument)) back("Instrumento inválido.");
 const {error}=membershipId.startsWith("person:")
  ?await supabase.from("worship_instrument_group_people").delete().eq("group_id",groupId).eq("person_id",membershipId.slice(7)).eq("instrument",instrument)
  :await supabase.from("worship_instrument_group_members").delete().eq("group_id",groupId).eq("membership_id",membershipId).eq("instrument",instrument);
 if(error) back("Não foi possível retirar: "+error.message);
 revalidatePath("/worship/instrument-groups");
 revalidatePath("/worship/schedules/new");
 back("Instrumentista retirado do grupo.");
}
