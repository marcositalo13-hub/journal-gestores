# A Pauta — Decisões técnicas

Cada decisão diz o quê, por quê, desde quando e em que situação está. Os números DT-NN nunca são reaproveitados. As regras ativas estão no CLAUDE.md.

## DT-01 — A monday é a fonte dos dados
O quê: os gestores alimentam os quadros da monday (Atividades 18438464813; Pagamentos 18434047675). O app lê e grava o mínimo.
Por quê: os gestores já trabalham na monday; o app não cria um segundo lugar de cadastro.
Situação: construído.

## DT-02 — Identificar pelo ID, nunca pelo texto
O quê: grupos, colunas, rótulos e status são normalizados e gravados pelo ID.
Por quê: rótulos da monday mudam de nome; comparar pelo texto quebra em silêncio.
Situação: regra ativa.

## DT-03 — Sem rollup em quadro multinível
O quê: não usar colunas de rollup em quadro com subitens em vários níveis.
Por quê: o rollup sobrescreve o valor do item pai.
Situação: regra ativa.

## DT-04 — Configuração secreta só no servidor
O quê: chaves (Supabase service role, token da monday, VAPID privada) ficam no servidor; teste de regressão impede vazamento para o navegador.
Por quê: qualquer valor enviado ao navegador pode ser lido por quem abre o app.
Situação: regra ativa.

## DT-05 — Notificações sem valores
O quê: nenhuma notificação leva valor em reais.
Por quê: a notificação aparece na tela de bloqueio, visível a quem estiver perto do aparelho.
Situação: regra ativa. Em aberto: o aviso de "Autorizado fora do app" leva o nome do item; conferir se ele vira notificação.

## DT-06 — Permissão de pagamentos no servidor
O quê: uma função única no servidor decide quem vê e quem age sobre pagamentos, chamada antes de cada leitura e de cada ação. O RLS cobre só as tabelas do banco.
Por quê: os pagamentos vêm da monday pelo servidor, com um token que abre tudo; o RLS não alcança esses dados. Filtro de rotas sozinho não basta (falha CVE-2025-29927, de 2025, permitiu pulá-lo).
Situação: decidido em 02/12/2026; não construído (ETAPA 1.5).

## DT-07 — Entrega por ramo, junção pelo dono
O quê: um assunto por ramo; validação na prévia da Vercel; só o dono junta, com "Create a merge commit".
Por quê: até 11ce30b todo comando ia direto ao main, sem revisão.
Situação: decidido em 02/12/2026.

## DT-08 — Sem execução local contra produção
O quê: até existir o banco de desenvolvimento, não rodar testes, next dev, build local nem scripts que acessem o banco.
Por quê: há um único banco, e o .env.local aponta para ele; ainda não se sabe quais testes tocam o banco.
Situação: provisória; cai com a ETAPA 1.2.

## DT-09 — Crons em UTC
O quê: horários do vercel.json, em UTC, e o equivalente em Brasília (UTC menos 3):
- /api/cron/coletar: 0 9-23 * * * — de hora em hora, das 06h às 20h.
- /api/cron/notificar: */5 10-23 * * * — a cada 5 minutos, das 07h às 20h55.
- /api/cron/resumo: 0 10 * * * — às 07h.
Por quê: a Vercel executa crons em UTC.
Situação: construído. Entre 20h e 06h o coletor não roda.

## DT-10 — Detecção de "Autorizado fora do app"
O quê: o coletor (src/lib/coletor) marca o item que está no status de concluído sem a coluna "Autorizado por" e gera o aviso autorizado_sem_registro (src/lib/coletor/ler.ts). A tela mostra "Autorizado fora do app" e a data, se houver (src/lib/textos-pagamento.ts).
Por quê: autorizações feitas direto na monday não passam pelo app e não gravam "Autorizado por".
Situação: construído. Decidido em 02/12/2026 registrar quem autorizou, como dado neutro de auditoria; não construído.
