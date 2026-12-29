// =====================================================================
// SISTEMA TIFFANY · FASE 9: BALANCE Y LIBRO DE MOVIMIENTOS
// Balance: lo que tienes (dinero, mercadería a costo, por cobrar, otros
// bienes) − lo que debes (servicios del mes, deudas) = patrimonio.
// Libro: todos los cobros, gastos y movimientos de dinero, exportable.
// Usa sb, orders y products de admin.html, y CuentasAdmin / CobrosAdmin.
// =====================================================================
(function () {
  const CAT_ACTIVO = ["Equipos y muebles", "Depósito / garantía", "Préstamo que diste", "Otro bien"];
  const CAT_PASIVO = ["Proveedor", "Préstamo", "Tarjeta de crédito", "Sueldo por pagar", "Impuestos", "Otra deuda"];
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => ((parseFloat(n) || 0) < 0 ? "-$" : "$") + Math.abs(parseFloat(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const r2 = (n) => Math.round((parseFloat(n) || 0) * 100) / 100;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const deIso = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
  const fCorta = (s) => deIso(s).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" });
  const hoyLargo = () => { const t = new Date().toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); };

  let items = [], inventario = [], costos = {}, servicios = [], gastosServ = [];
  let listo = false, cargado = false;
  let pestana = "balance";
  const libroF = { desde: "", hasta: "", cuenta: "", op: "", texto: "" };

  const K = () => (window.CuentasAdmin && window.CuentasAdmin.estaListo() ? window.CuentasAdmin : null);

  async function cargar() {
    if (typeof sb === "undefined" || !sb) return;
    const [b, inv, cos, ser, gas] = await Promise.all([
      sb.from("balance_items").select("*").order("fecha", { ascending: false }),
      sb.from("inventario").select("*"),
      sb.from("costos").select("*"),
      sb.from("servicios").select("*"),
      sb.from("gastos").select("*")
    ]);
    if (window.CuentasAdmin) await window.CuentasAdmin.cargar();
    if (window.CobrosAdmin && !window.CobrosAdmin.estaListo()) await window.CobrosAdmin.cargar();
    if (window.ComprasAdmin) await window.ComprasAdmin.cargar();
    listo = !b.error;
    const aviso = document.getElementById("contaAviso");
    if (aviso) {
      aviso.textContent = "Falta un paso: corre fase9_balance.sql en Supabase para poder anotar otros bienes y deudas.";
      aviso.classList.toggle("hidden", listo);
    }
    items = b.data || [];
    inventario = inv.error ? [] : inv.data || [];
    costos = {};
    (cos.error ? [] : cos.data || []).forEach(c => { costos[c.producto_id] = parseFloat(c.costo) || 0; });
    servicios = ser.error ? [] : ser.data || [];
    gastosServ = (gas.error ? [] : gas.data || []).filter(g => g.servicio_id != null);
    cargado = true;
    render();
  }

  // ---------- cálculo del balance ----------
  function calcular() {
    // Dinero en cuentas
    const cuentas = K() ? K().getCuentas().filter(c => c.activa !== false) : [];
    const s = K() ? K().saldos() : {};
    const dineroFilas = cuentas.map(c => ({ nombre: c.nombre, monto: r2(s[c.id]) }));
    const totalDinero = r2(dineroFilas.reduce((a, x) => a + x.monto, 0));

    // Mercadería en stock a costo
    const prods = typeof products === "undefined" ? [] : products;
    const conStock = inventario.filter(i => (parseFloat(i.stock) || 0) > 0);
    let aCosto = 0, aVenta = 0, sinCosto = 0, unidades = 0;
    conStock.forEach(i => {
      const st = parseFloat(i.stock) || 0;
      unidades += st;
      if (costos[i.producto_id] != null) aCosto += st * costos[i.producto_id]; else sinCosto++;
      const p = prods.find(x => String(x.id) === String(i.producto_id));
      if (p) aVenta += st * (parseFloat(p.precio_unitario ?? p.price) || 0);
    });

    // Clientes que deben
    const C = window.CobrosAdmin;
    const ords = typeof orders === "undefined" ? [] : orders;
    const deudores = C && C.estaListo() ? ords.filter(o => C.saldoDe(o) > 0.009) : [];
    const porCobrar = r2(deudores.reduce((a, o) => a + C.saldoDe(o), 0));

    // Servicios del mes sin pagar
    const h = new Date();
    const inicioMes = iso(new Date(h.getFullYear(), h.getMonth(), 1));
    const servPend = servicios.filter(sv => sv.activo !== false && !gastosServ.some(g => String(g.servicio_id) === String(sv.id) && String(g.fecha).slice(0, 10) >= inicioMes));
    const totalServ = r2(servPend.reduce((a, sv) => a + (parseFloat(sv.monto_estimado) || 0), 0));

    const activosManual = items.filter(i => i.tipo === "activo");
    const pasivosManual = items.filter(i => i.tipo === "pasivo");
    const tAM = r2(activosManual.reduce((a, i) => a + (parseFloat(i.monto) || 0), 0));
    const tPM = r2(pasivosManual.reduce((a, i) => a + (parseFloat(i.monto) || 0), 0));

    const activos = r2(totalDinero + r2(aCosto) + porCobrar + tAM);
    // Compras a proveedores que todavía no se terminan de pagar
    const comprasPend = window.ComprasAdmin ? window.ComprasAdmin.porPagar() : [];
    const totalCompras = r2(comprasPend.reduce((a, c) => a + c.debe, 0));
    const pasivos = r2(totalServ + totalCompras + tPM);
    return { dineroFilas, totalDinero, aCosto: r2(aCosto), aVenta: r2(aVenta), sinCosto, unidades, productosStock: conStock.length,
      porCobrar, deudores: deudores.length, servPend, totalServ, comprasPend, totalCompras, activosManual, pasivosManual, tAM, tPM, activos, pasivos, patrimonio: r2(activos - pasivos) };
  }

  // ---------- pantalla ----------
  function render() {
    const cont = document.getElementById("contaContenido");
    if (!cont) return;
    document.querySelectorAll("[data-conta-tab]").forEach(b => {
      b.className = `px-3 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition ${b.dataset.contaTab === pestana ? "bg-[#ca305a] text-white shadow-md shadow-pink-600/30" : "bg-[#fdf3f8] text-[#8e1f3d] hover:bg-pink-100 border border-[#e9bfdf]"}`;
    });
    if (!cargado) { cont.innerHTML = `<p class="py-10 text-center text-stone-400 text-xs">Cargando…</p>`; return; }
    cont.innerHTML = pestana === "balance" ? vistaBalance() : vistaLibro();
    if (window.lucide) window.lucide.createIcons();
  }

  function vistaBalance() {
    const b = calcular();
    const fila = (nombre, monto, sub = "", cls = "", acciones = "") => `
      <div class="flex items-start justify-between gap-3 py-2 ${cls}">
        <div class="min-w-0"><div class="text-stone-800">${nombre}</div>${sub ? `<div class="text-[10px] text-stone-500">${sub}</div>` : ""}</div>
        <div class="flex items-center gap-1 shrink-0"><span class="font-bold tabular-nums ${monto < 0 ? "text-red-600" : ""}">${dinero(monto)}</span>${acciones}</div>
      </div>`;
    const grupo = (titulo, icono, total, cuerpo, agregar = "") => `
      <div class="border-b border-stone-100 pb-2 mb-2">
        <div class="flex items-center justify-between py-2">
          <div class="flex items-center gap-2 font-bold text-stone-900"><i data-lucide="${icono}" class="w-4 h-4 text-[#ca305a]"></i>${titulo}</div>
          <div class="font-extrabold tabular-nums">${dinero(total)}</div>
        </div>
        <div class="pl-6 divide-y divide-stone-50">${cuerpo}</div>${agregar}
      </div>`;
    const acc = (i) => `<button type="button" data-conta-editar="${esc(i.id)}" class="p-1 rounded text-stone-400 hover:text-stone-800" title="Editar"><i data-lucide="pencil" class="w-3 h-3"></i></button>`;
    const btnAgregar = (tipo, txt) => listo ? `<button type="button" data-conta-nuevo="${tipo}" class="ml-6 mt-1 text-[11px] font-bold text-[#ca305a] hover:underline">+ ${txt}</button>` : "";

    const activos = `
      ${grupo("Dinero en cuentas", "landmark", b.totalDinero, b.dineroFilas.length ? b.dineroFilas.map(x => fila(esc(x.nombre), x.monto)).join("") : fila("Configura tus cuentas en el módulo Cuentas", 0))}
      ${grupo("Mercadería en stock", "package", b.aCosto,
        fila("Valor a costo", b.aCosto, `${b.productosStock} productos · ${b.unidades} unidades${b.sinCosto ? ` · <span class="text-amber-700 font-semibold">${b.sinCosto} sin costo cargado (no suman)</span>` : ""}`) +
        (b.aVenta ? fila("Referencia: a precio de venta", b.aVenta, "lo que valdría si lo vendes todo al detal", "text-stone-400") : ""))}
      ${grupo("Clientes que te deben", "hand-coins", b.porCobrar, fila("Saldos por cobrar", b.porCobrar, `${b.deudores} pedidos con saldo`))}
      ${grupo("Otros bienes", "armchair", b.tAM, b.activosManual.map(i => fila(esc(i.nombre), parseFloat(i.monto), esc([i.categoria, i.nota].filter(Boolean).join(" · ")), "", acc(i))).join("") || `<div class="py-2 text-[11px] text-stone-400">Vitrinas, computadora, muebles, depósito de arriendo…</div>`, btnAgregar("activo", "Agregar bien"))}`;
    const pasivos = `
      ${grupo("Servicios por pagar este mes", "plug-zap", b.totalServ, b.servPend.map(sv => fila(esc(sv.nombre), parseFloat(sv.monto_estimado) || 0, sv.dia_pago ? `se paga el día ${sv.dia_pago}` : "")).join("") || `<div class="py-2 text-[11px] text-stone-400">Todos los servicios del mes están pagados.</div>`)}
      ${b.comprasPend.length ? grupo("Compras por pagar a proveedores", "truck", b.totalCompras, b.comprasPend.map(c => fila(esc(c.proveedor), c.debe, `compra #${c.id} del ${fCorta(c.fecha)}`)).join("")) : ""}
      ${grupo("Deudas", "file-warning", b.tPM, b.pasivosManual.map(i => fila(esc(i.nombre), parseFloat(i.monto), esc([i.categoria, i.nota].filter(Boolean).join(" · ")), "", acc(i))).join("") || `<div class="py-2 text-[11px] text-stone-400">Proveedores, préstamos, tarjeta de crédito…</div>`, btnAgregar("pasivo", "Agregar deuda"))}`;

    return `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div class="kpi"><div class="kpi-titulo">Lo que tienes</div><div class="kpi-valor text-emerald-700">${dinero(b.activos)}</div><div class="text-[11px] text-stone-500 mt-1">dinero + mercadería + por cobrar + bienes</div></div>
        <div class="kpi"><div class="kpi-titulo">Lo que debes</div><div class="kpi-valor text-red-600">${dinero(b.pasivos)}</div><div class="text-[11px] text-stone-500 mt-1">servicios del mes + compras por pagar + deudas</div></div>
        <div class="kpi bg-[#fdf3f8] border-[#ca305a]/40"><div class="kpi-titulo">Tu patrimonio (lo que vale tu negocio)</div><div class="kpi-valor ${b.patrimonio < 0 ? "text-red-600" : "text-[#ca305a]"}">${dinero(b.patrimonio)}</div><div class="text-[11px] text-stone-500 mt-1">lo que tienes − lo que debes</div></div>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
        <div class="bg-white rounded-2xl border border-[#e9bfdf] shadow-sm p-4">
          <div class="flex items-center justify-between mb-2"><h3 class="font-extrabold text-emerald-800 uppercase tracking-wider text-[11px]">Lo que tienes (activos)</h3><span class="font-extrabold text-emerald-700">${dinero(b.activos)}</span></div>
          ${activos}
        </div>
        <div class="space-y-3">
          <div class="bg-white rounded-2xl border border-[#e9bfdf] shadow-sm p-4">
            <div class="flex items-center justify-between mb-2"><h3 class="font-extrabold text-red-700 uppercase tracking-wider text-[11px]">Lo que debes (pasivos)</h3><span class="font-extrabold text-red-600">${dinero(b.pasivos)}</span></div>
            ${pasivos}
          </div>
          <div class="bg-[#430b1b] text-white rounded-2xl p-4 flex items-center justify-between">
            <div><div class="text-[10px] font-bold tracking-widest text-pink-200 uppercase">Patrimonio</div><div class="text-[11px] text-pink-100/80">${dinero(b.activos)} − ${dinero(b.pasivos)}</div></div>
            <div class="text-2xl font-extrabold">${dinero(b.patrimonio)}</div>
          </div>
          <p class="text-[11px] text-stone-500 px-1">Balance al ${hoyLargo().toLowerCase()}. La mercadería se valora a costo (lo que te costó), por eso es importante tener los costos cargados en Ventas y reportes → Costos.</p>
          <div class="flex justify-end gap-2">
            <button type="button" data-conta-excel="balance" class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5"><i data-lucide="download" class="w-4 h-4"></i>Excel</button>
            <button type="button" data-conta-imprimir class="px-3 py-2 bg-white border border-stone-300 hover:bg-stone-50 rounded-xl font-bold flex items-center gap-1.5"><i data-lucide="printer" class="w-4 h-4"></i>Imprimir / PDF</button>
          </div>
        </div>
      </div>`;
  }

  // ---------- libro de movimientos ----------
  function filasLibro() {
    if (!window.CuentasAdmin) return [];
    const t = libroF.texto.trim().toLowerCase();
    return window.CuentasAdmin.libro()
      .filter(e => (!libroF.desde || e.dia >= libroF.desde) && (!libroF.hasta || e.dia <= libroF.hasta)
        && (!libroF.cuenta || (libroF.cuenta === "sin" ? e.cuenta == null : String(e.cuenta) === libroF.cuenta))
        && (!libroF.op || e.op === libroF.op)
        && (!t || window.coincideBusqueda([e.op, e.concepto, e.detalle, e.ref].join(" "), t)))
      .sort((a, b) => (a.dia > b.dia ? -1 : a.dia < b.dia ? 1 : (b.hora || "").localeCompare(a.hora || "") || b.orden - a.orden));
  }

  function vistaLibro() {
    const filas = filasLibro();
    const nombre = (id) => (id == null ? "Sin cuenta" : window.CuentasAdmin ? window.CuentasAdmin.nombreDe(id) || "—" : "—");
    const entra = r2(filas.filter(e => e.monto > 0).reduce((a, e) => a + e.monto, 0));
    const sale = r2(filas.filter(e => e.monto < 0).reduce((a, e) => a - e.monto, 0));
    const ops = window.CuentasAdmin ? [...new Set(window.CuentasAdmin.libro().map(e => e.op))] : [];
    const cuentas = K() ? K().getCuentas() : [];
    const colores = { cobro: "bg-emerald-50 text-emerald-800 border-emerald-200", gasto: "bg-red-50 text-red-700 border-red-200", ingreso: "bg-sky-50 text-sky-800 border-sky-200", retiro: "bg-amber-50 text-amber-800 border-amber-200", transf: "bg-violet-50 text-violet-800 border-violet-200" };
    return `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div class="kpi"><div class="kpi-titulo">Entradas</div><div class="kpi-valor text-emerald-700">+${dinero(entra)}</div><div class="text-[11px] text-stone-500 mt-1">${filas.filter(e => e.monto > 0).length} movimientos</div></div>
        <div class="kpi"><div class="kpi-titulo">Salidas</div><div class="kpi-valor text-red-600">−${dinero(sale)}</div><div class="text-[11px] text-stone-500 mt-1">${filas.filter(e => e.monto < 0).length} movimientos</div></div>
        <div class="kpi"><div class="kpi-titulo">Neto del período</div><div class="kpi-valor ${entra - sale < 0 ? "text-red-600" : "text-[#ca305a]"}">${dinero(entra - sale)}</div><div class="text-[11px] text-stone-500 mt-1">entradas − salidas (incluye traspasos)</div></div>
      </div>
      <div class="bg-white p-3 rounded-2xl border border-[#e9bfdf] shadow-sm flex flex-wrap items-center gap-2 text-xs">
        <input type="date" id="libDesde" value="${esc(libroF.desde)}" class="border border-stone-200 rounded-lg p-1.5"><span class="text-stone-400">a</span>
        <input type="date" id="libHasta" value="${esc(libroF.hasta)}" class="border border-stone-200 rounded-lg p-1.5">
        <select id="libCuenta" class="border border-stone-200 rounded-lg p-1.5 font-semibold"><option value="">Todas las cuentas</option>${cuentas.map(c => `<option value="${esc(c.id)}" ${libroF.cuenta === String(c.id) ? "selected" : ""}>${esc(c.nombre)}</option>`).join("")}<option value="sin" ${libroF.cuenta === "sin" ? "selected" : ""}>Sin cuenta</option></select>
        <select id="libOp" class="border border-stone-200 rounded-lg p-1.5 font-semibold"><option value="">Todas las operaciones</option>${ops.map(o => `<option ${o === libroF.op ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>
        <input id="libBuscar" value="${esc(libroF.texto)}" placeholder="Buscar…" class="flex-1 min-w-[140px] border border-stone-200 rounded-lg p-1.5">
        <button type="button" data-conta-excel="libro" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1.5"><i data-lucide="download" class="w-4 h-4"></i>Excel</button>
      </div>
      <div class="bg-white rounded-2xl border border-[#e9bfdf] shadow-sm overflow-hidden"><div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-[#fdf3f8] text-stone-700 border-b border-[#e9bfdf] uppercase tracking-wider text-[10px]">
            <tr><th class="py-3 px-4">Fecha</th><th class="py-3 px-4">Operación</th><th class="py-3 px-4">Cuenta</th><th class="py-3 px-4">Concepto / detalle</th><th class="py-3 px-4">Referencia</th><th class="py-3 px-4 text-right">Entrada</th><th class="py-3 px-4 text-right">Salida</th></tr>
          </thead>
          <tbody class="divide-y divide-stone-100">
            ${filas.length ? filas.slice(0, 500).map(e => `
              <tr class="hover:bg-stone-50/80">
                <td class="py-2.5 px-4 whitespace-nowrap"><div class="font-semibold">${fCorta(e.dia)}</div><div class="text-[10px] text-stone-400">${esc(e.hora || "")}</div></td>
                <td class="py-2.5 px-4"><span class="px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${colores[e.clase] || ""}">${esc(e.op)}</span></td>
                <td class="py-2.5 px-4 ${e.cuenta == null ? "text-amber-700 font-semibold" : "text-stone-700"}">${esc(nombre(e.cuenta))}</td>
                <td class="py-2.5 px-4 max-w-[280px]"><div class="font-semibold text-stone-800 truncate">${esc(e.concepto)}</div><div class="text-[10px] text-stone-500 truncate">${esc(e.detalle)}</div></td>
                <td class="py-2.5 px-4 text-stone-500">${esc(e.ref || "S/R")}</td>
                <td class="py-2.5 px-4 text-right font-bold text-emerald-700">${e.monto > 0 ? "+" + dinero(e.monto) : ""}</td>
                <td class="py-2.5 px-4 text-right font-bold text-red-600">${e.monto < 0 ? "−" + dinero(-e.monto) : ""}</td>
              </tr>`).join("") : `<tr><td colspan="7" class="py-10 text-center text-stone-400">No hay movimientos con estos filtros.</td></tr>`}
          </tbody>
        </table>
      </div></div>
      ${filas.length > 500 ? `<p class="text-[11px] text-stone-500 text-center">Se muestran 500 de ${filas.length}. El Excel trae todos.</p>` : ""}`;
  }

  // ---------- exportar / imprimir ----------
  function exportar(tipo) {
    if (!window.XlsxMini) return;
    const stamp = iso(new Date());
    if (tipo === "libro") {
      const nombre = (id) => (id == null ? "Sin cuenta" : window.CuentasAdmin.nombreDe(id));
      const filas = filasLibro().slice().reverse();
      window.XlsxMini.descargar(`Tiffany-libro-movimientos-${libroF.desde || "inicio"}-a-${libroF.hasta || stamp}.xlsx`, [{ nombre: "Libro", filas: [
        ["Fecha", "Hora", "Operación", "Cuenta", "Concepto", "Detalle", "Referencia", "Entrada", "Salida"],
        ...filas.map(e => [e.dia, e.hora || "", e.op, nombre(e.cuenta), e.concepto, e.detalle || "", e.ref || "", e.monto > 0 ? e.monto : "", e.monto < 0 ? -e.monto : ""])
      ] }]);
      return;
    }
    const b = calcular();
    const filas = [["Grupo", "Concepto", "Monto"],
      ...b.dineroFilas.map(x => ["Activo · Dinero en cuentas", x.nombre, x.monto]),
      ["Activo · Mercadería", `Stock a costo (${b.sinCosto} sin costo)`, b.aCosto],
      ["Activo · Por cobrar", `Clientes que deben (${b.deudores} pedidos)`, b.porCobrar],
      ...b.activosManual.map(i => ["Activo · Otros bienes", i.nombre, r2(i.monto)]),
      ["TOTAL ACTIVOS", "", b.activos],
      ...b.servPend.map(sv => ["Pasivo · Servicios del mes", sv.nombre, r2(sv.monto_estimado)]),
      ...b.comprasPend.map(c => ["Pasivo · Compras por pagar", `${c.proveedor} (compra #${c.id})`, c.debe]),
      ...b.pasivosManual.map(i => ["Pasivo · Deudas", i.nombre, r2(i.monto)]),
      ["TOTAL PASIVOS", "", b.pasivos],
      ["PATRIMONIO", "", b.patrimonio]];
    window.XlsxMini.descargar(`Tiffany-balance-${stamp}.xlsx`, [{ nombre: "Balance", filas }]);
  }

  function imprimir() {
    const b = calcular();
    const w = window.open("", "_blank");
    if (!w) { alert("Permite las ventanas emergentes para imprimir."); return; }
    const f = (a, m, cl = "") => `<tr class="${cl}"><td>${a}</td><td class="n">${dinero(m)}</td></tr>`;
    const seccion = (t, filas, total) => `<tr class="g"><td>${t}</td><td class="n">${dinero(total)}</td></tr>${filas}`;
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Balance Tiffany Cosmetic</title><style>
      body{font-family:Arial,Helvetica,sans-serif;color:#1c1917;max-width:760px;margin:28px auto;font-size:12px}
      .cab{border-bottom:3px solid #ca305a;padding-bottom:10px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:flex-end}
      .marca{color:#430b1b;font-size:18px;font-weight:800} .sub{color:#8e1f3d;font-weight:700;font-size:10px;letter-spacing:.1em} .gris{color:#78716c}
      .cols{display:grid;grid-template-columns:1fr 1fr;gap:18px} h3{font-size:11px;text-transform:uppercase;letter-spacing:.08em;margin:0 0 6px}
      table{width:100%;border-collapse:collapse} td{padding:5px 4px;border-bottom:1px solid #f1e4ec} td:first-child{padding-left:14px} .n{text-align:right;white-space:nowrap}
      .g td{font-weight:700;background:#fdf3f8;padding-left:4px} .t td{font-weight:800;border-top:2px solid #444;border-bottom:none;padding-left:4px}
      .pat{margin-top:18px;background:#430b1b;color:#fff;border-radius:8px;padding:12px 16px;display:flex;justify-content:space-between;font-size:16px;font-weight:800}
    </style></head><body>
      <div class="cab"><div><div class="marca">TIFFANY COSMETIC</div><div class="sub">BALANCE DEL NEGOCIO</div></div><div class="gris">Al ${hoyLargo().toLowerCase()}</div></div>
      <div class="cols">
        <div><h3 style="color:#047857">Lo que tienes (activos)</h3><table>
          ${seccion("Dinero en cuentas", b.dineroFilas.map(x => f(esc(x.nombre), x.monto)).join(""), b.totalDinero)}
          ${seccion("Mercadería a costo", "", b.aCosto)}
          ${seccion("Clientes que te deben", "", b.porCobrar)}
          ${seccion("Otros bienes", b.activosManual.map(i => f(esc(i.nombre), i.monto)).join(""), b.tAM)}
          <tr class="t"><td>TOTAL ACTIVOS</td><td class="n">${dinero(b.activos)}</td></tr></table></div>
        <div><h3 style="color:#b91c1c">Lo que debes (pasivos)</h3><table>
          ${seccion("Servicios por pagar este mes", b.servPend.map(sv => f(esc(sv.nombre), sv.monto_estimado)).join(""), b.totalServ)}
          ${b.comprasPend.length ? seccion("Compras por pagar a proveedores", b.comprasPend.map(c => f(`${esc(c.proveedor)} (compra #${c.id})`, c.debe)).join(""), b.totalCompras) : ""}
          ${seccion("Deudas", b.pasivosManual.map(i => f(esc(i.nombre), i.monto)).join(""), b.tPM)}
          <tr class="t"><td>TOTAL PASIVOS</td><td class="n">${dinero(b.pasivos)}</td></tr></table></div>
      </div>
      <div class="pat"><span>PATRIMONIO</span><span>${dinero(b.patrimonio)}</span></div>
      <p class="gris" style="font-size:10px;margin-top:10px">Mercadería valorada a costo. ${b.sinCosto ? b.sinCosto + " productos con stock no tienen costo cargado y no suman." : ""} Documento interno.</p>
      <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`);
    w.document.close();
  }

  // ---------- bienes y deudas a mano ----------
  function abrirItem(tipo, id) {
    if (!listo) { alert("Primero corre fase9_balance.sql en Supabase."); return; }
    const it = id ? items.find(x => String(x.id) === String(id)) : null;
    if (it) tipo = it.tipo;
    const cats = tipo === "activo" ? CAT_ACTIVO : CAT_PASIVO;
    const inp = "w-full border border-stone-200 rounded-lg p-2";
    document.getElementById("contaModalTitulo").textContent = it ? `Editar · ${it.nombre}` : tipo === "activo" ? "Agregar bien" : "Agregar deuda";
    document.getElementById("contaModalBody").innerHTML = `
      <form id="contaForm" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label class="space-y-1 sm:col-span-2"><span class="font-semibold text-stone-700">${tipo === "activo" ? "¿Qué es?" : "¿A quién le debes / qué es?"} *</span>
          <input name="nombre" required value="${esc(it ? it.nombre : "")}" placeholder="${tipo === "activo" ? "Ej.: vitrina de exhibición" : "Ej.: proveedor Valquin, préstamo Banco"}" class="${inp}"></label>
        <label class="space-y-1"><span class="font-semibold text-stone-700">Tipo</span><select name="categoria" class="${inp}">${cats.map(c => `<option ${it && it.categoria === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>
        <label class="space-y-1"><span class="font-semibold text-stone-700">${tipo === "activo" ? "Valor actual" : "Lo que debes hoy"} *</span>
          <input name="monto" type="number" step="0.01" min="0" required value="${it ? r2(it.monto).toFixed(2) : ""}" class="${inp} text-right font-bold"></label>
        <label class="space-y-1 sm:col-span-2"><span class="font-semibold text-stone-700">Nota</span><input name="nota" value="${esc(it ? it.nota || "" : "")}" class="${inp}"></label>
        <div class="sm:col-span-2 flex justify-between">
          ${it ? `<button type="button" data-conta-borrar="${esc(it.id)}" class="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg font-bold">Eliminar</button>` : "<span></span>"}
          <button type="submit" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar</button>
        </div>
      </form>`;
    document.getElementById("contaModal").classList.remove("hidden");
    document.getElementById("contaForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const datos = { tipo, nombre: String(f.get("nombre") || "").trim(), categoria: f.get("categoria"), monto: r2(f.get("monto")), nota: String(f.get("nota") || "").trim() || null };
      if (!datos.nombre) return;
      const { error } = it ? await sb.from("balance_items").update(datos).eq("id", it.id) : await sb.from("balance_items").insert([datos]);
      if (error) { alert("No se pudo guardar: " + error.message); return; }
      cerrarModal(); await cargar();
    });
  }
  const cerrarModal = () => document.getElementById("contaModal").classList.add("hidden");
  async function borrarItem(id) {
    const it = items.find(x => String(x.id) === String(id));
    if (!it || !confirm(`¿Eliminar "${it.nombre}" del balance?`)) return;
    const { error } = await sb.from("balance_items").delete().eq("id", it.id);
    if (error) { alert("No se pudo eliminar: " + error.message); return; }
    cerrarModal(); await cargar();
  }

  function setup() {
    const sec = document.getElementById("sectionConta");
    if (!sec) return;
    sec.addEventListener("click", (e) => {
      let b;
      if ((b = e.target.closest("[data-conta-tab]"))) { pestana = b.dataset.contaTab; render(); return; }
      if ((b = e.target.closest("[data-conta-nuevo]"))) { abrirItem(b.dataset.contaNuevo, null); return; }
      if ((b = e.target.closest("[data-conta-editar]"))) { abrirItem(null, b.dataset.contaEditar); return; }
      if ((b = e.target.closest("[data-conta-excel]"))) { exportar(b.dataset.contaExcel); return; }
      if (e.target.closest("[data-conta-imprimir]")) { imprimir(); return; }
    });
    sec.addEventListener("change", (e) => {
      const m = { libDesde: "desde", libHasta: "hasta", libCuenta: "cuenta", libOp: "op" }[e.target.id];
      if (m) { libroF[m] = e.target.value; render(); }
    });
    sec.addEventListener("input", (e) => {
      if (e.target.id === "libBuscar") {
        libroF.texto = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const n = document.getElementById("libBuscar"); n.focus(); n.setSelectionRange(pos, pos);
      }
    });
    document.getElementById("contaRefrescarBtn").addEventListener("click", cargar);
    const modal = document.getElementById("contaModal");
    modal.addEventListener("click", (e) => {
      if (e.target === modal || e.target.closest("[data-close-modal='contaModal']")) { cerrarModal(); return; }
      const d = e.target.closest("[data-conta-borrar]");
      if (d) borrarItem(d.dataset.contaBorrar);
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarModal(); });
    const h = new Date();
    libroF.desde = iso(new Date(h.getFullYear(), h.getMonth(), 1));
    cargar();
  }

  window.ContabilidadAdmin = { setup, cargar, render };
})();
