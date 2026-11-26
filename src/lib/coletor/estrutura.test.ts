// Alerta de mudança de estrutura dos quadros: fotografia, diferenças, texto e orquestração (sem rede).
import { describe, expect, it, vi } from "vitest";
import raw from "../../../config/jornal.config.json";
import { getConfig, validarConfig } from "../config";
import { diferencasEstrutura, estruturaDoQuadro, textoAlertaEstrutura, verificarEstruturas, type DepsEstrutura, type Estrutura } from "./estrutura";
import { ler } from "./fixture-atividades";

const tipo = (labels: Record<string, string>) => JSON.stringify({ labels });
const quadro = (o: { grupos?: [string, string][]; tipo?: Record<string, string>; extra?: { id: string; title: string; type: string }[] } = {}) => ({
  groups: (o.grupos ?? [["topics", "Pagamentos"], ["g_vis", "Visualizados"]]).map(([id, title]) => ({ id, title })),
  columns: [
    { id: "name", title: "Nome", type: "name" },
    { id: "tipo", title: "Tipo", type: "status", settings_str: tipo(o.tipo ?? { "0": "Atividade", "1": "Contrato" }) },
    { id: "venc", title: "Vencimento", type: "date" },
    ...(o.extra ?? []),
  ],
});
const base = estruturaDoQuadro(quadro());

describe("fotografia", () => {
  it("grupos, colunas (id, título, tipo) e rótulos de status/dropdown por coluna", () => {
    expect(base).toEqual({
      grupos: [{ id: "topics", titulo: "Pagamentos" }, { id: "g_vis", titulo: "Visualizados" }],
      colunas: [{ id: "name", titulo: "Nome", tipo: "name" }, { id: "tipo", titulo: "Tipo", tipo: "status" }, { id: "venc", titulo: "Vencimento", tipo: "date" }],
      rotulos: { tipo: [{ id: 0, rotulo: "Atividade" }, { id: 1, rotulo: "Contrato" }] },
    });
  });
  it("o coletor guarda a fotografia em cada quadro lido", () => {
    const q = ler([]);
    expect(q.estrutura?.grupos.map((g) => g.titulo)).toContain("Atividades finalizadas");
    expect(Object.keys(q.estrutura!.rotulos)).toEqual(expect.arrayContaining(["st", "tipo", "rec", "area"]));
  });
});

describe("diferenças", () => {
  it("igual: nada", () => expect(diferencasEstrutura(base, estruturaDoQuadro(quadro()))).toEqual([]));
  it("grupos novos (caso real), removidos e renomeados", () => {
    const depois = estruturaDoQuadro(quadro({ grupos: [["topics", "Pagamentos"], ["g_vis", "Vistos"], ["g3", "Pagamentos OPERAÇÃO SAC"], ["g4", "Pagamentos TELEFONIA SAC"]] }));
    expect(diferencasEstrutura(base, depois)).toEqual(["grupo Visualizados → Vistos", "+ grupo Pagamentos OPERAÇÃO SAC", "+ grupo Pagamentos TELEFONIA SAC"]);
    expect(diferencasEstrutura(depois, base)).toContain("− grupo Pagamentos OPERAÇÃO SAC");
  });
  it("colunas novas/removidas/renomeadas/com tipo trocado e rótulos novos/removidos/renomeados", () => {
    const depois = estruturaDoQuadro({
      groups: quadro().groups,
      columns: [
        { id: "name", title: "Nome", type: "name" },
        { id: "tipo", title: "Tipo", type: "status", settings_str: tipo({ "0": "Atividade", "1": "Contrato assinado", "2": "Aditivo" }) },
        { id: "venc", title: "Vencimento", type: "text" },
        { id: "obs", title: "Observação", type: "text" },
      ],
    });
    expect(diferencasEstrutura(base, depois)).toEqual(["coluna Vencimento: tipo date → text", "+ coluna Observação", "rótulo Tipo: Contrato → Contrato assinado", "+ rótulo Tipo: Aditivo"]);
    const semTipo = estruturaDoQuadro({ groups: quadro().groups, columns: quadro().columns.filter((c) => c.id !== "tipo") });
    expect(diferencasEstrutura(base, semTipo)).toEqual(["− coluna Tipo"]);
    expect(diferencasEstrutura(base, estruturaDoQuadro(quadro({ tipo: { "0": "Atividade" } })))).toEqual(["− rótulo Tipo: Contrato"]);
  });
});

