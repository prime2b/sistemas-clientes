# Center Cell — Central de atendimento

Código-fonte da plataforma de atendimento da Center Cell, com a agente Ceci, catálogo MercadoPhone, orçamentos, central compartilhada de atendentes e integração WhatsApp via Z-API.

## Versão desta publicação

- Sites: versão 119.
- Commit de origem: `b7588c1eda3d6d41cb183bcfbbab85218823f2d5`.
- Aplicação: https://center-cell-atendimento.netlify.app
- Origem: https://center-cell-atendimento.fredborrasca.chatgpt.site
- Modelos e credenciais existentes preservados. Playground econômico continua separado da homologação e produção.

## Comprovantes de venda do MercadoPhone

O recibo enviado pelo WhatsApp conectado é registrado na conversa sem reenvio. O modo de envio pela central verifica novos PDFs originais de vendas concluídas, exige o comprador confirmado e só deve ser ativado depois de desligar o envio automático no MercadoPhone.

## Atendimento geral da Ceci

O fluxo de assuntos gerais usa a conversa e as legendas de arquivos para responder, esclarecer ou passar para a equipe com contexto. A cotação continua com consulta e confirmação de preços no MercadoPhone.

## Leitura de fotos do WhatsApp

A Ceci pode usar peças e modelos legíveis nas fotos para pesquisar o catálogo. Os preços são sempre consultados no MercadoPhone; imagens ambíguas geram uma pergunta e comprovantes seguem para conferência humana.

## Nova cotação no dia seguinte

No fluxo diário, a Ceci inicia a nova cotação sem herdar a atribuição ou os itens de ontem. O horário de envio das mensagens da atendente no WhatsApp determina o dia da atividade, inclusive quando chegam atrasadas pela integração.

## Atribuição na lista de conversas

A etiqueta usa o perfil vinculado à conversa ao assumir ou transferir. A atribuição confirmada aparece na lista de imediato e uma atualização anterior não pode sobrescrevê-la.

## Filas do atendimento

Atendendo, Não atendidas e Aguardando atendimento mostram etapas distintas da visita atual. Leitura, notas internas e saudação nativa não contam como primeira resposta. Encaminhar e assumir atualizam a fila usando o estado da conversa; arquivadas e finalizadas permanecem nos filtros adicionais.

## Identificação da atendente

A conversa mostra a responsável atual e preserva o nome de quem enviou cada resposta. Respostas de texto e orçamentos enviados pela central levam a assinatura do perfil no WhatsApp.

## Pesquisa de peças e leitura direta do catálogo

A Ceci reconhece pedidos em balões separados, preserva o zero de G06 e distingue a tecla externa de um flex. Quando o índice local não confirma uma peça, consulta o inventário atual e revalida cada código antes de enviar preços. Consulta incompleta não é falta de estoque. O checkpoint anterior é a versão 111.

## Novas cotações enquanto a equipe não assumiu

No fluxo diário, uma nova pergunta sobre outra peça reabre a consulta ao catálogo após um encaminhamento comercial sem responsável. A Ceci reconhece campainha, inclusive a grafia campanhia, e diferencia o alto-falante externo do auricular. O preço é confirmado por SKU. Agradecimentos, fechamento da compra e atendimento humano efetivo permanecem com a equipe. Não há disparos retroativos. A versão 110 permanece como checkpoint.

## Consulta de frontais Samsung Galaxy

A Ceci reconhece frontal, tela e display mesmo quando o nome no catálogo usa apenas SAMSUNG ou o modelo. A busca combina família e modelo e respeita 4G, 5G e aro quando o cliente os especifica. Só apresenta preços e disponibilidade revalidados por SKU. O checkpoint anterior é a versão 109.

## Pedidos em mensagens separadas

A Ceci associa a peça e o modelo informados pelo cliente no mesmo pedido, mesmo quando ela faz uma pergunta entre os balões. Modelos conflitantes exigem confirmação. Uma cotação concluída ou uma resposta humana encerra esse contexto. A versão 108 permanece como checkpoint.

