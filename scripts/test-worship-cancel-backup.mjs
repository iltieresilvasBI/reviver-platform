import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const page=source("app/worship/substitutions/page.tsx");
assert.match(page,/const canCancel=membership\?\.status==="active"&&existing\?\.status==="requested"&&existing\.requested_by_membership_id===membership\.id/);
assert.match(page,/\{canCancel&&<details/);
assert.match(page,/<summary className="button">Cancelar pedido<\/summary>/);
assert.match(page,/Confirmar cancelamento/);
assert.match(page,/action=\{cancelAutomaticSubstitution\}/);
assert.match(page,/Último pedido cancelado/);
const action=source("app/worship/substitutions/actions.ts");
assert.match(action,/supabase\.rpc\("cancel_worship_backup_request",\{p_request_id:requestId\}\)/);
assert.match(action,/Pedido cancelado\. A escala continua contigo/);
const migration=source("supabase/migrations/20270101115906_worship_cancel_backup_request_scoped.sql");
for(const guard of ["auth.uid()", "m.user_id=v_uid and m.status='active'", "r.requested_by_membership_id=v_member and r.status='requested'", "for update of o nowait", "for update of r nowait", "status='cancelled'", "status='expired'", "'request_cancelled'", "security invoker", "revoke all on function public.cancel_worship_backup_request(uuid) from public, anon, authenticated"]){
  assert.ok(migration.includes(guard),"Missing cancellation guard: "+guard);
}
assert.doesNotMatch(migration,/update public\.worship_schedule_members/i);
assert.doesNotMatch(migration,/delete from public\.worship_substitution/i);
console.log("PASS: pending cancellation only for own request; explicit confirmation, expired offers, history preserved and no schedule change.");
