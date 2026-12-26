import { listarLancamentosBalanco } from "../financeiro/lancamentos-realizados.js";
import {
  data,
  dia,
  lista,
  numero,
  op,
  quantia,
  reais,
  rotulo,
  simNao,
  texto,
  type Acesso,
  type ConsultaModulo,
} from "./modulos-comum.js";

export function balanco(acesso: Acesso): ConsultaModulo {
  return {
    id: "fin-balanco",
    eixo: "Financeiro",
    nome: "Balanço do modo Gastos",
    linha: "lançamento do balanço",
    periodo: true,
    aviso:
      "No modo Gastos o banco é uma referência textual. Estornos reduzem a natureza original na data do estorno.",
    campos: [
      data("data", "Data da realização"),
      texto("transacao", "Nº da transação"),
      texto("operacao", "Nº da operação"),
      texto("tipo", "Tipo da transação"),
      texto("natureza", "Natureza do lançamento"),
      texto("situacao", "Situação da transação"),
      texto("descricao", "Descrição"),
      texto("parceiro", "Parceiro"),
      texto(
        "bancoReferencia",
        "Banco de referência",
        "Nome anotado no lançamento original, sem vínculo com uma conta ou com um saldo bancário.",
      ),
      numero("parcelas", "Parcelas vinculadas"),
      texto("numeros", "Números das parcelas"),
      simNao("estorno", "É estorno"),
      reais("valor", "Valor realizado"),
      reais("resultado", "Efeito no caixa"),
      ...(acesso.salarios ? [texto("folhas", "Operações da folha")] : []),
    ],
    padrao: ["data", "transacao", "natureza", "descricao", "parceiro", "bancoReferencia", "valor", "resultado"],
    async consultar(c) {
      // O serviço do Balanço confere novamente o modo do sítio e resolve o
      // banco da operação original nos estornos, sem consultar o extrato.
      const registros = await listarLancamentosBalanco(
        c.propriedadeId,
        new Date(c.inicio),
        new Date(c.fim),
        acesso.salarios,
      );
      return {
        total: registros.length,
        linhas: registros.slice(0, c.limite + 1).map((t) => ({
          data: dia(t.data),
          transacao: "#" + t.seq,
          operacao: op(t.operacao?.numero),
          tipo: rotulo(t.tipo),
          natureza: t.campo === "entradas" ? "Entrada" : "Saída",
          situacao: rotulo(t.status),
          descricao: t.descricao,
          parceiro: t.parceiro?.nome ?? null,
          bancoReferencia: t.bancoReferencia,
          parcelas: t.parcelas.length,
          numeros: lista(t.parcelas.map((p) => (p.numeroParcela == null ? null : String(p.numeroParcela)))),
          estorno: t.tipo === "REVERSAO",
          valor: quantia(t.valorRealizado),
          resultado: quantia(t.campo === "entradas" ? t.valorRealizado : t.valorRealizado.negated()),
          folhas: lista(t.operacoesFolha.map((f) => op(f.numero))),
        })),
      };
    },
  };
}
