import { unstable_rethrow } from 'next/navigation';
export class ApiError extends Error { constructor(message: string, public status=400) { super(message); } }
export function errorResponse(error: unknown) {
 unstable_rethrow(error);
 if(error instanceof ApiError) return Response.json({message:error.message},{status:error.status});
 const code=(error as {code?:string})?.code;
 if(code==='23505') return Response.json({message:'Mã, số điện thoại, email hoặc thông tin đã tồn tại.'},{status:409});
 if(code==='23503') return Response.json({message:'Dữ liệu đang được sử dụng hoặc liên kết không tồn tại.'},{status:409});
 if(error instanceof SyntaxError || ['23514','22003','22001','22007','22008'].includes(code??'')) return Response.json({message:'Dữ liệu nhập không hợp lệ.'},{status:400});
 console.error('API error:',error); return Response.json({message:'Không thể xử lý yêu cầu. Vui lòng thử lại.'},{status:500});
}
export function text(value: unknown, max=200) { if(typeof value!=='string' || !value.trim() || value.trim().length>max) throw new ApiError('Vui lòng nhập đầy đủ thông tin hợp lệ.'); return value.trim(); }
export function amount(value: unknown, min=0) { if(value===''||value===null||value===undefined) throw new ApiError('Thiếu số tiền.'); const n=Number(value); if(!Number.isSafeInteger(n)||n<min) throw new ApiError('Số tiền hoặc số lượng không hợp lệ.'); return n; }
