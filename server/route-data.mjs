// Đọc/ghi tuyến đường và giá cơ sở giữa database và file database/routes.json.
// Xuất: npm run db:export-routes. Máy chủ production tự nạp file khi khởi động (instrumentation.ts).
import {createHash} from 'node:crypto';

const key=s=>String(s).normalize('NFC').trim().toLowerCase();

/** Đọc toàn bộ tuyến và giá cơ sở thành dữ liệu cho routes.json. */
export async function exportRouteData(db){
  const routes=(await db.query('SELECT ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km::float8 AS quang_duong_km,thoi_gian_phut,trang_thai FROM public.tuyen_duong ORDER BY length(ma_tuyen),ma_tuyen')).rows;
  const fares=(await db.query('SELECT ma_tuyen,loai_xe,pham_vi_ghe,so_tien::float8 AS so_tien FROM public.gia_co_so ORDER BY loai_xe,pham_vi_ghe')).rows;
  return {tuyen:routes.map(r=>({...r,gia:fares.filter(f=>f.ma_tuyen===r.ma_tuyen).map(f=>({loai_xe:f.loai_xe,pham_vi_ghe:f.pham_vi_ghe,so_tien:f.so_tien}))}))};
}

/**
 * Nạp routes.json vào database: thêm tuyến/giá còn thiếu, cập nhật tuyến/giá đã có theo file.
 * Tuyến được nhận theo điểm đi + điểm đến (không theo mã), nên không đè lên tuyến khác trùng mã.
 * Không xóa gì. Chỉ chạy lại khi nội dung file thay đổi, để chỉnh sửa trên trang quản trị được giữ.
 * @param {import('pg').ClientBase} db một kết nối riêng (không phải Pool).
 * @returns {Promise<null|{routes:number,updatedRoutes:number,fares:number,updatedFares:number}>} null nếu không cần nạp.
 */
export async function applyRouteData(db,data){
  const hash=createHash('sha256').update(JSON.stringify(data)).digest('hex');
  await db.query('BEGIN');
  try{
    await db.query('CREATE TABLE IF NOT EXISTS public.du_lieu_da_nap (ten text PRIMARY KEY, ma_bam text NOT NULL, nap_luc timestamptz NOT NULL DEFAULT now())');
    if(!(await db.query("SELECT pg_try_advisory_xact_lock(hashtext('funtrip:seed-all-routes')) AS ok")).rows[0].ok){await db.query('ROLLBACK');return null;}
    const done=await db.query("SELECT 1 FROM public.du_lieu_da_nap WHERE ten='routes.json' AND ma_bam=$1",[hash]);
    if(done.rowCount){await db.query('ROLLBACK');return null;}
    await db.query('LOCK TABLE public.tuyen_duong, public.gia_co_so IN SHARE ROW EXCLUSIVE MODE');
    const next=async(table,column,prefix)=>Number((await db.query(`SELECT coalesce(max(substring(${column} from $1)::numeric),0) AS n FROM public.${table}`,[`^${prefix}([0-9]+)$`])).rows[0].n);
    let nRoute=await next('tuyen_duong','ma_tuyen','T'),nFare=await next('gia_co_so','ma_gia','G');
    const code=(p,n)=>p+String(n).padStart(3,'0');
    const existing=(await db.query('SELECT ma_tuyen,diem_di,diem_den FROM public.tuyen_duong')).rows;
    const codes=new Set(existing.map(r=>r.ma_tuyen));
    const fareCodes=new Set((await db.query('SELECT ma_gia FROM public.gia_co_so')).rows.map(r=>r.ma_gia));
    const stats={routes:0,updatedRoutes:0,fares:0,updatedFares:0};

    for(const t of data.tuyen){
      const same=existing.filter(r=>key(r.diem_di)===key(t.diem_di)&&key(r.diem_den)===key(t.diem_den));
      let id=(same.find(r=>r.ma_tuyen===t.ma_tuyen)??same[0])?.ma_tuyen;
      if(id){
        const u=await db.query(`UPDATE public.tuyen_duong SET ten_tuyen=$2,quang_duong_km=$3,thoi_gian_phut=$4,trang_thai=$5 WHERE ma_tuyen=$1
          AND (ten_tuyen,quang_duong_km,thoi_gian_phut,trang_thai) IS DISTINCT FROM ($2,$3::numeric,$4::int,$5)`,[id,t.ten_tuyen,t.quang_duong_km,t.thoi_gian_phut,t.trang_thai]);
        stats.updatedRoutes+=u.rowCount;
      }else{
        id=codes.has(t.ma_tuyen)?code('T',++nRoute):t.ma_tuyen;
        while(codes.has(id))id=code('T',++nRoute);
        await db.query('INSERT INTO public.tuyen_duong(ma_tuyen,ten_tuyen,diem_di,diem_den,quang_duong_km,thoi_gian_phut,trang_thai) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,t.ten_tuyen,t.diem_di,t.diem_den,t.quang_duong_km,t.thoi_gian_phut,t.trang_thai]);
        codes.add(id);existing.push({ma_tuyen:id,diem_di:t.diem_di,diem_den:t.diem_den});stats.routes++;
      }
      for(const g of t.gia??[]){
        const old=await db.query('SELECT so_tien::float8 AS so_tien FROM public.gia_co_so WHERE ma_tuyen=$1 AND loai_xe=$2 AND pham_vi_ghe=$3',[id,g.loai_xe,g.pham_vi_ghe]);
        if(old.rowCount){
          if(old.rows[0].so_tien!==Number(g.so_tien)){
            await db.query('UPDATE public.gia_co_so SET so_tien=$4 WHERE ma_tuyen=$1 AND loai_xe=$2 AND pham_vi_ghe=$3',[id,g.loai_xe,g.pham_vi_ghe,g.so_tien]);
            stats.updatedFares++;
          }
          continue;
        }
        let fid=code('G',++nFare);while(fareCodes.has(fid))fid=code('G',++nFare);
        await db.query('INSERT INTO public.gia_co_so(ma_gia,ma_tuyen,loai_xe,pham_vi_ghe,so_tien) VALUES($1,$2,$3,$4,$5)',[fid,id,g.loai_xe,g.pham_vi_ghe,g.so_tien]);
        fareCodes.add(fid);stats.fares++;
      }
    }
    await db.query("INSERT INTO public.du_lieu_da_nap(ten,ma_bam) VALUES('routes.json',$1) ON CONFLICT (ten) DO UPDATE SET ma_bam=excluded.ma_bam,nap_luc=now()",[hash]);
    await db.query('COMMIT');
    return stats;
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
