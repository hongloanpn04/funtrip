-- One-time, repeatable cleanup of automatically generated UUID fare codes.
-- Route, vehicle type, seat range, amounts and existing numbered codes stay intact.
BEGIN;
LOCK TABLE public.tuyen_duong,public.gia_co_so IN SHARE ROW EXCLUSIVE MODE;
DO $$
DECLARE
  fare record;
  next_number numeric;
  new_code text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE contype='f' AND confrelid='public.gia_co_so'::regclass) THEN
    RAISE EXCEPTION 'Review referencing foreign keys before renaming fare codes';
  END IF;
  SELECT coalesce(max(substring(ma_gia from '^G([0-9]+)$')::numeric),0) INTO next_number FROM public.gia_co_so;
  FOR fare IN SELECT ma_gia FROM public.gia_co_so WHERE ma_gia ~ '^G-[0-9a-f]{24}$' ORDER BY ma_gia LOOP
    next_number := next_number + 1;
    new_code := 'G' || lpad(next_number::text,greatest(3,length(next_number::text)),'0');
    UPDATE public.gia_co_so SET ma_gia=new_code WHERE ma_gia=fare.ma_gia;
  END LOOP;
END $$;
COMMIT;
