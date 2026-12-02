# FitPeso — Registro de decisões de produto

## 25/11/2026 — Cadastro de cidades

**Status:** implementado na branch `develop`.

### Decisões

- Criar um cadastro de cidades para apoiar a expansão da FitPeso. O cadastro será a fonte da lista de municípios usada no app.
- Gravar, por cidade, o valor mínimo e o valor médio da hora-aula de personal trainer.
- Mostrar no seletor público apenas cidades onde há personais trabalhando.

### Regras propostas para a implementação

| Situação da cidade | Seletor público | Cadastro do personal |
|---|---|---|
| Ativa, com pelo menos um personal ativo vinculado a uma academia ativa na cidade | Aparece | Aparece |
| Ativa, sem personal que atenda ao critério acima | Fica oculta | Aparece, permitindo cadastrar o primeiro personal |
| Inativa | Fica oculta | Fica oculta para novos vínculos |

Ao sair do seletor, a cidade conserva seus preços cadastrados e seus vínculos existentes. As cidades de atuação do personal são derivadas das academias selecionadas no cadastro dele.

O modelo inicial proposto inclui identificador, nome, UF, slug e status da cidade. Para cada preço, usar centavos de real por hora-aula e guardar a data da última revisão. Preços ainda indisponíveis podem ficar em branco. Quando os dois valores estiverem preenchidos, a média deve ser maior ou igual ao mínimo. A proposta é mostrar os valores disponíveis após a escolha da cidade, sem condicionar a presença da cidade no seletor ao preenchimento dos preços.

### Pontos a definir

- Quais serão os valores iniciais em cada cidade? A sugestão é começar com referências editáveis no painel. Nesse caso, o mínimo serve de referência, e a média deve ser apresentada como estimativa.
- Se a média passar a usar contratações da FitPeso, qual período, quantidade mínima de contratações e modalidade de aula serão considerados?
- Atendimento presencial em residência ou parque, sem vínculo com academia na cidade, contará para a disponibilidade pública?
- Como tratar as páginas públicas e a preferência de cidade já salva quando a cidade sair do seletor?

### Implementação

- O menu administrativo abre **Cadastro de cidades** em `/admin/cidades`. É possível cadastrar, ativar, inativar e editar os preços.
- Mesquita, Nilópolis, Nova Iguaçu e Rio de Janeiro são cadastradas automaticamente, com preços em branco. Os registros existentes continuam vinculados pela chave de cidade original. As novas gravações de academias incluem o identificador da cidade.
- O seletor público usa a existência de pelo menos um personal ativo com academia ativa. Atendimentos sem academia ficam pendentes de decisão. Uma preferência salva só é aplicada enquanto a cidade estiver disponível.
- A tela de solicitação usa o preço mínimo para estimar o valor das aulas e apresenta a média como estimativa, quando cadastrada.

### Etapas previstas originalmente

1. Criar o cadastro administrativo de cidades e preparar os registros iniciais de Mesquita, Nilópolis, Nova Iguaçu e Rio de Janeiro.
2. Vincular as academias existentes às cidades, preservando os endereços públicos já divulgados.
3. Atualizar os seletores da home, da busca de profissionais e do cadastro de personal com as regras de cada fluxo.
4. Incluir os campos de preço no painel e exibir as referências disponíveis para a cidade selecionada.

## 25/11/2026 — Gerenciamento da conta

- Desativação individual do perfil de cliente ou personal, preservando dados, histórico e os demais perfis. Atualizar os registros canônicos e legados em uma transação; no personal, inativar todas as cidades. Bloquear atendimentos não concluídos, solicitações e propostas abertas identificadas. Reativação pelo suporte nesta etapa.
- Solicitação de exclusão em nível de pessoa, abrangendo todos os perfis, com confirmação explícita e registro persistente `deletionRequestedAt` / `deletionStatus=PENDING_REVIEW`. Nesta etapa não há exclusão física automática, nova autenticação específica nem painel de processamento. A análise de retenção, pendências financeiras, revogação de sessões e eliminação dos dados e fotos precisa ser implementada antes de considerar a exclusão concluída.
- Operações administrativas protegidas; o usuário não informa identificadores de terceiros.
- Validar em develop antes de promover para main. Revisar concorrência entre criação/aceite de atendimentos e desativação; substituir varreduras limitadas por índices próprios para expansão.

