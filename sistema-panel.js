// =====================================================================
// SISTEMA TIFFANY · PANEL (DASHBOARD)
// Números del período, gráfico por día, origen, top productos/clientes/ciudades.
// Lee los pedidos ya cargados en admin.html (variable global "orders").
// =====================================================================
(function () {
  const COBRADOS = ["pagado", "enviado", "entregado"];
  const POR_COBRAR = ["pendiente", "confirmado"];
  const ORIGENES = { web: "Tienda web", whatsapp: "WhatsApp", local: "Local", instagram: "Instagram", tiktok: "TikTok", otro: "Otro" };
  let periodo = "mes";
  let rango = { desde: "", hasta: "" };

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => "$" + (parseFloat(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fechaDe = (o) => new Date(o.fecha_pedido || o.created_at || Date.now());
  const inicioDia = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const sumarDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const deIso = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const corta = (d) => d.toLocaleDateString("es-EC", { day: "numeric", month: "short" });
  const estado = (o) => o.estado_pedido || "pendiente";
  const total = (o) => parseFloat(o.total_pagar) || 0;
  const telefonoDe = (o) => o.telefono_cliente || (o.detalle_productos && !Array.isArray(o.detalle_productos) ? o.detalle_productos.telefono : "") || "";
  const itemsDe = (o) => Array.isArray(o.detalle_productos) ? o.detalle_productos : (o.detalle_productos && Array.isArray(o.detalle_productos.items) ? o.detalle_productos.items : []);

  // Período actual [desde, hasta) y el anterior del mismo largo
  function periodoActual() {
    const hoy = inicioDia(new Date());
    let desde, hasta = sumarDias(hoy, 1);
    if (periodo === "hoy") desde = hoy;
    else if (periodo === "7d") desde = sumarDias(hoy, -6);
    else if (periodo === "mes") desde = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    else {
      desde = rango.desde ? deIso(rango.desde) : sumarDias(hoy, -29);
      hasta = rango.hasta ? sumarDias(deIso(rango.hasta), 1) : hasta;
      if (hasta <= desde) hasta = sumarDias(desde, 1);
    }
    const dias = Math.round((hasta - desde) / 86400000);
    let antDesde = sumarDias(desde, -dias), antHasta = desde;
    if (periodo === "mes") { // mismo tramo del mes anterior
      antDesde = new Date(desde.getFullYear(), desde.getMonth() - 1, 1);
      antHasta = sumarDias(antDesde, dias);
    }
    return { desde, hasta, dias, antDesde, antHasta };
  }
  const enRango = (o, d, h) => { const f = fechaDe(o); return f >= d && f < h; };

  function metricas(lista) {
    const validos = lista.filter(o => estado(o) !== "cancelado");
    const ventas = validos.reduce((s, o) => s + total(o), 0);
    const C = window.CobrosAdmin;
    const cobrado = C && C.estaListo()
      ? validos.reduce((s, o) => s + Math.min(total(o), Math.max(0, C.pagadoDe(o))), 0)
      : validos.filter(o => COBRADOS.includes(estado(o))).reduce((s, o) => s + total(o), 0);
    return { ventas, cobrado, porCobrar: ventas - cobrado, pedidos: validos.length, ticket: validos.length ? ventas / validos.length : 0 };
  }

  function variacion(actual, antes) {
    if (!antes) return actual ? `<span class="text-emerald-700">nuevo vs. antes</span>` : `<span class="text-stone-400">sin datos antes</span>`;
    const p = ((actual - antes) / antes) * 100;
    const sube = p >= 0;
    return `<span class="${sube ? "text-emerald-700" : "text-red-600"}">${sube ? "▲" : "▼"} ${Math.abs(p).toFixed(1)}%</span> <span class="text-stone-400">vs. antes</span>`;
  }

  function kpi(titulo, valor, detalle, clase = "") {
    return `<div class="kpi"><div class="kpi-titulo">${titulo}</div><div class="kpi-valor ${clase}">${valor}</div><div class="text-[11px] text-stone-500 mt-1">${detalle}</div></div>`;
  }

  function barras(filas, color = "#ca305a") {
    if (!filas.length) return `<p class="text-stone-400">Sin datos en este período.</p>`;
    const max = Math.max(...filas.map(f => f.valor)) || 1;
    return filas.map(f => `
      <div>
        <div class="flex justify-between gap-2"><span class="truncate text-stone-700">${f.etiqueta}</span><span class="font-bold text-stone-900 whitespace-nowrap">${f.texto}</span></div>
        <div class="h-1.5 rounded-full bg-[#fbeaf6] mt-1"><div class="h-1.5 rounded-full" style="width:${Math.max(3, (f.valor / max) * 100)}%;background:${color}"></div></div>
      </div>`).join("");
  }

  function grafico(lista, p) {
    const dias = Math.min(p.dias, 92);
    const inicio = sumarDias(p.hasta, -dias);
    const cubos = [];
    for (let i = 0; i < dias; i++) cubos.push({ dia: sumarDias(inicio, i), cobrado: 0, pendiente: 0 });
    lista.filter(o => estado(o) !== "cancelado").forEach(o => {
      const i = Math.floor((inicioDia(fechaDe(o)) - inicio) / 86400000);
      if (i >= 0 && i < dias) cubos[i][COBRADOS.includes(estado(o)) ? "cobrado" : "pendiente"] += total(o);
    });
    const max = Math.max(1, ...cubos.map(c => c.cobrado + c.pendiente));
    const W = 700, H = 200, base = H - 4, ancho = W / dias, gap = Math.min(6, ancho * 0.25);
    const rects = cubos.map((c, i) => {
      const x = i * ancho + gap / 2, w = Math.max(1, ancho - gap);
      const hC = (c.cobrado / max) * (H - 14), hP = (c.pendiente / max) * (H - 14);
      const titulo = `${corta(c.dia)}: cobrado ${dinero(c.cobrado)}, por cobrar ${dinero(c.pendiente)}`;
      return `<g><title>${titulo}</title>
        <rect x="${x}" y="${base - hC}" width="${w}" height="${hC}" rx="2" fill="#ca305a"/>
        <rect x="${x}" y="${base - hC - hP}" width="${w}" height="${hP}" rx="2" fill="#f4a9b9"/></g>`;
    }).join("");
    return `
      <svg viewBox="0 0 ${W} ${H}" class="w-full h-52" preserveAspectRatio="none">
        <line x1="0" y1="${base}" x2="${W}" y2="${base}" stroke="#e9bfdf"/>${rects}
      </svg>
      <div class="flex justify-between text-[10px] text-stone-500 mt-1">
        <span>${corta(cubos[0].dia)}</span><span>máx. ${dinero(max)}/día</span><span>${corta(cubos[cubos.length - 1].dia)}</span>
      </div>`;
  }

  function render() {
    if (typeof orders === "undefined" || !document.getElementById("panelKpis")) return;
    const p = periodoActual();
    const actual = orders.filter(o => enRango(o, p.desde, p.hasta));
    const antes = orders.filter(o => enRango(o, p.antDesde, p.antHasta));
    const m = metricas(actual), a = metricas(antes);

    document.getElementById("panelRangoTexto").textContent =
      `${corta(p.desde)} – ${corta(sumarDias(p.hasta, -1))} · comparado con ${corta(p.antDesde)} – ${corta(sumarDias(p.antHasta, -1))}`;
    document.querySelectorAll("#panelPeriodos [data-periodo]").forEach(b => {
      b.className = "px-3 py-1.5 rounded-lg " + (b.dataset.periodo === periodo ? "bg-[#ca305a] text-white" : "text-stone-600 hover:text-stone-900");
    });
    document.getElementById("panelRangoInputs").classList.toggle("hidden", periodo !== "rango");
    document.getElementById("panelRangoInputs").classList.toggle("flex", periodo === "rango");

    // Alertas (de todos los pedidos, no solo del período)
    const ahora = Date.now();
    const pendientesViejos = orders.filter(o => estado(o) === "pendiente" && ahora - fechaDe(o) > 86400000);
    const sinPagar = orders.filter(o => estado(o) === "confirmado" && ahora - fechaDe(o) > 3 * 86400000);
    const deudaVieja = sinPagar.reduce((s, o) => s + total(o), 0);
    const alertas = [];
    if (pendientesViejos.length) alertas.push(`<button data-ir="Orders" class="px-3 py-1.5 rounded-full border border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold">⚠️ ${pendientesViejos.length} pedido(s) pendientes hace más de 1 día</button>`);
    if (sinPagar.length) alertas.push(`<button data-ir="Orders" class="px-3 py-1.5 rounded-full border border-red-200 bg-red-50 text-red-700 text-xs font-semibold">⚠️ ${dinero(deudaVieja)} confirmados sin pagar hace más de 3 días</button>`);
    if (window.StockAdmin) {
      const st = window.StockAdmin.resumen();
      if (st.agotados) alertas.push(`<button data-ir="Stock" class="px-3 py-1.5 rounded-full border border-red-200 bg-red-50 text-red-700 text-xs font-semibold">📦 ${st.agotados} producto(s) agotados</button>`);
      if (st.bajo) alertas.push(`<button data-ir="Stock" class="px-3 py-1.5 rounded-full border border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold">📦 ${st.bajo} producto(s) con stock bajo</button>`);
    }
    document.getElementById("panelAlertas").innerHTML = alertas.join("");

    const clientesNuevos = (() => {
      const primera = {};
      orders.forEach(o => {
        const k = (telefonoDe(o) || o.nombre_cliente || "").replace(/[^0-9a-z]/gi, "").toLowerCase();
        if (!k) return;
        const f = fechaDe(o);
        if (!primera[k] || f < primera[k]) primera[k] = f;
      });
      return Object.values(primera).filter(f => f >= p.desde && f < p.hasta).length;
    })();

    document.getElementById("panelKpis").innerHTML =
      kpi("Ventas", dinero(m.ventas), variacion(m.ventas, a.ventas), "text-[#ca305a]") +
      kpi("Cobrado", dinero(m.cobrado), "de los pedidos del período") +
      kpi("Por cobrar", dinero(m.porCobrar), "saldo de esos pedidos", m.porCobrar > 0 ? "text-amber-700" : "") +
      kpi("Pedidos", m.pedidos, `ticket promedio ${dinero(m.ticket)}`) +
      kpi("Clientes nuevos", clientesNuevos, "primera compra en el período");

    document.getElementById("panelGrafico").innerHTML = grafico(orders, p);

    const validos = actual.filter(o => estado(o) !== "cancelado");
    const agrupar = (claveFn, valorFn) => {
      const g = {};
      validos.forEach(o => { const k = claveFn(o); if (!k) return; g[k] = (g[k] || 0) + valorFn(o); });
      return Object.entries(g).sort((x, y) => y[1] - x[1]);
    };

    const origen = agrupar(o => o.origen || "web", total);
    document.getElementById("panelOrigen").innerHTML = barras(origen.map(([k, v]) => ({
      etiqueta: esc(ORIGENES[k] || k), valor: v, texto: `${dinero(v)} · ${m.ventas ? Math.round(v / m.ventas * 100) : 0}%`
    })));

    const prod = {};
    validos.forEach(o => itemsDe(o).forEach(i => {
      const k = i.titulo || "Producto";
      prod[k] = prod[k] || { u: 0, v: 0 };
      prod[k].u += parseInt(i.cantidad) || 0;
      prod[k].v += parseFloat(i.subtotal ?? (i.precio_unitario * i.cantidad)) || 0;
    }));
    document.getElementById("panelTopProductos").innerHTML = barras(Object.entries(prod).sort((x, y) => y[1].u - x[1].u).slice(0, 6)
      .map(([k, d]) => ({ etiqueta: esc(k), valor: d.u, texto: `${d.u} u · ${dinero(d.v)}` })));

    // Agrupa por WhatsApp (si no hay, por nombre) y muestra el nombre más reciente
    const nombres = {};
    const claveCliente = (o) => {
      const tel = String(telefonoDe(o)).replace(/[^0-9]/g, "").slice(-9);
      const k = tel || (o.nombre_cliente || "Cliente").trim().toLowerCase();
      if (!nombres[k]) nombres[k] = (o.nombre_cliente || "Cliente").trim();
      return k;
    };
    const cli = agrupar(claveCliente, total).slice(0, 6);
    document.getElementById("panelTopClientes").innerHTML = barras(cli.map(([k, v]) => ({ etiqueta: esc(nombres[k]), valor: v, texto: dinero(v) })), "#8e1f3d");

    const ciu = agrupar(o => (o.ciudad_cliente || "").trim().replace(/\b\w/g, c => c.toUpperCase()) || "Sin ciudad", total).slice(0, 6);
    document.getElementById("panelCiudades").innerHTML = barras(ciu.map(([k, v]) => ({ etiqueta: esc(k), valor: v, texto: dinero(v) })), "#e04c72");
  }

  function setup() {
    const f = document.getElementById("sistemaFecha");
    if (f) f.textContent = new Date().toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    if (typeof sb !== "undefined" && sb) sb.auth.getSession().then(({ data }) => {
      const u = document.getElementById("sistemaUsuario");
      if (u && data && data.session) u.textContent = data.session.user.email || "";
    });
    document.getElementById("panelPeriodos").addEventListener("click", (e) => {
      const b = e.target.closest("[data-periodo]");
      if (b) { periodo = b.dataset.periodo; render(); }
    });
    document.getElementById("panelDesde").addEventListener("change", (e) => { rango.desde = e.target.value; render(); });
    document.getElementById("panelHasta").addEventListener("change", (e) => { rango.hasta = e.target.value; render(); });
    document.getElementById("panelAlertas").addEventListener("click", (e) => {
      const b = e.target.closest("[data-ir]");
      if (b && window.mostrarModulo) window.mostrarModulo(b.dataset.ir);
    });
    render();
  }

  window.SistemaPanel = { setup, render };
})();
