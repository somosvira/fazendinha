// Mockup: abas, filtros e diálogos. Nada é gravado.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

function abrirAba(nome) {
  $$("[data-aba]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.aba === nome)));
  $$("[data-painel]").forEach((p) => { p.hidden = p.dataset.painel !== nome; });
}
$$("[data-aba]").forEach((b) => b.addEventListener("click", () => abrirAba(b.dataset.aba)));
$$("[data-aba-ir]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); abrirAba(a.dataset.abaIr); }));
const inicial = new URLSearchParams(location.search).get("aba");
if (inicial) abrirAba(inicial);

$$(".filtros-chip").forEach((g) => g.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip"); if (!chip) return;
  $$(".chip", g).forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
}));

let origemFoco = null;
function abrir(nome) {
  origemFoco = document.activeElement;
  const d = $(`[data-dialogo="${nome}"]`); d.hidden = false;
  $("input, select, button", d)?.focus();
}
function fechar(d) { d.hidden = true; origemFoco?.focus(); }
$$("[data-abrir]").forEach((b) => b.addEventListener("click", () => abrir(b.dataset.abrir)));
$$("[data-dialogo]").forEach((d) => {
  d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("[data-fechar]")) fechar(d); });
  d.addEventListener("keydown", (e) => { if (e.key === "Escape") fechar(d); });
});

// Quem é dono da cria: herdar, só nós ou ajustar (ajustar exige motivo)
const dono = $("[data-dono-cria]");
if (dono) {
  const herdado = ["50%", "50%"];
  dono.addEventListener("change", (e) => {
    if (e.target.name !== "modo") return;
    const modo = e.target.value;
    const inputs = $$("[data-cotas] input", dono);
    inputs.forEach((i, k) => {
      i.readOnly = modo !== "ajustar";
      i.value = modo === "nos" ? (k === 0 ? "100%" : "0%") : herdado[k];
    });
    $$("[data-cotas] .lin", dono).forEach((l, k) => { l.hidden = modo === "nos" && k > 0; });
    $("[data-motivo]", dono).hidden = modo !== "ajustar";
    $(".topo strong", dono).textContent = modo === "herdar" ? "Herdado da prenhez" : modo === "nos" ? "Só nós" : "Ajustado no nascimento";
  });
}

// Resultado da aspiração: o resumo acompanha os números
const viaveis = $("[data-viaveis]");
if (viaveis) {
  const atualizar = () => {
    const f = Number($("[data-frescos]").value || 0), v = Number($("[data-vitri]").value || 0);
    $("[data-g-prenhez]").textContent = `${f} ${f === 1 ? "prenhez" : "prenhezes"}`;
    $("[data-g-lote]").textContent = v ? `1 lote de ${v} embriões` : "nenhum lote";
  };
  $$("[data-frescos], [data-vitri]").forEach((i) => i.addEventListener("input", atualizar));
}
