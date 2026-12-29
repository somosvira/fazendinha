import { Suspense, type ReactNode } from "react";
import { EsqueletoFormulario } from "@/components/Esqueleto";
import { LimiteCarregamentoArea } from "@/components/LimiteCarregamentoArea";
import { PainelCadastro } from "./PainelCadastro";

/** O formulário real mantém seu próprio painel. Enquanto o módulo chega, o usuário já pode fechar. */
export function PainelCadastroSobDemanda({ titulo, onFechar, children }: {
  titulo: string; onFechar: () => void; children: ReactNode;
}) {
  const painel = (conteudo: ReactNode) => <PainelCadastro aberto titulo={titulo} onFechar={onFechar} detectarAlteracoes={false}>
    {conteudo}
  </PainelCadastro>;
  return <LimiteCarregamentoArea contexto={titulo} aviso={painel(
    <p role="alert">Não foi possível abrir o formulário. Confira a conexão e recarregue a página para tentar novamente.</p>,
  )}>
    <Suspense fallback={painel(<EsqueletoFormulario label="Carregando formulário" />)}>{children}</Suspense>
  </LimiteCarregamentoArea>;
}