## 25/11/2026 — Concessão de acesso administrativo

- Em Gerenciar clientes, um administrador pode tornar outro cliente ativo administrador após confirmação.
- Criar/ativar o papel ADMIN na tabela usuario mantendo CLIENTE e PERSONAL; sincronizar isAdmin no cadastro legado quando existir. Registrar quem concedeu e quando.
- Validar o administrador autenticado no backend e na transação; bloquear identidade inconsistente, cliente inativo ou solicitação de exclusão pendente.
- O perfil administrativo funciona também com a identidade Google V2 sem registro legado. O beneficiário deve entrar novamente para escolher Administrador. Não foi incluída remoção do papel ADMIN nesta etapa.

## 26/11/2026 — Cadastro simplificado do personal

Aprovado o plano incremental em develop, com validação antes de publicar na main. Acompanhar em [Plano de cadastro simplificado](plano-cadastro-simplificado-personal.md).

## 26/11/2026 — Relacionamentos independentes do personal

- Personal N:N cidade, personal N:N academia e academia N:1 cidade. Pelo menos uma cidade; academia opcional. Adicionar academia implica vínculo com sua cidade; remover academia não remove cidade. Remoção de cidade desvincula as academias associadas mediante confirmação, protegendo pendências.
- Implantação incremental: FitpesoTrainerCities com chaves trainerId e cityId e índice reverso TrainersByCity. Durante migração, FitpesoProfessionals permanece fonte de leitura; novas gravações sincronizam vínculos na mesma transação. Backfill e verificação antes de mudar a leitura e eliminar duplicação. Preservar IDs, vínculos e histórico. Limites mantidos inicialmente.

Script de backfill: `scripts/backfill-trainer-cities.mjs` (dry-run por padrão, aplicação explícita após conferência). Não executado nesta alteração.

## 26/11/2026 — Solicitar inclusão de município

Solicitação anônima de município/UF, sem armazenar contatos do solicitante; uma solicitação por município/UF. Administrador aprova ou rejeita no cadastro de cidades. Aprovação disponibiliza a cidade para cadastro, mas o seletor público ainda exige personal ativo. Cadastro continua exigindo cidade ativa. Não há notificação automática, validação IBGE ou persistência de rascunho nesta fase.

## Cadastro inicial do cliente — WhatsApp primeiro

Confirmar WhatsApp antes de liberar demais campos; nome de exibição recebido pela Beta é sugestão editável, não nome civil comprovado. A nova interface só conclui com prova validada. Registro legado mantido por compatibilidade; novas contas Google usam confirmação de telefone no formulário, com vinculação Google a revisar.

## Cadastro do personal — WhatsApp primeiro

Confirmar número pela Beta antes de disponibilizar formulário profissional; aproveitar nome de exibição editável e finalizar sem segunda confirmação. Reutilizar sessão de onboarding Beta e serviço de confirmação do cliente, distinguindo papéis. Cidades/academias e indicação preservadas. Login Google e migração de pendências legadas serão revisados na etapa de identidade.

## Cadastro único de pessoa antes dos perfis

Cadastro inicial básico sem papel obrigatório. WhatsApp confirmado e nome; e-mail opcional e foto Google. Após autenticação, Meus perfis permite adicionar CLIENTE ou PERSONAL, ou decidir depois. ADMIN somente por concessão administrativa. Não duplicar pessoa nem repetir confirmação; preservar fluxos legados e exigir provas de ambos os identificadores para vínculos novos. Alterações devem ser validadas em develop.

## Cadastro inicial sem WhatsApp

Inscrição por e-mail confirmado ou Google, sem exigir telefone. WhatsApp e nome são solicitados quando o usuário escolhe adicionar CLIENTE ou PERSONAL; se o número já estiver confirmado na mesma identidade, reutilizar. Não criar perfil automaticamente. Não mesclar titulares diferentes sem fluxo seguro de reconciliação.

