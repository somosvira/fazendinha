import type { ColunaManejo, LinhaManejo } from "../manejo/PlanilhaManejo";
import type { TipoExame } from "./CadastrosSanitarios";
import { nomeCampoExame, type CampoExame } from "./CamposExame";
import { camposExameParaExibicao } from "./nomeExame";

export function camposColeta(tipo?: TipoExame): CampoExame[] {
  if (!tipo) return [];
  if (tipo.tipoResultado === "MULTIPLO") return camposExameParaExibicao(tipo.id, tipo.campos ?? []);
  return [{ codigo: "resultado", rotulo: "Resultado", tipo: tipo.tipoResultado, unidade: tipo.unidade, opcoes: tipo.opcoes ?? undefined }];
}

export function temResultado(campos: CampoExame[], valores: LinhaManejo["valores"]) {
  return campos.some(c => valores[c.codigo]?.trim());
}

export function colunasColeta(campos: CampoExame[]): ColunaManejo[] {
  return [
    { campo: "data", titulo: "Data da coleta", tipo: "data", obrigatoria: true, largura: 182 },
    ...campos.map((c): ColunaManejo => {
      const titulo = nomeCampoExame(c) + (c.unidade ? " (" + c.unidade + ")" : "");
      return {
        limite: c.tipo === "TEXTO" ? (c.codigo === "resultado" ? 1000 : 4000) : undefined,
        campo: c.codigo, titulo, largura: Math.max(210, Math.min(360, titulo.length * 9 + 32)),
        obrigatoria: linha => !!c.obrigatorio && temResultado(campos, linha.valores),
        tipo: c.tipo === "NUMERO" ? "decimal" : c.tipo === "TEXTO" ? "texto" : "lista",
        opcoes: c.tipo === "BOOLEANO"
          ? [{ valor: "true", rotulo: "Sim" }, { valor: "false", rotulo: "Não" }]
          : c.opcoes?.map(opcao => ({ valor: opcao, rotulo: opcao })),
      };
    }),
  ];
}

export function validarColeta(tipo: TipoExame | undefined, campos: CampoExame[], valores: LinhaManejo["valores"], hoje: string) {
  if (!valores.data || valores.data > hoje) return "Informe a data da coleta até hoje.";
  if (!temResultado(campos, valores)) return;
  for (const campo of campos) {
    const valor = valores[campo.codigo]?.trim();
    const nome = nomeCampoExame(campo);
    if (!valor) {
      if (campo.obrigatorio) return "Preencha " + nome + ".";
      continue;
    }
    if (campo.tipo === "NUMERO") {
      if (!/^[+-]?(?:\d+[.,]?\d*|[.,]\d+)$/.test(valor) || !Number.isFinite(Number(valor.replace(",", ".")))) return nome + " precisa ser numérico.";
      // Só o resultado simples usa Decimal(14,4). Confira antes da conversão para Number.
      if (tipo?.tipoResultado === "NUMERO") {
        const [inteiro, fracao = ""] = valor.replace(/^[+-]?0*/, "").split(/[.,]/);
        if (inteiro.length > 10 || fracao.replace(/0+$/, "").length > 4) {
          return nome + " aceita até 10 dígitos inteiros e 4 casas decimais.";
        }
      }
    }
    if (campo.tipo === "OPCAO" && !campo.opcoes?.includes(valor)) return "Escolha uma opção de " + nome + ".";
    if (campo.tipo === "BOOLEANO" && !["true", "false"].includes(valor)) return "Indique sim ou não em " + nome + ".";
    if (campo.tipo === "TEXTO" && valor.length > (campo.codigo === "resultado" ? 1000 : 4000)) return "Texto muito longo em " + nome + ".";
  }
}

export function resultadoColeta(tipo: TipoExame, campos: CampoExame[], valores: LinhaManejo["valores"]) {
  if (!temResultado(campos, valores)) return {};
  const simples = valores.resultado?.trim();
  if (tipo.tipoResultado === "TEXTO") return { resultadoTexto: simples };
  if (tipo.tipoResultado === "NUMERO") return { resultadoNumero: Number(simples.replace(",", ".")) };
  if (tipo.tipoResultado === "OPCAO") return { resultadoOpcao: simples };
  return {
    resultados: campos.flatMap(c => {
      const texto = valores[c.codigo]?.trim();
      if (!texto) return [];
      const valor = c.tipo === "BOOLEANO" ? texto === "true" : c.tipo === "NUMERO" ? texto.replace(",", ".") : texto;
      return [{ campo: c.codigo, valor }];
    }),
  };
}
