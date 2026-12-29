// =====================================================================
// SISTEMA TIFFANY · FASE 2: CLIENTES
// Lista, ficha, historial de compras y tipo de cliente.
// Usa las variables globales de admin.html: sb (Supabase) y orders.
// =====================================================================
(function () {
  // Los pedidos pueden tener código numérico o uuid: se muestra corto
  const corto = (id) => { const s = String(id ?? ""); return /^\d+$/.test(s) ? s : s.slice(0, 8); };
  const TIPOS = {
    detal:       { nombre: "Detal",       clase: "bg-stone-100 text-stone-700 border-stone-200" },
    mayorista:   { nombre: "Mayorista",   clase: "bg-pink-100 text-pink-800 border-pink-200" },
    revendedora: { nombre: "Revendedora", clase: "bg-violet-100 text-violet-800 border-violet-200" }
  };
  let clientes = [];
  let tablaLista = true;      // false si aún no se corrió fase2_clientes.sql
  let cargado = false;
  const filtro = { texto: "", tipo: "", orden: "gastado" };

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => "$" + (parseFloat(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fechaDe = (o) => new Date(o.fecha_pedido || o.created_at || Date.now());
  const fechaCorta = (d) => d ? d.toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" }) : "-";

  // Igual que normalizar_telefono() en Supabase: 0991234567 -> 593991234567
  function normalizarTelefono(t) {
    const d = String(t || "").replace(/[^0-9]/g, "");
    if (d.length < 7) return "";
    if (d.startsWith("593")) return d;
    if (d.startsWith("0") && d.length === 10) return "593" + d.substring(1);
    if (d.length === 9 && d.startsWith("9")) return "593" + d;
    return d;
  }
  const telefonoPedido = (o) => o.telefono_cliente || (o.detalle_productos && !Array.isArray(o.detalle_productos) ? o.detalle_productos.telefono : "") || "";
  const telefonoBonito = (t) => { const n = normalizarTelefono(t); return n.startsWith("593") && n.length === 12 ? "0" + n.substring(3) : (t || ""); };
  const linkWhatsApp = (t) => { const n = normalizarTelefono(t); return n ? "https://wa.me/" + n : ""; };

  function pedidosDe(c) {
    const tel = normalizarTelefono(c.telefono);
    return (typeof orders === "undefined" ? [] : orders).filter(o =>
      (c.id != null && o.cliente_id != null && String(o.cliente_id) === String(c.id)) ||
      (o.cliente_id == null && tel && normalizarTelefono(telefonoPedido(o)) === tel)
    ).sort((a, b) => fechaDe(b) - fechaDe(a));
  }

  function estadisticas(c) {
    const ps = pedidosDe(c);
    const validos = ps.filter(o => o.estado_pedido !== "cancelado");
    return {
      pedidos: ps,
      cantidad: validos.length,
      gastado: validos.reduce((s, o) => s + (parseFloat(o.total_pagar) || 0), 0),
      ultima: ps.length ? fechaDe(ps[0]) : null
    };
  }

  // Si no existe la tabla clientes, se arma la lista desde los pedidos (solo lectura)
  function clientesDesdePedidos() {
    const mapa = {};
    (orders || []).forEach(o => {
      const tel = normalizarTelefono(telefonoPedido(o));
      if (!tel) return;
      if (!mapa[tel]) mapa[tel] = { id: null, nombre: o.nombre_cliente || "Cliente", telefono: tel, ciudad: o.ciudad_cliente, direccion: o.direccion_cliente, tipo: "detal" };
    });
    return Object.values(mapa);
  }

  async function cargar() {
    if (typeof sb === "undefined" || !sb) return;
    const { data, error } = await sb.from("clientes").select("*").order("nombre", { ascending: true });
    const aviso = document.getElementById("clientesAviso");
    if (error) {
      tablaLista = false;
      clientes = clientesDesdePedidos();
      aviso.textContent = "Vista provisional armada con tus pedidos. Para guardar fichas, tipo y notas, corre fase2_clientes.sql en Supabase.";
      aviso.classList.remove("hidden");
    } else {
      tablaLista = true;
      clientes = data || [];
      aviso.classList.add("hidden");
    }
    cargado = true;
    render();
  }

  function render() {
    const tbody = document.getElementById("clientesTabla");
    if (!tbody) return;
    if (!tablaLista && typeof orders !== "undefined") clientes = clientesDesdePedidos();
    const filas = clientes.map(c => ({ c, e: estadisticas(c) }));

    // KPIs
    const ahora = new Date();
    const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
    const compraronMes = filas.filter(f => f.e.pedidos.some(o => o.estado_pedido !== "cancelado" && fechaDe(o) >= inicioMes)).length;
    const conCompras = filas.filter(f => f.e.cantidad > 0);
    const recurrentes = conCompras.filter(f => f.e.cantidad > 1).length;
    const mayoristas = filas.filter(f => f.c.tipo === "mayorista" || f.c.tipo === "revendedora").length;
    const k = (t, v, d) => `<div class="kpi"><div class="kpi-titulo">${t}</div><div class="kpi-valor">${v}</div><div class="text-[11px] text-stone-500 mt-1">${d}</div></div>`;
    document.getElementById("clientesKpis").innerHTML =
      k("Clientes", filas.length, "en tu base") +
      k("Compraron este mes", compraronMes, "al menos un pedido") +
      k("Vuelven a comprar", conCompras.length ? Math.round(recurrentes / conCompras.length * 100) + "%" : "0%", `${recurrentes} con 2 o más pedidos`) +
      k("Mayoristas", mayoristas, "mayoristas y revendedoras");

    // Filtro y orden
    const t = filtro.texto.trim().toLowerCase();
    let lista = filas.filter(({ c }) => {
      if (filtro.tipo && (c.tipo || "detal") !== filtro.tipo) return false;
      if (t && !window.coincideBusqueda([c.nombre, c.telefono, telefonoBonito(c.telefono), c.ciudad].join(" "), t)) return false;
      return true;
    });
    const orden = {
      gastado: (a, b) => b.e.gastado - a.e.gastado,
      pedidos: (a, b) => b.e.cantidad - a.e.cantidad,
      reciente: (a, b) => (b.e.ultima || 0) - (a.e.ultima || 0),
      nombre: (a, b) => String(a.c.nombre).localeCompare(String(b.c.nombre), "es")
    }[filtro.orden];
    lista.sort(orden);

    if (!lista.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="py-8 text-center text-stone-400">${clientes.length ? "Ningún cliente coincide con la búsqueda." : (cargado ? "Aún no hay clientes. Se crearán solos con el próximo pedido." : "Cargando clientes…")}</td></tr>`;
      return;
    }

    tbody.innerHTML = lista.map(({ c, e }, idx) => {
      const tipo = TIPOS[c.tipo] || TIPOS.detal;
      const wa = linkWhatsApp(c.telefono);
      return `
        <tr class="hover:bg-stone-50/80 transition-colors">
          <td class="py-2.5 px-4">
            <div class="font-bold text-stone-900">${esc(c.nombre)}</div>
            ${wa ? `<a href="${wa}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold hover:underline"><i data-lucide="message-circle" class="w-3 h-3"></i>${esc(telefonoBonito(c.telefono))}</a>` : ""}
          </td>
          <td class="py-2.5 px-4 text-stone-600">${esc(c.ciudad || "")}</td>
          <td class="py-2.5 px-4"><span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${tipo.clase}">${tipo.nombre}</span></td>
          <td class="py-2.5 px-4 text-center font-semibold">${e.cantidad}</td>
          <td class="py-2.5 px-4 text-right font-bold text-stone-900">${dinero(e.gastado)}</td>
          <td class="py-2.5 px-4 text-stone-500">${fechaCorta(e.ultima)}</td>
          <td class="py-2.5 px-4 text-right"><button type="button" data-ver-cliente="${clientes.indexOf(c)}" class="px-2 py-1 bg-stone-100 hover:bg-stone-200 rounded-lg font-bold text-stone-700">Ver</button></td>
        </tr>`;
    }).join("");
    if (window.lucide) window.lucide.createIcons();
  }

  function abrirFicha(c) {
    const nuevo = !c;
    c = c || { nombre: "", telefono: "", ciudad: "", direccion: "", tipo: "detal", notas: "" };
    const e = nuevo ? { pedidos: [], cantidad: 0, gastado: 0, ultima: null } : estadisticas(c);
    const wa = linkWhatsApp(c.telefono);
    document.getElementById("clienteModalTitulo").textContent = nuevo ? "Nuevo cliente" : c.nombre;

    const opcionesTipo = Object.entries(TIPOS).map(([id, t]) => `<option value="${id}" ${id === (c.tipo || "detal") ? "selected" : ""}>${t.nombre}</option>`).join("");
    const historial = e.pedidos.map(o => {
      const items = (Array.isArray(o.detalle_productos) ? o.detalle_productos : (o.detalle_productos?.items || []))
        .map(i => `${i.cantidad}x ${i.titulo}`).join(", ");
      const est = window.PedidosAdmin ? window.PedidosAdmin.ESTADOS.find(x => x.id === (o.estado_pedido || "pendiente")) : null;
      return `
        <button type="button" data-abrir-pedido="${esc(o.id)}" class="w-full text-left flex items-center gap-3 p-2 rounded-lg hover:bg-[#fdf3f8] border border-stone-100">
          <span class="font-mono text-stone-400">#${esc(corto(o.id))}</span>
          <span class="text-stone-500 whitespace-nowrap">${fechaCorta(fechaDe(o))}</span>
          <span class="flex-1 truncate text-stone-700">${esc(items) || "-"}</span>
          ${est ? `<span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${est.clase}">${est.nombre}</span>` : ""}
          <span class="font-bold">${dinero(o.total_pagar)}</span>
        </button>`;
    }).join("");

    const soloLectura = !tablaLista;
    document.getElementById("clienteModalBody").innerHTML = `
      ${nuevo ? "" : `
      <div class="grid grid-cols-3 gap-2 text-center">
        <div class="bg-[#fdf3f8] rounded-xl p-2"><div class="kpi-titulo">Pedidos</div><div class="text-lg font-extrabold">${e.cantidad}</div></div>
        <div class="bg-[#fdf3f8] rounded-xl p-2"><div class="kpi-titulo">Total comprado</div><div class="text-lg font-extrabold">${dinero(e.gastado)}</div></div>
        <div class="bg-[#fdf3f8] rounded-xl p-2"><div class="kpi-titulo">Ticket promedio</div><div class="text-lg font-extrabold">${dinero(e.cantidad ? e.gastado / e.cantidad : 0)}</div></div>
      </div>`}
      <form id="clienteForm" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label class="space-y-1"><span class="font-semibold text-stone-700">Nombre *</span>
          <input name="nombre" required value="${esc(c.nombre)}" ${soloLectura ? "disabled" : ""} class="w-full border border-stone-200 rounded-lg p-2"></label>
        <label class="space-y-1"><span class="font-semibold text-stone-700">WhatsApp</span>
          <input name="telefono" inputmode="tel" placeholder="09…" value="${esc(telefonoBonito(c.telefono))}" ${soloLectura ? "disabled" : ""} class="w-full border border-stone-200 rounded-lg p-2"></label>
        <label class="space-y-1"><span class="font-semibold text-stone-700">Ciudad</span>
          <input name="ciudad" value="${esc(c.ciudad || "")}" ${soloLectura ? "disabled" : ""} class="w-full border border-stone-200 rounded-lg p-2"></label>
        <label class="space-y-1"><span class="font-semibold text-stone-700">Tipo de cliente</span>
          <select name="tipo" ${soloLectura ? "disabled" : ""} class="w-full border border-stone-200 rounded-lg p-2">${opcionesTipo}</select></label>
        <label class="space-y-1 sm:col-span-2"><span class="font-semibold text-stone-700">Dirección</span>
          <input name="direccion" value="${esc(c.direccion || "")}" ${soloLectura ? "disabled" : ""} class="w-full border border-stone-200 rounded-lg p-2"></label>
        <label class="space-y-1 sm:col-span-2"><span class="font-semibold text-stone-700">Notas privadas</span>
          <textarea name="notas" rows="2" ${soloLectura ? "disabled" : ""} placeholder="Ej.: prefiere envío por Servientrega, tono de base 02…" class="w-full border border-stone-200 rounded-lg p-2">${esc(c.notas || "")}</textarea></label>
      </form>

      ${nuevo ? "" : `
      <div>
        <div class="font-semibold text-stone-700 mb-1.5">Historial de compras</div>
        <div class="space-y-1.5">${historial || `<p class="text-stone-400">Todavía no tiene pedidos.</p>`}</div>
      </div>`}

      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
        <div>${!nuevo && !soloLectura ? `<button type="button" id="clienteBorrar" class="solo-admin px-3 py-1.5 text-red-600 hover:bg-red-50 rounded-lg font-bold">Eliminar cliente</button>` : ""}</div>
        <div class="flex flex-wrap gap-2">
          ${wa ? `<a href="${wa}" target="_blank" rel="noopener" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1"><i data-lucide="message-circle" class="w-3.5 h-3.5"></i>WhatsApp</a>` : ""}
          ${!nuevo && window.PedidosAdmin ? `<button type="button" id="clienteNuevoPedido" class="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 rounded-lg font-bold text-stone-700">+ Pedido</button>` : ""}
          ${soloLectura ? "" : `<button type="submit" form="clienteForm" id="clienteGuardar" class="px-3 py-1.5 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar</button>`}
        </div>
      </div>`;

    const body = document.getElementById("clienteModalBody");
    body.querySelectorAll("[data-abrir-pedido]").forEach(b => b.addEventListener("click", () => {
      cerrar();
      window.mostrarModulo && window.mostrarModulo("Orders");
      window.PedidosAdmin && window.PedidosAdmin.abrirDetalle(b.dataset.abrirPedido);
    }));
    const np = document.getElementById("clienteNuevoPedido");
    if (np) np.addEventListener("click", () => {
      cerrar();
      window.mostrarModulo && window.mostrarModulo("Orders");
      window.PedidosAdmin.nuevoPedido({ nombre: c.nombre, telefono: telefonoBonito(c.telefono), ciudad: c.ciudad, direccion: c.direccion, cliente_id: c.id });
    });
    document.getElementById("clienteForm").addEventListener("submit", (ev) => guardar(ev, c, nuevo));
    const borrar = document.getElementById("clienteBorrar");
    if (borrar) borrar.addEventListener("click", async () => {
      if (!confirm(`¿Eliminar a ${c.nombre}? Sus pedidos NO se borran, solo quedan sin ficha.`)) return;
      const { error } = await sb.from("clientes").delete().eq("id", c.id);
      if (error) { alert("No se pudo eliminar: " + error.message); return; }
      clientes = clientes.filter(x => x !== c);
      cerrar(); render();
    });

    document.getElementById("clienteModal").classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
  }

  async function guardar(ev, c, nuevo) {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const datos = {
      nombre: String(f.get("nombre") || "").trim() || "Cliente",
      telefono: normalizarTelefono(f.get("telefono")) || null,
      ciudad: String(f.get("ciudad") || "").trim() || null,
      direccion: String(f.get("direccion") || "").trim() || null,
      tipo: f.get("tipo") || "detal",
      notas: String(f.get("notas") || "").trim() || null,
      fecha_actualizacion: new Date().toISOString()
    };
    const repetido = datos.telefono && clientes.find(x => x !== c && x.telefono === datos.telefono);
    if (repetido) { alert(`Ese WhatsApp ya es de ${repetido.nombre}.`); return; }
    const btn = document.getElementById("clienteGuardar");
    btn.disabled = true; btn.textContent = "Guardando…";
    const res = nuevo
      ? await sb.from("clientes").insert([datos]).select().single()
      : await sb.from("clientes").update(datos).eq("id", c.id).select().single();
    btn.disabled = false; btn.textContent = "Guardar";
    if (res.error) { alert("No se pudo guardar: " + res.error.message); return; }
    if (nuevo) clientes.push(res.data); else Object.assign(c, res.data || datos);
    cerrar(); render();
  }

  function cerrar() { document.getElementById("clienteModal").classList.add("hidden"); }

  // Para el formulario de pedido manual: datos del cliente por su WhatsApp
  function buscarPorTelefono(t) {
    const n = normalizarTelefono(t);
    return n ? clientes.find(c => normalizarTelefono(c.telefono) === n) || null : null;
  }

  function setup() {
    document.getElementById("clienteBuscar").addEventListener("input", (e) => { filtro.texto = e.target.value; render(); });
    document.getElementById("clienteTipoFiltro").addEventListener("change", (e) => { filtro.tipo = e.target.value; render(); });
    document.getElementById("clienteOrden").addEventListener("change", (e) => { filtro.orden = e.target.value; render(); });
    document.getElementById("refrescarClientesBtn").addEventListener("click", cargar);
    document.getElementById("nuevoClienteBtn").addEventListener("click", () => {
      if (!tablaLista) { alert("Primero corre fase2_clientes.sql en Supabase."); return; }
      abrirFicha(null);
    });
    document.getElementById("clientesTabla").addEventListener("click", (e) => {
      const b = e.target.closest("[data-ver-cliente]");
      if (b) abrirFicha(clientes[parseInt(b.dataset.verCliente)]);
    });
    const modal = document.getElementById("clienteModal");
    modal.addEventListener("click", (e) => { if (e.target === modal) cerrar(); });
    modal.querySelector("[data-close-modal]").addEventListener("click", cerrar);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrar(); });
    cargar();
  }

  window.ClientesAdmin = { setup, cargar, render, buscarPorTelefono, normalizarTelefono };
})();
