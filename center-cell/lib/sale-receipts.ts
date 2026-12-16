import type {ChatMedia} from './chat-media';

export const receiptAuthor={id:'mercadophone-sale-receipt',name:'Recibo de venda'};
export const receiptCaption='Obrigado pela preferência! Segue o recibo da sua compra.';
export function saleIdFromReceiptName(value:unknown):number|null{
 const match=/^(?:compra[ _-]?|recibo[ _-](?:de[ _-])?venda[ _-])([0-9]{1,13})\.pdf$/i.exec(String(value||'').trim());
 const id=Number(match?.[1]);return Number.isSafeInteger(id)&&id>0?id:null;
}
export function nativeReceiptId(media:ChatMedia|undefined){
 if(media?.kind!=='document'||media.mime!=='application/pdf')return null;
 return saleIdFromReceiptName(media.name);
}

export function completedSaleAt(value:unknown){
 const raw=String(value??'').trim();
 const local=/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/;
 const zoned=/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})$/;
 if(!local.test(raw)&&!zoned.test(raw))return NaN;
 const normalized=raw.replace(' ','T');
 return Date.parse(local.test(raw)?normalized+'-03:00':normalized);
}

export function receiptAttachment(row:Record<string,unknown>){
 const id=saleIdFromReceiptName(row.nomeArquivo);
 const fileId=Number(row.id);
 if(!id||Number(row.origem)!==9||Number(row.objetoId)!==id||!Number.isSafeInteger(fileId)||fileId<=0||typeof row.url!=='string')return null;
 return {fileId,saleId:id,name:String(row.nomeArquivo),url:row.url};
}
