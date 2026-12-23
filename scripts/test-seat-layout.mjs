import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const mod={exports:{}};
new Function('module','exports',ts.transpileModule(fs.readFileSync('app/admin/_lib/operations.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(mod,mod.exports);
const {seatCodesByFloor,seatPosition}=mod.exports;
for(let count=1;count<=50;count++){
  const rows=new Map(),positions=new Set();
  for(let i=0;i<count;i++){
    const {row,col}=seatPosition(i,count),key=row+':'+col;
    assert.ok(!positions.has(key));positions.add(key);
    if(!rows.has(row))rows.set(row,[]);
    rows.get(row).push(col);
  }
  for(const cols of rows.values())assert.ok(cols.includes(2),'Every row has a middle seat.');
  if(count>=3)assert.deepEqual(rows.get(Math.max(...rows.keys())),[1,2,3],'The back row always has three seats.');
}
for(let capacity=6;capacity<=50;capacity++){
  const single=seatCodesByFloor(capacity,1).flat();
  const decks=seatCodesByFloor(capacity,2);
  assert.equal(decks.length,2);
  assert.ok(decks.every(deck=>deck.length>=3));
  assert.equal(single.length,capacity);
  assert.equal(decks.flat().length,capacity);
  assert.equal(new Set(decks.flat()).size,capacity);
  assert.ok(single.every((seat,index)=>seat===String(index+1).padStart(2,'0')),'Single-deck seat IDs stay unchanged.');
}
assert.deepEqual(seatCodesByFloor(6,2),[['A01','A02','A03'],['B01','B02','B03']]);
console.log('PASS: one/two decks preserve seat-code conventions and capacity; middle seats remain filled, back rows have three seats, no duplicate positions.');
