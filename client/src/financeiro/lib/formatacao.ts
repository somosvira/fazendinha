import { getHoje, getHojeISO } from "../../lib/hoje";

// A barra lateral exibe o rascunho sem carregar as tabelas e os formulários do Financeiro.
const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const precoUnitario = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 4 });
const dataCivil = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });

export const brl = (valor: string | number | null | undefined) => valor == null ? "—" : moeda.format(Number(valor));
export const brlUnitario = (valor: string | number | null | undefined) => valor == null ? "—" : precoUnitario.format(Number(valor));
export const dataBR = (valor: string) => dataCivil.format(new Date(valor));
export const hoje = getHojeISO;
export const emDias = (dias: number) => { const d = getHoje(); d.setDate(d.getDate() + dias); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const mesAtual = () => getHojeISO().slice(0, 7);
export const limitesMes = (mes: string) => { const [ano, numero] = mes.split("-").map(Number); return { inicio: `${mes}-01`, fim: new Date(Date.UTC(ano, numero, 0, 23, 59, 59)).toISOString() }; };

export const TIPO_OPERACAO: Record<string, string> = {
  COMPRA_ESTOQUE: "Compra para estoque", COMPRA_CONSUMO_DIRETO: "Compra para consumo direto", COMPRA_ANIMAIS: "Compra de animais",
  SERVICO: "Serviço", VENDA: "Venda", APORTE: "Aporte", RETIRADA: "Retirada",
  TRANSFERENCIA_FINANCEIRA: "Transferência", AJUSTE_ESTOQUE: "Ajuste de estoque",
  TRANSFERENCIA_ESTOQUE: "Transferência de estoque", INVENTARIO_INICIAL: "Inventário inicial",
  FOLHA_SALARIAL: "Folha salarial", PAGAMENTO_FOLHA_SALARIAL: "Pagamento de folha salarial",
  BONIFICACAO: "Bonificação", DEVOLUCAO: "Devolução", PRODUCAO: "Produção própria",
};
