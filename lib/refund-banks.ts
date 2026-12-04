// Recipient banks supporting VietQR transfers. Source: https://api.vietqr.io/v2/banks
export const refundBanks = [
  {
    "bin": "970425",
    "code": "ABB",
    "name": "ABBANK"
  },
  {
    "bin": "970416",
    "code": "ACB",
    "name": "ACB"
  },
  {
    "bin": "970405",
    "code": "VBA",
    "name": "Agribank"
  },
  {
    "bin": "970409",
    "code": "BAB",
    "name": "BacABank"
  },
  {
    "bin": "970438",
    "code": "BVB",
    "name": "BaoVietBank"
  },
  {
    "bin": "970418",
    "code": "BIDV",
    "name": "BIDV"
  },
  {
    "bin": "546034",
    "code": "CAKE",
    "name": "CAKE"
  },
  {
    "bin": "970444",
    "code": "CBB",
    "name": "CBBank"
  },
  {
    "bin": "422589",
    "code": "CIMB",
    "name": "CIMB"
  },
  {
    "bin": "970446",
    "code": "COOPBANK",
    "name": "COOPBANK"
  },
  {
    "bin": "970431",
    "code": "EIB",
    "name": "Eximbank"
  },
  {
    "bin": "970437",
    "code": "HDB",
    "name": "HDBank"
  },
  {
    "bin": "970434",
    "code": "IVB",
    "name": "IndovinaBank"
  },
  {
    "bin": "668888",
    "code": "KBank",
    "name": "KBank"
  },
  {
    "bin": "970452",
    "code": "KLB",
    "name": "KienLongBank"
  },
  {
    "bin": "970463",
    "code": "KBHCM",
    "name": "KookminHCM"
  },
  {
    "bin": "970462",
    "code": "KBHN",
    "name": "KookminHN"
  },
  {
    "bin": "970449",
    "code": "LPB",
    "name": "LPBank"
  },
  {
    "bin": "970422",
    "code": "MB",
    "name": "MBBank"
  },
  {
    "bin": "970414",
    "code": "MBV",
    "name": "MBV"
  },
  {
    "bin": "971025",
    "code": "momo",
    "name": "MoMo"
  },
  {
    "bin": "970426",
    "code": "MSB",
    "name": "MSB"
  },
  {
    "bin": "971032",
    "code": "MVAS",
    "name": "MVAS"
  },
  {
    "bin": "970428",
    "code": "NAB",
    "name": "NamABank"
  },
  {
    "bin": "970419",
    "code": "NCB",
    "name": "NCB"
  },
  {
    "bin": "970448",
    "code": "OCB",
    "name": "OCB"
  },
  {
    "bin": "970430",
    "code": "PGB",
    "name": "PGBank"
  },
  {
    "bin": "970412",
    "code": "PVCB",
    "name": "PVcomBank"
  },
  {
    "bin": "971133",
    "code": "PVDB",
    "name": "PVcomBank Pay"
  },
  {
    "bin": "970403",
    "code": "STB",
    "name": "Sacombank"
  },
  {
    "bin": "970400",
    "code": "SGICB",
    "name": "SaigonBank"
  },
  {
    "bin": "970429",
    "code": "SCB",
    "name": "SCB"
  },
  {
    "bin": "970440",
    "code": "SEAB",
    "name": "SeABank"
  },
  {
    "bin": "970443",
    "code": "SHB",
    "name": "SHB"
  },
  {
    "bin": "970424",
    "code": "SHBVN",
    "name": "ShinhanBank"
  },
  {
    "bin": "970407",
    "code": "TCB",
    "name": "Techcombank"
  },
  {
    "bin": "963388",
    "code": "TIMO",
    "name": "Timo"
  },
  {
    "bin": "970423",
    "code": "TPB",
    "name": "TPBank"
  },
  {
    "bin": "546035",
    "code": "Ubank",
    "name": "Ubank"
  },
  {
    "bin": "970441",
    "code": "VIB",
    "name": "VIB"
  },
  {
    "bin": "970427",
    "code": "VAB",
    "name": "VietABank"
  },
  {
    "bin": "970433",
    "code": "VIETBANK",
    "name": "VietBank"
  },
  {
    "bin": "970454",
    "code": "VCCB",
    "name": "VietCapitalBank"
  },
  {
    "bin": "970436",
    "code": "VCB",
    "name": "Vietcombank"
  },
  {
    "bin": "970415",
    "code": "ICB",
    "name": "VietinBank"
  },
  {
    "bin": "970432",
    "code": "VPB",
    "name": "VPBank"
  },
  {
    "bin": "970457",
    "code": "WVN",
    "name": "Woori"
  },
  {
    "bin": "971101",
    "code": "ZALOPAY",
    "name": "ZaloPay"
  }
] as const;

export function bankIdentity(value: string) {
  const key = value.trim().toLowerCase();
  return refundBanks.find(bank => [bank.bin, bank.code.toLowerCase(), bank.name.toLowerCase()].includes(key))?.bin ?? key;
}
