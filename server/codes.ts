import type { PoolClient } from 'pg';

const codes = {
  routes: { table: 'tuyen_duong', column: 'ma_tuyen', prefix: 'T' },
  drivers: { table: 'tai_xe', column: 'ma_tai_xe', prefix: 'TX' },
  vehicles: { table: 'phuong_tien', column: 'ma_xe', prefix: 'X' },
  trips: { table: 'chuyen_xe', column: 'ma_chuyen', prefix: 'CX' },
  baseFares: { table: 'gia_co_so', column: 'ma_gia', prefix: 'G' },
};

// Call only inside a transaction holding a write lock on the corresponding table.
export async function nextCode(client: PoolClient, kind: keyof typeof codes) {
  const { table, column, prefix } = codes[kind];
  const result = await client.query(
    `SELECT coalesce(max(substring(${column} from $1)::numeric), 0) + 1 AS next FROM public.${table}`,
    [`^${prefix}([0-9]+)$`],
  );
  return prefix + String(result.rows[0].next).padStart(3, '0');
}
