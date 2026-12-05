import type {PoolClient} from 'pg';
import {ApiError} from './http';
import {journeyArrival,sameRoundTripVehicle} from '@/lib/round-trip';
export async function validateRoundTrip(c:PoolClient,outboundId:string,returnId:string) {
 const legs=(await c.query('SELECT t.ma_chuyen,t.gio_xuat_ben,t.gio_den_du_kien,r.diem_di,r.diem_den,r.thoi_gian_phut,x.loai_xe,x.so_cho,x.so_tang FROM public.chuyen_xe t JOIN public.tuyen_duong r USING(ma_tuyen) JOIN public.phuong_tien x USING(ma_xe) WHERE t.ma_chuyen=ANY($1::text[])',[[outboundId,returnId]])).rows;
 const out=legs.find(t=>t.ma_chuyen===outboundId),back=legs.find(t=>t.ma_chuyen===returnId),key=(s:string)=>s.trim().toLocaleLowerCase('vi');
 if(!out||!back||outboundId===returnId||key(out.diem_di)!==key(back.diem_den)||key(out.diem_den)!==key(back.diem_di))throw new ApiError('Lượt về phải có điểm đi và điểm đến ngược lại lượt đi.',409);
 if(!sameRoundTripVehicle({type:out.loai_xe,capacity:out.so_cho,floors:out.so_tang},{type:back.loai_xe,capacity:back.so_cho,floors:back.so_tang}))throw new ApiError('Chuyến về phải cùng loại xe, số ghế và số tầng với chuyến đi.',409);
 const earliest=journeyArrival(new Date(out.gio_xuat_ben).toISOString(),new Date(out.gio_den_du_kien).toISOString(),Number(out.thoi_gian_phut));
 if(new Date(back.gio_xuat_ben).getTime()<=earliest)throw new ApiError('Chuyến về phải khởi hành sau khi chuyến đi đến nơi.',409);
}
