# @assinafy/n8n-nodes-assinafy

**Português (Brasil)** · [English](README.md)

Nós comunitários do n8n para a [Assinafy](https://assinafy.com.br): documentos, contratos, envelopes, assinatura incorporada, equipes, signatários, solicitações de assinatura, modelos, etiquetas, campos, contas, envios agendados, autenticação, OAuth e webhooks. O pacote inclui o nó de ações **Assinafy**, o **Assinafy Trigger** e as credenciais **Assinafy API** e **Assinafy OAuth2 API**.

## Instalação

No n8n em infraestrutura própria, abra **Settings → Community Nodes → Install**, informe `@assinafy/n8n-nodes-assinafy` e reinicie o n8n se solicitado. O npmjs é o registro principal; o GitHub Packages é apenas um espelho. A disponibilidade no n8n Cloud depende da aprovação no catálogo do n8n.

Use Node.js 26.15.1 LTS no desenvolvimento. A versão mínima de execução do pacote é Node.js 24.21.0; o ambiente local usa n8n 3.7.9. A Assinafy exige HTTPS com TLS 1.2 ou mais recente.

## Credenciais

### OAuth2

Use OAuth2 para aplicativos que atuam em uma conta autorizada.

1. No nó de ações, selecione **Authentication → OAuth2** e crie uma credencial **Assinafy OAuth2 API**.
2. Copie a URL HTTPS exata de callback exibida pelo n8n. Na Assinafy, abra **Integrações → Apps OAuth**, crie um aplicativo e cadastre esse callback.
3. Um aplicativo confidencial de servidor usa Client ID e Client Secret privado. Um cliente público omite o segredo. O n8n gerencia Authorization Code, PKCE S256, armazenamento criptografado e renovação.
4. Solicite apenas os escopos permitidos. Fluxos de documentos usam `documents:read documents:write account:read`; para listar modelos, inclua `templates:read`. Para estimar custos de modelos, criar documentos a partir deles ou usar **Team → Move Template**, inclua `templates:write`. Para alterar webhooks, inclua `webhooks:write`. Adicione `offline_access` para rotação e `openid profile email` somente quando precisar dos dados de identidade.
5. Deixe **Account ID** vazio para descobrir a única conta selecionada no consentimento, ou informe o ID dessa conta. Use `teams:read` para listar equipes e `teams:write` com consentimento do proprietário para gerenciá-las. A identidade da conta e o alcance das credenciais dos membros exigem uma chave de API do proprietário.
6. Teste com **Workspace → List**. O access token dura uma hora; cada renovação troca o refresh token por outro válido por mais 30 dias. Uma credencial ociosa por 30 dias precisa ser reconectada.

O recurso OAuth expõe troca, renovação, revogação, UserInfo e metadados do recurso protegido para integrações que gerenciam seus próprios tokens. A saída contém dados sensíveis, e mutações de token nunca são repetidas automaticamente.

### Chave de API

Use **Assinafy API** para rotas administrativas, o Trigger, leitura de segredos de assinatura, evidências/decisões biométricas, sandbox ou fixtures locais. Configure a chave, o Account ID padrão e Production, Sandbox ou uma URL `/v1` personalizada validada. A chave é enviada apenas em `X-Api-Key`. Guarde chaves, tokens OAuth, códigos de signatários, URLs de captura e segredos de webhook somente em armazenamento protegido.

## Métodos de verificação e notificações

| Método de verificação | Dados obrigatórios | Notificação | Observações |
| --- | --- | --- | --- |
| `Email` | Email | `Email` | Sem crédito de notificação |
| `Whatsapp` | `whatsapp_phone_number`; plano pago | `Whatsapp` | Preço do plano em Estimate Cost |
| `IdDocumentFaceMatchBasic` | CPF válido; recurso biométrico | Email ou WhatsApp | Consentimento explícito; estime o custo por signatário |
| `DigitalCertificate` | CPF ou CNPJ alfanumérico; recurso de certificado | Email ou WhatsApp | ICP-Brasil A1/A3 no navegador; assignment virtual; signatário sozinho na etapa |

O proprietário que já usa autenticação de dois fatores pode exigi-la dos membros nos aplicativos da Assinafy em **Workspace → Update → Require Two-Factor Authentication**.

Cada signatário aceita um método de notificação. Estime o custo e confirme os recursos antes de criar o assignment. Os códigos de acesso chegam nas notificações; URLs de documentos não os contêm, e o workflow nunca deve derivar ou inventar códigos.

Use **Sign As** para informar em que qualidade o contato assina a solicitação, o modelo ou o envelope. Se ele assinar uma solicitação direta em duas qualidades, informe o mesmo ID duas vezes com valores distintos em **Sign As** e os mesmos métodos, etapa e opção **Embedded**. Use as mesmas linhas na estimativa e na criação. O contato recebe um único convite.

Para um campo **Field Definition** do tipo `choice`, informe de 2 a 20 opções em **Choices** e escolha um menu ou botões de opção. Para exigir a declaração de rolagem até o fim, marque **Require Scroll to End** em Assignment Create. Consulte a configuração em **Get Sign Page → Expand Scroll Requirement**. **Require Signature Image** exige que o signatário salve antes uma imagem da assinatura. Ative **Scrolled to End** em Sign ou Sign Multiple somente após o signatário confirmar que chegou ao fim de cada documento da solicitação.

## Fluxo completo de documentos

1. Use **Document → Upload** para enviar um arquivo PDF, DOC, DOCX ou ODT não vazio de até 25 MB e salve o ID.
2. Use **Document → Wait Until Ready** até os metadados ficarem prontos. Isso não garante que o arquivo certificado já exista.
3. Use **Signer → Create** ou reutilize um signatário. Informe email/WhatsApp e o `government_id` exigido pelo método.
4. Execute **Assignment → Estimate Cost**; pare se faltarem recursos ou funcionalidades do plano.
5. Execute **Assignment → Create** com uma **Idempotency Key** estável e salve os IDs do assignment e dos signatários. Use etapas contíguas ou omita todas.
6. O signatário recebe um código, confirma dados/termos, conclui OTP ou captura biométrica quando necessário e assina. Certificado digital permanece no fluxo do navegador da Assinafy.
7. Execute o **Assinafy Trigger** em outro workflow. Elimine duplicidades por `webhook-id`, rote por evento e trate falha de processamento, recusa e expiração como falhas finais.
8. Depois de todas as assinaturas, consulte **Document → Get** até o status `certificated` e a disponibilidade do arquivo solicitado. `document_metadata_ready` e todos os signatários concluídos não garantem o arquivo.
9. Use **Document → Download Artifact** (`certificated`, `pades`, `certificate-page`, `original` ou `bundle`) e armazene o binário.

Defina **Team ID** em Upload ou Create From Template para limitar a visibilidade. Se o modelo pertencer a uma equipe, os próximos documentos herdam essa equipe. Sem equipe, todos na conta podem ver o documento. Em `collect`, os campos podem identificar os signatários. Informe os IDs dos contatos em **Copy Receivers** para enviar cópias.

Em modelos, **Create From Template** pode retornar inicialmente `uploaded` com `assignment: null`; salve o ID e aguarde `pending_signature` com um assignment. Em gestão de contratos, faça o upload e depois use **Contract → Set Terms**; preserve o ID se os termos falharem. Renove ou encerre usando o `updated_at` lido por Get.

Para vários documentos, envie e aguarde cada PDF; depois use **Envelope → Estimate Cost → Create** com **Idempotency Key** estável e teto opcional `max_total_credits` (zero é válido). Salve o ID do envelope, aguarde cada signatário concluir seus documentos e baixe os artefatos disponíveis em ZIP. Para assinatura incorporada por Email/WhatsApp, use uma chave de API para cadastrar a origem e criar a sessão. Depois de cadastrar a origem, crie a solicitação com `embedded: true` e use **Embedded Signing → Create Session**; carregue a URL de uso único no iframe em até cinco minutos. Biometria e certificado usam o fluxo hospedado. **Signer Document → Send Certified Copy** reenvia a cópia ao contato original após a certificação.

Em planos pagos, escolha **Automatic Reminders** diários ou semanais em Assignment Create ou defina `reminder` no JSON do envelope. Cada signatário que usa Email pode receber até cinco lembretes. Com seu código de acesso, ele pode usar **Set Language (Signer Side)** para mensagens futuras e **Stop Reminders (Signer Side)** para esta solicitação. Consulte falhas em **Get Notification History**. Os eventos de abertura são estimativas.

Para limpeza, ative **Unassigned Only** em **Document → Delete**. A operação preserva documentos com solicitação de assinatura. Cancele agendamentos pendentes separadamente. Se o limite diário de e-mails retornar `429 FreePlanEmailLimit`, aguarde o prazo de `Retry-After` e confira o documento antes de tentar novamente.

Criar um agendamento exige plano pago ou contrato ativo. Envios agendados recebem o corpo completo do assignment/envelope e `send_at`; salve o ID, consulte **Scheduled Send → List** e acompanhe o assignment/envelope criado até a certificação. Não reservam créditos; mantenha um teto `max_total_credits` para o envio. O limite de e-mails do plano gratuito pode manter um envio vencido como pendente com `next_attempt_at` por até sete dias; **Send Now** pode retornar `FreePlanEmailLimit` com `Retry-After`. Use **Document → Cancel** para um documento independente aguardando assinaturas; cancele um envelope aberto por **Envelope → Cancel**.

### Privacidade dos signatários

Em planos pagos, ative **Signer Privacy → Hide Signers** para ocultar os signatários uns dos outros e acrescente **Hide Signer Count** para ocultar também a quantidade. Use os mesmos valores na estimativa e na criação; depois eles não mudam. Em envelopes e envios agendados, inclua `hide_signers` e `hide_signer_count` no corpo JSON. A opção não está disponível com signatários por certificado digital. Ao trocar o e-mail ou o WhatsApp de um signatário, **Signer → Update → Cancel Previous Links** desativa os links já enviados que abrem sem digitar um código; depois use **Resend Notification**.

### Aprovação e troca de signatário

Em planos elegíveis, configure **Assignment → Approval and Handoff** com os mesmos valores em **Estimate Cost** e **Create**. Em **Approvers (JSON)**, informe contatos distintos, por exemplo `[{"id":"<contact-id>","verification_method":"Email"}]`. Mantenha pelo menos um signatário.

- Com o próprio código, o participante consulta **Get Workflow (Signer Side)**. Cada aprovador usa **Approve (Signer Side)** para aprovar sem assinar ou **Decline (Signer Side)** para recusar. A assinatura começa após todas as aprovações. Uma recusa interrompe o processo.
- **Allow Handoff** permite que um signatário verificado por Email ou WhatsApp transfira os documentos pendentes uma vez. No envelope, use `allow_handoff`. Confira os documentos e os canais antes de usar **Hand Off (Signer Side)**.
- Para substituir um signatário como remetente, use uma chave de API e execute **Preview Replacement** antes de **Replace Signer**. Confira o custo e preserve a ordem dos IDs. Em caso de conflito (409), consulte a prévia novamente.

O **Assinafy Trigger** pode receber `document_approved`, `approval_rejected`, `signer_handoff` e `signer_replaced`. Para baixar o PDF original pendente, use **Signer Document → Download** com o código do signatário. Após a certificação, use **Download Certified Copy** com o token do link.

Defina uma **Idempotency Key** nos uploads e em cada operação Create que a oferece. Após um timeout, repita a mesma chave para receber o resultado original.

## Retenção de documentos e avisos por e-mail

Use uma chave de API de proprietário em **Document Retention**. Comece com **Get Period** e **Get Document Status**. Nos planos elegíveis, **Set Period** também se aplica a documentos já finalizados. **Keep Document** exclui o documento permanentemente da regra de retenção. Os proprietários recebem um aviso com pelo menos sete dias de antecedência.

**Desativar a retenção não impede a exclusão definitiva de documentos já ocultos.** Use **List Hidden Documents** e passe o `id` retornado para **Restore Document** antes do início da exclusão, normalmente 30 dias após a ocultação. A restauração também impede novas ocultações por retenção. A verificação por hash pode confirmar a autenticidade mesmo após a exclusão. Consulte `erased_at` antes de contar com a disponibilidade do arquivo.

Em **Document → Search → Search Filters → Expand → Awaiting Certification**, identifique documentos já assinados por todos que aguardam certificação. Para configurar os avisos mensais de uso do plano gratuito, use uma chave de API e selecione **Plan Limit Near** ou **Plan Limit Reached** em **Workspace → Update Notification Preferences**.

## Assinafy Trigger

A ativação cria ou atualiza somente o endpoint deste workflow; a desativação remove somente esse endpoint. Uma conta comporta um endpoint, ou até três em planos pagos. Em ambientes antigos, o Trigger usa a assinatura única.

A URL sempre contém um token derivado da credencial. **Verify Signature** também habilita a validação HMAC-SHA256 do Standard Webhooks sobre o corpo bruto exato, com janela de cinco minutos e cache do segredo de no máximo 60 segundos. Uma entrega com token ou assinatura inválida recebe `401` e não inicia o workflow. Cabeçalhos com credenciais são ocultados. Proteja o segredo do endpoint e elimine duplicidades por `webhook-id`.

## Operações disponíveis

| Recurso | Operações |
| --- | --- |
| Document | Append Tags, Cancel, Create From Template, Delete, Detach Tag, Download Artifact, Download Page, Download Thumbnail, Estimate Cost From Template, Get, Get Activities, Get Notification History, Get Public Info, Get Signing Progress, List, List Statuses, List Tags, List Watchers, Rename, Replace Tags, Search, Send Public Token, Set Watchers, Upload, Verify, Wait Until Ready |
| Document Retention | Get Document Status, Get Period, Keep Document, List Hidden Documents, Restore Document, Set Period |
| Envelope | Create, Estimate Cost, List, Get, Update, Delete, Cancel, Add Document, Remove Document, Get Activities, Resend Notification, Estimate Resend Cost, Download |
| Embedded Signing | List Origins, Add Origin, Update Origin, Remove Origin, Create Session |
| Contract | List, Get, Get Related, Set Terms, Renew, Terminate |
| Scheduled Send | Schedule Assignment, Schedule Envelope, List, Cancel, Send Now |
| Signer | Accept Terms (Signer Side), Confirm Data (Signer Side), Create, Delete, Download Signature (Signer Side), Find by Email, Get, Get Identity Verification (Signer Side), Get Self (Signer Side), List, Set Language (Signer Side), Start Identity Verification (Signer Side), Stop Reminders (Signer Side), Update, Upload Signature (Signer Side), Verify Code (Signer Side) |
| Assignment | Approve (Signer Side), Create, Decide Identity Review, Decline (Signer Side), Download Identity Review Image, Estimate Cost, Estimate Resend Cost, Get Identity Review, Get Sign Page, Get Signer Capacities, Get Workflow (Signer Side), Hand Off (Signer Side), List, List WhatsApp Notifications, Preview Replacement, Replace Signer, Resend Notification, Reset Expiration, Sign (Signer Side) |
| Template | List, Get |
| Team | Add Members, Create, Delete, Get Credential Reach, List, Move Contents, Move Document, Move Envelope, Move Template, Remove Member, Set Credential Reach, Update |
| Tag | Create, List, Update, Delete |
| Field Definition | Create, List, Get, Update, Delete, Validate, Validate Multiple, List Types |
| Signer Document | Get Current, List, Search, Sign Multiple, Decline Multiple, Download, Get Signing Theme, Download Signing Logo, Send Certified Copy, Download Certified Copy, Resend Certified Copy |
| OAuth | Exchange Code, Refresh Token, Revoke Token, Get User Info, Get Metadata |
| Authentication | Change Password, Complete Two-Factor Login, Confirm Authenticator Enrollment, Delete API Key, Get API Key (Masked), Link Social Login, List Two-Factor Methods, Login, Regenerate Recovery Codes, Remove Two-Factor Method, Request Password Reset, Reset Password, Social Login, Start Authenticator Enrollment |
| Workspace | Create, Delete, Delete Logo, Download Logo, Get, Get Account Statistics, Get Current User, Get Identity, Get Notification Preferences, Get Notification Policy, Get Push Preferences, Get Usage, Get Theme, Get User Statistics, List, Update, Update Identity, Update Notification Preferences, Update Notification Policy, Update Push Preferences, Upload Logo |
| Webhook | Create Endpoint, Delete Endpoint, Delete Endpoint by URL, Get Endpoint, Get Endpoint Signing Secret, Get Subscription, Inactivate Subscription, List Dispatches, List Endpoints, List Event Types, Register Subscription, Retry Dispatch, Rotate Endpoint Signing Secret, Test Endpoint, Update Endpoint |

Novos nós usam a versão 2. Workflows existentes salvos com a versão 1 do nó mantêm **Authentication → Create API Key** por compatibilidade; a versão 2 não exibe nem executa a criação de chaves de API.

O contrato completo de parâmetros, autenticação, endpoints, mídia, requisições, respostas, erros e payloads de webhook está em [docs/OPERATIONS.md](docs/OPERATIONS.md), em inglês. Listas geram um item n8n por registro; mutações que retornam arrays usam `{ "data": [...] }`; envelopes de sucesso são removidos; binários incluem metadados; cada saída permanece ligada à entrada original. Em caso de HTTP 429, o nó faz até três novas tentativas. Se a espera ultrapassar 30 segundos, o workflow recebe o erro. Outras falhas, sessões incorporadas e mutações de tokens OAuth não geram novas tentativas.

## Desenvolvimento

```bash
npm ci
npm run verify:dependencies
npm run build
npm run lint
npm run test:ci
npm run audit:dev
npm run audit:prod
npm run verify:package
```

Execute `npm run build && docker compose up -d` para iniciar o n8n isolado em `http://localhost:5679`. Consulte [CONTRIBUTING.md](CONTRIBUTING.md), em inglês, para OAuth com HTTPS, fixtures, gates de sandbox e verificação da versão. Relate vulnerabilidades conforme [SECURITY.md](SECURITY.md); nunca coloque credenciais, identidades reais ou documentos em issues públicas, testes ou exemplos.

## Licença

[MIT](LICENSE.md)
