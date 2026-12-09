-- Horários automáticos do app disparados pelo próprio Supabase (pg_cron + pg_net), no lugar dos crons do vercel.json.
-- Motivo: o plano grátis da Vercel só aceita cron uma vez por dia e recusa a publicação com crons mais frequentes.
-- Idempotente: pode ser executado mais de uma vez (cron.schedule com o mesmo nome substitui o agendamento).
--
-- Horários em UTC, iguais aos que estavam no vercel.json (Brasília = UTC menos 3):
--   /api/cron/coletar    0 9-23 * * *      de hora em hora, das 06h às 20h
--   /api/cron/notificar  */5 10-23 * * *   a cada 5 minutos, das 07h às 20h55
--   /api/cron/resumo     0 10 * * *        às 07h
--
-- Segredos NÃO ficam neste arquivo. Os trabalhos leem dois segredos do Vault, gravados à parte pelo SQL Editor:
--   a_pauta_url   endereço do app, sem barra no fim (ex.: https://a-pauta.vercel.app)
--   cron_secret   o mesmo valor de CRON_SECRET da Vercel
-- Enquanto a_pauta_url não existir, cada disparo falha sem chamar nada: é a chave que liga os horários.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;

-- Chama uma rota /api/cron/... do app com o CRON_SECRET. Só o agendador (dono do banco) executa.
create or replace function public.disparar_cron(rota text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  base text;
  segredo text;
begin
  select decrypted_secret into base from vault.decrypted_secrets where name = 'a_pauta_url';
  select decrypted_secret into segredo from vault.decrypted_secrets where name = 'cron_secret';
  if base is null or segredo is null then
    raise exception 'agendador desligado: falta a_pauta_url ou cron_secret no Vault';
  end if;
  return net.http_get(
    url := base || rota,
    headers := jsonb_build_object('Authorization', 'Bearer ' || segredo),
    timeout_milliseconds := 300000
  );
end;
$$;

revoke all on function public.disparar_cron(text) from public, anon, authenticated;

select cron.schedule('a-pauta-coletar',   '0 9-23 * * *',    $$select public.disparar_cron('/api/cron/coletar')$$);
select cron.schedule('a-pauta-notificar', '*/5 10-23 * * *', $$select public.disparar_cron('/api/cron/notificar')$$);
select cron.schedule('a-pauta-resumo',    '0 10 * * *',      $$select public.disparar_cron('/api/cron/resumo')$$);
