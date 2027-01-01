# WhatsApp Business Cloud API — Reviver

**Estado temporário:** comunicação WhatsApp OFF por defeito, mesmo que existam credenciais. A validação não deve enviar mensagens reais; só após aprovação explícita se deve definir `WHATSAPP_ENABLED=true` no Worker. Enquanto estiver OFF, os integrantes contactam diretamente os seus backups e registam/aceitam a troca no Portal. A partilha geral por WhatsApp, as filas e o webhook estão bloqueados. O pedido direto a um backup é distinto: depois do registo autenticado, o Portal abre a conversa WhatsApp com mensagem pronta, somente com autorização explícita “WhatsApp direto” e número válido do backup. A pessoa toca em Enviar; não há envio automático, API, custos nem exposição de números no diretório. A autorização é revogável nas preferências do Portal. O workflow de configuração de secrets não ativa a integração.

The portal is designed to use the official Meta WhatsApp Business Cloud API for one-to-one notifications.

## Supported flows

- Published worship schedule → individual participant notification.
- Participant confirms or declines through template quick-reply buttons.
- Substitution request → eligible backups are notified automatically.
- First backup who accepts replaces the unavailable member automatically.
- Meta webhook updates message state: sent, delivered, read or failed.
- Failed messages can be retried from the Communication page.
- The existing worship WhatsApp group remains a manual share action. Meta now offers a separate Groups API for eligible accounts and API-created groups, but it does not turn the current normal ministry group into a general automation target.

## Required server secrets

Configure these only as Cloudflare secrets/variables. Never commit real values.

- `SUPABASE_SERVICE_ROLE_KEY`
- `WHATSAPP_GRAPH_VERSION`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
- `WHATSAPP_APP_SECRET`
- `WHATSAPP_TEMPLATE_LANGUAGE` (default intended value: `pt_PT`)
- `WHATSAPP_TEMPLATE_SCHEDULE_PUBLISHED`
- `WHATSAPP_TEMPLATE_SUBSTITUTION_REQUEST`

The public webhook URL is:

`https://reviver-platform.iltieresilvas.workers.dev/api/integrations/whatsapp/webhook`

## Template 1 — published schedule

The template configured in `WHATSAPP_TEMPLATE_SCHEDULE_PUBLISHED` must contain five body variables in this order:

1. member display name
2. worship schedule title
3. schedule date/time
4. member role
5. portal URL

It must also expose two quick-reply buttons:

- index 0: Confirmar
- index 1: Não posso

The portal sends dynamic payloads for those buttons and maps the replies back to the assignment.

## Template 2 — substitution request

The template configured in `WHATSAPP_TEMPLATE_SUBSTITUTION_REQUEST` must contain five body variables in this order:

1. backup member display name
2. worship schedule title
3. schedule date/time
4. role/instrument to cover
5. substitutions portal URL

It must expose two quick-reply buttons:

- index 0: Posso substituir
- index 1: Não posso

The first accepted backup is applied automatically to the schedule. Other pending offers expire.

## Webhook subscriptions

Configure the WhatsApp Business Account webhook to deliver message/status events to the URL above.

The route validates:

- Meta verification token during webhook setup.
- `X-Hub-Signature-256` HMAC signature on POST callbacks.
- sender phone against the member profile before accepting assignment/substitution actions.

## Activation sequence

1. Create/verify the Meta Business app and WhatsApp Business Account.
2. Add the production phone number.
3. Create the two templates above and wait for approval.
4. Add all secrets to Cloudflare.
5. Configure the webhook URL + verify token in Meta.
6. Subscribe to WhatsApp message events.
7. Run a test with a test member who explicitly opted into WhatsApp notifications.
8. Confirm the portal records sent → delivered → read and processes quick replies.


## Group note (2026)

Meta offers an official Groups API for eligible WhatsApp Business Platform accounts. It is a separate product with eligibility and group-size constraints. Reviver therefore keeps the existing Louvor group as a manual share target by default. If the church later qualifies and wants an API-created small group, that can be added as a separate integration.


## Safe secret activation

The repository includes a manual GitHub Actions workflow named **Configure WhatsApp Worker Secrets**.

Activation flow:

1. Add the required values as GitHub Actions repository secrets.
2. Open Actions → Configure WhatsApp Worker Secrets.
3. Run the workflow manually.
4. The workflow validates that required names are present, sends values to Cloudflare through `wrangler secret put`, never prints secret values, and checks `/api/health` until WhatsApp reports `ready`.

Do not commit Meta tokens, app secrets, verify tokens, or the Supabase service-role key to source control.


## Recommended Meta templates

### `reviver_escala_publicada`

Suggested category: Utility.

Body:

```
Olá {{1}}. Você está escalado(a) para {{2}} em {{3}}.
Função: {{4}}.
Consulte os detalhes e confirme a presença: {{5}}
```

Quick-reply buttons:

1. **Confirmar**
2. **Não posso**

Set `WHATSAPP_TEMPLATE_SCHEDULE_PUBLISHED=reviver_escala_publicada`.

### `reviver_pedido_substituicao`

Suggested category: Utility.

Body:

```
Olá {{1}}. Precisamos de substituição para {{2}} em {{3}}.
Função/instrumento: {{4}}.
Veja o pedido: {{5}}
```

Quick-reply buttons:

1. **Posso substituir**
2. **Não posso**

Set `WHATSAPP_TEMPLATE_SUBSTITUTION_REQUEST=reviver_pedido_substituicao`.

Template wording may be adjusted during Meta review, but keep the five variables and two quick-reply button positions in the same order expected by the portal.
