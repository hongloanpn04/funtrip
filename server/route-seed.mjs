// Tạo tuyến, giá cơ sở và chuyến xe cho MỌI cặp bến (đi và về), trừ đi tới chính nó.
// Dùng chung cho scripts/seed-all-routes.mjs và cho máy chủ (instrumentation.ts), để
// database trên Render tự có dữ liệu sau mỗi lần deploy mà không cần chạy lệnh thủ công.
// Chạy lại an toàn: chỉ thêm tuyến còn thiếu, tôn trọng tuyến đang tạm ngưng, và chỉ
// lên lịch tiếp cho chiều sắp hết chuyến (nối tiếp sau chuyến cuối, dùng lại xe và tài xế cũ).

// Tọa độ gần đúng của các bến, dùng để ước lượng quãng đường cho tuyến mới.
export const STATIONS={
  'Bến xe Miền Đông':[10.8146,106.7108],'Bến xe Miền Tây':[10.7406,106.6188],'Bến xe Vũng Tàu':[10.3487,107.0798],
  'Bến xe Cần Thơ':[10.0080,105.7580],'Bến xe Đà Lạt':[11.9285,108.4447],'Bến xe Nha Trang':[12.2557,109.1717],
  'Bến xe Đà Nẵng':[16.0596,108.1736],'Bến xe Huế':[16.4520,107.5970],'Bến xe Mỹ Đình':[21.0285,105.7787],
  'Bến xe Gia Lâm':[21.0485,105.8778],'Bến xe Vĩnh Niệm':[20.8327,106.6730],'Bến xe Sa Pa':[22.3364,103.8438],
  'Bến xe Cao Lãnh':[10.4560,105.6340],
};
const key=s=>s.normalize('NFC').trim().toLowerCase();
const coords=new Map(Object.entries(STATIONS).map(([n,c])=>[key(n),c]));
const HOURS=[6,7,8,9,13,15,19,20,21];
const FIRST=['Nguyễn','Trần','Lê','Phạm','Hoàng','Vũ','Đặng','Bùi','Đỗ','Hồ','Ngô','Dương'];
const MIDDLE=['Văn','Minh','Quốc','Thanh','Hữu','Đức','Gia','Công'];
const LAST=['Hải','Long','Sơn','Tùng','Phong','Kiên','Thắng','Hiếu','Lâm','Trí','Cường','Dũng','Khôi','Nghĩa','Quân'];
const VEHICLE={'Ghế ngồi':{seats:45,floors:1,perKm:650},'Limousine':{seats:24,floors:1,perKm:800},'Giường nằm':{seats:40,floors:2,perKm:750}};
const HOUR=3600000,DAY=24*HOUR;
// Một chiều còn chuyến xa hơn số ngày này thì chưa cần lên lịch thêm.
const REFILL_DAYS=7;

function roadKm(a,b){
  const [la1,lo1]=a,[la2,lo2]=b,r=Math.PI/180;
  const h=Math.sin((la2-la1)*r/2)**2+Math.cos(la1*r)*Math.cos(la2*r)*Math.sin((lo2-lo1)*r/2)**2;
  return Math.max(10,Math.round(12742*Math.asin(Math.sqrt(h))*1.3/5)*5);
}
const minutesFor=km=>Math.ceil((km/55*60+20)/15)*15;
const typeFor=km=>km>=400?'Giường nằm':km>=150?'Limousine':'Ghế ngồi';
const fareFor=(km,type)=>Math.max(60000,Math.round((50000+km*VEHICLE[type].perKm)/10000)*10000);
// 00:00 giờ Việt Nam (+07) của ngày sau thời điểm t.
const nextVnDay=t=>{const v=new Date(t+7*HOUR);return Date.UTC(v.getUTCFullYear(),v.getUTCMonth(),v.getUTCDate()+1)-7*HOUR;};

/**
 * @param {import('pg').ClientBase} db một kết nối riêng (không phải Pool).
 * @param {{days?:number}} [options] số ngày tính từ ngày mai cần có chuyến.
 * @returns {Promise<null|{stations:number,routes:number,fares:number,vehicles:number,drivers:number,trips:number}>} null nếu tiến trình khác đang chạy.
 */
