# Calculadora de IMC da Beta

Aplicação em Vue 3 + Vite preparada para deploy pelo AWS Amplify Gen 2. A tela inicial oferece **Avaliar meu peso**, **Encontrar personal** e o download do contato da IA Beta. O IMC é calculado no navegador. Ao enviar uma solicitação de contato, o backend valida os dados e encaminha a solicitação para a Beta pelo Gmail SMTP; após o envio ser aceito, a tela confirma em um popup e pede que a pessoa aguarde contato.

## O que é implantado

- Frontend Vue hospedado pelo Amplify Hosting.
- API Gateway e função Lambda provisionados pelo Amplify Gen 2 para validar solicitações e enviar e-mails.
- DynamoDB armazena temporariamente os códigos de confirmação usados no fluxo.

## Implantar pelo Amplify

1. No AWS Amplify, escolha **New app → Host web app → GitHub** e conecte o repositório `albertoapr/calculadoraimc` (branch `main`).
2. O Amplify detecta `amplify.yml`. O backend é provisionado primeiro; em seguida o build publica `dist/`.
3. Configure o secret `GMAIL_PASSWORD` nas configurações de secrets do branch conectado. Use uma senha de app do Google, nunca a senha normal da conta.
4. Dispare ou repita o deploy do branch e aguarde frontend e backend implantados. Acesse o domínio HTTPS disponibilizado em **Hosting**.
5. Consulte `custom.trainerDirectory.tableName` e `custom.trainerDirectory.slugTableName` em `amplify_outputs.json` e abra as tabelas no DynamoDB, na região indicada em `custom.imcApi.region`. Cadastros enviados pelo formulário são salvos como pendentes (`active: false`), com um item por cidade e o mesmo `trainerId`; o subdomínio escolhido é reservado na tabela de slugs. Revise e aprove o cadastro antes de ativá-lo. Para profissionais cadastrados manualmente, crie uma reserva de slug com `slug` e `trainerId` na tabela de slugs. O campo `email` é usado apenas no backend para encaminhar solicitações; endpoints públicos retornam somente nome e WhatsApp dos profissionais ativos.

## Desenvolvimento local

```sh
npm ci
npm run dev
```

O cálculo funciona localmente. O envio por e-mail depende do backend implantado e do secret `GMAIL_PASSWORD` configurado no Amplify. A senha é usada exclusivamente pela Lambda e nunca deve ser incluída no código ou no frontend.

O e-mail sempre vai para a Beta. A função também consulta a tabela privada `FitpesoProfessionals` e envia mensagens individuais aos profissionais ativos da cidade; o código de validação é enviado somente à Beta. Se um profissional atende duas cidades, adicione um item para cada cidade.

O perfil público pode ser acessado pelo link legado `https://fitpeso.com.br/p/<trainerId>` ou pelo subdomínio reservado `https://<slug>.fitpeso.com.br`. A aplicação lê o subdomínio e consulta `GET /api/trainers/by-slug/<slug>`; a Lambda resolve o identificador e retorna o perfil apenas quando o profissional está ativo. O cadastro escolhe/reserva um slug (sugerido a partir do nome) e os slugs são únicos. A tabela usa o índice secundário `TrainerById` para buscar o perfil sem varrer itens. Não leia o DynamoDB diretamente do navegador nem inclua os e-mails na resposta pública; a Lambda faz as consultas com acesso IAM limitado.

Sem o trecho `/p/<trainerId>`, a calculadora usa o título padrão **Beta Personal Trainer**. A tela inicial oferece acesso direto à avaliação, ao formulário de solicitação de personal e ao download do contato da Beta. Cadastros de profissionais são gravados como pendentes na tabela e não abrem WhatsApp; o consentimento explícito para compartilhar o contato do cliente continua obrigatório ao enviar uma solicitação.


## Autenticação atual — Google, WhatsApp ou e-mail

A tela de entrada oferece Google ou um campo para informar WhatsApp ou e-mail. O e-mail recebe um link de confirmação de uso único, sem senha. O WhatsApp utiliza um desafio temporário associado ao navegador: o usuário envia à Beta a mensagem preparada pelo aplicativo e retorna para concluir a entrada automaticamente ou utiliza o link seguro recebido. A escolha de perfil ocorre após autenticação.

### Integração da Beta para login pelo WhatsApp

- Em produção, o aplicativo prepara `/login_fitpeso <codigo>`; em develop, `/login_fitpeso develop <codigo>`.
- A Beta deve extrair o código e obter o número do remetente diretamente dos metadados confiáveis do provedor de WhatsApp. Não aceite números declarados no texto como prova de titularidade.
- A Beta chama `POST /api/customers/verify-login` no ambiente correspondente, com JSON `{"code":"<codigo>","whatsapp":"<numero do remetente>"}` e o cabeçalho `X-Fitpeso-Verification-Secret` (secret `TRAINER_WHATSAPP_VERIFY_SECRET`, somente no backend). O endpoint roteia a confirmação de cliente, personal e titularidade do telefone. O endpoint `POST /api/trainers/verify-login` também está disponível para o fluxo legado de personal.
- O navegador consulta o status do desafio; não utiliza o endpoint de confirmação da Beta. O link de login é de uso único e deve ser enviado apenas ao remetente verificado.
- Os fluxos existentes de cadastro e convites da Beta estão disponíveis novamente. Os perfis e vínculos existentes são preservados.

