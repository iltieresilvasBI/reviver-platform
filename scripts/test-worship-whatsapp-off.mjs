import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { stripTypeScriptTypes } from "node:module";

const text = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const mod = { exports: {} };
const secrets = Object.fromEntries([
 "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "WHATSAPP_GRAPH_VERSION",
 "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_TEMPLATE_SCHEDULE_PUBLISHED",
 "WHATSAPP_TEMPLATE_SUBSTITUTION_REQUEST", "WHATSAPP_WEBHOOK_VERIFY_TOKEN", "WHATSAPP_APP_SECRET"
].map(key => [key, "example-not-real"]));
let touched = false;
const source = stripTypeScriptTypes(text("lib/whatsapp.ts").replace(/^import .*;$/gm, "").replace(/^export /gm, "")) +
 "\nmodule.exports={getWhatsAppConfigStatus,getWhatsAppWebhookVerifyToken,queueScheduleWhatsApp,queueSubstitutionWhatsApp,processWhatsAppOutbox,retryWhatsAppMessage};";
runInNewContext(source, {
 module: mod, exports: mod.exports, process: { env: secrets },
 createAdminClient() { touched = true; throw Error("Database should not be touched while disabled"); },
});
const api = mod.exports;
assert.equal(api.getWhatsAppConfigStatus().configured, false, "Configured credentials must not activate WhatsApp without explicit enablement");
assert.equal(api.getWhatsAppConfigStatus().webhookConfigured, false);
assert.equal(api.getWhatsAppWebhookVerifyToken(), "");
for (const flag of ["false", "", "1"]) {
 secrets.WHATSAPP_ENABLED = flag;
 assert.equal(api.getWhatsAppConfigStatus().configured, false);
}
await api.queueScheduleWhatsApp("fake", "fake");
await api.queueSubstitutionWhatsApp("fake");
await api.processWhatsAppOutbox();
await api.retryWhatsAppMessage("fake");
assert.equal(touched, false, "Disabled operations never access outbox or send");
secrets.WHATSAPP_ENABLED = "true";
assert.equal(api.getWhatsAppConfigStatus().configured, true);
assert.equal(api.getWhatsAppConfigStatus().webhookConfigured, true);
delete secrets.WHATSAPP_ACCESS_TOKEN;
assert.equal(api.getWhatsAppConfigStatus().configured, false, "Enabling alone is not enough");
assert.match(text("app/worship/substitutions/page.tsx"), /contacta diretamente/i);
assert.match(text("app/worship/page.tsx"), /contacta diretamente/i);
console.log("PASS: fail-closed WhatsApp switch, zero outbox access when off, direct backup instructions.");
