# WhatsApp pela Z-API

A central usa a instância Z-API configurada pelo administrador. O menu, os dados, as credenciais de outros serviços e a configuração da Ceci permanecem preservados.

## Configuração

Em Integrações → WhatsApp, configure ID da instância, token da instância e **Client-Token** (token de segurança da conta Z-API). Todos os pedidos passam pelo servidor. O navegador recebe somente indicadores de credenciais configuradas, o ID da instância, estados sanitizados e o QR Code real.

O Client-Token é diferente do token da instância. Sem ele, a central mostra a configuração pendente e não chama a API para gerar um QR fictício.

### Atualização do Client-Token

O botão **Validar e salvar** consulta `/status` com o novo Client-Token antes de substituir a credencial atual. O candidato fica apenas na memória dessa solicitação durante a validação. Erro de autenticação, indisponibilidade ou resposta inválida preservam a credencial anterior e a configuração da Ceci. Atualizações simultâneas são serializadas.

Após a validação, o token é cifrado com a proteção existente no servidor. A central confirma o estado do aparelho e prepara os callbacks com a nova credencial, sem desconectar o WhatsApp, solicitar outro QR, apagar a prova de recebimento ou desligar a Ceci. Uma pausa automática anterior por validação pode ser retomada quando os requisitos estiverem prontos; a pausa manual continua respeitada inclusive nas verificações seguintes. Não são enviadas mensagens nem feitas chamadas à IA ao atualizar a credencial.

Um aparelho realmente desconectado continua sendo informado como desconectado. Se a preparação dos callbacks falhar depois do salvamento, a interface informa que o token foi validado e salvo e que o recebimento aguarda recuperação. As verificações de conexão existentes tentam preparar o canal novamente. As demais credenciais mantêm o comportamento anterior.

`tests/zapi-token-update-runtime.mjs` verifica a rota de gestão, validação antes da gravação, criptografia, preservação da ativação/pausa, recuperação do canal, falhas parciais, permissões e ausência de segredos nas respostas. Pode executar o mesmo conjunto contra a rota compilada com `TOKEN_COMPILED=1`.

Ao gerar o QR ou reparar o recebimento, o servidor registra cinco callbacks na instância: as duas variantes de mensagens recebidas, conexão, desconexão e status das mensagens. A variante `received-delivery` tem prioridade na Z-API quando as notificações próprias estão habilitadas; ambas apontam para a mesma central, que continua ignorando mensagens próprias. Cada atualização exige confirmação `value: true`. O callback usa uma chave aleatória de 256 bits, protegida no servidor, e valida também o ID da instância. A versão da política e a chave do callback participam da impressão digital: instâncias já pareadas corrigem automaticamente configurações antigas na próxima confirmação de conexão.

Variáveis de runtime, nunca no Git ou no manifesto:

- `ZAPI_INSTANCE_ID`, `ZAPI_INSTANCE_TOKEN`, `ZAPI_CLIENT_TOKEN`: segredos da instância/conta.
- `ZAPI_WEBHOOK_URL`: URL HTTPS de `/api/z-api/events` na origem Sites da aplicação.
- `ZAPI_WEBHOOK_SECRET`: gerado e cifrado no primeiro cadastro dos callbacks, ou fornecido como segredo de runtime.
- `CONFIG_ENCRYPTION_KEY`: chave existente para cifrar configurações sensíveis.

O QR expira em 20 segundos. A tela renova após 15 segundos, até três solicitações; depois exige interação. Se a instância já estiver conectada, a tela apresenta o estado conectado. Verificações adicionais exigidas pelo WhatsApp são encaminhadas à alternativa oficial da Z-API.

A resposta de pareamento entrega o QR sem aguardar a preparação dos callbacks, que continua em segundo plano na mesma solicitação do servidor. A confirmação de conexão continua preparando o recebimento antes de ativar a Ceci. Uma falha de preparação não descarta um QR real já obtido; a interface informa a pendência.

