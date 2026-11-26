-- Fotografia da estrutura de cada quadro do monday (grupos, colunas e rótulos), para avisar o mantenedor quando
-- alguém muda o quadro sem avisar. Idempotente: pode ser executado mais de uma vez (SQL Editor do Supabase).
--
-- Só o servidor (service role, que ignora RLS) lê e grava. RLS ligada SEM nenhuma policy:
-- usuários autenticados e anônimos não enxergam nem alteram nada.

create table if not exists public.board_estrutura (
  board_id      text primary key,
  -- { grupos: [{id, titulo}], colunas: [{id, titulo, tipo}], rotulos: { <id da coluna>: [{id, rotulo}] } }
  snapshot      jsonb not null,
  atualizado_em timestamptz not null default now()
);

alter table public.board_estrutura enable row level security;
-- (sem policies de propósito)
