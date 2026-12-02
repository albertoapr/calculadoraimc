# Oportunidades de trabalho

Área exclusiva do perfil personal (professor ou estagiário). A home contém Solicitações e Oportunidades; o menu contém Divulgar oportunidade.

- Vaga completa: empresa, município do catálogo, bairro, modalidades, tipo de vaga (ambos permitidos), dias, horários, hora-aula em centavos, benefícios, contato e informações adicionais.
- Repasse: empresa, modalidades e contato. Campos da vaga completa são descartados no servidor.
- Listagem ativa e minhas divulgações; filtros locais por cidade, modalidade e tipo.
- Validade de 604800 segundos, calculada pelo servidor. Alterações não prorrogam. Encerramento imediato; republicação de vaga encerrada/expirada inicia novos sete dias. Histórico mantido sem TTL.
- API exige Bearer de sessão de personal validada pelo backend; autor obtido da sessão, não do corpo. Só o autor altera/encerra/republica.
- DynamoDB: FitpesoWorkOpportunities, índices por status/expiração e autor/data. A listagem verifica a validade mesmo quando o índice está atrasado.
- Endpoints: GET/POST /api/work-opportunities; GET com mine=true para histórico; PUT/DELETE /api/work-opportunities/{opportunityId}; POST /api/work-opportunities/{opportunityId}/republish.
- Contato é informado pelo autor; publique apenas contatos autorizados. Integração Beta e moderação administrativa não fazem parte deste primeiro incremento.

Validação: npm run build, npm test, homologação do backend Amplify em ambiente isolado e teste manual com perfis de personal, cliente e administrador; verificar publicação completa/simplificada, expiração, acesso direto por URL, edição e republicação.
