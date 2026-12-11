-- Correção do agendador (migração 20261209214840_agendador_crons), pedida pela revisão independente de 11/12/2026.
-- Trava o endereço: disparar_cron só envia o CRON_SECRET para https://a-pauta-nine.vercel.app.
-- Qualquer outro valor em a_pauta_url (outro endereço, http://, barra no fim) faz o disparo falhar sem chamar nada.
-- O exemplo "https://a-pauta.vercel.app" no comentário da migração anterior está errado: esse endereço é de terceiros.
-- Idempotente: pode ser executada mais de uma vez.
-- Reversão: reaplicar a definição da função na migração 20261209214840_agendador_crons.

create or replace function public.disparar_cron(rota text)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  endereco constant text := 'https://a-pauta-nine.vercel.app';
  base text;
  segredo text;
  limite int;
begin
  limite := case rota
    when '/api/cron/coletar' then 300000   -- maxDuration 300 s na rota
    when '/api/cron/notificar' then 60000  -- maxDuration 60 s
    when '/api/cron/resumo' then 60000     -- maxDuration 60 s
  end;
  if limite is null then
    raise exception 'rota não permitida: %', rota;
  end if;
  select decrypted_secret into base from vault.decrypted_secrets where name = 'a_pauta_url';
  select decrypted_secret into segredo from vault.decrypted_secrets where name = 'cron_secret';
  if base is null or segredo is null then
    raise exception 'agendador desligado: falta a_pauta_url ou cron_secret no Vault';
  end if;
  if base is distinct from endereco then
    raise exception 'agendador recusado: a_pauta_url diferente do endereço permitido';
  end if;
  return net.http_get(
    url := endereco || rota,
    headers := jsonb_build_object('Authorization', 'Bearer ' || segredo),
    timeout_milliseconds := limite
  );
end;
$$;

revoke all on function public.disparar_cron(text) from public, anon, authenticated, service_role;
