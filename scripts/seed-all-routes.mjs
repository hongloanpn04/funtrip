// Tạo tuyến, giá cơ sở và chuyến xe cho MỌI cặp bến (đi và về), trừ đi tới chính nó.
// Chạy: npm run db:all-routes            (mặc định lên lịch 30 ngày tới)
//       npm run db:all-routes -- --days=45
// Chạy lại an toàn: chỉ thêm tuyến còn thiếu, chỉ lên lịch cho chiều chưa có chuyến sắp chạy.
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);require('@next/env').loadEnvConfig(process.cwd());
const {Client}=require('pg');

// Tọa độ gần đúng của các bến, dùng để ước lượng quãng đường cho tuyến mới.
const STATIONS={
  'Bến xe Miền Đông':[10.8146,106.7108],'Bến xe Miền Tây':[10.7406,106.6188],'Bến xe Vũng Tàu':[10.3487,107.0798],
  'Bến xe Cần Thơ':[10.0080,105.7580],'Bến xe Đà Lạt':[11.9285,108.4447],'Bến xe Nha Trang':[12.2557,109.1717],
  'Bến xe Đà Nẵng':[16.0596,108.1736],'Bến xe Huế':[16.4520,107.5970],'Bến xe Mỹ Đình':[21.0285,105.7787],
  'Bến xe Gia Lâm':[21.0485,105.8778],'Bến xe Vĩnh Niệm':[20.8327,106.6730],'Bến xe Sa Pa':[22.3364,103.8438],
};
const key=s=>s.normalize('NFC').trim().toLowerCase();
const coords=new Map(Object.entries(STATIONS).map(([n,c])=>[key(n),c]));
const days=Number(process.argv.find(a=>a.startsWith('--days='))?.slice(7)??30);
const HOURS=[6,7,8,9,13,15,19,20,21];
const FIRST=['Nguyễn','Trần','Lê','Phạm','Hoàng','Vũ','Đặng','Bùi','Đỗ','Hồ','Ngô','Dương'];
const MIDDLE=['Văn','Minh','Quốc','Thanh','Hữu','Đức','Gia','Công'];
const LAST=['Hải','Long','Sơn','Tùng','Phong','Kiên','Thắng','Hiếu','Lâm','Trí','Cường','Dũng','Khôi','Nghĩa','Quân'];
const VEHICLE={'Ghế ngồi':{seats:45,floors:1,perKm:650},'Limousine':{seats:24,floors:1,perKm:800},'Giường nằm':{seats:40,floors:2,perKm:750}};

function roadKm(a,b){
  const [la1,lo1]=a,[la2,lo2]=b,r=Math.PI/180;
  const h=Math.sin((la2-la1)*r/2)**2+Math.cos(la1*r)*Math.cos(la2*r)*Math.sin((lo2-lo1)*r/2)**2;
  return Math.max(10,Math.round(12742*Math.asin(Math.sqrt(h))*1.3/5)*5);
}
const minutesFor=km=>Math.ceil((km/55*60+20)/15)*15;
const typeFor=km=>km>=400?'Giường nằm':km>=150?'Limousine':'Ghế ngồi';
const fareFor=(km,type)=>Math.max(60000,Math.round((50000+km*VEHICLE[type].perKm)/10000)*10000);
const HOUR=3600000;