## Mensagens e cotações

A versão 108 mantém figurinhas sem legenda no histórico da equipe e fora da cotação. Opções de uma mesma peça com preço confirmado são apresentadas juntas. A equipe recebe as pendências de conferência e a Ceci só pede dados que faltam de um item real.

## Desempenho em picos de atendimento

Na mesma carga isolada de 24 conversas e 384 conferências de preço, as operações de banco caíram de 2.856 para 1.680. Para repetir o teste, execute `node --experimental-strip-types tests/ceci-burst.mjs`. O tempo de entrega no WhatsApp depende dos serviços externos. Os registros de produção separam espera, geração e entrega sem gravar texto, telefone ou preço. O checkpoint anterior é a versão 106; a migração só adiciona índices.

## Listas de peças

A versão 106 separa as solicitações do cliente, confere família, modelo e especificações por SKU e exibe valores unitários confirmados por item. O playground e o WhatsApp compartilham essa conferência. Linhas ambíguas ou sem confirmação ficam identificadas.

## Sessões diárias e retorno ao fluxo anterior

A versão 105 recebe novas visitas diárias (horário de Brasília) pela Ceci, inclusive contatos recorrentes, conversas encerradas e novos pedidos após recibo reconhecido. A posse humana atual e o feriado continuam protegidos. A saudação automática conhecida é diferenciada da intervenção humana. A Ceci consulta os pedidos de múltiplas peças antes de encaminhar, conserva as pendências, evita duplicidade e permite validação limitada do modelo em caso de falha. Em Configurações → Plataforma → Fluxo de atendimento da Ceci, o administrador pode escolher Voltar ao fluxo anterior ou Ativar fluxo diário sem reconectar o WhatsApp. O histórico é preservado. A versão anterior 104 permanece no histórico de publicação.

## Modo Feriado

A versão 104 implementa fechamento programado, com aviso determinístico pelo WhatsApp uma vez por contato, sem usar OpenAI ou consultar cotações. O período excepcional aprovado termina em 09/12/2026 às 08h, horário de Brasília. O retorno é avaliado pelo relógio do servidor, sem cron ou alteração de credenciais. Configurações → Plataforma permite agendar, editar ou encerrar o modo; a atribuição e os históricos são preservados. Testes de rotas reproduzem duplicidade, LID, intervenção humana, indisponibilidade da IA e expiração automática.

## Retomada de conversas após recuperação da IA

A versão 103 distingue notas de falha técnica de encaminhamentos reais. Após a recuperação da OpenAI, uma nova mensagem elegível faz a Ceci retomar a mesma conversa se não houve intervenção humana. A decisão considera o contexto da sessão, a proteção do histórico, a ordem dos eventos e falhas com envio incerto. O teste de recuperação não responde ao histórico. Testes de rotas reais e compiladas reproduzem a falha por créditos seguida de nova saudação do mesmo cliente, incluindo preservação da atribuição e encaminhamento comercial.

## Ativação da Ceci independente do histórico

A versão 102 separa a conexão e ativação reais da listagem de chats antigos. O histórico é processado em segundo plano, com páginas limitadas, diagnóstico e retentativas. Novas mensagens elegíveis são atendidas mesmo durante uma falha de listagem; conversas humanas, eventos antigos e duplicados continuam protegidos. O estado operacional real é registrado separadamente. A recuperação de sessão já conectada, a proteção de posse durante geração, a transcrição e a atualização de token passaram nos testes de regressão, incluindo rotas compiladas.

## Menu lateral

A versão 101 remove somente o card de homologação/preparação do menu lateral, mantendo todas as funções e o estado de produção.

## Recuperação da ativação em sessão já conectada

