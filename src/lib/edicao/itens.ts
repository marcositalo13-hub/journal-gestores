// Transforma a leitura dos quadros (ler.ts) em itens prontos para montar a edição.
// Puro: sem rede. Nunca expõe URLs do monday.
import { parseGrupoMes } from "../calendario";
import { ehTipoAssinatura, getConfig, gestorDaArea, type JornalConfig, type TipoQuadro } from "../config";
import { parseFrequencia } from "../recorrencia";
import { mesmoRotulo } from "../rotulos";
import { areaDaColuna, ehRegraSemData, type ItemNormalizado, type QuadroLido } from "../coletor/ler";
import { motivoAprovacao } from "./pagamentos";
import type { MotivoSemPrazo } from "../sem-prazo";

/** "Atividade" | "Entrega" | "Pagamento" ou, para documentos de assinatura, o próprio rótulo do Tipo no monday ("Contrato", "Distrato"...) */
export type TipoItem = string;
export type Categoria = "aberto" | "concluido" | "travado" | "cancelado";

export interface ItemJornal {
  id: string;
  nome: string;
  quadroId: string;
  tipoQuadro: TipoQuadro;
  dono: string;
  tipo: TipoItem;
  /** YYYY-MM-DD, como está no monday (ou herdada dos subitens: veja dataHerdada) */
  data: string;
  /** true quando o item pai estava sem data e usamos a mais recente entre os subitens */
  dataHerdada?: true;
  /** rótulo cru do status */
  status: string | null;
  categoria: Categoria;
  valor?: number;
  /** só pagamentos: por que o diretor aprova ("Acima de R$ 100 mil" | "Área subordinada"); ausente se o item não tem valor */
  motivoAprovacao?: string;
  /** só pagamentos: nome do leitor que autorizou (coluna "Autorizado por") */
  autorizadoPor?: string;
  /** só pagamentos: YYYY-MM-DD (coluna "Autorizado em") */
  autorizadoEm?: string;
  observacao?: string;
  /**
   * Só atividades: última atualização (ISO) = quando o Status mudou pela última vez (changed_at da coluna Status) ou,
   * se a API não informou, o updated_at do item. Base do sinal "sem atualização".
   */
  atualizadoEm?: string;
  recorrencia?: string;
  chave?: string;
  etapas?: { total: number; concluidas: number };
  updatedAt: string;
}

/** Item sem nenhuma data (nem nos subitens): nunca some, aparece em semPrazo. */
export type ItemSemPrazo = Omit<ItemJornal, "data" | "dataHerdada"> & {
  data: null;
  /** "sem_prazo": item comum sem data; "regra_sem_data": atividade recorrente sem prazo (a recorrência não avança) */
  motivo: MotivoSemPrazo;
};

/** Qualquer item que pode aparecer na edição. */
export type ItemEdicao = ItemJornal | ItemSemPrazo;

export interface ItensJornal {
  itens: ItemJornal[];
  semPrazo: ItemSemPrazo[];
}

const TIPOS_ITEM: TipoItem[] = ["Atividade", "Entrega", "Pagamento"];

export function categoriaDoStatus(status: string | null, tipo: TipoQuadro, cfg: JornalConfig = getConfig()): Categoria {
  const t = cfg.tipos_de_quadro[tipo];
  const s = (status ?? "").trim();
  if (mesmoRotulo(s, t.status_concluido)) return "concluido";
  if (t.status_travado && mesmoRotulo(s, t.status_travado)) return "travado";
  if (mesmoRotulo(s, t.status_cancelado)) return "cancelado";
  return "aberto"; // Aguardando autorização / Não iniciado / Em andamento / sem status (vazio nunca some: o coletor avisa "status_vazio")
}

function tipoDoItem(it: ItemNormalizado, tipoQuadro: TipoQuadro, cfg: JornalConfig): TipoItem {
  if (tipoQuadro === "pagamentos") return "Pagamento";
  const rotulo = it.valores["Tipo"]?.label?.trim();
  if (rotulo && ehTipoAssinatura(rotulo, cfg)) return rotulo; // mantém o rótulo do próprio item (o kicker diz "Distrato", não "Contrato")
  return TIPOS_ITEM.find((t) => mesmoRotulo(t, rotulo)) ?? "Atividade";
}

/** Dono de um item sem área identificável em quadro por_area. */
export const SEM_AREA = "Sem área";

