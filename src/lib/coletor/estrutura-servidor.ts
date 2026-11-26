// Ligações reais do alerta de estrutura: fotografia em board_estrutura (service role) e push só para o mantenedor.
import "server-only";
import { getConfig } from "../config";
import { enviarPush } from "../push/enviar";
import { montarPayload } from "../push/payload";
import { clienteServico } from "../supabase/servico";
import type { DepsEstrutura, Estrutura } from "./estrutura";

const TABELA = "board_estrutura";

export function depsEstruturaReais(): DepsEstrutura {
  const cfg = getConfig();
  return {
    async ler(boardId) {
      const { data, error } = await clienteServico().from(TABELA).select("snapshot").eq("board_id", boardId).maybeSingle();
      if (error) throw new Error(`board_estrutura: não foi possível ler (${error.message})`);
      return (data?.snapshot as Estrutura | undefined) ?? null;
    },
    async salvar(boardId, e) {
      const { error } = await clienteServico().from(TABELA).upsert({ board_id: boardId, snapshot: e, atualizado_em: new Date().toISOString() }, { onConflict: "board_id" });
      if (error) throw new Error(`board_estrutura: não foi possível gravar (${error.message})`);
    },
    async avisar(titulo, corpo) {
      // só o mantenedor; nomes de grupos/colunas/rótulos nunca carregam valores
      const r = await enviarPush(cfg.mantenedor, montarPayload({ titulo, corpo, tag: "estrutura", url: "/" }));
      console.log(`[estrutura] push ao mantenedor: enviados=${r.enviados} falhas=${r.falhas}`);
    },
    log: (l) => console.log(l),
  };
}
