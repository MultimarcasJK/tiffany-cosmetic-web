// =====================================================================
// SISTEMA TIFFANY · FASE 5: VENTAS, GASTOS Y REPORTES
// Ganancia del período, resumen por mes, rentabilidad por producto,
// costos privados, gastos del negocio y exportación a Excel.
// Usa las variables globales de admin.html: sb, orders y products.
// =====================================================================
(function () {
  const CATEGORIAS_GASTO = ["Envíos", "Publicidad", "Empaques", "Compras varias", "Arriendo", "Servicios", "Sueldos", "Comisiones", "Otros"];
  let costos = {};     // producto_id -> costo
  let gastos = [];
  let listo = false;
  let cargado = false;
  let pestana = "resumen";
  let periodo = "mes";
  const rango = { desde: "", hasta: "" };
  const filtroCostos = { texto: "", estado: "todos", categoria: "" };
  const fijados = new Set(); // productos que editaste: no desaparecen del filtro hasta que lo cambies

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => (n < 0 ? "-$" : "$") + Math.abs(parseFloat(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (n) => (isFinite(n) ? (n * 100).toFixed(1) : "0.0") + "%";
  const r2 = (n) => Math.round((parseFloat(n) || 0) * 100) / 100;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const deIso = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const fechaDe = (o) => new Date(o.fecha_pedido || o.created_at || Date.now());
  const nombreProd = (p) => p.titulo || p.title || "Sin título";
  const precioDetal = (p) => parseFloat(p.precio_unitario ?? p.price) || 0;
  const precioMayor = (p) => parseFloat(p.precio_mayor ?? p.mayor_price) || precioDetal(p);
  const precioDocena = (p) => parseFloat(p.precio_docena ?? p.docena_price) || precioMayor(p);
  const itemsDe = (o) => Array.isArray(o.detalle_productos) ? o.detalle_productos : (o.detalle_productos && Array.isArray(o.detalle_productos.items) ? o.detalle_productos.items : []);
  // Lo que el cliente pagó por el envío (va dentro del total del pedido)
  const envioDe = (o) => { const d = o.detalle_productos; return d && !Array.isArray(d) && d.envio ? Math.max(0, parseFloat(d.envio.valor) || 0) : 0; };
  const baseId = (id) => String(id || "").split("__")[0];
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const pedidosOk = () => (typeof orders === "undefined" ? [] : orders).filter(o => (o.estado_pedido || "pendiente") !== "cancelado");

  // ---------- datos ----------
  async function cargar() {
    if (typeof sb === "undefined" || !sb) return;
    const S = window.StockAdmin;
    const [c, g] = await Promise.all([
      sb.from("costos").select("*"),
      sb.from("gastos").select("*").order("fecha", { ascending: false }),
      S && S.estaCargado && !S.estaCargado() ? S.cargar() : null
    ]);
    listo = !c.error && !g.error;
    costos = {};
    (c.data || []).forEach(r => { costos[r.producto_id] = parseFloat(r.costo); });
    gastos = g.data || [];
    document.querySelectorAll(".reportesAviso").forEach(a => {
      a.textContent = "Falta un paso: corre fase5_reportes.sql en Supabase para guardar costos y gastos.";
      a.classList.toggle("hidden", listo);
    });
    cargado = true;
    render();
    renderGastos();
  }

  function periodoActual() {
    const hoy = new Date();
    let desde, hasta;
    if (periodo === "mes") { desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1); hasta = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1); }
    else if (periodo === "mesAnterior") { desde = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1); hasta = new Date(hoy.getFullYear(), hoy.getMonth(), 1); }
    else if (periodo === "anio") { desde = new Date(hoy.getFullYear(), 0, 1); hasta = new Date(hoy.getFullYear() + 1, 0, 1); }
    else {
      desde = rango.desde ? deIso(rango.desde) : new Date(hoy.getFullYear(), hoy.getMonth(), 1);
      hasta = rango.hasta ? new Date(deIso(rango.hasta).getTime() + 86400000) : new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
    }
    return { desde, hasta };
  }
  const textoPeriodo = (p) => `${p.desde.toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" })} – ${new Date(p.hasta - 86400000).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" })}`;

  // Estado de resultados de un período
  function resultados(desde, hasta) {
    const ps = pedidosOk().filter(o => { const f = fechaDe(o); return f >= desde && f < hasta; });
    let ventas = 0, costo = 0, sinCosto = 0, envios = 0;
    const porProducto = {};
    ps.forEach(o => {
      ventas += parseFloat(o.total_pagar) || 0;
      envios += envioDe(o);
      itemsDe(o).forEach(i => {
        const id = baseId(i.id), cant = parseInt(i.cantidad) || 0;
        const sub = parseFloat(i.subtotal ?? (i.precio_unitario * cant)) || 0;
        const k = id || i.titulo;
        const pr = porProducto[k] = porProducto[k] || { titulo: i.titulo, unidades: 0, ventas: 0, costo: 0, conCosto: true };
        pr.unidades += cant; pr.ventas += sub;
        if (id && costos[id] !== undefined) { const c = costos[id] * cant; costo += c; pr.costo += c; }
        else { sinCosto += cant; pr.conCosto = false; }
      });
    });
    const desdeIso = iso(desde), hastaIso = iso(new Date(hasta - 86400000));
    const gs = gastos.filter(g => g.fecha >= desdeIso && g.fecha <= hastaIso);
    const totalGastos = gs.reduce((s, g) => s + (parseFloat(g.monto) || 0), 0);
    const porCategoria = {};
    gs.forEach(g => { porCategoria[g.categoria] = (porCategoria[g.categoria] || 0) + (parseFloat(g.monto) || 0); });
    const bruta = ventas - costo;
    return { pedidos: ps, ventas, envios, costo, bruta, gastos: totalGastos, neta: bruta - totalGastos, sinCosto, porProducto, porCategoria, listaGastos: gs };
  }

  // ---------- módulo Reportes ----------
  const puedeR = (m, a) => !window.puedeHacer || window.puedeHacer(m, a);
  function render() {
    const cont = document.getElementById("reportesContenido");
    if (!cont) return;
    // Empleada con permiso de costos pero sin reportes: solo ve la pestaña Costos
    const soloCostos = !puedeR("reportes", "ver");
    if (soloCostos) pestana = "costos";
    document.querySelectorAll("[data-rep-pestana]").forEach(b => {
      b.className = "px-3 py-1.5 rounded-lg whitespace-nowrap " + (soloCostos && b.dataset.repPestana !== "costos" ? "hidden " : "") + (b.dataset.repPestana === pestana ? "bg-pink-600 text-white font-bold" : "text-stone-600 hover:text-stone-900");
    });
    document.querySelectorAll("[data-rep-periodo]").forEach(b => {
      b.className = "px-3 py-1.5 rounded-lg whitespace-nowrap " + (b.dataset.repPeriodo === periodo ? "bg-[#ca305a] text-white font-bold" : "text-stone-600 hover:text-stone-900");
    });
    const conPeriodo = pestana !== "costos";
    document.getElementById("repPeriodoBox").classList.toggle("hidden", !conPeriodo);
    const fechas = document.getElementById("repFechas");
    fechas.classList.toggle("hidden", !(conPeriodo && periodo === "rango"));
    fechas.classList.toggle("flex", conPeriodo && periodo === "rango");

    if (!cargado) { cont.innerHTML = `<p class="py-8 text-center text-stone-400 text-xs">Cargando…</p>`; return; }
    if (pestana === "resumen") cont.innerHTML = vistaResumen();
    else if (pestana === "productos") cont.innerHTML = vistaProductos();
    else if (pestana === "costos") {
      // Si se redibuja mientras escribes (p. ej. al refrescar productos), el cursor se queda en su casilla
      const a = document.activeElement, enCont = a && cont.contains(a);
      const sel = !enCont ? null : a.dataset.costo !== undefined ? `[data-costo="${CSS.escape(a.dataset.costo)}"]`
        : a.dataset.stock !== undefined ? `[data-stock="${CSS.escape(a.dataset.stock)}"]`
        : a.dataset.pct !== undefined ? `[data-pct="${CSS.escape(a.dataset.pct)}"][data-campo="${a.dataset.campo}"]`
        : a.id === "costosBuscar" ? "#costosBuscar" : null;
      const val = sel ? a.value : null;
      cont.innerHTML = vistaCostos();
      const n = sel && cont.querySelector(sel);
      if (n) { n.value = val; n.focus(); }
    }
    else cont.innerHTML = vistaExportar();
  }

  function fila(titulo, valor, opts = {}) {
    return `<div class="flex justify-between py-2 ${opts.borde ? "border-t-2 border-[#e9bfdf] mt-1 pt-3" : "border-b border-stone-100"}">
      <span class="${opts.fuerte ? "font-extrabold text-stone-900" : "text-stone-600"} ${opts.sangria ? "pl-4" : ""}">${titulo}</span>
      <span class="font-bold ${opts.clase || "text-stone-900"}">${valor}</span></div>`;
  }

  function vistaResumen() {
    const p = periodoActual();
    const r = resultados(p.desde, p.hasta);
    const k = (t, v, d, c = "") => `<div class="kpi"><div class="kpi-titulo">${t}</div><div class="kpi-valor ${c}">${v}</div><div class="text-[11px] text-stone-500 mt-1">${d}</div></div>`;

    // Últimos 12 meses
    const hoy = new Date();
    const meses = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1), h = new Date(hoy.getFullYear(), hoy.getMonth() - i + 1, 1);
      meses.push({ etiqueta: `${MESES[d.getMonth()]} ${d.getFullYear()}`, ...resultados(d, h) });
    }
    const max = Math.max(1, ...meses.map(m => Math.max(m.ventas, Math.abs(m.neta))));

    return `
      <div class="p-4 space-y-4">
        <div class="text-xs text-stone-500">${textoPeriodo(p)}</div>
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          ${k("Ventas", dinero(r.ventas), `${r.pedidos.length} pedidos (sin cancelados)`, "text-[#ca305a]")}
          ${k("Ganancia bruta", dinero(r.bruta), `margen ${pct(r.ventas ? r.bruta / r.ventas : 0)}`)}
          ${k("Gastos", dinero(r.gastos), `${r.listaGastos.length} gastos`, r.gastos ? "text-red-600" : "")}
          ${k("Ganancia neta", dinero(r.neta), `margen neto ${pct(r.ventas ? r.neta / r.ventas : 0)}`, r.neta < 0 ? "text-red-600" : "text-emerald-700")}
        </div>
        ${r.sinCosto ? `<div class="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">⚠️ ${r.sinCosto} unidad(es) vendidas no tienen costo cargado, así que la ganancia sale más alta de lo real. Cárgalos en la pestaña <button type="button" data-rep-pestana="costos" class="underline">Costos</button>.</div>` : ""}
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div class="kpi">
            <h3 class="font-bold text-stone-900 text-sm mb-2">Estado de resultados</h3>
            ${fila("Ventas", dinero(r.ventas))}
            ${r.envios ? fila("de eso, envíos que pagó el cliente", dinero(r.envios), { sangria: true }) : ""}
            ${fila("(−) Costo de lo vendido", dinero(-r.costo), { clase: "text-red-600" })}
            ${fila("Ganancia bruta", dinero(r.bruta), { fuerte: true })}
            ${Object.entries(r.porCategoria).sort((a, b) => b[1] - a[1]).map(([c, v]) => fila("(−) " + esc(c), dinero(-v), { sangria: true, clase: "text-red-600" })).join("") || fila("(−) Gastos", dinero(0), { sangria: true })}
            ${fila("Ganancia neta", dinero(r.neta), { fuerte: true, borde: true, clase: r.neta < 0 ? "text-red-600" : "text-emerald-700" })}
          </div>
          <div class="kpi">
            <h3 class="font-bold text-stone-900 text-sm mb-2">Últimos 12 meses</h3>
            <div class="space-y-1.5">
              ${meses.map(m => `
                <div class="grid grid-cols-12 items-center gap-2">
                  <span class="col-span-2 text-stone-500">${m.etiqueta}</span>
                  <div class="col-span-6 space-y-0.5">
                    <div class="h-1.5 rounded-full bg-[#ca305a]" style="width:${Math.max(1, m.ventas / max * 100)}%"></div>
                    <div class="h-1.5 rounded-full ${m.neta < 0 ? "bg-red-400" : "bg-emerald-500"}" style="width:${Math.max(1, Math.abs(m.neta) / max * 100)}%"></div>
                  </div>
                  <span class="col-span-2 text-right font-bold">${dinero(m.ventas)}</span>
                  <span class="col-span-2 text-right font-bold ${m.neta < 0 ? "text-red-600" : "text-emerald-700"}">${dinero(m.neta)}</span>
                </div>`).join("")}
            </div>
            <div class="flex gap-4 mt-3 text-[10px] text-stone-500">
              <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-[#ca305a]"></span>Ventas</span>
              <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-500"></span>Ganancia neta</span>
            </div>
          </div>
        </div>
      </div>`;
  }

  function vistaProductos() {
    const p = periodoActual();
    const r = resultados(p.desde, p.hasta);
    const lista = Object.values(r.porProducto).sort((a, b) => (b.ventas - b.costo) - (a.ventas - a.costo));
    if (!lista.length) return `<p class="py-8 text-center text-stone-400 text-xs">No hay ventas en este período.</p>`;
    return `
      <div class="px-4 pt-3 text-xs text-stone-500">${textoPeriodo(p)} · ordenado por ganancia</div>
      <table class="w-full text-left text-xs mt-2">
        <thead class="bg-[#fdf3f8] text-stone-700 border-y border-[#e9bfdf] uppercase tracking-wider text-[10px]">
          <tr><th class="py-3 px-4">Producto</th><th class="py-3 px-4 text-center">Unidades</th><th class="py-3 px-4 text-right">Ventas</th>
              <th class="py-3 px-4 text-right">Costo</th><th class="py-3 px-4 text-right">Ganancia</th><th class="py-3 px-4 text-right">Margen</th></tr>
        </thead>
        <tbody class="divide-y divide-stone-100">
          ${lista.map(x => {
            const g = x.ventas - x.costo;
            return `<tr class="hover:bg-stone-50/80">
              <td class="py-2 px-4 font-semibold text-stone-900">${esc(x.titulo)}${x.conCosto ? "" : ` <span class="text-[10px] text-amber-700 font-bold">sin costo</span>`}</td>
              <td class="py-2 px-4 text-center">${x.unidades}</td>
              <td class="py-2 px-4 text-right">${dinero(x.ventas)}</td>
              <td class="py-2 px-4 text-right text-stone-500">${x.conCosto ? dinero(x.costo) : "—"}</td>
              <td class="py-2 px-4 text-right font-bold ${x.conCosto ? (g < 0 ? "text-red-600" : "text-emerald-700") : "text-stone-400"}">${x.conCosto ? dinero(g) : "—"}</td>
              <td class="py-2 px-4 text-right">${x.conCosto && x.ventas ? pct(g / x.ventas) : "—"}</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>`;
  }

  // Cantidad en stock: se escribe aquí mismo y se guarda como un conteo en Stock
  const stockDe = (id) => window.StockAdmin && window.StockAdmin.getStock ? window.StockAdmin.getStock(id) : undefined;
  function celdaStock(p) {
    const s = stockDe(p.id);
    const cl = s === undefined ? "" : s <= 0 ? "text-red-600 font-bold" : "text-stone-900 font-bold";
    return `<input type="number" min="0" step="1" data-stock="${esc(p.id)}" ${puedeR("stock", "contar") ? "" : "disabled"} value="${s ?? ""}" placeholder="—" title="${s === undefined ? "Sin control de stock: escribe la cantidad y presiona Enter" : "Escribe la cantidad que tienes y presiona Enter"}" class="w-16 border border-stone-200 rounded-lg p-1.5 text-right ${cl}">`;
  }

  function vistaCostos() {
    const t = filtroCostos.texto.trim().toLowerCase();
    const cat = (p) => p.categoria || p.category || "";
    const estados = [
      ["todos", "Todos", null, () => true],
      ["disponibles", "Disponibles en la tienda", "bg-emerald-500", p => p.disponible !== false],
      ["agotados", "Agotados / Ocultos", "bg-red-400", p => p.disponible === false],
      ["constock", "Con stock", "bg-sky-500", p => (stockDe(p.id) ?? 0) > 0],
      ["sincontrol", "Sin control de stock", "bg-stone-400", p => stockDe(p.id) === undefined],
      ["sincosto", "Sin costo", "bg-amber-500", p => costos[p.id] === undefined],
    ];
    const pasaEstado = (estados.find(e => e[0] === filtroCostos.estado) || estados[0])[3];
    const categorias = [...new Set((products || []).map(cat).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    const base = (products || []).filter(p => (!t || (nombreProd(p) + " " + cat(p)).toLowerCase().includes(t)) && (!filtroCostos.categoria || cat(p) === filtroCostos.categoria));
    const prods = base.filter(p => pasaEstado(p) || fijados.has(String(p.id)))
      .sort((a, b) => nombreProd(a).localeCompare(nombreProd(b), "es")); // orden fijo: el producto no se mueve al poner su costo
    const conCosto = (products || []).filter(p => costos[p.id] !== undefined).length;
    // Ganancia en $ y % SOBRE EL COSTO. El % se puede escribir: calcula el precio nuevo.
    const margen = (p, campo, precio, costo) => {
      if (costo === undefined || !costo) return `<span class="text-stone-300">—</span>`;
      const g = precio - costo, m = g / costo;
      const cl = m < 0.2 ? "text-red-600" : m < 0.4 ? "text-amber-700" : "text-emerald-700";
      return `<div class="font-bold ${cl}">${dinero(g)}</div>
        <div class="inline-flex items-center gap-0.5 mt-0.5"><input type="number" step="1" data-pct="${esc(p.id)}" ${puedeR("productos", "editar") ? "" : "disabled"} data-campo="${campo}" value="${isFinite(m) ? Math.round(m * 1000) / 10 : ""}" title="Escribe el % sobre el costo y presiona Enter para cambiar el precio" class="w-16 border border-stone-200 rounded-md px-1 py-0.5 text-right text-[11px] ${cl}"><span class="text-[10px] text-stone-500">%</span></div>`;
    };
    return `
      <div class="p-3 flex flex-col sm:flex-row sm:items-center gap-2 text-xs border-b border-stone-100">
        <input id="costosBuscar" type="search" value="${esc(filtroCostos.texto)}" placeholder="Buscar producto…" class="flex-1 border border-stone-200 rounded-lg p-2">
        <select id="costosCategoria" class="border border-stone-200 rounded-lg p-2 bg-white"><option value="">Todas las categorías</option>${categorias.map(c => `<option ${c === filtroCostos.categoria ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
        <span class="text-stone-500"><b>${conCosto}</b> de ${(products || []).length} productos con costo · escribe el costo, el stock o el % y presiona Enter</span>
      </div>
      <div class="px-3 py-2 flex flex-wrap gap-1.5 text-xs border-b border-stone-100 bg-[#fdf3f8]/60">
        ${estados.map(([k, txt, punto, fn]) => {
          const on = filtroCostos.estado === k, n = base.filter(fn).length;
          return `<button type="button" data-costos-estado="${k}" class="px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap ${on ? "bg-pink-600 text-white font-bold" : "bg-white border border-[#e9bfdf] text-stone-600 hover:text-stone-900"}">
            ${punto ? `<span class="w-2 h-2 rounded-full ${punto}"></span>` : ""}${txt}<span class="text-[10px] px-1.5 rounded-full ${on ? "bg-pink-700/60" : "bg-stone-200 text-stone-700"}">${n}</span></button>`;
        }).join("")}
      </div>
      ${prods.length ? "" : `<p class="py-8 text-center text-stone-400 text-xs">No hay productos con este filtro.</p>`}
      <table class="w-full text-left text-xs">
        <thead class="bg-[#fdf3f8] text-stone-700 border-b border-[#e9bfdf] uppercase tracking-wider text-[10px]">
          <tr><th class="py-3 px-4">Producto</th><th class="py-3 px-4 text-right">Precio detal</th><th class="py-3 px-4 text-right">Precio mayor</th><th class="py-3 px-4 text-right">Precio docena</th>
              <th class="py-3 px-4 text-center">Costo unitario</th><th class="py-3 px-4 text-center">Stock</th><th class="py-3 px-4 text-right">Ganancia detal</th><th class="py-3 px-4 text-right">Ganancia mayor</th><th class="py-3 px-4 text-right">Ganancia docena</th></tr>
        </thead>
        <tbody class="divide-y divide-stone-100">
          ${prods.map(p => `
            <tr class="hover:bg-stone-50/80">
              <td class="py-2 px-4 font-semibold text-stone-900 max-w-xs truncate" title="${esc(nombreProd(p))}">${esc(nombreProd(p))}</td>
              <td class="py-2 px-4 text-right">${dinero(precioDetal(p))}</td>
              <td class="py-2 px-4 text-right">${dinero(precioMayor(p))}</td>
              <td class="py-2 px-4 text-right">${dinero(precioDocena(p))}</td>
              <td class="py-2 px-4 text-center"><input type="number" min="0" step="0.01" data-costo="${esc(p.id)}" value="${costos[p.id] ?? ""}" ${puedeR("costos", "editar") ? "" : "disabled"} placeholder="$" class="w-20 border border-stone-200 rounded-lg p-1.5 text-right"></td>
              <td class="py-2 px-4 text-center">${celdaStock(p)}</td>
              <td class="py-2 px-4 text-right">${margen(p, "precio_unitario", precioDetal(p), costos[p.id])}</td>
              <td class="py-2 px-4 text-right">${margen(p, "precio_mayor", precioMayor(p), costos[p.id])}</td>
              <td class="py-2 px-4 text-right">${margen(p, "precio_docena", precioDocena(p), costos[p.id])}</td>
            </tr>`).join("")}
        </tbody>
      </table>`;
  }

  function vistaExportar() {
    const p = periodoActual();
    const r = resultados(p.desde, p.hasta);
    return `
      <div class="p-6 text-center space-y-3">
        <div class="text-4xl">📊</div>
        <h3 class="font-bold text-stone-900 text-sm">Descargar Excel del período</h3>
        <p class="text-xs text-stone-500">${textoPeriodo(p)} · ${r.pedidos.length} pedidos · ${r.listaGastos.length} gastos</p>
        <p class="text-[11px] text-stone-400 max-w-md mx-auto">Incluye 6 hojas: Resumen, Pedidos, Productos vendidos, Pagos, Gastos y Clientes. Los números quedan como números para que puedas sumar y filtrar.</p>
        <button type="button" id="repDescargarExcel" class="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs inline-flex items-center gap-2">
          <i data-lucide="download" class="w-4 h-4"></i>Descargar Excel
        </button>
      </div>`;
  }

  function exportarExcel() {
    const p = periodoActual();
    const r = resultados(p.desde, p.hasta);
    const fecha = (d) => new Date(d).toLocaleString("es-EC");
    const pagos = window.CobrosAdmin && window.CobrosAdmin.getPagos ? window.CobrosAdmin.getPagos() : [];
    const enPeriodo = (d) => { const f = new Date(d); return f >= p.desde && f < p.hasta; };
    const pagado = (o) => window.CobrosAdmin ? window.CobrosAdmin.pagadoDe(o) : 0;
    const todosPedidos = (typeof orders === "undefined" ? [] : orders).filter(o => enPeriodo(fechaDe(o)));

    const resumen = [
      ["Concepto", "Valor"],
      ["Período", textoPeriodo(p)],
      ["Pedidos (sin cancelados)", r.pedidos.length],
      ["Ventas", r2(r.ventas)],
      ["De eso, envíos que pagó el cliente", r2(r.envios)],
      ["Costo de lo vendido", r2(r.costo)],
      ["Ganancia bruta", r2(r.bruta)],
      ...Object.entries(r.porCategoria).map(([c, v]) => ["Gasto: " + c, r2(v)]),
      ["Total gastos", r2(r.gastos)],
      ["Ganancia neta", r2(r.neta)],
      ["Unidades vendidas sin costo cargado", r.sinCosto]
    ];
    const hojaPedidos = [["N°", "Fecha", "Cliente", "Teléfono", "Ciudad", "Origen", "Estado", "Método de pago", "Envío", "Total", "Pagado", "Saldo", "Productos", "Notas internas"],
      ...todosPedidos.map(o => {
        const items = itemsDe(o).map(i => `${i.cantidad}x ${i.titulo}${i.variante ? " (" + i.variante + ")" : ""}`).join(", ");
        const pg = pagado(o);
        return [o.id, fecha(fechaDe(o)), o.nombre_cliente || "", o.telefono_cliente || "", o.ciudad_cliente || "", o.origen || "web", o.estado_pedido || "pendiente",
          o.metodo_pago || "", r2(envioDe(o)), r2(o.total_pagar), r2(pg), o.estado_pedido === "cancelado" ? 0 : r2((parseFloat(o.total_pagar) || 0) - pg), items, o.notas_internas || ""];
      })];
    const hojaProductos = [["Pedido", "Fecha", "Cliente", "Producto", "Tono / aroma", "Cantidad", "Precio unitario", "Subtotal", "Costo unitario", "Costo total", "Ganancia"],
      ...r.pedidos.flatMap(o => itemsDe(o).map(i => {
        const c = costos[baseId(i.id)];
        const cant = parseInt(i.cantidad) || 0, sub = r2(i.subtotal ?? (i.precio_unitario * cant));
        return [o.id, fecha(fechaDe(o)), o.nombre_cliente || "", i.titulo || "", i.variante || "", cant, r2(i.precio_unitario), sub,
          c === undefined ? "" : r2(c), c === undefined ? "" : r2(c * cant), c === undefined ? "" : r2(sub - c * cant)];
      }))];
    const nombresPedido = {};
    (orders || []).forEach(o => { nombresPedido[o.id] = o.nombre_cliente || ""; });
    const hojaPagos = [["Fecha", "Pedido", "Cliente", "Método", "Referencia", "Nota", "Monto"],
      ...pagos.filter(x => enPeriodo(x.fecha)).map(x => [fecha(x.fecha), x.pedido_id, nombresPedido[x.pedido_id] || "", x.metodo || "", x.referencia || "", x.nota || "", r2(x.monto)])];
    const hojaGastos = [["Fecha", "Categoría", "Descripción", "Método", "Monto"],
      ...r.listaGastos.map(g => [g.fecha, g.categoria, g.descripcion || "", g.metodo || "", r2(g.monto)])];
    const clientes = {};
    r.pedidos.forEach(o => {
      const k = String(o.telefono_cliente || o.nombre_cliente || "").replace(/[^0-9a-z]/gi, "").toLowerCase();
      const c = clientes[k] = clientes[k] || { nombre: o.nombre_cliente || "", tel: o.telefono_cliente || "", ciudad: o.ciudad_cliente || "", pedidos: 0, total: 0 };
      c.pedidos++; c.total += parseFloat(o.total_pagar) || 0;
    });
    const hojaClientes = [["Cliente", "Teléfono", "Ciudad", "Pedidos", "Total comprado"],
      ...Object.values(clientes).sort((a, b) => b.total - a.total).map(c => [c.nombre, c.tel, c.ciudad, c.pedidos, r2(c.total)])];

    const nombre = `Tiffany-reporte-${iso(p.desde)}-a-${iso(new Date(p.hasta - 86400000))}.xlsx`;
    window.XlsxMini.descargar(nombre, [
      { nombre: "Resumen", filas: resumen },
      { nombre: "Pedidos", filas: hojaPedidos },
      { nombre: "Productos vendidos", filas: hojaProductos },
      { nombre: "Pagos", filas: hojaPagos },
      { nombre: "Gastos", filas: hojaGastos },
      { nombre: "Clientes", filas: hojaClientes }
    ]);
  }

  async function guardarCosto(input) {
    if (!listo) { alert("Primero corre fase5_reportes.sql en Supabase."); return; }
    const id = input.dataset.costo; fijados.add(String(id));
    const v = input.value.trim();
    if (v === "") {
      if (costos[id] === undefined) return;
      const { error } = await sb.from("costos").delete().eq("producto_id", id);
      if (error) { alert("No se pudo borrar el costo: " + error.message); return; }
      delete costos[id];
    } else {
      const costo = r2(v);
      if (costo < 0) return;
      const { error } = await sb.from("costos").upsert({ producto_id: id, costo, fecha_actualizacion: new Date().toISOString() });
      if (error) { alert("No se pudo guardar el costo: " + error.message); return; }
      costos[id] = costo;
    }
    input.classList.add("ring-2", "ring-emerald-400");
    setTimeout(() => {
      render();
      const nuevo = document.querySelector(`[data-costo="${CSS.escape(id)}"]`);
      if (nuevo) nuevo.closest("tr").classList.add("bg-emerald-50");
      enfocar(`[data-stock="${CSS.escape(id)}"]`) || enfocar(`[data-pct="${CSS.escape(id)}"][data-campo="precio_unitario"]`) || enfocarSiguienteCosto(id);
    }, 250);
  }

  let guardandoStock = false, timerStock = null;
  window.addEventListener("beforeunload", (e) => { if (timerStock || guardandoStock) { e.preventDefault(); e.returnValue = ""; } });
  async function guardarStock(input, auto = false) {
    if (!auto) { clearTimeout(timerStock); timerStock = null; }
    if (guardandoStock) return;
    const id = input.dataset.stock; fijados.add(String(id));
    const v = input.value.trim();
    const actual = stockDe(id);
    const siguiente = () => enfocar(`[data-pct="${CSS.escape(id)}"][data-campo="precio_unitario"]`) || enfocarSiguienteCosto(id);
    if (v === "" && actual !== undefined) {
      // Casilla vacía = quitar el control de stock (para dejarlo en cero se escribe 0)
      if (!confirm(`¿Quitar el control de stock de este producto?\n\nSi lo que quieres es dejarlo en cero, escribe 0.`)) { input.value = actual; return; }
      guardandoStock = true;
      const ok = await window.StockAdmin.quitarControl(id);
      guardandoStock = false;
      if (ok) { render(); siguiente(); }
      return;
    }
    if (v === "" || (actual !== undefined && parseInt(v) === actual)) { if (input.dataset.porEnter) siguiente(); delete input.dataset.porEnter; return; }
    const n = parseInt(v);
    if (isNaN(n) || n < 0 || String(n) !== v) { if (auto) return; alert("Escribe una cantidad entera, 0 o más."); input.focus(); return; }
    if (!window.StockAdmin || !window.StockAdmin.fijarStock) return;
    guardandoStock = true;
    const ok = await window.StockAdmin.fijarStock(id, n);
    guardandoStock = false;
    if (!ok) return;
    render();
    const nuevo = document.querySelector(`[data-stock="${CSS.escape(id)}"]`);
    if (nuevo) { nuevo.classList.add("ring-2", "ring-emerald-400"); nuevo.closest("tr").classList.add("bg-emerald-50"); }
    if (!auto) siguiente();
  }

  // ---------- módulo Gastos ----------
  function renderGastos() {
    const tabla = document.getElementById("gastosTabla");
    if (!tabla) return;
    const hoy = new Date();
    const inicioMes = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    const delMes = gastos.filter(g => g.fecha >= inicioMes);
    const totalMes = delMes.reduce((s, g) => s + (parseFloat(g.monto) || 0), 0);
    const porCat = {};
    delMes.forEach(g => { porCat[g.categoria] = (porCat[g.categoria] || 0) + (parseFloat(g.monto) || 0); });
    document.getElementById("gastosResumen").innerHTML =
      `<span class="font-bold text-stone-900 text-xs mr-2">Este mes: ${dinero(totalMes)}</span>` +
      Object.entries(porCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<span class="px-2.5 py-1 rounded-full bg-[#fdf3f8] border border-[#e9bfdf]"><b>${esc(c)}</b> ${dinero(v)}</span>`).join("");
    if (!gastos.length) { tabla.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-stone-400">${cargado ? "Todavía no hay gastos registrados." : "Cargando…"}</td></tr>`; return; }
    tabla.innerHTML = gastos.slice(0, 300).map(g => `
      <tr class="hover:bg-stone-50/80">
        <td class="py-2.5 px-4 text-stone-500 whitespace-nowrap">${esc(deIso(g.fecha).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" }))}</td>
        <td class="py-2.5 px-4"><span class="px-2 py-0.5 rounded-full bg-[#fdf3f8] border border-[#e9bfdf] text-[10px] font-bold">${esc(g.categoria)}</span></td>
        <td class="py-2.5 px-4 text-stone-700">${esc(g.descripcion || "")}</td>
        <td class="py-2.5 px-4 text-stone-500">${esc(g.metodo || "")}</td>
        <td class="py-2.5 px-4 text-right font-bold text-red-600">${dinero(g.monto)}</td>
        <td class="py-2.5 px-4 text-right"><button type="button" data-borrar-gasto="${esc(g.id)}" class="px-2 py-1 text-red-600 hover:bg-red-50 rounded-lg font-bold" title="Eliminar">✕</button></td>
      </tr>`).join("");
  }

  async function guardarGasto(ev) {
    ev.preventDefault();
    if (!listo) { alert("Primero corre fase5_reportes.sql en Supabase."); return; }
    const f = new FormData(ev.target);
    const monto = r2(f.get("monto"));
    if (monto <= 0) return;
    const datos = {
      fecha: f.get("fecha") || iso(new Date()), categoria: f.get("categoria") || "Otros",
      descripcion: String(f.get("descripcion") || "").trim() || null, metodo: f.get("metodo") || null, monto
    };
    // Si ya tienes cuentas, "Pagado con" es la cuenta de donde salió el dinero
    const K = window.CuentasAdmin;
    if (K && K.estaListo() && /^\d+$/.test(String(datos.metodo || ""))) {
      datos.cuenta_id = Number(datos.metodo);
      datos.metodo = K.nombreDe(datos.cuenta_id) || null;
    } else if (K && K.estaListo() && !datos.metodo) {
      datos.metodo = "Otro";
    }
    const { data, error } = await sb.from("gastos").insert([datos]).select().single();
    if (error) { alert("No se pudo guardar el gasto: " + error.message); return; }
    gastos.unshift(data);
    gastos.sort((a, b) => (b.fecha > a.fecha ? 1 : b.fecha < a.fecha ? -1 : b.id - a.id));
    ev.target.reset();
    ev.target.querySelector("[name=fecha]").value = iso(new Date());
    renderGastos(); render();
    if (K) K.cargar();
  }

  async function borrarGasto(id) {
    const g = gastos.find(x => String(x.id) === String(id));
    if (!g || !confirm(`¿Eliminar el gasto de ${dinero(g.monto)} (${g.categoria})?`)) return;
    const { error } = await sb.from("gastos").delete().eq("id", g.id);
    if (error) { alert("No se pudo eliminar: " + error.message); return; }
    gastos = gastos.filter(x => x !== g);
    renderGastos(); render();
    if (window.CuentasAdmin) window.CuentasAdmin.cargar();
  }

  function setup() {
    const cont = document.getElementById("reportesContenido");
    document.getElementById("sectionReportes").addEventListener("click", (e) => {
      const t = e.target.closest("[data-rep-pestana]");
      if (t) { pestana = t.dataset.repPestana; render(); return; }
      const pr = e.target.closest("[data-rep-periodo]");
      if (pr) { periodo = pr.dataset.repPeriodo; render(); return; }
      if (e.target.closest("#repDescargarExcel")) exportarExcel();
      const fe = e.target.closest("[data-costos-estado]");
      if (fe) { filtroCostos.estado = fe.dataset.costosEstado; fijados.clear(); render(); }
    });
    document.getElementById("repDesde").addEventListener("change", (e) => { rango.desde = e.target.value; render(); });
    document.getElementById("repHasta").addEventListener("change", (e) => { rango.hasta = e.target.value; render(); });
    cont.addEventListener("keydown", (e) => {
      if (e.target.matches("[data-costo]") && e.key === "Enter") { e.preventDefault(); guardarCosto(e.target); }
      if (e.target.matches("[data-stock]") && e.key === "Enter") { e.preventDefault(); e.target.dataset.porEnter = "1"; guardarStock(e.target); }
      if (e.target.matches("[data-pct]") && e.key === "Enter") { e.preventDefault(); e.target.dataset.porEnter = "1"; cambiarPrecioPorPct(e.target); }
    });
    cont.addEventListener("change", (e) => {
      if (e.target.id === "costosCategoria") { filtroCostos.categoria = e.target.value; fijados.clear(); render(); return; }
      if (e.target.matches("[data-costo]")) guardarCosto(e.target);
      if (e.target.matches("[data-stock]")) guardarStock(e.target);
      if (e.target.matches("[data-pct]")) cambiarPrecioPorPct(e.target);
    });
    cont.addEventListener("input", (e) => {
      // El stock se guarda solo al dejar de escribir (no hace falta Enter)
      if (e.target.matches("[data-stock]")) {
        clearTimeout(timerStock);
        const id = e.target.dataset.stock;
        if (e.target.value.trim() === "") { timerStock = null; return; } // vaciar se confirma con Enter o al salir
        timerStock = setTimeout(() => {
          timerStock = null;
          const el = document.querySelector(`[data-stock="${CSS.escape(id)}"]`);
          if (el) guardarStock(el, true);
        }, 1200);
      }
      if (e.target.id === "costosBuscar") {
        filtroCostos.texto = e.target.value; fijados.clear();
        const pos = e.target.selectionStart;
        render();
        const nuevo = document.getElementById("costosBuscar");
        nuevo.focus(); nuevo.setSelectionRange(pos, pos);
      }
    });

    const form = document.getElementById("gastoForm");
    form.querySelector("[name=categoria]").innerHTML = CATEGORIAS_GASTO.map(c => `<option>${c}</option>`).join("");
    form.querySelector("[name=fecha]").value = iso(new Date());
    form.addEventListener("submit", guardarGasto);
    document.getElementById("gastosTabla").addEventListener("click", (e) => {
      const b = e.target.closest("[data-borrar-gasto]");
      if (b) borrarGasto(b.dataset.borrarGasto);
    });
    cargar();
  }

  // Después de escribir, el cursor pasa solo a la siguiente casilla
  function enfocar(sel) {
    const el = document.querySelector(sel);
    if (!el) return false;
    el.focus(); el.select && el.select();
    return true;
  }
  function enfocarSiguienteCosto(id) {
    const todos = [...document.querySelectorAll("[data-costo]")];
    const i = todos.findIndex(x => x.dataset.costo === String(id));
    if (i >= 0 && todos[i + 1]) { todos[i + 1].focus(); todos[i + 1].select(); }
  }
  function enfocarDespuesDePct(id, campo) {
    const orden = ["precio_unitario", "precio_mayor", "precio_docena"];
    const sig = orden[orden.indexOf(campo) + 1];
    if (sig && enfocar(`[data-pct="${CSS.escape(id)}"][data-campo="${sig}"]`)) return;
    enfocarSiguienteCosto(id);
  }

  // Escribes el % de ganancia sobre el costo → nuevo precio = costo × (1 + %)
  let cambiandoPrecio = false;
  async function cambiarPrecioPorPct(input) {
    if (cambiandoPrecio) return;
    const id = input.dataset.pct, campo = input.dataset.campo; fijados.add(String(id));
    const p = (products || []).find(x => String(x.id) === String(id));
    const costo = costos[id];
    const v = parseFloat(input.value);
    if (!p || !costo || !isFinite(v)) return;
    const actual = campo === "precio_unitario" ? precioDetal(p) : campo === "precio_mayor" ? precioMayor(p) : precioDocena(p);
    const nuevo = r2(costo * (1 + v / 100));
    if (Math.abs(nuevo - actual) < 0.005) { if (input.dataset.porEnter) { delete input.dataset.porEnter; enfocarDespuesDePct(id, campo); } return; }
    const nombreCampo = { precio_unitario: "unitario (1-2)", precio_mayor: "por mayor (3-11)", precio_docena: "por docena (12+)" }[campo];
    cambiandoPrecio = true;
    try {
      if (!confirm(`${nombreProd(p)}\n\nCambiar el precio ${nombreCampo} de ${dinero(actual)} a ${dinero(nuevo)}?\n(costo ${dinero(costo)} + ${v}%)\n\nEl catálogo mostrará el precio nuevo.`)) { render(); return; }
      const { error } = await sb.from("productos").update({ [campo]: nuevo }).eq("id", p.id);
      if (error) { alert("No se pudo cambiar el precio: " + error.message); render(); return; }
      p[campo] = nuevo;
      const alias = { precio_unitario: "price", precio_mayor: "mayor_price", precio_docena: "docena_price" }[campo];
      if (alias in p) p[alias] = nuevo;
      if (typeof renderTable === "function") { try { renderTable(); } catch (_) {} }
      render();
      enfocarDespuesDePct(id, campo);
    } finally { cambiandoPrecio = false; }
  }

  // Costo de un producto desde el formulario de Productos (tabla privada "costos")
  async function guardarCostoDe(id, valor) {
    if (!listo) return { error: { message: "Primero corre fase5_reportes.sql en Supabase." } };
    const v = String(valor ?? "").trim();
    if (v === "") {
      if (costos[id] === undefined) return {};
      const { error } = await sb.from("costos").delete().eq("producto_id", id);
      if (!error) delete costos[id];
      return { error };
    }
    const costo = r2(v);
    if (costo < 0) return {};
    if (costos[id] === costo) return {};
    const { error } = await sb.from("costos").upsert({ producto_id: id, costo, fecha_actualizacion: new Date().toISOString() });
    if (!error) costos[id] = costo;
    return { error };
  }

  window.ReportesAdmin = { setup, cargar, render, getCosto: (id) => costos[id], guardarCostoDe, estaListo: () => listo };
})();
