import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
assert.match(source("app/worship/substitutions/page.tsx"), /Registar e abrir WhatsApp/, "The member can register and open the selected backup's direct WhatsApp");
const { directBackupWhatsAppLink } = await import("../lib/worship-backup-contact.ts");
const input = { phone: "+351 912 345 678", optIn:true, preference:"WhatsApp direto", title:"Culto de terça-feira", startsAt:"2027-01-12T20:00:00Z", role:"Piano" };
const link=directBackupWhatsAppLink(input);
assert.ok(link);
const url=new URL(link);
assert.equal(url.origin,"https://wa.me");
assert.equal(url.pathname,"/351912345678");
assert.match(url.searchParams.get("text"), /Culto de terça-feira/);
assert.match(url.searchParams.get("text"), /Piano/);
assert.match(url.searchParams.get("text"), /confirma.*Portal/i);
assert.equal(directBackupWhatsAppLink({...input,optIn:false}),null);
assert.equal(directBackupWhatsAppLink({...input,preference:"WhatsApp"}),null);
assert.equal(directBackupWhatsAppLink({...input,phone:"912345678"}),null);
assert.equal(directBackupWhatsAppLink({...input,phone:""}),null);
assert.equal(directBackupWhatsAppLink({...input,phone:"+351912345678?unexpected"}),null);
assert.match(source("app/worship/substitutions/actions.ts"), /create_worship_backup_request/);
assert.match(source("app/worship/substitutions/actions.ts"), /my_worship_direct_backup_contact/);
assert.doesNotMatch(source("app/worship/substitutions/actions.ts"), /createAdminClient/);
const migration=source("supabase/migrations/20270101114616_worship_direct_backup_contact_scoped.sql");
for(const guard of ["owner_m.user_id=auth.uid()", "r.status='requested'", "consent.communication_opt_in is true", "consent.communication_preference='WhatsApp direto'", "my_worship_substitution_candidates()", "o.status='pending'", "security invoker", "revoke all on function public.my_worship_direct_backup_contact(uuid) from public, anon, authenticated"]){
  assert.ok(migration.includes(guard), "Missing contact security guard: "+guard);
}
console.log("PASS: direct WhatsApp message with consent, no guessed number, no automatic send, scoped request.");
