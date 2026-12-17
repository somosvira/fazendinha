import { Baby } from "lucide-react";
import { useState } from "react";
import { Button, ErrorBox } from "../../../financeiro/financeiro-ui";
import {
  CampoFormulario,
  classeInput,
  PainelCadastro,
} from "../../../financeiro/PainelCadastro";
import { reqV4 } from "./api";
export function IdentificarCria({
  animalId,
  propriedadeId,
  nomeInicial,
  identificacaoAnimal,
  onFechar,
  onSalvo,
}: {
  animalId: string;
  propriedadeId: number | null;
  identificacaoAnimal?: string;
  nomeInicial?: string | null;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [brinco, setBrinco] = useState("");
  const [nome, setNome] = useState(nomeInicial ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  return (
    <PainelCadastro icon={Baby}
      aberto
      titulo="Completar identificação da cria"
      subtitulo={identificacaoAnimal}
      onFechar={onFechar}
      bloqueado={ocupado}
      rodape={fechar =>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" secondary onClick={fechar} disabled={ocupado}>Cancelar</Button>
          <Button type="submit" form="identificar-cria" disabled={ocupado}>
            Salvar identificação
          </Button>
        </div>
      }
    >
      <form
        id="identificar-cria"
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ocupado) return;
          if (!propriedadeId) {
            setErro("Selecione o sítio atual da cria.");
            return;
          }
          setOcupado(true);
          setErro(null);
          reqV4(`/reproducao/crias/${animalId}/identificacao`, {
            propriedadeId,
            brinco,
            nome: nome || undefined,
          })
            .then(onSalvo)
            .catch((e) => setErro(e.message))
            .finally(() => setOcupado(false));
        }}
      >
        <ErrorBox erro={erro} />
        
        <CampoFormulario
          id="cria-brinco-definitivo"
          rotulo="Brinco definitivo"
          obrigatorio
        >
          {(p) => (
            <input
              {...p}
              className={classeInput}
              required
              maxLength={39}
              value={brinco}
              onChange={(e) => setBrinco(e.target.value)}
            />
          )}
        </CampoFormulario>
        <CampoFormulario id="cria-nome-definitivo" rotulo="Nome (opcional)">
          {(p) => (
            <input
              {...p}
              className={classeInput}
              maxLength={120}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          )}
        </CampoFormulario>
      </form>
    </PainelCadastro>
  );
}
