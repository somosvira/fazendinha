import { textoIdeagri } from "../textoIdeagri";
import type { LinhaRelatorio } from "./catalogo";

// Colunas compostas do relatório. O snapshot da emissão permanece intacto.
const nomes: Record<string, string> = {
  id: "Referência", data: "Data", ordem: "Ordem", estado: "Situação", origem: "Origem", motivo: "Motivo",
  aplicacaoId: "Aplicação", exameId: "Exame", tentativaId: "Tentativa", manejoId: "Manejo",
  descricao: "Descrição", evidencias: "Evidências", resultados: "Resultados", responsavel: "Responsável",
  campo: "Campo", valor: "Valor", nomeInformado: "Nome", brincoInformado: "Brinco", pesoKg: "Peso (kg)",
  maeId: "Mãe", maeExternaId: "Mãe externa", paiId: "Pai", paiExternoId: "Pai externo", receptoraId: "Receptora",
  quantidadeLitros: "Quantidade (L)", unidadeInformada: "Unidade", ocorridoEm: "Data e hora", horarioEstimado: "Horário estimado",
  metodoQualidade: "Método", qualidadeBrix: "Brix", qualidadeClassificacao: "Classificação",
  tipo: "Tipo", forma: "Forma", observacao: "Observação",
};
const valores: Record<string, string> = {
  ESCORE: "Escore", ESCALA_MIN: "Mínimo da escala", ESCALA_MAX: "Máximo da escala", ESCALA_DESCRICAO: "Descrição da escala",
  DESCONHECIDA: "Desconhecida", SUSPEITA: "Suspeita", CONFIRMADA: "Confirmada",
  SUBSTITUIDO: "Substituído", ANULADO: "Anulado", ATIVO: "Ativo",
};

export function descreverDados(dado: unknown, campo = ""): string {
  if (dado == null || dado === "") return "Não informado";
  if (typeof dado === "boolean") return dado ? "Sim" : "Não";
  if (Array.isArray(dado)) return dado.map(item => descreverDados(item)).join(" | ") || "Sem registros";
  if (typeof dado === "object") {
    const partes = Object.entries(dado).filter(([, valor]) => valor != null);
    return partes.map(([chave, valor]) => {
      const nome = Object.hasOwn(nomes, chave) ? nomes[chave] : chave.replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ");
      return `${nome}: ${descreverDados(valor, chave)}`;
    }).join(" · ") || "Não informado";
  }
  const texto = String(dado);
  if (campo === "data" && /^\d{4}-\d{2}-\d{2}$/.test(texto)) return texto.split("-").reverse().join("/");
  if ((campo === "estado" || campo === "campo") && Object.hasOwn(valores, texto)) return valores[texto];
  return textoIdeagri(texto);
}

export function descreverColunasCompostas(linha: LinhaRelatorio) {
  const saida = { ...linha };
  for (const chave of ["causaClinica", "vinculos"]) {
    const valor = linha[chave];
    if (typeof valor !== "string" || !/^[{[]/.test(valor.trim())) continue;
    try {
      saida[chave] = descreverDados(JSON.parse(valor));
    } catch {
      saida[chave] = "Detalhes indisponíveis";
    }
  }
  return saida;
}
