// Public WhatsApp signature uses only the authenticated profile's display name.
export function signedReply(displayName:string, body:string):string {
  const name=displayName.replace(/[*\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim();
  if(!name || !body.trim())return body;
  const lead=body.trimStart().match(/^\*?([^:*\n]{1,60})\*?:\*?(?:\s|$)/u);
  if(lead && lead[1].trim().localeCompare(name,'pt-BR',{sensitivity:'base'})===0)return body;
  return '*'+name+':*\n'+body;
}

type ConversationOwner={assigned?:string;assigned_user_id?:string;ownerDisplayName?:string};
export const hasAssignedAttendant=(c:ConversationOwner)=>!!(c.assigned_user_id?.trim()||c.assigned?.trim());
export const attendantName=(c:ConversationOwner)=>hasAssignedAttendant(c)?c.ownerDisplayName?.trim()||c.assigned?.trim()||'':'';
export const assignmentLabel=(name:string)=>'Atribuída para atendente'+(name?': '+name:'');
