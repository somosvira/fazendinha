// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { alterarControle } from '@/lib/controles.fixture';
import { consultarBezerreiro } from './api';
import { SanidadeBezerreiro } from './ConsultasBezerreiro';

vi.mock('./api', async original => ({
  ...await original<typeof import('./api')>(), consultarBezerreiro: vi.fn(),
}));
vi.mock('../sanidade/FormFatoSanitario', () => ({
  FormFatoSanitario: ({ tipo, animalInicial, fixo, propriedadeId, onSalvo }: {
    tipo: string; animalInicial: string; fixo: boolean; propriedadeId: number; onSalvo: () => void;
  }) => <button onClick={onSalvo}>{[tipo, animalInicial, fixo, propriedadeId].join('/')}</button>,
}));
vi.mock('../sanidade/FormAplicacaoServico', () => ({
  FormAplicacaoServico: ({ animalId, propriedadeId, propriedadeFixa }: { animalId: string; propriedadeId: number; propriedadeFixa?: boolean }) =>
    <p>Aplicação em {animalId} no sítio {propriedadeId}{propriedadeFixa && " fixo"}</p>,
}));

afterEach(() => { cleanup(); vi.resetAllMocks(); });

const registros = Array.from({ length: 101 }, (_, i) => ({
  animalId: 'a' + (i + 1), animal: { brinco: 'B-' + (i + 1), nome: i === 100 ? 'Lua' : null },
  perfil: { lote: { nome: 'Bezerreiro' } },
}));
const vazio = { pagina: 1, total: 0, itens: [] };
const salvar = vi.fn();
const tela = (sitio: number | null = 7, podeLancar = true) =>
  <SanidadeBezerreiro sitio={sitio} revisao={0} podeLancar={podeLancar} aoSalvar={salvar}
    params={new URLSearchParams('de=2025-01-01&ate=2025-01-31&animalId=antigo')} mudar={vi.fn()} />;
const abrir = () => fireEvent.click(screen.getByRole('button', { name: 'Registrar ação sanitária' }));
const continuar = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Continuar' });
function buscar(value: string) {
  fireEvent.change(screen.getByRole('searchbox', { name: /Buscar bezerro/ }), { target: { value } });
}

it('alcança a 101ª participação vigente, invalida a escolha da página anterior e mantém o sítio até salvar', async () => {
  vi.mocked(consultarBezerreiro).mockImplementation(async path => {
    if (path.startsWith('/sanidade')) return vazio;
    const q = new URL(path, location.origin).searchParams;
    const pagina = Number(q.get('pagina')), tamanho = Number(q.get('porPagina'));
    return { pagina, total: registros.length, itens: registros.slice((pagina - 1) * tamanho, pagina * tamanho) };
  });
  render(tela());
  expect(vi.mocked(consultarBezerreiro).mock.calls.every(([path]) => path.startsWith('/sanidade'))).toBe(true);
  abrir();
  fireEvent.click(await screen.findByRole('radio', { name: /B-1(?![0-9])/ }));
  expect(continuar().disabled).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Página 17' }));
  const ultima = await screen.findByRole('radio', { name: /B-101/ });
  expect(consultarBezerreiro).toHaveBeenCalledWith('/participantes?pagina=17&porPagina=6', 7);
  expect(continuar().disabled).toBe(true);
  fireEvent.click(ultima);
  fireEvent.click(continuar());
  fireEvent.click(await screen.findByRole('button', { name: 'exame/a101/true/7' }));
  expect(salvar).toHaveBeenCalledTimes(1);
  abrir();
  await screen.findByRole('radio', { name: /B-1(?![0-9])/ });
  expect(continuar().disabled).toBe(true);
});

it('reinicia a paginação na busca, descarta uma resposta atrasada e encaminha a aplicação sem trocar de animal', async () => {
  let resolver!: (dados: unknown) => void;
  const atrasada = new Promise(resolve => { resolver = resolve; });
  vi.mocked(consultarBezerreiro).mockImplementation(async path => {
    if (path.startsWith('/sanidade')) return vazio;
    if (path.endsWith('busca=Lu')) return atrasada;
    if (path.endsWith('busca=Lua')) return { pagina: 1, total: 1, itens: registros.slice(-1) };
    return { pagina: 1, total: 101, itens: registros.slice(0, 6) };
  });
  render(tela());
  abrir();
  fireEvent.click(await screen.findByRole('button', { name: 'Próxima' }));
  buscar('Lu');
  await waitFor(() => expect(consultarBezerreiro).toHaveBeenCalledWith('/participantes?pagina=1&porPagina=6&busca=Lu', 7));
  buscar('  Lua  ');
  expect(continuar().disabled).toBe(true);
  fireEvent.click(await screen.findByRole('radio', { name: /B-101/ }));
  await act(async () => { resolver({ pagina: 1, total: 1, itens: [registros[0]] }); });
  expect(screen.queryByRole('radio', { name: /B-1(?![0-9])/ })).toBeNull();
  await alterarControle(screen.getByLabelText('Ação'), { target: { value: 'aplicacao' } });
  fireEvent.click(continuar());
  expect(await screen.findByText('Aplicação em a101 no sítio 7 fixo')).toBeTruthy();
});

it('explica onde acompanhar o protocolo apenas durante a seleção dessa ação', async () => {
  vi.mocked(consultarBezerreiro).mockResolvedValue(vazio);
  render(tela());
  abrir();
  const ajuda = /Acompanhe as tarefas em Sanidade → Agenda/;
  expect(screen.queryByText(ajuda)).toBeNull();
  await alterarControle(screen.getByLabelText('Ação'), { target: { value: 'protocolo' } });
  expect(screen.getByText(ajuda).textContent).toContain('O histórico mostra exames, ocorrências e aplicações.');
  await alterarControle(screen.getByLabelText('Ação'), { target: { value: 'ocorrencia' } });
  expect(screen.queryByText(ajuda)).toBeNull();
});

it('distingue falha de lista vazia, permite tentar novamente e descarta a seleção ao mudar sítio ou permissão', async () => {
  let falhar = true;
  vi.mocked(consultarBezerreiro).mockImplementation(async (path, sitio) => {
    if (path.startsWith('/sanidade')) return vazio;
    if (falhar) throw new Error('Leitura interrompida');
    return sitio === 7 ? { pagina: 1, total: 1, itens: [registros[0]] } : vazio;
  });
  const { rerender } = render(tela());
  abrir();
  await screen.findByText('Leitura interrompida');
  expect(continuar().disabled).toBe(true);
  falhar = false;
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  fireEvent.click(await screen.findByRole('radio', { name: /B-1(?![0-9])/ }));
  rerender(tela(8));
  expect(screen.queryByRole('dialog')).toBeNull();
  abrir();
  await screen.findByText('Nenhum resultado encontrado.');
  expect(continuar().disabled).toBe(true);
  rerender(tela(8, false));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Registrar ação sanitária' })).toBeNull();
  rerender(tela(null));
  expect(screen.queryByRole('button', { name: 'Registrar ação sanitária' })).toBeNull();
});
