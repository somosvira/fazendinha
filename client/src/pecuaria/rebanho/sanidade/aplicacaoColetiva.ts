import type { ProdutoDTO } from "../../../estoque/api";
import { UNIDADES, UNIDADES_ORDENADAS, type UnidadeMedida } from "../../../lib/unidades";
import { responsavelParaPayload, type Responsavel } from "../components/CampoResponsavel";
import type { EdicaoManejo } from "../manejo/PlanilhaManejo";
import type { PartidaNutricional } from "../nutricao/api";
import { dataHoraISO } from "../reproducao/CampoDataIatf";
import type { AplicacaoInput, CompraDireta, EstadoPrazo, ServicoSanitario, TipoAplicacao } from "./api";

export type ValoresAplicacao = {
  data: string; hora: string; tipoId: string; origem: AplicacaoInput["origemInsumo"];
  medicamento: string; nome: string; dose: string; unidade: string; via: string;
  servicoId: string; justificativa: string; responsavel: string; externo: string;
  estadoLeite: EstadoPrazo; leite: string; estadoCarne: EstadoPrazo; carne: string; motivoCarne: string;
  partidaId: string; partida: string; validade: string; ciencia: string; motivoVencida: string;
};
export type AjustesAplicacao = Record<string, Partial<ValoresAplicacao>>;
export type CadastrosAplicacao = {
  produtos: Map<string, ProdutoDTO>;
  compras: Map<string, CompraDireta>;
  servicos: ServicoSanitario[];
  tipos: TipoAplicacao[];
  pessoas: { id: number; nome: string }[];
  lotes: Record<string, PartidaNutricional[] | undefined>;
  catalogo?: { id: string; nome: string; unidade: UnidadeMedida; categoriaId: string };
};

export const quantidadeValida = (valor: string) =>
  /^\d+(\.\d{1,3})?$/.test(valor) && Number.isFinite(Number(valor)) && Number(valor) > 0;

export function padroesMedicamento(produto?: ProdutoDTO) {
  const perfil = produto?.perfilSanitario;
  const prazo = (horas?: number | null): EstadoPrazo => horas == null ? "NAO_INFORMADO" : "INFORMADO";
  return {
    unidade: produto?.unidade ?? "ML", via: perfil?.viaPadrao ?? "",
    estadoLeite: prazo(perfil?.carenciaLeiteHoras), leite: perfil?.carenciaLeiteHoras?.toString() ?? "",
    estadoCarne: prazo(perfil?.carenciaCarneHoras), carne: perfil?.carenciaCarneHoras?.toString() ?? "",
  };
}

export function unidadeDaCompra(compra?: CompraDireta) {
  return compra && UNIDADES_ORDENADAS.find(u => u === compra.unidade.toUpperCase() ||
    UNIDADES[u].rotulo.toLowerCase() === compra.unidade.toLowerCase());
}

export function identificarMedicamento(v: Pick<ValoresAplicacao, "origem" | "medicamento">, cad: CadastrosAplicacao) {
  const compra = v.origem === "COMPRA_CONSUMO_DIRETO" ? cad.compras.get(v.medicamento) : undefined;
  const catalogo = v.origem === "INCLUSO_SERVICO" && v.medicamento === cad.catalogo?.id ? cad.catalogo : undefined;
  const produto = v.origem === "SEM_ORIGEM_JUSTIFICADA" || catalogo ? undefined :
    cad.produtos.get(compra?.produtoId ?? v.medicamento);
  const unidade = unidadeDaCompra(compra) ?? produto?.unidade ?? catalogo?.unidade;
  return { produto, compra, catalogo, unidade };
}

export function responsavelLinha(v: ValoresAplicacao, cad: CadastrosAplicacao): Responsavel {
  if (v.responsavel === "externo") return { tipo: "externo", nome: v.externo };
  const pessoa = cad.pessoas.find(p => String(p.id) === v.responsavel);
  return pessoa ? { tipo: "usuario", ...pessoa } : { tipo: "nenhum" };
}

export function loteDaLinha(v: ValoresAplicacao, cad: CadastrosAplicacao) {
  if (v.origem !== "BAIXA_ESTOQUE") return;
  return cad.lotes[v.medicamento]?.find(l => l.id === v.partidaId);
}

export function situacaoLote(v: ValoresAplicacao, cad: CadastrosAplicacao) {
  const lote = loteDaLinha(v, cad);
  if (lote?.validade === null) return "desconhecida";
  if (lote && lote.validade.slice(0, 10) < v.data) return "vencida";
}

