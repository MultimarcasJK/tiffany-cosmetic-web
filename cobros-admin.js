// =====================================================================
// SISTEMA TIFFANY · FASE 4: COBROS
// Pagos y abonos por pedido, saldos, comprobantes privados y recordatorios.
// Usa las variables globales de admin.html: sb y orders.
// =====================================================================
(function () {
  // Los pedidos pueden tener código numérico o uuid: se muestra corto
  const corto = (id) => { const s = String(id ?? ""); return /^\d+$/.test(s) ? s : s.slice(0, 8); };
  const METODOS = ["Transferencia Banco Pichincha", "DeUna", "Transferencia Banco Guayaquil", "Efectivo", "Contra entrega", "Otro"];
  let pagos = [];
  let porPedido = {};
  let listo = false;
  let cargado = false;
  let vista = "porCobrar";
  const filtro = { texto: "", desde: "", hasta: "" };

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => "$" + (parseFloat(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fechaDe = (o) => new Date(o.fecha_pedido || o.created_at || Date.now());
  const corta = (d) => new Date(d).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" });
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const telefonoDe = (o) => o.telefono_cliente || (o.detalle_productos && !Array.isArray(o.detalle_productos) ? o.detalle_productos.telefono : "") || "";
  function waNumero(t) {
    const d = String(t || "").replace(/[^0-9]/g, "");
    if (!d) return "";
    return d.startsWith("0") ? "593" + d.substring(1) : d;
  }

  // ---------- cálculos ----------
  const pagadoDe = (o) => (porPedido[o.id] || []).reduce((s, p) => s + (parseFloat(p.monto) || 0), 0);
  function saldoDe(o) {
    if ((o.estado_pedido || "pendiente") === "cancelado") return 0;
    return Math.round(((parseFloat(o.total_pagar) || 0) - pagadoDe(o)) * 100) / 100;
  }
  // Pedido cancelado cuyo pago sigue registrado: ese dinero hay que devolverlo
  const porDevolverDe = (o) => o.estado_pedido === "cancelado" ? Math.max(0, Math.round(pagadoDe(o) * 100) / 100) : 0;
  const lista = () => (typeof orders === "undefined" ? [] : orders);
  const cuentasListas = () => !!(window.CuentasAdmin && window.CuentasAdmin.estaListo());

  async function cargar() {
    if (typeof sb === "undefined" || !sb) return;
    const { data, error } = await sb.from("pagos").select("*").order("fecha", { ascending: false });
    const aviso = document.getElementById("cobrosAviso");
    if (error) {
      listo = false;
      if (aviso) { aviso.textContent = "Falta un paso: corre fase4_cobros.sql en Supabase para activar los cobros."; aviso.classList.remove("hidden"); }
    } else {
      listo = true;
      pagos = data || [];
      if (aviso) aviso.classList.add("hidden");
    }
    porPedido = {};
    pagos.forEach(p => { (porPedido[p.pedido_id] = porPedido[p.pedido_id] || []).push(p); });
    cargado = true;
    render();
    if (window.PedidosAdmin) window.PedidosAdmin.render(); // aviso "Dinero por devolver"
    if (window.SistemaPanel) window.SistemaPanel.render();
  }

  // ---------- módulo Cobros ----------
  function render() {
    const cont = document.getElementById("cobrosContenido");
    if (!cont) return;
    const ahora = new Date();
    const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
    const porCobrarTotal = lista().filter(o => saldoDe(o) > 0.009).reduce((s, o) => s + saldoDe(o), 0);
    const vencidos = lista().filter(o => saldoDe(o) > 0.009 && (ahora - fechaDe(o)) > 7 * 86400000);
    const cobradoMes = pagos.filter(p => new Date(p.fecha) >= inicioMes).reduce((s, p) => s + (parseFloat(p.monto) || 0), 0);
    const abonos = lista().filter(o => pagadoDe(o) > 0 && saldoDe(o) > 0.009).length;

    const k = (t, v, d, c = "") => `<div class="kpi"><div class="kpi-titulo">${t}</div><div class="kpi-valor ${c}">${v}</div><div class="text-[11px] text-stone-500 mt-1">${d}</div></div>`;
    document.getElementById("cobrosKpis").innerHTML =
      k("Cobrado este mes", dinero(cobradoMes), `${pagos.filter(p => new Date(p.fecha) >= inicioMes).length} pagos recibidos`, "text-[#ca305a]") +
      k("Por cobrar", dinero(porCobrarTotal), `${lista().filter(o => saldoDe(o) > 0.009).length} pedidos con saldo`, porCobrarTotal ? "text-amber-700" : "") +
      k("Vencido (+7 días)", dinero(vencidos.reduce((s, o) => s + saldoDe(o), 0)), `${vencidos.length} pedidos`, vencidos.length ? "text-red-600" : "") +
      k("Abonos parciales", abonos, "pagaron una parte");

    document.querySelectorAll("[data-cobros-vista]").forEach(b => {
      b.className = "px-3 py-1.5 rounded-lg " + (b.dataset.cobrosVista === vista ? "bg-pink-600 text-white font-bold" : "text-stone-600 hover:text-stone-900");
    });
    document.getElementById("cobrosFechas").classList.toggle("hidden", vista !== "pagos");
    document.getElementById("cobrosFechas").classList.toggle("flex", vista === "pagos");

    if (!cargado) { cont.innerHTML = `<p class="py-8 text-center text-stone-400 text-xs">Cargando cobros…</p>`; return; }
    cont.innerHTML = vista === "porCobrar" ? tablaPorCobrar() : tablaPagos();
    if (window.lucide) window.lucide.createIcons();
  }

  function tablaPorCobrar() {
    const t = filtro.texto.trim().toLowerCase();
    const ahora = Date.now();
    const filas = lista().filter(o => saldoDe(o) > 0.009)
      .filter(o => !t || window.coincideBusqueda([o.id, o.nombre_cliente, telefonoDe(o), o.ciudad_cliente].join(" "), t))
      .sort((a, b) => fechaDe(a) - fechaDe(b));
    if (!filas.length) return `<p class="py-8 text-center text-stone-400 text-xs">🎉 No hay saldos pendientes.</p>`;
    return `
      <table class="w-full text-left text-xs">
        <thead class="bg-[#fdf3f8] text-stone-700 border-b border-[#e9bfdf] uppercase tracking-wider text-[10px]">
          <tr><th class="py-3 px-4">Pedido</th><th class="py-3 px-4">Cliente</th><th class="py-3 px-4 text-right">Total</th>
              <th class="py-3 px-4 text-right">Pagado</th><th class="py-3 px-4 text-right">Saldo</th><th class="py-3 px-4 text-center">Días</th><th class="py-3 px-4"></th></tr>
        </thead>
        <tbody class="divide-y divide-stone-100">
          ${filas.map(o => {
            const dias = Math.floor((ahora - fechaDe(o)) / 86400000);
            const wa = waNumero(telefonoDe(o));
            const msg = encodeURIComponent(`Hola ${o.nombre_cliente || ""} 💕, te escribimos de Tiffany Cosmetic. Te recordamos que tu pedido #${corto(o.id)} tiene un saldo pendiente de ${dinero(saldoDe(o))}. ¡Gracias por tu compra! ✨`);
            return `
              <tr class="hover:bg-stone-50/80">
                <td class="py-2.5 px-4"><button type="button" data-cobro-ver-pedido="${esc(o.id)}" class="font-mono text-pink-700 hover:underline">#${esc(corto(o.id))}</button>
                  <div class="text-[10px] text-stone-400">${corta(fechaDe(o))} · ${esc(o.estado_pedido || "pendiente")}</div></td>
                <td class="py-2.5 px-4 font-bold text-stone-900">${esc(o.nombre_cliente || "Cliente")}<div class="text-[10px] font-normal text-stone-500">${esc(o.ciudad_cliente || "")}</div></td>
                <td class="py-2.5 px-4 text-right">${dinero(o.total_pagar)}</td>
                <td class="py-2.5 px-4 text-right text-emerald-700">${dinero(pagadoDe(o))}</td>
                <td class="py-2.5 px-4 text-right font-extrabold text-amber-700">${dinero(saldoDe(o))}</td>
                <td class="py-2.5 px-4 text-center"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${dias > 7 ? "bg-red-100 text-red-700" : "bg-stone-100 text-stone-600"}">${dias}</span></td>
                <td class="py-2.5 px-4 text-right whitespace-nowrap">
                  ${wa ? `<a href="https://wa.me/${wa}?text=${msg}" target="_blank" rel="noopener" class="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg font-bold">Recordar</a>` : ""}
                  <button type="button" data-registrar-pago="${esc(o.id)}" class="px-2 py-1 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Registrar pago</button>
                </td>
              </tr>`;
          }).join("")}
        </tbody>
      </table>`;
  }

  function tablaPagos() {
    const t = filtro.texto.trim().toLowerCase();
    const nombres = {};
    lista().forEach(o => { nombres[o.id] = o.nombre_cliente || "Cliente"; });
    const filas = pagos.filter(p => {
      const d = iso(new Date(p.fecha));
      if (filtro.desde && d < filtro.desde) return false;
      if (filtro.hasta && d > filtro.hasta) return false;
      if (t && !window.coincideBusqueda([p.pedido_id, nombres[p.pedido_id], p.metodo, p.referencia, p.nota].join(" "), t)) return false;
      return true;
    });
    const total = filas.reduce((s, p) => s + (parseFloat(p.monto) || 0), 0);
    const porMetodo = {};
    filas.forEach(p => { porMetodo[p.metodo] = (porMetodo[p.metodo] || 0) + (parseFloat(p.monto) || 0); });
    const chips = Object.entries(porMetodo).sort((a, b) => b[1] - a[1])
      .map(([m, v]) => `<span class="px-2.5 py-1 rounded-full bg-[#fdf3f8] border border-[#e9bfdf]"><b>${esc(m)}</b> ${dinero(v)}</span>`).join("");
    if (!filas.length) return `<p class="py-8 text-center text-stone-400 text-xs">No hay pagos en este rango.</p>`;
    return `
      <div class="p-3 flex flex-wrap items-center gap-2 text-[11px] border-b border-stone-100">
        <span class="font-bold text-stone-900 text-xs mr-2">Total: ${dinero(total)}</span>${chips}
      </div>
      <table class="w-full text-left text-xs">
        <thead class="bg-[#fdf3f8] text-stone-700 border-b border-[#e9bfdf] uppercase tracking-wider text-[10px]">
          <tr><th class="py-3 px-4">Fecha</th><th class="py-3 px-4">Pedido</th><th class="py-3 px-4">Cliente</th><th class="py-3 px-4">Método</th>
              <th class="py-3 px-4">Referencia / nota</th><th class="py-3 px-4 text-right">Monto</th><th class="py-3 px-4"></th></tr>
        </thead>
        <tbody class="divide-y divide-stone-100">
          ${filas.map(p => `
            <tr class="hover:bg-stone-50/80">
              <td class="py-2.5 px-4 text-stone-500 whitespace-nowrap">${corta(p.fecha)}</td>
              <td class="py-2.5 px-4"><button type="button" data-cobro-ver-pedido="${esc(p.pedido_id)}" class="font-mono text-pink-700 hover:underline">#${esc(corto(p.pedido_id))}</button></td>
              <td class="py-2.5 px-4 font-semibold">${esc(nombres[p.pedido_id] || "-")}</td>
              <td class="py-2.5 px-4">${esc(p.metodo)}</td>
              <td class="py-2.5 px-4 text-stone-500 max-w-xs truncate">${esc([p.referencia, p.nota].filter(Boolean).join(" · "))}</td>
              <td class="py-2.5 px-4 text-right font-bold ${p.monto < 0 ? "text-red-600" : "text-emerald-700"}">${dinero(p.monto)}</td>
              <td class="py-2.5 px-4 text-right whitespace-nowrap">
                ${p.comprobante ? `<button type="button" data-ver-comprobante="${esc(p.comprobante)}" class="px-2 py-1 bg-stone-100 hover:bg-stone-200 rounded-lg font-bold">Comprobante</button>` : ""}
                <button type="button" data-borrar-pago="${esc(p.id)}" class="solo-admin px-2 py-1 text-red-600 hover:bg-red-50 rounded-lg font-bold" title="Eliminar pago">✕</button>
              </td>
            </tr>`).join("")}
        </tbody>
      </table>`;
  }

  // ---------- registrar pago ----------
  function abrirPago(pedidoId) {
    if (!listo) { alert("Primero corre fase4_cobros.sql en Supabase."); return; }
    const o = lista().find(x => String(x.id) === String(pedidoId));
    if (!o) return;
    const saldo = Math.max(0, saldoDe(o));
    const metodoPedido = METODOS.find(m => (o.metodo_pago || "").toLowerCase().includes(m.split(" ").pop().toLowerCase())) || o.metodo_pago || METODOS[0];
    const opciones = [...new Set([metodoPedido, ...METODOS])].map(m => `<option>${esc(m)}</option>`).join("");
    document.getElementById("pagoModalBody").innerHTML = `
      <div class="bg-[#fdf3f8] rounded-xl p-3 grid grid-cols-3 gap-2 text-center">
        <div><div class="kpi-titulo">Total</div><div class="font-extrabold text-sm">${dinero(o.total_pagar)}</div></div>
        <div><div class="kpi-titulo">Pagado</div><div class="font-extrabold text-sm text-emerald-700">${dinero(pagadoDe(o))}</div></div>
        <div><div class="kpi-titulo">Saldo</div><div class="font-extrabold text-sm text-amber-700">${dinero(saldo)}</div></div>
      </div>
      <form id="pagoForm" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label class="space-y-1"><span class="font-semibold text-stone-700">Monto *</span>
          <input name="monto" type="number" step="0.01" min="0.01" required value="${saldo ? saldo.toFixed(2) : ""}" class="w-full border border-stone-200 rounded-lg p-2 text-right font-bold"></label>
        <label class="space-y-1"><span class="font-semibold text-stone-700">Método</span>
          <select name="metodo" class="w-full border border-stone-200 rounded-lg p-2">${opciones}</select></label>
        ${cuentasListas() ? `<label class="space-y-1 sm:col-span-2"><span class="font-semibold text-stone-700">Entró a la cuenta</span>
          <select name="cuenta_id" class="w-full border border-stone-200 rounded-lg p-2">${window.CuentasAdmin.opcionesHtml(window.CuentasAdmin.sugerir(metodoPedido))}</select></label>` : ""}
        <label class="space-y-1"><span class="font-semibold text-stone-700">Fecha</span>
          <input name="fecha" type="date" value="${iso(new Date())}" class="w-full border border-stone-200 rounded-lg p-2"></label>
        <label class="space-y-1"><span class="font-semibold text-stone-700">N° de comprobante / referencia</span>
          <input name="referencia" class="w-full border border-stone-200 rounded-lg p-2"></label>
        <label class="space-y-1 sm:col-span-2"><span class="font-semibold text-stone-700">Foto del comprobante (privada)</span>
          <input name="archivo" type="file" accept="image/*,application/pdf" class="w-full text-xs"></label>
        <label class="space-y-1 sm:col-span-2"><span class="font-semibold text-stone-700">Nota</span>
          <input name="nota" placeholder="Ej.: abono, pagó la diferencia del envío…" class="w-full border border-stone-200 rounded-lg p-2"></label>
        <div class="sm:col-span-2 flex justify-between items-center">
          <span class="text-[11px] text-stone-500">Si con este pago se completa el total, el pedido pasa solo a <b>Pagado</b>.</span>
          <button type="submit" id="pagoGuardar" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar pago</button>
        </div>
      </form>`;
    document.getElementById("pagoModalTitulo").textContent = `Registrar pago · Pedido #${corto(o.id)} · ${o.nombre_cliente || "Cliente"}`;
    const formPago = document.getElementById("pagoForm");
    formPago.addEventListener("submit", (ev) => guardarPago(ev, o));
    // Al cambiar el método, se sugiere la cuenta que corresponde
    formPago.querySelector("[name=metodo]").addEventListener("change", (e) => {
      const sel = formPago.querySelector("[name=cuenta_id]");
      const sug = cuentasListas() ? window.CuentasAdmin.sugerir(e.target.value) : null;
      if (sel && sug) sel.value = String(sug);
    });
    document.getElementById("pagoModal").classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
  }

  async function guardarPago(ev, o) {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const monto = Math.round((parseFloat(f.get("monto")) || 0) * 100) / 100;
    if (!monto) return;
    const btn = document.getElementById("pagoGuardar");
    btn.disabled = true; btn.textContent = "Guardando…";
    try {
      let comprobante = null;
      const archivo = f.get("archivo");
      if (archivo && archivo.size) {
        const ext = (archivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
        const ruta = `pedido-${o.id}/${Date.now()}.${ext}`;
        const { error: e1 } = await sb.storage.from("comprobantes").upload(ruta, archivo, { contentType: archivo.type || undefined });
        if (e1) { alert("No se pudo subir el comprobante: " + e1.message); return; }
        comprobante = ruta;
      }
      const fecha = f.get("fecha") ? new Date(f.get("fecha") + "T12:00:00").toISOString() : new Date().toISOString();
      const { error } = await sb.from("pagos").insert([{
        pedido_id: o.id, monto, metodo: f.get("metodo"), fecha,
        referencia: String(f.get("referencia") || "").trim() || null,
        nota: String(f.get("nota") || "").trim() || null,
        comprobante,
        ...(cuentasListas() ? { cuenta_id: f.get("cuenta_id") ? Number(f.get("cuenta_id")) : null } : {})
      }]);
      if (error) { alert("No se pudo guardar el pago: " + error.message); return; }
      document.getElementById("pagoModal").classList.add("hidden");
      await despuesDeCambio(o.id);
    } finally {
      btn.disabled = false; btn.textContent = "Guardar pago";
    }
  }

  // Un pago puede cambiar el estado del pedido (y el stock): recargar todo
  async function despuesDeCambio(pedidoId) {
    await cargar();
    if (window.CuentasAdmin) window.CuentasAdmin.cargar();
    if (typeof fetchOrders === "function") await fetchOrders();
    if (window.StockAdmin) window.StockAdmin.cargar();
    const detalle = document.getElementById("orderDetailModal");
    if (pedidoId && detalle && !detalle.classList.contains("hidden") && window.PedidosAdmin) window.PedidosAdmin.abrirDetalle(pedidoId);
  }

  async function verComprobante(ruta) {
    const { data, error } = await sb.storage.from("comprobantes").createSignedUrl(ruta, 300);
    if (error) { alert("No se pudo abrir el comprobante: " + error.message); return; }
    window.open(data.signedUrl, "_blank", "noopener");
  }

  async function borrarPago(id) {
    const p = pagos.find(x => String(x.id) === String(id));
    if (!p || !confirm(`¿Eliminar el pago de ${dinero(p.monto)} del pedido #${corto(p.pedido_id)}?`)) return;
    const { error } = await sb.from("pagos").delete().eq("id", p.id);
    if (error) { alert("No se pudo eliminar: " + error.message); return; }
    if (p.comprobante) await sb.storage.from("comprobantes").remove([p.comprobante]);
    await despuesDeCambio(p.pedido_id);
  }

  // ---------- dentro del detalle del pedido ----------
  function htmlDetalle(o) {
    if (!listo) return "";
    const ps = porPedido[o.id] || [];
    const saldo = saldoDe(o);
    return `
      <div class="border border-[#e9bfdf] rounded-xl p-3 space-y-2">
        <div class="flex items-center justify-between">
          <span class="font-semibold text-stone-700">Pagos</span>
          <span class="text-[11px]">Pagado <b class="text-emerald-700">${dinero(pagadoDe(o))}</b> · Saldo <b class="${saldo > 0.009 ? "text-amber-700" : "text-stone-500"}">${dinero(Math.max(0, saldo))}</b></span>
        </div>
        ${ps.map(p => `
          <div class="flex items-center gap-2 text-[11px]">
            <span class="text-stone-400 w-20">${corta(p.fecha)}</span>
            <span class="flex-1 truncate">${esc(p.metodo)}${p.referencia ? " · " + esc(p.referencia) : ""}</span>
            ${p.comprobante ? `<button type="button" data-ver-comprobante="${esc(p.comprobante)}" class="text-pink-700 font-bold hover:underline">ver</button>` : ""}
            <b class="${p.monto < 0 ? "text-red-600" : "text-emerald-700"}">${dinero(p.monto)}</b>
          </div>`).join("")}
        ${saldo > 0.009 && o.estado_pedido !== "cancelado" ? `<button type="button" data-registrar-pago="${esc(o.id)}" class="w-full py-1.5 bg-pink-50 hover:bg-pink-100 text-pink-700 rounded-lg font-bold">+ Registrar pago</button>` : ""}
      </div>`;
  }

  // Clics que sirven en cualquier parte (tabla, detalle del pedido)
  function clicGlobal(e) {
    const r = e.target.closest("[data-registrar-pago]");
    if (r) { e.preventDefault(); abrirPago(r.dataset.registrarPago); return; }
    const c = e.target.closest("[data-ver-comprobante]");
    if (c) { e.preventDefault(); verComprobante(c.dataset.verComprobante); return; }
  }

  function setup() {
    document.addEventListener("click", clicGlobal);
    document.getElementById("cobrosVistas").addEventListener("click", (e) => {
      const b = e.target.closest("[data-cobros-vista]");
      if (b) { vista = b.dataset.cobrosVista; render(); }
    });
    document.getElementById("cobrosBuscar").addEventListener("input", (e) => { filtro.texto = e.target.value; render(); });
    document.getElementById("cobrosDesde").addEventListener("change", (e) => { filtro.desde = e.target.value; render(); });
    document.getElementById("cobrosHasta").addEventListener("change", (e) => { filtro.hasta = e.target.value; render(); });
    document.getElementById("cobrosRefrescarBtn").addEventListener("click", cargar);
    document.getElementById("cobrosContenido").addEventListener("click", (e) => {
      const v = e.target.closest("[data-cobro-ver-pedido]");
      if (v && window.PedidosAdmin) { window.PedidosAdmin.abrirDetalle(v.dataset.cobroVerPedido); return; }
      const d = e.target.closest("[data-borrar-pago]");
      if (d) borrarPago(d.dataset.borrarPago);
    });
    const modal = document.getElementById("pagoModal");
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.classList.add("hidden"); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") modal.classList.add("hidden"); });
    const hoy = new Date();
    filtro.desde = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    document.getElementById("cobrosDesde").value = filtro.desde;
    cargar();
  }

  window.CobrosAdmin = {
    setup, cargar, render, htmlDetalle, abrirPago,
    pagadoDe, saldoDe, porDevolverDe, estaListo: () => listo, getPagos: () => pagos
  };
})();
