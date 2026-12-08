"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAccessContext } from "@/lib/auth";
import { vocalGroupCode } from "@/lib/worship-groups";

const validId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function setWorshipMemberAccess(formData: FormData) {
  const ctx = await getAccessContext();
  const personId = String(formData.get("personId") ?? "");
  const membershipId = String(formData.get("membershipId") ?? "");
  const target = personId || membershipId;
  const active = String(formData.get("active") ?? "");
  const group = String(formData.get("returnGroup") ?? "");

  const result = (message: string): never => {
    const params = new URLSearchParams({ message });
    if (validId.test(target)) params.set("member", personId ? "person:" + target : target);
    if (vocalGroupCode.test(group)) params.set("group", group);
    redirect("/worship/team?" + params.toString() + (personId ? "#pre-registered" : "#members"));
  };

  if (!ctx.isAdmin) return result("Só o Administrador Geral pode ativar ou desativar integrantes.");
  if (!validId.test(target) || Boolean(personId && membershipId) || !["true", "false"].includes(active)) {
    return result("Seleciona um integrante e um estado válidos.");
  }

  const { error } = await ctx.supabase.rpc("set_worship_member_access", {
    p_active: active === "true",
    p_person_id: personId || null,
    p_membership_id: membershipId || null,
  });
  if (error) return result(error.message);

  revalidatePath("/worship/team");
  revalidatePath("/worship");
  revalidatePath("/worship/schedules/new");
  revalidatePath("/worship/substitutions");
  if (personId) return result(active === "true" ? "Pré-cadastro ativado." : "Pré-cadastro desativado.");
  return result(active === "true" ? "Acesso ao Louvor ativado." : "Acesso ao Louvor desativado.");
}
