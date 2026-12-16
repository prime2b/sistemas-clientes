// Public WhatsApp signature uses only the authenticated profile's display name.
export function signedReply(displayName:string, body:string):string {
  const name=displayName.replace(/[*\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim();
  if(!name || !body.trim())return body;
  const lead=body.trimStart().match(/^\*?([^:*\n]{1,60})\*?:\*?(?:\s|$)/u);
  if(lead && lead[1].trim().localeCompare(name,'pt-BR',{sensitivity:'base'})===0)return body;
  return '*'+name+':*\n'+body;
}
