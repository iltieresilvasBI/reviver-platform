export const worshipRoles=[
  ["ministro","Ministro"],
  ["cantor_principal","Cantor principal"],
  ["backing_vocal","Backing vocal"],
  ["violao","Violão"],
  ["guitarra","Guitarra"],
  ["baixo","Baixo"],
  ["bateria","Bateria"],
  ["teclado","Teclado/Piano"],
  ["tecnico_som","Técnico de som"],
  ["iluminacao","Iluminação"],
] as const;

export const vocalRoles=["ministro","cantor_principal","backing_vocal"] as const;
export type VocalRole=(typeof vocalRoles)[number];
export const worshipRoleCodes:readonly string[]=worshipRoles.map(([code])=>code);

export function worshipRoleLabel(code:string|null|undefined,fallback="Função"){
  return worshipRoles.find(([id])=>id===code)?.[1]??code??fallback;
}

export function vocalRole(roles:string[]){
  return vocalRoles.find(role=>roles.includes(role))??null;
}