// A ciência vale para o lote e o momento efetivamente conferidos.
export function invalidarCiencias(atuais: AjustesAplicacao, campo: "data" | "hora" | "partidaId") {
  const novos = { ...atuais };
  for (const [id, a] of Object.entries(atuais)) {
    if (a[campo] !== undefined || !a.ciencia && !a.motivoVencida) continue;
    const ajuste = { ...a };
    delete ajuste.ciencia;
    delete ajuste.motivoVencida;
    if (Object.keys(ajuste).length) novos[id] = ajuste;
    else delete novos[id];
  }
  return novos;
}

export function valoresEfetivos(comum: ValoresAplicacao, a?: Partial<ValoresAplicacao>): ValoresAplicacao {
  const v = { ...comum, ...a };
  if (v.data !== comum.data || v.hora !== comum.hora || v.partidaId !== comum.partidaId || v.medicamento !== comum.medicamento) {
    v.ciencia = a?.ciencia ?? "";
    v.motivoVencida = a?.motivoVencida ?? "";
  }
  return v;
}

// Somente exceções são guardadas. Um vazio explícito também pode ser uma exceção.
const vinculados = ["medicamento", "nome", "dose", "unidade", "via", "estadoLeite", "leite",
  "estadoCarne", "carne", "motivoCarne", "partidaId", "partida", "validade", "ciencia", "motivoVencida"] as const;
function limparVinculos(ajuste: Partial<ValoresAplicacao>) {
  for (const campo of vinculados) delete ajuste[campo];
}

export function trocarProdutoComum(atuais: AjustesAplicacao, trocaOrigem: boolean, servicoAnterior: string): AjustesAplicacao {
  const novos: AjustesAplicacao = {};
  for (const [id, a] of Object.entries(atuais)) {
    const ajuste = { ...a };
    if (a.origem === undefined && a.medicamento === undefined) {
      limparVinculos(ajuste);
      if (trocaOrigem) { delete ajuste.servicoId; delete ajuste.justificativa; }
    } else if (trocaOrigem) {
      ajuste.servicoId ??= servicoAnterior;
    }
    if (Object.keys(ajuste).length) novos[id] = ajuste;
  }
  return novos;
}

