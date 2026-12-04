import * as core from './core';
import {archiveIncomingMedia,readAudioFile} from './chat-media';
import {mimeExtension,parseMedia} from '../chat-media';
import {modelFailure} from '../ceci-diagnostics';
import {productionIncident,blockProduction} from './ceci-production-health';

// The conversation model is unchanged. Audio uses the dedicated transcription
// API, with a cached transcript attached to the original customer message.
export const TRANSCRIPTION_MODEL='gpt-transcribe';
const supported=new Set(['audio/ogg','audio/mpeg','audio/mp4','audio/wav','audio/webm','audio/flac']);
const read=async(id:string)=>parseMedia((await core.one("SELECT media_data FROM messages WHERE id=? AND role='user' AND deleted_at=0",id))?.media_data);
const aborted=(signal:AbortSignal)=>{if(signal.aborted)throw new Error('CECI_TIMEOUT');};
const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
export async function transcribeAudio(id:string,signal:AbortSignal,retry=false):Promise<string>{
 const existing=await read(id);
 if(existing?.kind!=='audio')throw new Error('CECI_AUDIO_UNAVAILABLE');
 if(existing.transcriptionState==='ready'&&existing.transcript)return existing.transcript;
 if(existing.transcriptionState==='unavailable'&&!retry)throw new Error('CECI_AUDIO_TRANSCRIPTION');
 if(await productionIncident())throw new Error('CECI_AUDIO_TRANSCRIPTION');
 const key=await core.secret('OPENAI_API_KEY');if(!key)throw new Error('CECI_AUDIO_TRANSCRIPTION');
 const lock='media:transcribe:'+id,owner=crypto.randomUUID();
 while(true){
  aborted(signal);
  const now=Date.now(),claimed=await core.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE COALESCE(CAST(json_extract(settings.value,'$.expires') AS INTEGER),0)<?",lock,JSON.stringify({owner,expires:now+35000}),now);
  if(claimed.meta.changes)break;
  await sleep(250);const current=await read(id);if(current?.transcriptionState==='ready'&&current.transcript)return current.transcript;if(current?.transcriptionState==='unavailable')throw new Error('CECI_AUDIO_TRANSCRIPTION');
 }
 const setState=async(state:string,detail:string)=>core.run("UPDATE messages SET media_data=json_set(media_data,'$.transcriptionState',?,'$.transcriptionDetail',?,'$.transcriptionAt',?) WHERE id=? AND role='user' AND deleted_at=0 AND json_valid(media_data)",state,detail,Date.now(),id);
 try{
  let media=await read(id);if(media?.transcriptionState==='ready'&&media.transcript)return media.transcript;
  // The webhook archives immediately, including when a human takes over.
  // Wait for its existing lease rather than download or transcribe twice.
  if(media?.state!=='ready'){
   const deadline=Date.now()+18000;
   if(media?.state==='pending'&&!(await core.getSetting('media:archive:'+id)))await archiveIncomingMedia(id,signal);
   while(Date.now()<deadline){aborted(signal);media=await read(id);if(media?.state!=='pending')break;await sleep(200);}
  }
  aborted(signal);
  const file=await readAudioFile(id);
  if(!file||!supported.has(file.media.mime))throw new Error('CECI_AUDIO_UNAVAILABLE');
  await setState('pending','');
  const form=new FormData();form.append('model',TRANSCRIPTION_MODEL);form.append('file',new Blob([file.bytes],{type:file.media.mime}),'audio.'+mimeExtension(file.media.mime));
  form.append('prompt','Conversa de atendimento em português brasileiro, sobre peças e acessórios de celulares. Transcreva a fala como foi ouvida.');
  const response=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+key},body:form,redirect:'manual',signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
  const raw=await response.text();if(raw.length>100000)throw new Error('CECI_AUDIO_TRANSCRIPTION');
  let data:any;try{data=JSON.parse(raw);}catch{throw new Error('CECI_AUDIO_TRANSCRIPTION');}
  if(!response.ok){
   const reason=modelFailure(response.status,String(data?.error?.code||''),String(data?.error?.type||''));
   // Only account-wide refusals affect the conversation model. An unsupported
   // audio/model/format or temporary failure is local to this message.
   if(['CECI_MODEL_CREDITS','CECI_MODEL_QUOTA','CECI_MODEL_SPEND','CECI_MODEL_USAGE','CECI_MODEL_AUTH'].includes(reason)){await blockProduction(reason);throw new Error(reason);}
   console.warn('ceci_audio_transcription_status',response.status);throw new Error('CECI_AUDIO_TRANSCRIPTION');
  }
  const transcript=typeof data?.text==='string'?data.text.trim():'';
  if(transcript.length>12000)throw new Error('CECI_AUDIO_TRANSCRIPTION');
  if(!transcript)throw new Error('CECI_AUDIO_EMPTY');
  aborted(signal);
  const result=await core.run("UPDATE messages SET body=?,media_data=json_set(media_data,'$.transcriptionState','ready','$.transcript',?,'$.transcriptionDetail','') WHERE id=? AND role='user' AND deleted_at=0 AND json_valid(media_data) AND json_extract(media_data,'$.kind')='audio'",transcript,transcript,id);
  if(!result.meta.changes)throw new Error('CECI_SUPERSEDED');return transcript;
 }catch(error){
  const reason=error instanceof Error?error.message:'';
  if(reason==='CECI_SUPERSEDED')throw error;
  await setState('unavailable',reason==='CECI_AUDIO_UNAVAILABLE'?'Áudio indisponível ou formato não suportado para transcrição.':reason==='CECI_AUDIO_EMPTY'?'Não foi possível identificar uma fala no áudio.':'Não foi possível transcrever. Ouça o áudio ou tente transcrever novamente.');
  if(reason.startsWith('CECI_'))throw error;throw new Error('CECI_AUDIO_TRANSCRIPTION');
 }finally{await core.run("DELETE FROM settings WHERE key=? AND json_extract(value,'$.owner')=?",lock,owner);}
}
