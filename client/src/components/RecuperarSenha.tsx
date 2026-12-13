import { FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { solicitarRecuperacao } from "../api/auth";
import { EntradaAutenticacao, LinkAcesso, type NavegacaoAcesso } from "./auth/ControlesAutenticacao";
import { LayoutAutenticacao } from "./auth/LayoutAutenticacao";

export function RecuperarSenha({ emailInicial = "", onAlterarEmail, onNavegar }: NavegacaoAcesso = {}) {
  const [email, setEmail] = useState(emailInicial);
  const [enviando, setEnviando] = useState(false);
  const [concluido, setConcluido] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const emCurso = useRef(false);
  const erroRef = useRef<HTMLParagraphElement>(null);
  const confirmacaoRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (erro) erroRef.current?.focus(); }, [erro]);
  useEffect(() => { if (concluido) confirmacaoRef.current?.focus(); }, [concluido]);

  const navegar = onNavegar && (() => onNavegar(email));

  const submeter = async (event: FormEvent) => {
    event.preventDefault();
    if (!email.trim() || emCurso.current || concluido) return;
    emCurso.current = true;
    setEnviando(true);
    setErro(null);
    try {
      const resposta = await solicitarRecuperacao(email.trim().toLowerCase());
      setMensagem(resposta);
      setConcluido(true);
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível enviar a solicitação.");
    } finally {
      emCurso.current = false;
      setEnviando(false);
    }
  };

  return (
    <LayoutAutenticacao
      titulo={concluido ? "Confira seu e-mail" : "Recuperar senha"}
      retorno={!concluido && <LinkAcesso destino="voltar" navegar={navegar} />}
      descricao={concluido ? undefined : "Informe seu e-mail de acesso. Se a conta existir, enviaremos um link de uso único."}
    >
      {concluido ? (
        <div className="auth-estado">
          <p ref={confirmacaoRef} tabIndex={-1} className="auth-ajuda">
            {mensagem} Verifique também a caixa de spam.
          </p>
          <LinkAcesso destino="entrar" navegar={navegar} />
          <button type="button" className="auth-link auth-link-retorno" onClick={() => {
            setEmail("");
            onAlterarEmail?.("");
            setConcluido(false);
          }}>
            Usar outro e-mail
          </button>
        </div>
      ) : (
        <form onSubmit={submeter} className="auth-formulario">
          <div className="auth-campo">
            <label htmlFor="recuperacao-email" className="auth-rotulo">E-mail</label>
            <EntradaAutenticacao tipo="email">
              <Input
                id="recuperacao-email"
                type="email"
                autoFocus
                autoComplete="email"
                placeholder="voce@fazenda.com.br"
                maxLength={254}
                required
                value={email}
                disabled={enviando}
                onChange={(event) => {
                  setEmail(event.target.value);
                  onAlterarEmail?.(event.target.value);
                }}
                className="auth-input"
              />
            </EntradaAutenticacao>
          </div>
          {erro && <p ref={erroRef} tabIndex={-1} role="alert" className="auth-erro">{erro}</p>}
          <Button type="submit" disabled={!email || enviando} className="auth-acao">
            {enviando ? "Enviando…" : "Enviar link de recuperação"}
          </Button>
        </form>
      )}
    </LayoutAutenticacao>
  );
}
