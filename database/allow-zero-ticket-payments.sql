BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.thanh_toan DROP CONSTRAINT IF EXISTS thanh_toan_so_tien_check;
ALTER TABLE public.thanh_toan ADD CONSTRAINT thanh_toan_so_tien_check CHECK(so_tien >= 0);
COMMIT;