export function editarAplicacoes(atuais: AjustesAplicacao, edicoes: EdicaoManejo[], comum: ValoresAplicacao, cad: CadastrosAplicacao) {
  const novos = { ...atuais };
  const produtoEditado = new Set<string>();
  const doseEditada = new Set<string>();
  for (const { id, campo, valor } of edicoes) {
    const a = { ...novos[id] };
    const anterior = valoresEfetivos(comum, a);
    const novo = campo === "dose" ? valor.replace(",", ".") :
      (campo === "estadoLeite" || campo === "estadoCarne") && !valor ? "NAO_INFORMADO" : valor;
    if (campo === "medicamento" || campo === "origem") {
      if (novo === anterior[campo]) continue;
      if (campo === "origem" && produtoEditado.has(id)) {
        throw new Error("Mude primeiro a origem e depois cole os dados do medicamento.");
      }
      limparVinculos(a);
      if (campo === "origem") {
        delete a.origem;
        delete a.servicoId;
        delete a.justificativa;
        if (novo && novo !== comum.origem) {
          a.origem = novo as ValoresAplicacao["origem"];
          a.servicoId = "";
          a.justificativa = "";
        }
      }
      const origem = a.origem ?? comum.origem;
      const medicamento = campo === "medicamento" ? novo : "";
      if (origem !== comum.origem || campo === "medicamento" && medicamento !== comum.medicamento) {
        const { produto, unidade } = identificarMedicamento({ origem, medicamento }, cad);
        const perfil = produto?.perfilSanitario?.tipoAplicacaoId;
        Object.assign(a, padroesMedicamento(produto), {
          origem, medicamento, unidade: unidade ?? "ML", dose: "", nome: "", motivoCarne: "",
          partidaId: "", partida: "", validade: "", ciencia: "", motivoVencida: "",
        });
        if (perfil && cad.tipos.some(t => t.id === perfil)) a.tipoId = perfil;
        else delete a.tipoId;
      } else {
        delete a.tipoId;
        delete a.origem;
      }
    } else if (campo === "dose" || campo === "unidade") {
      produtoEditado.add(id);
      if (campo === "dose") doseEditada.add(id);
      // Na colagem o par pode vir em qualquer ordem. Trocar só a unidade exige redigitar a dose.
      const unidade = campo === "unidade" ? novo : anterior.unidade;
      const dose = campo === "dose" ? novo :
        unidade !== anterior.unidade && !doseEditada.has(id) ? "" : anterior.dose;
      if (a.medicamento === undefined && dose === comum.dose && unidade === comum.unidade) {
        delete a.dose;
        delete a.unidade;
      } else {
        a.dose = dose;
        a.unidade = unidade;
      }
    } else {
      if (vinculados.some(c => c === campo)) produtoEditado.add(id);
      if ((campo === "data" || campo === "hora" || campo === "partidaId") && anterior[campo] !== novo) {
        delete a.ciencia;
        delete a.motivoVencida;
      }
      if (campo === "responsavel" && anterior.responsavel !== novo) {
        if (novo === comum.responsavel) delete a.externo;
        else a.externo = "";
      }
      if (campo === "estadoLeite" && anterior.estadoLeite !== novo) {
        if (a.medicamento === undefined && novo === comum.estadoLeite) delete a.leite;
        else a.leite = "";
      }
      if (campo === "estadoCarne" && anterior.estadoCarne !== novo) {
        if (a.medicamento === undefined && novo === comum.estadoCarne) { delete a.carne; delete a.motivoCarne; }
        else { a.carne = ""; a.motivoCarne = ""; }
      }
      const chave = campo as keyof ValoresAplicacao;
      const especifico = (a.medicamento !== undefined && vinculados.some(c => c === chave)) ||
        (a.origem !== undefined && (campo === "servicoId" || campo === "justificativa")) ||
        (campo === "externo" && a.responsavel !== undefined) ||
        (campo === "tipoId" && a.medicamento !== undefined) ||
        ((campo === "ciencia" || campo === "motivoVencida") && (a.partidaId !== undefined || a.data !== undefined || a.hora !== undefined)) ||
        (campo === "leite" && a.estadoLeite !== undefined) ||
        ((campo === "carne" || campo === "motivoCarne") && a.estadoCarne !== undefined);
      if (!especifico && novo === comum[chave]) delete a[chave];
      else Object.assign(a, { [chave]: novo });
      // O prazo e o estado devem voltar a herdar o cabeçalho juntos, inclusive no prazo zero.
      if (campo === "leite" || campo === "estadoLeite") {
        const estado = a.estadoLeite ?? comum.estadoLeite;
        if (a.medicamento === undefined && estado === comum.estadoLeite && (a.leite ?? comum.leite) === comum.leite) {
          delete a.estadoLeite;
          delete a.leite;
        } else a.estadoLeite = estado;
      }
      if (campo === "carne" || campo === "motivoCarne" || campo === "estadoCarne") {
        const estado = a.estadoCarne ?? comum.estadoCarne;
        const detalhe = estado === "NAO_APLICAVEL" ? "motivoCarne" : "carne";
        if (a.medicamento === undefined && estado === comum.estadoCarne && (a[detalhe] ?? comum[detalhe]) === comum[detalhe]) {
          delete a.estadoCarne;
          delete a.carne;
          delete a.motivoCarne;
        } else a.estadoCarne = estado;
      }
      if (campo === "externo" && a.externo !== undefined) a.responsavel = anterior.responsavel;
    }
    if (campo === "medicamento") produtoEditado.add(id);
    if (Object.keys(a).length) novos[id] = a;
    else delete novos[id];
  }
  return novos;
}

