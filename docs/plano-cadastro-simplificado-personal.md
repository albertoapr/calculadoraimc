# FitPeso — Plano de cadastro simplificado do personal

Aprovado em 26/11/2026. Objetivo: reduzir o atrito de inscrição para o lançamento inicial, incluindo o grupo de 900 personais. Meta: cadastro básico em menos de um minuto.

Estados: Pendente, Em implementação, Implementado (código gravado, sem validação final), Validado (build, testes e ambiente). Implementar em develop e validar antes de promover para main.

## Etapa 1 — Simplificação do formulário

| ID | Tarefa | Status |
|---|---|---|
| 1.1 | Nome obrigatório | Implementado |
| 1.2 | WhatsApp obrigatório | Implementado |
| 1.3 | Sexo opcional | Implementado |
| 1.4 | Remover nascimento inicial | Implementado |
| 1.5 | Instagram opcional | Implementado |
| 1.6 | Remover CREF inicial | Implementado |
| 1.7 | E-mail opcional | Implementado |
| 1.8 | Academia opcional | Implementado |
| 1.9 | Cidade obrigatória | Implementado |
| 1.10 | Botão Criar meu perfil | Implementado |
| 1.11 | Adequar validações públicas do backend | Implementado |

## Etapa 2 — Endereço automático

| ID | Tarefa | Status |
|---|---|---|
| 2.1 | Remover campo slug | Implementado |
| 2.2 | Gerar endereço a partir do nome | Implementado |
| 2.3 | Resolver nomes duplicados | Implementado |
| 2.4 | Garantir unicidade no DynamoDB | Implementado |
| 2.5 | Preservar endereços existentes | Implementado |
| 2.6 | Permitir que o personal altere seu próprio endereço em Meu cadastro → Minha página profissional | Implementado |
| 2.7 | Validar formato, nomes reservados e disponibilidade no backend, com atualização atômica dos vínculos por cidade | Implementado |
| 2.8 | Preservar o identificador interno, solicitações, propostas e indicações ao alterar o slug | Implementado |
| 2.9 | Preservar os links anteriores como aliases do mesmo perfil, sem permitir que terceiros os reutilizem; validar redirecionamento e inativação | Implementado |

Regra: o endereço inicial é gerado automaticamente, mas o profissional pode personalizá-lo depois de autenticado. A preservação de links antigos como aliases é a solução técnica proposta para evitar quebrar links já divulgados; validar sua implementação junto com a etapa 2.

## Etapa 3 — Cidades e academias

| ID | Tarefa | Status |
|---|---|---|
| 3.1 | Selecionar cidade independentemente da academia | Implementado |
| 3.2 | Minha cidade não está na lista | Implementado |
| 3.3 | Solicitar inclusão de cidade | Implementado |
| 3.4 | Cadastro sem academia | Implementado |
| 3.5 | Preservar inclusão de academia | Implementado |
| 3.6 | Adicionar cidades e academias posteriormente | Implementado |
| 3.7 | Adequar seletor público | Implementado |

## Etapa 4 — Cadastro e autenticação

| ID | Tarefa | Status |
|---|---|---|
| 4.1 | Nome, e-mail e foto pelo Google | Pendente |
| 4.2 | Simplificar confirmação WhatsApp | Implementado |
| 4.3 | Atualizar tela automaticamente | Implementado |
| 4.4 | Login automático | Implementado |
| 4.5 | Aproveitar dados da Beta | Pendente |
| 4.6 | Não repetir confirmação | Pendente |
| 4.7 | Identificar cadastro existente | Pendente |
| 4.8 | Preservar identidade única | Pendente |
| 4.9 | Preservar código de indicação | Pendente |

## Etapa 5 — Cadastro progressivo e menu sanfonado

| ID | Tarefa | Status |
|---|---|---|
| 5.1 | Dados pessoais: nome, foto, sexo e nascimento | Implementado |
| 5.2 | Contatos: WhatsApp, e-mail e Instagram | Implementado |
| 5.3 | Dados profissionais: CREF, formação e especializações | Implementado |
| 5.4 | Locais: cidades e academias | Implementado |
| 5.5 | Sobre mim | Implementado |
| 5.6 | Forma de trabalho | Implementado |
| 5.7 | Valores | Implementado |
| 5.8 | Minha página: capa, subtítulo e endereço | Implementado |
| 5.9 | Indicações | Implementado |
| 5.10 | Gerenciar conta | Implementado |

