import { useId, useState, type CSSProperties } from "react";
import { ArrowRight, CalendarDays, ChevronDown, ChevronRight, ClipboardCheck, HeartPulse, Info, Syringe } from "lucide-react";
import { BezerroIcon } from "@/components/icons/BezerroIcon";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatBRDateISO } from "@/lib/hoje";
import { diferencaDiasParto, situacaoPrevisaoParto } from "./previsao-parto-api";
import "./fase-atual.css";

const fases = [
  { id: 0, titulo: "Vazia", Icone: ClipboardCheck, texto: "Exames, restrições e preparo para a tentativa." },
  { id: 1, titulo: "Tentativa e diagnóstico", Icone: Syringe, texto: "Tentativas e resultados dos diagnósticos." },
  { id: 2, titulo: "Gestação", Icone: HeartPulse, texto: "Confirmação, acompanhamento e previsão de parto." },
  { id: 3, titulo: "Parto e pós-parto", Icone: BezerroIcon, texto: "Nascimento, crias e cuidados com a matriz." },
] as const;

type Fase = typeof fases[number]["id"];
type Props = {
  situacao: string;
  contexto?: string;
  fase: Fase | null;
  tentativas: number | string;
  partos: number | string;
  hoje: string;
  manejo: string;
  data?: string | null;
  previsaoParto?: boolean;
  acao?: string;
  onAcao?: () => void;
  onPrevisao?: () => void;
  onTentativas: () => void;
  onPartos: () => void;
  onFase: (fase: Fase) => void;
};

function Ajuda({ fase, situacao, onFase }: Props) {
  const [aberto, abrir] = useState(false);
  return <Dialog open={aberto} onOpenChange={abrir}>
    <DialogTrigger asChild>
      <Button type="button" variant="outline" size="icon" className="ajuda" aria-label="Entenda as fases"><Info /></Button>
    </DialogTrigger>
    <DialogContent aria-describedby={undefined}>
      <DialogHeader><DialogTitle>Como ler o círculo</DialogTitle></DialogHeader>
      <dl className="grid grid-cols-2 gap-3 rounded-lg bg-muted p-3 text-sm">
        <div><dt>Situação no centro</dt><dd className="font-bold">{situacao}</dd></div>
        <div><dt>Fase em verde</dt><dd className="font-bold">{fase === null ? "Não definida" : fases[fase].titulo}</dd></div>
      </dl>
      <div className="grid gap-2">
        {fases.map(({ id, titulo, Icone, texto }) =>
          <Button type="button" variant="outline" key={id} aria-current={id === fase ? "step" : undefined}
            className="h-auto justify-start whitespace-normal p-3 text-left aria-[current=step]:bg-accent"
            onClick={() => { abrir(false); onFase(id); }}>
            <Icone aria-hidden /><span className="flex-1"><b className="block text-foreground">{titulo}</b>{texto}</span><ChevronRight aria-hidden />
          </Button>)}
      </div>
      <Collapsible className="rounded-lg border">
        <CollapsibleTrigger asChild>
          <Button type="button" variant="ghost" className="group h-auto w-full justify-between whitespace-normal p-3 text-left">
            Situações, aptidão e protocolo<ChevronDown className="group-data-[state=open]:rotate-180" aria-hidden />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-2 border-t p-3 text-sm">
          <p><b>Desconhecida.</b> Ainda não há informação suficiente para definir a situação.</p>
          <p><b>Vazia.</b> Sem gestação, inclusive após um parto, perda ou diagnóstico negativo.</p>
          <p><b>Aguardando diagnóstico.</b> Há uma tentativa sem resultado conclusivo.</p>
          <p><b>Gestante.</b> A gestação foi confirmada.</p>
          <p><b>Aptidão.</b> Indica se a matriz está apta para uma tentativa. A avaliação pode estar pendente.</p>
          <p><b>Em protocolo.</b> A matriz participa de um manejo programado. Acompanhe as etapas em Protocolos.</p>
        </CollapsibleContent>
      </Collapsible>
    </DialogContent>
  </Dialog>;
}

// O mesmo recorte define o desenho e a área clicável de cada botão.
const arco = "M 98 9 A 7 7 0 0 0 90.3 2.48 A 98 98 0 0 0 2.48 90.3 A 7 7 0 0 0 9 98 H 33.6 A 7 7 0 0 0 40.6 92 A 60 60 0 0 1 92 40.6 A 7 7 0 0 0 98 33.6 Z";

