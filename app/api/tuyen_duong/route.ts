import { adminHandler } from '@/server/auth';
import { db } from "@/server/db";
import type { PoolClient } from 'pg';
import { nextCode } from '@/server/codes';
import { duplicateBaseFareMessage, duplicateRouteMessage, farePairKey, routeDirectionKey } from '@/lib/fare-routes';
import { deleteOperation } from '@/server/operation-delete';

async function findDuplicate(client: PoolClient, from: string, to: string, excludingId = '') {
  const { rows } = await client.query(
    `SELECT ma_tuyen FROM public.tuyen_duong
     WHERE ma_tuyen<>$3
       AND lower(btrim(diem_di))=lower(btrim($1))
       AND lower(btrim(diem_den))=lower(btrim($2))
     ORDER BY ma_tuyen LIMIT 1`,
    [from, to, excludingId],
  );
  return rows[0] as { ma_tuyen: string } | undefined;
}

async function syncReverseMetrics(client:PoolClient,id:string,from:string,to:string,distance:number,duration:number){
  await client.query(`UPDATE public.tuyen_duong SET quang_duong_km=$4,thoi_gian_phut=$5
    WHERE ma_tuyen<>$1 AND lower(btrim(diem_di))=lower(btrim($3)) AND lower(btrim(diem_den))=lower(btrim($2))`,[id,from,to,distance,duration]);
}

async function handleGET() {
  try {
    const { rows } = await db.query(`
      SELECT
        ma_tuyen,
        ten_tuyen,
        diem_di,
        diem_den,
        quang_duong_km,
        thoi_gian_phut,
        trang_thai
      FROM public.tuyen_duong
      ORDER BY ma_tuyen
    `);

    return Response.json(rows);
  } catch (error) {
    console.error("Không thể lấy danh sách tuyến đường:", error);

    return Response.json(
      { message: "Không thể tải danh sách tuyến đường." },
      { status: 500 }
    );
  }
}

async function handlePOST(request: Request) {
  let client: PoolClient | undefined;
  try {
    const body = await request.json();

    const name = String(body.name ?? "").trim();
    const from = String(body.from ?? "").trim();
    const to = String(body.to ?? "").trim();
    const distance = Number(body.distance);
    const duration = Number(body.duration);
    const status = String(body.status ?? "Đang hoạt động");

    if (
      !name || !from || !to || from.toLowerCase() === to.toLowerCase() ||
      !Number.isFinite(distance) || distance <= 0 ||
      !Number.isInteger(duration) || duration <= 0 ||
      !["Đang hoạt động", "Tạm ngưng"].includes(status)
    ) {
      return Response.json(
        { message: "Thông tin tuyến đường không hợp lệ." },
        { status: 400 }
      );
    }

    client = await db.connect();
    await client.query('BEGIN');
    await client.query('LOCK TABLE public.tuyen_duong IN SHARE ROW EXCLUSIVE MODE');
    const duplicate = await findDuplicate(client, from, to);
    if (duplicate) {
      await client.query('ROLLBACK');
      return Response.json({ message: duplicateRouteMessage(duplicate.ma_tuyen) }, { status: 409 });
    }
    const id = await nextCode(client, 'routes');
    const { rows } = await client.query(
      `INSERT INTO public.tuyen_duong (
        ma_tuyen, ten_tuyen, diem_di, diem_den,
        quang_duong_km, thoi_gian_phut, trang_thai
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *`,
      [id, name, from, to, distance, duration, status]
    );
    await syncReverseMetrics(client,id,from,to,distance,duration);
    await client.query('COMMIT');
    return Response.json(rows[0], { status: 201 });
  } catch (error) {
    if (client) await client.query('ROLLBACK');
    const code = (error as { code?: string }).code;

    if (code === "23505") {
      return Response.json(
        { message: "Mã tuyến đã tồn tại." },
        { status: 409 }
      );
    }

    if (error instanceof SyntaxError) {
      return Response.json(
        { message: "Dữ liệu gửi lên không đúng định dạng JSON." },
        { status: 400 }
      );
    }

    console.error("Không thể thêm tuyến đường:", error);

    return Response.json(
      { message: "Không thể thêm tuyến đường." },
      { status: 500 }
    );
  } finally { client?.release(); }
}

