import { useEffect, useRef } from "react";
import { House, Layers } from "lucide-react";
/* Rio Novo — seletor de propriedade/sítio (context switcher de fazenda).
 *
 * Fonte única de contexto de workspace. No layout novo (handoff "Shell") ele mora
 * no TOPO da sidebar, logo abaixo da marca — trocar de fazenda é raro, mas muda
 * TODOS os dados exibidos, então fica sempre visível e discreto (padrão Slack/Linear).
 * Lista os sítios REAIS (tabela Propriedade), permite trocar de sítio ou ver
 * Todos os sítios e, para quem administra, leva ao cadastro em Configurações > Sítios
 * via "Gerenciar sítios".
 *
 * Migrado do Header.tsx para cá quando o switcher desceu para a sidebar. Usa o
 * primitivo shadcn `DropdownMenu` (Radix): outside-click, Escape e foco de graça. */

import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { listarPropriedades, usePropriedades } from "../api/propriedades";
import { EsqueletoLinhas } from "./Esqueleto";

/** Nome da visão que soma todos os sítios (antes "Consolidado"). */
export const ROTULO_TODOS = "Todos os sítios";

/** Rótulo do escopo atual: o nome do sítio, "Todos os sítios" ou o único sítio da fazenda. */
export function rotuloEscopo(ativos: { id: number; nome: string }[], propAtiva: number | null): string {
  const sitioAtual = propAtiva != null ? ativos.find((p) => p.id === propAtiva) : null;
  return sitioAtual ? sitioAtual.nome : ativos.length >= 2 ? ROTULO_TODOS : ativos[0]?.nome ?? "Fazenda";
}

