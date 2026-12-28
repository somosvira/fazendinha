// Mockup interativo: registrar arremate em condomínio (Leilões).
// Os cálculos seguem a spec docs/pecuaria/planos/condominio-leilao.md:
// rateio por parcela, centavos que sobram vão para o maior resto (empate: nossa cota primeiro).
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  // Percentual guardado com 10 casas (BigInt em unidades de 1e-10 ponto percentual): "dividir igualmente"
  // fecha 100% exato e a divisão em centavos sai igual para todos. A tela mostra até 4 casas.
  const CASAS = 10n;
  const ESCALA = 10n ** CASAS;
  const UM = 100n * ESCALA;
  const pctTxt = (p) => (Number(p) / Number(ESCALA)).toLocaleString("pt-BR", { maximumFractionDigits: 4 }) + "%";
  const pctCampo = (raw) => { const p = parsePct(raw); return p === 0n && !String(raw).trim() ? "" : (Number(p) / Number(ESCALA)).toLocaleString("pt-BR", { maximumFractionDigits: 4, useGrouping: false }); };

  const parseDinheiro = (t) => {
    const n = Number(String(t).replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) : 0;
  };
  const parsePct = (t) => {
    const s = String(t).trim().replace(",", ".");
    if (!/^\d+(\.\d*)?$/.test(s)) return 0n;
    const [int, frac = ""] = s.split(".");
    return BigInt(int) * ESCALA + BigInt((frac + "0".repeat(Number(CASAS))).slice(0, Number(CASAS)) || "0");
  };

  const SOCIOS_CADASTRADOS = ["João Batista Ferreira", "Agropecuária Serra Azul Ltda", "Haras e Fazendas Três Rios", "Marcos Vinícius Prado"];
  let proximoId = 10;

  const estado = {
    dono: "condominio",
    onde: "sitio",
    socios: [],
  };

  function sociosCenario(nome) {
    if (nome === "soma") return [
      { id: 1, propria: true, pct: "40" },
      { id: 2, nome: SOCIOS_CADASTRADOS[0], pct: "30" },
      { id: 3, nome: SOCIOS_CADASTRADOS[1], pct: "20" },
    ];
    return dividirIgual([
      { id: 1, propria: true, pct: "" },
      { id: 2, nome: SOCIOS_CADASTRADOS[0], pct: "" },
      { id: 3, nome: SOCIOS_CADASTRADOS[1], pct: "" },
    ]);
  }

  /** 100% / n com 10 casas; a sobra de 1e-10 vai para a primeira linha (a nossa). */
  function dividirIgual(socios) {
    const n = BigInt(socios.length);
    const cada = UM / n;
    const sobra = UM - cada * n;
    const txt = (v) => `${v / ESCALA}.${String(v % ESCALA).padStart(Number(CASAS), "0")}`;
    return socios.map((s, i) => ({ ...s, pct: txt(cada + (i === 0 ? sobra : 0n)) }));
  }

  /** Divide `centavos` pelas cotas; soma exata quando as cotas fecham 100%. */
  function ratear(centavos, cotas) {
    const c = BigInt(centavos);
    const base = cotas.map((cota) => (c * cota.p) / UM);
    const somaPct = cotas.reduce((s, cota) => s + cota.p, 0n);
    if (somaPct !== UM) return base.map(Number);
    let sobra = c - base.reduce((s, v) => s + v, 0n);
    const ordem = cotas
      .map((cota, i) => ({ i, resto: (c * cota.p) % UM, propria: cota.propria }))
      .sort((a, b) => (b.resto > a.resto ? 1 : b.resto < a.resto ? -1 : 0) || (b.propria ? 1 : 0) - (a.propria ? 1 : 0) || a.i - b.i);
    for (const { i } of ordem) { if (sobra <= 0n) break; base[i] += 1n; sobra -= 1n; }
    return base.map(Number);
  }

  function cotasAtuais() {
    if (estado.dono === "nos") return [{ p: UM, propria: true }];
    return estado.socios.map((s) => ({ p: parsePct(s.pct), propria: !!s.propria }));
  }

  function renderSocios() {
    const corpo = $("[data-linhas-socios]");
    corpo.innerHTML = "";
    const tpl = $("#tpl-socio");
    estado.socios.forEach((s) => {
      const linha = tpl.content.firstElementChild.cloneNode(true);
      const nome = $(".nome", linha);
      if (s.propria) {
        nome.innerHTML = "<strong>Nós</strong><small>Sítio Boa Vista</small>";
        $(".remover", linha).remove();
      } else {
        const sel = document.createElement("select");
        sel.setAttribute("aria-label", "Sócio");
        sel.innerHTML = `<option value="">Selecione um sócio</option>` + SOCIOS_CADASTRADOS.map((n) => `<option${n === s.nome ? " selected" : ""}>${n}</option>`).join("") + `<option>Cadastrar novo sócio…</option>`;
        sel.addEventListener("change", () => { s.nome = sel.value; });
        nome.appendChild(sel);
        $(".remover", linha).setAttribute("aria-label", `Remover ${s.nome || "sócio"}`);
        $(".remover", linha).addEventListener("click", () => { estado.socios = estado.socios.filter((x) => x !== s); renderSocios(); calcular(); });
      }
      const input = $(".pct", linha);
      input.value = pctCampo(s.pct);
      input.setAttribute("aria-label", `Participação de ${s.propria ? "nós" : s.nome || "novo sócio"}`);
      input.addEventListener("input", () => { s.pct = input.value; calcular(); });
      linha.dataset.id = s.id;
      corpo.appendChild(linha);
    });
  }

  function calcular() {
    const lance = parseDinheiro($("[data-lance]").value);
    const qtd = Math.max(0, Math.floor(Number($("[data-qtd-parcelas]").value) || 0));
    const comissaoPct = Number(String($("[data-comissao-pct]").value).replace(",", ".")) || 0;
    const totalLance = lance * qtd;
    const comissao = Math.round((totalLance * comissaoPct) / 100);
    const nota = totalLance + comissao;

    $("[data-nota-total]").textContent = brl(nota);
    $("[data-nota-detalhe]").textContent = `${brl(totalLance)} de lance + ${brl(comissao)} de comissão`;

    const cotas = cotasAtuais();
    const somaPct = cotas.reduce((s, c) => s + c.p, 0n);
    const fecha = somaPct === UM;
    const iNos = cotas.findIndex((c) => c.propria);

    // Rateio acumulado: em cada parcela divide-se o acumulado da nota até ali e a parte do sócio é a
    // diferença para o acumulado anterior. Cada parcela fecha com a nota e o total de cada sócio é o
    // rateio da nota inteira (o centavo que sobra não cai sempre nos mesmos sócios).
    const valoresNota = [...(comissao > 0 ? [comissao] : []), ...Array(qtd).fill(lance)];
    let acumulado = 0;
    let anterior = cotas.map(() => 0);
    const porParcela = valoresNota.map((valor) => {
      acumulado += valor;
      const atual = ratear(acumulado, cotas);
      const parte = atual.map((v, i) => v - anterior[i]);
      anterior = atual;
      return parte;
    });
    const partes = anterior;
    const nossa = partes[iNos] ?? 0;
    const nossasParcelas = porParcela.map((p) => p[iNos] ?? 0);
    const nossaComissao = comissao > 0 ? nossasParcelas[0] : 0;
    const nossaDaParcela = (n) => nossasParcelas[(comissao > 0 ? 1 : 0) + n - 1] ?? 0;

    // sócios
    if (estado.dono === "condominio") {
      $$("[data-linhas-socios] .linha").forEach((linha, i) => {
        $(".parte", linha).textContent = brl(partes[i]);
        const p = cotas[i].p;
        $(".pct", linha).setAttribute("aria-invalid", String(!fecha || p <= 0n));
      });
      const soma = $("[data-soma]");
      if (fecha) { soma.textContent = "Soma 100% ✓"; soma.className = "soma ok"; }
      else {
        const dif = UM - somaPct;
        soma.textContent = dif > 0n ? `Soma ${pctTxt(somaPct)} · faltam ${pctTxt(dif)}` : `Soma ${pctTxt(somaPct)} · sobram ${pctTxt(-dif)}`;
        soma.className = "soma erro";
      }
    }

    // divisor
    const cond = estado.dono === "condominio";
    $("[data-secao-condominio]").classList.toggle("desligado", !cond);
    $("[data-corpo-condominio]").hidden = !cond;
    $("[data-nota-cheia]").textContent = brl(nota);
    $("[data-nosso-pct]").textContent = pctTxt(cotas[iNos]?.p ?? 0n);
    $("[data-nossa-parte]").textContent = brl(nossa);

    // parcelas
    const tabela = $(".parcelas");
    tabela.classList.toggle("sem-condominio", !cond);
    $("[data-ajuda-parcelas]").hidden = !cond;
    const linhas = [];
    const L = (a, b, c, d, cls = "") => `<div role="row" class="linha ${cls}"><span role="cell">${a}</span><span role="cell">${b}</span><span role="cell" class="num">${c}</span><span role="cell" class="num nossa">${d}</span></div>`;
    if (comissao > 0) linhas.push(L("Comissão do leiloeiro", "05/12/2026", brl(comissao), brl(nossaComissao)));
    const venc = (n) => { const d = new Date(2027, n - 1, 5); return d.toLocaleDateString("pt-BR"); };
    if (qtd >= 1) linhas.push(L("Parcela 1", venc(1), brl(lance), brl(nossaDaParcela(1))));
    if (qtd >= 2) linhas.push(L("Parcela 2", venc(2), brl(lance), brl(nossaDaParcela(2))));
    if (qtd > 4) {
      const meio = Array.from({ length: qtd - 3 }, (_, k) => nossaDaParcela(k + 3));
      const min = Math.min(...meio), max = Math.max(...meio);
      linhas.push(L(`Parcelas 3 a ${qtd - 1}`, "dia 5, mensal", `${brl(lance)} cada`, min === max ? `${brl(min)} cada` : `${brl(min)} a ${brl(max)}`, "resumo"));
    } else for (let n = 3; n < qtd; n++) linhas.push(L(`Parcela ${n}`, venc(n), brl(lance), brl(nossaDaParcela(n))));
    if (qtd >= 3) linhas.push(L(`Parcela ${qtd}`, venc(qtd), brl(lance), brl(nossaDaParcela(qtd))));
    linhas.push(L("Total", "", brl(nota), brl(nossa), "total"));
    $("[data-linhas-parcelas]").innerHTML = linhas.join("");

    // prévia
    $("[data-bloco-condominio]").hidden = !cond;
    const nSocios = estado.socios.length;
    $("[data-previa-socios]").textContent = `${nSocios} sócios · nossa parte ${pctTxt(cotas[iNos]?.p ?? 0n)}`;
    $("[data-previa-nota]").textContent = brl(nota);
    $("[data-previa-outros]").textContent = brl(fecha ? nota - nossa : partes.reduce((s, v) => s + v, 0) - nossa);
    $("[data-previa-total]").textContent = brl(nossa);
    $("[data-previa-qtd]").textContent = String(qtd + (comissao > 0 ? 1 : 0));
    const fora = cond && estado.onde === "fora";
    $("[data-previa-rebanho]").textContent = fora
      ? `Nenhum animal entra no rebanho. Aurora FIV do Cedro fica com ${$(".com-quem select").value}.`
      : "1 animal entra no Sítio Boa Vista";
    const estadoAnimal = $("[data-estado-animal]");
    estadoAnimal.classList.toggle("fora", fora);
    estadoAnimal.innerHTML = fora
      ? `Não entra no nosso rebanho. Fica com ${$(".com-quem select").value} e aparece em Leilões → Condomínios.`
      : `Entra no rebanho do Sítio Boa Vista ao registrar. <a href="#">Completar cadastro</a> (brinco, lote, peso de entrada)`;
    $$("[data-so-fora]").forEach((el) => { el.hidden = !fora; });

    const erro = cond && !fecha;
    $("[data-previa-erro]").hidden = !erro;
    $("[data-previa-soma]").textContent = pctTxt(somaPct);
    $("[data-confirmar]").disabled = erro;
  }

  function aplicarCenario(nome) {
    $$(".mock-barra [data-cenario]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cenario === nome)));
    estado.dono = nome === "sem" ? "nos" : "condominio";
    estado.onde = nome === "fora" ? "fora" : "sitio";
    estado.socios = sociosCenario(nome);
    $(`input[name="dono"][value="${estado.dono}"]`).checked = true;
    $(`input[name="onde"][value="${estado.onde}"]`).checked = true;
    renderSocios();
    calcular();
  }

  // eventos
  $$(".mock-barra [data-cenario]").forEach((b) => b.addEventListener("click", () => aplicarCenario(b.dataset.cenario)));
  $$('input[name="dono"]').forEach((r) => r.addEventListener("change", () => { estado.dono = r.value; calcular(); }));
  $$('input[name="onde"]').forEach((r) => r.addEventListener("change", () => { estado.onde = r.value; calcular(); }));
  $(".com-quem select").addEventListener("change", calcular);
  ["[data-lance]", "[data-qtd-parcelas]", "[data-comissao-pct]"].forEach((s) => $(s).addEventListener("input", calcular));
  $("[data-add-socio]").addEventListener("click", () => {
    estado.socios.push({ id: proximoId++, nome: "", pct: "" });
    renderSocios(); calcular();
    $$("[data-linhas-socios] select").at(-1)?.focus();
  });
  $("[data-dividir]").addEventListener("click", () => {
    estado.socios = dividirIgual(estado.socios);
    renderSocios(); calcular();
  });

  aplicarCenario("sitio");
})();