A versão 100 adota automaticamente a política de produção em sessões já conectadas com pausa legada, em uma transação após verificar os requisitos. O painel, o receptor e o worker programado reconciliam a ativação; verificações do estado da Z-API são limitadas. Configuração persistida e estado real orientam o banner e o menu, sem confundir validação de playground com produção. Edições comuns e rascunhos antigos não geram pausa manual. Uma pausa explícita posterior permanece até a próxima conexão real ou ativação intencional; a rotação de token a preserva. Testes do cenário de sessão já conectada, reconexão, pausa, bloqueios e interface passaram, inclusive nas rotas compiladas. Nenhuma conversa antiga é respondida espontaneamente.

## Atendimento rápido e ativação automática

A versão 99 reduz o agrupamento de mensagens de 1,35 s para 0,4 s no caso isolado; saudações não aguardam consulta remota do cadastro, e o ERP é reutilizado nas cotações. A conversa visível atualiza a cada 2 s. Exclusão definitiva registra um corte por contato e LID; eventos antigos não recriam conversas, e novas mensagens elegíveis iniciam um atendimento limpo. Cada conexão real ou reconexão ativa automaticamente a Ceci quando pronta. Uma pausa posterior permanece em vigor durante a mesma conexão, e a rotação de Client-Token não a remove. Conversas já atribuídas, histórico, circuitos de falha e verificações atuais de preço/estoque permanecem protegidos. Testes de rotas reais e compiladas confirmaram os casos simulados; tempo real depende dos provedores.

## Áudio, reprodução e transcrição da Ceci

A versão 98 aceita o endereço Backblaze documentado pela Z-API, arquiva o áudio privado com MIME correto e preserva o comprimento dos intervalos no gateway. A Ceci transcreve áudios de conversas elegíveis com gpt-transcribe e usa o texto como contexto para a cotação e encaminhamento, mantendo seu modelo de diálogo. A equipe pode transcrever manualmente em conversas humanas, sem disparar novas respostas. Arquivos históricos cuja origem foi descartada precisam de reenvio. Testes de rotas reais/compiladas, catálogo, deduplicação, transcrição, controle de propriedade e gateway passaram com serviços simulados; requer confirmação com áudio real da central.

## Navegação lateral sem barra visível

A versão 97 mantém a rolagem nativa por roda do mouse, touchpad, toque e teclado nos menus expandido, recolhido e móvel. As barras visíveis e o deslocamento horizontal ficam ocultos para os menus da central e das atendentes. Estilos das demais áreas e funções preservados.

## Mídias completas no chat

A versão 96 inclui fotos ampliáveis, áudio e vídeo com controles, figurinhas, documentos/PDF, downloads e galeria de anexos. A atendente pode selecionar vários arquivos, incluir legendas, colar ou arrastar arquivos e gravar/escutar áudio antes de enviar. Os anexos de até 16 MiB ficam no bucket privado; uploads em partes de 2 MiB passam pelo gateway Netlify. O receptor arquiva mídias autenticadas da Z-API sem disparar a Ceci e preserva o encaminhamento humano. O envio só é confirmado com o identificador real do provedor. Falhas incertas não repetem o envio. A migração é aditiva e o histórico existente é preservado.

Testes de rotas reais e compiladas usaram D1, R2 e HTTP isolados. Verificaram cinco tipos de recebimento, quatro endpoints de envio, PDF em partes, range de vídeo, privacidade, permissões, deduplicação, download, falhas e exclusão. Renderização da interface e TypeScript passaram; o navegador de prévia não iniciou no prazo, e a confirmação de envio real e microfone depende do teste com a instância conectada. Veja [o guia](docs/whatsapp-zapi.md).

## Proteção da central em produção

A versão 95 corrige o incidente de 04/12/2026. Dez recusas de produção com HTTP 429 e código credit_balance_exhausted foram confirmadas nos registros. A central deixa de enviar o aviso repetido de demora, encaminha falhas à fila humana com nota interna e bloqueia novas tentativas enquanto houver falha definitiva de IA. Integrações → OpenAI → Verificar recuperação executa uma resposta curta com o modelo de produção após a solução da causa. A aprovação do playground continua separada da situação operacional.