async function handlePUT(request: Request) {
  let client: PoolClient | undefined;
  try {
    const body = await request.json();

    const originalId = String(body.originalId ?? "").trim();
    const id = String(body.id ?? "").trim();
    const name = String(body.name ?? "").trim();
    const from = String(body.from ?? "").trim();
    const to = String(body.to ?? "").trim();
    const distance = Number(body.distance);
    const duration = Number(body.duration);
    const status = String(body.status ?? "");

    if (
      !originalId || id !== originalId ||
      !name || !from || !to || from.toLowerCase() === to.toLowerCase() ||
      !Number.isFinite(distance) || distance <= 0 ||
      !Number.isInteger(duration) || duration <= 0 ||
      !["Đang hoạt động", "Tạm ngưng"].includes(status)
    ) {
      return Response.json(
        {
          message:
            "Thông tin không hợp lệ. Khi sửa, hãy giữ nguyên mã tuyến.",
        },
        { status: 400 }
      );
    }

    client = await db.connect();
    await client.query('BEGIN');
    await client.query('LOCK TABLE public.tuyen_duong IN SHARE ROW EXCLUSIVE MODE');
    const current = (await client.query('SELECT diem_di,diem_den FROM public.tuyen_duong WHERE ma_tuyen=$1', [originalId])).rows[0];
    if (!current) {
      await client.query('ROLLBACK');
      return Response.json({ message: 'Tuyến đường không còn tồn tại.' }, { status: 404 });
    }
    // Issued tickets, e-mails and PDFs read the route's endpoints, so sold routes keep them.
    const endpoint = (value: string) => value.trim().toLowerCase();
    if (endpoint(current.diem_di) !== endpoint(from) || endpoint(current.diem_den) !== endpoint(to)) {
      const sold = await client.query('SELECT v.ma_ve FROM public.ve v JOIN public.chuyen_xe c ON c.ma_chuyen=v.ma_chuyen WHERE c.ma_tuyen=$1 LIMIT 1', [originalId]);
      if (sold.rowCount) {
        await client.query('ROLLBACK');
        return Response.json({ message: `Tuyến đã có vé ${sold.rows[0].ma_ve}; không thể đổi điểm đi hoặc điểm đến. Hãy tạo tuyến mới.` }, { status: 409 });
      }
    }
    // Opposite directions are separate routes; only the ordered endpoints are unique.
    if (routeDirectionKey(current.diem_di, current.diem_den) !== routeDirectionKey(from, to)) {
      const duplicate = await findDuplicate(client, from, to, originalId);
      if (duplicate) {
        await client.query('ROLLBACK');
        return Response.json({ message: duplicateRouteMessage(duplicate.ma_tuyen) }, { status: 409 });
      }
    }
    // Changing a priced route must not introduce a second fare for the same pair/type.
    if (farePairKey(current.diem_di, current.diem_den) !== farePairKey(from, to)) {
      const conflictingFare = await client.query(
        `SELECT other.ma_gia FROM public.gia_co_so own
         JOIN public.gia_co_so other ON other.loai_xe=own.loai_xe AND other.ma_tuyen<>own.ma_tuyen
         JOIN public.tuyen_duong priced ON priced.ma_tuyen=other.ma_tuyen
         WHERE own.ma_tuyen=$1 AND (
           (lower(btrim(priced.diem_di))=lower(btrim($2)) AND lower(btrim(priced.diem_den))=lower(btrim($3))) OR
           (lower(btrim(priced.diem_di))=lower(btrim($3)) AND lower(btrim(priced.diem_den))=lower(btrim($2)))
         ) LIMIT 1`, [originalId, from, to]);
      if (conflictingFare.rowCount) {
        await client.query('ROLLBACK');
        return Response.json({ message: duplicateBaseFareMessage }, { status: 409 });
      }
    }
    const { rows } = await client.query(
      `UPDATE public.tuyen_duong
       SET ten_tuyen = $1,
           diem_di = $2,
           diem_den = $3,
           quang_duong_km = $4,
           thoi_gian_phut = $5,
           trang_thai = $6
       WHERE ma_tuyen = $7
       RETURNING *`,
      [name, from, to, distance, duration, status, originalId]
    );

    if (rows.length === 0) {
      await client.query('ROLLBACK');
      return Response.json(
        { message: "Tuyến đường không còn tồn tại." },
        { status: 404 }
      );
    }

    await syncReverseMetrics(client,originalId,from,to,distance,duration);
    await client.query('COMMIT');
    return Response.json(rows[0]);
  } catch (error) {
    if (client) await client.query('ROLLBACK');
    if (error instanceof SyntaxError) {
      return Response.json(
        { message: "Dữ liệu JSON không hợp lệ." },
        { status: 400 }
      );
    }

    console.error("Không thể sửa tuyến đường:", error);

    return Response.json(
      { message: "Không thể cập nhật tuyến đường." },
      { status: 500 }
    );
  } finally { client?.release(); }
}

async function handleDELETE(request: Request) {
  return Response.json(await deleteOperation('routes', new URL(request.url).searchParams.get('id')?.trim() ?? ''));
}

export const GET=adminHandler(handleGET);
export const POST=adminHandler(handlePOST);
export const PUT=adminHandler(handlePUT);
export const DELETE=adminHandler(handleDELETE);
