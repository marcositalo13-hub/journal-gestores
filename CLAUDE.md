@AGENTS.md

# A Pauta — regras do projeto

Estas regras valem para todo trabalho neste repositório. O porquê de cada uma está em docs/decisoes-tecnicas.md (DT-NN). Escreva sempre fora do bloco BEGIN/END do AGENTS.md: ele é regravado pelo Next.

## Entrega
1. Um assunto por ramo. Nunca enviar ao main, nunca fazer merge: só o dono junta. (DT-07)
2. Ao terminar, mostrar a saída de `git rev-parse HEAD` e `git diff --numstat origin/main...HEAD`. Resumo sem essa saída não vale como prova.
3. Até existir o banco de desenvolvimento (ETAPA 1.2), não rodar testes, `next dev`, build local nem scripts que acessem o banco: o .env.local aponta para produção. (DT-08)

## Dados da monday
4. Grupos, colunas, rótulos e status são lidos, gravados e comparados pelo ID, nunca pelo texto. (DT-02)
5. Não usar colunas de rollup (espelho) em quadro multinível. (DT-03)

## Segurança
6. SUPABASE_SERVICE_ROLE_KEY e o token da monday só no servidor. Nenhuma configuração secreta chega ao navegador; um teste de regressão garante isso. (DT-04)
7. Segredos nunca em arquivo versionado.
8. Notificações nunca levam valores. (DT-05)
9. Quem pode ver e agir sobre pagamentos é decidido no servidor, por uma função única chamada antes de toda leitura e de toda ação. O RLS protege só as tabelas do banco. Ainda não construído (ETAPA 1.5). (DT-06)
10. Toda tabela e toda rota nova nasce com matriz de acesso e teste que prova cada bloqueio.

## Horários
11. Os crons do vercel.json estão em UTC. Brasília = UTC menos 3 horas. (DT-09)