A conexão protege chats recentes em páginas, preserva atendimentos em andamento, recebe respostas humanas do aparelho, ignora ecos da API e evita iniciar a IA a partir de mensagens antigas ou sem contexto. A equipe pode devolver explicitamente a conversa. Mensagens pendentes de uma execução interrompida são encaminhadas sem replay. Os testes de reconexão, recusas 429 e recuperação passaram inclusive nas rotas compiladas com D1 isolado e provedores simulados. A operação real ainda depende da recomposição de saldo e nova validação controlada. Veja [o guia atualizado](docs/whatsapp-zapi.md).

## Validação da Ceci em Integrações

A versão 94 alinha a etapa Validação da Ceci à evidência já registrada pelo playground, inclusive no modo econômico. A etapa fica verde e concluída, informa data e modelo utilizado e oferece Revisar testes no playground. O aviso amarelo e o texto de teste interno pendente deixam de aparecer para uma validação atual. Uma configuração sem evidência válida continua pendente.

A preparação identifica separadamente a resposta com o modelo de produção. Nenhuma evidência, aprovação, credencial ou ativação foi alterada; não foram executadas novas chamadas de IA. O problema foi reproduzido renderizando a tela real com o estado do print. As renderizações econômica, de produção e pendente passaram após a correção, assim como os indicadores, TypeScript e o build completo. Verificação em navegador autenticado indisponível.

## Contexto do fetch no navegador

A versão 93 corrige `Failed to execute 'fetch' on 'Window': Illegal invocation` no controlador de pareamento. O transporte padrão preserva o contexto global exigido pelo navegador para consultas de status e geração do QR. Token, configurações e interface foram preservados.

O teste reproduziu o erro exato na versão anterior com uma fixture que exige o receptor global e passou após a correção. Os testes de concorrência, validade, cancelamento e timeout também passaram, assim como TypeScript e o build completo. A exibição do QR da instância real permanece dependente da validação no navegador autenticado.

## QR após a troca do Client-Token

A versão 92 entrega o QR sem aguardar a preparação dos callbacks. A preparação segue no servidor em segundo plano, e a confirmação de conexão continua preparando o recebimento antes de iniciar a Ceci. Ao salvar uma credencial validada com aparelho desconectado, a tela aberta solicita o QR automaticamente. Uma sessão já conectada continua sendo apresentada como conectada, sem QR fictício.

A tela descarta consultas antigas ao iniciar uma ação, preserva o QR novo em consultas de status, usa um contador relativo para tolerar diferenças de relógio e limita o pedido a 28 segundos, incluindo leitura da resposta. O carregamento independe da atualização dos indicadores gerais; erros aparecem com opção de nova tentativa.

Testes verificaram resposta imediata do QR enquanto a preparação fica pendente, preparação posterior, corridas de consultas, espera limitada, cancelamento e validade relativa. Rotas compiladas de conexão e atualização do Client-Token aprovadas com D1 isolado e HTTP simulado; sem alteração de token real ou envio externo. A inspeção do navegador autenticado permaneceu indisponível no ambiente.

## Atualizar Client-Token sem desligar a Ceci

A versão 91 aplica tratamento específico à troca do Client-Token. Valida o candidato no status da Z-API antes de substituir o segredo, cifra com a proteção existente e prepara o canal com a nova credencial. Uma credencial recusada, resposta inválida ou falha de rede mantém o valor anterior e a ativação da Ceci. A troca não solicita QR, desconecta o aparelho, limpa o recebimento validado ou pausa a agente. Uma pausa manual é preservada também nas verificações seguintes e na recuperação de callbacks. Atualizações simultâneas são serializadas.

