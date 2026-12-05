// Only trusted SQL expressions are passed here; all departure dates use Vietnam time.
export function surchargeAppliesSql(departure: string) {
  const localDeparture = `(${departure} AT TIME ZONE 'Asia/Ho_Chi_Minh')`;
  return `${localDeparture}::date BETWEEN p.tu_ngay AND p.den_ngay
    AND (lower(btrim(p.loai_phu_thu))<>'cuối tuần' OR extract(isodow FROM ${localDeparture}) IN (5,6,7))`;
}
