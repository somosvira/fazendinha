import { type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { campos, rotuloOpcao, type FiltroBusca } from "./busca-contrato";
import { formatarCriterio, nomeCampo } from "./BuscaAnimaisEditor";

const todos = "__todos__";
const varios = "__varios__";

export function FiltroRapido({
  chave,
  valor,
  fixo,
  aberto,
  opcoes,
  erro,
  alternar,
  aplicar,
  children,
}: {
  chave: string;
  valor?: FiltroBusca;
  fixo?: string;
  aberto: boolean;
  opcoes: string[] | null;
  erro: boolean;
  alternar: (abrir: boolean) => void;
  aplicar: (v?: FiltroBusca) => void;
  children?: ReactNode;
}) {
  const nome = nomeCampo(chave);
  const texto = fixo ?? (valor ? formatarCriterio(chave, valor) : "Todos");
  const resumo = (
    <>
      {chave === "rep" ? (
        <span title={nome}>
          <span className="busca-nome-longo">{nome}</span>
          <span className="busca-nome-curto">Reprodução</span>
        </span>
      ) : (
        <span>{nome}</span>
      )}
      <strong title={texto}>{texto}</strong>
    </>
  );
  if (campos.find((c) => c.chave === chave)?.tipo === "set") {
    const atuais = Array.isArray(valor) ? valor : [];
    const selecionado = fixo ?? (atuais.length > 1 ? varios : (atuais[0] ?? todos));
    const pesquisar = chave === "cat" || chave === "lot";
    return (
      <Select
        disabled={!!fixo}
        open={aberto}
        onOpenChange={alternar}
        value={selecionado}
        onValueChange={(v) => {
          if (v !== varios) aplicar(v === todos ? undefined : [v]);
        }}
      >
        <SelectTrigger aria-label={nome} data-ativo={!!valor}>
          {resumo}
        </SelectTrigger>
        <SelectContent
          aria-label={nome}
          pesquisavel={pesquisar}
          align="start"
          collisionPadding={12}
          className="busca-opcoes-rapidas z-[1450]"
        >
          <SelectItem value={todos}>Todos</SelectItem>
          {atuais.length > 1 && (
            <SelectItem disabled value={varios}>
              {texto}
            </SelectItem>
          )}
          {erro ? (
            <SelectItem disabled value="__erro__">
              Falha ao carregar. Reabra a lista para tentar de novo.
            </SelectItem>
          ) : !opcoes ? (
            <SelectItem disabled value="__carga__">
              Carregando…
            </SelectItem>
          ) : (
            opcoes.map((v) => (
              <SelectItem value={v} key={v}>
                {rotuloOpcao(v)}
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>
    );
  }
  return (
    <Popover open={aberto} onOpenChange={alternar}>
      <PopoverTrigger asChild>
        <Button variant="outline" aria-label={nome} data-ativo={!!valor}>
          {resumo}
          <ChevronDown size={14} />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={nome} align="start" collisionPadding={12} className="busca-intervalo busca-editor z-[1450]">
        {aberto && children}
      </PopoverContent>
    </Popover>
  );
}