O modal usa Validar e salvar, indica a validação e informa o resultado correto. Aparelho realmente offline ou callback ainda pendente têm aviso específico. A recuperação usa as verificações existentes, sem criar fila de mensagens ou mudar o comportamento das outras credenciais.

O comportamento anterior foi reproduzido no teste: gravava uma credencial inválida sem validação e desligava o atendimento. Os testes corrigidos passaram na rota de origem e na rota compilada, cobrindo validação, cifra, preservação da ativação/pausa, recuperação parcial, concorrência e acesso. HTTP simulado e D1 isolado; nenhum token real foi alterado pelos testes.

## Aceite natural e conclusão do teste automático

A versão 90 corrige o ciclo de perguntas após a atendente enviar o orçamento. O simulador reconhece o aceite natural combinado com retirada/entrega e pagamento, incluindo os textos do print. Avança para o resumo final, registra uma confirmação posterior e conclui a venda simulada com um único orçamento. Aceites persistidos podem ser recuperados sem repetição de mensagens nem outra chamada ao modelo.

Perguntas, condições, recusas, alterações de SKU/quantidade ou preferências conflitantes não aprovam o orçamento. Uma alteração de entrega/pagamento exige novo resumo e confirmação. O modo automático admite no máximo um esclarecimento diferente para um aceite ambíguo; depois encerra como inconclusivo, sem repetir a pergunta nem fabricar conclusão. O modo manual segue sob controle da operadora.

O texto exato do print reproduziu `AUTO_SALE_REPEATED_REPLY` no executor anterior. Os testes corrigidos completam Apple/Samsung/Motorola e o executor natural completo, inclusive as rotas compiladas, com um orçamento e uma conclusão. Recusas e divergências permanecem bloqueadas. Testes usam D1 isolado e HTTP simulado, sem gasto real de IA, envio ao WhatsApp ou venda no ERP. Prompts e atendimento de produção preservados.

## Retomada de atendimento de números conhecidos

A versão 89 corrige o início do atendimento em números com histórico humano antigo. Conversas finalizadas ou sem interação pública por 24 horas iniciam uma nova sessão ao chegar texto; uma posse recente da equipe impede a retomada automática. A comparação da posse protege uma atendente que assume durante o recebimento. O histórico permanece no painel, e a IA usa o contexto da sessão nova, sem reaproveitar pedido e orçamento antigos.

Devolver à Ceci passa a agendar a resposta à mensagem já recebida, limpando a atribuição e a data da posse. Não dispara resposta se a mensagem já foi atendida e informa se a pausa ou as conexões impedem a ativação. O problema de histórico antigo foi reproduzido nas rotas da versão anterior; os mesmos cenários passam nas rotas corrigidas com HTTP simulado, inclusive no código compilado.

## Ativação da Ceci após o QR Code

A versão 88 ativa a Ceci após a confirmação real de conexão, com as chaves, catálogo e recebimento prontos. Corrige a pausa anterior ao pareamento e elimina a dependência circular de uma primeira mensagem já recebida ou de testes históricos. Uma pausa manual posterior continua respeitada; conectar/ativar novamente solicita a retomada. Não envia mensagem espontânea nem chama a IA ao parear.

As duas variantes de recebimento da Z-API são registradas na central, incluindo a variante prioritária `received-delivery`. Configurações antigas e mudanças da chave do callback invalidam o cadastro salvo e são reparadas na próxima confirmação de conexão. A tela informa separadamente conexão, Ceci ativa e recebimento validado, com ação para reparar recebimento. Conversas sem participação prévia da equipe/Ceci podem retomar na próxima mensagem; a posse humana é preservada.

Testes de rotas reais com D1 isolado e HTTP simulado cobriram QR, ativação, recebimento/resposta, duplicações, pausa, retomada e falhas de configuração; compilação e fluxo completo simulado também verificados. A instância e a entrega real continuam dependendo da confirmação no aparelho e de uma nova mensagem externa.

