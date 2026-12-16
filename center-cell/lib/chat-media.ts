export const MAX_MEDIA_BYTES=16*1024*1024;
export const MEDIA_CHUNK_BYTES=2*1024*1024;
export type MediaKind='image'|'video'|'audio'|'document'|'sticker';
export type MediaState='pending'|'ready'|'unavailable';
export type ImageReading={kind:'part'|'team'|'unclear'|'unavailable';items:{part:string;model:string}[]};
export type ChatMedia={kind:MediaKind;name:string;mime:string;size:number;caption:string;state:MediaState;seconds?:number;pages?:number;detail?:string;canRetry?:boolean;transcriptionState?:'pending'|'ready'|'unavailable';transcript?:string;transcriptionDetail?:string;transcriptionAt?:number;openingGuard?:boolean;imageReading?:ImageReading;saleReceiptId?:number};
export const mediaLabels:Record<MediaKind,string>={image:'Foto',video:'Vídeo',audio:'Áudio',document:'Documento',sticker:'Figurinha'};
const mimeByExtension:Record<string,string>={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',ogg:'audio/ogg',opus:'audio/ogg',mp3:'audio/mpeg',m4a:'audio/mp4',wav:'audio/wav',aac:'audio/aac',flac:'audio/flac',pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',csv:'text/csv',txt:'text/plain',zip:'application/zip',odt:'application/vnd.oasis.opendocument.text',ods:'application/vnd.oasis.opendocument.spreadsheet',heic:'image/heic',heif:'image/heif'};
export function cleanFilename(value:unknown){return String(value||'arquivo').replace(/[\x00-\x1f\x7f/\\]/g,'_').trim().slice(0,180)||'arquivo';}
export function fileExtension(name:string){return name.toLowerCase().match(/\.([a-z0-9]{1,8})$/)?.[1]||'';}
export function mimeExtension(mime:string){return Object.entries(mimeByExtension).find(([,m])=>m===mime)?.[0]||'bin';}
export function classifyUpload(name:string,reportedMime:string):{kind:MediaKind;mime:string;extension:string;name:string}|null{
 const safe=cleanFilename(name),extension=fileExtension(safe);let mime=mimeByExtension[extension];if(!mime)return null;
 if(extension==='webm'&&reportedMime.toLowerCase().startsWith('audio/'))mime='audio/webm';
 const kind:MediaKind=mime.startsWith('image/')&&!['image/heic','image/heif'].includes(mime)?'image':mime.startsWith('video/')?'video':mime.startsWith('audio/')?'audio':'document';
 return {name:safe,extension,mime,kind};
}
export function parseMedia(value:unknown):ChatMedia|null{
 try{const m=typeof value==='string'?JSON.parse(value):value as ChatMedia;if(!m||!Object.hasOwn(mediaLabels,m.kind)||typeof m.name!=='string'||!['pending','ready','unavailable'].includes(m.state))return null;return m as ChatMedia;}catch{return null;}
}
export function mediaBody(media:ChatMedia){return '['+mediaLabels[media.kind]+(media.kind==='document'?' · '+media.name:'')+']'+(media.caption?' '+media.caption:'');}
export function formatMediaSize(bytes:number){return bytes>0?(bytes>=1024*1024?`${(bytes/(1024*1024)).toFixed(1).replace('.',',')} MB`:`${Math.max(1,Math.round(bytes/1024))} KB`):'';}
export function mediaUrl(messageId:string,download=false){return '/api/chat-media?id='+encodeURIComponent(messageId)+(download?'&download=1':'');}
