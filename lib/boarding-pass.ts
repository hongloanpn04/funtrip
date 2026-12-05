export type PassLeg={id:string;group:string|null;pair:string|null;order:number};
// The saved outbound ticket keeps the QR stable even after exchanging a seat or trip.
export function boardingPasses(legs:PassLeg[]):string[][] {
 const groups=new Map<string,PassLeg[]>();
 for(const leg of legs){const key=leg.pair??leg.id;groups.set(key,[...groups.get(key)??[],leg]);}
 return [...groups.values()].flatMap(group=>{
  const sorted=[...group].sort((a,b)=>a.order-b.order),out=sorted.find(leg=>leg.id===leg.pair);
  if(sorted.length!==2||!out||!out.group||sorted.some(leg=>leg.group!==out.group))return sorted.map(t=>[t.id]);
  return [[out.id,sorted.find(leg=>leg.id!==out.id)!.id]];
 });
}
export function boardingCode(ids:string[]) {return ids.length===2?'FTKH:'+ids.join(':'):ids[0];}
export function boardingCodeIds(code:string) {
 const value=code.trim().toUpperCase(),ids=value.startsWith('FTKH:')?value.slice(5).split(':'):[value];
 if(value.startsWith('FTKH:')&&ids.length!==2)return [];
 return ids.length<=2&&new Set(ids).size===ids.length&&ids.every(id=>/^VE(?:[0-9]+|-[A-Z0-9]+)$/.test(id))?ids:[];
}
