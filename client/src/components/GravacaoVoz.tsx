/* Barra de gravação do assistente no app: as ondas seguem o volume do microfone e
 * ganham a cor da marca quando há voz, para a pessoa ver que está sendo ouvida. */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Square, X } from "lucide-react";
import { Button } from "./ui/button";

const BARRAS = 24;
/** Volume (RMS) a partir do qual consideramos que há voz. */
const LIMIAR_VOZ = 0.03;
/** Mantém "Ouvindo…" nas pausas curtas entre palavras. */
const PAUSA_MS = 700;

export function GravacaoVoz({ analisador, segundos, preparando, onCancelar, onParar }: {
  analisador: AnalyserNode | null;
  segundos: number;
  preparando: boolean;
  onCancelar: () => void;
  onParar: () => void;
}) {
  const barras = useRef<(HTMLSpanElement | null)[]>([]);
  const [falando, setFalando] = useState(false);

  useEffect(() => {
    if (!analisador) return;
    const dados = new Uint8Array(analisador.fftSize);
    const niveis = new Array<number>(BARRAS).fill(0);
    let quadro = 0;
    let ultimo = 0;
    let voz = false;
    let ultimaVoz = -Infinity;
    const passo = (t: number) => {
      quadro = requestAnimationFrame(passo);
      if (t - ultimo < 70) return;
      ultimo = t;
      analisador.getByteTimeDomainData(dados);
      let soma = 0;
      for (const v of dados) {
        const x = (v - 128) / 128;
        soma += x * x;
      }
      const rms = Math.sqrt(soma / dados.length);
      niveis.shift();
      niveis.push(Math.min(1, rms * 7));
      niveis.forEach((nivel, i) => {
        const barra = barras.current[i];
        if (barra) barra.style.transform = `scaleY(${Math.max(0.15, nivel)})`;
      });
      if (rms > LIMIAR_VOZ) ultimaVoz = t;
      const agora = t - ultimaVoz < PAUSA_MS;
      if (agora !== voz) {
        voz = agora;
        setFalando(agora);
      }
    };
    quadro = requestAnimationFrame(passo);
    return () => {
      cancelAnimationFrame(quadro);
      setFalando(false);
    };
  }, [analisador]);

  const tempo = `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
  return (
    <div
      className="gravacao-voz"
      data-falando={falando || undefined}
      data-sem-nivel={!analisador && !preparando ? true : undefined}
    >
      <Button type="button" variant="ghost" size="icon" className="gravacao-voz-cancelar" aria-label="Cancelar gravação" onClick={onCancelar}>
        <X size={22} aria-hidden />
      </Button>
      <span className="gravacao-voz-estado" aria-hidden>
        {preparando ? "Abrindo…" : falando ? "Ouvindo…" : "Pode falar"}
      </span>
      <span className="gravacao-voz-ondas" aria-hidden>
        {Array.from({ length: BARRAS }, (_, i) => (
          <span key={i} style={{ "--i": i } as CSSProperties} ref={(el) => { barras.current[i] = el; }} />
        ))}
      </span>
      <span className="gravacao-voz-tempo" aria-hidden>{tempo}</span>
      <span className="sr-only" role="status">
        {preparando ? "Abrindo o microfone." : "Gravando. Toque em Parar quando terminar de falar."}
      </span>
      <Button type="button" size="icon" className="gravacao-voz-parar" aria-label="Parar e transcrever" disabled={preparando} onClick={onParar}>
        <Square size={16} fill="currentColor" aria-hidden />
      </Button>
    </div>
  );
}