function Chevron({ className }: { className?: string }) {
  return (
    <svg
      className={cn("h-3 w-3 opacity-70 transition-transform group-data-[state=open]:rotate-180", className)}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/** Conteúdo do menu (opções de sítio) — compartilhado por qualquer trigger. */
function FarmMenuItems({
  propAtiva, onTrocarProp, onGerenciar,
}: {
  propAtiva: number | null;
  onTrocarProp: (id: number | null) => void;
  /** Sem permissão para administrar sítios, o atalho não aparece. */
  onGerenciar?: () => void;
}) {
  const { data: props, loading } = usePropriedades();
  const ativos = props.filter((p) => p.ativo);
  return (
    <>
      <DropdownMenuLabel className="border-b border-border bg-[var(--bg-card-2)] px-3.5 py-2.5 text-sm font-semibold text-ink-3">
        {ativos.length >= 2 ? "Ver dados de" : "Sítio"}
      </DropdownMenuLabel>
      {loading ? (
        <EsqueletoLinhas label="Carregando propriedades" className="px-3.5 py-2.5" />
      ) : (
        <>
          {ativos.length >= 2 && (
            <DropdownMenuItem
              onSelect={() => onTrocarProp(null)}
              className={cn(
                "gap-3 rounded-none border-b border-[var(--rule-soft)] px-3.5 py-2.5 font-sans text-foreground last:border-b-0",
                propAtiva == null && "bg-[var(--bg-card-2)]",
              )}
            >
              <Layers size={16} className="flex-none text-ink-3" aria-hidden />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold text-foreground">{ROTULO_TODOS}</span>
                <span className="text-sm text-ink-3">Soma de {ativos.length} sítios</span>
              </span>
              {propAtiva == null && <span className="font-bold text-lucro" aria-label="atual">✓</span>}
            </DropdownMenuItem>
          )}
          {ativos.map((p) => (
            <DropdownMenuItem
              key={p.id}
              onSelect={() => onTrocarProp(p.id)}
              className={cn(
                "gap-3 rounded-none border-b border-[var(--rule-soft)] px-3.5 py-2.5 font-sans text-foreground last:border-b-0",
                p.id === propAtiva && "bg-[var(--bg-card-2)]",
              )}
            >
              <House size={16} className="flex-none text-ink-3" aria-hidden />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold text-foreground">
                  {p.nome}{p.principal && <span className="text-ink-3"> · principal</span>}
                </span>
                {(p.cidade || p.uf) && (
                  <span className="text-sm text-ink-3">{[p.cidade, p.uf].filter(Boolean).join(" — ")}</span>
                )}
              </span>
              {p.id === propAtiva && <span className="font-bold text-lucro" aria-label="atual">✓</span>}
            </DropdownMenuItem>
          ))}
          {onGerenciar && (
            <DropdownMenuItem
              onSelect={onGerenciar}
              className="gap-3 rounded-none px-3.5 py-2.5 font-sans text-ink-2"
            >
              <span className="text-base" aria-hidden>＋</span>
              <span className="text-sm font-medium">Gerenciar sítios</span>
            </DropdownMenuItem>
          )}
        </>
      )}
    </>
  );
}

/** Variante do app do celular: chip claro na barra de topo, com o mesmo menu de sítios. */
export function AppFarmPicker({ propAtiva, onTrocarProp }: {
  propAtiva: number | null;
  onTrocarProp: (id: number | null) => void;
}) {
  // A escolha fica guardada ao fechar o app: um sítio que deixou de existir volta para Todos.
  const props = useValidarSitioGuardado(propAtiva, onTrocarProp);
  const ativos = props.filter((p) => p.ativo);
  const consolidado = propAtiva == null && ativos.length >= 2;
  const rotulo = rotuloEscopo(ativos, propAtiva);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="app-movel-sitio group" aria-label={`Sítio ativo: ${rotulo}`}>
          {consolidado ? <Layers size={16} aria-hidden /> : <House size={16} aria-hidden />}
          <span>{rotulo}</span>
          <Chevron />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[260px] max-w-[calc(100vw-24px)] rounded-[6px] p-0">
        <FarmMenuItems propAtiva={propAtiva} onTrocarProp={onTrocarProp} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Escopo da página no topo (desktop): mostra de qual sítio são os dados e permite trocar
 *  sem procurar a barra lateral. Em páginas que não dependem do sítio, só informa isso. */
/**
 * Sítio guardado que não existe mais (base recriada, sítio removido) volta para "Todos os
 * sítios"; senão as consultas seguiriam pedindo o sítio antigo e falhando. Confere também
 * os inativos antes de trocar.
 */
function useValidarSitioGuardado(propAtiva: number | null, onTrocarProp: (id: number | null) => void) {
  const { data: props, loading } = usePropriedades();
  const trocar = useRef(onTrocarProp);
  trocar.current = onTrocarProp;
  const semSitioNaLista = !loading && props.length > 0 && propAtiva != null && !props.some((p) => p.id === propAtiva);
  useEffect(() => {
    if (!semSitioNaLista) return;
    let vivo = true;
    listarPropriedades({ incluirInativos: true })
      .then((todos) => { if (vivo && !todos.some((p) => p.id === propAtiva)) trocar.current(null); })
      .catch(() => { /* sem a lista completa, mantém a escolha e deixa a consulta informar o erro */ });
    return () => { vivo = false; };
  }, [semSitioNaLista, propAtiva]);
  return props;
}

export function EscopoSitioTopo({ propAtiva, onTrocarProp, onGerenciar, global }: {
  propAtiva: number | null;
  onTrocarProp: (id: number | null) => void;
  /** Sem permissão para administrar sítios, o atalho não aparece. */
  onGerenciar?: () => void;
  /** Página com cadastros da fazenda inteira: o sítio ativo não muda o que aparece. */
  global?: boolean;
}) {
  // O seletor do topo é o único no desktop: carrega a lista (que alimenta o cache dos
  // nomes) e confere o sítio guardado.
  const ativos = useValidarSitioGuardado(propAtiva, onTrocarProp).filter((p) => p.ativo);
  if (ativos.length < 2) return null;
  if (global) {
    return <span className="app-header-escopo app-header-escopo--global" role="note" title="Os dados desta página valem para todos os sítios">
      <Layers size={16} aria-hidden /><span>Vale para todos os sítios</span>
    </span>;
  }
  const consolidado = propAtiva == null;
  const rotulo = rotuloEscopo(ativos, propAtiva);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="app-header-escopo group" data-consolidado={consolidado ? "" : undefined}
          aria-label={`Sítio ativo: ${rotulo}. Trocar sítio`}>
          {consolidado ? <Layers size={16} aria-hidden /> : <House size={16} aria-hidden />}
          <span className="app-header-escopo-rotulo">{consolidado ? "Dados de" : "Sítio"}</span>
          <strong>{rotulo}</strong>
          <Chevron />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[280px] max-w-[360px] rounded-[6px] p-0">
        <FarmMenuItems propAtiva={propAtiva} onTrocarProp={onTrocarProp} onGerenciar={onGerenciar} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
