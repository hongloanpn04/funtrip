import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import QRCode from 'qrcode';
import {boardingCode} from '@/lib/boarding-pass';

export type PdfTicketLeg={id:string;name:string;phone:string;from:string;to:string;departure:Date|string;arrival:Date|string;trip:string;seat:string;vehicle:string;plate:string;price:number;status:string};
let fontBytes:Promise<Buffer>|undefined;
const dateTime=(value:Date|string)=>new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'}).format(new Date(value));

export async function ticketPdf(legs:PdfTicketLeg[]) {
  const pdf=await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  fontBytes??=readFile(path.join(process.cwd(),'app','admin','_fonts','Nunito-Pdf.ttf'));
  const font=await pdf.embedFont(await fontBytes,{subset:true});
  const supported=new Set(font.getCharacterSet());
  const clean=(value:string)=>Array.from(value.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g,' ')).map(char=>supported.has(char.codePointAt(0)!)?char:'?').join('');
  const navy=rgb(.06,.16,.39),blue=rgb(.11,.32,.72),muted=rgb(.36,.43,.55);
  const newPage=()=>{
    const page=pdf.addPage([595.28,841.89]);
    page.drawRectangle({x:0,y:759,width:595.28,height:83,color:navy});
    page.drawText('FUNTRIP',{x:42,y:800,size:24,font,color:rgb(1,1,1)});
    page.drawText(legs.length===2?'VÉ ĐIỆN TỬ KHỨ HỒI':'VÉ ĐIỆN TỬ',{x:42,y:776,size:12,font,color:rgb(1,1,1)});
    return page;
  };
  let page=newPage(),y=728;
  const write=(value:string,size=11,color=navy)=>{
    const lines:string[]=[];let line='';
    for(const word of clean(value).split(/\s+/)){
      const candidate=line?line+' '+word:word;
      if(font.widthOfTextAtSize(candidate,size)<=511){line=candidate;continue;}
      if(line){lines.push(line);line='';}
      for(const char of word){if(font.widthOfTextAtSize(line+char,size)>511){lines.push(line);line='';}line+=char;}
    }
    if(line)lines.push(line);
    for(const text of lines){if(y<55){page=newPage();y=728;}page.drawText(text,{x:42,y,size,font,color});y-=size*1.5;}
  };
  pdf.setTitle('Vé Funtrip '+legs[0].id);pdf.setAuthor('Funtrip');pdf.setLanguage('vi-VN');
  write('Mã vé: '+legs[0].id,14,blue);
  write('Hành khách: '+legs[0].name);write('Số điện thoại: '+legs[0].phone);y-=12;
  legs.forEach((leg,index)=>{
    write(legs.length===2?(index===0?'LƯỢT ĐI':'LƯỢT VỀ'):'THÔNG TIN CHUYẾN ĐI',12,blue);
    write(leg.from+' - '+leg.to,13);
    write('Khởi hành: '+dateTime(leg.departure)+' · Đến dự kiến: '+dateTime(leg.arrival));
    write('Chuyến: '+leg.trip+' · Ghế: '+leg.seat+' · Mã vé: '+leg.id);
    write('Loại xe: '+leg.vehicle+' · Biển số: '+leg.plate);
    write('Trạng thái: '+leg.status,11,muted);y-=14;
  });
  write('Tổng giá trị vé: '+legs.reduce((sum,leg)=>sum+Number(leg.price),0).toLocaleString('vi-VN')+'đ',14,blue);
  if(y<265){page=newPage();y=728;}
  const qr=await pdf.embedPng(await QRCode.toBuffer(boardingCode(legs.map(leg=>leg.id)),{width:360,margin:2,errorCorrectionLevel:'M'}));
  y-=160;page.drawImage(qr,{x:222,y,width:150,height:150});y-=24;
  write('Mã QR soát vé: '+boardingCode(legs.map(leg=>leg.id)),10,muted);
  write(legs.length===2?'Sử dụng QR cho lượt đi và lượt về, mỗi chiều một lần.':'Sử dụng QR cho một lượt lên xe.',10,muted);
  write('Vui lòng có mặt trước giờ khởi hành 15 phút.',10,muted);
  return pdf.save();
}
