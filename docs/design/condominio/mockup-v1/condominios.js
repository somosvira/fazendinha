// Mockup interativo: Leilões → Condomínios (lista, detalhe e ajuste de percentuais).
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const pct = (v) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 }) + "%";
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  const CONDOMINIOS = [
    {
      id: "aurora", nome: "Aurora FIV do Cedro", sub: "Fêmea · Nelore PO · nascida em 14/03/2023 · RGD ABCZ VCED 1287", ondeTipo: "sitio", onde: "Sítio Boa Vista",
      socios: [{ nome: "Nós", nossa: true, pct: 33.3333 }, { nome: "João Batista Ferreira", pct: 33.3333 }, { nome: "Agropecuária Serra Azul Ltda", pct: 33.3333 }],
      investido: 336000, aPagar: 336000, pagas: 0, total: 31, desde: "28/11/2026",
      proximas: [["Comissão do leiloeiro", "05/12/2026", 16000], ["Parcela 1 de 30", "05/01/2027", 10666.67], ["Parcela 2 de 30", "05/02/2027", 10666.67]],
      origem: [["Leilão", "Leilão Elite Genética Vale do Cedro · lote 12"], ["Data", "28/11/2026"], ["Leiloeira", "Leilões Vale do Cedro"], ["Vendedor", "Fazenda Vale do Cedro"], ["Nota cheia", "R$ 1.008.000,00 (30 × R$ 32.000,00 + 5% de comissão)", true], ["Nota", "Nota de arremate lote 12.pdf", false, true]],
      compra: "OP-0187",
      historico: [{ data: "28/11/2026", titulo: "Compra em leilão", texto: "Nós 33,3333% · João Batista Ferreira 33,3333% · Agropecuária Serra Azul Ltda 33,3333%", autor: "Rafael" }],
    },
    {
      id: "safira", nome: "Safira FIV Boa Vista", sub: "Fêmea · Gir Leiteiro PO · nascida em 02/09/2022 · RGD ABCZ SBV 0412", ondeTipo: "sitio", onde: "Sítio Boa Vista",
      socios: [{ nome: "Nós", nossa: true, pct: 60 }, { nome: "Marcos Vinícius Prado", pct: 40 }],
      investido: 252000, aPagar: 168000, pagas: 10, total: 30, desde: "15/07/2026",
      proximas: [["Parcela 11 de 30", "15/12/2026", 8400], ["Parcela 12 de 30", "15/01/2027", 8400], ["Parcela 13 de 30", "15/02/2027", 8400]],
      origem: [["Leilão", "Leilão Gir de Elite Boa Esperança · lote 7"], ["Data", "15/07/2026"], ["Leiloeira", "Boa Esperança Remates"], ["Nota cheia", "R$ 420.000,00 (30 × R$ 14.000,00)", true]],
      compra: "OP-0142",
      historico: [{ data: "15/07/2026", titulo: "Compra em leilão", texto: "Nós 60% · Marcos Vinícius Prado 40%", autor: "Rafael" }],
    },
    {
      id: "imperatriz", nome: "Imperatriz TE da Serra", sub: "Fêmea · Nelore PO · nascida em 21/01/2022 · RGD ABCZ IMS 2290", ondeTipo: "fora", onde: "Haras e Fazendas Três Rios",
      socios: [{ nome: "Nós", nossa: true, pct: 50 }, { nome: "Haras e Fazendas Três Rios", pct: 50 }],
      investido: 210000, aPagar: 147000, pagas: 9, total: 30, desde: "12/05/2026",
      proximas: [["Parcela 10 de 30", "12/12/2026", 7000], ["Parcela 11 de 30", "12/01/2027", 7000], ["Parcela 12 de 30", "12/02/2027", 7000]],
      origem: [["Leilão", "Leilão Nelore Seleção Três Rios · lote 31"], ["Data", "12/05/2026"], ["Leiloeira", "Três Rios Leilões"], ["Nota cheia", "R$ 420.000,00 (30 × R$ 14.000,00)", true]],
      compra: "OP-0098",
      historico: [{ data: "12/05/2026", titulo: "Compra em leilão", texto: "Nós 50% · Haras e Fazendas Três Rios 50%", autor: "Rafael" }],
    },
    {
      id: "estrela", nome: "Estrela FIV Santa Clara", sub: "Fêmea · Nelore PO · nascida em 30/06/2021 · RGD ABCZ ESC 0871", ondeTipo: "fora", onde: "Agropecuária Serra Azul Ltda",
      socios: [{ nome: "Nós", nossa: true, pct: 25 }, { nome: "Agropecuária Serra Azul Ltda", pct: 50 }, { nome: "Haras e Fazendas Três Rios", pct: 25 }],
      investido: 95400, aPagar: 41340, pagas: 17, total: 30, desde: "03/02/2026",
      proximas: [["Parcela 18 de 30", "03/12/2026", 3180], ["Parcela 19 de 30", "03/01/2027", 3180], ["Parcela 20 de 30", "03/02/2027", 3180]],
      origem: [["Leilão", "Mega Leilão Santa Clara · lote 4"], ["Data", "03/02/2026"], ["Leiloeira", "Santa Clara Eventos Rurais"], ["Nota cheia", "R$ 381.600,00 (30 × R$ 12.720,00)", true]],
      compra: "OP-0031",
      historico: [
        { data: "20/06/2026", titulo: "Ajuste de percentuais", texto: "Nós 25% · Agropecuária Serra Azul Ltda 50% · Haras e Fazendas Três Rios 25%", motivo: "Marcos Vinícius Prado vendeu a cota dele para a Serra Azul.", autor: "Rafael" },
        { data: "03/02/2026", titulo: "Compra em leilão", texto: "Nós 25% · Agropecuária Serra Azul Ltda 25% · Haras e Fazendas Três Rios 25% · Marcos Vinícius Prado 25%", autor: "Rafael" },
      ],
    },
    {
      id: "dinamo", nome: "Dínamo TE do Cedro", sub: "Macho · Nelore PO · nascido em 09/11/2020 · RGD ABCZ VCED 0950", ondeTipo: "fora", onde: "Central Genética Planalto",
      socios: [{ nome: "Nós", nossa: true, pct: 20 }, { nome: "João Batista Ferreira", pct: 30 }, { nome: "Agropecuária Serra Azul Ltda", pct: 30 }, { nome: "Marcos Vinícius Prado", pct: 20 }],
      investido: 180000, aPagar: 0, pagas: 30, total: 30, desde: "20/09/2024",
      proximas: [],
      origem: [["Leilão", "Leilão Touros Vale do Cedro · lote 2"], ["Data", "20/09/2024"], ["Leiloeira", "Leilões Vale do Cedro"], ["Nota cheia", "R$ 900.000,00 (30 × R$ 30.000,00)", true]],
      compra: "OP-0007",
      historico: [{ data: "20/09/2024", titulo: "Compra em leilão", texto: "Nós 20% · João Batista Ferreira 30% · Agropecuária Serra Azul Ltda 30% · Marcos Vinícius Prado 20%", autor: "Rafael" }],
    },
    {
      id: "lua", nome: "Lua Nova FIV", sub: "Fêmea · Nelore PO · nascida em 11/04/2021", ondeTipo: "fora", onde: "Haras e Fazendas Três Rios", encerrado: "10/10/2026",
      socios: [{ nome: "Haras e Fazendas Três Rios", pct: 100 }],
      investido: 120000, aPagar: 0, pagas: 30, total: 30, desde: "05/03/2025",
      proximas: [],
      origem: [["Leilão", "Leilão Nelore Seleção Três Rios · lote 18"], ["Data", "05/03/2025"], ["Nota cheia", "R$ 240.000,00 (30 × R$ 8.000,00)", true]],
      compra: "OP-0012",
      historico: [
        { data: "10/10/2026", titulo: "Condomínio encerrado", texto: "Vendemos os nossos 50% para Haras e Fazendas Três Rios.", autor: "Rafael" },
        { data: "05/03/2025", titulo: "Compra em leilão", texto: "Nós 50% · Haras e Fazendas Três Rios 50%", autor: "Rafael" },
      ],
    },
  ];

  const estado = { cenario: "lista", filtroLocal: "", busca: "", socio: "", situacao: "ativos", aberto: null };
  const verValores = () => estado.cenario !== "semvalores";
  const nossaPct = (c) => c.socios.find((s) => s.nossa)?.pct ?? 0;
  const ativos = () => CONDOMINIOS.filter((c) => !c.encerrado);

  // ---------- Lista ----------
  function renderDestaques() {
    const a = ativos();
    const noSitio = a.filter((c) => c.ondeTipo === "sitio").length;
    const fora = a.length - noSitio;
    const investido = a.reduce((s, c) => s + c.investido, 0);
    const aPagar = a.reduce((s, c) => s + c.aPagar, 0);
    const itens = [
      { v: a.length, r: "animais em condomínio", f: "" },
      { v: noSitio, r: "no nosso sítio", f: "sitio" },
      { v: fora, r: "com sócios ou terceiros", f: "fora" },
      ...(verValores() ? [{ v: brl(investido), r: "nossa parte investida" }, { v: brl(aPagar), r: "a pagar das nossas parcelas" }] : []),
    ];
    $("[data-destaques]").innerHTML = itens.map((i) => i.f !== undefined
      ? `<li class="destaque" data-acao><button type="button" class="destaque-acao" aria-pressed="${estado.filtroLocal === i.f}" data-filtro-local="${i.f}"><strong>${i.v}</strong><span>${i.r}</span></button></li>`
      : `<li class="destaque"><strong>${i.v}</strong><span>${i.r}</span></li>`).join("");
    $$("[data-filtro-local]").forEach((b) => b.addEventListener("click", () => { estado.filtroLocal = b.dataset.filtroLocal; renderLista(); }));
  }

  function filtrados() {
    const q = estado.busca.trim().toLowerCase();
    return CONDOMINIOS.filter((c) => {
      if (estado.situacao === "ativos" && c.encerrado) return false;
      if (estado.situacao === "encerrados" && !c.encerrado) return false;
      if (estado.filtroLocal && c.ondeTipo !== estado.filtroLocal) return false;
      if (estado.socio && !c.socios.some((s) => s.nome === estado.socio)) return false;
      if (q && !`${c.nome} ${c.sub} ${c.socios.map((s) => s.nome).join(" ")}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function barra(c, mini = false) {
    return `<span class="barra${mini ? " mini" : ""}" aria-hidden="true">${c.socios.map((s, i) => `<span class="seg${s.nossa ? " nossa" : ""}" style="width:${s.pct}%;--i:${i}"></span>`).join("")}</span>`;
  }

  function renderLista() {
    const vazio = estado.cenario === "vazia";
    $("[data-tabela]").hidden = vazio;
    $(".filtros").hidden = vazio;
    $("[data-destaques]").hidden = vazio;
    $("[data-rodape]").hidden = vazio;
    $("[data-vazio]").hidden = !vazio;
    $("[data-vista=lista] .cabecalho .botao").hidden = vazio;
    if (vazio) return;
    renderDestaques();
    $("[data-tabela]").classList.toggle("sem-valores", !verValores());
    const linhas = filtrados();
    $("[data-linhas]").innerHTML = linhas.map((c) => {
      const outros = c.socios.filter((s) => !s.nossa).map((s) => s.nome);
      const sociosTxt = outros.length > 2 ? `${outros.slice(0, 2).join(", ")} <span class="suave">+${outros.length - 2}</span>` : outros.join(", ");
      const nossa = nossaPct(c);
      return `<div role="row" class="linha corpo${c.encerrado ? " encerrado" : ""}" tabindex="0" data-abrir="${c.id}" aria-label="Abrir condomínio ${esc(c.nome)}">
        <span role="cell"><strong>${esc(c.nome)}</strong><small class="suave">${c.encerrado ? `Encerrado em ${c.encerrado}` : `Desde ${c.desde}`}</small></span>
        <span role="cell" class="cel-parte"><strong>${c.encerrado ? "—" : pct(nossa)}</strong>${c.encerrado ? "" : barra(c, true)}</span>
        <span role="cell" class="cel-socios">${sociosTxt}</span>
        <span role="cell"><span class="local ${c.ondeTipo}">${c.ondeTipo === "sitio" ? esc(c.onde) : `Com ${esc(c.onde)}`}</span></span>
        <span role="cell" class="num cel-valor">${brl(c.investido)}</span>
        <span role="cell" class="num cel-valor">${c.aPagar ? `<small class="rot-movel">a pagar </small>${brl(c.aPagar)}` : '<span class="quitado">Quitado</span>'}</span>
      </div>`;
    }).join("") || `<div class="sem-resultado suave">Nenhum condomínio com esses filtros. <button type="button" class="botao fantasma-neutro" data-limpar>Limpar filtros</button></div>`;
    $("[data-rodape]").textContent = `${linhas.length} de ${CONDOMINIOS.length} condomínios`;
    $$("[data-abrir]").forEach((l) => {
      l.addEventListener("click", () => abrir(l.dataset.abrir));
      l.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(l.dataset.abrir); } });
    });
    $("[data-limpar]")?.addEventListener("click", () => {
      Object.assign(estado, { filtroLocal: "", busca: "", socio: "", situacao: "ativos" });
      $("[data-busca]").value = ""; $("[data-filtro-socio]").value = ""; $("[data-filtro-situacao]").value = "ativos";
      renderLista();
    });
  }

  // ---------- Detalhe ----------
  function abrir(id) {
    estado.aberto = CONDOMINIOS.find((c) => c.id === id);
    $("[data-vista=lista]").hidden = true;
    $("[data-vista=detalhe]").hidden = false;
    renderDetalhe();
    window.scrollTo(0, 0);
    $("[data-vista=detalhe] h1").focus?.();
  }

  function renderDetalhe() {
    const c = estado.aberto;
    $("[data-d-nome-trilha]").textContent = c.nome;
    $("[data-d-nome]").textContent = c.nome;
    $("[data-d-sub]").textContent = c.sub;
    const local = $("[data-d-local]");
    local.className = `etiqueta-local ${c.encerrado ? "encerrado" : c.ondeTipo}`;
    local.textContent = c.encerrado ? `Encerrado em ${c.encerrado}` : c.ondeTipo === "sitio" ? `No nosso sítio · ${c.onde} · no rebanho` : `Com ${c.onde} · fora do nosso rebanho`;
    $("[data-d-ficha]").hidden = c.ondeTipo !== "sitio" || !!c.encerrado;
    $("[data-abrir-ajuste]").hidden = !!c.encerrado;
    $("[data-d-desde]").textContent = c.encerrado ? "" : `desde ${c.historico[0].data}`;

    $("[data-d-composicao]").innerHTML = (c.encerrado ? `<p class="suave">Não temos mais parte neste animal.</p>` : "") + barra(c) + `<ul class="legenda">${c.socios.map((s, i) => `<li${s.nossa ? ' class="nossa"' : ""}><span class="ponto" style="--i:${i}"></span><span class="nome">${s.nossa ? "<strong>Nós</strong>" : esc(s.nome)}</span><span class="num">${pct(s.pct)}</span></li>`).join("")}</ul>`;

    const painelParc = $("[data-d-painel-parcelas]");
    if (!verValores()) {
      $("[data-d-progresso]").innerHTML = `<p><strong>${c.pagas} de ${c.total}</strong> parcelas pagas</p><p class="suave">Os valores ficam ocultos pelo seu acesso.</p>`;
      $("[data-d-proximas]").innerHTML = "";
    } else {
      const quitado = c.aPagar === 0;
      $("[data-d-progresso]").innerHTML = `<div class="prog-linha"><span><strong>${c.pagas} de ${c.total}</strong> pagas</span><span>${quitado ? '<span class="quitado">Quitado</span>' : `<strong>${brl(c.aPagar)}</strong> a pagar`}</span></div><span class="prog"><span style="width:${(c.pagas / c.total) * 100}%"></span></span>`;
      $("[data-d-proximas]").innerHTML = c.proximas.length
        ? `<div role="row" class="linha cab"><span role="columnheader">Próximas</span><span role="columnheader">Vencimento</span><span role="columnheader" class="num">Nossa parte</span></div>` + c.proximas.map(([d, v, val]) => `<div role="row" class="linha"><span role="cell">${d}</span><span role="cell">${v}</span><span role="cell" class="num">${brl(val)}</span></div>`).join("")
        : "";
    }
    painelParc.hidden = false;
    $("[data-d-link-compra]").textContent = `Ver a compra ${c.compra} no Financeiro`;

    $("[data-d-origem]").innerHTML = c.origem
      .filter(([, , valor]) => !valor || verValores())
      .map(([k, v, , anexo]) => `<div><dt>${k}</dt><dd>${anexo ? `<a class="link" href="#">${esc(v)}</a>` : esc(v)}</dd></div>`).join("");

    $("[data-d-historico]").innerHTML = c.historico.map((h, i) => `<li${i === 0 ? ' class="atual"' : ""}><span class="data">${h.data}</span><div><strong>${h.titulo}</strong>${i === 0 && !c.encerrado ? ' <span class="tag-vigente">vigente</span>' : ""}<p>${esc(h.texto)}</p>${h.motivo ? `<p class="suave">Motivo: ${esc(h.motivo)}</p>` : ""}<p class="suave autor">Registrado por ${h.autor}</p></div></li>`).join("");
  }

  // ---------- Ajuste ----------
  let rascunho = [];
  function abrirAjuste() {
    const c = estado.aberto;
    rascunho = c.socios.map((s) => ({ ...s, antes: s.pct, valor: String(s.pct).replace(".", ",") }));
    $("[data-aj-sub]").textContent = `${c.nome} · a nossa parte (${pct(nossaPct(c))}) fica como está`;
    $("[data-aj-motivo]").value = "";
    renderAjuste();
    $("[data-dialogo]").hidden = false;
    $("[data-dialogo] .pct:not([readonly])")?.focus();
  }
  const fecharAjuste = () => { $("[data-dialogo]").hidden = true; $("[data-abrir-ajuste]").focus(); };
  const num = (t) => Number(String(t).replace(",", ".")) || 0;

  function renderAjuste() {
    $("[data-aj-linhas]").innerHTML = rascunho.map((s, i) => `<div role="row" class="linha">
      <span role="cell" class="nome">${s.nossa ? "<strong>Nós</strong><small>Não muda neste ajuste</small>" : s.antes === undefined
        ? `<select aria-label="Sócio" data-aj-nome="${i}"><option value="">Selecione um sócio</option><option>Marcos Vinícius Prado</option><option>João Batista Ferreira</option><option>Cadastrar novo sócio…</option></select>`
        : esc(s.nome)}</span>
      <span role="cell"><input type="text" inputmode="decimal" class="pct" value="${s.valor}" ${s.nossa ? "readonly" : ""} aria-label="Participação de ${s.nossa ? "nós" : esc(s.nome || "novo sócio")}" data-aj-pct="${i}"><span class="sufixo">%</span></span>
      <span role="cell" class="num suave">${s.antes === undefined ? "novo" : pct(s.antes)}</span>
      <span role="cell">${s.nossa ? "" : `<button type="button" class="remover" aria-label="Remover ${esc(s.nome || "sócio")}" data-aj-rem="${i}">×</button>`}</span>
    </div>`).join("");
    $$("[data-aj-pct]").forEach((inp) => inp.addEventListener("input", () => { rascunho[+inp.dataset.ajPct].valor = inp.value; validarAjuste(); }));
    $$("[data-aj-nome]").forEach((sel) => sel.addEventListener("change", () => { rascunho[+sel.dataset.ajNome].nome = sel.value; validarAjuste(); }));
    $$("[data-aj-rem]").forEach((b) => b.addEventListener("click", () => { rascunho.splice(+b.dataset.ajRem, 1); renderAjuste(); }));
    validarAjuste();
  }

  function validarAjuste() {
    const soma = Math.round(rascunho.reduce((s, r) => s + num(r.valor), 0) * 1e4) / 1e4;
    const el = $("[data-aj-soma]");
    const fecha = soma === 100;
    el.textContent = fecha ? "Soma 100% ✓" : `Soma ${pct(soma)} · ${soma < 100 ? "faltam" : "sobram"} ${pct(Math.abs(100 - soma))}`;
    el.className = `soma ${fecha ? "ok" : "erro"}`;
    const mudou = rascunho.length !== estado.aberto.socios.length || rascunho.some((r) => r.antes !== num(r.valor));
    const completos = rascunho.every((r) => r.nossa || (r.nome && num(r.valor) > 0));
    $("[data-aj-salvar]").disabled = !(fecha && mudou && completos && $("[data-aj-motivo]").value.trim().length >= 5);
  }

  function salvarAjuste() {
    const c = estado.aberto;
    c.socios = rascunho.map((r) => ({ nome: r.nome, nossa: r.nossa, pct: num(r.valor) }));
    c.historico.unshift({
      data: "01/12/2026", titulo: "Ajuste de percentuais",
      texto: c.socios.map((s) => `${s.nossa ? "Nós" : s.nome} ${pct(s.pct)}`).join(" · "),
      motivo: $("[data-aj-motivo]").value.trim(), autor: "Rafael",
    });
    fecharAjuste();
    renderDetalhe();
    const aviso = document.createElement("p");
    aviso.className = "toast"; aviso.setAttribute("role", "status");
    aviso.textContent = "Nova composição salva. A anterior continua no histórico.";
    document.body.appendChild(aviso);
    setTimeout(() => aviso.remove(), 3500);
  }

  // ---------- Eventos ----------
  const socios = [...new Set(CONDOMINIOS.flatMap((c) => c.socios.filter((s) => !s.nossa).map((s) => s.nome)))].sort();
  $("[data-filtro-socio]").insertAdjacentHTML("beforeend", socios.map((s) => `<option>${esc(s)}</option>`).join(""));
  $("[data-busca]").addEventListener("input", (e) => { estado.busca = e.target.value; renderLista(); });
  $("[data-filtro-socio]").addEventListener("change", (e) => { estado.socio = e.target.value; renderLista(); });
  $("[data-filtro-situacao]").addEventListener("change", (e) => { estado.situacao = e.target.value; renderLista(); });
  $("[data-voltar]").addEventListener("click", (e) => { e.preventDefault(); $("[data-vista=detalhe]").hidden = true; $("[data-vista=lista]").hidden = false; renderLista(); });
  $("[data-abrir-ajuste]").addEventListener("click", abrirAjuste);
  $$("[data-fechar-ajuste]").forEach((b) => b.addEventListener("click", fecharAjuste));
  $("[data-dialogo]").addEventListener("keydown", (e) => { if (e.key === "Escape") fecharAjuste(); });
  $("[data-aj-add]").addEventListener("click", () => { rascunho.push({ nome: "", valor: "" }); renderAjuste(); });
  $("[data-aj-motivo]").addEventListener("input", validarAjuste);
  $("[data-aj-salvar]").addEventListener("click", salvarAjuste);
  $$(".mock-barra [data-cenario]").forEach((b) => b.addEventListener("click", () => {
    estado.cenario = b.dataset.cenario;
    $$(".mock-barra [data-cenario]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    $("[data-vista=detalhe]").hidden = true; $("[data-vista=lista]").hidden = false;
    renderLista();
  }));

  renderLista();
})();
