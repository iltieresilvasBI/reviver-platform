# Louvor — relatório de execução e roteiro de homologação (2026-12-03)

## Base e limites
Partiu-se do backlog `Portal_Reviver_Alteracoes_Louvor.md`, criado a partir de 33 ecrãs do LouveApp. Não copiar aparência, textos, dados pessoais ou regras de rodízio do LouveApp. Preservar a identidade Reviver, os grupos A/B/C/D e os acessos existentes.

**Estado:** implementação isolada em branch / PR. Não executar migrações na produção nem ativar envios WhatsApp. A CI verifica código, rotas e contratos. A validação ponta a ponta autenticada depende de contas de teste; nunca interpretar CI como um clique funcional real.

## Fluxo simplificado implementado
1. Líder: Detalhes → Participantes (vocais + banda) → Músicas → Roteiro → Revisão.
2. Rascunho é criado sem avisos. Aprovar e Publicar são decisões distintas. O passo Revisão impede publicar pela interface sem participantes e músicas; a operação RPC de publicação precisa ser igualmente validada com credenciais de teste.
3. Integrante: vê escalas publicadas em que participa, identifica função, hora de chegada, ensaio, repertório e tom de referência vs tom do culto.
4. Substituição: o ecrã e a action rejeitam escalas não publicadas, concluídas, canceladas ou passadas. Um integrante só pode pedir troca da sua atribuição.
5. Calendário: `/worship/calendar?schedule=<id>` descarrega .ics apenas para escala publicada atribuída à sessão, sem sincronização posterior; não expor escalas de outros integrantes.
6. Webhook WhatsApp: ignora hash de evento já processado e atualiza o registo de processamento. Os procedimentos de sistema existentes foram auditados na BD e não estão executáveis pelos papéis anon/authenticated (apenas service_role).

## Roteiro de teste com dados fictícios — não executado na produção
**Preparação (ambiente de teste ou staging isolado):**
- Culto fictício “Teste Reviver QA”, futuro, grupo vocal A, três músicas e respetivos tons.
- Utilizadores de teste: líder L, cantor C, instrumentista I, backup B, integrante externo E.
- Garantir I indisponível e B disponível; criar funções existentes e um ensaio associado.
- Iniciar com WhatsApp desativado / sem token de envio.
- Registar URL do ambiente, commit de código, data, perfil e resultados reais.

| ID | Perfil | Ação | Resultado esperado |
|---|---|---|---|
| QA-01 | L | Criar escala sem publicar | Rascunho; não há envio nem exposição no Meu Louvor |
| QA-02 | L | Definir grupo A, instrumentistas e 3 músicas | Grava uma só escala e apresenta funções/tom |
| QA-03 | L | Abrir roteiro e regressar à revisão | Sem duplicação nem perda dos participantes |
| QA-04 | L | Publicar escala | Integrantes passam a ver a escala; não há envio Meta automático |
| QA-05 | C | Confirmar presença | Resposta visível ao próprio e ao líder |
| QA-06 | I | Indicar indisponibilidade e pedir troca | Um pedido aberto; não permite duplicar |
| QA-07 | B | Aceitar substituição | Uma só substituição; B entra, I sai, respostas anteriores não ficam atribuídas a B |
| QA-08 | B | Clicar outra vez na aceitação | Rejeição segura de oferta encerrada; sem segunda alteração |
| QA-09 | E | Tentar editar escala, aceitar oferta de B, obter calendário de C | Negado por permissões / 403, sem dados privados |
| QA-10 | C | Adicionar ao calendário | .ics contém apenas culto de C e ensaio vinculado; importação não sincroniza alterações |
| QA-11 | L | Ver rodízio de A/B/C/D e instrumentistas | Sem ocupação dupla; indisponíveis sinalizados; não inventar regra de rodízio |
| QA-12 | Serviço | Repetir mesmo webhook válido em staging | Uma ação lógica; segundo evento não duplica confirmação/troca |
| QA-13 | Serviço | Assinatura webhook inválida | 401, sem efeito nos dados |
| QA-14 | L | WhatsApp sem configuração e opt-in | Botões desativados; zero envios reais |
| QA-15 | C | Usar link do calendário de outra pessoa | 403; nenhum evento de outra conta |

## Experiência simplificada de equipa e consulta (2026-12-03)

- Gestão: `/worship` mostra os cultos; `/worship/team` permite adicionar contas existentes, atribuir grupos A/B/C/D, marcar funções com checkboxes e configurar backups por integrante/função/prioridade. A liderança pode abrir `/worship?view=mine` para pré-visualizar a área de integrante sem poderes de edição nessa vista.
- Integrante: `/worship` abre o Meu Louvor com escalas publicadas, resposta de presença, trocas e repertório. Indisponibilidades futuras ficam dentro de painel opcional, sem feed redundante de avisos e ensaios.
- As ações de equipa verificam o papel de líder/admin no servidor; só admin pode conceder papel de gestor na criação. Backup precisa de dois integrantes ativos e da mesma função; não pode ser a própria pessoa e não pode repetir a prioridade da mesma função.
- Adicionar integrante continua a exigir uma conta pré-existente no Portal Reviver. Grupos são os quatro códigos A/B/C/D já previstos, não uma nova tabela de equipas.
- Não enviar WhatsApp para testar estas ações.

Casos de homologação adicionais:
| ID | Perfil | Ação | Resultado esperado |
|---|---|---|---|
| QA-16 | Líder | Criar integrante existente, atribuir grupo B e backing vocal | Uma ficha de equipa atualizada, sem campos técnicos separados por vírgula |
| QA-17 | Líder | Atribuir dois backups de backing vocal com prioridades 1 e 2 | Exibir ambos na ficha, sem duplicação |
| QA-18 | Líder | Tentar backup de teclado a integrante sem teclado | Opção não exibida e ação de servidor recusada |
| QA-19 | Líder | Tentar repetir a prioridade 1 na mesma função com outro backup | Erro claro sem criar prioridade duplicada |
| QA-20 | Integrante | Abrir `/worship/team`, `/worship`, trocas e repertório | Gestão bloqueada; consultas e pedidos autorizados |
| QA-21 | Líder | Usar “Ver como integrante” e regressar à gestão | Apenas informação do próprio integrante nesta vista; retorno disponível |

## Evidência já disponível
- Auditoria read-only no Supabase **Reviver Platform**: 24 tabelas `worship_*` identificadas, com políticas RLS visíveis.
- Políticas das respostas restringem leitura a líder/admin ou ao próprio integrante. Operações de escrita de escalas estão limitadas a líder/admin.
- As duas funções do webhook `respond_worship_assignment_system` e `resolve_worship_substitution_offer_system` têm `EXECUTE` = false para `anon` e `authenticated`, true para `service_role`.
- Não foram criados utilizadores, cultos, pedidos nem mensagens no banco de dados durante esta auditoria.

## Acompanhamento
**P0 (parcial):** auditoria estática, das rotas e das permissões concluída; QA-01 a QA-15 exigem testes reais com contas fictícias antes de homologar.

**P1 (parcial):** separação de revisão/publicação, calendário individual, indicação distinta de tons e bloqueio de rascunhos em fluxo de integrante. O panorama avançado datas × funções e os sinais de vagas devem ser desenhados após validar a escala real A/B/C/D.

**P2 (parcial):** exportação .ics disponível; Google Calendar integrado por API, sincronização de eventos, central de avisos e homologação de templates Meta continuam fora do PR. Nenhum chat, aniversário ou relatório adicional foi criado.
