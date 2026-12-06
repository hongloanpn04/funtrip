// Catalogue timestamps without an offset are Vietnam local time, independent of the browser zone.
export function journeyTime(value:string) {
 return Date.parse(value+(/(?:Z|[+-]\d{2}:?\d{2})$/.test(value)?'':'+07:00'));
}
export function journeyArrival(depart:string,arrive:string,duration:number) {
 return Math.max(journeyTime(arrive),journeyTime(depart)+duration*60000);
}
export function vietnamDateAt(time:number) {
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(time));
}
export function sameRoundTripSeatType(out?:{type:string},back?:{type:string}) {
 if(!out||!back)return false;
 const key=(value:string)=>value.normalize('NFC').trim().toLocaleLowerCase('vi');
 return !!key(out.type)&&key(out.type)===key(back.type);
}