## Ajuste de layout das integrações

A versão 87 impede a lista de conexões de ultrapassar sua coluna e ficar por baixo do painel do WhatsApp. Os cards e indicadores usam linhas próprias, textos longos respeitam a largura disponível e o pareamento passa para uma coluna conforme o espaço real do painel. Ajustes restritos à tela de integrações; menu e regras da plataforma preservados. TypeScript e compilação aprovados. A prévia visual gerenciada permaneceu indisponível por conflito com o servidor do ambiente.

## Status da Ceci e das integrações

A versão 86 reconcilia a validação da Ceci a partir das respostas efetivamente publicadas no playground e das chamadas concluídas ao modelo, com a configuração/chave atuais. Testes antigos compatíveis são reconhecidos sem nova chamada de IA; novas respostas registram a validação ao serem publicadas. O histórico e as aprovações dos cenários são preservados.

O contador 0/3 a 3/3 usa conexões comprovadas de MercadoPhone, OpenAI e WhatsApp. Recebimento externo, sincronização e homologação do modelo de produção ficam separados da contagem de conexões. Um teste econômico confirma a conexão/resposta de Luna sem presumir acesso a outro modelo de produção. O menu informa Validada e o escopo da evidência. Credenciais, pausa manual e ativação de produção não são alteradas pela reconciliação.

Testes isolados e fluxos compilados verificaram recuperação, assinatura atual, medidor compartilhado do lote, 3/3 com recebimento pendente, invalidação de chave/configuração e preservação da pausa. Veja [a definição dos estados](docs/status-validacao.md).

## Atendimento manual contextual no playground

A versão 85 faz o cliente simulado responder à última fala da operadora, sem repetir a escolha por estar preso a uma etapa fixa. As frases de separação e retirada dos prints recebem reconhecimento natural. Quando falta orçamento, o cliente pede para conferi-lo; a confirmação de separação não aprova uma venda. A operadora continua com o campo de conversa disponível e o próximo passo visível. Após orçamento aceito e condições combinadas, uma confirmação natural de retirada/agradecimento libera Concluir venda simulada.

O executor não aplica o reparo automático de escolha às falas conversacionais manuais. Repetições geradas do mesmo código são tratadas antes de criar outra mensagem; dados já salvos permanecem preservados. Perguntas, recusas, condições, mudança de quantidade e orçamento ausente continuam impedindo conclusão. O limite manual é de 30 respostas, mantendo os limites de tempo/tokens existentes.

Os textos dos prints e o caminho manual completo passaram em testes isolados e nas rotas compiladas, assim como as rotinas automáticas. Sem envio ao WhatsApp, cobrança, venda no ERP ou mudança das configurações de produção nos testes. Veja [o guia](docs/playground-vendas.md).

## Rotinas automáticas: escolha até a venda simulada

A versão 84 corrige a repetição após a escolha de código e quantidade. O cliente fictício recebe opções aptas à quantidade exigida, sem saldo de estoque; seleções geradas inválidas podem ser ajustadas antes da mensagem e ficam registradas em eventos de simulação. A lista completa da Ceci é preservada. Quantidades por extenso e referências à posição da lista são reconhecidas. Retirada/Pix antecipados são aproveitados sem dispensar aceite do orçamento e confirmação final. Uma escolha já persistida pode ser retomada sem duplicação ou nova chamada de IA.

O problema foi reproduzido no executor anterior com o mesmo erro de repetição, usando um item disponível sem quantidade suficiente. A regressão e o fluxo completo passaram em testes isolados, incluindo rotas compiladas, várias marcas, retomada, orçamento único e conclusão da venda simulada. Caso nenhuma opção atenda à quantidade, a rotina termina como indisponível. Não houve venda, cobrança, envio ao WhatsApp ou mudança de configuração de produção nesses testes. Veja [o guia](docs/playground-vendas.md).

