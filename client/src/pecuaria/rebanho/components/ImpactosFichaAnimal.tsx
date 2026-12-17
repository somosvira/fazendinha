import { Archive, MapPin, Tags, Target, type LucideIcon } from "lucide-react";
import { formatarDataBR, rotuloAptidao, rotuloPapelReprodutivo, rotuloTipoBaixa } from "../lib/rotulos";
import { DadoReprodutivo, GradeReprodutiva } from "../reproducao/GradeReprodutiva";
import type { AnimalFicha } from "../types";

type Vigencia = { desde: string; ate: string | null };

function RetomarVigencia<T extends Vigencia>({ historico, titulo, icone, rotulo }: {
  historico: T[];
  titulo: string;
  icone: LucideIcon;
  rotulo: (registro: T) => React.ReactNode;
}) {
  // A ficha já vem na ordem usada pelo serviço para desfazer, inclusive no mesmo dia.
  const indice = historico.findIndex(item => item.ate == null);
  const atual = historico[indice];
  const anterior = indice >= 0 ? historico[indice + 1] : undefined;
  const dado = (registro?: T) => registro ? <>
    {rotulo(registro)}
    <span className="mt-1 block text-sm font-normal text-muted-foreground">Desde {formatarDataBR(registro.desde)}</span>
  </> : "Indisponível";
  return <GradeReprodutiva titulo={titulo} icone={icone}>
    <DadoReprodutivo rotulo="Atual">{dado(atual)}</DadoReprodutivo>
    <DadoReprodutivo rotulo="Será retomada" destaque>{dado(anterior)}</DadoReprodutivo>
  </GradeReprodutiva>;
}

export function ImpactoMovimentacao({ animal }: { animal: AnimalFicha }) {
  return <RetomarVigencia titulo="Localização" icone={MapPin} historico={animal.historicoLocalizacoes}
    rotulo={item => [item.propriedade?.nome, item.lote?.nome].filter(Boolean).join(" · ") || "Sem localização informada"} />;
}

export function ImpactoFinalidade({ animal }: { animal: AnimalFicha }) {
  return <RetomarVigencia titulo="Finalidade" icone={Target} historico={animal.historicoDestinos}
    rotulo={item => <>
      {rotuloAptidao(item.aptidao)}
      {animal.sexo === "F" && <span className="mt-1 block text-sm font-normal">
        Papel no início da vigência · {item.papelReprodutivo ? rotuloPapelReprodutivo(item.papelReprodutivo) : "Não informado"}
      </span>}
    </>} />;
}

export function ImpactoCategoria({ animal }: { animal: AnimalFicha }) {
  return <GradeReprodutiva titulo="Categoria" icone={Tags}>
    <DadoReprodutivo rotulo="Manual">{animal.categoria?.nome ?? "Sem categoria"}</DadoReprodutivo>
    <DadoReprodutivo rotulo="Calculada" destaque>{animal.categoriaCalculada?.nome ?? "Sem categoria"}</DadoReprodutivo>
  </GradeReprodutiva>;
}

export function BaixaOriginal({ baixa }: { baixa: AnimalFicha["baixa"] }) {
  return baixa ? <GradeReprodutiva titulo="Baixa original" icone={Archive}>
    <DadoReprodutivo rotulo="Data">{formatarDataBR(baixa.data)}</DadoReprodutivo>
    <DadoReprodutivo rotulo="Tipo">{rotuloTipoBaixa(baixa.tipo)}</DadoReprodutivo>
  </GradeReprodutiva> : <p>Dados da baixa indisponíveis.</p>;
}
