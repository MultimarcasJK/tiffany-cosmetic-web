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
  const horaDe = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) || !v ? "" : new Date(v).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", hour12: false }));
  // Para gastos y movimientos (solo tienen día) se usa la hora en que se anotaron, si fue ese mismo día
  const horaReg = (x, fecha) => (x.fecha_registro && diaDe(x.fecha_registro) === diaDe(fecha) ? horaDe(x.fecha_registro) : "");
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
    const em = document.getElementById("estadoModal");
    if (em && !em.classList.contains("hidden")) renderEstado();
  }

  // Todo lo que entra o sale de una cuenta, con signo (+ entra, − sale)
  // todo = true: incluye cobros/gastos sin cuenta y todo lo anterior a la fecha de inicio (para el libro)
  function entradas(todo = false) {
    const nombresPedido = {};
    (typeof orders === "undefined" ? [] : orders).forEach(o => { nombresPedido[o.id] = o.nombre_cliente || "Cliente"; });
    const out = [];
    pagos.forEach(p => {
      if (p.cuenta_id == null && !todo) return;
      out.push({ dia: diaDe(p.fecha), hora: horaDe(p.fecha), cuenta: p.cuenta_id, monto: r2(p.monto), clase: "cobro", op: r2(p.monto) < 0 ? "Devolución" : "Cobro de pedido", ref: p.referencia || "",
        concepto: `${r2(p.monto) < 0 ? "Devolución" : "Cobro"} pedido #${corto(p.pedido_id)}`, detalle: [nombresPedido[p.pedido_id], p.metodo].filter(Boolean).join(" · "),
        pedido: p.pedido_id, pago: p.id, orden: p.id });
    });
    gastos.forEach(g => {
      if (g.cuenta_id == null && !todo) return;
      out.push({ dia: diaDe(g.fecha), hora: horaReg(g, g.fecha), cuenta: g.cuenta_id, monto: -r2(g.monto), clase: "gasto", op: "Gasto", ref: "",
        concepto: `Gasto · ${g.categoria || "Otros"}`, detalle: g.descripcion || "", gasto: g.id, orden: g.id });
    });
    movs.forEach(x => {
      const dia = diaDe(x.fecha), hora = horaReg(x, x.fecha), ref = "", ajuste = /^Ajuste de (apertura|cierre)/.test(x.descripcion || "");
      if (x.tipo === "ingreso") out.push({ dia, hora, ref, op: ajuste ? "Ajuste" : "Depósito", ajuste, cuenta: x.cuenta_id, monto: r2(x.monto), clase: "ingreso", concepto: "Depósito / ingreso", detalle: x.descripcion || "", mov: x.id, orden: x.id });
      else if (x.tipo === "retiro" && x.compra_id != null) out.push({ dia, hora, ref: `Compra #${x.compra_id}`, op: "Compra a proveedor", cuenta: x.cuenta_id, monto: -r2(x.monto), clase: "retiro", concepto: "Compra a proveedor", detalle: x.descripcion || "", compra: x.compra_id, orden: x.id });
      else if (x.tipo === "retiro") out.push({ dia, hora, ref, op: ajuste ? "Ajuste" : "Retiro", ajuste, cuenta: x.cuenta_id, monto: -r2(x.monto), clase: "retiro", concepto: "Retiro / salida", detalle: x.descripcion || "", mov: x.id, orden: x.id });
      else if (x.tipo === "transferencia") {
        out.push({ dia, hora, ref, op: "Transferencia enviada", cuenta: x.cuenta_id, monto: -r2(x.monto), clase: "transf", concepto: `Transferencia a ${nombreDe(x.cuenta_destino_id)}`, detalle: x.descripcion || "", mov: x.id, orden: x.id });
        out.push({ dia, hora, ref, op: "Transferencia recibida", cuenta: x.cuenta_destino_id, monto: r2(x.monto), clase: "transf", concepto: `Transferencia desde ${nombreDe(x.cuenta_id)}`, detalle: x.descripcion || "", mov: x.id, orden: x.id });
      }
    });
    if (todo) return out;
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
          <button type="button" data-estado-cuenta="${esc(c.id)}" class="mt-3 w-full py-1.5 rounded-lg bg-[#fdf3f8] hover:bg-pink-100 border border-[#e9bfdf] text-[#8e1f3d] font-bold text-[11px] flex items-center justify-center gap-1.5"><i data-lucide="file-text" class="w-3.5 h-3.5"></i>Estado de cuenta</button>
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
        <td class="py-2.5 px-4 text-right whitespace-nowrap">${e.mov != null ? `<button type="button" data-est-editar-mov="${esc(e.mov)}" class="px-2 py-1 text-stone-500 hover:bg-stone-100 rounded-lg font-bold" title="Editar">✎</button><button type="button" data-borrar-mov="${esc(e.mov)}" class="px-2 py-1 text-red-600 hover:bg-red-50 rounded-lg font-bold" title="Eliminar movimiento">✕</button>` : ""}</td>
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
    if (movs.some(m => m.compra_id != null && String(m.cuenta_id) === String(c.id))) {
      alert(`No se puede eliminar "${c.nombre}" porque de ahí salieron pagos de compras a proveedores.\n\nSi ya no la usas, desmarca "Cuenta activa" para archivarla.`);
      return;
    }
    if (!confirm(`¿Eliminar la cuenta "${c.nombre}"?\n\nSe borran sus depósitos, retiros y transferencias. Los cobros y gastos NO se borran, solo quedan sin cuenta.\nSi solo ya no la usas, mejor desmarca "Cuenta activa".`)) return;
    const { error } = await sb.from("cuentas").delete().eq("id", c.id);
    if (error) { alert("No se pudo eliminar: " + error.message); return; }
    if (String(seleccion) === String(c.id)) seleccion = "todas";
    cerrarModal();
    await cargar();
  }

  function abrirMovimiento(tipo = "ingreso", mov = null) {
    if (!listo) { alert("Primero corre fase6_cuentas.sql en Supabase."); return; }
    if (!activas().length) { alert("Primero crea una cuenta."); return; }
    if (mov) tipo = mov.tipo;
    const origen = mov ? mov.cuenta_id : seleccion !== "todas" ? seleccion : activas()[0].id;
    const botones = [["ingreso", "Depósito / ingreso"], ["retiro", "Retiro / salida"], ["transferencia", "Transferencia"]];
    abrirModal(mov ? "Editar movimiento" : "Movimiento de dinero", `
      <form id="movForm" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="sm:col-span-2 flex bg-stone-100 rounded-xl p-1 gap-1">
          ${botones.map(([v, t]) => `<label class="flex-1"><input type="radio" name="tipo" value="${v}" ${v === tipo ? "checked" : ""} class="peer sr-only"><span class="block text-center py-2 rounded-lg cursor-pointer font-bold text-stone-600 peer-checked:bg-white peer-checked:text-[#ca305a] peer-checked:shadow">${t}</span></label>`).join("")}
        </div>
        ${campo(`<span data-etq-origen>Cuenta</span>`, `<select name="cuenta_id" class="${inp}">${opcionesHtml(origen, "")}</select>`)}
        ${campo("Hacia la cuenta", `<select name="cuenta_destino_id" class="${inp}">${opcionesHtml(mov && mov.cuenta_destino_id ? mov.cuenta_destino_id : activas().find(c => String(c.id) !== String(origen))?.id, "")}</select>`, "destino")}
        ${campo("Monto *", `<input name="monto" type="number" step="0.01" min="0.01" required value="${mov ? r2(mov.monto).toFixed(2) : ""}" class="${inp} text-right font-bold">`)}
        ${campo("Fecha", `<input name="fecha" type="date" value="${mov ? esc(diaDe(mov.fecha)) : iso(new Date())}" class="${inp}">`)}
        ${campo("Descripción", `<input name="descripcion" value="${mov ? esc(mov.descripcion || "") : ""}" placeholder="Ej.: depósito de lo vendido en el local, retiro para compras…" class="${inp}">`, "sm:col-span-2")}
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
    form.addEventListener("submit", (ev) => guardarMovimiento(ev, mov));
  }

  async function guardarMovimiento(ev, mov) {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const tipo = f.get("tipo");
    const datos = { tipo, cuenta_id: Number(f.get("cuenta_id")), monto: r2(f.get("monto")), fecha: f.get("fecha") || iso(new Date()), descripcion: String(f.get("descripcion") || "").trim() || null };
    if (datos.monto <= 0) return;
    if (tipo === "transferencia") {
      datos.cuenta_destino_id = Number(f.get("cuenta_destino_id"));
      if (!datos.cuenta_destino_id || datos.cuenta_destino_id === datos.cuenta_id) { alert("Elige dos cuentas distintas."); return; }
    } else datos.cuenta_destino_id = null;
    const { error } = mov
      ? await sb.from("movimientos_cuenta").update(datos).eq("id", mov.id)
      : await sb.from("movimientos_cuenta").insert([datos]);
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

  // ---------- editar gastos y cobros desde Cuentas ----------
  const CATEGORIAS_GASTO = ["Envíos", "Publicidad", "Empaques", "Compras varias", "Arriendo", "Servicios", "Sueldos", "Comisiones", "Otros"];
  async function refrescarOtros() {
    if (window.ReportesAdmin) window.ReportesAdmin.cargar();
    if (window.CobrosAdmin) window.CobrosAdmin.cargar();
  }

  function abrirGasto(id) {
    const g = gastos.find(x => String(x.id) === String(id));
    if (!g) return;
    const cats = [...new Set([g.categoria || "Otros", ...CATEGORIAS_GASTO])];
    abrirModal("Editar gasto", `
      <form id="gastoEditForm" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${campo("Fecha", `<input name="fecha" type="date" required value="${esc(diaDe(g.fecha))}" class="${inp}">`)}
        ${campo("Categoría", `<select name="categoria" class="${inp}">${cats.map(c => `<option ${c === g.categoria ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>`)}
        ${campo("Descripción", `<input name="descripcion" value="${esc(g.descripcion || "")}" class="${inp}">`, "sm:col-span-2")}
        ${campo("Salió de la cuenta", `<select name="cuenta_id" class="${inp}">${opcionesHtml(g.cuenta_id)}</select>`)}
        ${campo("Monto *", `<input name="monto" type="number" step="0.01" min="0.01" required value="${r2(g.monto).toFixed(2)}" class="${inp} text-right font-bold">`)}
        <div class="sm:col-span-2 flex justify-between items-center gap-2">
          <button type="button" data-borrar-gasto-cta="${esc(g.id)}" class="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg font-bold">Eliminar gasto</button>
          <button type="submit" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar cambios</button>
        </div>
      </form>`);
    document.getElementById("gastoEditForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const cuenta_id = f.get("cuenta_id") ? Number(f.get("cuenta_id")) : null;
      const datos = { fecha: f.get("fecha"), categoria: f.get("categoria"), descripcion: String(f.get("descripcion") || "").trim() || null,
        monto: r2(f.get("monto")), cuenta_id, metodo: cuenta_id ? nombreDe(cuenta_id) : (g.metodo || "Otro") };
      if (datos.monto <= 0) return;
      const { error } = await sb.from("gastos").update(datos).eq("id", g.id);
      if (error) { alert("No se pudo guardar: " + error.message); return; }
      cerrarModal(); await cargar(); refrescarOtros();
    });
  }

  async function borrarGasto(id) {
    const g = gastos.find(x => String(x.id) === String(id));
    if (!g || !confirm(`¿Eliminar el gasto de ${dinero(g.monto)} (${g.categoria})? También se quita de Gastos y Reportes.`)) return;
    const { error } = await sb.from("gastos").delete().eq("id", g.id);
    if (error) { alert("No se pudo eliminar: " + error.message); return; }
    cerrarModal(); await cargar(); refrescarOtros();
  }

  function abrirPagoCuenta(id) {
    const p = pagos.find(x => String(x.id) === String(id));
    if (!p) return;
    abrirModal(`Cobro del pedido #${corto(p.pedido_id)} · ${dinero(p.monto)}`, `
      <form id="pagoCuentaForm" class="space-y-3">
        ${campo("Entró a la cuenta", `<select name="cuenta_id" class="${inp}">${opcionesHtml(p.cuenta_id)}</select>`)}
        <p class="text-[11px] text-stone-500 bg-[#fdf3f8] rounded-lg p-2">Aquí puedes cambiar la cuenta donde entró el dinero. Para cambiar el monto o eliminar el cobro hazlo en <b>Cobros</b>, porque eso cambia también el saldo del pedido.</p>
        <div class="flex justify-between items-center gap-2">
          <button type="button" data-cuenta-ver-pedido="${esc(p.pedido_id)}" class="px-3 py-2 bg-stone-100 hover:bg-stone-200 rounded-lg font-bold">Ver pedido</button>
          <button type="submit" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar</button>
        </div>
      </form>`);
    document.getElementById("pagoCuentaForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const v = new FormData(ev.target).get("cuenta_id");
      const { error } = await sb.from("pagos").update({ cuenta_id: v ? Number(v) : null }).eq("id", p.id);
      if (error) { alert("No se pudo guardar: " + error.message); return; }
      cerrarModal(); await cargar(); refrescarOtros();
    });
  }

  // ---------- estado de cuenta ----------
  const PERIODOS = [["historico", "Histórico completo"], ["hoy", "Hoy"], ["7d", "Últimos 7 días"], ["mes", "Este mes"], ["mesAnt", "Mes anterior"]];
  const est = { cuenta: null, periodo: "historico", desde: "", hasta: "", dir: "todos", op: "", orden: "desc", texto: "" };

  function rangoEstado() {
    const h = new Date();
    if (est.periodo === "hoy") return [iso(h), iso(h)];
    if (est.periodo === "7d") return [iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() - 6)), iso(h)];
    if (est.periodo === "mes") return [iso(new Date(h.getFullYear(), h.getMonth(), 1)), iso(h)];
    if (est.periodo === "mesAnt") return [iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), iso(new Date(h.getFullYear(), h.getMonth(), 0))];
    if (est.periodo === "rango") return [est.desde || "", est.hasta || ""];
    return ["", ""];
  }

  // Calcula todo el extracto de una cuenta para el período elegido
  function datosEstado() {
    const c = cuentaPorId(est.cuenta);
    if (!c) return null;
    let saldo = r2(c.saldo_inicial);
    const todas = entradas().filter(e => String(e.cuenta) === String(c.id))
      .sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : (a.hora || "") < (b.hora || "") ? -1 : (a.hora || "") > (b.hora || "") ? 1 : a.orden - b.orden));
    todas.forEach(e => { saldo = r2(saldo + e.monto); e.saldo = saldo; });
    const [d1, d2] = rangoEstado();
    const antes = todas.filter(e => d1 && e.dia < d1);
    const saldoIni = antes.length ? antes[antes.length - 1].saldo : r2(c.saldo_inicial);
    const periodo = todas.filter(e => (!d1 || e.dia >= d1) && (!d2 || e.dia <= d2));
    const entra = periodo.filter(e => e.monto > 0).reduce((a, e) => a + e.monto, 0);
    const sale = periodo.filter(e => e.monto < 0).reduce((a, e) => a - e.monto, 0);
    const saldoFin = r2(saldoIni + entra - sale);
    const t = est.texto.trim().toLowerCase();
    let filas = periodo.filter(e => (est.dir === "todos" || (est.dir === "entradas" ? e.monto > 0 : e.monto < 0))
      && (!est.op || e.op === est.op)
      && (!t || window.coincideBusqueda([e.op, e.concepto, e.detalle, e.ref].join(" "), t)));
    if (est.orden === "desc") filas = filas.slice().reverse();
    return { c, d1, d2, saldoIni, entra: r2(entra), sale: r2(sale), saldoFin, periodo, filas, ops: [...new Set(todas.map(e => e.op))] };
  }

  const textoRango = (d1, d2) => (!d1 && !d2 ? "Histórico completo" : `${d1 ? fechaCorta(d1) : "inicio"} – ${d2 ? fechaCorta(d2) : "hoy"}`);

  function abrirEstado(id) {
    if (!id || !cuentaPorId(id)) { alert("Primero crea una cuenta."); return; }
    est.cuenta = id;
    document.getElementById("estadoModal").classList.remove("hidden");
    document.body.style.overflow = "hidden";
    renderEstado();
  }
  function cerrarEstado() {
    const m = document.getElementById("estadoModal");
    if (!m || m.classList.contains("hidden")) return;
    m.classList.add("hidden");
    document.body.style.overflow = "";
  }

  function renderEstado() {
    const d = datosEstado();
    if (!d) return;
    const c = d.c, t = TIPOS[c.tipo] || TIPOS.otro;
    const num = String(c.numero || "").replace(/\s/g, "");
    document.getElementById("estadoCab").innerHTML = `
      <div class="flex items-start gap-3 min-w-0">
        <div class="w-12 h-12 shrink-0 rounded-2xl bg-[#ca305a] text-white flex items-center justify-center shadow-md"><i data-lucide="${t.icono}" class="w-6 h-6"></i></div>
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2 text-[10px] font-bold">
            <span class="px-2 py-0.5 rounded-md bg-[#ca305a] text-white tracking-wider">ESTADO DE CUENTA</span>
            <span class="px-2 py-0.5 rounded-md bg-[#fdf3f8] border border-[#e9bfdf] text-[#8e1f3d]">USD</span>
            <span class="text-stone-500">${esc(t.nombre)}</span>
          </div>
          <div class="flex flex-wrap items-center gap-2 mt-1">
            <h3 class="text-lg sm:text-xl font-extrabold text-stone-900 uppercase truncate">${esc(c.nombre)}</h3>
            <select id="estadoCambiar" class="border border-[#e9bfdf] rounded-lg px-2 py-1 text-xs font-semibold bg-white">${cuentas.map(x => `<option value="${esc(x.id)}" ${String(x.id) === String(c.id) ? "selected" : ""}>Cambiar a: ${esc(x.nombre)}</option>`).join("")}</select>
          </div>
          <div class="text-[11px] text-stone-500 mt-0.5">${[c.banco ? "Banco / app: <b>" + esc(c.banco) + "</b>" : "", num ? "N° •••• " + esc(num.slice(-4)) : "", c.titular ? "Titular: <b>" + esc(c.titular) + "</b>" : "", "Desde " + fechaCorta(c.fecha_inicio)].filter(Boolean).join(" · ")}</div>
        </div>
      </div>`;
    const k = (tt, v, sub, cl, extra = "") => `<div class="rounded-2xl border p-3 sm:p-4 ${extra || "bg-white border-[#e9bfdf]"}"><div class="kpi-titulo">${tt}</div><div class="text-lg sm:text-2xl font-extrabold mt-1 tabular-nums ${cl}">${v}</div><div class="text-[10px] text-stone-500 mt-0.5">${sub}</div></div>`;
    document.getElementById("estadoKpis").innerHTML =
      k("Saldo inicial", dinero(d.saldoIni), d.d1 ? "al " + fechaCorta(d.d1) : "al abrir la cuenta", "text-stone-900") +
      k("Total entradas (+)", "+" + dinero(d.entra), "cobros, depósitos y traspasos", "text-emerald-700", "bg-emerald-50/60 border-emerald-200") +
      k("Total salidas (−)", "−" + dinero(d.sale), "gastos, retiros y traspasos", "text-red-600", "bg-red-50/60 border-red-200") +
      k("Saldo disponible", dinero(d.saldoFin), `${d.periodo.length} movimiento${d.periodo.length === 1 ? "" : "s"}`, d.saldoFin < 0 ? "text-red-600" : "text-[#ca305a]", "bg-[#fdf3f8] border-[#ca305a]/40");
    document.querySelectorAll("[data-est-periodo]").forEach(b => {
      b.className = "px-3 py-1.5 rounded-lg font-bold " + (b.dataset.estPeriodo === est.periodo ? "bg-[#ca305a] text-white" : "text-stone-600 hover:bg-stone-100");
    });
    document.querySelectorAll("[data-est-dir]").forEach(b => {
      const on = b.dataset.estDir === est.dir;
      const col = b.dataset.estDir === "entradas" ? "text-emerald-700" : b.dataset.estDir === "salidas" ? "text-red-600" : "text-stone-700";
      b.className = `px-3 py-1.5 rounded-lg font-bold ${col} ${on ? "bg-white shadow" : ""}`;
    });
    const sel = document.getElementById("estadoOp");
    sel.innerHTML = `<option value="">Todas las operaciones</option>` + d.ops.map(o => `<option ${o === est.op ? "selected" : ""}>${esc(o)}</option>`).join("");
    document.getElementById("estadoOrden").innerHTML = `<i data-lucide="arrow-up-down" class="w-3.5 h-3.5"></i>${est.orden === "desc" ? "Recientes primero" : "Antiguos primero"}`;
    document.getElementById("estadoDesde").value = d.d1 || "";
    document.getElementById("estadoHasta").value = d.d2 || "";

    const colores = { cobro: "bg-emerald-50 text-emerald-800 border-emerald-200", gasto: "bg-red-50 text-red-700 border-red-200", ingreso: "bg-sky-50 text-sky-800 border-sky-200", retiro: "bg-amber-50 text-amber-800 border-amber-200", transf: "bg-violet-50 text-violet-800 border-violet-200" };
    document.getElementById("estadoFilas").innerHTML = d.filas.length ? d.filas.map(e => `
      <tr class="hover:bg-[#fdf3f8]/60">
        <td class="py-2.5 px-3 whitespace-nowrap"><div class="font-bold text-stone-800">${fechaCorta(e.dia)}</div><div class="text-[10px] text-stone-400">${esc(e.hora || "")}</div></td>
        <td class="py-2.5 px-3"><span class="px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${colores[e.clase] || ""}">${esc(e.op)}</span></td>
        <td class="py-2.5 px-3 max-w-[260px]"><div class="font-semibold text-stone-800 truncate">${esc(e.concepto)}</div><div class="text-[10px] text-stone-500 truncate">${esc(e.detalle)}</div></td>
        <td class="py-2.5 px-3 text-stone-500">${esc(e.ref || "S/R")}</td>
        <td class="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums">${e.monto > 0 ? "+" + dinero(e.monto) : "–"}</td>
        <td class="py-2.5 px-3 text-right font-bold text-red-600 tabular-nums">${e.monto < 0 ? "−" + dinero(-e.monto) : "–"}</td>
        <td class="py-2.5 px-3 text-right font-extrabold tabular-nums ${e.saldo < 0 ? "text-red-600" : "text-stone-900"}">${dinero(e.saldo)}</td>
        <td class="py-2.5 px-2 text-right whitespace-nowrap">
          ${e.mov != null ? `<button type="button" data-est-editar-mov="${esc(e.mov)}" class="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100" title="Editar"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button><button type="button" data-borrar-mov="${esc(e.mov)}" class="p-1.5 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50" title="Eliminar"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>` : ""}
          ${e.gasto != null ? `<button type="button" data-est-editar-gasto="${esc(e.gasto)}" class="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100" title="Editar"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button><button type="button" data-borrar-gasto-cta="${esc(e.gasto)}" class="p-1.5 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50" title="Eliminar"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>` : ""}
          ${e.pago != null ? `<button type="button" data-est-editar-pago="${esc(e.pago)}" class="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100" title="Cambiar cuenta"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>` : ""}
        </td>
      </tr>`).join("") : `<tr><td colspan="8" class="py-10 text-center text-stone-400">No hay movimientos con estos filtros.</td></tr>`;
    if (window.lucide) window.lucide.createIcons();
  }

  function filasExport(d) {
    return d.filas.map(e => [e.dia, e.hora || "", e.op, e.concepto, e.detalle || "", e.ref || "", e.monto > 0 ? e.monto : "", e.monto < 0 ? -e.monto : "", e.saldo]);
  }

  function exportarEstado() {
    const d = datosEstado();
    if (!d || !window.XlsxMini) return;
    const resumen = [["Estado de cuenta", d.c.nombre], ["Banco / app", d.c.banco || ""], ["Período", textoRango(d.d1, d.d2)],
      ["Saldo inicial", d.saldoIni], ["Total entradas", d.entra], ["Total salidas", d.sale], ["Saldo disponible", d.saldoFin], ["Movimientos", d.periodo.length]];
    const mov = [["Fecha", "Hora", "Operación", "Descripción", "Detalle", "Referencia", "Entrada", "Salida", "Saldo"], ...filasExport(d)];
    const limpio = String(d.c.nombre).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-");
    window.XlsxMini.descargar(`Estado-de-cuenta-${limpio}-${d.d1 || "inicio"}-a-${d.d2 || iso(new Date())}.xlsx`, [
      { nombre: "Movimientos", filas: mov }, { nombre: "Resumen", filas: resumen }
    ]);
  }

  function imprimirEstado() {
    const d = datosEstado();
    if (!d) return;
    const w = window.open("", "_blank");
    if (!w) { alert("Permite las ventanas emergentes para imprimir."); return; }
    const filas = d.filas.map(e => `<tr><td>${fechaCorta(e.dia)} ${esc(e.hora || "")}</td><td>${esc(e.op)}</td><td><b>${esc(e.concepto)}</b><br><small>${esc(e.detalle)}</small></td><td>${esc(e.ref || "S/R")}</td>
      <td class="n v">${e.monto > 0 ? "+" + dinero(e.monto) : ""}</td><td class="n r">${e.monto < 0 ? "−" + dinero(-e.monto) : ""}</td><td class="n"><b>${dinero(e.saldo)}</b></td></tr>`).join("");
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Estado de cuenta · ${esc(d.c.nombre)}</title><style>
      *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#1c1917;margin:24px;font-size:11px}
      .cab{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #ca305a;padding-bottom:10px;margin-bottom:14px}
      .marca{color:#430b1b;font-size:18px;font-weight:800;letter-spacing:.04em} .sub{color:#8e1f3d;font-weight:700;font-size:10px;letter-spacing:.1em}
      h1{font-size:16px;margin:4px 0 0} .gris{color:#78716c}
      .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0 16px} .k{border:1px solid #e9bfdf;border-radius:8px;padding:8px}
      .k span{display:block;font-size:9px;font-weight:700;color:#8e1f3d;text-transform:uppercase;letter-spacing:.06em} .k b{font-size:15px}
      table{width:100%;border-collapse:collapse} th{background:#fdf3f8;color:#430b1b;text-align:left;font-size:9px;text-transform:uppercase;letter-spacing:.05em;padding:6px;border-bottom:2px solid #e9bfdf}
      td{padding:6px;border-bottom:1px solid #f1e4ec;vertical-align:top} small{color:#78716c} .n{text-align:right;white-space:nowrap} .v{color:#047857} .r{color:#dc2626}
      .pie{margin-top:14px;color:#a8a29e;font-size:9px;text-align:center} @page{margin:12mm}
    </style></head><body>
      <div class="cab"><div><div class="marca">TIFFANY COSMETIC</div><div class="sub">ESTADO DE CUENTA</div><h1>${esc(d.c.nombre)}</h1>
        <div class="gris">${[d.c.banco, d.c.numero ? "N° •••• " + String(d.c.numero).replace(/\s/g, "").slice(-4) : "", d.c.titular ? "Titular: " + d.c.titular : ""].filter(Boolean).map(esc).join(" · ")}</div></div>
        <div class="gris" style="text-align:right">Período: <b>${textoRango(d.d1, d.d2)}</b><br>Emitido: ${new Date().toLocaleString("es-EC")}</div></div>
      <div class="kpis"><div class="k"><span>Saldo inicial</span><b>${dinero(d.saldoIni)}</b></div><div class="k"><span>Entradas (+)</span><b class="v">+${dinero(d.entra)}</b></div>
        <div class="k"><span>Salidas (−)</span><b class="r">−${dinero(d.sale)}</b></div><div class="k"><span>Saldo disponible</span><b>${dinero(d.saldoFin)}</b></div></div>
      <table><thead><tr><th>Fecha</th><th>Operación</th><th>Descripción</th><th>Referencia</th><th class="n">Entradas</th><th class="n">Salidas</th><th class="n">Saldo</th></tr></thead>
      <tbody>${filas || `<tr><td colspan="7" style="text-align:center;padding:20px" class="gris">Sin movimientos</td></tr>`}</tbody></table>
      <div class="pie">Documento interno de Tiffany Cosmetic · ${d.periodo.length} movimientos</div>
      <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`);
    w.document.close();
  }

  function setupEstado() {
    const div = document.createElement("div");
    div.id = "estadoModal";
    div.className = "fixed inset-0 z-[56] hidden bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4";
    div.innerHTML = `
      <div class="bg-[#fffafd] rounded-2xl max-w-6xl w-full shadow-2xl border border-[#e9bfdf] text-xs max-h-[95vh] flex flex-col overflow-hidden">
        <div class="p-4 border-b border-[#e9bfdf] bg-white flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div id="estadoCab" class="min-w-0"></div>
          <div class="flex items-center gap-2 shrink-0">
            <button type="button" id="estadoExcel" class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5"><i data-lucide="download" class="w-4 h-4"></i>Exportar Excel</button>
            <button type="button" id="estadoImprimir" class="px-3 py-2 bg-white hover:bg-stone-50 border border-stone-300 rounded-xl font-bold flex items-center gap-1.5"><i data-lucide="printer" class="w-4 h-4"></i>Imprimir / PDF</button>
            <button type="button" id="estadoCerrarX" class="p-2 rounded-xl border border-stone-200 hover:bg-stone-100" title="Cerrar"><i data-lucide="x" class="w-4 h-4"></i></button>
          </div>
        </div>
        <div class="overflow-y-auto p-3 sm:p-4 space-y-3">
          <div id="estadoKpis" class="grid grid-cols-2 lg:grid-cols-4 gap-3"></div>
          <div class="bg-white border border-[#e9bfdf] rounded-2xl p-3 space-y-3">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="font-bold text-stone-700 mr-1 flex items-center gap-1"><i data-lucide="calendar" class="w-3.5 h-3.5"></i>Período:</span>
              ${PERIODOS.map(([v, tt]) => `<button type="button" data-est-periodo="${v}">${tt}</button>`).join("")}
              <div class="flex items-center gap-1.5 lg:ml-auto">
                <span class="text-stone-500 font-semibold">Desde</span><input type="date" id="estadoDesde" class="border border-stone-200 rounded-lg p-1.5">
                <span class="text-stone-500 font-semibold">Hasta</span><input type="date" id="estadoHasta" class="border border-stone-200 rounded-lg p-1.5">
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
              <div class="flex bg-stone-100 rounded-xl p-1 gap-1">
                <button type="button" data-est-dir="todos">Todos</button><button type="button" data-est-dir="entradas">Entradas (+)</button><button type="button" data-est-dir="salidas">Salidas (−)</button>
              </div>
              <select id="estadoOp" class="border border-stone-200 rounded-lg p-1.5 font-semibold"></select>
              <button type="button" id="estadoOrden" class="px-2.5 py-1.5 rounded-lg hover:bg-stone-100 font-bold flex items-center gap-1.5"></button>
              <input id="estadoBuscar" placeholder="Buscar por cliente, pedido, referencia, detalle…" class="flex-1 min-w-[180px] border border-stone-200 rounded-lg p-1.5">
            </div>
          </div>
          <div class="bg-white border border-[#e9bfdf] rounded-2xl overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-[#fdf3f8] text-[#430b1b] border-b border-[#e9bfdf] uppercase tracking-wider text-[10px]">
                  <tr><th class="py-3 px-3">Fecha / hora</th><th class="py-3 px-3">Operación</th><th class="py-3 px-3">Descripción / detalle</th><th class="py-3 px-3">Referencia</th>
                      <th class="py-3 px-3 text-right">Entradas (+)</th><th class="py-3 px-3 text-right">Salidas (−)</th><th class="py-3 px-3 text-right">Saldo resultante</th><th class="py-3 px-2"></th></tr>
                </thead>
                <tbody id="estadoFilas" class="divide-y divide-stone-100"></tbody>
              </table>
            </div>
          </div>
        </div>
        <div class="px-4 py-3 border-t border-[#e9bfdf] bg-white flex items-center justify-between gap-2">
          <span class="text-[11px] text-stone-500">Extracto interno para revisar y cuadrar con tu banco.</span>
          <button type="button" id="estadoCerrar" class="px-4 py-2 bg-[#ca305a] hover:bg-[#b0264d] text-white rounded-xl font-bold">Cerrar estado de cuenta</button>
        </div>
      </div>`;
    document.body.appendChild(div);
    div.addEventListener("click", (e) => {
      if (e.target === div || e.target.closest("#estadoCerrar") || e.target.closest("#estadoCerrarX")) { cerrarEstado(); return; }
      const p = e.target.closest("[data-est-periodo]");
      if (p) { est.periodo = p.dataset.estPeriodo; renderEstado(); return; }
      const dr = e.target.closest("[data-est-dir]");
      if (dr) { est.dir = dr.dataset.estDir; renderEstado(); return; }
      if (e.target.closest("#estadoOrden")) { est.orden = est.orden === "desc" ? "asc" : "desc"; renderEstado(); return; }
      if (e.target.closest("#estadoExcel")) { exportarEstado(); return; }
      if (e.target.closest("#estadoImprimir")) { imprimirEstado(); return; }
      const em = e.target.closest("[data-est-editar-mov]");
      if (em) { abrirMovimiento(null, movs.find(m => String(m.id) === em.dataset.estEditarMov)); return; }
      const eg = e.target.closest("[data-est-editar-gasto]");
      if (eg) { abrirGasto(eg.dataset.estEditarGasto); return; }
      const bg = e.target.closest("[data-borrar-gasto-cta]");
      if (bg) { borrarGasto(bg.dataset.borrarGastoCta); return; }
      const ep = e.target.closest("[data-est-editar-pago]");
      if (ep) { abrirPagoCuenta(ep.dataset.estEditarPago); return; }
      const bm = e.target.closest("[data-borrar-mov]");
      if (bm) borrarMovimiento(bm.dataset.borrarMov);
    });
    div.addEventListener("change", (e) => {
      if (e.target.id === "estadoCambiar") { est.cuenta = e.target.value; renderEstado(); }
      else if (e.target.id === "estadoOp") { est.op = e.target.value; renderEstado(); }
      else if (e.target.id === "estadoDesde" || e.target.id === "estadoHasta") {
        est.periodo = "rango";
        est.desde = document.getElementById("estadoDesde").value;
        est.hasta = document.getElementById("estadoHasta").value;
        renderEstado();
      }
    });
    div.querySelector("#estadoBuscar").addEventListener("input", (e) => { est.texto = e.target.value; renderEstado(); });
  }

  function setup() {
    const sec = document.getElementById("sectionCuentas");
    if (!sec) return;
    sec.addEventListener("click", (e) => {
      const ec = e.target.closest("[data-estado-cuenta]");
      if (ec) { abrirEstado(ec.dataset.estadoCuenta || (seleccion !== "todas" ? seleccion : (activas()[0] || {}).id)); return; }
      if (e.target.closest("[data-cuenta-editar]")) { abrirCuenta(e.target.closest("[data-cuenta-editar]").dataset.cuentaEditar); return; }
      if (e.target.closest("[data-cuenta-nueva]")) { abrirCuenta(null); return; }
      const t = e.target.closest("[data-cuenta-sel]");
      if (t) { seleccion = String(seleccion) === t.dataset.cuentaSel ? "todas" : t.dataset.cuentaSel; render(); return; }
      if (e.target.closest("#cuentasVerTodas")) { seleccion = "todas"; render(); return; }
      const mv = e.target.closest("[data-cuenta-mov]");
      if (mv) { abrirMovimiento(mv.dataset.cuentaMov); return; }
      const b = e.target.closest("[data-borrar-mov]");
      if (b) { borrarMovimiento(b.dataset.borrarMov); return; }
      const em = e.target.closest("[data-est-editar-mov]");
      if (em) { abrirMovimiento(null, movs.find(m => String(m.id) === em.dataset.estEditarMov)); return; }
      if (e.target.closest("[data-asignar-ok]")) { asignar(e.target.closest("[data-asignar-ok]")); return; }
      const vp = e.target.closest("[data-cuenta-ver-pedido]");
      if (vp && window.PedidosAdmin) window.PedidosAdmin.abrirDetalle(vp.dataset.cuentaVerPedido);
    });
    document.getElementById("cuentasRefrescarBtn").addEventListener("click", cargar);
    setupEstado();
    document.getElementById("cuentasDesde").addEventListener("change", (e) => { filtro.desde = e.target.value; render(); });
    document.getElementById("cuentasHasta").addEventListener("change", (e) => { filtro.hasta = e.target.value; render(); });
    const modal = document.getElementById("cuentaModal");
    modal.addEventListener("click", (e) => {
      if (e.target === modal || e.target.closest("[data-close-modal='cuentaModal']")) { cerrarModal(); return; }
      const d = e.target.closest("[data-cuenta-borrar]");
      if (d) { borrarCuenta(d.dataset.cuentaBorrar); return; }
      const bg = e.target.closest("[data-borrar-gasto-cta]");
      if (bg) { borrarGasto(bg.dataset.borrarGastoCta); return; }
      const vp = e.target.closest("[data-cuenta-ver-pedido]");
      if (vp && window.PedidosAdmin) { cerrarModal(); cerrarEstado(); window.PedidosAdmin.abrirDetalle(vp.dataset.cuentaVerPedido); }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { cerrarModal(); cerrarEstado(); } });
    const hoy = new Date();
    filtro.desde = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    document.getElementById("cuentasDesde").value = filtro.desde;
    cargar();
  }

  // Resumen de un día por cuenta (lo usa Apertura y cierre)
  function resumenDia(dia) {
    const lista = entradas();
    return activas().map(c => {
      const propias = lista.filter(e => String(e.cuenta) === String(c.id));
      const antes = propias.filter(e => e.dia < dia).reduce((a, e) => a + e.monto, 0);
      const delDia = propias.filter(e => e.dia === dia);
      // Los ajustes de apertura/cierre no son ventas ni gastos: no se muestran como entradas/salidas
      const normales = delDia.filter(e => !e.ajuste);
      const entra = normales.filter(e => e.monto > 0).reduce((a, e) => a + e.monto, 0);
      const sale = normales.filter(e => e.monto < 0).reduce((a, e) => a - e.monto, 0);
      const inicio = dia < String(c.fecha_inicio || "") ? 0 : r2(r2(c.saldo_inicial) + antes);
      const fin = r2(inicio + delDia.reduce((a, e) => a + e.monto, 0));
      return { id: c.id, nombre: c.nombre, tipo: c.tipo, inicio, entradas: r2(entra), salidas: r2(sale), fin, movimientos: delDia.length };
    });
  }

  async function ajustar(cuentaId, diferencia, dia, motivo) {
    const monto = r2(Math.abs(diferencia));
    if (!monto) return null;
    return sb.from("movimientos_cuenta").insert([{ cuenta_id: Number(cuentaId), tipo: diferencia > 0 ? "ingreso" : "retiro", monto, fecha: dia,
      descripcion: `${motivo} (${diferencia > 0 ? "sobrante" : "faltante"})` }]);
  }

  window.CuentasAdmin = {
    setup, cargar, render, sugerir, opcionesHtml, nombreDe, resumenDia, ajustar,
    libro: () => entradas(true), saldos: () => saldos(entradas()), getCuentas: () => cuentas.slice(),
    estaListo: () => listo && activas().length > 0
  };
})();
