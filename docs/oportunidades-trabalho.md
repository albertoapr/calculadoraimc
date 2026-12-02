# Oportunidades de trabalho

Consulta pública em /oportunidades; contatos e candidatura via WhatsApp/e-mail exigem sessão de personal. Divulgação manual exige perfil personal. Novas divulgações, edições e republicações entram em PENDING; administrador acessa Aprovar divulgações na página pública com perfil ADMIN. Aprovação inicia sete dias; rejeição não publica. Vagas anteriormente ativas mantêm a validade.

Beta: botão abre WhatsApp com /oportunidade. A integração externa deve receber texto ou imagem, extrair campos, confirmar os dados e chamar POST /api/work-opportunities?source=beta com cabeçalho x-fitpeso-verification-secret (credencial existente), senderWhatsapp (remetente confirmado), sourceText (texto original ou referência do post, até 4000 caracteres) e os mesmos campos do cadastro manual. A API confirma o personal pelo WhatsApp verificado e cria PENDING. Não enviar credencial ao navegador. Recepção de mídia, OCR e armazenamento do arquivo original ainda dependem de integração externa e armazenamento dedicado; não enviar binário neste endpoint.

GET /api/work-opportunities público omite contatos; mine=true exige personal. GET ?pending=true e PUT /{opportunityId}?review=true com decision approve/reject exigem administrador. POST manual e alterações do autor protegidos. Índices existentes por status e autor. Validação: build, testes e homologação Amplify.
