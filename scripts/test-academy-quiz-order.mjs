import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shuffleQuizOptions } from "../lib/academy-quiz-order.ts";
const input = Object.freeze([
  Object.freeze({id:"a",label:"Primeira"}),
  Object.freeze({id:"b",label:"Segunda"}),
  Object.freeze({id:"c",label:"Terceira"}),
  Object.freeze({id:"d",label:"Quarta"}),
]);
const ids = xs=>xs.map(x=>x.id);
const one=shuffleQuizOptions(input,()=>0);
const two=shuffleQuizOptions(input,()=>0.58);
assert.notDeepEqual(ids(one),ids(two));
assert.notEqual(ids(one).indexOf("a"),ids(two).indexOf("a"));
for(const x of [one,two,shuffleQuizOptions(input),shuffleQuizOptions(input,()=>0.99)]){
  assert.deepEqual(ids(x).sort(),["a","b","c","d"]);
  const selected=x.find(o=>o.id==="a");
  assert.equal(selected,input[0]);
}
assert.deepEqual(ids(input),["a","b","c","d"]);
assert.deepEqual(shuffleQuizOptions([]),[]);
assert.deepEqual(shuffleQuizOptions(input.slice(0,1)),input.slice(0,1));
const source=readFileSync(new URL("../app/academy/[lesson]/page.tsx",import.meta.url),"utf8");
assert.match(source,/shuffleQuizOptions\(optionsByQuestion\.get\(q\.id\)\s*\?\?/);
assert.match(source,/value=\{o\.id\}/);
assert.doesNotMatch(source,/is_correct/);
console.log("Opções embaralhadas por questão; IDs, gabarito no servidor e alternativas intactos.");
