# Referência LouveApp para o Portal Reviver v.4

Em 7 de dezembro de 2026, o link da escala específica redirecionou para o login. Foram consultados o carrossel público de entrada com sete ecrãs e as dez demonstrações oficiais, com 24 posições de pré-visualização. As demonstrações ilustram funcionalidades. Os menus autenticados, os dados da escala e o código interno do LouveApp ficaram fora da inspeção. As alterações foram escritas no código do Portal Reviver, com a sua identidade visual e as suas regras de acesso.

## Demonstrações e aplicação no portal

| Ecrã demonstrado | O que aparece | Percurso da Reviver |
|---|---|---|
| Escalas | Lista de cultos, vista de participantes e músicas por culto | Gestão em `/worship` e configuração em cinco etapas. Próximos cultos pesquisados por data antes do limite da lista. |
| Confirmação | Respostas da equipa na escala | Contagens na gestão e estado por atribuição em Participantes. O Meu Louvor mostra a resposta da própria pessoa em cada função. |
| Indisponibilidades | Registo, consulta e apoio à substituição | Sinal de conflito na data do culto, sem apresentar o motivo neste ecrã. Pedidos e ofertas existentes em `/worship/substitutions`. |
| Comunicação | Área para mensagens da equipa | `/worship/share` apresenta presença e entrega WhatsApp como estados distintos. O resumo com link para o portal pode ser copiado ou partilhado pelo botão de grupo depois da publicação. |
| Repertório | Lista, pastas e ficha da música | Catálogo em `/worship/repertoire`. Na escala do integrante, cada música mostra o tom de referência, o tom do culto e os links disponíveis para letra, cifra, vídeo e áudio. |
| Geração automática | Configuração e sugestões de escala | Reutilizar os grupos A/B/C/D, o rodízio dos instrumentistas e as sugestões de repertório da Reviver. |
| Recorrência | Formulário de repetição e calendário da série | A rotação mensal da Reviver já gera cultos a partir de horários configurados. |
| Partilha | Formatos de imagem e prévia da escala | Imagem e texto disponíveis na comunicação da escala. |
| Departamentos e funções | Configuração de funções | `/worship/team` concentra grupos, funções por pessoa e backups por função. |
| Relatórios | Resumo, presenças, funções e músicas | Reutilizar `/worship/reports` e os relatórios existentes. |

A página oficial descreve ainda integrações com WhatsApp, Google Agenda, Holyrics e parceiros. A descrição pública não confirma o estado de configuração dessas integrações na Reviver. Nesta etapa usa-se o calendário individual em ficheiro e os percursos de comunicação já existentes.

[Explorar as demonstrações oficiais do LouveApp](https://louveapp.com/home#inicio)

## Homologação a complementar

| Perfil | Verificação em ambiente de teste |
|---|---|
| Liderança | Abrir Participantes de uma escala publicada com uma confirmação, uma recusa, uma resposta pendente e uma indisponibilidade que abranja a data local. Conferir os quatro sinais e a contagem na lista de cultos. |
| Integrante | Abrir um culto publicado com duas funções, confirmar apenas uma e verificar a atualização por função. Adicionar um culto futuro numa agenda com mais de 50 registos antigos. |
| Integrante | Abrir os materiais de uma música com tom próprio do culto. Verificar os links disponíveis e a omissão dos que estiverem em branco. |
| Liderança | Abrir Comunicação antes e depois de publicar. Confirmar que os controlos de partilha para o grupo aparecem após publicar e que a presença é independente da entrega da mensagem. Usar ambiente sem envios reais. |

O roteiro por perfil e a auditoria anterior estão em [worship-louveapp-qa-2026-12-03.md](./worship-louveapp-qa-2026-12-03.md).
