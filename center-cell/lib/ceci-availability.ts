type State={holiday?:{state?:string;endsAt?:number};whatsappReady?:boolean;config?:{enabled?:boolean};secrets?:{OPENAI_API_KEY?:boolean};ceciPaused?:boolean;ceciReply?:{state?:string};activation?:{ready?:boolean;connections?:{whatsapp?:{connected:boolean}};automation?:{ready:boolean;blockers:string[];incident?:{reason:string;at:number;message:string}|null};agent?:{validated:boolean;productionValidated:boolean;model?:string|null;mode?:string|null};steps?:{id:string;done:boolean;detail?:string}[]}};
/** Agent validation and production-channel availability are separate states. */
export function ceciAvailability(data:State|null){
 if(!data)return {label:'Carregando',tone:'pausada',detail:'Consultando o estado da Ceci.',internalReady:false};
 if(data.holiday?.state==='active')return {label:'Feriado',tone:'pausada',detail:'Aviso de fechamento ativo. O atendimento automático de cotações retorna no horário programado.',internalReady:!!data.activation?.agent?.validated};
 const steps=data.activation?.steps||[],done=(id:string)=>!!steps.find(step=>step.id===id)?.done;
 const configured=data.secrets?.OPENAI_API_KEY??(done('openai')||!!data.activation?.ready);
 if(!configured)return {label:'Configurar',tone:'pausada',detail:'Configure a chave da IA em Integrações para testar a Ceci.',internalReady:false};
 const incident=data.activation?.automation?.incident;
 if(incident)return {label:incident.reason==='CECI_MODEL_CREDITS'?'Sem créditos':'IA bloqueada',tone:'pausada',detail:incident.message+' As novas mensagens ficam na fila humana.',internalReady:!!data.activation?.agent?.validated};
 const live=!!data.config?.enabled&&!data.ceciPaused&&(data.activation?.automation?.ready??!!data.activation?.ready);
 if(live)return {label:'Ativa',tone:'ativa',detail:data.ceciReply?.state==='retryable'?'Atendimento de produção ligado. Uma conversa precisa de revisão; consulte os atendimentos.':'Atendimento automático no WhatsApp ligado. A Ceci inicia novas conversas ao receber uma mensagem.',internalReady:true};
 const internalReady=data.activation?.agent?.validated??(steps.length?done('openai')&&done('internal'):!!data.activation?.ready);
 const connected=data.whatsappReady??data.activation?.connections?.whatsapp?.connected??done('whatsapp');
 const proof=internalReady?(data.activation?.agent?.mode==='economic'?'Playground econômico validado com '+data.activation.agent.model+'. ':'Playground validado. '):'';
 if(connected&&data.ceciPaused)return {label:'Pausada',tone:'pausada',detail:proof+'Atendimento automático de produção pausado.',internalReady};
 if(connected&&data.activation?.automation)return data.activation.automation.ready?{label:'Ativando',tone:'pausada',detail:'Ativação automática do WhatsApp em andamento.',internalReady}:{label:'Pendente',tone:'pausada',detail:data.activation.automation.blockers[0]||'Preparando o atendimento de produção.',internalReady};
 if(!internalReady)return {label:'Validar',tone:'pausada',detail:steps.find(step=>['openai','internal'].includes(step.id)&&!step.done)?.detail||'Valide o acesso à IA e a resposta no playground. O WhatsApp não é necessário para o teste interno.',internalReady:false};
 return {label:'Validada',tone:'ativa',detail:(data.activation?.agent?.mode==='economic'?'Resposta validada no playground econômico com '+data.activation.agent.model+'. A homologação com o modelo de produção é acompanhada separadamente. ':'Ceci validada no playground. ')+(data.ceciPaused?'O atendimento automático de produção está desligado.':!done('whatsapp')?'A preparação do WhatsApp de produção ainda tem etapas pendentes.':'A ativação do atendimento de produção ainda tem etapas pendentes.'),internalReady:true};
}