## Etapa 6 — Indicador de perfil completo

| ID | Tarefa | Status |
|---|---|---|
| 6.1 | Percentual de preenchimento | Implementado |
| 6.2 | Barra de progresso | Implementado |
| 6.3 | Informações pendentes | Implementado |
| 6.4 | Indicador por seção | Implementado |
| 6.5 | Botão Completar meu perfil | Implementado |
| 6.6 | Orientar sobre benefícios | Implementado |

## Etapa 7 — Situação do perfil profissional

| ID | Tarefa | Status |
|---|---|---|
| 7.1 | Separar conta pendente, ativa, inativa e exclusão solicitada da disponibilidade para contratação | Implementado |
| 7.2 | Verificar CREF antes de habilitar contratação | Implementado |
| 7.3 | Aplicar regras nas buscas e APIs de solicitações/propostas | Implementado |

## Etapa 8 — Página profissional

| ID | Tarefa | Status |
|---|---|---|
| 8.1 | Disponibilizar após confirmação, observando habilitação | Implementado |
| 8.2 | Capa padrão | Implementado |
| 8.3 | Ocultar seções vazias | Implementado |
| 8.4 | Compartilhar minha página | Implementado |
| 8.5 | Visualizar minha página | Implementado |
| 8.6 | Prévia no WhatsApp | Implementado — validar no WhatsApp |

## Etapa 9 — Termos, privacidade e segurança

| ID | Tarefa | Status |
|---|---|---|
| 9.1 | Termos de uso | Minuta implementada — revisão jurídica |
| 9.2 | Política de privacidade | Minuta implementada — revisão jurídica |
| 9.3 | Aceite obrigatório | Implementado no cadastro — validar |
| 9.4 | Registrar data e versão | Implementado no cadastro — validar |
| 9.5 | Revisar segurança das APIs | Pendente |
| 9.6 | Procedimento efetivo de exclusão | Pendente |
| 9.7 | Reativação | Pendente |

## Etapa 10 — Acompanhamento administrativo

| ID | Tarefa | Status |
|---|---|---|
| 10.1 | Total de personais | Pendente |
| 10.2 | Cadastros por cidade | Pendente |
| 10.3 | Pendentes de confirmação | Pendente |
| 10.4 | Perfis incompletos | Pendente |
| 10.5 | Disponíveis para contratação | Pendente |
| 10.6 | Indicações | Pendente |
| 10.7 | Solicitações de novas cidades | Implementado |
| 10.8 | Solicitações de exclusão | Pendente |

## Etapa 11 — Testes e lançamento

| ID | Tarefa | Status |
|---|---|---|
| 11.1 | Cadastro pelo site | Pendente |
| 11.2 | Cadastro pela Beta | Pendente |
| 11.3 | Cadastro pelo celular | Pendente |
| 11.4 | Cadastros simultâneos | Pendente |
| 11.5 | Duplicidade | Pendente |
| 11.6 | Build e deploy | Pendente |
| 11.7 | Piloto com 5 a 20 profissionais | Pendente |
| 11.8 | Divulgação ao grupo de 900 | Pendente |

## Histórico — 26/11/2026

Primeira implementação: nascimento e CREF passam para Meu cadastro; sexo e Instagram opcionais em ambos os fluxos; cidade independente de academia; preservado limite de duas cidades e cinco academias. Regras administrativas permanecem. O slug ainda é obrigatório até a etapa 2. Seletor público mantém a regra existente de academias ativas. Teste de cadastro mínimo adicionado, ainda não executado. Funcionalidades existentes de autenticação e gerenciamento serão revisadas nas respectivas etapas.

**Não divulgar ou promover a main nesta fase:** geração automática de slug, termos, privacidade e separação de disponibilidade para contratação pendentes. O estado ativo ainda tem os efeitos públicos anteriores.

## Histórico — etapa 2

Endereço automático no cadastro web/Beta, sufixos numéricos e reserva condicional transacional. Personal pode editar o slug em Minha página profissional; endereços anteriores permanecem reservados ao mesmo trainerId e a página pública usa o slug atual (mantém query/hash). Alterações administrativas também preservam aliases. Cadastro convencional consulta WhatsApp existente e usa trava transacional compartilhada pelos fluxos de cadastro público. Testes de geração e regressão adicionados/ajustados, ainda não executados; validar concorrência, reenvio de confirmação e aliases em ambiente real. Não promover para main até requisitos de lançamento.