describe("texto do push", () => {
  it("título com o quadro; no máximo 3 mudanças e 'e mais N'", () => {
    expect(textoAlertaEstrutura("Pagamentos", ["+ grupo Pagamentos TELEFONIA SAC", "+ rótulo Tipo: Aditivo"])).toEqual({ titulo: "Mudança no quadro Pagamentos", corpo: "+ grupo Pagamentos TELEFONIA SAC · + rótulo Tipo: Aditivo" });
    expect(textoAlertaEstrutura("Atividades", ["a", "b", "c", "d", "e"]).corpo).toBe("a · b · c e mais 2");
  });
});

describe("verificarEstruturas", () => {
  const deps = (guardado: Record<string, Estrutura>) => {
    const salvos: Record<string, Estrutura> = { ...guardado };
    const d: DepsEstrutura = {
      ler: vi.fn(async (id: string) => salvos[id] ?? null),
      salvar: vi.fn(async (id: string, e: Estrutura) => void (salvos[id] = e)),
      avisar: vi.fn(async () => {}),
      log: vi.fn(),
    };
    return { d, salvos };
  };
  const novo = estruturaDoQuadro(quadro({ grupos: [["topics", "Pagamentos"], ["g_vis", "Visualizados"], ["g4", "Pagamentos TELEFONIA SAC"]] }));

  it("primeira rodada: só guarda a fotografia, sem alerta", async () => {
    const { d, salvos } = deps({});
    expect(await verificarEstruturas([{ id: "1", nome: "Pagamentos", estrutura: base }], d)).toEqual([]);
    expect(d.avisar).not.toHaveBeenCalled();
    expect(salvos["1"]).toEqual(base);
  });
  it("mudou: avisa e atualiza a fotografia; na rodada seguinte, igual, não avisa de novo", async () => {
    const { d, salvos } = deps({ "1": base });
    const r = await verificarEstruturas([{ id: "1", nome: "Pagamentos", estrutura: novo }], d);
    expect(r).toEqual([{ boardId: "1", diferencas: ["+ grupo Pagamentos TELEFONIA SAC"] }]);
    expect(d.avisar).toHaveBeenCalledWith("Mudança no quadro Pagamentos", "+ grupo Pagamentos TELEFONIA SAC");
    expect(salvos["1"]).toEqual(novo);
    await verificarEstruturas([{ id: "1", nome: "Pagamentos", estrutura: novo }], d);
    expect(d.avisar).toHaveBeenCalledTimes(1);
  });
  it("se o push falha, a fotografia não muda (avisa na próxima rodada); erro num quadro não para os outros", async () => {
    const { d, salvos } = deps({ "1": base, "2": base });
    d.avisar = vi.fn(async (t: string) => {
      if (t.endsWith("A")) throw new Error("push fora");
    });
    await verificarEstruturas([{ id: "1", nome: "A", estrutura: novo }, { id: "2", nome: "B", estrutura: novo }], d);
    expect(salvos["1"]).toEqual(base);
    expect(salvos["2"]).toEqual(novo);
    expect(d.log).toHaveBeenCalledWith(expect.stringContaining("falhou"));
  });
  it("quadro sem fotografia (não encontrado) é pulado", async () => {
    const { d } = deps({});
    await verificarEstruturas([{ id: "9", nome: "(não encontrado)" }], d);
    expect(d.ler).not.toHaveBeenCalled();
  });
});

describe("config: mantenedor", () => {
  it("é o e-mail do Marcos e é validado", () => {
    expect(getConfig().mantenedor).toBe("marcos.porto@brbseguros.com.br");
    expect(() => validarConfig({ ...raw, mantenedor: "" })).toThrow(/mantenedor/);
  });
});