const db=new Client();
await db.connect();
try{
  await db.query('BEGIN');
  await db.query('LOCK TABLE public.tuyen_duong, public.gia_co_so, public.phuong_tien, public.tai_xe, public.chuyen_xe IN SHARE ROW EXCLUSIVE MODE');
  const next=async(table,column,prefix)=>Number((await db.query(`SELECT coalesce(max(substring(${column} from $1)::numeric),0) AS n FROM public.${table}`,[`^${prefix}([0-9]+)$`])).rows[0].n);
  let nRoute=await next('tuyen_duong','ma_tuyen','T'),nFare=await next('gia_co_so','ma_gia','G'),nVehicle=await next('phuong_tien','ma_xe','X'),nDriver=await next('tai_xe','ma_tai_xe','TX'),nTrip=await next('chuyen_xe','ma_chuyen','CX');
  const code=(p,n)=>p+String(n).padStart(3,'0');

  const routes=(await db.query("SELECT ma_tuyen id,btrim(diem_di) \"from\",btrim(diem_den) \"to\",quang_duong_km::float8 km,thoi_gian_phut minutes FROM public.tuyen_duong WHERE trang_thai='Đang hoạt động' ORDER BY ma_tuyen")).rows;
  const names=new Map();
  for(const r of routes)for(const s of [r.from,r.to])if(!names.has(key(s)))names.set(key(s),s);
  for(const s of Object.keys(STATIONS))if(!names.has(key(s)))names.set(key(s),s);
  const stations=[...names.values()].sort((a,b)=>a.localeCompare(b,'vi'));
  const unknown=stations.filter(s=>!coords.has(key(s)));
  if(unknown.length)console.warn('Bỏ qua bến chưa có tọa độ trong script:',unknown.join(', '));
  const known=stations.filter(s=>coords.has(key(s)));
  const find=(a,b)=>routes.find(r=>key(r.from)===key(a)&&key(r.to)===key(b));

  let addedRoutes=0,addedFares=0,addedVehicles=0,addedDrivers=0,addedTrips=0,plates=new Set((await db.query('SELECT bien_so FROM public.phuong_tien')).rows.map(r=>r.bien_so));
  let phones=new Set((await db.query('SELECT so_dien_thoai FROM public.tai_xe')).rows.map(r=>r.so_dien_thoai));
  async function ensureRoute(a,b,km,minutes){
    let r=find(a,b);if(r)return r;
    r={id:code('T',++nRoute),from:a,to:b,km,minutes};
    await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1,$2,$3,$4,$5,$6)',[r.id,`${a} - ${b}`,a,b,km,minutes]);
    routes.push(r);addedRoutes++;return r;
  }
  async function ensureFare(r,type){
    const exists=await db.query('SELECT 1 FROM public.gia_co_so WHERE ma_tuyen=$1 AND loai_xe=$2',[r.id,type]);
    if(exists.rowCount)return;
    await db.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,pham_vi_ghe,so_tien) VALUES($1,$2,$3,'Tất cả',$4)",[code('G',++nFare),r.id,type,fareFor(r.km,type)]);addedFares++;
  }
  async function newVehicle(type){
    const id=code('X',++nVehicle);let plate,i=nVehicle;
    do{plate=`51B-${String(500+Math.floor(i/100)).padStart(3,'0')}.${String(i%100).padStart(2,'0')}`;i+=1000;}while(plates.has(plate));
    plates.add(plate);
    await db.query('INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES($1,$2,$3,$4,$5)',[id,plate,type,VEHICLE[type].seats,VEHICLE[type].floors]);addedVehicles++;return id;
  }
  async function newDriver(){
    const id=code('TX',++nDriver),n=nDriver;let phone,i=n;
    do{phone='0892'+String(i).padStart(6,'0');i+=100000;}while(phones.has(phone));
    phones.add(phone);
    const name=`${FIRST[n%FIRST.length]} ${MIDDLE[Math.floor(n/3)%MIDDLE.length]} ${LAST[Math.floor(n/7)%LAST.length]}`;
    await db.query("INSERT INTO public.tai_xe(ma_tai_xe,ho_ten,so_dien_thoai,hang_bang_lai) VALUES($1,$2,$3,'E')",[id,name,phone]);addedDrivers++;return id;
  }
  const hasFutureTrips=async r=>(await db.query("SELECT 1 FROM public.chuyen_xe WHERE ma_tuyen=$1 AND trang_thai='Đã lên lịch' AND gio_xuat_ben>now() LIMIT 1",[r.id])).rowCount>0;
  // Ngày mai theo giờ Việt Nam, 00:00 +07.
  const vnNow=new Date(Date.now()+7*HOUR),startDay=Date.UTC(vnNow.getUTCFullYear(),vnNow.getUTCMonth(),vnNow.getUTCDate()+1)-7*HOUR;

  let pairIndex=0;const tripRows=[];
  for(let i=0;i<known.length;i++)for(let j=i+1;j<known.length;j++){
    const a=known[i],b=known[j],existing=find(a,b)??find(b,a);
    const km=existing?Number(existing.km):roadKm(coords.get(key(a)),coords.get(key(b)));
    const minutes=existing?Number(existing.minutes):minutesFor(km);
    const out=await ensureRoute(a,b,km,minutes),back=await ensureRoute(b,a,km,minutes);
    const hour=HOURS[pairIndex++%HOURS.length];
    if(await hasFutureTrips(out)&&await hasFutureTrips(back))continue;
    const type=typeFor(km);await ensureFare(out,type);await ensureFare(back,type);
    // Mỗi xe chạy đi rồi quay về (nghỉ 2 giờ giữa hai lượt); đủ xe so le từng ngày để mỗi chiều có chuyến hằng ngày.
    const leg=minutes*60000,returnGap=Math.ceil((leg+2*HOUR)/(HOUR/2))*(HOUR/2);
    const cycleDays=Math.ceil((returnGap+leg+HOUR)/(24*HOUR));
    const fleet=[];for(let k=0;k<cycleDays;k++)fleet.push([await newVehicle(type),await newDriver()]);
    for(let d=0;d<days;d++){
      const [vehicle,driver]=fleet[d%cycleDays],depart=startDay+d*24*HOUR+hour*HOUR;
      for(const [route,t] of [[out,depart],[back,depart+returnGap]]){
        tripRows.push([code('CX',++nTrip),route.id,vehicle,driver,new Date(t).toISOString(),new Date(t+leg).toISOString()]);
      }
    }
  }
  // Ghi chuyến theo lô để không phải chờ hàng nghìn lượt gửi riêng lẻ.
  for(let i=0;i<tripRows.length;i+=500){
    const batch=tripRows.slice(i,i+500);
    await db.query(`INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien,trang_thai) VALUES ${batch.map((_,r)=>`($${r*6+1},$${r*6+2},$${r*6+3},$${r*6+4},$${r*6+5},$${r*6+6},'Đã lên lịch')`).join(',')}`,batch.flat());
    addedTrips+=batch.length;
  }
  await db.query('COMMIT');
  console.log(`${known.length} bến → ${known.length*(known.length-1)} chiều tuyến.`);
  console.log(`Đã thêm: ${addedRoutes} tuyến, ${addedFares} giá cơ sở, ${addedVehicles} xe, ${addedDrivers} tài xế, ${addedTrips} chuyến (${days} ngày từ ngày mai).`);
}catch(e){await db.query('ROLLBACK');throw e;}finally{await db.end();}