A tela limita cada solicitação a 28 segundos, incluindo a leitura da resposta, e libera a tentativa seguinte com erro visível quando o tempo termina. Ações de pareamento cancelam consultas antigas, evitando que uma recusa do token anterior ou um status atrasado substitua o QR novo. O contador usa a validade restante informada pelo servidor em relação ao relógio local, e consultas de status não renovam a validade do mesmo QR. Após salvar um Client-Token validado com aparelho desconectado, o painel aberto solicita um QR automaticamente; a volta posterior à página apenas consulta o estado, sem repetir essa ação.

O controlador chama o `fetch` nativo com seu contexto global preservado. Isso evita `Illegal invocation` no navegador tanto na consulta de status quanto na geração do QR, antes mesmo de o pedido chegar ao servidor.

`tests/whatsapp-pairing-runtime.mjs` cobre o contexto exigido pelo `fetch` do navegador, ordem de respostas, consultas obsoletas, cancelamento, espera limitada e contagem relativa. `tests/zapi-runtime.mjs` verifica que a rota retorna o QR enquanto a preparação de eventos ainda está bloqueada em uma fixture, e pode usar a rota compilada com `ZAPI_PAIR_COMPILED=1`.

## Atendimento

Mensagens recebidas possuem identificação determinística e uma trava por contato. Repetições de webhook não criam outro atendimento ou resposta já confirmada. Ecos da API, mensagens próprias, grupos, newsletters, edições e mensagens ainda aguardando descriptografia são ignorados. Mídias seguem para atendimento humano. IDs privados `@lid` são aceitos sem tratá-los como telefone real; associações a telefones são feitas apenas quando fornecidas pelo provedor.

A leitura do QR inicia a Ceci após a confirmação real da conexão; a geração do QR sozinha não a ativa. Essa ação remove a pausa anterior e prepara o atendimento de novas mensagens, sem enviar saudações espontâneas ou consumir tokens. Na primeira confirmação após a adoção desta política, sessões já conectadas também são preparadas. A ativação verifica chave de IA, ERP, catálogo disponível, credenciais, recebimento configurado e sessão conectada; não exige uma primeira mensagem já recebida nem refazer testes internos históricos.

A Ceci segue as configurações existentes e a propriedade humana da conversa. Uma pausa manual posterior permanece válida enquanto a conexão permanece ativa. A política de produção solicitada reativa a Ceci na próxima conexão ou reconexão realmente confirmada; assim também funciona a ação explícita Conectar/Ativar. A rotação de Client-Token não é uma reconexão de atendimento e preserva a pausa. Desconectar cancela essa solicitação. Conversas criadas durante a pausa e ainda sem participação da equipe/Ceci retomam com uma nova mensagem, sem assumir atendimentos já atribuídos ou respondidos. A integração atende ao bot e às respostas das atendentes no mesmo painel. Confirmações de envio/entrega/leitura são monotônicas e podem chegar antes da gravação da mensagem.

## Novas visitas e devolução à Ceci

A atribuição humana vale para a sessão atual. Mensagens de texto em conversas finalizadas ou sem interação pública há 24 horas iniciam uma nova sessão com a Ceci, desde que a automação esteja disponível. Uma atendente que acabou de assumir mantém a posse mesmo quando o histórico é antigo. A janela considera mensagens do cliente, Ceci e equipe, além da última ação de assumir; notas internas não prolongam sozinhas a sessão. Mídias que exigem atendimento humano e a pausa global continuam impedindo respostas automáticas; mensagens de voz elegíveis podem ser transcritas.

Ao reiniciar, a central preserva o histórico para a equipe, mas começa o contexto da IA na nova mensagem, limpa o pedido anterior e remove a atribuição antiga. A atualização compara a posse original para não sobrescrever alguém que assumiu durante o recebimento.

A ação explícita **Devolver à Ceci** valida a disponibilidade, limpa também a data da posse e agenda a resposta a uma mensagem pendente imediatamente. Se alguém já respondeu à última mensagem, a ação não cria uma nova resposta; repetições continuam protegidas pela fila e pela identificação do lote. Uma pausa ou conexão pendente é informada ao operador, sem apresentar uma devolução bem-sucedida que não pode responder.

