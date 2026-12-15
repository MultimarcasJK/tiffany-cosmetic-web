// =====================================================================
// SISTEMA TIFFANY · FASE 8: APERTURA Y CIERRE DEL DÍA
// Al abrir: cuentas lo que hay en caja y bancos. Al cerrar: el sistema
// calcula lo esperado (apertura + cobros − gastos del día) y lo comparas
// con lo contado. Diferencias = sobrante o faltante (se pueden ajustar).
// Usa sb (admin.html) y CuentasAdmin.
// =====================================================================
(function () {
  const DENOMINACIONES = [
    ["Billetes", [100, 50, 20, 10, 5, 1]],
    ["Monedas", [1, 0.5, 0.25, 0.1, 0.05, 0.01]]
  ];
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => ((parseFloat(n) || 0) < 0 ? "-$" : "$") + Math.abs(parseFloat(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const r2 = (n) => Math.round((parseFloat(n) || 0) * 100) / 100;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const deIso = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const fLarga = (s) => cap(deIso(s).toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
  const fCorta = (s) => cap(deIso(s).toLocaleDateString("es-EC", { weekday: "short", day: "numeric", month: "short", year: "numeric" }));
  const hora = (t) => (t ? new Date(t).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", hour12: false }) : "");
  const difTxt = (d) => (Math.abs(d) < 0.005 ? "Cuadra" : d > 0 ? "Sobrante" : "Faltante");
  const difCls = (d) => (Math.abs(d) < 0.005 ? "text-emerald-700" : d > 0 ? "text-sky-700" : "text-red-600");

  let cierres = [];
  let listo = false, cargado = false;
  const filtro = { mes: "" };
  const K = () => (window.CuentasAdmin && window.CuentasAdmin.estaListo() ? window.CuentasAdmin : null);
  const hoy = () => iso(new Date());
  const delDia = (d) => cierres.find(c => c.fecha === d);

  async function cargar() {
    if (typeof sb === "undefined" || !sb) return;
    if (window.CuentasAdmin) await window.CuentasAdmin.cargar();
    const { data, error } = await sb.from("cierres_caja").select("*").order("fecha", { ascending: false });
    listo = !error;
    const aviso = document.getElementById("cierreAviso");
    if (aviso) {
      aviso.textContent = !listo ? "Falta un paso: corre fase8_apertura_cierre.sql en Supabase para activar Apertura y cierre."
        : !K() ? "Primero activa y configura tus cuentas en el módulo Cuentas." : "";
      aviso.classList.toggle("hidden", listo && !!K());
    }
    cierres = (data || []).slice().sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    cargado = true;
    render();
  }

  // ---------- pantalla ----------
  function render() {
    const cont = document.getElementById("cierreContenido");
    if (!cont) return;
    const badge = document.getElementById("cierreBadge");
    const d = hoy(), c = delDia(d);
    if (badge) {
      badge.textContent = c ? (c.estado === "abierta" ? "abierto" : "cerrado") : "";
      badge.className = c ? `ml-auto text-[9px] font-bold rounded-full px-1.5 uppercase ${c.estado === "abierta" ? "bg-emerald-400 text-emerald-950" : "bg-white/20 text-pink-100"}` : "hidden";
    }
    if (!cargado) { cont.innerHTML = `<p class="py-10 text-center text-stone-400 text-xs">Cargando…</p>`; return; }
    if (!listo || !K()) { cont.innerHTML = ""; return; }

    const pendientes = cierres.filter(x => x.estado === "abierta" && x.fecha < d);
    const aviso = pendientes.map(p => `
      <div class="bg-amber-50 border border-amber-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span class="font-bold text-amber-900">⚠️ El ${fCorta(p.fecha)} quedó abierto y no se cerró.</span>
        <button type="button" data-cierre-cerrar="${esc(p.fecha)}" class="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold">Cerrar ese día</button>
      </div>`).join("");
    cont.innerHTML = aviso + tarjetaHoy(d, c) + historial();
    if (window.lucide) window.lucide.createIcons();
  }

  function tarjetaHoy(d, c) {
    const res = K().resumenDia(d);
    const estado = !c ? ["Sin abrir", "bg-stone-100 text-stone-600 border-stone-200", "circle-dashed"]
      : c.estado === "abierta" ? [`Abierto desde las ${hora(c.abierto_en)}`, "bg-emerald-50 text-emerald-700 border-emerald-200", "lock-keyhole-open"]
      : [`Cerrado a las ${hora(c.cerrado_en)}`, "bg-[#fdf3f8] text-[#8e1f3d] border-[#e9bfdf]", "lock-keyhole"];
    const k = (t, v, sub, cl = "") => `<div class="kpi"><div class="kpi-titulo">${t}</div><div class="kpi-valor ${cl}">${v}</div><div class="text-[11px] text-stone-500 mt-1">${sub}</div></div>`;
    const totalEntra = res.reduce((a, x) => a + x.entradas, 0), totalSale = res.reduce((a, x) => a + x.salidas, 0), totalFin = res.reduce((a, x) => a + x.fin, 0);
    const apert = c && c.total_apertura != null ? r2(c.total_apertura) : null;

    let cuerpo = "";
    if (!c) {
      cuerpo = `
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          ${res.map(x => `<div class="rounded-xl border border-[#e9bfdf] bg-[#fffafd] p-3"><div class="text-[11px] font-bold text-stone-600">${esc(x.nombre)}</div>
            <div class="text-lg font-extrabold">${dinero(x.fin)}</div><div class="text-[10px] text-stone-500">según el sistema</div></div>`).join("")}
        </div>
        <div class="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#fdf3f8] rounded-xl p-4">
          <p class="text-xs text-stone-600">Cuenta el efectivo de la caja y revisa tus bancos antes de empezar a vender. Si algo no cuadra, el sistema te lo dice.</p>
          <button type="button" data-cierre-abrir class="shrink-0 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-2"><i data-lucide="lock-keyhole-open" class="w-4 h-4"></i>Abrir el día</button>
        </div>`;
    } else {
      const det = Array.isArray(c.detalle) ? c.detalle : [];
      const filas = res.map(x => {
        const dd = det.find(y => String(y.cuenta_id) === String(x.id)) || {};
        const contado = c.estado === "cerrada" ? dd.cierre_contado : null;
        const esperado = c.estado === "cerrada" ? dd.esperado : x.fin;
        const dif = c.estado === "cerrada" ? r2(dd.diferencia) : null;
        return `
          <tr class="hover:bg-stone-50/80">
            <td class="py-2.5 px-4 font-bold text-stone-900">${esc(x.nombre)}</td>
            <td class="py-2.5 px-4 text-right">${dd.apertura_contado != null ? dinero(dd.apertura_contado) : "—"}</td>
            <td class="py-2.5 px-4 text-right text-emerald-700">+${dinero(c.estado === "cerrada" && dd.entradas != null ? dd.entradas : x.entradas)}</td>
            <td class="py-2.5 px-4 text-right text-red-600">−${dinero(c.estado === "cerrada" && dd.salidas != null ? dd.salidas : x.salidas)}</td>
            <td class="py-2.5 px-4 text-right font-bold">${dinero(esperado)}</td>
            ${c.estado === "cerrada" ? `<td class="py-2.5 px-4 text-right font-bold">${dinero(contado)}</td><td class="py-2.5 px-4 text-right font-bold ${difCls(dif)}">${Math.abs(dif) < 0.005 ? "✓ Cuadra" : (dif > 0 ? "+" : "") + dinero(dif)}</td>` : ""}
          </tr>`;
      }).join("");
      cuerpo = `
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          ${k("Apertura", apert != null ? dinero(apert) : "—", c.abierto_en ? `contado a las ${hora(c.abierto_en)}${c.abierto_por ? " por " + esc(c.abierto_por) : ""}` : "")}
          ${k("Entró hoy", "+" + dinero(c.estado === "cerrada" ? sumaDet(c, "entradas") : totalEntra), "cobros, depósitos y traspasos", "text-emerald-700")}
          ${k("Salió hoy", "−" + dinero(c.estado === "cerrada" ? sumaDet(c, "salidas") : totalSale), "gastos, retiros y traspasos", "text-red-600")}
          ${c.estado === "cerrada"
            ? k("Diferencia del cierre", (r2(c.diferencia) > 0 ? "+" : "") + dinero(c.diferencia), `${difTxt(r2(c.diferencia))} · contado ${dinero(c.total_contado)}`, difCls(r2(c.diferencia)))
            : k("Esperado ahora", dinero(totalFin), "lo que debería haber", "text-[#ca305a]")}
        </div>
        <div class="bg-white rounded-xl border border-[#e9bfdf] overflow-hidden"><div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="bg-[#fdf3f8] text-stone-700 border-b border-[#e9bfdf] uppercase tracking-wider text-[10px]">
              <tr><th class="py-3 px-4">Cuenta</th><th class="py-3 px-4 text-right">Apertura</th><th class="py-3 px-4 text-right">Entradas</th><th class="py-3 px-4 text-right">Salidas</th><th class="py-3 px-4 text-right">Esperado</th>
                ${c.estado === "cerrada" ? `<th class="py-3 px-4 text-right">Contado</th><th class="py-3 px-4 text-right">Diferencia</th>` : ""}</tr>
            </thead>
            <tbody class="divide-y divide-stone-100">${filas}</tbody>
          </table>
        </div></div>
        ${c.nota_apertura || c.nota_cierre ? `<div class="text-[11px] text-stone-600 bg-stone-50 rounded-xl p-3">${c.nota_apertura ? `<b>Nota apertura:</b> ${esc(c.nota_apertura)}<br>` : ""}${c.nota_cierre ? `<b>Nota cierre:</b> ${esc(c.nota_cierre)}` : ""}</div>` : ""}
        <div class="flex flex-wrap justify-end gap-2">
          ${c.estado === "abierta"
            ? `<button type="button" data-cierre-cerrar="${esc(d)}" class="px-5 py-2.5 bg-[#ca305a] hover:bg-[#b0264d] text-white rounded-xl font-bold flex items-center gap-2"><i data-lucide="lock-keyhole" class="w-4 h-4"></i>Cerrar el día</button>`
            : `<button type="button" data-cierre-wa="${esc(d)}" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5"><i data-lucide="message-circle" class="w-4 h-4"></i>Enviar por WhatsApp</button>
               <button type="button" data-cierre-imprimir="${esc(d)}" class="px-4 py-2 bg-white border border-stone-300 hover:bg-stone-50 rounded-xl font-bold flex items-center gap-1.5"><i data-lucide="printer" class="w-4 h-4"></i>Imprimir cierre</button>
               <button type="button" data-cierre-reabrir="${esc(d)}" class="px-4 py-2 bg-stone-100 hover:bg-stone-200 rounded-xl font-bold">Reabrir el día</button>`}
        </div>`;
    }
    return `
      <div class="bg-white rounded-2xl border border-[#e9bfdf] shadow-sm p-4 space-y-4 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div><div class="kpi-titulo">Hoy</div><div class="text-base font-extrabold text-stone-900">${fLarga(d)}</div></div>
          <span class="px-3 py-1.5 rounded-full border font-bold flex items-center gap-1.5 ${estado[1]}"><i data-lucide="${estado[2]}" class="w-3.5 h-3.5"></i>${estado[0]}</span>
        </div>
        ${cuerpo}
      </div>`;
  }

  const sumaDet = (c, campo) => r2((Array.isArray(c.detalle) ? c.detalle : []).reduce((a, x) => a + (parseFloat(x[campo]) || 0), 0));

  function historial() {
    const lista = cierres.filter(c => !filtro.mes || c.fecha.startsWith(filtro.mes));
    const cerr = lista.filter(c => c.estado === "cerrada");
    const sumaDif = cerr.reduce((a, c) => a + (parseFloat(c.diferencia) || 0), 0);
    const faltantes = cerr.filter(c => r2(c.diferencia) < -0.004).length;
    return `
      <div class="bg-white rounded-2xl border border-[#e9bfdf] shadow-sm overflow-hidden text-xs">
        <div class="p-3 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2">
          <div class="font-bold text-sm text-stone-900">Historial de aperturas y cierres</div>
          <div class="flex items-center gap-3">
            <span class="text-stone-500">${cerr.length} cierres · ${faltantes} con faltante · diferencia acumulada <b class="${difCls(r2(sumaDif))}">${dinero(sumaDif)}</b></span>
            <input type="month" id="cierreMes" value="${esc(filtro.mes)}" class="border border-stone-200 rounded-lg p-1.5">
          </div>
        </div>
        <div class="overflow-x-auto"><table class="w-full text-left text-xs">
          <thead class="bg-[#fdf3f8] text-stone-700 border-b border-[#e9bfdf] uppercase tracking-wider text-[10px]">
            <tr><th class="py-3 px-4">Día</th><th class="py-3 px-4">Abrió</th><th class="py-3 px-4">Cerró</th><th class="py-3 px-4 text-right">Apertura</th>
                <th class="py-3 px-4 text-right">Entradas</th><th class="py-3 px-4 text-right">Salidas</th><th class="py-3 px-4 text-right">Esperado</th><th class="py-3 px-4 text-right">Contado</th><th class="py-3 px-4 text-right">Diferencia</th><th class="py-3 px-4"></th></tr>
          </thead>
          <tbody class="divide-y divide-stone-100">
            ${lista.length ? lista.map(c => {
              const dif = r2(c.diferencia);
              const cerrada = c.estado === "cerrada";
              return `
              <tr class="hover:bg-stone-50/80">
                <td class="py-2.5 px-4 font-bold text-stone-900 whitespace-nowrap">${fCorta(c.fecha)}</td>
                <td class="py-2.5 px-4 text-stone-500">${hora(c.abierto_en) || "—"}${c.abierto_por ? `<div class="text-[10px] text-stone-400">${esc(c.abierto_por)}</div>` : ""}</td>
                <td class="py-2.5 px-4 text-stone-500">${cerrada ? hora(c.cerrado_en) + (c.cerrado_por ? `<div class="text-[10px] text-stone-400">${esc(c.cerrado_por)}</div>` : "") : `<span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[10px]">Abierto</span>`}</td>
                <td class="py-2.5 px-4 text-right">${c.total_apertura != null ? dinero(c.total_apertura) : "—"}</td>
                <td class="py-2.5 px-4 text-right text-emerald-700">${cerrada ? "+" + dinero(sumaDet(c, "entradas")) : "—"}</td>
                <td class="py-2.5 px-4 text-right text-red-600">${cerrada ? "−" + dinero(sumaDet(c, "salidas")) : "—"}</td>
                <td class="py-2.5 px-4 text-right">${cerrada ? dinero(c.total_esperado) : "—"}</td>
                <td class="py-2.5 px-4 text-right font-bold">${cerrada ? dinero(c.total_contado) : "—"}</td>
                <td class="py-2.5 px-4 text-right font-bold ${cerrada ? difCls(dif) : ""}">${cerrada ? (Math.abs(dif) < 0.005 ? "✓ Cuadra" : (dif > 0 ? "+" : "") + dinero(dif)) : "—"}</td>
                <td class="py-2.5 px-4 text-right whitespace-nowrap">
                  ${cerrada ? `<button type="button" data-cierre-wa="${esc(c.fecha)}" class="p-1.5 rounded-lg text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50" title="Enviar por WhatsApp"><i data-lucide="message-circle" class="w-3.5 h-3.5"></i></button><button type="button" data-cierre-imprimir="${esc(c.fecha)}" class="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100" title="Ver / imprimir"><i data-lucide="printer" class="w-3.5 h-3.5"></i></button>`
                    : `<button type="button" data-cierre-cerrar="${esc(c.fecha)}" class="px-2 py-1 bg-[#ca305a] text-white rounded-lg font-bold">Cerrar</button>`}
                  <button type="button" data-cierre-borrar="${esc(c.fecha)}" class="solo-admin p-1.5 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50" title="Eliminar registro"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>
                </td>
              </tr>`;
            }).join("") : `<tr><td colspan="10" class="py-8 text-center text-stone-400">Todavía no hay aperturas ni cierres registrados.</td></tr>`}
          </tbody>
        </table></div>
      </div>`;
  }

  // ---------- formulario de apertura / cierre ----------
  function abrirModal(titulo, html) {
    document.getElementById("cierreModalTitulo").textContent = titulo;
    document.getElementById("cierreModalBody").innerHTML = html;
    document.getElementById("cierreModal").classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
  }
  const cerrarModal = () => document.getElementById("cierreModal").classList.add("hidden");

  function conteoHtml(id) {
    return `
      <div class="hidden col-span-2 sm:col-span-4 bg-[#fffafd] border border-[#e9bfdf] rounded-xl p-3 mt-1" data-conteo="${esc(id)}">
        ${DENOMINACIONES.map(([t, vals]) => `
          <div class="text-[10px] font-bold text-[#8e1f3d] uppercase tracking-wider mb-1 mt-1">${t}</div>
          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
            ${vals.map(v => `<label class="text-[10px] text-stone-500 space-y-0.5"><span>${v >= 1 ? "$" + v : v * 100 + "¢"}</span>
              <input type="number" min="0" step="1" data-den="${v}" placeholder="0" class="w-full border border-stone-200 rounded-lg p-1.5 text-right"></label>`).join("")}
          </div>`).join("")}
        <div class="text-right text-[11px] mt-2">Total contado: <b data-conteo-total>$0.00</b></div>
      </div>`;
  }

  // modo: "apertura" o "cierre"
  function abrirFormulario(modo, fecha) {
    if (!listo) { alert("Primero corre fase8_apertura_cierre.sql en Supabase."); return; }
    if (!K()) { alert("Primero configura tus cuentas en el módulo Cuentas."); return; }
    const res = K().resumenDia(fecha);
    const c = delDia(fecha);
    const det = c && Array.isArray(c.detalle) ? c.detalle : [];
    const filas = res.map(x => {
      const dd = det.find(y => String(y.cuenta_id) === String(x.id)) || {};
      const sistema = x.fin;
      const extra = modo === "cierre" ? `<div class="text-[10px] text-stone-500">Apertura ${dd.apertura_contado != null ? dinero(dd.apertura_contado) : "—"} · <span class="text-emerald-700">+${dinero(x.entradas)}</span> · <span class="text-red-600">−${dinero(x.salidas)}</span></div>` : "";
      return `
        <div class="grid grid-cols-2 sm:grid-cols-[1.4fr_1fr_1fr_1fr] items-center gap-2 border-b border-stone-100 py-2.5" data-fila="${esc(x.id)}" data-sistema="${sistema}">
          <div class="col-span-2 sm:col-span-1"><div class="font-bold text-stone-900">${esc(x.nombre)}</div>${extra}
            ${x.tipo === "efectivo" ? `<button type="button" data-abrir-conteo="${esc(x.id)}" class="text-[10px] font-bold text-[#ca305a] hover:underline">🧮 Contar billetes y monedas</button>` : ""}</div>
          <div class="text-right"><div class="text-[10px] text-stone-500 uppercase font-bold">${modo === "cierre" ? "Esperado" : "Sistema"}</div><div class="font-bold">${dinero(sistema)}</div></div>
          <label class="text-right"><div class="text-[10px] text-stone-500 uppercase font-bold">Contado</div>
            <input type="number" step="0.01" data-contado="${esc(x.id)}" value="${sistema.toFixed(2)}" class="w-full border border-stone-200 rounded-lg p-1.5 text-right font-bold"></label>
          <div class="text-right col-span-2 sm:col-span-1"><div class="text-[10px] text-stone-500 uppercase font-bold">Diferencia</div><div class="font-extrabold" data-dif="${esc(x.id)}">✓ Cuadra</div></div>
          ${x.tipo === "efectivo" ? conteoHtml(x.id) : ""}
        </div>`;
    }).join("");
    const titulo = modo === "apertura" ? `Abrir el día · ${fCorta(fecha)}` : `Cerrar el día · ${fCorta(fecha)}`;
    abrirModal(titulo, `
      <form id="cierreForm" class="space-y-3">
        <p class="text-[11px] text-stone-600 bg-[#fdf3f8] rounded-lg p-2">${modo === "apertura"
          ? "Escribe cuánto hay <b>de verdad</b> en cada cuenta ahora mismo. Si es igual a lo del sistema, déjalo como está."
          : "El sistema calcula lo <b>esperado</b> = saldo al abrir + cobros y depósitos − gastos y retiros del día. Escribe lo que contaste."}</p>
        <div class="max-h-[50vh] overflow-y-auto pr-1">${filas}</div>
        <div class="bg-stone-50 rounded-xl p-3 grid grid-cols-3 gap-2 text-center">
          <div><div class="kpi-titulo">${modo === "cierre" ? "Esperado" : "Sistema"}</div><div class="font-extrabold text-sm" id="ctSistema"></div></div>
          <div><div class="kpi-titulo">Contado</div><div class="font-extrabold text-sm" id="ctContado"></div></div>
          <div><div class="kpi-titulo">Diferencia</div><div class="font-extrabold text-sm" id="ctDif"></div></div>
        </div>
        <label class="flex items-start gap-2 font-semibold text-stone-700"><input type="checkbox" name="ajustar" checked class="w-4 h-4 mt-0.5 accent-[#ca305a]">
          <span>Si hay diferencia, corregir el saldo en Cuentas (se anota como "Ajuste de ${modo}" para que el sistema quede igual a lo contado).</span></label>
        <label class="block space-y-1"><span class="font-semibold text-stone-700">Nota</span>
          <input name="nota" value="${esc(modo === "cierre" ? c && c.nota_cierre || "" : c && c.nota_apertura || "")}" placeholder="${modo === "cierre" ? "Ej.: faltan $2, se dio mal un cambio" : "Ej.: caja con sencillo para cambio"}" class="w-full border border-stone-200 rounded-lg p-2"></label>
        <div class="flex justify-end"><button type="submit" id="cierreGuardar" class="px-5 py-2.5 ${modo === "apertura" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-[#ca305a] hover:bg-[#b0264d]"} text-white rounded-xl font-bold">${modo === "apertura" ? "Abrir el día" : "Cerrar el día"}</button></div>
      </form>`);
    const form = document.getElementById("cierreForm");
    const recalcular = () => {
      let ts = 0, tc = 0;
      form.querySelectorAll("[data-fila]").forEach(f => {
        const id = f.dataset.fila, sis = r2(f.dataset.sistema), con = r2(form.querySelector(`[data-contado="${id}"]`).value);
        const dif = r2(con - sis); ts += sis; tc += con;
        const el = form.querySelector(`[data-dif="${id}"]`);
        el.textContent = Math.abs(dif) < 0.005 ? "✓ Cuadra" : `${dif > 0 ? "+" : ""}${dinero(dif)} ${difTxt(dif).toLowerCase()}`;
        el.className = "font-extrabold " + difCls(dif);
      });
      const td = r2(tc - ts);
      document.getElementById("ctSistema").textContent = dinero(ts);
      document.getElementById("ctContado").textContent = dinero(tc);
      const e = document.getElementById("ctDif");
      e.textContent = Math.abs(td) < 0.005 ? "✓ Cuadra" : (td > 0 ? "+" : "") + dinero(td);
      e.className = "font-extrabold text-sm " + difCls(td);
    };
    form.addEventListener("click", (e) => {
      const b = e.target.closest("[data-abrir-conteo]");
      if (b) form.querySelector(`[data-conteo="${b.dataset.abrirConteo}"]`).classList.toggle("hidden");
    });
    form.addEventListener("input", (e) => {
      const caja = e.target.closest("[data-conteo]");
      if (caja) {
        const total = r2([...caja.querySelectorAll("[data-den]")].reduce((a, i) => a + (parseInt(i.value, 10) || 0) * parseFloat(i.dataset.den), 0));
        caja.querySelector("[data-conteo-total]").textContent = dinero(total);
        form.querySelector(`[data-contado="${caja.dataset.conteo}"]`).value = total.toFixed(2);
      }
      recalcular();
    });
    recalcular();
    form.addEventListener("submit", (ev) => guardar(ev, modo, fecha, res));
  }

  async function guardar(ev, modo, fecha, res) {
    ev.preventDefault();
    const form = ev.target;
    const btn = document.getElementById("cierreGuardar");
    btn.disabled = true;
    try {
      const ajustar = form.querySelector("[name=ajustar]").checked;
      const nota = form.querySelector("[name=nota]").value.trim() || null;
      const c = delDia(fecha);
      const prev = c && Array.isArray(c.detalle) ? c.detalle : [];
      const filas = res.map(x => {
        const contado = r2(form.querySelector(`[data-contado="${x.id}"]`).value);
        const caja = form.querySelector(`[data-conteo="${x.id}"]`);
        const conteo = caja ? Object.fromEntries([...caja.querySelectorAll("[data-den]")].filter(i => parseInt(i.value, 10) > 0).map(i => [i.dataset.den, parseInt(i.value, 10)])) : null;
        return { x, contado, dif: r2(contado - x.fin), conteo, prev: prev.find(y => String(y.cuenta_id) === String(x.id)) || {} };
      });
      const conDif = filas.filter(f => Math.abs(f.dif) >= 0.005);
      if (conDif.length && !ajustar && !confirm(`Hay ${conDif.length} cuenta(s) con diferencia y NO se van a corregir en Cuentas. ¿Guardar así?`)) return;

      let datos;
      if (modo === "apertura") {
        const detalle = filas.map(f => ({ cuenta_id: f.x.id, nombre: f.x.nombre, tipo: f.x.tipo, apertura_sistema: f.x.fin, apertura_contado: f.contado, apertura_diferencia: f.dif, apertura_conteo: f.conteo }));
        datos = { fecha, estado: "abierta", abierto_en: new Date().toISOString(), detalle, total_apertura: r2(filas.reduce((a, f) => a + f.contado, 0)), nota_apertura: nota };
      } else {
        const detalle = filas.map(f => ({ ...f.prev, cuenta_id: f.x.id, nombre: f.x.nombre, tipo: f.x.tipo,
          inicio_dia: f.x.inicio, entradas: f.x.entradas, salidas: f.x.salidas, esperado: f.x.fin, cierre_contado: f.contado, diferencia: f.dif, cierre_conteo: f.conteo }));
        const esperado = r2(filas.reduce((a, f) => a + f.x.fin, 0)), contado = r2(filas.reduce((a, f) => a + f.contado, 0));
        datos = { fecha, estado: "cerrada", cerrado_en: new Date().toISOString(), detalle, total_esperado: esperado, total_contado: contado, diferencia: r2(contado - esperado), nota_cierre: nota };
        if (!c) { datos.total_apertura = r2(filas.reduce((a, f) => a + f.x.inicio, 0)); }
      }
      const { error } = c ? await sb.from("cierres_caja").update(datos).eq("id", c.id) : await sb.from("cierres_caja").insert([datos]);
      if (error) { alert("No se pudo guardar: " + error.message); return; }
      if (ajustar) {
        for (const f of conDif) {
          const r = await K().ajustar(f.x.id, f.dif, fecha, `Ajuste de ${modo} ${fecha}`);
          if (r && r.error) alert(`No se pudo ajustar ${f.x.nombre}: ${r.error.message}`);
        }
      }
      cerrarModal();
      await cargar();
    } finally { btn.disabled = false; }
  }

  async function reabrir(fecha) {
    const c = delDia(fecha);
    if (!c || !confirm(`¿Reabrir el ${fCorta(fecha)}? Luego tendrás que cerrarlo de nuevo.`)) return;
    const { error } = await sb.from("cierres_caja").update({ estado: "abierta", cerrado_en: null }).eq("id", c.id);
    if (error) { alert("No se pudo reabrir: " + error.message); return; }
    await cargar();
  }

  async function borrar(fecha) {
    const c = delDia(fecha);
    if (!c || !confirm(`¿Eliminar el registro de apertura/cierre del ${fCorta(fecha)}?\nLos ajustes que ya se hicieron en Cuentas NO se borran.`)) return;
    const { error } = await sb.from("cierres_caja").delete().eq("id", c.id);
    if (error) { alert("No se pudo eliminar: " + error.message); return; }
    await cargar();
  }

  function imprimir(fecha) {
    const c = delDia(fecha);
    if (!c) return;
    const det = Array.isArray(c.detalle) ? c.detalle : [];
    const w = window.open("", "_blank");
    if (!w) { alert("Permite las ventanas emergentes para imprimir."); return; }
    const conteoTxt = (o) => (o && Object.keys(o).length ? Object.entries(o).sort((a, b) => b[0] - a[0]).map(([d, n]) => `${n} × ${parseFloat(d) >= 1 ? "$" + d : parseFloat(d) * 100 + "¢"}`).join(", ") : "");
    const filas = det.map(x => `<tr><td><b>${esc(x.nombre)}</b>${conteoTxt(x.cierre_conteo) ? `<br><small>${esc(conteoTxt(x.cierre_conteo))}</small>` : ""}</td>
      <td class="n">${x.apertura_contado != null ? dinero(x.apertura_contado) : "—"}</td><td class="n v">+${dinero(x.entradas)}</td><td class="n r">−${dinero(x.salidas)}</td>
      <td class="n">${dinero(x.esperado)}</td><td class="n"><b>${dinero(x.cierre_contado)}</b></td><td class="n ${r2(x.diferencia) < 0 ? "r" : r2(x.diferencia) > 0 ? "v" : ""}"><b>${Math.abs(r2(x.diferencia)) < 0.005 ? "Cuadra" : dinero(x.diferencia)}</b></td></tr>`).join("");
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Cierre ${esc(fecha)}</title><style>
      body{font-family:Arial,Helvetica,sans-serif;color:#1c1917;margin:24px;font-size:11px}
      .cab{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #ca305a;padding-bottom:10px;margin-bottom:14px}
      .marca{color:#430b1b;font-size:18px;font-weight:800} .sub{color:#8e1f3d;font-weight:700;font-size:10px;letter-spacing:.1em} .gris{color:#78716c}
      .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0 16px} .k{border:1px solid #e9bfdf;border-radius:8px;padding:8px}
      .k span{display:block;font-size:9px;font-weight:700;color:#8e1f3d;text-transform:uppercase} .k b{font-size:15px}
      table{width:100%;border-collapse:collapse} th{background:#fdf3f8;color:#430b1b;text-align:left;font-size:9px;text-transform:uppercase;padding:6px;border-bottom:2px solid #e9bfdf}
      td{padding:6px;border-bottom:1px solid #f1e4ec;vertical-align:top} small{color:#78716c} .n{text-align:right;white-space:nowrap} .v{color:#047857} .r{color:#dc2626}
      .firmas{display:flex;justify-content:space-between;margin-top:60px} .firmas div{width:40%;border-top:1px solid #444;text-align:center;padding-top:6px}
    </style></head><body>
      <div class="cab"><div><div class="marca">TIFFANY COSMETIC</div><div class="sub">CIERRE DE CAJA Y CUENTAS</div><div style="font-size:14px;font-weight:700;margin-top:4px">${fLarga(fecha)}</div></div>
        <div class="gris" style="text-align:right">Abrió: ${hora(c.abierto_en) || "—"}${c.abierto_por ? " (" + esc(c.abierto_por) + ")" : ""} · Cerró: ${hora(c.cerrado_en) || "—"}${c.cerrado_por ? " (" + esc(c.cerrado_por) + ")" : ""}<br>Impreso: ${new Date().toLocaleString("es-EC")}</div></div>
      <div class="kpis"><div class="k"><span>Apertura</span><b>${c.total_apertura != null ? dinero(c.total_apertura) : "—"}</b></div><div class="k"><span>Esperado</span><b>${dinero(c.total_esperado)}</b></div>
        <div class="k"><span>Contado</span><b>${dinero(c.total_contado)}</b></div><div class="k"><span>Diferencia</span><b class="${r2(c.diferencia) < 0 ? "r" : r2(c.diferencia) > 0 ? "v" : ""}">${Math.abs(r2(c.diferencia)) < 0.005 ? "Cuadra" : dinero(c.diferencia)}</b></div></div>
      <table><thead><tr><th>Cuenta</th><th class="n">Apertura</th><th class="n">Entradas</th><th class="n">Salidas</th><th class="n">Esperado</th><th class="n">Contado</th><th class="n">Diferencia</th></tr></thead><tbody>${filas}</tbody></table>
      ${c.nota_apertura ? `<p class="gris"><b>Nota apertura:</b> ${esc(c.nota_apertura)}</p>` : ""}${c.nota_cierre ? `<p class="gris"><b>Nota cierre:</b> ${esc(c.nota_cierre)}</p>` : ""}
      <div class="firmas"><div>Entregado por</div><div>Revisado por</div></div>
      <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`);
    w.document.close();
  }

  // Resumen del cierre en texto para mandarlo por WhatsApp
  function enviarWhatsApp(fecha) {
    const c = delDia(fecha);
    if (!c) return;
    const det = Array.isArray(c.detalle) ? c.detalle : [];
    const d = (n) => dinero(n);
    const difLinea = (x) => (Math.abs(r2(x)) < 0.005 ? "✅ Cuadra" : r2(x) > 0 ? `🔵 Sobrante +${d(x)}` : `🔴 Faltante ${d(x)}`);
    const conteoTxt = (o) => (o && Object.keys(o).length ? Object.entries(o).sort((a, b) => b[0] - a[0]).map(([v, n]) => `${n}×${parseFloat(v) >= 1 ? "$" + v : parseFloat(v) * 100 + "¢"}`).join(", ") : "");
    const lineas = [
      "*TIFFANY COSMETIC*",
      `*Cierre de caja* · ${fLarga(fecha)}`,
      `Abrió ${hora(c.abierto_en) || "—"}${c.abierto_por ? " (" + c.abierto_por + ")" : ""} · Cerró ${hora(c.cerrado_en) || "—"}${c.cerrado_por ? " (" + c.cerrado_por + ")" : ""}`,
      "",
      ...det.map(x => [
        `*${x.nombre}*`,
        `Apertura ${x.apertura_contado != null ? d(x.apertura_contado) : "—"} | +${d(x.entradas)} | −${d(x.salidas)}`,
        `Esperado ${d(x.esperado)} · Contado ${d(x.cierre_contado)}`,
        conteoTxt(x.cierre_conteo) ? `Billetes: ${conteoTxt(x.cierre_conteo)}` : "",
        difLinea(x.diferencia)
      ].filter(Boolean).join("\n") + "\n"),
      "",
      `*TOTAL* esperado ${d(c.total_esperado)} · contado ${d(c.total_contado)}`,
      `*${difLinea(c.diferencia)}*`,
      c.nota_cierre ? `Nota: ${c.nota_cierre}` : ""
    ].filter((l, i, a) => l !== "" || a[i - 1] !== "");
    window.open("https://wa.me/?text=" + encodeURIComponent(lineas.join("\n").trim()), "_blank");
  }

  function setup() {
    const sec = document.getElementById("sectionCierre");
    if (!sec) return;
    sec.addEventListener("click", (e) => {
      let b;
      if (e.target.closest("[data-cierre-abrir]")) { abrirFormulario("apertura", hoy()); return; }
      if ((b = e.target.closest("[data-cierre-cerrar]"))) { abrirFormulario("cierre", b.dataset.cierreCerrar); return; }
      if ((b = e.target.closest("[data-cierre-reabrir]"))) { reabrir(b.dataset.cierreReabrir); return; }
      if ((b = e.target.closest("[data-cierre-borrar]"))) { borrar(b.dataset.cierreBorrar); return; }
      if ((b = e.target.closest("[data-cierre-imprimir]"))) { imprimir(b.dataset.cierreImprimir); return; }
      if ((b = e.target.closest("[data-cierre-wa]"))) { enviarWhatsApp(b.dataset.cierreWa); return; }
    });
    sec.addEventListener("change", (e) => { if (e.target.id === "cierreMes") { filtro.mes = e.target.value; render(); } });
    document.getElementById("cierreRefrescarBtn").addEventListener("click", cargar);
    const modal = document.getElementById("cierreModal");
    modal.addEventListener("click", (e) => { if (e.target === modal || e.target.closest("[data-close-modal='cierreModal']")) cerrarModal(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarModal(); });
    filtro.mes = hoy().slice(0, 7);
    cargar();
  }

  window.CierreAdmin = { setup, cargar, render };
})();
