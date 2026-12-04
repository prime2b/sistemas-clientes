type State={config?:{enabled?:boolean};secrets?:{OPENAI_API_KEY?:boolean};ceciPaused?:boolean;ceciReply?:{state?:string};activation?:{ready?:boolean;automation?:{ready:boolean;blockers:string[];incident?:{reason:string;at:number;message:string}|null};agent?:{validated:boolean;productionValidated:boolean;model?:string|null;mode?:string|null};steps?:{id:string;done:boolean;detail?:string}[]}};
/** Agent validation and production-channel availability are separate states. */
export function ceciAvailability(data:State|null){
 if(!data)return {label:'Carregando',tone:'pausada',detail:'Consultando o estado da Ceci.',internalReady:false};
 const steps=data.activation?.steps||[],done=(id:string)=>!!steps.find(step=>step.id===id)?.done;
 const configured=data.secrets?.OPENAI_API_KEY??(done('openai')||!!data.activation?.ready);
 if(!configured)return {label:'Configurar',tone:'pausada',detail:'Configure a chave da IA em Integrações para testar a Ceci.',internalReady:false};
 const incident=data.activation?.automation?.incident;
 if(incident)return {label:incident.reason==='CECI_MODEL_CREDITS'?'Sem créditos':'IA bloqueada',tone:'pausada',detail:incident.message+' As novas mensagens ficam na fila humana.',internalReady:!!data.activation?.agent?.validated};
 const live=!!data.config?.enabled&&!data.ceciPaused&&(data.activation?.automation?.ready??!!data.activation?.ready);
 if(live)return {label:'Ativa',tone:'ativa',detail:data.ceciReply?.state==='retryable'?'Atendimento de produção ligado. Uma conversa precisa de revisão; consulte os atendimentos.':'Atendimento automático no WhatsApp ligado. A Ceci inicia novas conversas ao receber uma mensagem.',internalReady:true};
 const internalReady=data.activation?.agent?.validated??(steps.length?done('openai')&&done('internal'):!!data.activation?.ready);
 if(!internalReady)return {label:'Validar',tone:'pausada',detail:steps.find(step=>['openai','internal'].includes(step.id)&&!step.done)?.detail||'Valide o acesso à IA e a resposta no playground. O WhatsApp não é necessário para o teste interno.',internalReady:false};
 return {label:'Validada',tone:'ativa',detail:(data.activation?.agent?.mode==='economic'?'Resposta validada no playground econômico com '+data.activation.agent.model+'. A homologação com o modelo de produção é acompanhada separadamente. ':'Ceci validada no playground. ')+(data.ceciPaused?'O atendimento automático de produção está desligado.':!done('whatsapp')?'A preparação do WhatsApp de produção ainda tem etapas pendentes.':'A ativação do atendimento de produção ainda tem etapas pendentes.'),internalReady:true};
}