/**
 * O item entra na edição?
 * por_mes: ocorrências em grupos de mês e avulsos ("Não recorrente") ainda no Cadastro.
 * por_area: tudo, em qualquer grupo: os de área, grupos novos criados no monday (dono pela coluna Área) e finalizadas.
 * lista (Pagamentos): todos os grupos (o histórico de autorizados inclui os já finalizados).
 */
function entra(it: ItemNormalizado, cfg: JornalConfig): boolean {
  if (it.lista) return true;
  if (it.porArea) return true; // todo grupo de entrada (inclusive os novos, fora do config) e o de finalizadas
  if (it.noCadastro) return parseFrequencia(it.recorrencia) === "nao_recorrente"; // regras recorrentes já têm ocorrências
  return parseGrupoMes(it.grupo.titulo, cfg) !== null;
}

/**
 * Quem responde. por_area: o gestor da coluna Área; vazia, o da área do grupo; senão "Sem área".
 * Pagamentos: o próprio diretor (aprova os pagamentos; nunca é um gestor e não entra nas contagens deles).
 */
export function donoDoItem(it: ItemNormalizado, q: Pick<QuadroLido, "tipo" | "dono">, cfg: JornalConfig = getConfig()): string {
  if (it.porArea) return gestorDaArea(areaDaColuna(it, cfg), cfg) ?? gestorDaArea(it.porArea.areaGrupo, cfg) ?? SEM_AREA;
  return q.tipo === "pagamentos" ? cfg.diretor : q.dono;
}

const txt = (v: string | null | undefined) => (v && v.trim() ? v.trim() : undefined);

/** Data do item; se estiver vazia, a mais recente entre os subitens não cancelados. */
function dataDoItem(it: ItemNormalizado): { data: string | null; herdada: boolean } {
  if (it.data) return { data: it.data, herdada: false };
  const ultima = [...it.datasSubitens].sort().at(-1);
  return ultima ? { data: ultima, herdada: true } : { data: null, herdada: false };
}

export function montarItensJornal(quadros: QuadroLido[], cfg: JornalConfig = getConfig()): ItensJornal {
  const itens: ItemJornal[] = [];
  const semPrazo: ItemSemPrazo[] = [];
  for (const q of quadros) {
    const tcfg = cfg.tipos_de_quadro[q.tipo];
    for (const it of q.itens) {
      const regraSemData = ehRegraSemData(it); // recorrente vivo sem Prazo: "Sem prazo" com o motivo próprio
      if (!entra(it, cfg) && !regraSemData) continue;
      const valor = it.valores["Valor (R$)"]?.number;
      const base = {
        id: it.id,
        nome: it.nome,
        quadroId: q.id,
        tipoQuadro: q.tipo,
        dono: donoDoItem(it, q, cfg),
        tipo: tipoDoItem(it, q.tipo, cfg),
        status: it.status,
        categoria: categoriaDoStatus(it.status, q.tipo, cfg),
        ...(typeof valor === "number" ? { valor } : {}),
        ...(q.tipo === "pagamentos" && typeof valor === "number" ? { motivoAprovacao: motivoAprovacao(valor, cfg) } : {}),
        ...(q.tipo === "pagamentos" && txt(it.valores["Autorizado por"]?.text) ? { autorizadoPor: txt(it.valores["Autorizado por"]?.text) } : {}),
        ...(q.tipo === "pagamentos" && it.valores["Autorizado em"]?.date ? { autorizadoEm: it.valores["Autorizado em"]!.date! } : {}),
        ...(txt(it.valores[tcfg.campo_motivo]?.text) ? { observacao: txt(it.valores[tcfg.campo_motivo]?.text) } : {}),
        ...(q.tipo === "atividades" ? { atualizadoEm: it.statusAtualizadoEm ?? it.updatedAt } : {}),
        ...(txt(it.recorrencia) ? { recorrencia: txt(it.recorrencia) } : {}),
        ...(txt(it.chave) ? { chave: txt(it.chave) } : {}),
        ...(it.etapas ? { etapas: it.etapas } : {}),
        updatedAt: it.updatedAt,
      };
      const { data, herdada } = dataDoItem(it);
      if (data) itens.push({ ...base, data, ...(herdada ? { dataHerdada: true as const } : {}) });
      else semPrazo.push({ ...base, data: null, motivo: regraSemData ? "regra_sem_data" : "sem_prazo" });
    }
  }
  return { itens, semPrazo };
}
