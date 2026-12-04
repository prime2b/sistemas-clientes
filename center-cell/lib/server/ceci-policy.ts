export const CECI_ACTIVATION_POLICY='connected-auto-v2';
export const CECI_ACTIVATION_POLICY_KEY='ceci:activationPolicy';
export const CECI_SESSION_IDLE_MS=24*60*60*1000;
export function shouldRestartWithCeci(conversation:{status:string;assigned:string;claimed_at?:number},enabled:boolean,hasText:boolean,agentHasReplied:boolean,sharedInbox=false,activity?:{lastInteraction:number;now:number}){
  if(!enabled||!hasText)return false;
  if(conversation.status==='closed')return true;
  // A handoff owns the current session, not every future visit by this number.
  // A recent human claim also keeps ownership even if the last message is old.
  if(sharedInbox)return conversation.status==='human'&&!!activity?.lastInteraction&&activity.now-Math.max(activity.lastInteraction,Number(conversation.claimed_at||0))>=CECI_SESSION_IDLE_MS;
  return conversation.status==='human'&&!conversation.assigned&&!agentHasReplied;
}

/** A greeting has no commercial assertion to verify; all other requests consult normally. */
export function openingGreeting(messages:{role:string;body:string}[]){
 if(!messages.length||messages.length>4||messages.some(m=>m.role!=='user'))return false;
 return messages.every(m=>{
  const text=m.body.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();
  return /^(?:(?:oi+|ola+|oie+|opa|bom dia|boa tarde|boa noite|tudo bem|tudo bom|tudo certo|como vai)(?: |$))+$/.test(text);
 });
}
