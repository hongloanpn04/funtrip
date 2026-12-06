import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {PDFDocument,rgb,pushGraphicsState,popGraphicsState,rectangle,clip,endPath,type PDFFont} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import QRCode from 'qrcode';
import {boardingCode} from '@/lib/boarding-pass';

export type PdfTicketLeg={id:string;name:string;phone:string;from:string;to:string;departure:Date|string;arrival:Date|string;trip:string;seat:string;vehicle:string;plate:string;price:number;status:string};
let assets:Promise<Buffer[]>|undefined;
const zone='Asia/Ho_Chi_Minh';
const date=(value:Date|string)=>new Intl.DateTimeFormat('vi-VN',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(value));
const time=(value:Date|string)=>new Intl.DateTimeFormat('vi-VN',{timeZone:zone,hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));

export async function ticketPdf(legs:PdfTicketLeg[]) {
  const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
  assets??=Promise.all([
    readFile(path.join(process.cwd(),'app','admin','_fonts','Nunito-Pdf.ttf')),
    readFile(path.join(process.cwd(),'app','admin','_fonts','Nunito-PdfBold.ttf')),
    readFile(path.join(process.cwd(),'public','funtrip-brand.png')),
  ]);
  const [regularBytes,boldBytes,logoBytes]=await assets;
  const font=await pdf.embedFont(regularBytes,{subset:true}),bold=await pdf.embedFont(boldBytes,{subset:true}),logo=await pdf.embedPng(logoBytes);
  const supported=new Set(font.getCharacterSet());
  const clean=(value:string)=>Array.from(value.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g,' ')).map(char=>supported.has(char.codePointAt(0)!)?char:'?').join('');
  const navy=rgb(.06,.16,.39),blue=rgb(.13,.32,.76),muted=rgb(.39,.46,.57),line=rgb(.85,.89,.95),pale=rgb(.96,.975,.995),green=rgb(.03,.45,.37),white=rgb(1,1,1);
  const W=595.28,H=841.89,M=36,CW=W-M*2;
  let page=pdf.addPage([W,H]);
  const text=(value:string,x:number,top:number,size=10,face:PDFFont=font,color=navy)=>page.drawText(clean(value),{x,y:H-top-size,size,font:face,color});
  const box=(x:number,top:number,width:number,height:number,color=pale,border=true)=>page.drawRectangle({x,y:H-top-height,width,height,color,...(border?{borderColor:line,borderWidth:.7}:{})});
  const rule=(x:number,top:number,width:number,color=line)=>page.drawLine({start:{x,y:H-top},end:{x:x+width,y:H-top},color,thickness:.7});
  const wrap=(value:string,width:number,size:number,face:PDFFont=font)=>{
    const lines:string[]=[];let row='';
    for(const word of clean(value).split(/\s+/)){
      if(face.widthOfTextAtSize(row?row+' '+word:word,size)<=width){row=row?row+' '+word:word;continue;}
      if(row){lines.push(row);row='';}
      for(const char of word){if(face.widthOfTextAtSize(row+char,size)>width){lines.push(row);row='';}row+=char;}
    }
    if(row)lines.push(row);return lines;
  };
  const lines=(values:string[],x:number,top:number,size:number,face:PDFFont=font,color=navy)=>values.forEach((value,i)=>text(value,x,top+i*(size+3),size,face,color));
  const header=()=>{
    box(M,26,CW,3,blue,false);
    // Clip the existing brand image to its logo area without changing the source asset.
    const scale=154/610,logoTop=43,logoHeight=52;
    page.pushOperators(pushGraphicsState(),rectangle(M,H-logoTop-logoHeight,154,logoHeight),clip(),endPath());
    page.drawImage(logo,{x:M-676*scale,y:H-logoTop-635*scale,width:1920*scale,height:1080*scale});
    page.pushOperators(popGraphicsState());
    text('MÃ VÉ',W-M-144,45,8,bold,muted);
    text(legs[0].id,W-M-144,60,17,bold,blue);
    text(legs.length===2?'Vé điện tử khứ hồi':'Vé điện tử',M,112,23,bold);
  };
  header();let cursor=153;
  const reserve=(height:number)=>{if(cursor+height>785){page=pdf.addPage([W,H]);header();cursor=153;}};
  pdf.setTitle('Vé Funtrip '+legs[0].id);pdf.setAuthor('Funtrip');pdf.setLanguage('vi-VN');

  const names=wrap(legs[0].name,310,13,bold),passengerHeight=Math.max(64,44+names.length*16);
  box(M,cursor,CW,passengerHeight);
  text('HÀNH KHÁCH',M+16,cursor+12,8,bold,muted);lines(names,M+16,cursor+29,13,bold);
  text('SỐ ĐIỆN THOẠI',M+356,cursor+12,8,bold,muted);text(legs[0].phone,M+356,cursor+31,12,bold);
  cursor+=passengerHeight+18;

  legs.forEach((leg,index)=>{
    const origins=wrap(leg.from,184,11,bold),destinations=wrap(leg.to,184,11,bold);
    const vehicle=wrap(leg.vehicle+'  /  '+leg.plate,280,9);
    const stationHeight=Math.max(2,origins.length,destinations.length)*14;
    const height=122+stationHeight+Math.max(0,vehicle.length-1)*12;
    reserve(height);const top=cursor;
    box(M,top,CW,height,white);box(M,top,3,height,blue,false);
    text(legs.length===2?(index===0?'LƯỢT ĐI':'LƯỢT VỀ'):'THÔNG TIN CHUYẾN ĐI',M+16,top+13,9,bold,blue);
    const reference=leg.trip+'  /  '+leg.id;
    text(reference,W-M-16-bold.widthOfTextAtSize(clean(reference),9),top+13,9,bold,muted);
    const originX=M+16,destinationX=M+222,seatX=W-M-66;
    text(time(leg.departure),originX,top+36,22,bold);text(time(leg.arrival),destinationX,top+36,22,bold);
    text(date(leg.departure),originX,top+64,9,font,muted);text(date(leg.arrival)+' (dự kiến)',destinationX,top+64,9,font,muted);
    lines(origins,originX,top+84,11,bold);lines(destinations,destinationX,top+84,11,bold);
    box(seatX,top+37,50,56,pale,false);text('GHẾ',seatX+12,top+45,8,bold,muted);
    text(leg.seat,seatX+(50-bold.widthOfTextAtSize(clean(leg.seat),17))/2,top+61,17,bold,blue);
    const detailTop=top+88+stationHeight;
    rule(originX,detailTop,CW-32);lines(vehicle,originX,detailTop+10,9,font,muted);
    const statusWidth=font.widthOfTextAtSize(clean(leg.status),9);
    text(leg.status,W-M-16-statusWidth,detailTop+10,9,font,leg.status==='Đã hủy'?muted:green);
    cursor+=height+12;
  });

  cursor+=6;const summaryHeight=202;reserve(summaryHeight);const top=cursor;
  box(M,top,CW,summaryHeight,pale);text('QR SOÁT VÉ',M+16,top+15,9,bold,blue);
  const code=boardingCode(legs.map(leg=>leg.id));
  const qr=await pdf.embedPng(await QRCode.toBuffer(code,{width:480,margin:3,errorCorrectionLevel:'M'}));
  page.drawImage(qr,{x:M+13,y:H-top-183,width:146,height:146});
  const summaryX=M+184;
  text('TỔNG GIÁ TRỊ VÉ',summaryX,top+24,8,bold,muted);
  text(legs.reduce((sum,leg)=>sum+Number(leg.price),0).toLocaleString('vi-VN')+'đ',summaryX,top+42,25,bold,blue);
  rule(summaryX,top+85,CW-200);
  lines(wrap(legs.length===2?'Xuất trình QR này cho lượt đi và lượt về. Mỗi chiều sử dụng một lần.':'Xuất trình QR này khi lên xe. Mã sử dụng cho một lượt đi.',CW-216,10),summaryX,top+99,10);
  lines(wrap('Vui lòng có mặt trước giờ khởi hành 15 phút.',CW-216,10,bold),summaryX,top+148,10,bold);
  cursor+=summaryHeight;
  const pages=pdf.getPages();pages.forEach((item,index)=>{
    page=item;rule(M,803,CW);text('FUNTRIP  /  Vé điện tử',M,812,8,font,muted);
    const number=`${index+1} / ${pages.length}`;text(number,W-M-font.widthOfTextAtSize(number,8),812,8,font,muted);
  });
  return pdf.save();
}
