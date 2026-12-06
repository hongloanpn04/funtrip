BEGIN;
SET LOCAL lock_timeout = '5s';
-- Repair seeded minimums without changing discounts already saved on issued tickets.
UPDATE public.ma_giam_gia
SET don_toi_thieu=greatest(don_toi_thieu,CASE upper(ma_voucher) WHEN 'FUNTRIP10' THEN 250000 ELSE 100000 END)
WHERE upper(ma_voucher) IN ('FUNTRIP10','GIAM20K');
COMMIT;