## Integração da Beta — oportunidades pelo WhatsApp

Ao receber `/oportunidade` com texto, imagem anexada ou imagem enviada em seguida, a automação da Beta deve executar o fluxo abaixo. A interpretação visual/textual é responsabilidade da Beta, não da Lambda da FitPeso.

1. Antes de interpretar o post, faça `POST /api/work-opportunities?source=beta&validateSender=true` com o cabeçalho `X-Fitpeso-Verification-Secret` (secret de integração `TRAINER_WHATSAPP_VERIFY_SECRET`) e JSON `{"senderWhatsapp":"+55..."}`. Use exclusivamente o número autenticado pelos metadados do provedor do WhatsApp, nunca o número escrito no post. Somente HTTP 200 com `authorized: true` permite prosseguir. HTTP 403 significa remetente não autorizado ou credencial inválida; não processe o post.
2. Extraia somente informações efetivamente presentes no post. Não confunda o telefone do remetente com o contato da vaga. Consulte `GET /api/cities?scope=registration` para obter o cityId correspondente à cidade/UF, se necessário. Se faltar informação obrigatória, peça ao remetente que a complete antes do cadastro. Não invente valores ou horários. Quando o post for apenas um repasse de contato, use `publicationType: "contact"` (exige empresa, modalidade e ao menos um contato).
3. Envie o JSON estruturado para `POST /api/work-opportunities?source=beta` com o mesmo cabeçalho secreto. O backend revalida o remetente, associa o personal autenticado e salva na tabela FitpesoWorkOpportunities com status ACTIVE, sem aprovação administrativa prévia. Exemplo de vaga completa (dados ilustrativos):

```json
{
  "senderWhatsapp": "+5521999999999",
  "publicationType": "full",
  "companyName": "Academia Exemplo",
  "gender": "any",
  "modalities": ["Musculação"],
  "contact": "",
  "email": "",
  "whatsapp": "+5521999999998",
  "requirements": ["CREF ativo"],
  "substituteTeacher": false,
  "cityId": "<ID retornado pela API de cidades>",
  "neighborhood": "Centro",
  "vacancyTypes": ["Professor"],
  "weekDays": ["Segunda", "Quarta"],
  "startTime": "06:00",
  "endTime": "10:00",
  "hourlyRateCents": null,
  "benefits": [],
  "description": "",
  "sourceText": "<transcrição do post original>",
  "sourceMessageId": "<identificador estável da mensagem do WhatsApp>"
}
```

Valores de `gender`: `male`, `female`, `any`. Tipos de vaga: Professor, Estagiário. Dias: Segunda, Terça, Quarta, Quinta, Sexta, Sábado, Domingo. Requisitos aceitos: CREF ativo, Experiência, Comunicação, Proatividade, Responsabilidade. Hora-aula opcional, em centavos inteiros, ou null. Para vaga completa, cidade ativa, bairro, tipo, dias e horários são obrigatórios. O gênero não especificado usa o padrão indiferente; não trate outros dados ausentes como fatos confirmados.

4. HTTP 201 confirma o cadastro; informe o ID retornado em `opportunity.opportunityId` e diga que a vaga foi publicada por sete dias. HTTP 200 com `duplicate: true` indica que a mensagem já foi cadastrada; consulte o status retornado antes de informar a situação. HTTP 400 exige corrigir os dados; HTTP 403 exige interromper. Não informe sucesso se o cadastro falhar. Em falha de comunicação com resultado incerto, reenvie apenas usando o mesmo `sourceMessageId` do provedor e os mesmos dados.
5. A oportunidade enviada pela Beta por um personal autorizado entra diretamente na lista pública e fica ativa por sete dias a partir do cadastro. O cadastro manual pelo site e as alterações ou republicações pelo site continuam com aprovação administrativa.

O texto original (`sourceText`, limitado a 4000 caracteres) é armazenado para consulta do autor e da administração. Para posts com imagem, inclua `sourceImage: { "contentType": "image/jpeg", "base64": "<bytes originais em base64, sem prefixo data:>" }` no mesmo JSON. São aceitos JPEG, PNG e WebP com até 2 MiB de bytes decodificados. O JSON da integração autenticada pode ter até 3 MiB. Se a imagem ultrapassar o limite, solicite o reenvio de uma imagem menor; não descarte silenciosamente o original. A Lambda grava os bytes no bucket privado FitpesoOpportunityPosts e guarda apenas `sourceImageKey` no DynamoDB. A chave não é retornada a visitantes ou outros profissionais. O arquivo pode ser consultado por operadores autorizados no S3; ainda não existe visualização da imagem no painel. O segredo de integração deve permanecer exclusivamente no backend da Beta e não deve ser incluído em mensagens do WhatsApp.

## Dados e privacidade

Nome, WhatsApp, cidade, idade, objetivo e disponibilidade são enviados à Beta após consentimento explícito. Peso, altura, sexo e IMC permanecem no cálculo local e não são incluídos no e-mail da solicitação.

O IMC é uma referência para adultos e não substitui avaliação de profissional de saúde. Para menores de 18 anos, a tela informa que a interpretação precisa de curvas de crescimento.
