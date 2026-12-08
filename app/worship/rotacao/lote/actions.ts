"use server";

import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {getAccessContext} from "@/lib/auth";
import {readBatchSettings} from "./settings";

export async function createScheduleBatch(form:FormData){
  const ctx=await getAccessContext();
  if(!ctx.isAdmin&&!ctx.isWorshipLeader) redirect("/worship");
  const settings=readBatchSettings(name=>String(form.get(name)??""),name=>form.getAll(name).map(String));
  const result=(message:string)=>redirect("/worship/rotacao/lote?message="+encodeURIComponent(message));
  if(!settings) return result("Revê o mês, os horários e os grupos antes de criar as escalas.");
  const {data,error}=await ctx.supabase.rpc("create_worship_batch",settings);
  if(error) return result(error.message);
  revalidatePath("/worship");
  revalidatePath("/worship/calendar");
  return result(data.created+" escalas criadas em rascunho · "+data.skipped+" cultos já existentes · "+data.participants+" participações adicionadas.");
}