## Correção da geração do QR Code

A versão 83 interpreta corretamente os detalhes informativos retornados em `error` pelo endpoint `/status` da Z-API. Estados documentados de conectado, desconectado e sessão a restaurar não são tratados como falhas de credenciais. Quando desconectada, a central segue para solicitar o QR real. Falhas de autenticação, respostas inválidas e erros do endpoint de QR continuam bloqueados. A regressão foi reproduzida antes da correção e validada nas rotas reais com HTTP simulado. Credenciais e interface foram preservadas.

## WhatsApp pela Z-API

A versão 82 substitui a UAZAPI por Z-API nas mensagens da Ceci e das atendentes, no QR Code, nos avatares e nos eventos de conexão e leitura. A página de integração tem área ampliada de pareamento (até 440–460 px conforme o espaço), credenciais protegidas, instruções e estados separados de conexão e recebimento. O menu da plataforma foi preservado.

São necessários ID, token da instância e **Client-Token**, o token de segurança da conta Z-API. O QR real só é solicitado com as três credenciais. O callback é registrado pelo servidor e protegido por segredo próprio e ID da instância. Receptores antigos retornam 410, evitando dois provedores ativos. O teste isolado exercita a Ceci e respostas humanas, eventos repetidos, contatos privados, recibos e desconexão sem enviar mensagens externas. A validação do aparelho real depende das credenciais completas e do pareamento. Veja [configuração e testes](docs/whatsapp-zapi.md).