## Histórico — relacionamentos cidade e academia

Criada tabela FitpesoTrainerCities (trainerId, cityId), índice TrainersByCity e escrita transacional em paralelo à estrutura legada. Cadastro/edição web, Beta e administração sincronizam vínculos; academia opcional, cidade obrigatória. Remoção de cidade exige confirmação e verificação conservadora de pendências; adicionar academia inclui cidade, remover academia preserva cidade. Seletor público independe de academia, ainda usa a regra de personal ativo até a etapa 7. Limites atuais de duas cidades e cinco academias mantidos por compatibilidade. Migração histórica e troca das leituras para a nova tabela pendentes; nenhuma tabela antiga será apagada nesta etapa. Solicitação de nova cidade continua pendente (3.2/3.3). Build, testes e deploy não validados.

### Migração dos vínculos existentes

Após deploy em develop, usar os nomes físicos das três tabelas indicados nos outputs do Amplify. Executar `node scripts/backfill-trainer-cities.mjs` com `TRAINERS_TABLE`, `CITIES_TABLE` e `TRAINER_CITIES_TABLE` definidos (dry-run por padrão); conferir contagens. Executar com `--apply` somente no ambiente de teste autorizado e repetir o dry-run para verificar missing=0, orphan=0 e invalid=0. O script é idempotente, não exclui dados e verifica a existência da linha legada na transação. Usar uma janela sem alterações administrativas para comparação consistente. A migração não foi executada. A troca da fonte de leitura e normalização completa permanecem pendentes.

## Histórico — solicitação de novas cidades

Opção Minha cidade não está na lista no cadastro inicial e Meu cadastro. Solicitação pública registra somente município e UF, deduplicados por nome normalizado e UF. Administrador analisa em Cadastro de cidades; aprovar cria ou reativa a cidade, preservando preços existentes. Se a cidade já estiver ativa, pode ser selecionada imediatamente. O personal pode continuar com outra cidade ativa ou aguardar aprovação; ainda não há conta sem cidade, persistência de rascunho ao fechar a página nem notificação automática. Não há validação do município contra catálogo IBGE nesta etapa; a revisão administrativa deve conferi-lo. Revisão tem trava condicional e recuperação de erros comuns, mas timeout abrupto pode exigir suporte. Etapa 3 implementada no código, com migração histórica e validação ainda pendentes. Etapa 10.7 adiantada. Testes adicionados, não executados.

## Histórico — etapa 4, confirmação web

Cadastro web mantém comando /personal (ou /personal develop) e cria prova de navegador aleatória separada do código WhatsApp. Apenas o hash é armazenado; confirmação pela Beta ativa o perfil e cria sessão na mesma transação. Novo endpoint de status exige ambos os segredos; frontend consulta ao voltar/focar, com polling, botão Já enviei a mensagem, timeout e cancelamento ao sair. Mantido fluxo Beta já verificado e indicação. Prova mantida em memória na aba original; recarregar exige login convencional ou novo cadastro pendente. Google completo, reconciliação de identidade e demais itens 4.1/4.5–4.9 continuam pendentes de revisão. Testes acrescentados sem execução; não publicar em main antes de validação. Limite de API Gateway e concorrência precisam de teste de carga.

## Histórico — cadastro de cliente com WhatsApp primeiro

Tela inicial somente WhatsApp e Continuar; confirmação pela Beta antes dos demais dados. Nome de exibição (displayName, pushName ou name) preenche campo editável. Cadastro final usa prova verificada de navegador e cria sessão na mesma transação. A rota legada de registro permanece para compatibilidade, mas não é usada pelo novo formulário. Login Google existente preservado; vínculo automático de novas credenciais Google ainda pendente. A Beta deve informar número real do remetente e nome de exibição. Cadastro de personal separado. Build/testes/deploy pendentes.

## Histórico — cadastro do personal com WhatsApp primeiro

Fluxo inicial igual ao cliente: WhatsApp, Continuar, confirmação Beta e somente então dados complementares com nome editável. Comando /personal por ambiente mantido; backend distingue papel do desafio, cria sessão de onboarding profissional somente após confirmação e reutiliza a transação de cadastro Beta já existente. Sem segunda mensagem; cidade, academias, slug automático e indicação preservados no payload. Links Beta existentes continuam válidos. Cadastro antigo da API mantido por compatibilidade; pendências profissionais legadas podem exigir suporte. Google e reconciliação de identidades ainda serão revisados. Testes e deploy pendentes.

