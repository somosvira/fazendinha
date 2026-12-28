import { useEffect, useState } from "react";
import { ErrorBox } from "../financeiro/financeiro-ui";
import { LeiloesApiError, type PropostaDetalhe, type linkDocumento } from "./api";

type Documento = PropostaDetalhe["documentos"][number];
type Link = typeof linkDocumento;
const TIPO_DOC: Record<string, string> = { NOTA_LEILAO: "Nota de leilão", CONTRATO: "Contrato", CARTA_ARREMATE: "Carta de arremate", BOLETO: "Boleto", CONFIRMACAO: "Confirmação", OUTRO: "Documento" };

export const rotuloDocumento = (d: Documento) => TIPO_DOC[d.tipo ?? ""] ?? d.nome;

export function DocumentoProposta({ documentos, verValores, link }: {
  documentos: Documento[];
  verValores: boolean;
  link: Link;
}) {
  const [id, selecionar] = useState<string>();
  const atual = documentos.find((d) => d.id === id) ?? documentos[0];
  return <aside className="lei-painel-doc" aria-label="Documentos recebidos">
    {documentos.length > 1 && <div className="lei-abas-doc">{documentos.map((d) =>
      <button key={d.id} type="button" aria-pressed={d.id === atual.id} onClick={() => selecionar(d.id)}>{rotuloDocumento(d)}</button>)}</div>}
    {!verValores ? <p className="lei-doc-vazio">Seu acesso não mostra valores, por isso o documento fica oculto.</p>
      : atual ? <Arquivo key={atual.id} documento={atual} link={link} />
        : <p className="lei-doc-vazio">Nenhum documento disponível para esta proposta.</p>}
  </aside>;
}

// Cada aba tem sua própria consulta. Uma resposta tardia de outra aba não pode
// substituir o arquivo selecionado nem exibir avisos do documento anterior.
function Arquivo({ documento, link }: { documento: Documento; link: Link }) {
  const [arquivo, setArquivo] = useState<Awaited<ReturnType<Link>>>();
  const [erro, setErro] = useState<string>();
  useEffect(() => {
    let ativo = true;
    link(documento.id).then((r) => { if (ativo) setArquivo(r); }).catch((e) => {
      if (ativo) setErro(e instanceof LeiloesApiError ? e.message : "Não foi possível abrir o documento.");
    });
    return () => { ativo = false; };
  }, [documento.id, link]);
  if (erro) return <ErrorBox erro={erro} />;
  if (!arquivo) return <p className="lei-doc-vazio">Abrindo o documento…</p>;
  return <>
    {arquivo.mimeType === "application/pdf"
      ? <iframe className="lei-folha-doc" src={arquivo.url} title={arquivo.nome} />
      : <img className="lei-folha-doc" src={arquivo.url} alt={`Documento ${arquivo.nome}`} />}
    <a className="mt-2 inline-block text-sm text-primary underline" href={arquivo.url} target="_blank" rel="noreferrer">Abrir {documento.nome} em outra aba</a>
  </>;
}