function Circulo({ fase, onFase, situacao, contexto }: Props) {
  const [dica, mostrar] = useState<Fase | null>(null);
  const recorte = "fase-" + useId().replace(/:/g, "");
  return <div className="roda">
    <svg className="recorte" aria-hidden="true"><defs>
      <clipPath id={recorte} clipPathUnits="objectBoundingBox"><path transform="scale(.01)" d={arco} /></clipPath>
    </defs></svg>
    {fases.map(({ id, titulo, Icone }) =>
      <button key={id} type="button" className={`setor q${id}${id === fase ? " on" : ""}`}
        style={{ "--giro": id * 90 + "deg", clipPath: "url(#" + recorte + ")" } as CSSProperties}
        onMouseEnter={() => mostrar(id)} onMouseLeave={() => mostrar(null)}
        onFocus={e => { if (e.currentTarget.matches(":focus-visible")) mostrar(id); }} onBlur={() => mostrar(null)}
        onKeyDown={e => { if (e.key === "Escape") mostrar(null); }}
        onClick={() => { mostrar(null); onFase(id); }}
        aria-label={"Fase · " + titulo} aria-current={id === fase ? "step" : undefined}>
        <svg className="borda-foco" aria-hidden="true" viewBox="0 0 100 100">
          <path d={arco} fill="none" vectorEffect="non-scaling-stroke" />
        </svg>
        <Icone className="icone-fase" aria-hidden />
      </button>)}
    <div className={situacao.length > 10 ? "miolo long" : "miolo"}>
      <b>{situacao}</b>{contexto && <small>{contexto}</small>}
    </div>
    {dica !== null && <span role="tooltip" className="legenda">{fases[dica].titulo}</span>}
  </div>;
}

function ProximoManejo({ manejo, data, hoje, previsaoParto, onPrevisao }: Props) {
  const dias = data ? diferencaDiasParto(data, hoje) : NaN;
  if (!data || !Number.isFinite(dias)) return <div className="proximo sem-data" aria-label="Próximo manejo">
    <div><CalendarDays size={16} aria-hidden />Próximo manejo</div>
    <b>{manejo}</b>
  </div>;
  const titulo = dias < 0 ? (previsaoParto ? "Após a previsão" : "Em atraso") : dias === 0 ? "Prazo" : dias === 1 ? "Falta" : "Faltam";
  const valor = dias === 0 ? "Hoje" : Math.abs(dias) + (Math.abs(dias) === 1 ? " dia" : " dias");
  const formatada = formatBRDateISO(data.slice(0, 10));
  const dia = <time dateTime={data} aria-label={formatada}>{formatada.slice(0, 6)}<span className="seculo">{formatada.slice(6, 8)}</span>{formatada.slice(8)}</time>;
  return <dl className="proximo agendado" aria-label="Próximo manejo">
    <div>
      <dt>{manejo === "Reconfirmação" ? <><span className="acao-longa">{manejo}</span><span className="acao-curta">Reconfirmar</span></> : manejo}</dt>
      <dd>{onPrevisao
        ? <button className="consultar-data" type="button" aria-label={formatada} title="Consultar previsão" onClick={onPrevisao}>{dia}</button>
        : dia}</dd>
    </div>
    <div className={"prazo " + (dias < 0 ? "atraso" : dias === 0 ? "hoje" : "")}
      title={previsaoParto ? situacaoPrevisaoParto(data, hoje).texto : undefined}>
      <dt>{titulo}</dt><dd>{valor}</dd>
    </div>
  </dl>;
}

export function FaseAtual(props: Props) {
  return <section className="repro-fase-atual" id="acompanhamento-reprodutivo" aria-label="Situação atual">
    <div className="figura-fase">
      <div className="ftitulo"><h2>Fase atual</h2><Ajuda {...props} /></div>
      <Circulo {...props} />
    </div>
    <div className="medidas">
      <button type="button" onClick={props.onTentativas}><b>{props.tentativas}</b><span>Tentativas no ciclo</span></button>
      <button type="button" onClick={props.onPartos}><b>{props.partos}</b><span>Partos da matriz</span></button>
    </div>
    <ProximoManejo {...props} />
    {props.acao && props.onAcao && <Button type="button" className="cta" onClick={props.onAcao}>
      {props.acao}<ArrowRight aria-hidden />
    </Button>}
  </section>;
}
