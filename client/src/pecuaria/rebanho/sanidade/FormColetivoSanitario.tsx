import { Button } from "@/financeiro/financeiro-ui";
import type { AnimalResumo } from "../types";
import { FormAplicacaoServico } from "./FormAplicacaoServico";
import { FormColetaColetiva } from "./FormColetaColetiva";
import { FormRodada } from "./FormRodada";

export type AcaoSanitariaColetiva = "exame" | "protocolo" | "aplicacao";
export type PropsColetivoSanitario = {
  animais: AnimalResumo[];
  onFechar: () => void;
  onRetirar?: (id: string) => void;
  onSalvo: () => void;
};

export function FormColetivoSanitario({ tipo, animais, onFechar, onSalvo, onRetirar }: PropsColetivoSanitario & { tipo: AcaoSanitariaColetiva }) {
  const propriedade = animais[0]?.propriedade;
  if (!propriedade || animais.length > 100 || new Set(animais.map(a => a.id)).size !== animais.length ||
      animais.some(a => a.propriedade?.id !== propriedade.id || a.situacao !== "ATIVO")) {
    return <div className="grid justify-items-start gap-3">
      <p role="alert">Selecione de 1 a 100 animais ativos do mesmo sítio.</p>
      <Button secondary onClick={onFechar}>Voltar à lista</Button>
    </div>;
  }
  const contexto = [animais.length === 1 ? "1 animal" : animais.length + " animais", propriedade.nome].join(" · ");
  if (tipo === "protocolo") {
    return <FormRodada contextoColetivo={contexto} animaisIniciais={animais} onRetirar={onRetirar} onFechar={onFechar} onSalvo={onSalvo} />;
  }
  if (tipo === "aplicacao") {
    return <FormAplicacaoServico contextoColetivo={contexto} animalId={animais[0].id} propriedadeId={propriedade.id}
      animais={animais.map(a => ({ id: a.id, brinco: a.brinco, propriedadeId: propriedade.id, nome: a.nome }))}
      onRetirar={onRetirar} onFechar={onFechar} onSalvo={onSalvo} />;
  }
  return <FormColetaColetiva contexto={contexto} propriedadeId={propriedade.id} animais={animais} onRetirar={onRetirar} onFechar={onFechar} onSalvo={onSalvo} />;
}
