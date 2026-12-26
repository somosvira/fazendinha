import { getUsuario } from "@/lib/auth";
import { nomeResponsavel, podeEscolherResponsavel, responsavelParaPayload, type Responsavel } from "../components/CampoResponsavel";
import type { LinhaManejo } from "../manejo/PlanilhaManejo";
import { DadosRevisaoManejo, type ItemRevisaoManejo } from "../manejo/RevisaoManejo";
import type { ServicoSanitario } from "./api";
import type { TipoExame } from "./CadastrosSanitarios";
import { nomeCampoExame, type CampoExame } from "./CamposExame";
import { resultadoColeta } from "./coleta-planilha";
import { nomeExame } from "./nomeExame";
import { dataSanitaria, nomeAnimalSanitario } from "./rotulos";

type Entrada = {
  linhas: LinhaManejo[];
  propriedadeId: number;
  tipo: TipoExame;
  campos: CampoExame[];
  servico?: ServicoSanitario;
  responsavel: Responsavel;
};

function valoresResultado(campos: CampoExame[], valores: LinhaManejo["valores"]) {
  const resultados: [string, string][] = [];
  for (const campo of campos) {
    const valor = valores[campo.codigo]?.trim();
    if (!valor) continue;
    const rotulo = campo.tipo === "BOOLEANO" ? (valor === "true" ? "Sim" : "Não")
      : campo.tipo === "NUMERO" ? valor.replace(".", ",") : valor;
    resultados.push([nomeCampoExame(campo), [rotulo, campo.unidade].filter(Boolean).join(" ")]);
  }
  return resultados;
}

// A conferência e o envio usam as mesmas linhas, inclusive as coletas sem resultado.
export function prepararRevisaoColetas({ linhas, propriedadeId, tipo, campos, servico, responsavel }: Entrada) {
  const itens = linhas.map(({ id, valores }) => ({
    animalId: id, propriedadeId, tipoExameId: tipo.id, formatoExameHash: tipo.formatoExameHash,
    data: valores.data, operacaoServicoId: servico?.id,
    ...responsavelParaPayload(responsavel), ...resultadoColeta(tipo, campos, valores),
  }));
  const pessoa = nomeResponsavel(responsavel) || (!podeEscolherResponsavel() && getUsuario()?.nome) || "Não informado";
  const revisao: ItemRevisaoManejo[] = linhas.map(({ id, animal, detalhe, valores }) => {
    const resultados = valoresResultado(campos, valores);
    const resumo = !resultados.length ? "Aguardando resultado"
      : tipo.tipoResultado === "NUMERO" || tipo.tipoResultado === "OPCAO" ? resultados[0][1] : "Com resultado";
    return {
      id, animal: nomeAnimalSanitario({ brinco: animal, nome: detalhe ?? null }),
      data: dataSanitaria(valores.data), resumo,
      detalhes: <DadosRevisaoManejo campos={[
        ["Tipo de exame", nomeExame(tipo.id, tipo.nome)],
        ["Data da coleta", dataSanitaria(valores.data)],
        ["Responsável", pessoa],
        ["Serviço associado", servico ? `#${servico.numero} · ${servico.descricao ?? "Serviço"}` : "Sem serviço"],
        ...resultados,
        ...(!resultados.length ? [["Resultado", resumo] as [string, string]] : []),
      ]}/>,
    };
  });
  const corpo = JSON.stringify({ chave: crypto.randomUUID(), propriedadeId, itens });
  return { corpo, itens, revisao };
}