export function errosAplicacao(v: ValoresAplicacao, cad: CadastrosAplicacao, hoje: string) {
  const erros: Partial<Record<keyof ValoresAplicacao, string>> = {};
  const { produto, compra, catalogo, unidade } = identificarMedicamento(v, cad);
  if (!v.data || v.data > hoje) erros.data = "Informe uma data até hoje.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.hora)) erros.hora = "Informe a hora da aplicação.";
  if (!cad.tipos.some(t => t.id === v.tipoId)) erros.tipoId = "Selecione o tipo de aplicação.";
  if (v.origem === "BAIXA_ESTOQUE") {
    if (!produto) erros.medicamento = "Selecione o medicamento do estoque.";
    if (produto?.rastrearPartidas && !loteDaLinha(v, cad)) erros.partidaId = "Selecione o lote de estoque.";
    const situacao = situacaoLote(v, cad);
    if (situacao === "desconhecida" && v.ciencia !== "desconhecida") erros.ciencia = "Confirme a ciência da validade não informada.";
    if (situacao === "vencida") {
      if (v.ciencia !== "vencida") erros.ciencia = "Confirme que o fato já ocorreu com o lote vencido.";
      if (v.motivoVencida.trim().length < 5) erros.motivoVencida = "Explique o fato ocorrido com pelo menos 5 caracteres.";
    }
  }
  if (v.origem === "COMPRA_CONSUMO_DIRETO" && !compra) erros.medicamento = "Selecione o item da compra.";
  if (v.origem === "INCLUSO_SERVICO") {
    if (!v.servicoId) erros.servicoId = "Selecione o Serviço que incluiu o medicamento.";
    if (catalogo && !catalogo.categoriaId) erros.medicamento = "Selecione a categoria do produto novo.";
  }
  if (v.origem === "SEM_ORIGEM_JUSTIFICADA" && !v.justificativa.trim()) erros.justificativa = "Explique a origem não localizada.";
  if (v.medicamento && !produto && !compra && !catalogo) erros.medicamento = "Confira o medicamento selecionado.";
  if ((v.origem === "SEM_ORIGEM_JUSTIFICADA" || (v.origem === "INCLUSO_SERVICO" && !v.medicamento)) && !v.nome.trim()) erros.nome = "Informe o medicamento utilizado.";
  if (!quantidadeValida(v.dose)) erros.dose = "Informe uma quantidade maior que zero com até três casas decimais.";
  const medida = UNIDADES_ORDENADAS.find(u => u === v.unidade);
  if (!medida || unidade && UNIDADES[unidade].base !== UNIDADES[medida].base) erros.unidade = "Selecione uma unidade compatível com o medicamento.";
  if (v.responsavel === "externo" && !v.externo.trim()) erros.externo = "Informe o nome do responsável de fora da fazenda.";
  if (v.responsavel && responsavelLinha(v, cad).tipo === "nenhum") erros.responsavel = "Confira o responsável pela aplicação.";
  for (const [estado, campo] of [[v.estadoLeite, "leite"], [v.estadoCarne, "carne"]] as const) {
    if (estado === "INFORMADO" && (!/^\d+$/.test(v[campo]) || !Number.isSafeInteger(Number(v[campo])) || Number(v[campo]) > 2147483647))
      erros[campo] = "Informe o prazo em horas inteiras, a partir de zero.";
  }
  if (v.estadoCarne === "NAO_APLICAVEL" && !v.motivoCarne.trim()) erros.motivoCarne = "Justifique por que não se aplica ao abate/carne.";
  return erros;
}

export function entradaAplicacao(animalId: string, propriedadeId: number, v: ValoresAplicacao, cad: CadastrosAplicacao): AplicacaoInput {
  const { produto, compra, catalogo } = identificarMedicamento(v, cad);
  const situacao = situacaoLote(v, cad);
  return {
    animalId, propriedadeId, data: v.data, aplicadaEm: dataHoraISO(v.data + "T" + v.hora),
    tipoAplicacaoId: v.tipoId, origemInsumo: v.origem,
    nomeProdutoAplicado: compra?.produto.nome ?? produto?.nome ?? catalogo?.nome ?? v.nome.trim(),
    dose: v.dose, unidadeDose: v.unidade, via: v.via.trim() || undefined,
    ...responsavelParaPayload(responsavelLinha(v, cad)),
    produtoId: compra?.produtoId ?? produto?.id,
    ...(catalogo && { produtoCatalogoId: catalogo.id, categoriaId: catalogo.categoriaId }),
    ...(v.origem !== "SEM_ORIGEM_JUSTIFICADA" && { operacaoServicoId: v.servicoId || undefined }),
    ...(compra && { itemCompraDiretaId: compra.id }),
    ...(v.origem === "SEM_ORIGEM_JUSTIFICADA" && { justificativaSemOrigem: v.justificativa.trim() }),
    ...(v.origem === "INCLUSO_SERVICO" && { partidaCodigo: v.partida.trim() || undefined, partidaValidade: v.validade || undefined }),
    ...(produto?.rastrearPartidas && v.origem === "BAIXA_ESTOQUE" && { partidaId: v.partidaId }),
    ...(situacao === "desconhecida" && { cienciaValidadeDesconhecida: v.ciencia === "desconhecida" }),
    ...(situacao === "vencida" && { documentacaoExcepcional: v.ciencia === "vencida", motivoDocumentacaoExcepcional: v.motivoVencida.trim() }),
    estadoCarenciaLeite: v.estadoLeite, estadoCarenciaCarne: v.estadoCarne,
    carenciaLeiteHoras: v.estadoLeite === "INFORMADO" ? Number(v.leite) : null,
    carenciaCarneHoras: v.estadoCarne === "INFORMADO" ? Number(v.carne) : null,
    justificativaCarenciaCarne: v.estadoCarne === "NAO_APLICAVEL" ? v.motivoCarne.trim() : undefined,
  };
}
