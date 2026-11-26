// Estrutura de um quadro (grupos, colunas e rótulos) e o que mudou entre duas leituras. Puro: o armazenamento
// (Supabase, tabela board_estrutura) e o aviso (push só para o mantenedor) entram por `deps`.
import { parseRotulosDaColuna } from "../rotulos";

export interface Estrutura {
  grupos: { id: string; titulo: string }[];
  colunas: { id: string; titulo: string; tipo: string }[];
  /** rótulos das colunas status/dropdown, por id da coluna */
  rotulos: Record<string, { id: number; rotulo: string }[]>;
}

/** Fotografia da estrutura a partir da resposta da API (ordem estável: grupos e colunas como vieram, rótulos por id). */
export function estruturaDoQuadro(quadro: {
  groups: { id: string; title: string }[];
  columns: { id: string; title: string; type: string; settings_str?: string | null }[];
}): Estrutura {
  const rotulos: Estrutura["rotulos"] = {};
  for (const c of quadro.columns) {
    if (c.type !== "status" && c.type !== "dropdown") continue;
    rotulos[c.id] = (parseRotulosDaColuna(c.type, c.settings_str) ?? [])
      .filter((r) => r.nome.trim() !== "")
      .map((r) => ({ id: r.id, rotulo: r.nome.trim() }))
      .sort((a, b) => a.id - b.id);
  }
  return {
    grupos: quadro.groups.map((g) => ({ id: g.id, titulo: g.title.trim() })),
    colunas: quadro.columns.map((c) => ({ id: c.id, titulo: c.title.trim(), tipo: c.type })),
    rotulos,
  };
}

/** Diferenças legíveis ("+ grupo X", "− coluna Y", "grupo A → B", "+ rótulo Tipo: Aditivo"), comparando por id. */
export function diferencasEstrutura(antes: Estrutura, depois: Estrutura): string[] {
  const out: string[] = [];
  const por = <T extends { id: string | number }>(l: T[]) => new Map(l.map((x) => [String(x.id), x]));

  const ga = por(antes.grupos);
  const gd = por(depois.grupos);
  for (const g of depois.grupos) {
    const a = ga.get(g.id);
    if (!a) out.push(`+ grupo ${g.titulo}`);
    else if (a.titulo !== g.titulo) out.push(`grupo ${a.titulo} → ${g.titulo}`);
  }
  for (const g of antes.grupos) if (!gd.has(g.id)) out.push(`− grupo ${g.titulo}`);

  const ca = por(antes.colunas);
  const cd = por(depois.colunas);
  for (const c of depois.colunas) {
    const a = ca.get(c.id);
    if (!a) out.push(`+ coluna ${c.titulo}`);
    else if (a.titulo !== c.titulo) out.push(`coluna ${a.titulo} → ${c.titulo}`);
    else if (a.tipo !== c.tipo) out.push(`coluna ${c.titulo}: tipo ${a.tipo} → ${c.tipo}`);
  }
  for (const c of antes.colunas) if (!cd.has(c.id)) out.push(`− coluna ${c.titulo}`);

  for (const c of depois.colunas) {
    if (!ca.has(c.id)) continue; // coluna nova: os rótulos dela não são novidade à parte
    const ra = por(antes.rotulos[c.id] ?? []);
    const rd = por(depois.rotulos[c.id] ?? []);
    for (const r of depois.rotulos[c.id] ?? []) {
      const a = ra.get(String(r.id));
      if (!a) out.push(`+ rótulo ${c.titulo}: ${r.rotulo}`);
      else if (a.rotulo !== r.rotulo) out.push(`rótulo ${c.titulo}: ${a.rotulo} → ${r.rotulo}`);
    }
    for (const r of antes.rotulos[c.id] ?? []) if (!rd.has(String(r.id))) out.push(`− rótulo ${c.titulo}: ${r.rotulo}`);
  }
  return out;
}

/** Push do alerta: "Mudança no quadro Pagamentos" / "+ grupo X · + rótulo Tipo: Aditivo e mais 2". */
export function textoAlertaEstrutura(nomeQuadro: string, difs: string[], max = 3): { titulo: string; corpo: string } {
  const resto = difs.length - max;
  return { titulo: `Mudança no quadro ${nomeQuadro}`, corpo: difs.slice(0, max).join(" · ") + (resto > 0 ? ` e mais ${resto}` : "") };
}

export interface DepsEstrutura {
  ler(boardId: string): Promise<Estrutura | null>;
  salvar(boardId: string, e: Estrutura): Promise<void>;
  avisar(titulo: string, corpo: string): Promise<void>;
  log(linha: string): void;
}

/**
 * Compara cada quadro lido com a última fotografia. Primeira vez: só guarda (sem alerta). Mudou: avisa o mantenedor e
 * guarda a nova. Igual: nada. Falha num quadro não impede os outros nem a coleta.
 */
export async function verificarEstruturas(quadros: { id: string; nome: string; estrutura?: Estrutura }[], deps: DepsEstrutura): Promise<{ boardId: string; diferencas: string[] }[]> {
  const out: { boardId: string; diferencas: string[] }[] = [];
  for (const q of quadros) {
    if (!q.estrutura) continue; // quadro não encontrado: o aviso já sai no coletor
    try {
      const antes = await deps.ler(q.id);
      if (!antes) {
        await deps.salvar(q.id, q.estrutura);
        deps.log(`[estrutura] ${q.nome}: primeira fotografia salva`);
        continue;
      }
      const difs = diferencasEstrutura(antes, q.estrutura);
      if (!difs.length) continue;
      const { titulo, corpo } = textoAlertaEstrutura(q.nome, difs);
      await deps.avisar(titulo, corpo);
      await deps.salvar(q.id, q.estrutura);
      deps.log(`[estrutura] ${q.nome}: ${difs.join(" · ")}`);
      out.push({ boardId: q.id, diferencas: difs });
    } catch (e) {
      deps.log(`[estrutura] ${q.nome}: falhou (${e instanceof Error ? e.message : "erro desconhecido"})`);
    }
  }
  return out;
}