export async function seedAllRoutes(db,{days=30}={}){
  await db.query('BEGIN');
  try{
    // Nhiều máy chủ khởi động cùng lúc: chỉ một tiến trình được chạy.
    if(!(await db.query("SELECT pg_try_advisory_xact_lock(hashtext('funtrip:seed-all-routes')) AS ok")).rows[0].ok){await db.query('ROLLBACK');return null;}
    await db.query('LOCK TABLE public.tuyen_duong, public.gia_co_so, public.phuong_tien, public.tai_xe, public.chuyen_xe IN SHARE ROW EXCLUSIVE MODE');
    const next=async(table,column,prefix)=>Number((await db.query(`SELECT coalesce(max(substring(${column} from $1)::numeric),0) AS n FROM public.${table}`,[`^${prefix}([0-9]+)$`])).rows[0].n);
    let nRoute=await next('tuyen_duong','ma_tuyen','T'),nFare=await next('gia_co_so','ma_gia','G'),nVehicle=await next('phuong_tien','ma_xe','X'),nDriver=await next('tai_xe','ma_tai_xe','TX'),nTrip=await next('chuyen_xe','ma_chuyen','CX');
    const code=(p,n)=>p+String(n).padStart(3,'0');

    const routes=(await db.query("SELECT ma_tuyen id,btrim(diem_di) \"from\",btrim(diem_den) \"to\",quang_duong_km::float8 km,thoi_gian_phut minutes,trang_thai='Đang hoạt động' active FROM public.tuyen_duong ORDER BY ma_tuyen")).rows;
    const fares=new Set((await db.query('SELECT ma_tuyen,loai_xe FROM public.gia_co_so')).rows.map(r=>r.ma_tuyen+'|'+r.loai_xe));
    const lastTrip=new Map((await db.query("SELECT ma_tuyen,max(gio_xuat_ben) last FROM public.chuyen_xe WHERE trang_thai='Đã lên lịch' AND gio_xuat_ben>now() GROUP BY ma_tuyen")).rows.map(r=>[r.ma_tuyen,new Date(r.last).getTime()]));
    const plates=new Set((await db.query('SELECT bien_so FROM public.phuong_tien')).rows.map(r=>r.bien_so));
    const phones=new Set((await db.query('SELECT so_dien_thoai FROM public.tai_xe')).rows.map(r=>r.so_dien_thoai));

    const names=new Map();
    for(const r of routes)if(r.active)for(const s of [r.from,r.to])if(!names.has(key(s)))names.set(key(s),s);
    for(const s of Object.keys(STATIONS))if(!names.has(key(s)))names.set(key(s),s);
    const stations=[...names.values()].sort((a,b)=>a.localeCompare(b,'vi'));
    const unknown=stations.filter(s=>!coords.has(key(s)));
    if(unknown.length)console.warn('Bỏ qua bến chưa có tọa độ:',unknown.join(', '));
    const known=stations.filter(s=>coords.has(key(s)));
    // Ưu tiên tuyến đang hoạt động; tuyến tạm ngưng vẫn được tính là đã có để không tạo trùng.
    const find=(a,b)=>routes.find(r=>r.active&&key(r.from)===key(a)&&key(r.to)===key(b))??routes.find(r=>key(r.from)===key(a)&&key(r.to)===key(b));

    const added={stations:known.length,routes:0,fares:0,vehicles:0,drivers:0,trips:0};
    async function ensureRoute(a,b,km,minutes){
      let r=find(a,b);if(r)return r;
      r={id:code('T',++nRoute),from:a,to:b,km,minutes,active:true};
      await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut) VALUES($1,$2,$3,$4,$5,$6)',[r.id,`${a} - ${b}`,a,b,km,minutes]);
      routes.push(r);added.routes++;return r;
    }
    async function ensureFare(r,type){
      if(fares.has(r.id+'|'+type))return;
      await db.query("INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,pham_vi_ghe,so_tien) VALUES($1,$2,$3,'Tất cả',$4)",[code('G',++nFare),r.id,type,fareFor(r.km,type)]);
      fares.add(r.id+'|'+type);added.fares++;
    }
    async function newVehicle(type){
      const id=code('X',++nVehicle);let plate,i=nVehicle;
      do{plate=`51B-${String(500+Math.floor(i/100)).padStart(3,'0')}.${String(i%100).padStart(2,'0')}`;i+=1000;}while(plates.has(plate));
      plates.add(plate);
      await db.query('INSERT INTO public.phuong_tien(ma_xe,bien_so,loai_xe,so_cho,so_tang) VALUES($1,$2,$3,$4,$5)',[id,plate,type,VEHICLE[type].seats,VEHICLE[type].floors]);added.vehicles++;return id;
    }
    async function newDriver(){
      const id=code('TX',++nDriver),n=nDriver;let phone,i=n;
      do{phone='0892'+String(i).padStart(6,'0');i+=100000;}while(phones.has(phone));
      phones.add(phone);
      const name=`${FIRST[n%FIRST.length]} ${MIDDLE[Math.floor(n/3)%MIDDLE.length]} ${LAST[Math.floor(n/7)%LAST.length]}`;
      await db.query("INSERT INTO public.tai_xe(ma_tai_xe,ho_ten,so_dien_thoai,hang_bang_lai) VALUES($1,$2,$3,'E')",[id,name,phone]);added.drivers++;return id;
    }
    // Xe và tài xế đã chạy chiều đi gần nhất, xếp theo lượt chạy cũ nhất trước để nối tiếp đúng vòng quay.
    async function previousFleet(route,type,size){
      const rows=(await db.query(`SELECT c.ma_xe,c.ma_tai_xe,max(c.gio_xuat_ben) last FROM public.chuyen_xe c
        JOIN public.phuong_tien x ON x.ma_xe=c.ma_xe AND x.loai_xe=$2 AND x.trang_thai='Sẵn sàng'
        JOIN public.tai_xe t ON t.ma_tai_xe=c.ma_tai_xe AND t.trang_thai='Đang hoạt động'
        WHERE c.ma_tuyen=$1 AND c.trang_thai='Đã lên lịch' GROUP BY 1,2 ORDER BY last DESC LIMIT $3`,[route.id,type,size])).rows;
      return rows.reverse().map(r=>[r.ma_xe,r.ma_tai_xe]);
    }

    const now=Date.now(),tomorrow=nextVnDay(now),horizon=tomorrow+days*DAY;
    let pairIndex=0;const tripRows=[];
    for(let i=0;i<known.length;i++)for(let j=i+1;j<known.length;j++){
      const a=known[i],b=known[j],existing=find(a,b)??find(b,a);
      const km=existing?Number(existing.km):roadKm(coords.get(key(a)),coords.get(key(b)));
      const minutes=existing?Number(existing.minutes):minutesFor(km);
      const out=await ensureRoute(a,b,km,minutes),back=await ensureRoute(b,a,km,minutes);
      const hour=HOURS[pairIndex++%HOURS.length];
      if(!out.active||!back.active)continue;
      const last=Math.max(lastTrip.get(out.id)??0,lastTrip.get(back.id)??0);
      if(last>now+REFILL_DAYS*DAY)continue;
      const startDay=last?Math.max(tomorrow,nextVnDay(last)):tomorrow;
      const type=typeFor(km);await ensureFare(out,type);await ensureFare(back,type);
      // Mỗi xe chạy đi rồi quay về (nghỉ 2 giờ giữa hai lượt); đủ xe so le từng ngày để mỗi chiều có chuyến hằng ngày.
      const leg=minutes*60000,returnGap=Math.ceil((leg+2*HOUR)/(HOUR/2))*(HOUR/2);
      const cycleDays=Math.ceil((returnGap+leg+HOUR)/DAY);
      let fleet=last?await previousFleet(out,type,cycleDays):[];
      if(fleet.length<cycleDays)fleet=[];
      while(fleet.length<cycleDays)fleet.push([await newVehicle(type),await newDriver()]);
      for(let day=startDay,d=0;day<horizon;day+=DAY,d++){
        const [vehicle,driver]=fleet[d%cycleDays],depart=day+hour*HOUR;
        for(const [route,t] of [[out,depart],[back,depart+returnGap]]){
          tripRows.push([code('CX',++nTrip),route.id,vehicle,driver,new Date(t).toISOString(),new Date(t+leg).toISOString()]);
        }
      }
    }
    // Ghi chuyến theo lô để không phải chờ hàng nghìn lượt gửi riêng lẻ.
    for(let i=0;i<tripRows.length;i+=500){
      const batch=tripRows.slice(i,i+500);
      await db.query(`INSERT INTO public.chuyen_xe(ma_chuyen,ma_tuyen,ma_xe,ma_tai_xe,gio_xuat_ben,gio_den_du_kien,trang_thai) VALUES ${batch.map((_,r)=>`($${r*6+1},$${r*6+2},$${r*6+3},$${r*6+4},$${r*6+5},$${r*6+6},'Đã lên lịch')`).join(',')}`,batch.flat());
      added.trips+=batch.length;
    }
    await db.query('COMMIT');
    return added;
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
