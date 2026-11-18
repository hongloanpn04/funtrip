import { adminHandler } from '@/server/auth';
import { db } from "@/server/db";
import type { PoolClient } from 'pg';
import { nextCode } from '@/server/codes';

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
      !name || !from || !to ||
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
      !name || !from || !to ||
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

    const { rows } = await db.query(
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
      return Response.json(
        { message: "Tuyến đường không còn tồn tại." },
        { status: 404 }
      );
    }

    return Response.json(rows[0]);
  } catch (error) {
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
  }
}

async function handleDELETE(request: Request) {
  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (!id || id.length > 20) {
    return Response.json({ message: "Mã tuyến không hợp lệ." }, { status: 400 });
  }
  try {
    const result = await db.query(
      "DELETE FROM public.tuyen_duong WHERE ma_tuyen = $1 RETURNING ma_tuyen",
      [id]
    );
    if (!result.rowCount) {
      return Response.json({ message: "Tuyến đường không còn tồn tại." }, { status: 404 });
    }
    return Response.json({ id });
  } catch (error) {
    if ((error as { code?: string }).code === "23503") {
      return Response.json(
        { message: "Tuyến đang được sử dụng trong chuyến xe hoặc giá cơ sở. Không thể xóa." },
        { status: 409 }
      );
    }
    console.error("Không thể xóa tuyến đường:", error);
    return Response.json({ message: "Không thể xóa tuyến đường." }, { status: 500 });
  }
}

export const GET=adminHandler(handleGET);
export const POST=adminHandler(handlePOST);
export const PUT=adminHandler(handlePUT);
export const DELETE=adminHandler(handleDELETE);
