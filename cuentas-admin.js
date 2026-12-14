// =====================================================================
// SISTEMA TIFFANY · FASE 6: CUENTAS
// Bancos, caja de efectivo y billeteras: saldo de cada una, cobros que
// entraron, gastos que salieron, depósitos, retiros y transferencias.
// Usa la variable global sb de admin.html.
// =====================================================================
(function () {
  const TIPOS = {
    efectivo: { nombre: "Efectivo / caja", icono: "banknote" },
    banco: { nombre: "Cuenta bancaria", icono: "landmark" },
    billetera: { nombre: "Billetera digital", icono: "smartphone" },
    tarjeta: { nombre: "Tarjeta", icono: "credit-card" },
    otro: { nombre: "Otro", icono: "wallet" }
  };
  const corto = (id) => { const s = String(id ?? ""); return /^\d+$/.test(s) ? s : s.slice(0, 8); };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => ((parseFloat(n) || 0) < 0 ? "-$" : "$") + Math.abs(parseFloat(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const r2 = (n) => Math.round((parseFloat(n) || 0) * 100) / 100;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const diaDe = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : iso(new Date(v)));
  const deIso = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
  const fechaCorta = (s) => deIso(s).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" });

  let cuentas = [], movs = [], pagos = [], gastos = [];
  let listo = false, cargado = false;
  let seleccion = "todas";
  const filtro = { desde: "", hasta: "" };

  const activas = () => cuentas.filter(c => c.activa !== false);
  const cuentaPorId = (id) => cuentas.find(c => String(c.id) === String(id));
  const nombreDe = (id) => (cuentaPorId(id) || {}).nombre || "";

  // ---------- datos ----------
  async function cargar() {
    if (typeof sb === "undefined" || !sb) return;
    const [c, m, p, g] = await Promise.all([
      sb.from("cuentas").select("*").order("orden", { ascending: true }),
      sb.from("movimientos_cuenta").select("*").order("fecha", { ascending: false }),
      sb.from("pagos").select("*").order("fecha", { ascending: false }),
      sb.from("gastos").select("*").order("fecha", { ascending: false })
    ]);
    const aviso = document.getElementById("cuentasAviso");
    if (c.error || m.error) {
      listo = false;
      if (aviso) { aviso.textContent = "Falta un paso: corre fase6_cuentas.sql en Supabase para activar las cuentas."; aviso.classList.remove("hidden"); }
    } else {
      listo = true;
      if (aviso) aviso.classList.add("hidden");
    }
    cuentas = (c.data || []).slice().sort((a, b) => (a.orden || 0) - (b.orden || 0) || a.id - b.id);
    movs = m.data || [];
    pagos = p.data || [];
    gastos = g.data || [];
    cargado = true;
    llenarSelectGasto();
    render();
  }

  // Todo lo que entra o sale de una cuenta, con signo (+ entra, − sale)
  function entradas() {
    const nombresPedido = {};
    (typeof orders === "undefined" ? [] : orders).forEach(o => { nombresPedido[o.id] = o.nombre_cliente || "Cliente"; });
    const out = [];
    pagos.forEach(p => {
      if (p.cuenta_id == null) return;
      out.push({ dia: diaDe(p.fecha), cuenta: p.cuenta_id, monto: r2(p.monto), clase: "cobro",
        concepto: `Cobro pedido #${corto(p.pedido_id)}`, detalle: [nombresPedido[p.pedido_id], p.metodo, p.referencia].filter(Boolean).join(" · "),
        pedido: p.pedido_id, orden: p.id });
    });
    gastos.forEach(g => {
      if (g.cuenta_id == null) return;
      out.push({ dia: diaDe(g.fecha), cuenta: g.cuenta_id, monto: -r2(g.monto), clase: "gasto",
        concepto: `Gasto · ${g.categoria || "Otros"}`, detalle: g.descripcion || "", orden: g.id });
    });
    movs.forEach(x => {
      const dia = diaDe(x.fecha);
      if (x.tipo === "ingreso") out.push({ dia, cuenta: x.cuenta_id, monto: r2(x.monto), clase: "ingreso", concepto: "Depósito / ingreso", detalle: x.descripcion || "", mov: x.id, orden: x.id });
      else if (x.tipo === "retiro") out.push({ dia, cuenta: x.cuenta_id, monto: -r2(x.monto), clase: "retiro", concepto: "Retiro / salida", detalle: x.descripcion || "", mov: x.id, orden: x.id });
      else if (x.tipo === "transferencia") {
        out.push({ dia, cuenta: x.cuenta_id, monto: -r2(x.monto), clase: "transf", concepto: `Transferencia a ${nombreDe(x.cuenta_destino_id)}`, detalle: x.descripcion || "", mov: x.id, orden: x.id });
        out.push({ dia, cuenta: x.cuenta_destino_id, monto: r2(x.monto), clase: "transf", concepto: `Transferencia desde ${nombreDe(x.cuenta_id)}`, detalle: x.descripcion || "", mov: x.id, orden: x.id });
      }
    });
    // Solo cuenta lo que pasó desde el día en que empezaste a llevar la cuenta
    return out.filter(e => { const c = cuentaPorId(e.cuenta); return c && e.dia >= String(c.fecha_inicio || "0000-00-00"); });
  }

  function saldos(lista) {
    const s = {};
    cuentas.forEach(c => { s[c.id] = r2(c.saldo_inicial); });
    lista.forEach(e => { s[e.cuenta] = r2((s[e.cuenta] || 0) + e.monto); });
    return s;
  }

  // ---------- sugerir cuenta según el método de pago ----------
  function sugerir(metodo) {
    const m = String(metodo || "").toLowerCase();
    const act = activas();
    if (!m || !act.length) return null;
    let c = act.find(x => m.includes(String(x.nombre).toLowerCase()));
    if (!c && /efectivo|contra/.test(m)) c = act.find(x => x.tipo === "efectivo");
    if (!c && /deuna|de una/.test(m)) c = act.find(x => /deuna|de una/i.test(x.nombre)) || act.find(x => /pichincha/i.test((x.banco || "") + " " + x.nombre));
    if (!c) c = act.find(x => { const b = String(x.banco || "").toLowerCase().replace(/^banco\s+/, "").trim(); return b && m.includes(b); });
    return c ? c.id : null;
  }

  function opcionesHtml(elegida, vacio = "— Sin cuenta —") {
    return (vacio ? `<option value="">${esc(vacio)}</option>` : "") +
      activas().map(c => `<option value="${esc(c.id)}" ${String(c.id) === String(elegida) ? "selected" : ""}>${esc(c.nombre)}</option>`).join("");
  }

  // En Gastos, "Pagado con" pasa a ser la lista de tus cuentas
  function llenarSelectGasto() {
    const sel = document.querySelector("#gastoForm [name=metodo]");
    if (!sel || !listo || !activas().length) return;
    const previo = sel.value;
    sel.innerHTML = activas().map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join("") + `<option value="">Otro (sin cuenta)</option>`;
    if ([...sel.options].some(o => o.value === previo)) sel.value = previo;
  }

  // ---------- pantalla ----------
  function render() {
    const cont = document.getElementById("cuentasTarjetas");
    if (!cont) return;
    if (!cargado) { cont.innerHTML = `<p class="col-span-full py-8 text-center text-stone-400 text-xs">Cargando cuentas…</p>`; return; }
    const lista = entradas();
    const s = saldos(lista);
    const hoy = new Date();
    const inicioMes = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    const delMes = lista.filter(e => e.dia >= inicioMes && e.clase !== "transf");
    const entro = delMes.filter(e => e.monto > 0).reduce((a, e) => a + e.monto, 0);
    const salio = delMes.filter(e => e.monto < 0).reduce((a, e) => a - e.monto, 0);
    const act = activas();
    const total = act.reduce((a, c) => a + (s[c.id] || 0), 0);
    const efectivo = act.filter(c => c.tipo === "efectivo").reduce((a, c) => a + (s[c.id] || 0), 0);

    const k = (t, v, d, cl = "") => `<div class="kpi"><div class="kpi-titulo">${t}</div><div class="kpi-valor ${cl}">${v}</div><div class="text-[11px] text-stone-500 mt-1">${d}</div></div>`;
    document.getElementById("cuentasKpis").innerHTML =
      k("Total disponible", dinero(total), `${act.length} cuentas activas`, total < 0 ? "text-red-600" : "text-[#ca305a]") +
      k("Efectivo", dinero(efectivo), "en caja", efectivo < 0 ? "text-red-600" : "") +
      k("Bancos y billeteras", dinero(total - efectivo), "en cuentas", total - efectivo < 0 ? "text-red-600" : "") +
      k("Entró este mes", dinero(entro), "cobros y depósitos", "text-emerald-700") +
      k("Salió este mes", dinero(salio), "gastos y retiros", salio ? "text-red-600" : "");

    if (!listo) { cont.innerHTML = ""; document.getElementById("cuentasMovs").innerHTML = ""; document.getElementById("cuentasSinAsignar").innerHTML = ""; return; }

    const tarjeta = (c) => {
      const t = TIPOS[c.tipo] || TIPOS.otro;
      const sel = String(seleccion) === String(c.id);
      const num = String(c.numero || "").replace(/\s/g, "");
      const delMesC = delMes.filter(e => String(e.cuenta) === String(c.id));
      return `
        <div data-cuenta-sel="${esc(c.id)}" class="cursor-pointer bg-white rounded-2xl border ${sel ? "border-[#ca305a] ring-2 ring-[#ca305a]/30" : "border-[#e9bfdf]"} shadow-sm p-4 hover:shadow-md transition ${c.activa === false ? "opacity-60" : ""}">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="w-9 h-9 shrink-0 rounded-xl ${c.tipo === "efectivo" ? "bg-emerald-50 text-emerald-700" : "bg-[#fdf3f8] text-[#ca305a]"} flex items-center justify-center"><i data-lucide="${t.icono}" class="w-4.5 h-4.5"></i></div>
              <div class="min-w-0">
                <div class="font-bold text-stone-900 text-sm truncate">${esc(c.nombre)}</div>
                <div class="text-[11px] text-stone-500 truncate">${num ? "•••• " + esc(num.slice(-4)) : esc(t.nombre)}${c.activa === false ? " · archivada" : ""}</div>
              </div>
            </div>
            <button type="button" data-cuenta-editar="${esc(c.id)}" class="p-1.5 rounded-lg text-stone-400 hover:text-stone-800 hover:bg-stone-100" title="Editar cuenta"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
          </div>
          <div class="mt-3 text-2xl font-extrabold ${s[c.id] < 0 ? "text-red-600" : "text-stone-900"}">${dinero(s[c.id])}</div>
          <div class="mt-1 flex gap-3 text-[11px]">
            <span class="text-emerald-700">+${dinero(delMesC.filter(e => e.monto > 0).reduce((a, e) => a + e.monto, 0))} mes</span>
            <span class="text-red-600">−${dinero(delMesC.filter(e => e.monto < 0).reduce((a, e) => a - e.monto, 0))} mes</span>
          </div>
        </div>`;
    };
    const ordenadas = [...act, ...cuentas.filter(c => c.activa === false)];
    cont.innerHTML = (ordenadas.length ? ordenadas.map(tarjeta).join("") : "") + `
      <button type="button" data-cuenta-nueva class="rounded-2xl border-2 border-dashed border-[#e9bfdf] text-[#ca305a] hover:bg-white/60 p-4 flex flex-col items-center justify-center gap-1 min-h-[140px] font-bold text-xs">
        <i data-lucide="plus" class="w-5 h-5"></i>Nueva cuenta
      </button>`;

    renderMovimientos(lista);
    renderSinAsignar();
    if (window.lucide) window.lucide.createIcons();
  }

  function renderMovimientos(lista) {
    const cuenta = seleccion === "todas" ? null : cuentaPorId(seleccion);
    document.getElementById("cuentasMovTitulo").textContent = cuenta ? `Movimientos · ${cuenta.nombre}` : "Movimientos de todas las cuentas";
    document.getElementById("cuentasVerTodas").classList.toggle("hidden", !cuenta);
    let filas = lista.filter(e => !cuenta || String(e.cuenta) === String(cuenta.id));
    // saldo después de cada movimiento (solo cuando se mira una cuenta)
    if (cuenta) {
      let saldo = r2(cuenta.saldo_inicial);
      filas.sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : (a.monto < 0) - (b.monto < 0) || a.orden - b.orden))
        .forEach(e => { saldo = r2(saldo + e.monto); e.saldo = saldo; });
    }
    filas = filas.filter(e => (!filtro.desde || e.dia >= filtro.desde) && (!filtro.hasta || e.dia <= filtro.hasta))
      .sort((a, b) => (a.dia > b.dia ? -1 : a.dia < b.dia ? 1 : b.orden - a.orden));
    const tabla = document.getElementById("cuentasMovs");
    const inicio = cuenta ? `<tr class="bg-stone-50/60"><td class="py-2 px-4 text-stone-500">${fechaCorta(cuenta.fecha_inicio)}</td><td class="py-2 px-4 font-semibold" colspan="4">Saldo inicial</td><td class="py-2 px-4 text-right font-bold">${dinero(cuenta.saldo_inicial)}</td><td></td></tr>` : "";
    if (!filas.length) { tabla.innerHTML = `<tr><td colspan="8" class="py-8 text-center text-stone-400">No hay movimientos en estas fechas.</td></tr>` + inicio; return; }
    const clases = { cobro: "bg-emerald-50 text-emerald-800", gasto: "bg-red-50 text-red-700", ingreso: "bg-sky-50 text-sky-800", retiro: "bg-amber-50 text-amber-800", transf: "bg-violet-50 text-violet-800" };
    tabla.innerHTML = filas.slice(0, 400).map(e => `
      <tr class="hover:bg-stone-50/80">
        <td class="py-2.5 px-4 text-stone-500 whitespace-nowrap">${fechaCorta(e.dia)}</td>
        ${cuenta ? "" : `<td class="py-2.5 px-4 font-semibold whitespace-nowrap">${esc(nombreDe(e.cuenta))}</td>`}
        <td class="py-2.5 px-4"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${clases[e.clase] || ""}">${esc(e.concepto)}</span></td>
        <td class="py-2.5 px-4 text-stone-600 max-w-xs truncate">${e.pedido != null ? `<button type="button" data-cuenta-ver-pedido="${esc(e.pedido)}" class="text-pink-700 hover:underline">${esc(e.detalle || "ver pedido")}</button>` : esc(e.detalle)}</td>
        <td class="py-2.5 px-4 text-right font-bold text-emerald-700">${e.monto > 0 ? dinero(e.monto) : ""}</td>
        <td class="py-2.5 px-4 text-right font-bold text-red-600">${e.monto < 0 ? dinero(-e.monto) : ""}</td>
        ${cuenta ? `<td class="py-2.5 px-4 text-right font-semibold ${e.saldo < 0 ? "text-red-600" : "text-stone-800"}">${dinero(e.saldo)}</td>` : ""}
        <td class="py-2.5 px-4 text-right">${e.mov != null ? `<button type="button" data-borrar-mov="${esc(e.mov)}" class="px-2 py-1 text-red-600 hover:bg-red-50 rounded-lg font-bold" title="Eliminar movimiento">✕</button>` : ""}</td>
      </tr>`).join("") + inicio;
    document.getElementById("cuentasMovsHead").innerHTML = `<tr><th class="py-3 px-4">Fecha</th>${cuenta ? "" : `<th class="py-3 px-4">Cuenta</th>`}<th class="py-3 px-4">Concepto</th><th class="py-3 px-4">Detalle</th><th class="py-3 px-4 text-right">Entra</th><th class="py-3 px-4 text-right">Sale</th>${cuenta ? `<th class="py-3 px-4 text-right">Saldo</th>` : ""}<th class="py-3 px-4"></th></tr>`;
  }

  // Cobros y gastos recientes que todavía no dicen a qué cuenta fueron
  function renderSinAsignar() {
    const box = document.getElementById("cuentasSinAsignar");
    if (!activas().length) { box.innerHTML = ""; return; }
    const desde = activas().map(c => String(c.fecha_inicio || "0000-00-00")).sort()[0];
    const items = [
      ...pagos.filter(p => p.cuenta_id == null && diaDe(p.fecha) >= desde).map(p => ({ tabla: "pagos", id: p.id, dia: diaDe(p.fecha), texto: `Cobro pedido #${corto(p.pedido_id)} · ${p.metodo || ""}`, monto: p.monto, sug: sugerir(p.metodo) })),
      ...gastos.filter(g => g.cuenta_id == null && diaDe(g.fecha) >= desde).map(g => ({ tabla: "gastos", id: g.id, dia: diaDe(g.fecha), texto: `Gasto ${g.categoria || ""}${g.descripcion ? " · " + g.descripcion : ""}`, monto: -g.monto, sug: sugerir(g.metodo) }))
    ].sort((a, b) => (a.dia > b.dia ? -1 : 1));
    if (!items.length) { box.innerHTML = ""; return; }
    box.innerHTML = `
      <div class="bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-2 text-xs">
        <div class="font-bold text-amber-900">⚠️ ${items.length} cobro(s) o gasto(s) sin cuenta. Elige a qué cuenta fueron para que los saldos cuadren:</div>
        ${items.slice(0, 30).map(i => `
          <div class="flex flex-wrap items-center gap-2 bg-white rounded-xl px-3 py-2 border border-amber-100">
            <span class="text-stone-400 w-24">${fechaCorta(i.dia)}</span>
            <span class="flex-1 min-w-[160px] truncate">${esc(i.texto)}</span>
            <b class="${i.monto < 0 ? "text-red-600" : "text-emerald-700"} w-20 text-right">${dinero(i.monto)}</b>
            <select data-asignar-tabla="${i.tabla}" data-asignar-id="${esc(i.id)}" class="border border-stone-200 rounded-lg p-1.5">${opcionesHtml(i.sug, "Elegir cuenta…")}</select>
            <button type="button" data-asignar-ok class="px-2.5 py-1.5 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Asignar</button>
          </div>`).join("")}
      </div>`;
  }

  async function asignar(btn) {
    const sel = btn.parentElement.querySelector("select");
    if (!sel.value) { sel.focus(); return; }
    btn.disabled = true;
    const { error } = await sb.from(sel.dataset.asignarTabla).update({ cuenta_id: Number(sel.value) }).eq("id", sel.dataset.asignarId);
    if (error) { alert("No se pudo asignar: " + error.message); btn.disabled = false; return; }
    await cargar();
  }

  // ---------- modal ----------
  function abrirModal(titulo, html) {
    document.getElementById("cuentaModalTitulo").textContent = titulo;
    document.getElementById("cuentaModalBody").innerHTML = html;
    document.getElementById("cuentaModal").classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
  }
  const cerrarModal = () => document.getElementById("cuentaModal").classList.add("hidden");
  const campo = (etq, inner, cls = "") => `<label class="space-y-1 ${cls}"><span class="font-semibold text-stone-700">${etq}</span>${inner}</label>`;
  const inp = "w-full border border-stone-200 rounded-lg p-2";

  function abrirCuenta(id) {
    if (!listo) { alert("Primero corre fase6_cuentas.sql en Supabase."); return; }
    const c = id ? cuentaPorId(id) : null;
    abrirModal(c ? `Editar cuenta · ${c.nombre}` : "Nueva cuenta", `
      <form id="cuentaForm" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${campo("Nombre *", `<input name="nombre" required value="${esc(c ? c.nombre : "")}" placeholder="Ej.: Banco Pichincha ahorros, Caja local, DeUna" class="${inp}">`, "sm:col-span-2")}
        ${campo("Tipo", `<select name="tipo" class="${inp}">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}" ${c && c.tipo === k ? "selected" : ""}>${t.nombre}</option>`).join("")}</select>`)}
        ${campo("Banco o app", `<input name="banco" value="${esc(c ? c.banco || "" : "")}" placeholder="Ej.: Banco Pichincha" class="${inp}">`)}
        ${campo("N° de cuenta (privado)", `<input name="numero" value="${esc(c ? c.numero || "" : "")}" placeholder="Se muestran solo los 4 últimos" class="${inp}">`)}
        ${campo("Titular", `<input name="titular" value="${esc(c ? c.titular || "" : "")}" class="${inp}">`)}
        ${campo("Saldo inicial *", `<input name="saldo_inicial" type="number" step="0.01" required value="${c ? r2(c.saldo_inicial).toFixed(2) : "0.00"}" class="${inp} text-right font-bold">`)}
        ${campo("¿Desde qué fecha?", `<input name="fecha_inicio" type="date" required value="${esc(c ? c.fecha_inicio : iso(new Date()))}" class="${inp}">`)}
        <p class="sm:col-span-2 text-[11px] text-stone-500 bg-[#fdf3f8] rounded-lg p-2">Pon cuánto dinero había en esta cuenta ese día. Desde esa fecha el sistema suma los cobros y depósitos y resta los gastos y retiros.</p>
        ${c ? `<label class="sm:col-span-2 flex items-center gap-2 font-semibold text-stone-700"><input type="checkbox" name="activa" ${c.activa !== false ? "checked" : ""} class="w-4 h-4 accent-[#ca305a]"> Cuenta activa (desmárcala para archivarla)</label>` : ""}
        <div class="sm:col-span-2 flex justify-between items-center gap-2">
          ${c ? `<button type="button" data-cuenta-borrar="${esc(c.id)}" class="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg font-bold">Eliminar cuenta</button>` : "<span></span>"}
          <button type="submit" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar</button>
        </div>
      </form>`);
    document.getElementById("cuentaForm").addEventListener("submit", (ev) => guardarCuenta(ev, c));
  }

  async function guardarCuenta(ev, c) {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const datos = {
      nombre: String(f.get("nombre") || "").trim(), tipo: f.get("tipo") || "banco",
      banco: String(f.get("banco") || "").trim() || null, numero: String(f.get("numero") || "").trim() || null,
      titular: String(f.get("titular") || "").trim() || null,
      saldo_inicial: r2(f.get("saldo_inicial")), fecha_inicio: f.get("fecha_inicio") || iso(new Date())
    };
    if (!datos.nombre) return;
    let res;
    if (c) { datos.activa = f.get("activa") === "on"; res = await sb.from("cuentas").update(datos).eq("id", c.id); }
    else { datos.orden = cuentas.reduce((m, x) => Math.max(m, x.orden || 0), 0) + 1; res = await sb.from("cuentas").insert([datos]); }
    if (res.error) { alert("No se pudo guardar la cuenta: " + res.error.message); return; }
    cerrarModal();
    await cargar();
  }

  async function borrarCuenta(id) {
    const c = cuentaPorId(id);
    if (!c) return;
    if (!confirm(`¿Eliminar la cuenta "${c.nombre}"?\n\nSe borran sus depósitos, retiros y transferencias. Los cobros y gastos NO se borran, solo quedan sin cuenta.\nSi solo ya no la usas, mejor desmarca "Cuenta activa".`)) return;
    const { error } = await sb.from("cuentas").delete().eq("id", c.id);
    if (error) { alert("No se pudo eliminar: " + error.message); return; }
    if (String(seleccion) === String(c.id)) seleccion = "todas";
    cerrarModal();
    await cargar();
  }

  function abrirMovimiento(tipo = "ingreso") {
    if (!listo) { alert("Primero corre fase6_cuentas.sql en Supabase."); return; }
    if (!activas().length) { alert("Primero crea una cuenta."); return; }
    const origen = seleccion !== "todas" ? seleccion : activas()[0].id;
    const botones = [["ingreso", "Depósito / ingreso"], ["retiro", "Retiro / salida"], ["transferencia", "Transferencia"]];
    abrirModal("Movimiento de dinero", `
      <form id="movForm" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="sm:col-span-2 flex bg-stone-100 rounded-xl p-1 gap-1">
          ${botones.map(([v, t]) => `<label class="flex-1"><input type="radio" name="tipo" value="${v}" ${v === tipo ? "checked" : ""} class="peer sr-only"><span class="block text-center py-2 rounded-lg cursor-pointer font-bold text-stone-600 peer-checked:bg-white peer-checked:text-[#ca305a] peer-checked:shadow">${t}</span></label>`).join("")}
        </div>
        ${campo(`<span data-etq-origen>Cuenta</span>`, `<select name="cuenta_id" class="${inp}">${opcionesHtml(origen, "")}</select>`)}
        ${campo("Hacia la cuenta", `<select name="cuenta_destino_id" class="${inp}">${opcionesHtml(activas().find(c => String(c.id) !== String(origen))?.id, "")}</select>`, "destino")}
        ${campo("Monto *", `<input name="monto" type="number" step="0.01" min="0.01" required class="${inp} text-right font-bold">`)}
        ${campo("Fecha", `<input name="fecha" type="date" value="${iso(new Date())}" class="${inp}">`)}
        ${campo("Descripción", `<input name="descripcion" placeholder="Ej.: depósito de lo vendido en el local, retiro para compras…" class="${inp}">`, "sm:col-span-2")}
        <p class="sm:col-span-2 text-[11px] text-stone-500" data-ayuda></p>
        <div class="sm:col-span-2 flex justify-end"><button type="submit" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar</button></div>
      </form>`);
    const form = document.getElementById("movForm");
    const ayudas = {
      ingreso: "Dinero que entra y no es cobro de un pedido (ej.: aporte tuyo, préstamo). Los cobros de pedidos se suman solos desde Cobros.",
      retiro: "Dinero que sale y no es un gasto del negocio (ej.: retiro personal). Los gastos se restan solos desde Gastos.",
      transferencia: "Pasar dinero de una cuenta tuya a otra (ej.: depositar el efectivo de la caja en el banco). No cuenta como ingreso ni gasto."
    };
    const actualizar = () => {
      const t = form.querySelector("[name=tipo]:checked").value;
      form.querySelector(".destino").classList.toggle("hidden", t !== "transferencia");
      form.querySelector("[data-etq-origen]").textContent = t === "transferencia" ? "Desde la cuenta" : "Cuenta";
      form.querySelector("[data-ayuda]").textContent = ayudas[t];
    };
    form.addEventListener("change", actualizar);
    actualizar();
    form.addEventListener("submit", guardarMovimiento);
  }

  async function guardarMovimiento(ev) {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const tipo = f.get("tipo");
    const datos = { tipo, cuenta_id: Number(f.get("cuenta_id")), monto: r2(f.get("monto")), fecha: f.get("fecha") || iso(new Date()), descripcion: String(f.get("descripcion") || "").trim() || null };
    if (datos.monto <= 0) return;
    if (tipo === "transferencia") {
      datos.cuenta_destino_id = Number(f.get("cuenta_destino_id"));
      if (!datos.cuenta_destino_id || datos.cuenta_destino_id === datos.cuenta_id) { alert("Elige dos cuentas distintas."); return; }
    }
    const { error } = await sb.from("movimientos_cuenta").insert([datos]);
    if (error) { alert("No se pudo guardar: " + error.message); return; }
    cerrarModal();
    await cargar();
  }

  async function borrarMovimiento(id) {
    const x = movs.find(m => String(m.id) === String(id));
    if (!x || !confirm(`¿Eliminar este movimiento de ${dinero(x.monto)}?`)) return;
    const { error } = await sb.from("movimientos_cuenta").delete().eq("id", x.id);
    if (error) { alert("No se pudo eliminar: " + error.message); return; }
    await cargar();
  }

  function setup() {
    const sec = document.getElementById("sectionCuentas");
    if (!sec) return;
    sec.addEventListener("click", (e) => {
      if (e.target.closest("[data-cuenta-editar]")) { abrirCuenta(e.target.closest("[data-cuenta-editar]").dataset.cuentaEditar); return; }
      if (e.target.closest("[data-cuenta-nueva]")) { abrirCuenta(null); return; }
      const t = e.target.closest("[data-cuenta-sel]");
      if (t) { seleccion = String(seleccion) === t.dataset.cuentaSel ? "todas" : t.dataset.cuentaSel; render(); return; }
      if (e.target.closest("#cuentasVerTodas")) { seleccion = "todas"; render(); return; }
      const mv = e.target.closest("[data-cuenta-mov]");
      if (mv) { abrirMovimiento(mv.dataset.cuentaMov); return; }
      const b = e.target.closest("[data-borrar-mov]");
      if (b) { borrarMovimiento(b.dataset.borrarMov); return; }
      if (e.target.closest("[data-asignar-ok]")) { asignar(e.target.closest("[data-asignar-ok]")); return; }
      const vp = e.target.closest("[data-cuenta-ver-pedido]");
      if (vp && window.PedidosAdmin) window.PedidosAdmin.abrirDetalle(vp.dataset.cuentaVerPedido);
    });
    document.getElementById("cuentasRefrescarBtn").addEventListener("click", cargar);
    document.getElementById("cuentasDesde").addEventListener("change", (e) => { filtro.desde = e.target.value; render(); });
    document.getElementById("cuentasHasta").addEventListener("change", (e) => { filtro.hasta = e.target.value; render(); });
    const modal = document.getElementById("cuentaModal");
    modal.addEventListener("click", (e) => {
      if (e.target === modal || e.target.closest("[data-close-modal='cuentaModal']")) { cerrarModal(); return; }
      const d = e.target.closest("[data-cuenta-borrar]");
      if (d) borrarCuenta(d.dataset.cuentaBorrar);
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarModal(); });
    const hoy = new Date();
    filtro.desde = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    document.getElementById("cuentasDesde").value = filtro.desde;
    cargar();
  }

  window.CuentasAdmin = {
    setup, cargar, render, sugerir, opcionesHtml, nombreDe,
    estaListo: () => listo && activas().length > 0
  };
})();
