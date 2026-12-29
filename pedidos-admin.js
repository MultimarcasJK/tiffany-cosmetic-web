// =====================================================================
// PANEL DE GESTIÓN TIFFANY · FASE 1: PEDIDOS
// Estados, filtros, detalle, notas internas y pedidos manuales.
// Usa las variables globales de admin.html: sb (Supabase), orders, products.
// =====================================================================
(function () {
  // Los pedidos pueden tener código numérico o uuid: se muestra corto
  const corto = (id) => { const s = String(id ?? ""); return /^\d+$/.test(s) ? s : s.slice(0, 8); };
  const ESTADOS = [
    { id: "pendiente",  nombre: "Pendiente",  clase: "bg-amber-100 text-amber-800 border-amber-200" },
    { id: "confirmado", nombre: "Confirmado", clase: "bg-sky-100 text-sky-800 border-sky-200" },
    { id: "pagado",     nombre: "Pagado",     clase: "bg-emerald-100 text-emerald-800 border-emerald-200" },
    { id: "enviado",    nombre: "Enviado",    clase: "bg-violet-100 text-violet-800 border-violet-200" },
    { id: "entregado",  nombre: "Entregado",  clase: "bg-stone-200 text-stone-800 border-stone-300" },
    { id: "cancelado",  nombre: "Cancelado",  clase: "bg-red-100 text-red-700 border-red-200" }
  ];
  const ORIGENES = { web: "Tienda web", whatsapp: "WhatsApp", local: "Local", instagram: "Instagram", tiktok: "TikTok", otro: "Otro" };

  const filtro = { estado: "activos", texto: "", desde: "", hasta: "" };

  // ---------- utilidades ----------
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => "$" + (parseFloat(n) || 0).toFixed(2);
  const estadoDe = (o) => ESTADOS.find(e => e.id === (o.estado_pedido || "pendiente")) || ESTADOS[0];
  const fechaDe = (o) => new Date(o.fecha_pedido || o.created_at || Date.now());
  const fechaCorta = (d) => d.toLocaleString("es-EC", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  const diaLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  function telefonoDe(o) {
    return o.telefono_cliente || (o.detalle_productos && !Array.isArray(o.detalle_productos) ? o.detalle_productos.telefono : "") || "";
  }
  function itemsDe(o) {
    const d = o.detalle_productos;
    if (Array.isArray(d)) return d;
    if (d && typeof d === "object" && Array.isArray(d.items)) return d.items;
    return [];
  }
  // Envío del pedido: { valor (null = por confirmar), destino, estimado } o null
  const envioDe = (o) => { const d = o.detalle_productos; return d && !Array.isArray(d) && d.envio && typeof d.envio === "object" ? d.envio : null; };
  const esRetiro = (o) => !!(envioDe(o) || {}).retiro; // lo recoge en el local
  const costoEnvio = (o) => Math.max(0, parseFloat((envioDe(o) || {}).valor) || 0);
  const envioPorConfirmar = (o) => { const e = envioDe(o); return !!e && (e.valor === null || e.valor === undefined); };
  function linkWhatsApp(tel) {
    const limpio = String(tel || "").replace(/[^0-9]/g, "");
    if (!limpio) return "";
    return "https://wa.me/" + (limpio.startsWith("0") ? "593" + limpio.substring(1) : limpio);
  }
  function badgeEstado(o) {
    const e = estadoDe(o);
    return `<span class="px-2 py-0.5 rounded-full border text-[10px] font-bold ${e.clase}">${e.nombre}</span>`;
  }

  // ---------- filtros ----------
  function pedidosFiltrados() {
    const t = filtro.texto.trim().toLowerCase();
    return orders.filter(o => {
      const est = o.estado_pedido || "pendiente";
      if (filtro.estado === "activos" && (est === "entregado" || est === "cancelado")) return false;
      if (filtro.estado !== "activos" && filtro.estado !== "todos" && est !== filtro.estado) return false;
      const dia = diaLocal(fechaDe(o));
      if (filtro.desde && dia < filtro.desde) return false;
      if (filtro.hasta && dia > filtro.hasta) return false;
      if (t) {
        const texto = [o.id, o.nombre_cliente, telefonoDe(o), o.ciudad_cliente, o.direccion_cliente, esRetiro(o) ? "Retiro en el local" : "", o.metodo_pago,
          itemsDe(o).map(i => i.titulo + " " + (i.variante || "")).join(" ")].join(" ");
        if (!window.coincideBusqueda(texto, t)) return false;
      }
      return true;
    });
  }

  function renderChips() {
    const cont = document.getElementById("orderStatusChips");
    if (!cont) return;
    const cuenta = (id) => orders.filter(o => (o.estado_pedido || "pendiente") === id).length;
    const activos = orders.filter(o => !["entregado", "cancelado"].includes(o.estado_pedido || "pendiente")).length;
    const chip = (id, nombre, n, clase) => {
      const activo = filtro.estado === id;
      return `<button type="button" data-filtro-estado="${id}" class="px-3 py-1.5 rounded-full border font-semibold transition-all ${activo ? "ring-2 ring-pink-500 " : ""}${clase}">${nombre} <span class="opacity-70">${n}</span></button>`;
    };
    cont.innerHTML =
      chip("activos", "Por atender", activos, "bg-white text-stone-800 border-[#e9bfdf]") +
      ESTADOS.map(e => chip(e.id, e.nombre, cuenta(e.id), e.clase)).join("") +
      chip("todos", "Todos", orders.length, "bg-white text-stone-600 border-stone-200");
    const badge = document.getElementById("ordersCountBadge");
    if (badge) {
      const pendientes = cuenta("pendiente");
      badge.textContent = pendientes;
      badge.className = pendientes > 0
        ? "ml-auto bg-amber-400 text-[#430b1b] text-[10px] px-1.5 rounded-full font-bold"
        : "ml-auto bg-white/20 text-[10px] px-1.5 rounded-full";
      badge.title = "Pedidos pendientes";
    }
  }

  // ---------- tabla ----------
  function render() {
    renderChips();
    const tbody = document.getElementById("ordersTableBody");
    if (!tbody) return;
    const lista = pedidosFiltrados();

    const resumen = document.getElementById("orderSummary");
    if (resumen) {
      const total = lista.filter(o => o.estado_pedido !== "cancelado").reduce((s, o) => s + (parseFloat(o.total_pagar) || 0), 0);
      resumen.innerHTML = `Mostrando <b>${lista.length}</b> pedido(s) · Total (sin cancelados): <b>${dinero(total)}</b>`;
    }

    if (lista.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="py-8 text-center text-stone-400">${orders.length ? "Ningún pedido coincide con el filtro." : "No hay pedidos registrados aún."}</td></tr>`;
      return;
    }

    tbody.innerHTML = lista.map(o => {
      const tel = telefonoDe(o);
      const wa = linkWhatsApp(tel);
      const resumenItems = itemsDe(o).map(i => `${i.cantidad}x ${i.titulo}${i.variante ? " (" + i.variante + ")" : ""}`).join(", ");
      const origen = o.origen && o.origen !== "web" ? `<span class="ml-1 text-[9px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">${esc(ORIGENES[o.origen] || o.origen)}</span>` : "";
      const opciones = opcionesEstado(o);
      const bloqueado = !puedeP("estado") || (!admin() && o.estado_pedido === "cancelado");
      return `
        <tr class="hover:bg-stone-50/80 transition-colors ${o.estado_pedido === "cancelado" && !porDevolver(o) ? "opacity-50" : ""}">
          <td class="py-2.5 px-4 font-mono text-stone-500">#${esc(corto(o.id))}</td>
          <td class="py-2.5 px-4 whitespace-nowrap text-stone-500 text-[11px]">${esc(fechaCorta(fechaDe(o)))}</td>
          <td class="py-2.5 px-4 font-bold text-stone-900">
            <div>${esc(o.nombre_cliente || "Cliente")}${origen}</div>
            ${wa ? `<a href="${wa}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold hover:underline mt-0.5"><i data-lucide="message-circle" class="w-3 h-3"></i> ${esc(tel)}</a>` : ""}
          </td>
          <td class="py-2.5 px-4 text-stone-600">${esRetiro(o) ? `<span class="font-semibold text-violet-700 whitespace-nowrap">🏬 Retira en el local</span>` : esc(o.ciudad_cliente || "")}</td>
          <td class="py-2.5 px-4 max-w-xs truncate text-stone-700" title="${esc(resumenItems)}">${esc(resumenItems) || "-"}</td>
          <td class="py-2.5 px-4 text-right font-bold text-stone-900">${dinero(o.total_pagar)}${envioPorConfirmar(o) ? `<div class="text-[10px] font-semibold text-amber-700 whitespace-nowrap">+ envío por confirmar</div>` : costoEnvio(o) ? `<div class="text-[10px] font-normal text-stone-500 whitespace-nowrap">con envío ${dinero(costoEnvio(o))}</div>` : ""}</td>
          <td class="py-2.5 px-4">
            <select data-cambiar-estado="${esc(o.id)}" ${bloqueado ? "disabled" : ""} class="border rounded-lg px-1.5 py-1 text-[11px] font-bold ${estadoDe(o).clase}">${opciones}</select>
            ${porDevolver(o) ? `<div class="mt-1 text-[10px] font-bold text-amber-800 whitespace-nowrap">⚠️ Dinero por devolver ${dinero(porDevolver(o))}</div>` : ""}
          </td>
          <td class="py-2.5 px-4 text-right">
            <button type="button" data-ver-pedido="${esc(o.id)}" class="px-2 py-1 bg-stone-100 hover:bg-stone-200 rounded-lg font-bold text-stone-700">Ver</button>
          </td>
        </tr>`;
    }).join("");

    if (window.lucide) window.lucide.createIcons();
  }

  // Permisos (fase 10): el admin puede todo; la empleada no cancela, lo solicita
  const admin = () => !window.esAdministrador || window.esAdministrador();
  const puedeP = (a) => !window.puedeHacer || window.puedeHacer("pedidos", a);
  function opcionesEstado(o) {
    const actual = o.estado_pedido || "pendiente";
    return ESTADOS.filter(e => admin() || e.id !== "cancelado" || actual === "cancelado")
      .map(e => `<option value="${e.id}" ${e.id === actual ? "selected" : ""}>${e.nombre}</option>`).join("")
      + (!admin() && actual !== "cancelado" ? `<option value="__solicitar">Solicitar cancelación…</option>` : "");
  }
  async function solicitarCancelacion(o) {
    const motivo = prompt(`¿Por qué se cancela el pedido #${corto(o.id)} de ${o.nombre_cliente || "cliente"}?\n\nLe llega al administrador para aprobar.`, "");
    if (motivo === null) return;
    if (!motivo.trim()) { alert("Escribe el motivo."); return; }
    if (window.UsuariosAdmin && await window.UsuariosAdmin.solicitar("cancelar_pedido", { pedido_id: o.id, motivo: motivo.trim() })) {
      alert("Listo. El administrador recibió tu solicitud para cancelar este pedido.");
    }
  }

  // Cuando cambian los pedidos, también se actualizan el Panel y Clientes
  function renderTodo() {
    render();
    if (window.SistemaPanel) window.SistemaPanel.render();
    if (window.ClientesAdmin) window.ClientesAdmin.render();
    if (window.CobrosAdmin) window.CobrosAdmin.render();
  }

  // El stock cambia en Supabase al confirmar o cancelar un pedido
  function refrescarStock() {
    if (window.StockAdmin) window.StockAdmin.cargar();
    if (typeof fetchProducts === "function") fetchProducts();
  }

  // Si un pedido queda Pagado/Enviado/Entregado y no tiene pago registrado,
  // se registra el saldo como cobrado (para que no salga en "Por cobrar").
  async function registrarSaldoComoPagado(o, metodo = o.metodo_pago || "Efectivo") {
    const C = window.CobrosAdmin;
    if (!C || !C.estaListo() || !["pagado", "enviado", "entregado"].includes(o.estado_pedido)) return;
    const saldo = C.saldoDe(o);
    if (saldo <= 0.009) return;
    const fila = { pedido_id: o.id, monto: saldo, metodo, nota: "Registrado al marcar el pedido como " + o.estado_pedido };
    const K = window.CuentasAdmin;
    if (K && K.estaListo()) fila.cuenta_id = K.sugerir(metodo);
    const { error } = await sb.from("pagos").insert([fila]);
    if (error) alert("El pedido cambió de estado, pero no se pudo registrar el pago: " + error.message + "\n\nRegístralo desde Ver → Registrar pago.");
    await C.cargar();
    if (K) K.cargar();
  }

  // Ventana para elegir cómo pagó el cliente. Devuelve { metodo }, { debe: true }
  // o null si se cerró sin elegir.
  const FORMAS_PAGO = [
    ["Efectivo", "💵 Efectivo"],
    ["Transferencia Banco Pichincha", "🏦 Transferencia Banco Pichincha"],
    ["DeUna", "📱 DeUna"],
    ["Transferencia Banco Guayaquil", "🏦 Transferencia Banco Guayaquil"]
  ];
  function preguntarCobro(o, saldo, nuevo) {
    return new Promise((resolve) => {
      const estado = (ESTADOS.find(e => e.id === nuevo) || {}).nombre || nuevo;
      const formas = [...FORMAS_PAGO];
      // Si el pedido trae otra forma (Produbanco, Pacífico…), también se puede elegir
      const delPedido = o.metodo_pago || "";
      if (delPedido && !/efectivo|pichincha|deuna|guayaquil|contra/i.test(delPedido)) formas.push([delPedido, "🏦 " + delPedido]);
      const capa = document.createElement("div");
      capa.id = "cobroRapidoModal";
      capa.className = "fixed inset-0 overflow-y-auto bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4";
      capa.style.zIndex = "70";
      capa.innerHTML = `
        <div role="dialog" aria-modal="true" aria-labelledby="cobroRapidoTitulo" class="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-3 text-sm">
          <div>
            <h3 id="cobroRapidoTitulo" class="text-base font-bold text-stone-900">¿Cómo pagó ${esc(o.nombre_cliente || "el cliente")}?</h3>
            <p class="text-xs text-stone-500 mt-1">Pedido #${esc(corto(o.id))} · por cobrar <b class="text-stone-900">${dinero(saldo)}</b> · pasa a <b class="text-stone-900">${esc(estado)}</b></p>
            ${delPedido ? `<p class="text-xs text-stone-500">Al pedir eligió: ${esc(delPedido)}</p>` : ""}
          </div>
          <div class="space-y-2">
            ${formas.map(([valor, texto]) => `<button type="button" data-cobro-metodo="${esc(valor)}" class="w-full text-left px-4 py-3 rounded-xl border border-[#e9bfdf] bg-[#fdf3f8] hover:bg-pink-100 font-bold text-stone-900">${esc(texto)}</button>`).join("")}
            <button type="button" data-cobro-debe class="w-full text-left px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 font-bold text-amber-900">⏳ Todavía no paga (queda debiendo)</button>
          </div>
          <button type="button" data-cobro-volver class="w-full py-2 text-stone-500 hover:text-stone-900 font-semibold">Volver sin cambiar nada</button>
        </div>`;
      const cerrar = (r) => { document.removeEventListener("keydown", tecla, true); capa.remove(); resolve(r); };
      const tecla = (e) => { if (e.key === "Escape") { e.stopPropagation(); cerrar(null); } };
      capa.addEventListener("click", (e) => {
        const m = e.target.closest("[data-cobro-metodo]");
        if (m) return cerrar({ metodo: m.dataset.cobroMetodo });
        if (e.target.closest("[data-cobro-debe]")) return cerrar({ debe: true });
        if (e.target === capa || e.target.closest("[data-cobro-volver]")) cerrar(null);
      });
      document.addEventListener("keydown", tecla, true);
      document.body.appendChild(capa);
      capa.querySelector("[data-cobro-metodo]").focus();
    });
  }

  // ---------- cancelar un pedido que tiene pagos ----------
  const porDevolver = (o) => { const C = window.CobrosAdmin; return C && C.estaListo() ? C.porDevolverDe(o) : 0; };

  // Pregunta qué pasó con el dinero. Devuelve null si se cerró sin elegir, o
  // { accion: "nada" | "borrar" | "devolver" | "pendiente", pagos, cuenta }.
  // Sin pagos registrados solo pide confirmar.
  async function preguntarCancelacion(o) {
    const C = window.CobrosAdmin, K = window.CuentasAdmin;
    if (C) await C.cargar(); // por si el pago se anotó en otro equipo
    const yaCancelado = o.estado_pedido === "cancelado";
    const pagosPedido = C && C.estaListo() ? C.getPagos().filter(p => String(p.pedido_id) === String(o.id)) : [];
    const neto = Math.round(pagosPedido.reduce((s, p) => s + (parseFloat(p.monto) || 0), 0) * 100) / 100;
    if (neto <= 0.009) {
      if (yaCancelado) return { accion: "nada" };
      const aviso = C && !C.estaListo() ? "\n\nNo se pudieron leer los pagos: revisa después en Cobros si este pedido tiene dinero registrado." : "";
      return confirm(`¿Cancelar el pedido #${corto(o.id)} de ${o.nombre_cliente || "cliente"}?\n\nEl stock vuelve solo.${aviso}`) ? { accion: "nada" } : null;
    }
    const conCuentas = !!(K && K.estaListo());
    const cuentaDe = (p) => (conCuentas && p.cuenta_id != null && K.nombreDe(p.cuenta_id)) || "sin cuenta";
    return new Promise((resolve) => {
      const capa = document.createElement("div");
      capa.id = "cancelarDineroModal";
      capa.className = "fixed inset-0 overflow-y-auto bg-stone-900/60 backdrop-blur-sm flex items-start sm:items-center justify-center p-4";
      capa.style.zIndex = "70";
      const opcion = (accion, titulo, detalle, clase) => `
        <button type="button" data-dinero="${accion}" class="w-full text-left px-4 py-3 rounded-xl border ${clase}">
          <span class="block font-bold">${titulo}</span><span class="block text-xs opacity-80 mt-0.5">${detalle}</span></button>`;
      capa.innerHTML = `
        <div role="dialog" aria-modal="true" aria-labelledby="cancelarDineroTitulo" class="bg-white rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-3 text-sm">
          <div>
            <h3 id="cancelarDineroTitulo" class="text-base font-bold text-stone-900">¿Qué pasó con los ${dinero(neto)}?</h3>
            <p class="text-xs text-stone-500 mt-1">${yaCancelado ? "El pedido" : "Vas a cancelar el pedido"} #${esc(corto(o.id))} de <b class="text-stone-900">${esc(o.nombre_cliente || "cliente")}</b>${yaCancelado ? " está cancelado y" : ", que"} tiene este dinero registrado:</p>
          </div>
          <div class="bg-stone-50 rounded-xl p-3 space-y-1 text-xs">
            ${pagosPedido.map(p => `<div class="flex justify-between gap-2"><span class="text-stone-600">${esc(new Date(p.fecha).toLocaleDateString("es-EC", { day: "numeric", month: "short" }))} · ${esc(p.metodo)} · ${esc(cuentaDe(p))}</span><b class="${p.monto < 0 ? "text-red-600" : "text-emerald-700"}">${dinero(p.monto)}</b></div>`).join("")}
          </div>
          <div class="space-y-2">
            ${opcion("borrar", "❌ Nunca entró, fue un error", pagosPedido.length > 1 ? `Borra los ${pagosPedido.length} registros de arriba y la cuenta se corrige.` : "Borra ese cobro y la cuenta se corrige.", "border-red-200 bg-red-50 hover:bg-red-100 text-red-900")}
            <div class="space-y-1.5">
              ${opcion("devolver", "↩️ Se lo devolví al cliente", `Deja el cobro y anota hoy la devolución de ${dinero(neto)}.`, "border-[#e9bfdf] bg-[#fdf3f8] hover:bg-pink-100 text-stone-900")}
              ${conCuentas ? `<label class="flex items-center gap-2 text-xs text-stone-600 pl-4">Salió de <select data-dinero-cuenta class="flex-1 min-w-0 border border-stone-200 rounded-lg p-1.5">${K.opcionesHtml(null, "la misma cuenta donde entró")}</select></label>` : ""}
            </div>
            ${opcion("pendiente", "⏳ Todavía lo tengo", "No toca la cuenta. El pedido queda con el aviso “Dinero por devolver”.", "border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900")}
          </div>
          <button type="button" data-dinero-volver class="w-full py-2 text-stone-500 hover:text-stone-900 font-semibold">Volver sin cambiar nada</button>
        </div>`;
      const cerrar = (r) => { document.removeEventListener("keydown", tecla, true); capa.remove(); resolve(r); };
      const tecla = (e) => { if (e.key === "Escape") { e.stopPropagation(); cerrar(null); } };
      capa.addEventListener("click", (e) => {
        const b = e.target.closest("[data-dinero]");
        if (b) {
          const sel = capa.querySelector("[data-dinero-cuenta]");
          return cerrar({ accion: b.dataset.dinero, pagos: pagosPedido, cuenta: sel && sel.value ? Number(sel.value) : null });
        }
        if (e.target === capa || e.target.closest("[data-dinero-volver]")) cerrar(null);
      });
      document.addEventListener("keydown", tecla, true);
      document.body.appendChild(capa);
      capa.querySelector("[data-dinero-volver]").focus();
    });
  }

  // Corrige los pagos según lo elegido. Se llama con el pedido ya cancelado:
  // si algo falla, el pedido queda con el aviso "Dinero por devolver".
  async function aplicarDinero(o, r) {
    const C = window.CobrosAdmin, K = window.CuentasAdmin;
    if (!r || !["borrar", "devolver"].includes(r.accion)) return;
    let error = null;
    if (r.accion === "borrar") {
      const res = await sb.from("pagos").delete().in("id", r.pagos.map(p => p.id)).select("id");
      error = res.error || ((res.data || []).length < r.pagos.length ? { message: "no se borraron todos los cobros." } : null);
      const borrados = new Set((res.data || []).map(x => String(x.id)));
      const fotos = r.pagos.filter(p => p.comprobante && borrados.has(String(p.id))).map(p => p.comprobante);
      if (fotos.length) await sb.storage.from("comprobantes").remove(fotos);
    } else {
      // Una devolución por cada cuenta donde entró el dinero, o una sola desde la cuenta elegida
      const conCuentas = !!(K && K.estaListo());
      const grupos = {};
      r.pagos.forEach(p => {
        const cuenta = r.cuenta ?? p.cuenta_id ?? null;
        const g = grupos[cuenta] = grupos[cuenta] || { cuenta, metodo: r.cuenta ? K.nombreDe(r.cuenta) : p.metodo, monto: 0 };
        g.monto += parseFloat(p.monto) || 0;
      });
      const filas = Object.values(grupos).map(g => ({ ...g, monto: Math.round(g.monto * 100) / 100 })).filter(g => g.monto !== 0)
        .map(g => ({ pedido_id: o.id, monto: -g.monto, metodo: g.metodo, nota: "Devolución por pedido cancelado", ...(conCuentas ? { cuenta_id: g.cuenta } : {}) }));
      if (filas.length) error = (await sb.from("pagos").insert(filas)).error;
    }
    if (error) alert("El pedido está cancelado, pero no se pudo corregir el dinero: " + error.message + "\n\nEl pedido queda con el aviso \"Dinero por devolver\" para que lo intentes otra vez.");
    await C.cargar();
    if (K) await K.cargar();
  }

  // Desde el aviso de un pedido ya cancelado
  async function resolverDinero(o) {
    const r = await preguntarCancelacion(o);
    if (!r) return;
    await aplicarDinero(o, r);
    renderTodo();
    abrirDetalle(o.id);
  }

  // ---------- acciones ----------
  async function cambiarEstado(id, nuevo, selectEl) {
    const o = orders.find(x => String(x.id) === String(id));
    if (!o || !sb) return;
    const anterior = o.estado_pedido || "pendiente";
    if (nuevo === "__solicitar" || (nuevo === "cancelado" && !admin())) {
      if (selectEl) selectEl.value = anterior;
      return solicitarCancelacion(o);
    }
    if (nuevo === "cancelado" && anterior === "cancelado") return;
    let dineroCancelado = null; // qué pasó con lo que ya había pagado
    if (nuevo === "cancelado") {
      dineroCancelado = await preguntarCancelacion(o);
      if (!dineroCancelado) {
        if (selectEl) selectEl.value = anterior;
        return;
      }
    }
    if (["pagado", "enviado"].includes(nuevo) && envioPorConfirmar(o) &&
        !confirm("Este pedido tiene el envío por confirmar y todavía no está sumado al total.\n\n¿Seguir sin agregarlo?")) {
      if (selectEl) selectEl.value = anterior;
      return;
    }
    const C = window.CobrosAdmin;
    const saldo = C && C.estaListo() ? C.saldoDe(o) : 0;
    let cobro = null; // { metodo } si ya pagó, { debe: true } si queda debiendo
    if (["pagado", "enviado", "entregado"].includes(nuevo) && saldo > 0.009) {
      cobro = await preguntarCobro(o, saldo, nuevo);
      if (!cobro) { // cerró la ventana: no se cambia nada
        if (selectEl) selectEl.value = anterior;
        return;
      }
    }
    const { error } = await sb.from("pedidos").update({ estado_pedido: nuevo }).eq("id", o.id);
    if (error) {
      alert("No se pudo cambiar el estado: " + error.message + "\n\nSi es la primera vez, corre fase1_pedidos.sql en Supabase.");
      if (selectEl) selectEl.value = anterior;
      return;
    }
    o.estado_pedido = nuevo;
    if (cobro && cobro.metodo) await registrarSaldoComoPagado(o, cobro.metodo);
    if (dineroCancelado) await aplicarDinero(o, dineroCancelado);
    renderTodo();
    refrescarStock();
    if (!document.getElementById("orderDetailModal").classList.contains("hidden")) abrirDetalle(o.id);
  }

  // ---------- envío del pedido ----------
  function htmlEnvio(o) {
    if (o.estado_pedido === "cancelado") return "";
    const e = envioDe(o), porConfirmar = envioPorConfirmar(o), retiro = esRetiro(o), tiene = !!e && !porConfirmar && !retiro;
    const E = window.EnvioTiffany;
    const unidades = itemsDe(o).reduce((s, i) => s + (parseInt(i.cantidad) || 0), 0);
    const sug = E.calcular({ provincia: E.adivinar(o.ciudad_cliente), ciudad: o.ciudad_cliente, unidades });
    const sugerido = retiro ? null : sug.valor ?? sug.desde ?? null;
    const texto = retiro ? "El cliente retira en el local, no paga envío. Si cambia de idea, agrégalo aquí."
      : porConfirmar ? `<b class="text-amber-800">Por confirmar</b>: el cliente espera que le digas cuánto es.`
      : tiene ? `El cliente paga <b>${dinero(e.valor)}</b>${e.estimado ? " (aproximado que vio en la tienda)" : ""}.`
      : "Este pedido no tiene envío.";
    return `
      <div class="rounded-xl border p-3 space-y-2 ${porConfirmar ? "bg-amber-50 border-amber-200" : "bg-white border-stone-200"}">
        <div>🚚 <b>Envío</b> · ${texto}</div>
        ${puedeP("estado") ? `
        <div class="flex flex-wrap items-center gap-2">
          <label class="flex items-center gap-1 font-bold">$ <input id="odEnvio" type="number" min="0" step="0.01" aria-label="Valor del envío" value="${tiene ? (parseFloat(e.valor) || 0).toFixed(2) : sugerido === null ? "" : sugerido.toFixed(2)}" class="w-24 border border-stone-200 rounded-lg p-1.5 text-right"></label>
          <button type="button" id="odEnvioGuardar" class="px-3 py-1.5 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">${tiene ? "Cambiar envío" : "Agregar envío"}</button>
          ${e && !retiro ? `<button type="button" id="odEnvioQuitar" class="px-2 py-1.5 text-stone-500 hover:text-red-600 font-semibold">Quitar</button>` : ""}
          <a href="${window.EnviosAdmin.COTIZADOR}" target="_blank" rel="noopener" class="text-pink-700 font-semibold hover:underline">Cotizar en Servientrega ↗</a>
        </div>
        <p class="text-[11px] text-stone-400">Se suma a lo que debe el cliente. Lo que te cobre Servientrega anótalo en Gastos, categoría Envíos.</p>` : ""}
      </div>`;
  }

  // valor = número, o null para quitar el envío
  async function guardarEnvio(o, valor) {
    // Se lee el pedido recién de Supabase para no pisar un cambio hecho en otro equipo
    const { data: act, error: e1 } = await sb.from("pedidos").select("total_pagar, detalle_productos").eq("id", o.id).single();
    if (e1) { alert("No se pudo leer el pedido: " + e1.message); return; }
    const d = act.detalle_productos;
    const detalle = Array.isArray(d) ? { items: d } : { ...(d || {}) };
    const productos = (parseFloat(act.total_pagar) || 0) - costoEnvio(act);
    delete detalle.envio;
    if (valor !== null) detalle.envio = { valor, estimado: false };
    const cambios = { total_pagar: Math.round((productos + (valor || 0)) * 100) / 100, detalle_productos: detalle };
    const { data, error } = await sb.from("pedidos").update(cambios).eq("id", o.id).select("id");
    if (error || !data || !data.length) { alert("No se pudo guardar el envío" + (error ? ": " + error.message : ". Revisa que tengas permiso para editar pedidos.")); return; }
    Object.assign(o, cambios);
    renderTodo();
    abrirDetalle(o.id);
  }

  function abrirDetalle(id) {
    const o = orders.find(x => String(x.id) === String(id));
    if (!o) return;
    const tel = telefonoDe(o);
    const wa = linkWhatsApp(tel);
    const items = itemsDe(o);
    document.getElementById("odTitle").innerHTML = `Pedido #${esc(corto(o.id))} ${badgeEstado(o)}`;

    const filas = items.map(i => `
      <tr>
        <td class="py-1.5 pr-2">${esc(i.titulo)}${i.variante ? `<div class="text-[10px] text-stone-500">${esc(i.variante)}</div>` : ""}${i.tarifa ? `<div class="text-[10px] text-pink-700">${esc(i.tarifa)}</div>` : ""}</td>
        <td class="py-1.5 px-2 text-center">${esc(i.cantidad)}</td>
        <td class="py-1.5 px-2 text-right">${dinero(i.precio_unitario)}</td>
        <td class="py-1.5 pl-2 text-right font-bold">${dinero(i.subtotal ?? (i.precio_unitario * i.cantidad))}</td>
      </tr>`).join("");

    const botonesEstado = !puedeP("estado") ? `<span class="text-stone-500">Solo puedes ver este pedido.</span>` : ESTADOS.filter(e => admin() || e.id !== "cancelado").map(e => `
      <button type="button" data-estado-detalle="${e.id}" class="px-2.5 py-1 rounded-full border font-bold ${e.clase} ${e.id === (o.estado_pedido || "pendiente") ? "ring-2 ring-pink-500" : "opacity-70 hover:opacity-100"}">${e.nombre}</button>`).join("") + (!admin() && o.estado_pedido !== "cancelado" ? `
      <button type="button" data-solicitar-cancelar class="px-2.5 py-1 rounded-full border border-red-200 text-red-700 font-bold hover:bg-red-50">Solicitar cancelación</button>` : "");

    document.getElementById("odBody").innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="bg-[#fdf3f8] rounded-xl p-3 space-y-1">
          <div class="font-bold text-stone-900 text-sm">${esc(o.nombre_cliente || "Cliente")}</div>
          ${tel ? `<div>📱 ${esc(tel)}</div>` : ""}
          <div>${esRetiro(o) ? "🏬 <b>Retira en el local</b>" : "📍 " + esc(o.ciudad_cliente || "-")}</div>
          <div class="text-stone-500">${esc(o.direccion_cliente || "")}</div>
        </div>
        <div class="bg-stone-50 rounded-xl p-3 space-y-1">
          <div>🗓️ ${esc(fechaDe(o).toLocaleString("es-EC"))}</div>
          <div>💳 ${esc(o.metodo_pago || "-")}</div>
          <div>🛒 Origen: ${esc(ORIGENES[o.origen || "web"] || o.origen)}</div>
          ${o.fecha_actualizacion ? `<div class="text-stone-400 text-[10px]">Última edición: ${esc(new Date(o.fecha_actualizacion).toLocaleString("es-EC"))}</div>` : ""}
        </div>
      </div>

      <div>
        <div class="font-semibold text-stone-700 mb-1.5">Cambiar estado</div>
        <div class="flex flex-wrap gap-1.5">${botonesEstado}</div>
      </div>

      <table class="w-full text-left">
        <thead class="text-[10px] uppercase text-stone-500 border-b border-stone-100">
          <tr><th class="py-1.5 pr-2">Producto</th><th class="py-1.5 px-2 text-center">Cant.</th><th class="py-1.5 px-2 text-right">Precio</th><th class="py-1.5 pl-2 text-right">Subtotal</th></tr>
        </thead>
        <tbody class="divide-y divide-stone-100">${filas || `<tr><td colspan="4" class="py-3 text-stone-400">Sin productos registrados.</td></tr>`}</tbody>
        <tfoot>${envioDe(o) && !esRetiro(o) ? `<tr><td colspan="3" class="pt-2 text-right text-stone-600">Envío</td><td class="pt-2 pl-2 text-right">${envioPorConfirmar(o) ? "por confirmar" : dinero(costoEnvio(o))}</td></tr>` : ""}<tr><td colspan="3" class="pt-2 text-right font-bold">TOTAL</td><td class="pt-2 pl-2 text-right font-bold text-sm">${dinero(o.total_pagar)}</td></tr></tfoot>
      </table>

      ${htmlEnvio(o)}

      ${porDevolver(o) ? `
      <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2 text-amber-900">
        <span>⚠️ <b>Dinero por devolver: ${dinero(porDevolver(o))}</b><br>Este pedido está cancelado y su pago sigue en la cuenta.</span>
        ${admin() ? `<button type="button" id="odResolverDinero" class="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold">Resolver</button>` : ""}
      </div>` : ""}

      ${window.CobrosAdmin ? window.CobrosAdmin.htmlDetalle(o) : ""}

      <label class="block space-y-1">
        <span class="font-semibold text-stone-700">Notas internas (solo tú las ves)</span>
        <textarea id="odNotas" rows="3" class="w-full border border-stone-200 rounded-lg p-2" placeholder="Ej.: pagó la mitad, enviar por Servientrega, guía 123…">${esc(o.notas_internas || "")}</textarea>
      </label>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
        <button type="button" id="odBorrar" class="solo-admin px-3 py-1.5 text-red-600 hover:bg-red-50 rounded-lg font-bold">Eliminar pedido</button>
        <div class="flex gap-2">
          ${wa ? `<a href="${wa}" target="_blank" rel="noopener" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1"><i data-lucide="message-circle" class="w-3.5 h-3.5"></i>WhatsApp</a>` : ""}
          <button type="button" id="odGuardarNotas" class="px-3 py-1.5 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar notas</button>
        </div>
      </div>`;

    const body = document.getElementById("odBody");
    body.querySelectorAll("[data-estado-detalle]").forEach(b => b.addEventListener("click", () => cambiarEstado(o.id, b.dataset.estadoDetalle)));
    const sc = body.querySelector("[data-solicitar-cancelar]");
    if (sc) sc.addEventListener("click", () => solicitarCancelacion(o));
    const btnDinero = document.getElementById("odResolverDinero");
    if (btnDinero) btnDinero.addEventListener("click", () => resolverDinero(o));
    const btnEnvio = document.getElementById("odEnvioGuardar"), btnQuitar = document.getElementById("odEnvioQuitar");
    if (btnEnvio) btnEnvio.addEventListener("click", async () => {
      const v = parseFloat(document.getElementById("odEnvio").value);
      if (!(v >= 0)) { alert("Escribe cuánto paga el cliente por el envío."); return; }
      btnEnvio.disabled = true;
      await guardarEnvio(o, Math.round(v * 100) / 100);
      btnEnvio.disabled = false;
    });
    if (btnQuitar) btnQuitar.addEventListener("click", async () => {
      btnQuitar.disabled = true;
      await guardarEnvio(o, null);
      btnQuitar.disabled = false;
    });
    document.getElementById("odGuardarNotas").addEventListener("click", async (ev) => {
      const notas = document.getElementById("odNotas").value.trim();
      ev.target.disabled = true;
      const { error } = await sb.from("pedidos").update({ notas_internas: notas || null }).eq("id", o.id);
      ev.target.disabled = false;
      if (error) { alert("No se pudieron guardar las notas: " + error.message); return; }
      o.notas_internas = notas || null;
      ev.target.textContent = "✓ Guardado";
      setTimeout(() => { ev.target.textContent = "Guardar notas"; }, 1500);
    });
    document.getElementById("odBorrar").addEventListener("click", async () => {
      if (!confirm(`¿Eliminar para siempre el pedido #${corto(o.id)}? Si solo no se concretó, mejor márcalo como Cancelado.`)) return;
      const { error } = await sb.from("pedidos").delete().eq("id", o.id);
      if (error) { alert("No se pudo eliminar: " + error.message); return; }
      orders = orders.filter(x => x !== o);
      cerrarModal("orderDetailModal");
      renderTodo();
    });

    abrirModal("orderDetailModal");
  }

  // ---------- pedido manual ----------
  const nombreProducto = (p) => p.titulo || p.title || p.nombre || "";
  function preciosDe(p) {
    const u = parseFloat(p.precio_unitario ?? p.price) || 0;
    const m = parseFloat(p.precio_mayor ?? p.mayor_price) || u;
    const d = parseFloat(p.precio_docena ?? p.docena_price) || m;
    return { u, m, d };
  }
  function precioPorCantidad(p, qty) {
    const { u, m, d } = preciosDe(p);
    if (qty >= 12) return { precio: d, tarifa: "Docena y Cajas (12+)" };
    if (qty >= 3) return { precio: m, tarifa: "Al Mayor (3-11)" };
    return { precio: u, tarifa: "Precio Unitario (1-2)" };
  }
  const buscarProducto = (nombre) => products.find(p => nombreProducto(p).toLowerCase() === String(nombre).trim().toLowerCase());

  function agregarLinea() {
    const cont = document.getElementById("noLines");
    const fila = document.createElement("div");
    fila.className = "grid grid-cols-12 gap-2 items-center no-linea";
    fila.innerHTML = `
      <input list="noProductList" placeholder="Producto" class="col-span-6 border border-stone-200 rounded-lg p-2 no-prod">
      <input placeholder="Tono / aroma" class="col-span-2 border border-stone-200 rounded-lg p-2 no-var">
      <input type="number" min="1" value="1" class="col-span-1 border border-stone-200 rounded-lg p-2 text-center no-qty" title="Cantidad">
      <input type="number" min="0" step="0.01" placeholder="Precio" class="col-span-2 border border-stone-200 rounded-lg p-2 text-right no-precio" title="Precio c/u">
      <button type="button" class="col-span-1 text-stone-400 hover:text-red-600 no-quitar" title="Quitar">✕</button>`;
    const prod = fila.querySelector(".no-prod"), qty = fila.querySelector(".no-qty"), precio = fila.querySelector(".no-precio");
    const autoPrecio = () => {
      const p = buscarProducto(prod.value);
      if (p && !precio.dataset.manual) precio.value = precioPorCantidad(p, parseInt(qty.value) || 1).precio.toFixed(2);
      calcularTotal();
    };
    prod.addEventListener("change", () => { delete precio.dataset.manual; autoPrecio(); });
    qty.addEventListener("input", autoPrecio);
    precio.addEventListener("input", () => { precio.dataset.manual = "1"; calcularTotal(); });
    fila.querySelector(".no-quitar").addEventListener("click", () => { fila.remove(); calcularTotal(); });
    cont.appendChild(fila);
  }

  function leerLineas() {
    return [...document.querySelectorAll("#noLines .no-linea")].map(f => {
      const titulo = f.querySelector(".no-prod").value.trim();
      const cantidad = parseInt(f.querySelector(".no-qty").value) || 0;
      const precio = parseFloat(f.querySelector(".no-precio").value) || 0;
      const variante = f.querySelector(".no-var").value.trim();
      const p = buscarProducto(titulo);
      const item = {
        id: p ? p.id : null,
        titulo: p ? nombreProducto(p) : titulo,
        cantidad,
        precio_unitario: precio,
        tarifa: p ? precioPorCantidad(p, cantidad).tarifa : "Manual",
        subtotal: Math.round(precio * cantidad * 100) / 100
      };
      if (variante) item.variante = variante;
      return item;
    }).filter(i => i.titulo && i.cantidad > 0);
  }
  // Vuelto: lo que se le devuelve al cliente si paga con un billete mayor
  function calcularCambio(total) {
    const box = document.getElementById("noCambioBox");
    const paga = parseFloat(document.getElementById("noPaga").value);
    if (!box) return null;
    if (!paga) { box.classList.add("hidden"); return null; }
    const dif = Math.round((paga - total) * 100) / 100;
    box.classList.remove("hidden");
    if (dif >= 0) {
      box.className = "px-3 py-2 rounded-xl border text-sm font-bold bg-emerald-50 border-emerald-300 text-emerald-800";
      box.textContent = "Cambio: " + dinero(dif);
    } else {
      box.className = "px-3 py-2 rounded-xl border text-sm font-bold bg-red-50 border-red-300 text-red-700";
      box.textContent = "Falta: " + dinero(-dif);
    }
    return { paga, cambio: dif };
  }

  const envioNuevo = () => Math.max(0, Math.round((parseFloat(document.getElementById("noEnvio").value) || 0) * 100) / 100);
  function calcularTotal() {
    const total = leerLineas().reduce((s, i) => s + i.subtotal, 0) + envioNuevo();
    document.getElementById("noTotal").textContent = dinero(total);
    calcularCambio(total);
    return total;
  }

  let prefillClienteId = null;
  function abrirNuevoPedido(prefill) {
    const form = document.getElementById("newOrderForm");
    form.reset();
    prefillClienteId = null;
    if (prefill && prefill.nombre !== undefined) {
      document.getElementById("noName").value = prefill.nombre || "";
      document.getElementById("noPhone").value = prefill.telefono || "";
      document.getElementById("noCity").value = prefill.ciudad || "";
      document.getElementById("noAddress").value = prefill.direccion || "";
      prefillClienteId = prefill.cliente_id ?? null;
    }
    document.getElementById("noStatus").innerHTML = ESTADOS.filter(e => e.id !== "cancelado")
      .map(e => `<option value="${e.id}" ${e.id === "confirmado" ? "selected" : ""}>${e.nombre}</option>`).join("");
    document.getElementById("noProductList").innerHTML = products
      .map(p => `<option value="${esc(nombreProducto(p))}">${dinero(preciosDe(p).u)}</option>`).join("");
    document.getElementById("noLines").innerHTML = "";
    agregarLinea();
    calcularTotal();
    abrirModal("newOrderModal");
    setTimeout(() => document.getElementById("noName").focus(), 50);
  }

  async function guardarNuevoPedido(ev) {
    ev.preventDefault();
    const items = leerLineas();
    if (!items.length) { alert("Agrega al menos un producto con cantidad."); return; }
    const telefono = document.getElementById("noPhone").value.trim();
    const total = Math.round(calcularTotal() * 100) / 100;
    const payload = {
      nombre_cliente: document.getElementById("noName").value.trim(),
      telefono_cliente: telefono || null,
      ciudad_cliente: document.getElementById("noCity").value.trim(),
      direccion_cliente: document.getElementById("noAddress").value.trim(),
      metodo_pago: document.getElementById("noPayment").value,
      total_pagar: total,
      detalle_productos: { telefono, items, ...(envioNuevo() ? { envio: { valor: envioNuevo(), estimado: false } } : {}) },
      estado_pedido: document.getElementById("noStatus").value,
      origen: document.getElementById("noOrigin").value,
      notas_internas: document.getElementById("noNotes").value.trim() || null
    };
    const vuelto = calcularCambio(total);
    if (vuelto && vuelto.cambio >= 0) {
      const linea = `Pagó con ${dinero(vuelto.paga)} · cambio ${dinero(vuelto.cambio)}`;
      payload.notas_internas = payload.notas_internas ? payload.notas_internas + "\n" + linea : linea;
    }
    if (prefillClienteId != null) payload.cliente_id = prefillClienteId;
    const btn = document.getElementById("noSubmit");
    btn.disabled = true; btn.textContent = "Guardando…";
    const { data, error } = await sb.from("pedidos").insert([payload]).select().single();
    btn.disabled = false; btn.textContent = "Guardar pedido";
    if (error && /DESCUENTO_EXCEDIDO/.test(error.message)) {
      const detalle = error.message.replace(/^.*DESCUENTO_EXCEDIDO:\s*/, "");
      const motivo = prompt(`${detalle}\n\nEse descuento lo tiene que aprobar el administrador. Escribe el motivo y se lo enviamos (el pedido se guarda cuando lo apruebe):`, "");
      if (motivo === null) return;
      if (window.UsuariosAdmin && await window.UsuariosAdmin.solicitar("descuento", { motivo: motivo.trim() || null, detalle: { pedido: payload } })) {
        cerrarModal("newOrderModal");
        alert("Listo. El administrador recibió la venta para aprobar el descuento.");
      }
      return;
    }
    if (error) { alert("No se pudo guardar el pedido: " + error.message + "\n\nSi es la primera vez, corre fase1_pedidos.sql en Supabase."); return; }
    orders.unshift(data);
    await registrarSaldoComoPagado(data);   // venta en el local ya pagada
    cerrarModal("newOrderModal");
    filtro.estado = "activos";
    renderTodo();
    if (window.ClientesAdmin) window.ClientesAdmin.cargar();
    refrescarStock();
  }

  // ---------- modales ----------
  function abrirModal(id) { document.getElementById(id).classList.remove("hidden"); if (window.lucide) window.lucide.createIcons(); }
  function cerrarModal(id) { document.getElementById(id).classList.add("hidden"); }

  // ---------- conexión con admin.html ----------
  function setup() {
    document.getElementById("orderStatusChips").addEventListener("click", (e) => {
      const b = e.target.closest("[data-filtro-estado]");
      if (b) { filtro.estado = b.dataset.filtroEstado; render(); }
    });
    document.getElementById("orderSearch").addEventListener("input", (e) => { filtro.texto = e.target.value; render(); });
    document.getElementById("orderFrom").addEventListener("change", (e) => { filtro.desde = e.target.value; render(); });
    document.getElementById("orderTo").addEventListener("change", (e) => { filtro.hasta = e.target.value; render(); });

    const tbody = document.getElementById("ordersTableBody");
    tbody.addEventListener("change", (e) => {
      const s = e.target.closest("[data-cambiar-estado]");
      if (s) cambiarEstado(s.dataset.cambiarEstado, s.value, s);
    });
    tbody.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ver-pedido]");
      if (b) abrirDetalle(b.dataset.verPedido);
    });

    document.getElementById("newOrderBtn").addEventListener("click", () => abrirNuevoPedido());
    // Venta en el local: normalmente ya se entregó y se cobró
    document.getElementById("noOrigin").addEventListener("change", (e) => {
      document.getElementById("noStatus").value = e.target.value === "local" ? "entregado" : "confirmado";
    });
    // Si el WhatsApp ya es de un cliente, se llenan sus datos
    document.getElementById("noPhone").addEventListener("change", (e) => {
      const c = window.ClientesAdmin && window.ClientesAdmin.buscarPorTelefono(e.target.value);
      if (!c) return;
      const poner = (id, v) => { const el = document.getElementById(id); if (!el.value.trim() && v) el.value = v; };
      poner("noName", c.nombre); poner("noCity", c.ciudad); poner("noAddress", c.direccion);
    });
    document.getElementById("noAddLine").addEventListener("click", agregarLinea);
    document.getElementById("noEnvio").addEventListener("input", () => calcularTotal());
    document.getElementById("noPaga").addEventListener("input", () => calcularTotal());
    document.getElementById("newOrderForm").addEventListener("submit", guardarNuevoPedido);

    document.querySelectorAll("[data-close-modal]").forEach(b => b.addEventListener("click", () => cerrarModal(b.dataset.closeModal)));
    ["orderDetailModal", "newOrderModal"].forEach(id => {
      const m = document.getElementById(id);
      m.addEventListener("click", (e) => { if (e.target === m) cerrarModal(id); });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") ["orderDetailModal", "newOrderModal"].forEach(cerrarModal);
    });
  }

  window.PedidosAdmin = { setup, render, ESTADOS, abrirDetalle, nuevoPedido: abrirNuevoPedido, registrarSaldoComoPagado, preguntarCancelacion, aplicarDinero };
  // admin.html llama a renderOrdersTable() cada vez que llegan los pedidos de Supabase
  window.renderOrdersTable = renderTodo;
})();