Os receptores `/api/uazapi/events` e `/api/whatsapp-web/events` estão desativados (410) para não processar a mesma conversa por dois provedores. Segredos antigos permanecem protegidos para permitir retorno ao checkpoint, sem serem utilizados pelo canal atual.

## Verificação

`node --experimental-strip-types tests/zapi-runtime.mjs` exercita rotas reais e o motor da Ceci em D1/SQLite isolado, com HTTP simulado e sem mensagens externas. Cobre autenticação, origem, callbacks, QR, duplicação, IDs privados, propriedade humana, resposta da atendente, fotos, recibos e desconexão.

Esses testes não substituem a validação da instância real: adicionar o Client-Token, vincular o aparelho e receber uma mensagem de teste antes de liberar o número para clientes. A interface distingue aparelho conectado, Ceci ativa e recebimento validado. A homologação histórica continua disponível separadamente e não bloqueia o primeiro atendimento.

Referências oficiais: [Client-Token](https://developer.z-api.io/security/client-token), [QR Code](https://developer.z-api.io/instance/qrcode), [eventos recebidos](https://developer.z-api.io/webhooks/on-message-received), [IDs privados](https://developer.z-api.io/tips/lid).

## Entrada em produção com um WhatsApp já utilizado pela equipe

O incidente de 04/12/2026 registrou dez recusas da API de IA com HTTP 429 e código `credit_balance_exhausted`. O receptor também permitia que uma conversa não conhecida na central entrasse no bot sem considerar os atendimentos já abertos no aparelho. O texto técnico de demora não representava a causa real.

- A conexão confirmada estabelece uma fronteira temporal local imediatamente. A Ceci é ativada quando os requisitos reais estiverem prontos, independentemente da listagem de chats. A proteção de histórico roda em segundo plano, em páginas de até 25 chats, com retomada do cursor, diagnóstico de falha e intervalo progressivo entre tentativas. Conversas anteriores com atividade nas últimas 24 horas ficam protegidas para a equipe; a varredura não reclassifica como antigo um contato que acabou de enviar uma mensagem nova. Enquanto o histórico estiver incompleto, uma saudação ou solicitação comercial clara de um contato sem contexto conhecido pode iniciar a Ceci; confirmações soltas, pedidos de entrega e referências anteriores ficam com a equipe. A posse humana conhecida prevalece, inclusive se descoberta durante a geração. Nenhuma mensagem antiga é respondida automaticamente. A Z-API pode não permitir determinar toda a origem do contexto de um contato ainda não importado. O indicador operacional independe do diagnóstico `zapi:inboxScan`; `check:ceciActivation` registra a última ativação observada.
- Eventos com horário ausente, anterior à conexão ou atrasado mais de cinco minutos não disparam a IA. Respostas claramente dependentes de contexto sem histórico na central ficam com a equipe. Eventos repetidos são reconhecidos pelo identificador; não reiniciam a resposta. Mensagens enviadas pela equipe diretamente no WhatsApp são recebidas como respostas humanas, com origem identificada. Ecos da API, reações, transmissões e respostas a status não iniciam a Ceci. As atendentes podem devolver explicitamente uma conversa à agente após revisar o contexto.
- Se uma resposta falhar, a conversa vai à fila humana com nota interna. Não é enviada a antiga mensagem genérica de demora, nem registrada uma resposta inexistente. Falhas definitivas de saldo, cota, credencial ou acesso bloqueiam novas chamadas de produção. A validação anterior do playground permanece registrada, mas o indicador operacional mostra o bloqueio real. A recuperação dos casos antigos é feita sem mandar mensagens aos clientes.
- Após resolver a causa em sua conta de IA, abra Integrações → OpenAI → **Verificar recuperação**. O botão executa uma resposta curta do modelo de produção, sem dados de clientes, com até 128 tokens de saída. Apenas uma resposta real concluída remove o bloqueio. A posse humana e uma pausa explícita são preservadas. O teste não compra créditos nem altera o modelo configurado; não envia mensagens pendentes. Na próxima mensagem nova elegível, uma conversa encaminhada exclusivamente por falha técnica da IA e ainda sem intervenção humana retoma automaticamente a Ceci, preservando o contexto. Isso inclui os registros de falhas da versão anterior. Encaminhamentos comerciais, ações da equipe, mídia/contexto protegido e envios de resultado incerto permanecem com a equipe. Se houver histórico externo desconhecido ou mudou a conexão, exige-se uma nova solicitação clara.

Os testes de regressão usam a rota real, D1 isolado e provedores simulados: pareamento com lista paginada, falha na consulta de chats, mensagens antigas, intervenção humana no celular, nova cotação, recusa 429 entre vários clientes, reenvio de evento, bloqueio e verificação de recuperação. A liberação real requer saldo disponível, pareamento e conferência de uma nova conversa controlada com a equipe; resultados simulados não confirmam o saldo ou a entrega real.

Documentação Z-API: [lista de chats](https://developer.z-api.io/chats/get-chats), [webhooks recebidos](https://developer.z-api.io/webhooks/on-message-received-examples), [notificar mensagens enviadas pelo próprio aparelho](https://developer.z-api.io/webhooks/update-notify-sent-by-me).

## Mídias, documentos e áudio no atendimento

A central guarda arquivos recebidos por meio dos campos de mídia autenticados do webhook Z-API (imagem, áudio, vídeo, documento, GIF/vídeo circular e figurinha). O arquivo é copiado de um endereço HTTPS permitido para o bucket privado `BUCKET` no servidor; o histórico guarda os metadados, legenda, duração/páginas quando disponíveis. O link do provedor é privado e removido após a cópia. Mensagens de visualização única permanecem identificadas, sem cópia permanente. Se o arquivo não estiver disponível, o chat explica a falha e permite tentar novamente quando há uma fonte válida. Arquivos que chegaram antes desta funcionalidade apenas como texto informativo não podem ser recuperados se a Z-API não reenviar o evento de mídia.

A interface compartilhada exibe fotos ampliáveis, áudio e vídeo com controles nativos, documentos com nome e tamanho e PDF com abertura/descarga. A seção Mídias e arquivos separa os tipos. O clipe permite selecionar até seis arquivos, colar imagens e arrastar arquivos sobre o compositor; cada arquivo tem prévia, legenda (quando o tipo aceita) e progresso. O microfone solicita autorização do navegador, grava por até cinco minutos e permite ouvir antes de enviar. O envio só ocorre após confirmação da atendente; anexos ficam limitados a 16 MiB por arquivo, incluindo uploads e recebimentos maiores. Imagens JPEG/PNG/WebP/GIF, áudios comuns, MP4/WebM/MOV, PDF, documentos Office, CSV/TXT, ZIP e alguns formatos de documento adicionais são aceitos conforme extensão. O provedor pode rejeitar codecs/formatações incompatíveis; arquivos de imagem HEIC/HEIF são tratados como documentos. Formatos de execução e HTML/SVG não são habilitados para upload.

Os uploads são divididos em partes de 2 MiB para respeitar o limite de entrada do gateway Netlify. A rota final confere propriedade do atendimento, estado humano/ativo, conexão, tamanho e formato, e usa os endpoints Z-API `/send-image`, `/send-audio`, `/send-video` e `/send-document/{extension}`. O anexo é preservado no histórico com status **Enviando**, depois **Enviada ao canal** quando a API confirma um identificador. Uma interrupção deixa **Envio não confirmado**, sem nova tentativa automática. Os recibos usam o mesmo mecanismo de confirmação do restante da conversa. Downloads e reprodução por intervalos exigem sessão válida e acesso à conversa; exclusão na central retira o acesso e remove o arquivo armazenado. Partes de uploads abandonados são limpas após uma hora. Imagens, vídeos e documentos continuam com a equipe. Áudios comuns recebidos em uma conversa elegível para a Ceci são tratados como mensagens do cliente.

Referências: [mídia recebida](https://developer.z-api.io/webhooks/on-message-received-examples), [expiração de arquivos](https://developer.z-api.io/tips/file-expiration), [envio de imagem](https://developer.z-api.io/message/send-message-image), [áudio](https://developer.z-api.io/message/send-message-audio), [vídeo](https://developer.z-api.io/message/send-message-video), [documentos](https://developer.z-api.io/message/send-message-document).

### Mensagens de voz e transcrição

A origem Backblaze de arquivos temporários da Z-API (`fNNN.backblazeb2.com/file/temp-file-download/instances/...`) é aceita, além das origens já autorizadas. O áudio Ogg/Opus é guardado no R2 e servido com tipo de conteúdo e extensão compatíveis, suporte a intervalos e sessão autenticada. Mensagens de visualização única permanecem indisponíveis.

Antes de consultar o catálogo ou gerar uma resposta, a Ceci transcreve os áudios pendentes da conversa com `gpt-transcribe`, pela chave OpenAI já configurada. A mensagem original conserva sua gravação; o texto transcrito integra o histórico normal, inclusive nas consultas de produtos. A transcrição fica visível no chat e é reutilizada em chamadas posteriores. O modelo de diálogo, as instruções e as consultas comerciais permanecem os mesmos. A resposta é enviada em texto pelo WhatsApp, seguindo o fluxo de cotação e encaminhamento.

Conversas atribuídas ou encaminhadas continuam sob responsabilidade da equipe; nesses casos o player permanece disponível e o botão Transcrever áudio permite obter o texto sem disparar a Ceci. Reenvios do webhook não disparam resposta duplicada. Falhas de arquivo ou transcrição são encaminhadas à equipe sem inventar conteúdo, sem apagar o áudio e sem bloquear outras conversas por uma falha específica de formato. A transcrição é uma chamada faturável à OpenAI. Limite de arquivo da central: 16 MiB. Para áudios históricos descartados antes desta correção, é necessário receber novamente o arquivo ou seu evento original; a central não inventa nem recupera uma URL que não foi armazenada.

Referências: [exemplos de webhook](https://developer.z-api.io/webhooks/on-message-received-examples), [transcrição de arquivos](https://developers.openai.com/api/docs/guides/speech-to-text).

### Resposta rápida e reinício após exclusão

A recepção em produção usa uma janela curta de 150 ms mais 250 ms de estabilização, no lugar de 700 ms mais 650 ms. Fragmentos adicionais ainda são agrupados e respostas superadas nunca são publicadas. Saudações iniciais inequívocas no fluxo de catálogo não aguardam chamadas ao MercadoPhone: o modelo configurado e o tom da agente são mantidos, e o cadastro será consultado antes da primeira solicitação comercial. Nas cotações, as variantes do telefone são consultadas em paralelo, a conexão de leitura do ERP é reutilizada e as chamadas têm prazo de 8 s por requisição, limitado pelo prazo geral da resposta. Preços e disponibilidade ainda exigem consulta atual ao produto exato. A conversa aberta no painel se atualiza a cada 2 s enquanto visível. O último atendimento concluído grava tempos de fila, geração e entrega (ms) em `check:ceciReply`, sem dados de clientes.

Excluir definitivamente uma conversa grava um limite temporal por contato e LID conhecido. Eventos anteriores são descartados e uma nova mensagem após a exclusão pode iniciar uma sessão limpa. A proteção de contatos do início do pareamento não deve impedir essa nova sessão. A proteção continua válida para atividade humana nova ou desconhecida e para eventos históricos. Na reconexão não se reenvia o histórico; as novas mensagens elegíveis iniciam a Ceci. Uma conversa não atribuída que recebeu somente mensagens durante a pausa volta à Ceci ao chegar nova mensagem após a ativação.

Alterar o modelo em Integrações não equivale a uma pausa manual. O controle explícito de pausa permanece válido até uma nova conexão real ou até o administrador ativar a Ceci. Erros de créditos/credenciais continuam bloqueando envios.

### Recuperação automática da sessão já conectada (política v2)

Uma sessão existente com pausa legada é reconciliada uma única vez, após a conexão confirmada e os requisitos operacionais verificados. A adoção grava a política, remove a pausa antiga e habilita a produção em uma transação. O painel autenticado, o webhook de nova mensagem elegível e o worker programado já existente compartilham a política. A central verifica o estado da Z-API com intervalo limitado e reúne as páginas de preparação pendentes; uma conexão atual não depende de passar novamente pelo QR. O estado de produção independe de homologação histórica do playground. Pausa explicitamente solicitada depois da adoção continua válida enquanto a mesma conexão permanece ativa; a próxima conexão real retoma a Ceci. A rotação de Client-Token preserva a pausa. Alterações de prompt/modelo e formulários desatualizados não gravam uma pausa manual sem a ação explícita do operador. Nenhum backlog é reenviado e os bloqueios reais de IA, dados e recebimento continuam impedindo respostas sem segurança.

O menu indica Ativando/Ativa, pausada, pendente ou validação do playground de forma distinta. A faixa no atendimento usa a configuração persistida e a disponibilidade real, e não o rascunho de configurações.

## Modo Feriado (fechamento programado)

Em Configurações → Plataforma → Modo Feriado, a administração pode definir início, retorno e mensagem. O primeiro período aprovado vigora em 08/12/2026 até 09/12/2026 às 08h (America/Sao_Paulo). Ao receber um evento individual novo, o receptor guarda a mensagem normalmente e envia o aviso uma vez por contato/identidade conhecida no período, sem chamar IA ou ERP. Conversas atuais, inclusive atribuídas, conservam a posse; uma resposta humana já enviada ao evento prevalece. Eventos repetidos, antigos ou de grupos não recebem o aviso. A mensagem da madrugada é ajustada para informar o retorno hoje às 8h. O corte de horário é comparado no servidor em toda nova recepção; não depende de cron, painel aberto, alteração de prompt ou nova conexão. Não há replay dos avisos após o término; novas mensagens elegíveis retomam a operação normal, respeitando pausas explícitas e disponibilidade real dos serviços.

## Sessões diárias e retorno ao fluxo anterior (v105)

Em Configurações → Plataforma → Fluxo de atendimento da Ceci, o modo diário é o padrão. A primeira mensagem nova de cada dia civil em America/Sao_Paulo inicia uma sessão de cotação, mesmo para contatos recorrentes. Conversas encerradas e solicitações independentes de peças depois de um recibo de venda reconhecido também iniciam sessão. São preservados os históricos e orçamentos; a memória comercial anterior deixa de ser usada no novo atendimento. A equipe continua responsável quando assumiu, respondeu ou recebeu encaminhamento comercial naquele dia. A saudação automática conhecida do WhatsApp Business não equivale a uma resposta humana. Mensagens antigas, ecos, duplicatas, grupos e eventos fora da sessão não disparam respostas.

O agrupamento de mensagens conserva pedidos de múltiplas peças. Quando há mais de uma solicitação, a ferramenta de lote consulta cada peça, respeita o modelo e a compatibilidade e encaminha somente após as consultas; pendências não confirmadas são explicitadas e nenhuma quantidade de estoque é informada ao cliente. Falha técnica antes do envio pode gerar um único aviso por sessão; se um envio não for confirmado, não é repetido automaticamente. Uma nova mensagem elegível pode disparar uma validação breve do modelo em caso de bloqueio persistente, limitada a uma tentativa a cada cinco minutos, sem replay. O modo Feriado e a pausa manual mantêm prioridade.

O botão **Voltar ao fluxo anterior** restaura a regra de admissão de v104 para as próximas mensagens, sem reconectar o WhatsApp. **Ativar fluxo diário** reabilita a política nova. A alternância não desfaz atribuições já alteradas nem modifica históricos, orçamentos, integrações ou o período de feriado. A versão 104 também permanece como ponto de retorno integral do código.

## Listas de peças (v106)

No fluxo de catálogo para lojistas, pedidos múltiplos são conferidos por linha antes da busca rápida de um único produto. A mesma regra vale no playground e no WhatsApp, independentemente da política de sessões. O índice local identifica candidatos; a resposta usa apenas os centavos retornados na consulta atual do SKU na tabela comercial de lojista. Família da peça, modelo, versão e especificações são conferidos outra vez na descrição obtida do MercadoPhone. Os cards e o texto levam a identificação da linha. Itens sem identificação suficiente são esclarecidos; sem correspondência ou confirmação atual são discriminados e seguem para a equipe. Não há estimativa de preços, reserva de estoque ou novo orçamento criado por esse fluxo.

### Nova cotação após um atendimento humano

Com o fluxo diário ativo, a primeira mensagem do cliente em outro dia (horário de São Paulo) inicia uma nova sessão. A conversa permanece no histórico; a nova cotação não herda a atendente, o carrinho ou o orçamento da visita anterior. Nenhum contato é acionado pela simples virada do dia. Se uma atendente já assumiu ou respondeu na nova visita, a Ceci respeita esse atendimento.

Para respostas enviadas pelo aparelho da loja, a data utilizada é a do envio no WhatsApp. Uma resposta das 23h59 que chega à central depois da meia-noite não bloqueia um pedido de preço do novo dia. Após listar as opções, a Ceci segue o encaminhamento comercial configurado.

### Leitura de fotos pela Ceci

Se a Ceci estiver atendendo, fotos JPG, PNG e WebP compartilhadas normalmente pelo WhatsApp podem informar a cotação. A foto é arquivada no mesmo armazenamento privado dos anexos e a leitura usa uma chamada de visão separada. São consideradas até duas imagens pendentes por turno, de até 4 MB cada. O histórico mantém a mídia e sua legenda originais e guarda apenas o tipo de peça e a identificação legível do modelo como pistas. Aparência sem rótulo não confirma modelo; preço e disponibilidade continuam sujeitos à consulta e conferência no MercadoPhone. A Ceci pede o dado faltante quando não dá para cotar, preserva a equipe em conversas assumidas e encaminha imagens de comprovantes para conferência humana.

### Quando o cliente manda algo que não é cotação

A Ceci atende assuntos gerais e usa o contexto já enviado, inclusive a legenda de fotos, PDFs e vídeos. Ela pode responder, pedir uma informação útil ou encaminhar a conversa com um resumo quando é preciso conferir um pedido, uma nota fiscal, uma garantia ou um pagamento. O recebimento de um comprovante não confirma pagamento. PDFs e vídeos são guardados para a equipe; a Ceci usa a legenda e o que o cliente contar sobre o conteúdo. Uma nova pergunta de preço ou sobre peças continua pelo fluxo existente do MercadoPhone.

### Comprovante de venda na conversa

Por padrão, os PDFs de recibo enviados pelo MercadoPhone no mesmo número conectado à central aparecem na conversa pelo retorno de mensagens enviadas da Z-API. O retorno é registrado sem disparar outro envio, sem ativar a Ceci e sem reabrir a conversa. O arquivo fica disponível para a equipe pelo armazenamento privado de anexos.

Em Configurações → Plataforma → Comprovantes de venda, **Verificar PDFs no MercadoPhone** consulta os anexos recentes sem enviar nada. A API pública não fornece uma geração de recibo de venda; o envio pela central usa apenas o PDF original vinculado ao ID da venda no endpoint de arquivos, com a venda confirmada como concluída. É preciso desativar o remetente automático no MercadoPhone antes de trocar para o envio pela central.

O envio pela central usa a verificação agendada a cada 15 minutos, somente para arquivos novos após ativar o recurso. A conversa precisa estar vinculada ao mesmo cadastro do comprador, com o mesmo número e mensagem recente. Sem confirmação do destinatário, com PDF ausente ou com venda cancelada, nada é enviado. A central registra o envio original de cada venda uma vez e mantém como não confirmado um envio que perdeu a confirmação da Z-API, sem repetir automaticamente. Alterar a instância do WhatsApp exige reativar a automação para o novo número.
