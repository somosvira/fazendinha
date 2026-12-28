// Mockup: conferência de uma proposta de arremate. Dados FICTÍCIOS, no formato descrito nos regulamentos
// públicos (lance por parcela, plano 2+2+2+2+2+20, comissão de 8% à vista, reserva de domínio).
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const PLANO = [
    { qtd: 2, venc: "28/11/2026", rotulo: "à vista" },
    { qtd: 2, venc: "28/12/2026", rotulo: "30 dias" },
    { qtd: 2, venc: "27/01/2027", rotulo: "60 dias" },
    { qtd: 2, venc: "26/02/2027", rotulo: "90 dias" },
    { qtd: 2, venc: "28/03/2027", rotulo: "120 dias" },
    { qtd: 20, venc: "28/04/2027 a 28/11/2028", rotulo: "mensais" },
  ];

  const CENARIOS = {
    completa: {
      titulo: "Conferir arremate · Aurora FIV do Cedro",
      recebido: "Recebido por e-mail hoje às 08:14 · de nf@valedocedroleiloes.com.br",
      docs: ["Nota de leilão 004812.pdf", "E-mail de confirmação"],
      avisos: [
        { tipo: "info", txt: "Juntamos 2 documentos do mesmo arremate (mesma casa, data e lote): a nota de leilão e o e-mail de confirmação." },
        { tipo: "info", txt: "Remetente autenticado (SPF e DKIM ok) e na sua lista de casas." },
      ],
      leilao: { nome: "Leilão Elite Genética Vale do Cedro", data: "28/11/2026", lote: "12", leiloeira: "Leilões Vale do Cedro", leiloeiraNota: "Cadastrada (CNPJ confere)", vendedor: "Fazenda Vale do Cedro", nota: "004812" },
      animal: { nome: "Aurora FIV do Cedro", registro: "VCED 1287", sexo: "Fêmea", nasc: "14/03/2023", origens: { nasc: "catalogo" } },
      lance: 18000, parcelas: 30, comissao: 8,
      socios: [
        { nome: "Nós · Fazenda Boa Vista", doc: "CPF ***.456.789-**", pct: 50, match: "Reconhecido pelo CPF cadastrado", tipo: "ok" },
        { nome: "João Batista Ferreira", doc: "CPF ***.111.222-**", pct: 25, match: "Sócio cadastrado", tipo: "ok" },
        { nome: "Agropecuária Serra Azul Ltda", doc: "CNPJ **.***.***/0001-**", pct: 25, match: "Novo · será cadastrado como sócio", tipo: "atencao" },
      ],
      campos: {},
      fica: "No nosso sítio (Sítio Boa Vista)",
    },
    pendencias: {
      titulo: "Conferir arremate · lote 31",
      recebido: "Foto enviada pelo celular ontem às 19:40",
      docs: ["Foto da nota (IMG_2231.jpg)"],
      avisos: [
        { tipo: "atencao", txt: "2 campos precisam da sua revisão: o registro lido na foto não bate com o catálogo, e a data de nascimento não aparece no documento." },
      ],
      leilao: { nome: "Leilão Nelore Seleção Três Rios", data: "26/11/2026", lote: "31", leiloeira: "Três Rios Leilões", leiloeiraNota: "Cadastrada (nome confere)", vendedor: "Haras e Fazendas Três Rios", nota: "—" },
      animal: { nome: "Imperatriz TE da Serra", registro: "IMS 229O", sexo: "Fêmea", nasc: "", origens: { registro: "conflito", nasc: "faltando" } },
      lance: 14000, parcelas: 30, comissao: 8,
      socios: [
        { nome: "Nós · Fazenda Boa Vista", doc: "CPF ***.456.789-**", pct: 50, match: "Reconhecido pelo CPF cadastrado", tipo: "ok" },
        { nome: "Haras e Fazendas Três Rios", doc: "CNPJ **.***.***/0001-**", pct: 50, match: "Sócio cadastrado", tipo: "ok" },
      ],
      campos: { registroAjuda: "A foto mostra \"IMS 229O\"; o catálogo do leilão traz \"IMS 2290\" para o lote 31." },
      fica: "Com Haras e Fazendas Três Rios (fora do rebanho)",
    },
    ilegivel: {
      titulo: "Documento recebido, não foi possível ler",
      recebido: "Recebido por e-mail ontem às 11:02 · de financeiro@centralleiloes.com.br",
      docs: ["Contrato_lote_07.pdf"],
      avisos: [{ tipo: "erro", txt: "O PDF é uma digitalização sem texto e com pouca nitidez. O documento fica guardado; registre o arremate à mão e ele será anexado à compra." }],
      ilegivel: true,
    },
  };

  function folhaDoc(c) {
    if (c.ilegivel) return `<span class="ficticio">EXEMPLO FICTÍCIO</span><div style="height:220px;background:repeating-linear-gradient(0deg,#eee,#eee 6px,#f7f7f7 6px,#f7f7f7 12px);opacity:.6"></div><p class="ilegivel-aviso">Sem texto legível nesta digitalização.</p>`;
    const total = c.lance * c.parcelas, com = total * c.comissao / 100;
    return `<span class="ficticio">EXEMPLO FICTÍCIO — formato dos regulamentos públicos</span>
      <h4>${c.leilao.leiloeira.toUpperCase()} LTDA</h4>
      <div>CNPJ 00.000.000/0001-00 · Leiloeiro oficial Mat. JUCESP 000</div><hr>
      <div><b>NOTA DE LEILÃO Nº ${c.leilao.nota}</b></div>
      <table>
        <tr><td>Evento:</td><td><span class="f" data-campo="leilao">${c.leilao.nome}</span></td></tr>
        <tr><td>Data:</td><td><span class="f" data-campo="data">${c.leilao.data}</span></td></tr>
        <tr><td>Lote:</td><td><span class="f" data-campo="lote">${c.leilao.lote}</span></td></tr>
        <tr><td>Vendedor:</td><td><span class="f" data-campo="vendedor">${c.leilao.vendedor}</span></td></tr>
      </table><hr>
      <div><b>ANIMAL</b></div>
      <div><span class="f" data-campo="animal">${c.animal.nome.toUpperCase()}</span> · <span class="f" data-campo="registro">RGD ${c.animal.registro}</span> · <span class="f" data-campo="sexo">${c.animal.sexo.toUpperCase()}</span></div>
      <hr><div><b>ARREMATANTES (CONDOMÍNIO)</b></div>
      <table>${c.socios.map((s, i) => `<tr><td><span class="f" data-campo="socio${i}">${s.nome.replace("Nós · ", "").toUpperCase()} — ${s.doc}</span></td><td style="text-align:right"><span class="f" data-campo="pct${i}">${s.pct}%</span></td></tr>`).join("")}</table>
      <hr><div><b>CONDIÇÕES</b></div>
      <div><span class="f" data-campo="lance">${c.parcelas} parcelas de ${brl(c.lance)}</span> = ${brl(total)}</div>
      <div><span class="f" data-campo="plano">(2 à vista + 2/30 + 2/60 + 2/90 + 2/120 + 20 mensais)</span></div>
      <div><span class="f" data-campo="comissao">Comissão de compra ${c.comissao}%: ${brl(com)} à vista</span></div>
      <div>Total da nota: <b>${brl(total + com)}</b></div>
      <hr><div style="font-size:11px">Venda com cláusula de reserva de domínio até a quitação integral, inclusive sobre as crias (art. 521 CC).</div>`;
  }

  function campo(rotulo, valor, alvo, origem = "lido", extra = "") {
    const textos = { lido: "lido do documento", catalogo: "do catálogo", faltando: "faltando", conflito: "conferir" };
    return `<div class="campo ${origem === "faltando" || origem === "conflito" ? origem : ""}" ${alvo ? `data-alvo="${alvo}"` : ""}>
      <label>${rotulo}<span class="origem ${origem}">${textos[origem]}</span><input type="text" value="${valor}" ${origem === "faltando" ? 'placeholder="Informe"' : ""}></label>${extra}</div>`;
  }

  function corpoForm(c) {
    if (c.ilegivel) return `<section><h3>O que fazer</h3><p>Abra o registro manual: o documento será anexado à compra automaticamente.</p><p><a class="botao primario" href="../../condominio/mockup-v1/index.html">Registrar à mão</a></p></section>`;
    const o = c.animal.origens || {};
    const total = c.lance * c.parcelas, com = Math.round(total * c.comissao) / 100;
    const nossa = c.socios.find((s) => s.nome.startsWith("Nós")).pct / 100;
    const linhas = PLANO.map((g) => `<tr><td>${g.qtd} × ${g.rotulo}</td><td>${g.venc}</td><td class="num">${brl(c.lance)}${g.qtd > 1 ? " cada" : ""}</td><td class="num"><b>${brl(c.lance * nossa)}</b>${g.qtd > 1 ? " cada" : ""}</td></tr>`).join("");
    return `
      <section><h3>Leilão</h3><div class="campos">
        ${campo("Leilão", c.leilao.nome, "leilao", "lido")}
        ${campo("Data", c.leilao.data, "data")}
        ${campo("Lote", c.leilao.lote, "lote")}
        ${campo("Leiloeira", c.leilao.leiloeira, null, "lido", `<small class="suave">${c.leilao.leiloeiraNota}</small>`)}
        ${campo("Vendedor", c.leilao.vendedor, "vendedor")}
      </div></section>
      <section><h3>Animal</h3><div class="campos">
        ${campo("Nome", c.animal.nome, "animal")}
        ${campo("Registro (ABCZ)", c.animal.registro, "registro", o.registro || "lido", c.campos.registroAjuda ? `<div class="ajuda-conflito">${c.campos.registroAjuda} <a href="#">Usar o do catálogo</a></div>` : "")}
        ${campo("Sexo", c.animal.sexo, "sexo")}
        ${campo("Nascimento", c.animal.nasc, null, o.nasc || "lido")}
        <div class="campo span2"><label>Onde vai ficar<input type="text" value="${c.fica}"></label></div>
      </div></section>
      <section><h3>Quem comprou</h3>
        <table class="socios-doc"><thead><tr><th>Arrematante no documento</th><th>No Fazendinha</th><th class="num">Participação</th><th class="num">Parte na nota</th></tr></thead><tbody>
        ${c.socios.map((s, i) => `<tr data-alvo="socio${i}"><td><strong>${s.nome}</strong><small class="suave" style="display:block">${s.doc}</small></td><td><span class="etq ${s.tipo}">${s.match}</span></td><td class="num">${s.pct}%</td><td class="num">${brl((total + com) * s.pct / 100)}</td></tr>`).join("")}
        </tbody></table>
      </section>
      <section><h3>Valor e parcelas</h3><div class="campos">
        ${campo("Lance por parcela", brl(c.lance), "lance")}
        ${campo("Comissão (%)", String(c.comissao), "comissao")}
      </div>
        <table class="plano" data-alvo="plano"><thead><tr><th>Grupo</th><th>Vencimento</th><th class="num">Na nota</th><th class="num">Nossa parte</th></tr></thead><tbody>
          <tr><td>Comissão (${c.comissao}%)</td><td>${PLANO[0].venc}</td><td class="num">${brl(com)}</td><td class="num"><b>${brl(com * nossa)}</b></td></tr>
          ${linhas}
          <tr class="total"><td>Total</td><td></td><td class="num">${brl(total + com)}</td><td class="num">${brl((total + com) * nossa)}</td></tr>
        </tbody></table>
      </section>`;
  }

  function aplicar(nome) {
    const c = CENARIOS[nome];
    $$(".mock-barra [data-cenario]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cenario === nome)));
    $("[data-titulo]").textContent = c.titulo;
    $("[data-recebido]").textContent = c.recebido;
    $("[data-abas-doc]").innerHTML = c.docs.map((d, i) => `<button type="button" aria-pressed="${i === 0}">${d}</button>`).join("");
    $("[data-folha]").innerHTML = folhaDoc(c);
    $("[data-avisos]").innerHTML = c.avisos.map((a) => `<div class="aviso ${a.tipo}">${a.txt}</div>`).join("");
    $("[data-corpo-form]").innerHTML = corpoForm(c);
    const pend = $$(".campo.faltando, .campo.conflito").length;
    $("[data-registrar]").hidden = !!c.ilegivel;
    $("[data-registrar]").disabled = pend > 0;
    $("[data-resumo-rodape]").textContent = c.ilegivel ? "" : pend ? `Revise ${pend} campo(s) para registrar.` : "Tudo conferido. Ao registrar, os documentos ficam anexados à compra.";
    $$("[data-alvo]").forEach((el) => {
      const alvo = el.dataset.alvo;
      el.addEventListener("mouseenter", () => $$(`.folha-doc [data-campo="${alvo}"]`).forEach((f) => f.classList.add("realce")));
      el.addEventListener("mouseleave", () => $$(".folha-doc .realce").forEach((f) => f.classList.remove("realce")));
    });
    $$("[data-corpo-form] input").forEach((inp) => inp.addEventListener("input", () => {
      const caixa = inp.closest(".campo");
      if (caixa && inp.value.trim()) { caixa.classList.remove("faltando", "conflito"); const o = $(".origem", caixa); if (o) { o.className = "origem lido"; o.textContent = "revisado"; } }
      const restantes = $$(".campo.faltando, .campo.conflito").length;
      $("[data-registrar]").disabled = restantes > 0;
      $("[data-resumo-rodape]").textContent = restantes ? `Revise ${restantes} campo(s) para registrar.` : "Tudo conferido. Ao registrar, os documentos ficam anexados à compra.";
    }));
  }

  $$(".mock-barra [data-cenario]").forEach((b) => b.addEventListener("click", () => aplicar(b.dataset.cenario)));
  aplicar(new URLSearchParams(location.search).get("cenario") || "completa");
})();