## 02/12/2026 — Planejamento técnico: modularização do backend AWS Lambda

**Status:** planejado (pendente). **Prioridade:** alta.

### Contexto e objetivo

O deploy de develop após a inclusão de oportunidades de trabalho falhou porque as variáveis de ambiente da Lambda `imc-submit` atingiram 4.130 bytes, acima do limite de 4.096 bytes. O commit `7554028` compactou nove chaves, economizando 125 bytes estimados, sem alterar os recursos físicos do DynamoDB. A margem estimada de 91 bytes é insuficiente para expansão sustentável; confirmar a medida real e o deploy. Essa correção é paliativa, não substitui a modularização.

### Arquitetura proposta

| Lambda | Responsabilidade |
|---|---|
| `fitpeso-opportunities` | Oportunidades de trabalho |
| `fitpeso-directory` | Personais, cidades e academias |
| `fitpeso-assessment` | Avaliações corporais |
| `fitpeso-training` | Solicitações, propostas e atendimentos |
| `fitpeso-notifications` | Integrações Beta, WhatsApp e e-mail |
| `fitpeso-accounts` | Cadastro, identidade e gerenciamento de perfis |
| `fitpeso-auth` | Autenticação, sessões e validação de credenciais |
| `fitpeso-admin` | Operações administrativas |

A divisão acima é proposta inicial; ajustar as fronteiras após mapear dependências e transações. Extrair módulos compartilhados de autenticação, validação, acesso a dados e respostas HTTP, sem introduzir dependências circulares entre funções. Cada Lambda deve receber somente suas configurações e permissões IAM necessárias; manter segredos fora do código e dos logs.

### Plano incremental

| ID | Tarefa | Status |
|---|---|---|
| ARQ.1 | Inventariar endpoints, tabelas, índices, transações, segredos, permissões e dependências da Lambda atual; estabelecer baseline de testes e tamanho de ambiente | Pendente |
| ARQ.2 | Extrair utilitários compartilhados, incluindo validação de sessões e autorização por perfil; criar testes de contrato e regressão | Pendente |
| ARQ.3 | Migrar primeiro oportunidades de trabalho para Lambda dedicada, redirecionando as rotas existentes do API Gateway | Pendente |
| ARQ.4 | Migrar diretório e avaliação corporal em incrementos independentes | Pendente |
| ARQ.5 | Migrar solicitações, propostas, atendimentos e notificações, preservando atomicidade e idempotência | Pendente |
| ARQ.6 | Migrar contas, autenticação e administração após revisão das dependências e controles de acesso | Pendente |
| ARQ.7 | Validar build, testes, deploy, segurança, latência, custo, observabilidade e rollback em develop por incremento | Pendente |
| ARQ.8 | Promover incrementos validados para main; remover rotas e configurações legadas somente após confirmar ausência de consumidores | Pendente |

### Restrições e critérios de aceite

- Criar branch de feature separada para cada incremento, homologar em develop e promover a main somente após validação.
- Preservar URL, contratos HTTP/OpenAPI, códigos de resposta, frontend, comandos Beta, sessões, dados, identificadores e nomes físicos das tabelas. Não recriar ou excluir tabelas existentes; revisar templates CloudFormation e alterações de infraestrutura antes do deploy.
- Preservar transações, verificações de perfil e propriedade, proteção de segredos e compatibilidade dos fluxos legados. Usar permissões IAM de menor privilégio por função.
- Medir o tamanho das variáveis de ambiente por Lambda e instituir margem preventiva (meta proposta: abaixo de 3 KB por função); falhar na validação se exceder o limite permitido. Não registrar valores sensíveis.
- Manter métricas e logs CloudWatch por domínio, alarmes de erros e latência, e estratégia de rollback por rota para a Lambda anterior enquanto necessário.
- Confirmar testes unitários, de integração, contratos e regressão em develop, incluindo autenticação, autorização e fluxo completo de oportunidades, antes de alterar a produção.

**Primeiro incremento recomendado:** `fitpeso-opportunities`. Nenhuma migração de Lambda foi executada nesta atualização do planejamento.