## Revisão aprovada — pessoa antes dos perfis

Inscreva-se passa a registrar a pessoa (nome, WhatsApp confirmado, e-mail opcional, foto Google opcional), sem criar CLIENTE/PERSONAL automaticamente. Sessão canônica de pessoa permite adicionar perfil ou decidir depois. Google e WhatsApp juntos são verificados na Lambda, sem mesclar titulares distintos. Meus perfis permite ativar cliente ou iniciar formulário profissional sem nova confirmação, reutilizando onboarding existente. ADMIN não é autoatribuível. Fluxos legados preservados para compatibilidade, inclusive links Beta. Alterações em develop; validar build, migração, concorrência, login por e-mail, indicação, perfis legados e segurança antes de promover para main. Tela específica de edição de dados da pessoa e gestão da conta sem perfil ficam para próxima revisão.

## Revisão aprovada — e-mail ou Google antes do WhatsApp

A inscrição inicial passa a exigir somente e-mail confirmado por link ou credencial Google validada no backend. Não há exigência de telefone, nome, sexo ou altura antes de escolher um perfil. A pessoa pode ficar sem perfis e retornar posteriormente. Ao adicionar CLIENTE ou PERSONAL, exige WhatsApp comprovado pela Beta e nome válido; um telefone previamente vinculado pode ser reutilizado. O vínculo usa sessão autenticada de pessoa e prova de telefone de navegador, com transação e rejeição de titulares conflitantes. Links de e-mail respeitam o ambiente. O perfil ADMIN continua restrito à concessão administrativa. Validar Google, e-mail, Beta e usuários legados em develop antes de publicar.

## Histórico — etapa 5, Meu cadastro progressivo

Meu cadastro do PERSONAL organizado em dez seções sanfonadas, reutilizando RequestAccordionItem e as cores dos temas claro/escuro. Campos existentes de formação/especializações, CREF, cidades, academias, apresentação, metodologia, preços, capa, subtítulo e slug foram separados. Oito seções têm salvamento individual: o frontend consulta o perfil persistido antes de montar o payload completo exigido pela API legada, aplica somente o rascunho da seção escolhida e preserva os demais rascunhos locais. Fotos continuam com upload separado. Indicações mantém código/link e compartilhamento; Gerenciar conta mantém os controles existentes. O formulário de cliente continua com salvamento único. Não altera habilitação/CREF obrigatório, estrutura de dados nem regras de exclusão. A API ainda valida o perfil completo e não possui PATCH por seção; concorrência entre consulta e gravação e validações de dados legados permanecem pontos de revisão. Teste de isolamento de rascunhos acrescentado, ainda não executado. Edição da pessoa sem perfil, listagem dos indicados, percentual de preenchimento e melhorias da página pública continuam pendentes. Validar build e interface antes de promover para main.

## Histórico — etapa 6, completude do perfil

Barra de progresso e percentual na tela Meu cadastro do PERSONAL, com base exclusivamente no perfil retornado pela API autenticada e nos uploads confirmados. Pesos: pessoais 15 (nome 5, foto 5, nascimento 5); contatos 10 (WhatsApp confirmado 7, e-mail válido 3); profissionais 20 (categoria/CREF coerentes 10, formação e especializações 10); locais 20 (cidade); sobre mim 10; forma de trabalho 10; valores 5; página profissional 10 (slug 3, subtítulo 3, capa 4). Instagram, academia e sexo não reduzem a completude; estagiário classificado corretamente pode completar o perfil sem CREF. Formato do CREF não equivale a verificação profissional. Não há coluna adicional nem mudança nas permissões. O botão Completar meu perfil abre a primeira seção incompleta e a lista de pendências permite navegar diretamente às seções. Contas legadas sem e-mail precisarão vinculá-lo pelo fluxo de verificação, não disponível nesta edição. Testes de cálculo e separação entre rascunho e dados salvos acrescentados; validação real de build e interface pendente. Etapa 7 continua separada.

## Histórico — etapa 7, habilitação profissional

