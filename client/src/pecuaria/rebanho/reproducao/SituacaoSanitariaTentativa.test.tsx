// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SituacaoSanitariaTentativa, type SituacaoSanitaria } from "./SituacaoSanitariaTentativa";
afterEach(cleanup);
const base: SituacaoSanitaria = { animalId:"a", data:"2026-10-13", tipo:"IA", propriedadeId:1, propriedadeNome:"Fazenda", cobertura:"INCOMPLETA", avaliacao:"SEM_ALERTAS", revisaoSanitaria:"rev", alertas:[], ocorrencias:[], aplicacoes:[], carencias:null };
const props = { carregando:false, erro:false, onRepetir:vi.fn(), ciencia:false, onCiencia:vi.fn(), alterada:false };
it("distingue cobertura incompleta, bloqueio e detalhe de prazo no dia", () => {
  const dados: SituacaoSanitaria = { ...base, avaliacao:"BLOQUEIO", alertas:[{ id:"1", efeito:"BLOQUEAR", motivo:"Regra vigente", origem:"REGRA_ATUAL_SITIO" }], ocorrencias:[{ id:"o", nome:"Ocorrência A", inicio:"2026-10-01", fim:null, situacao:"ATIVA" }], carencias:{ leite:{ estado:"CONHECIDO", ate:"2026-10-13T15:00:00Z", precisaoAproximada:false, situacao:"NO_DIA" }, carne:{ estado:"NAO_INFORMADO" }, revisaoLeitePendente:false, revisaoAdministracaoPendente:true } };
  render(<SituacaoSanitariaTentativa {...props} dados={dados} />);
  expect(screen.getByText(/Informações incompletas/)).toBeTruthy();
  expect(screen.getByText(/Registro impedido/)).toBeTruthy();
  expect(screen.queryByRole("switch")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name:"Ver detalhes sanitários" }));
  expect(screen.getByText(/horário da tentativa não informado/)).toBeTruthy();
  expect(screen.getByText(/Prazo não informado/)).toBeTruthy();
  expect(screen.getByText(/Administração pendente/)).toBeTruthy();
});
it("não apresenta detalhes restritos e permite ciência de aviso", () => {
  const dados: SituacaoSanitaria = { ...base, cobertura:"RESTRITA", avaliacao:"AVISO", alertas:[{ id:"x", efeito:"ALERTAR", motivo:"Confirme a ciência", origem:"REGRA_ATUAL_SITIO" }] };
  render(<SituacaoSanitariaTentativa {...props} dados={dados} />);
  expect(screen.getByText(/Detalhes sanitários restritos/)).toBeTruthy();
  expect(screen.queryByRole("button", { name:"Ver detalhes sanitários" })).toBeNull();
  fireEvent.click(screen.getByRole("switch"));
  expect(props.onCiencia).toHaveBeenCalledWith(true);
});
it("não apresenta horário estimado como horário conhecido", () => {
  const dados: SituacaoSanitaria = { ...base, carencias:{ leite:{ estado:"CONHECIDO", ate:"2026-10-14T02:59:59Z", precisaoAproximada:true, situacao:"NO_DIA" }, carne:{ estado:"NENHUMA" }, revisaoLeitePendente:false, revisaoAdministracaoPendente:false } };
  render(<SituacaoSanitariaTentativa {...props} dados={dados} />);
  fireEvent.click(screen.getByRole("button", { name:"Ver detalhes sanitários" }));
  const prazo = screen.getByText(/horário da aplicação não informado/);
  expect(prazo.textContent).toContain("13/10/2026");
  expect(prazo.textContent).not.toContain("23:59");
});

it("oculta a consulta sem ocorrência e distingue falha com recuperação", () => {
  const { rerender } = render(<SituacaoSanitariaTentativa {...props} dados={base} />);
  expect(screen.queryByText(/Nenhum aviso de regra sanitária/)).toBeNull();
  expect(screen.queryByRole("region", { name: "Situação sanitária na data do fato" })).toBeNull();
  expect(screen.queryByRole("heading")).toBeNull();
  expect(screen.queryByRole("switch")).toBeNull();
  rerender(<SituacaoSanitariaTentativa {...props} erro dados={null} />);
  expect(screen.getByRole("alert").textContent).toContain("Não foi possível consultar");
  fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(props.onRepetir).toHaveBeenCalled();
});
