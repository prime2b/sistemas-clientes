import {currentUser,sameOrigin} from '../../../lib/server/app-auth';
import {MediaError,archiveIncomingMedia,beginUpload,boundedBody,cancelUpload,putUploadPart,readMessageMedia,sendUpload,serveMedia} from '../../../lib/server/chat-media';
export const dynamic='force-dynamic';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const error=(e:unknown)=>e instanceof MediaError?json({error:e.message},e.status):json({error:'Não foi possível concluir a operação com o anexo. Confira o histórico e tente novamente.'},503);
async function viewer(request:Request){const user=await currentUser(request);if(!user||user.mustChangePassword)throw new MediaError('Entre na sua conta para acessar os anexos.',401);return user;}
async function read(request:Request){try{const user=await viewer(request),u=new URL(request.url);return await serveMedia(user,request,u.searchParams.get('id')||'',u.searchParams.get('download')==='1');}catch(e){return error(e);}}
export const GET=read;
export const HEAD=read;
export async function POST(request:Request){
 if(!sameOrigin(request))return json({error:'Origem inválida.'},403);
 try{const user=await viewer(request),u=new URL(request.url),id=u.searchParams.get('id')||'';
  switch(u.searchParams.get('action')){
   case 'begin':{const raw=await boundedBody(request,8192);let parsed;try{parsed=JSON.parse(new TextDecoder().decode(raw));}catch{throw new MediaError('Dados de envio inválidos.');}if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new MediaError('Dados de envio inválidos.');return json(await beginUpload(user,parsed));}
   case 'send':return json(await sendUpload(user,id));
   case 'cancel':return json(await cancelUpload(user,id));
   case 'transcribe':{const {media,row}=await readMessageMedia(user,id);if(media.kind!=='audio'||media.state!=='ready')throw new MediaError('O áudio ainda não está disponível.',409);const {transcribeAudio}=await import('../../../lib/server/ceci-audio');try{await transcribeAudio(row.id,AbortSignal.timeout(25000),true);return json({ok:true});}catch{throw new MediaError('Não foi possível transcrever este áudio. Você ainda pode ouvi-lo.',502);}}
   case 'retry':{const {media}=await readMessageMedia(user,id);if(media.state==='ready')return json({ok:true});return json({ok:await archiveIncomingMedia(id)});}
   default:return json({error:'Ação inválida.'},400);
  }
 }catch(e){return error(e);}
}
export async function PUT(request:Request){
 if(!sameOrigin(request))return json({error:'Origem inválida.'},403);
 try{const user=await viewer(request),u=new URL(request.url),index=u.searchParams.get('part');if(index===null||!/^\d+$/.test(index))throw new MediaError('Parte inválida.');return json(await putUploadPart(user,u.searchParams.get('id')||'',Number(index),request));}catch(e){return error(e);}
}