Conta ativa e completude não equivalem à habilitação. Situações derivadas: inativo, WhatsApp pendente, estagiário, aguardando análise, aprovado e não aprovado. Somente cadastro ativo, telefone confirmado, categoria profissional e CREF formatado aprovado pelo administrador para o mesmo número pode receber novas solicitações, propostas e aceites; a aprovação é manual, não é consulta automática ao conselho. A análise registra decisão, CREF, data e administrador nos registros por cidade; alterações de CREF invalidam a decisão. API de análise separada do CRUD administrativo. Página pública permanece acessível por link para ativos confirmados, identifica estagiário e oculta contratação se indisponível. Listagem e envio Beta, seleção de clientes e novas relações comerciais filtram a habilitação, com condições transacionais nos novos envios/propostas/aceites. Nenhuma aprovação automática de legados, nenhum encerramento retroativo de atendimento. Antes de publicar em main, analisar os CREFs existentes para evitar esvaziar o catálogo. Testes adicionados, build e integração ainda pendentes. Revisar duplicidade de CREF, periodicidade de revalidação e consistência de alterações de nome pela identidade compartilhada na revisão de segurança.

## Histórico — etapa 8, capa e contratação direta

Página personalizada usa a imagem padrão da home quando não há banner ou a imagem personalizada falha. Treine comigo foi movido para antes das seções expansíveis; continua restrito à habilitação da etapa 7. A API pública retorna cidades habilitadas do profissional. O fluxo de treinamento usa a cidade preferida se atendida, ou a primeira cidade disponível do profissional, carrega a lista elegível e pré-seleciona somente o personal da página. Quando possível sugere academia vinculada; sem academia, o cliente escolhe o local. Seleção permanece em locais compatíveis e é invalidada na mudança de cidade. O rascunho existente armazena os IDs durante a autenticação. Teste de entrada direta acrescentado, execução e validação visual pendentes.

## Histórico — etapa 8, divulgação do perfil

Seções vazias (inclusive espaços) são ocultadas. Em Meu cadastro > Minha página profissional, o personal pode visualizar o endereço publicado em nova aba, compartilhar pelo WhatsApp ou copiar o link. Os links usam somente o slug persistido, nunca rascunhos; a capa padrão também aparece no editor. Como Amplify hospeda uma SPA estática, o compartilhamento usa uma rota pública HTML do API Gateway (`/api/trainers/share/{slug}`), com Open Graph gerado no servidor, nome e categoria, subtítulo/apresentação, imagem padrão estável e redirecionamento no navegador para a página normal no ambiente correto. O HTML escapa dados do perfil e não inclui contatos ou credenciais. Perfis inativos ou sem confirmação não geram prévia. A prévia usa a imagem padrão, não o banner particular; uma URL de compartilhamento no próprio domínio e imagem personalizada podem ser melhorias posteriores. Sem alteração nas regras de habilitação ou nas tabelas. Validar build, imagem estática e prévia real no WhatsApp (cache externo) antes de divulgar. Etapa 9 permanece pendente.

## Histórico — etapa 9.1 a 9.4, termos e privacidade

Minutas versionadas em `public/legal/`, disponíveis no rodapé e inscrição. Versões centralizadas em `shared/legal-versions.ts`; não editar documentos publicados, criar nova versão e preservar arquivo antigo. Após confirmar identidade por e-mail/Google, antes de criar perfil, a pessoa precisa aceitar termos e confirmar ciência da política (não equivale a consentimento geral LGPD). API autenticada `/api/auth/person-accept-legal` grava data UTC do servidor, versões, origem e histórico na pessoa; tentativas concorrentes da mesma versão não duplicam registros. Criação de cliente e personal a partir da pessoa exige aceite vigente no backend, inclusive condição transacional. Cadastro independente iniciado pela Beta exige dois checkboxes e grava recibo na linha profissional; cadastro legado direto exige objeto legalAcceptance, e integrações antigas devem atualizar o contrato. Cadastros administrativos não podem registrar aceite em nome do titular. O fluxo de criação inicial de pessoa sem perfil continua possível antes do aceite (autenticação não é contratação). Ao gerenciar perfis, pessoas existentes sem aceite são solicitadas; não há bloqueio global de sessões legadas, nem migração automática de recibos legados para pessoa, que precisam de revisão na etapa 9.5. Não houve alteração de chaves ou criação de tabela. Bases: Lei 13.709/2018, arts. 7, 9, 11, 18 e 46; Lei 8.078/1990, art. 49. Antes da main, validar titular/controlador, contato, bases legais e fluxos efetivos, menores, avaliação corporal, retenção, transferências internacionais, cancelamento e pagamentos, revisar juridicamente e versionar texto definitivo. Não considerar a minuta prova de conformidade. Segurança geral, exclusão efetiva, reativação, política de reaceite para usuários antigos e testes de integração/deploy continuam pendentes.
