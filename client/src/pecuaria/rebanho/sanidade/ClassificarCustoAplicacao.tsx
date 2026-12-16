import { CircleDollarSign } from "lucide-react";
import { useRef, useState } from "react";
import { ModalTerrano } from "@/components/ModalTerrano";
import { Button } from "../../../financeiro/financeiro-ui";
import { CustosDiretos } from "../custos/CustosDiretos";

/** Mantém o editor financeiro existente acessível sem duplicar o resumo de leitura. */
export function ClassificarCustoAplicacao({ id, propriedadeId, aoFechar }: { id: string; propriedadeId: number; aoFechar: (salvou: boolean) => void }) {
  const [rascunho, setRascunho] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const salvou = useRef(false);
  function fechar() { if (ocupado) return; if (rascunho) setConfirmar(true); else aoFechar(salvou.current); }
  return <ModalTerrano titulo="Classificar custo da aplicação" icone={CircleDollarSign} onFechar={fechar} bloqueado={ocupado}
    overlayClassName="z-[1200]" className="z-[1210]">
    {confirmar && <div role="alert" className="grid gap-4"><p>Descartar alterações não salvas?</p><div className="flex flex-wrap gap-3"><Button secondary onClick={() => setConfirmar(false)}>Continuar editando</Button><Button danger onClick={() => aoFechar(salvou.current)}>Descartar alterações</Button></div></div>}
    <div hidden={confirmar}><CustosDiretos mostrarTitulo={false} somenteClassificacao aplicacaoId={id} propriedadeId={propriedadeId} podeLancar aoAlterarRascunho={setRascunho} aoGravar={setOcupado} aoSalvar={() => { salvou.current = true; }} /></div>
  </ModalTerrano>;
}
