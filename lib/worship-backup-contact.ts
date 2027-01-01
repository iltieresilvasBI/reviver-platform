export const DIRECT_BACKUP_WHATSAPP = "WhatsApp direto";

type BackupContact = {
  phone: string | null | undefined;
  optIn: boolean;
  preference: string | null | undefined;
  title: string;
  startsAt: string;
  role: string;
};

export function directBackupWhatsAppLink(contact: BackupContact): string | null {
  if (!contact.optIn || contact.preference !== DIRECT_BACKUP_WHATSAPP) return null;
  const raw = String(contact.phone ?? "").trim();
  if (!/^(?:\+|00)?[\d ()-]+$/.test(raw)) return null;
  const compact = raw.replace(/[ ()-]/g, "");
  const international = compact.startsWith("+") ? compact.slice(1) : compact.startsWith("00") ? compact.slice(2) : /^351\d{9}$/.test(compact) ? compact : "";
  if (!/^[1-9]\d{7,14}$/.test(international)) return null;
  const startsAt = new Date(contact.startsAt);
  if (!Number.isFinite(startsAt.getTime())) return null;
  const date = new Intl.DateTimeFormat("pt-PT", {
    dateStyle: "full", timeStyle: "short", timeZone: "Europe/Lisbon"
  }).format(startsAt);
  const message = [
    "Olá! Preciso de uma substituição no Ministério de Louvor Reviver.",
    "Culto: " + contact.title,
    "Data: " + date,
    "Função: " + contact.role,
    "Podes substituir? O pedido já está registado. Por favor, confirma no Portal Reviver:",
    "https://reviver-platform.iltieresilvas.workers.dev/worship/substitutions?view=mine#backup-offers",
    "Obrigado!"
  ].join("\n");
  return "https://wa.me/" + international + "?text=" + encodeURIComponent(message);
}
