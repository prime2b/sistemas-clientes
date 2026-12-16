import {businessDay} from './ceci-session-policy';

export const inboxQueues=[
  {key:'serving',label:'Atendendo',description:'Conversas em andamento com a Ceci ou com a equipe.'},
  {key:'unanswered',label:'Não atendidas',description:'Clientes que ainda não receberam a primeira resposta deste atendimento.'},
  {key:'waiting',label:'Aguardando atendimento',description:'Conversas encaminhadas para a equipe que ainda não foram assumidas.'}
] as const;
export type InboxQueue=typeof inboxQueues[number]['key'];
type Conversation={channel?:string;status?:string;archived_at?:number;assigned?:string;assigned_user_id?:string;claimed_at?:number;last_inbound?:number;lastUserId?:string;sessionReplyAt?:number;sessionQueueAt?:number};
export function inboxQueue(c:Conversation):InboxQueue|null{
  if(c.channel==='test'||c.archived_at||c.status==='closed')return null;
  const inbound=Number(c.last_inbound||0),hasInbound=!!(inbound||c.lastUserId);
  // Compare with the last customer's visit, not the time the operator opens the inbox.
  const day=businessDay(inbound);
  const inVisit=(at:number|undefined)=>Number(at)>0&&(!day||businessDay(Number(at))>=day);
  const replied=inVisit(c.sessionReplyAt);
  if(c.status==='human'){
    if(c.assigned_user_id||c.assigned||inVisit(c.claimed_at)&&replied)return 'serving';
    if(inVisit(c.sessionQueueAt)||replied)return 'waiting';
  }
  if(c.status==='bot'&&replied)return 'serving';
  return hasInbound?'unanswered':null;
}
