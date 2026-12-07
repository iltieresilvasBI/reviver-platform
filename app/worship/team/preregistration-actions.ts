"use server";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {getAccessContext} from "@/lib/auth";

export async function activatePreregisteredWorshipPerson(formData:FormData){
  const ctx=await getAccessContext();
  if(!ctx.isAdmin){
    redirect("/worship/team?message="+encodeURIComponent("Só um Administrador Geral pode ativar os gestores pré-cadastrados.")+"#pre-registered");
  }
  const personId=String(formData.get("personId")??"");
  if(!/^[a-f0-9-]{36}$/i.test(personId)){
    redirect("/worship/team?message="+encodeURIComponent("Pessoa inválida.")+"#pre-registered");
  }
  const {error}=await ctx.supabase.rpc("activate_preregistered_worship_person",{p_person_id:personId});
  if(error){
    const message=error.message.includes("account not found or unconfirmed")
      ?"A pessoa ainda precisa criar e confirmar a sua conta no Portal Reviver."
      :error.message.includes("person already linked")
        ?"Esta pessoa já tem acesso ativo ao portal."
        :"Não foi possível ativar o acesso: "+error.message;
    redirect("/worship/team?message="+encodeURIComponent(message)+"#pre-registered");
  }
  revalidatePath("/worship/team");
  revalidatePath("/worship");
  redirect("/worship/team?message="+encodeURIComponent("Conta ativada no Louvor. Permissões aplicadas.")+"#members");
}
