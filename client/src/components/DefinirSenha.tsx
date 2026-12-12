/* Tela "Definir senha" — usada em dois deep-links:
 *   /invite/<token>         → pessoa recém-convidada cria a primeira senha
 *   /reset-password/<token> → redefinição de senha (reset)
 *
 * Ao concluir, o backend já devolve uma sessão pronta (token + usuário) e
 * `onPronto` entra direto no app — mesmo padrão do Login (sem reload). */

import { FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { validarConvite, validarReset, aceitarConvite, redefinirSenha } from "../api/auth";
import type { UsuarioSessao } from "../lib/auth";
import { CampoSenha } from "./CampoSenha";
import { EntradaAutenticacao, LinkAcesso } from "./auth/ControlesAutenticacao";
import { LayoutAutenticacao } from "./auth/LayoutAutenticacao";

export function DefinirSenha({
  modo,
  token,
  onPronto,
}: {
  modo: "convite" | "senha";
  token: string;
  onPronto: (token: string, usuario: UsuarioSessao) => void;
}) {
  const [nome, setNome] = useState<string | null>(null);
  const contexto = `${modo}:${token}`;
  const contextoAtual = useRef(contexto);
  contextoAtual.current = contexto;
  const [validacao, setValidacao] = useState<{ contexto: string; estado: "carregando" | "valido" | "invalido" | "erro" }>({ contexto, estado: "carregando" });
  const [tentativa, setTentativa] = useState(0);
  const [senha, setSenha] = useState("");
  const [senha2, setSenha2] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const emCurso = useRef(false);
  const geracao = useRef(0);
  const erroRef = useRef<HTMLDivElement>(null);
  const validacaoErroRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (erro) erroRef.current?.focus(); }, [erro]);

  useEffect(() => {
    let vivo = true;
    geracao.current++;
    setValidacao({ contexto, estado: "carregando" });
    setNome(null); setSenha(""); setSenha2(""); setErro(null); setEnviando(false); emCurso.current = false;
    const pedido = modo === "convite" ? validarConvite(token) : validarReset(token);
    pedido
      .then((dados) => {
        if (!vivo) return;
        if ("nome" in dados) setNome(dados.nome);
        setValidacao({ contexto, estado: "valido" });
      })
      .catch((falha: unknown) => {
        if (!vivo) return;
        const status = falha && typeof falha === "object" && "status" in falha ? falha.status : undefined;
        setValidacao({ contexto, estado: status === 404 ? "invalido" : "erro" });
      });
    return () => { vivo = false; geracao.current++; };
  }, [modo, token, contexto, tentativa]);

  const estado = validacao.contexto === contexto ? validacao.estado : "carregando";
  useEffect(() => { if (estado === "erro" || estado === "invalido") validacaoErroRef.current?.focus(); }, [estado]);
  const senhaCurta = senha.length > 0 && senha.length < 8;
  const senhasDivergentes = senha2.length > 0 && senha !== senha2;
  const podeEnviar = estado === "valido" && senha.length >= 8 && senha === senha2 && !enviando;

  const submeter = async (e: FormEvent) => {
    e.preventDefault();
    if (!podeEnviar || emCurso.current) return;
    const contextoEnvio = contexto;
    const geracaoEnvio = geracao.current;
    emCurso.current = true;
    setEnviando(true);
    setErro(null);
    try {
      const r = modo === "convite" ? await aceitarConvite(token, senha) : await redefinirSenha(token, senha);
      if (contextoAtual.current !== contextoEnvio || geracao.current !== geracaoEnvio) return;
      onPronto(r.token, r.usuario);
    } catch (err) {
      if (contextoAtual.current !== contextoEnvio || geracao.current !== geracaoEnvio) return;
      setErro(err instanceof Error ? err.message : "Falha ao definir a senha.");
      emCurso.current = false;
      setEnviando(false);
    }
  };

  const tituloFluxo = modo === "convite" ? "Criar sua senha" : "Redefinir senha";

  return (
    <LayoutAutenticacao
      titulo={estado === "invalido" ? "Link indisponível" : tituloFluxo}
      retorno={<LinkAcesso destino="voltar" />}
      descricao={estado === "valido" && modo === "convite" && nome ? `Bem-vindo, ${nome.split(" ")[0]}.` : undefined}
    >
      {estado === "carregando" && (
        <div className="auth-estado">
          <p role="status" className="auth-ajuda">Verificando seu link… Aguarde antes de definir a senha.</p>
        </div>
      )}
      {estado === "erro" && (
        <div className="auth-estado">
          <p ref={validacaoErroRef} tabIndex={-1} role="alert" className="auth-erro">
            Não foi possível verificar o link agora. Confira sua conexão e tente novamente.
          </p>
          <Button type="button" className="auth-acao" onClick={() => setTentativa((n) => n + 1)}>
            Tentar novamente
          </Button>
        </div>
      )}
      {estado === "invalido" && (
        <div className="auth-estado">
          <p ref={validacaoErroRef} tabIndex={-1} role="alert" className="auth-erro">
            Este link é inválido, expirou ou já foi utilizado.
          </p>
          {modo === "senha" && (
            <a className="auth-acao" href="/forgot-password">Solicitar nova recuperação</a>
          )}
        </div>
      )}
      {estado === "valido" && (
        <form onSubmit={submeter} className="auth-formulario">
          <div className="auth-campo">
            <Label htmlFor="ds-senha" className="auth-rotulo">Nova senha</Label>
            <EntradaAutenticacao tipo="senha">
              <CampoSenha
                id="ds-senha"
                autoFocus
                autoComplete="new-password"
                maxLength={128}
                required
                aria-describedby={senhaCurta ? "ds-senha-dica" : undefined}
                disabled={enviando}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className="auth-input"
              />
            </EntradaAutenticacao>
            {senhaCurta && <p id="ds-senha-dica" className="auth-dica">Mínimo 8 caracteres.</p>}
          </div>
          <div className="auth-campo">
            <Label htmlFor="ds-senha2" className="auth-rotulo">Repita a senha</Label>
            <EntradaAutenticacao tipo="senha">
              <CampoSenha
                id="ds-senha2"
                autoComplete="new-password"
                maxLength={128}
                required
                aria-invalid={senhasDivergentes || undefined}
                aria-describedby={senhasDivergentes ? "ds-senha2-erro" : undefined}
                disabled={enviando}
                value={senha2}
                onChange={(e) => setSenha2(e.target.value)}
                className="auth-input"
              />
            </EntradaAutenticacao>
            {senhasDivergentes && <p id="ds-senha2-erro" className="auth-dica auth-dica-erro">As senhas não coincidem.</p>}
          </div>
          {erro && <div ref={erroRef} tabIndex={-1} role="alert" className="auth-erro">{erro}</div>}
          <Button type="submit" disabled={!podeEnviar} className="auth-acao">
            {enviando ? "Salvando…" : "Salvar e entrar"}
          </Button>
        </form>
      )}
    </LayoutAutenticacao>
  );
}
