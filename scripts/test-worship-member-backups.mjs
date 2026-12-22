import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {groupMemberBackups} from "../lib/worship-member-backups.ts";

const row=(backup_name,backup_group,ready,role,priority)=>({backup_name,backup_group,ready,role,priority});
const rows=[
  row("Pessoa B","B",true,"backing_vocal",1),
  row("Pessoa C","C",false,"backing_vocal",2),
  row("Pessoa D","D",true,"backing_vocal",3),
  row("Pessoa B","B",true,"cantor_principal",1),
  row("Pessoa C","C",false,"cantor_principal",3),
  row("Pessoa D","D",true,"cantor_principal",2),
  row("Pessoa B","B",true,"ministro",1),
  row("Pessoa C","C",false,"ministro",2),
  row("Pessoa D","D",true,"ministro",3),
];
const cards=groupMemberBackups(rows);
assert.deepEqual(cards.map(({name,group,ready,functions})=>[name,group,ready,functions.map(({role,priority})=>[role,priority])]),[
  ["Pessoa B","B",true,[["backing_vocal",1],["cantor_principal",1],["ministro",1]]],
  ["Pessoa C","C",false,[["backing_vocal",2],["cantor_principal",3],["ministro",2]]],
  ["Pessoa D","D",true,[["backing_vocal",3],["cantor_principal",2],["ministro",3]]],
]);
assert.deepEqual(groupMemberBackups([]),[]);
assert.equal(groupMemberBackups([rows[0],rows[0]]).length,1);
assert.equal(groupMemberBackups([rows[0],row("Pessoa B","C",true,"ministro",1)]).length,2);
assert.equal(groupMemberBackups([rows[0],row("Pessoa B","B",false,"ministro",1)]).length,2);
const homonyms=groupMemberBackups([rows[0],row("Pessoa B","B",true,"backing_vocal",2),rows[6]]);
assert.equal(homonyms.length,3);
assert.equal(new Set(homonyms.map(card=>card.key)).size,3);
assert.match(readFileSync(new URL("../app/worship/page.tsx",import.meta.url),"utf8"),/scheduleQuery[.]gte[\s\S]*?[.]order\("starts_at"\)[.]limit\(100\)/);
console.log("Member backup cards: grouping, per-role priority, activation and collision fallback verified");
