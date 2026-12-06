import type {SheetData} from 'write-excel-file/browser';

export type RevenueRow={id:string;route:string;day:string;sold:number;seats:number;revenue:number};

export function revenueWorkbook(rows:RevenueRow[]):SheetData {
  const headers=['Tuyến','Mã chuyến','Ngày đi','Vé đã bán','Tổng số ghế','Tỷ lệ lấp đầy','Doanh thu (đồng)'];
  const total=rows.reduce((sum,row)=>({sold:sum.sold+row.sold,seats:sum.seats+row.seats,revenue:sum.revenue+row.revenue}),{sold:0,seats:0,revenue:0});
  const data:SheetData=[headers.map(value=>({value,fontWeight:'bold',backgroundColor:'#173D76',textColor:'#FFFFFF',height:30,wrap:true,alignVertical:'center'}))];
  rows.forEach(row=>data.push([
    {value:row.route,type:String,wrap:true},
    {value:row.id,type:String},
    {value:new Date(row.day+'T00:00:00Z'),type:Date,format:'dd/mm/yyyy'},
    {value:row.sold,format:'#,##0'},
    {value:row.seats,format:'#,##0'},
    {value:row.seats?row.sold/row.seats:undefined,type:Number,format:'0%'},
    {value:row.revenue,format:'#,##0" đ"'},
  ]));
  data.push([
    {value:'Tổng cộng'},null,null,{value:total.sold,format:'#,##0'},{value:total.seats,format:'#,##0'},
    {value:total.seats?total.sold/total.seats:undefined,type:Number,format:'0%'},{value:total.revenue,format:'#,##0" đ"'},
  ].map(cell=>cell?{...cell,fontWeight:'bold' as const,backgroundColor:'#E8EFFF',height:26}:null));
  return data;
}