Checkpoint anterior: [versão 81 antes da migração](https://github.com/prime2b/sistemas-clientes/tree/checkpoint/center-cell-v81-before-zapi-2026-10-27). O retorno exige uma nova publicação do código anterior, preservando o banco; não restaura conversas a um instante passado.

## Central compartilhada e atendimento curto

A Ceci identifica peça e modelo, consulta o catálogo e lista todos os produtos disponíveis com valores verificados. Depois encaminha imediatamente para a fila da central. A atendente assume na mesma interface, escolhe produtos e quantidades com o cliente, gera o orçamento e conclui o atendimento. Mensagens posteriores não reativam a Ceci sem devolução explícita à IA.

Admin e atendentes usam o mesmo painel, mantendo seus logins e permissões. Há filtros de não lidas, não atribuídas, atribuídas, minhas conversas e finalizadas. A leitura é individual e a atribuição impede duas pessoas de assumir o mesmo atendimento. O visual inspirado no WhatsApp está limitado à área de atendimento.

## Interface de Atendimento

A área de conversas de Atendimento usa referências oficiais do WhatsApp: lista de conversas, filtros em cápsulas, balões, horários, controles e campo de mensagem em uma linha. A versão 79 restaura o menu lateral e o cabeçalho exatamente ao padrão das demais telas, incluindo cores, logotipo, ícones, largura e comportamento de recolher ou expandir. Os recursos de orçamento, nota interna e resposta rápida ficam no menu +. A visão geral permanece acessível no cabeçalho e no estado vazio. Indicadores de enviada, entregue e lida dependem dos status registrados; não são presumidos.

A configuração de menu das demais telas é preservada. Não há alterações no motor da Ceci, integrações, credenciais ou banco. Ver [referências, escopo e limites de verificação](docs/atendimento-whatsapp-ui.md). A versão 77 foi preservada antes deste redesign em [checkpoint/center-cell-v77-before-whatsapp-ui-2026-10-27](https://github.com/prime2b/sistemas-clientes/tree/checkpoint/center-cell-v77-before-whatsapp-ui-2026-10-27).

## Playground

As novas rotinas comerciais simulam o fluxo desde o “Oi”, passam pela fila compartilhada e pela ação de assumir, validam o orçamento feito pela atendente e chegam à confirmação final e venda simulada. Há modo manual, automático e equipe indisponível. Resultados antigos permanecem consultáveis. Consulte [o guia](docs/playground-vendas.md).

Os testes usam isolamento e serviços simulados: não realizam venda, cobrança, pedido no ERP ou envio real ao WhatsApp. O teste interno não ativa a conexão de produção.

## Correção das rotinas automáticas

A versão 80 reconhece o aceite com o código e a quantidade exatos do orçamento junto com retirada e Pix. A conversa segue para a confirmação final, sem reorçar, gerar respostas vazias ou repetir a escolha. Testes parcialmente salvos podem reaproveitar o aceite já registrado depois do mesmo orçamento, sem nova chamada de IA. Alterações de item/quantidade e condições continuam exigindo esclarecimento.

O celular mostra a digitação de Ceci, atendente e cliente simulado no lado correto. Pausa, histórico e espera manual ficam sem digitação. A mensagem pendente é substituída pela persistida com o mesmo ID. Nenhum menu, tema ou configuração de produção foi alterado nesta correção. A regressão do print e a retomada foram verificadas em runtime isolado, com serviços simulados; a renderização do indicador também foi verificada. Veja [o guia do playground](docs/playground-vendas.md).

## Privacidade do saldo de estoque

A versão 81 substitui a quantidade em estoque por Disponível nas mensagens de produtos e nos cards de conversa. Os estados Indisponível e Consulta pendente permanecem explícitos. A regra vale para WhatsApp, playground e redação da Ceci. Resultados de inspeção enviados ao modelo não incluem o saldo numérico, e a redação é verificada contra sua divulgação. O saldo continua interno para validar os pedidos; as quantidades solicitadas no orçamento permanecem visíveis. Históricos antigos não são reescritos. Testes dos textos, renderização e preservação dos dados internos aprovados.

## Checkpoint para retorno

A versão anterior está preservada em [checkpoint/center-cell-v76-before-shared-inbox-2026-10-27](https://github.com/prime2b/sistemas-clientes/tree/checkpoint/center-cell-v76-before-shared-inbox-2026-10-27). Para retornar, publicar novamente esse código, preservando os dados posteriores. Veja [o procedimento](docs/checkpoint-v76.md). As migrações novas são aditivas; o checkpoint não é uma cópia do banco em um instante específico.

## Estrutura

- `app/`: interface e rotas autenticadas.
- `lib/`: motor de atendimento, integrações, orçamentos e testes automáticos.
- `drizzle/`: schema e migrações D1.
- `public/`: logotipos, ícones e imagens da marca.
- `tests/`: verificações automatizadas, com serviços simulados quando indicado.
- `bridge/`: conector legado opcional de WhatsApp Web. O receptor legado está desativado; a integração atual usa Z-API.

## Desenvolvimento

Requer Node.js 24 ou compatível e a versão de pnpm indicada em `package.json`.

```sh
cd center-cell
pnpm install
pnpm dev
# compilação
pnpm build
```

O projeto usa React, Vinext, Vite e Cloudflare Workers, com banco D1 no binding `DB`. O arquivo `.openai/hosting.json` registra a identidade da aplicação original no Sites; a configuração de hospedagem e banco precisa ser adaptada se o código for utilizado em outro ambiente.

## Configuração privada

Credenciais de OpenAI, MercadoPhone e Z-API e a chave de criptografia são configuradas no ambiente de hospedagem ou no painel autenticado. Banco de produção, contas, sessões e dados de clientes não fazem parte desta cópia. A migração de autenticação foi exportada sem o cadastro e os hashes de acesso inicial do administrador. Configure o acesso administrador pelo procedimento privado do ambiente de implantação; não há senha padrão neste repositório.

Os testes locais não devem enviar mensagens ao WhatsApp nem criar vendas reais. Conectar o repositório ao GitHub não implanta a aplicação ou transfere os dados D1.

O arquivo `README-Sites-historico.md` preserva a documentação original, escrita em etapas anteriores do desenvolvimento, e pode conter referências a fluxos legados.
