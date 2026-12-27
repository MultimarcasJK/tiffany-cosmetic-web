// =====================================================================
// SISTEMA TIFFANY · FASE 11: COMPRAS A PROVEEDORES
// Una compra se anota una sola vez: Supabase (registrar_compra) suma el
// stock, actualiza el costo promedio y saca el dinero de la cuenta, todo
// junto o nada. NO se guarda en gastos: el costo ya se resta al vender.
// Usa sb y products de admin.html, y StockAdmin / CuentasAdmin / ReportesAdmin.
// =====================================================================
(function () {
  const BORRADOR = "tiffany_compra_borrador";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => ((parseFloat(n) || 0) < 0 ? "-$" : "$") + Math.abs(parseFloat(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const r2 = (n) => Math.round(((parseFloat(n) || 0) + Number.EPSILON) * 100) / 100;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const deIso = (s) => { const [y, m, d] = String(s).slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
  const fCorta = (s) => deIso(s).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" });
  const plano = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16)));
  // Los decimales se pueden escribir con coma o con punto: 2,50 = 2.50 (y 1.234,50 = 1234.50)
  const limpiarDecimal = (v) => String(v).replace(/,/g, ".").replace(/[^\d.]/g, "").replace(/\.(?=.*\.)/g, "");
  function normalizarDecimal(el) {
    const limpio = limpiarDecimal(el.value);
    if (limpio === el.value) return;
    const desdeFinal = el.value.length - el.selectionStart;
    el.value = limpio;
    const pos = Math.max(0, limpio.length - desdeFinal);
    el.setSelectionRange(pos, pos);
  }
  const inp = "w-full border border-stone-200 rounded-lg p-2.5 bg-white";

  let compras = [], proveedores = [];
  let listo = false, cargado = false;
  let vista = "lista";
  let borrador = null, foto = null, guardando = false;
  const filtro = { texto: "", estado: "todas" };

  const lista = () => (typeof products === "undefined" ? [] : products);
  const producto = (id) => lista().find(p => String(p.id) === String(id));
  const nombreProd = (p) => (p ? p.titulo || p.title || "Sin título" : "Producto eliminado");
  const stockDe = (id) => (window.StockAdmin ? window.StockAdmin.getStock(id) : undefined);
  const costoDe = (id) => (window.ReportesAdmin ? window.ReportesAdmin.getCosto(id) : undefined);
  const K = () => (window.CuentasAdmin && window.CuentasAdmin.estaListo() ? window.CuentasAdmin : null);

  // Permisos: la empleada registra y paga; anular es solo del administrador
  const esAdmin = () => !window.esAdministrador || window.esAdministrador();
  const permiso = (m, a) => !window.puedeHacer || window.puedeHacer(m, a);
  const registra = () => permiso("compras", "registrar");

  // ---------- datos ----------
  async function cargar() {
    if (typeof sb === "undefined" || !sb) return;
    const [c, p] = await Promise.all([
      sb.from("compras").select("*, proveedores(nombre), compra_items(*), movimientos_cuenta(id, fecha, monto, cuenta_id, tipo)").order("fecha", { ascending: false }).order("id", { ascending: false }),
      sb.from("proveedores").select("*").order("nombre", { ascending: true })
    ]);
    // Si solo falla el internet se conserva lo que ya estaba en pantalla
    const falta = c.error && /PGRST20|42P01|does not exist|schema cache|relationship/i.test((c.error.code || "") + " " + c.error.message);
    if (!c.error) {
      compras = c.data || [];
      listo = true;
    } else if (falta) listo = false;
    if (!p.error) proveedores = p.data || [];
    const aviso = document.getElementById("comprasAviso");
    if (aviso) {
      aviso.textContent = falta ? "Falta un paso: corre fase11_compras.sql en Supabase para activar las compras." : c.error ? "No se pudieron cargar las compras: " + c.error.message : "";
      aviso.classList.toggle("hidden", !c.error);
    }
    cargado = true;
    if (vista === "lista") render();
  }

  const pagos = (c) => (c.movimientos_cuenta || []).filter(m => m.tipo === "retiro").sort((a, b) => (a.fecha > b.fecha ? 1 : a.fecha < b.fecha ? -1 : a.id - b.id));
  const pagado = (c) => r2(pagos(c).reduce((a, m) => a + (parseFloat(m.monto) || 0), 0));
  const debe = (c) => (c.estado === "activa" ? Math.max(0, r2(c.total - pagado(c))) : 0);
  const proveedorDe = (c) => (c.proveedores || {}).nombre || "Proveedor";
  // Lo usa Balance
  const porPagar = () => compras.filter(c => debe(c) > 0).map(c => ({ id: c.id, fecha: c.fecha, proveedor: proveedorDe(c), debe: debe(c) }));

  // ---------- pantalla ----------
  function render() {
    const cont = document.getElementById("comprasContenido");
    if (!cont) return;
    document.getElementById("compraNuevaBtn").parentElement.classList.toggle("hidden", vista === "form");
    document.getElementById("compraNuevaBtn").classList.toggle("hidden", !registra());
    if (vista === "form") renderForm(cont); else renderLista(cont);
    if (window.lucide) window.lucide.createIcons();
  }

  function etiqueta(c) {
    if (c.estado === "anulada") return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-200 text-stone-600">Anulada</span>`;
    return debe(c) > 0
      ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">Debes ${dinero(debe(c))}</span>`
      : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">Pagada</span>`;
  }

  function renderLista(cont) {
    if (!cargado) { cont.innerHTML = `<p class="py-10 text-center text-stone-400 text-xs">Cargando compras…</p>`; return; }
    if (!listo) { cont.innerHTML = ""; return; }
    const h = new Date(), mes = iso(new Date(h.getFullYear(), h.getMonth(), 1));
    const act = compras.filter(c => c.estado === "activa");
    const delMes = act.filter(c => c.fecha >= mes);
    const deuda = porPagar();
    const k = (t, v, d, cl = "") => `<div class="kpi"><div class="kpi-titulo">${t}</div><div class="kpi-valor ${cl}">${v}</div><div class="text-[11px] text-stone-500 mt-1">${d}</div></div>`;
    const totalDeuda = r2(deuda.reduce((a, x) => a + x.debe, 0));
    cont.innerHTML = `
      ${registra() && borrador && borrador.items.length ? `<button type="button" data-compra-seguir class="w-full text-left bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs font-bold text-amber-900">📝 Tienes una compra a medias (${borrador.items.length} producto${borrador.items.length === 1 ? "" : "s"}). Toca aquí para seguir.</button>` : ""}
      <div class="grid grid-cols-2 gap-3">
        ${k("Compraste este mes", dinero(delMes.reduce((a, c) => a + (parseFloat(c.total) || 0), 0)), `${delMes.length} compra${delMes.length === 1 ? "" : "s"}`, "text-[#ca305a]")}
        ${k("Debes a proveedores", dinero(totalDeuda), deuda.length ? `${deuda.length} compra${deuda.length === 1 ? "" : "s"} por pagar` : "estás al día", totalDeuda ? "text-red-600" : "text-emerald-700")}
      </div>
      <div class="bg-white p-3 rounded-2xl border border-[#e9bfdf] shadow-sm flex flex-wrap items-center gap-2 text-xs">
        <input id="comprasBuscar" type="search" value="${esc(filtro.texto)}" placeholder="Buscar proveedor, producto o factura…" class="flex-1 min-w-[180px] border border-stone-200 rounded-lg p-2">
        <div class="flex gap-1">${[["todas", "Todas"], ["debe", "Por pagar"], ["anulada", "Anuladas"]].map(([v, t]) => `<button type="button" data-compras-filtro="${v}" class="px-3 py-1.5 rounded-lg whitespace-nowrap ${filtro.estado === v ? "bg-pink-600 text-white font-bold" : "text-stone-600"}">${t}</button>`).join("")}</div>
      </div>
      <div id="comprasFilas" class="space-y-2"></div>`;
    renderFilas();
  }

  function renderFilas() {
    const cont = document.getElementById("comprasFilas");
    if (!cont) return;
    const t = plano(filtro.texto.trim());
    const filas = compras
      .filter(c => (filtro.estado === "debe" ? debe(c) > 0 : filtro.estado === "anulada" ? c.estado === "anulada" : c.estado === "activa"))
      .filter(c => !t || plano([proveedorDe(c), c.factura, c.nota, "#" + c.id, ...(c.compra_items || []).map(i => i.titulo)].join(" ")).includes(t));
    cont.innerHTML = filas.length ? filas.map(c => {
      const its = c.compra_items || [], uds = its.reduce((a, i) => a + i.cantidad, 0);
      return `
        <button type="button" data-compra-ver="${esc(c.id)}" class="w-full text-left bg-white rounded-2xl border border-[#e9bfdf] shadow-sm p-3 hover:shadow-md transition text-xs ${c.estado === "anulada" ? "opacity-60" : ""}">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="font-bold text-sm text-stone-900 truncate">${esc(proveedorDe(c))}</div>
              <div class="text-[11px] text-stone-500">#${esc(c.id)} · ${fCorta(c.fecha)} · ${uds} unidad${uds === 1 ? "" : "es"}</div>
            </div>
            <div class="text-right shrink-0"><div class="font-extrabold text-sm">${dinero(c.total)}</div>${etiqueta(c)}</div>
          </div>
          <div class="mt-1.5 text-stone-600 truncate">${esc(its.map(i => `${i.cantidad} × ${i.titulo}`).join(", "))}</div>
        </button>`;
    }).join("") : `<div class="bg-white rounded-2xl border border-[#e9bfdf] py-10 px-4 text-center text-stone-400 text-xs">${compras.length ? "Ninguna compra en este filtro." : "Todavía no has anotado compras. Toca “Nueva compra” para empezar."}</div>`;
  }

  // ---------- formulario ----------
  const nuevoBorrador = () => ({ clave: uuid(), proveedor: "", fecha: iso(new Date()), items: [], sumar: true, pago: "todo", cuenta: "", monto: "", factura: "", nota: "" });
  function guardarBorrador() {
    try { if (borrador) localStorage.setItem(BORRADOR, JSON.stringify(borrador)); else localStorage.removeItem(BORRADOR); } catch (e) {}
  }
  const totalForm = () => r2(borrador.items.reduce((a, i) => a + r2(i.total), 0));

  function abrirForm(base) {
    if (!listo) { alert("Primero corre fase11_compras.sql en Supabase."); return; }
    if (base) borrador = Object.assign(nuevoBorrador(), base);
    else if (!borrador) borrador = nuevoBorrador();
    foto = null;
    vista = "form";
    render();
    window.scrollTo({ top: 0 });
    // Stock y costos frescos para mostrar cómo quedará cada producto
    Promise.all([window.StockAdmin && window.StockAdmin.cargar(), window.ReportesAdmin && window.ReportesAdmin.cargar()]).then(() => { if (vista === "form") borrador.items.forEach(pintarEfecto); });
  }

  // Misma cuenta que hace Supabase en registrar_compra
  function efecto(it) {
    const cant = parseInt(it.cantidad) || 0, stock = stockDe(it.id), antes = costoDe(it.id);
    const base = Math.max(0, (stock || 0) - (borrador.sumar ? 0 : cant));
    const nuevo = !cant ? null : antes === undefined || !base ? r2(r2(it.total) / cant) : r2((base * antes + r2(it.total)) / (base + cant));
    return { cant, stock, antes, nuevo };
  }

  function htmlEfecto(it) {
    const e = efecto(it);
    if (!e.cant || it.total === "") return "";
    const partes = [];
    if (borrador.sumar) partes.push(`Stock: <b>${e.stock ?? 0} → ${(e.stock ?? 0) + e.cant}</b>`);
    partes.push(e.antes === undefined ? `Costo: <b>${dinero(e.nuevo)}</b>` : `Costo: <b>${dinero(e.antes)} → ${dinero(e.nuevo)}</b>${e.nuevo !== e.antes && e.stock > 0 ? " (promedio)" : ""}`);
    const p = producto(it.id), venta = parseFloat(p && (p.precio_unitario ?? p.price)) || 0;
    return partes.join(" · ")
      + (borrador.sumar && !(e.stock > 0) ? `<div class="text-amber-700 mt-0.5">En el sistema no tiene unidades. Si ya tenías algunas, haz el conteo en Stock después de guardar.</div>` : "")
      + (venta && e.nuevo >= venta ? `<div class="text-red-600 font-semibold mt-0.5">Ojo: lo vendes a ${dinero(venta)}, no te deja ganancia.</div>` : "");
  }

  function pintarEfecto(it) {
    const el = document.querySelector(`[data-ci="${CSS.escape(String(it.id))}"] [data-ci-efecto]`);
    if (el) el.innerHTML = htmlEfecto(it);
  }

  function htmlItem(it) {
    const id = esc(it.id);
    return `
      <div data-ci="${id}" class="border border-[#e9bfdf] rounded-xl p-3 space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div class="font-bold text-stone-900">${esc(nombreProd(producto(it.id)))}</div>
          <button type="button" data-ci-quitar class="shrink-0 px-2 py-1 -mt-1 text-red-600 hover:bg-red-50 rounded-lg font-bold" title="Quitar">✕</button>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <label class="space-y-1"><span class="text-stone-500">Unidades</span><input data-ci-campo="cantidad" type="number" inputmode="numeric" min="1" step="1" value="${esc(it.cantidad)}" class="${inp} text-center font-bold"></label>
          <label class="space-y-1"><span class="text-stone-500">Costo c/u</span><input data-ci-campo="unit" data-decimal type="text" inputmode="decimal" autocomplete="off" value="${esc(it.unit)}" placeholder="0.00" class="${inp} text-right"></label>
          <label class="space-y-1"><span class="text-stone-500">Costo total</span><input data-ci-campo="total" data-decimal type="text" inputmode="decimal" autocomplete="off" value="${esc(it.total)}" placeholder="0.00" class="${inp} text-right"></label>
        </div>
        <div data-ci-efecto class="text-[11px] text-stone-500">${htmlEfecto(it)}</div>
      </div>`;
  }

  function renderForm(cont) {
    const b = borrador, cuentas = K();
    const paso = (n, t, cuerpo) => `
      <div class="bg-white rounded-2xl border border-[#e9bfdf] shadow-sm p-4 space-y-3">
        <h3 class="font-extrabold text-sm text-[#430b1b] flex items-center gap-2"><span class="w-6 h-6 rounded-full bg-[#ca305a] text-white text-xs flex items-center justify-center">${n}</span>${t}</h3>${cuerpo}</div>`;
    const opcion = (v, t) => `<label class="flex-1"><input type="radio" name="compraPago" value="${v}" ${b.pago === v ? "checked" : ""} class="peer sr-only"><span class="block text-center py-2.5 px-1 rounded-lg cursor-pointer font-bold text-stone-600 peer-checked:bg-white peer-checked:text-[#ca305a] peer-checked:shadow">${t}</span></label>`;
    cont.innerHTML = `
      <form id="compraForm" class="max-w-2xl mx-auto space-y-3 text-xs" novalidate>
        <button type="button" data-compra-volver class="font-bold text-[#8e1f3d] flex items-center gap-1"><i data-lucide="arrow-left" class="w-4 h-4"></i>Volver a mis compras</button>
        ${paso(1, "¿A quién le compraste?", `
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label class="space-y-1 sm:col-span-2"><span class="font-semibold text-stone-700">Proveedor *</span><input data-cb="proveedor" list="compraProveedores" autocomplete="off" value="${esc(b.proveedor)}" placeholder="Ej.: Distribuidora Valquin" class="${inp}">
              <datalist id="compraProveedores">${proveedores.map(p => `<option value="${esc(p.nombre)}"></option>`).join("")}</datalist></label>
            <label class="space-y-1"><span class="font-semibold text-stone-700">Fecha</span><input data-cb="fecha" type="date" max="${iso(new Date())}" value="${esc(b.fecha)}" class="${inp}"></label>
          </div>`)}
        ${paso(2, "¿Qué compraste?", `
          <div id="compraItems" class="space-y-2">${b.items.map(htmlItem).join("")}</div>
          <div class="relative">
            <input id="compraBuscarProd" type="search" autocomplete="off" placeholder="🔍 Busca un producto para agregarlo…" class="${inp}">
            <div id="compraResultados" class="hidden mt-1 border border-[#e9bfdf] rounded-xl divide-y divide-stone-100 overflow-hidden"></div>
          </div>
          ${permiso("productos", "editar")
            ? `<button type="button" data-rapido-abrir class="font-bold text-[#ca305a] hover:underline">➕ ¿Es un producto nuevo? Créalo aquí mismo</button>
               <div id="compraRapido" class="hidden"></div>`
            : `<p class="text-[11px] text-stone-500">¿Es un producto nuevo? Pide a la administradora que lo cree en Productos. Lo que llevas aquí no se borra.</p>`}
          <label class="flex items-start gap-2 text-stone-700"><input data-cb="sumar" type="checkbox" ${b.sumar ? "checked" : ""} class="mt-0.5 w-4 h-4 accent-[#ca305a]"><span><b>Sumar estas unidades al stock.</b> Desmárcalo solo si ya las ingresaste en Stock.</span></label>`)}
        ${paso(3, "¿Cómo lo pagaste?", `
          <div class="flex bg-stone-100 rounded-xl p-1 gap-1">${opcion("todo", "Todo")}${opcion("parte", "Una parte")}${opcion("nada", "Lo debo")}</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3" data-compra-pago>
            <label class="space-y-1" data-pago-cuenta><span class="font-semibold text-stone-700">¿De qué cuenta salió el dinero? *</span><select data-cb="cuenta" class="${inp}">${cuentas ? cuentas.opcionesHtml(b.cuenta, "Elegir cuenta…") : `<option value="">Primero crea una cuenta en Cuentas</option>`}</select></label>
            <label class="space-y-1" data-pago-monto><span class="font-semibold text-stone-700">¿Cuánto pagaste? *</span><input data-cb="monto" data-decimal type="text" inputmode="decimal" autocomplete="off" value="${esc(b.monto)}" placeholder="0.00" class="${inp} text-right font-bold"></label>
          </div>
          <p data-pago-debe class="font-semibold text-amber-800"></p>`)}
        <details class="bg-white rounded-2xl border border-[#e9bfdf] shadow-sm p-4" ${b.factura || b.nota || !esAdmin() ? "open" : ""}>
          <summary class="font-bold text-[#8e1f3d] cursor-pointer">${esAdmin() ? "Factura y nota (opcional)" : "Factura y nota (si la tienes)"}</summary>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            <label class="space-y-1"><span class="font-semibold text-stone-700">N° de factura</span><input data-cb="factura" value="${esc(b.factura)}" class="${inp}"></label>
            <label class="space-y-1"><span class="font-semibold text-stone-700">Foto de la factura <span class="font-normal text-stone-400">(si la tienes)</span></span><input id="compraFoto" type="file" accept="image/*" class="${inp}"></label>
            <label class="space-y-1 sm:col-span-2"><span class="font-semibold text-stone-700">Nota</span><input data-cb="nota" value="${esc(b.nota)}" class="${inp}"></label>
          </div>
        </details>
        <div class="sticky bottom-0 bg-white rounded-2xl border border-[#ca305a]/40 shadow-lg p-3 flex items-center justify-between gap-3">
          <div><div class="kpi-titulo">Total de la compra</div><div id="compraTotal" class="text-xl font-extrabold text-stone-900"></div></div>
          <button type="submit" class="px-5 py-3 bg-pink-600 hover:bg-pink-700 text-white rounded-xl font-bold text-sm">Guardar compra</button>
        </div>
        <button type="button" data-compra-descartar class="w-full py-2 text-stone-500 hover:text-red-600 font-semibold">Descartar esta compra</button>
      </form>`;
    actualizarPago();
  }

  function actualizarPago() {
    const f = document.getElementById("compraForm");
    if (!f) return;
    const total = totalForm();
    document.getElementById("compraTotal").textContent = dinero(total);
    f.querySelector("[data-compra-pago]").classList.toggle("hidden", borrador.pago === "nada");
    f.querySelector("[data-pago-monto]").classList.toggle("hidden", borrador.pago !== "parte");
    const falta = borrador.pago === "nada" ? total : borrador.pago === "parte" ? r2(total - r2(borrador.monto)) : 0;
    f.querySelector("[data-pago-debe]").textContent = falta > 0 ? `Quedas debiendo ${dinero(falta)}. Lo verás aquí y en Balance.` : "";
  }

  function buscarProductos(texto) {
    const box = document.getElementById("compraResultados");
    const t = plano(texto.trim());
    box.classList.toggle("hidden", !t);
    if (!t) { box.innerHTML = ""; return; }
    const palabras = t.split(/\s+/);
    const res = lista().filter(p => { const n = plano([nombreProd(p), p.marca, p.categoria].join(" ")); return palabras.every(w => n.includes(w)); });
    box.innerHTML = res.length ? res.slice(0, 8).map(p => {
      const s = stockDe(p.id), ya = borrador.items.some(i => String(i.id) === String(p.id));
      return `<button type="button" data-compra-agregar="${esc(p.id)}" class="w-full text-left px-3 py-2.5 hover:bg-[#fdf3f8] flex justify-between gap-2"><span class="font-semibold text-stone-800">${esc(nombreProd(p))}</span><span class="text-stone-400 whitespace-nowrap">${ya ? "ya agregado" : s === undefined ? "sin control" : "hay " + s}</span></button>`;
    }).join("") + (res.length > 8 ? `<div class="px-3 py-2 text-stone-400">Hay ${res.length - 8} más. Escribe algo más del nombre.</div>` : "") : `<div class="px-3 py-3 text-stone-400">No encontré ese producto.${permiso("productos", "editar") ? ` <button type="button" data-rapido-abrir class="font-bold text-[#ca305a] hover:underline">➕ Crearlo ahora</button>` : ""}</div>`;
  }

  // ---------- producto rápido (sin salir de la compra) ----------
  // Se crea OCULTO en la tienda: sin fotos ni descripción no debe verse.
  // Las fotos y la descripción se completan después en Productos.
  function abrirRapido() {
    const box = document.getElementById("compraRapido");
    if (!box) return;
    const texto = (document.getElementById("compraBuscarProd").value || "").trim();
    const unicos = (campo) => [...new Set(lista().map(p => p[campo]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
    box.innerHTML = `
      <div class="border-2 border-dashed border-[#ca305a]/50 rounded-xl p-3 space-y-2 bg-[#fdf3f8]">
        <div class="font-extrabold text-[#430b1b]">Producto nuevo</div>
        <label class="block space-y-1"><span class="text-stone-500">Nombre *</span><input data-rp="titulo" value="${esc(texto)}" autocomplete="off" class="${inp}"></label>
        <div class="grid grid-cols-2 gap-2">
          <label class="space-y-1"><span class="text-stone-500">Marca</span><input data-rp="marca" list="rpMarcas" autocomplete="off" class="${inp}"><datalist id="rpMarcas">${unicos("marca").map(m => `<option value="${esc(m)}"></option>`).join("")}</datalist></label>
          <label class="space-y-1"><span class="text-stone-500">Categoría *</span><input data-rp="categoria" list="rpCategorias" autocomplete="off" class="${inp}"><datalist id="rpCategorias">${unicos("categoria").map(c => `<option value="${esc(c)}"></option>`).join("")}</datalist></label>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <label class="space-y-1"><span class="text-stone-500">Precio detal *</span><input data-rp="precio_unitario" data-decimal type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" class="${inp} text-right"></label>
          <label class="space-y-1"><span class="text-stone-500">Por mayor</span><input data-rp="precio_mayor" data-decimal type="text" inputmode="decimal" autocomplete="off" placeholder="igual" class="${inp} text-right"></label>
          <label class="space-y-1"><span class="text-stone-500">Docena</span><input data-rp="precio_docena" data-decimal type="text" inputmode="decimal" autocomplete="off" placeholder="igual" class="${inp} text-right"></label>
        </div>
        <p class="text-[11px] text-amber-800">Se guarda <b>oculto en la tienda</b>. Después ponle fotos y descripción en <b>Productos</b> y actívalo. <b>No lo subas por Telegram</b>, porque se crearía repetido.</p>
        <p data-rp-error class="hidden font-semibold text-red-600"></p>
        <div class="flex gap-2">
          <button type="button" data-rapido-crear class="flex-1 py-2.5 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Crear y agregar a la compra</button>
          <button type="button" data-rapido-cerrar class="px-3 py-2.5 rounded-lg font-semibold text-stone-500 hover:bg-white">Cancelar</button>
        </div>
      </div>`;
    box.classList.remove("hidden");
    document.getElementById("compraResultados").classList.add("hidden");
    const foco = box.querySelector(texto ? '[data-rp="categoria"]' : '[data-rp="titulo"]');
    foco.focus();
  }

  function cerrarRapido() {
    const box = document.getElementById("compraRapido");
    if (box) { box.classList.add("hidden"); box.innerHTML = ""; }
  }

  async function crearRapido() {
    const box = document.getElementById("compraRapido");
    const v = (k) => box.querySelector(`[data-rp="${k}"]`).value.trim();
    const err = box.querySelector("[data-rp-error]");
    const mal = (t) => { err.textContent = t; err.classList.remove("hidden"); };
    const titulo = v("titulo"), categoriaTxt = v("categoria");
    const precio_unitario = r2(v("precio_unitario"));
    if (!titulo) return mal("Escribe el nombre del producto.");
    if (!categoriaTxt) return mal("Elige o escribe la categoría.");
    if (!(precio_unitario > 0)) return mal("Escribe el precio detal.");
    const repetido = lista().find(p => plano(nombreProd(p)) === plano(titulo));
    if (repetido && !confirm(`Ya existe "${nombreProd(repetido)}". ¿Crear otro igual de todos modos?\n\n(Cancelar = usar el que ya existe)`)) {
      cerrarRapido(); agregar(repetido.id); return;
    }
    // Si coincide con una categoría o marca que ya existe, usar exactamente esa
    const igualA = (txt, campo) => { const x = lista().map(p => p[campo]).find(c => c && plano(c) === plano(txt)); return x || txt; };
    const precio_mayor = r2(v("precio_mayor")) || precio_unitario;
    const fila = {
      id: "prod-" + Date.now(),
      titulo,
      categoria: igualA(categoriaTxt, "categoria"),
      marca: v("marca") ? igualA(v("marca"), "marca") : null,
      precio_unitario,
      precio_mayor,
      precio_docena: r2(v("precio_docena")) || precio_mayor,
      descripcion: "",
      imagenes: [],
      disponible: false
    };
    const btn = box.querySelector("[data-rapido-crear]");
    btn.disabled = true; btn.textContent = "Creando…";
    const { error } = await sb.from("productos").insert(fila);
    btn.disabled = false; btn.textContent = "Crear y agregar a la compra";
    if (error) return mal("No se pudo crear: " + error.message);
    if (typeof products !== "undefined" && Array.isArray(products)) products.push(fila);
    cerrarRapido();
    agregar(fila.id);
    if (typeof fetchProducts === "function") fetchProducts();
  }

  function agregar(id) {
    let it = borrador.items.find(i => String(i.id) === String(id));
    if (!it) {
      it = { id, cantidad: "1", unit: "", total: "", ultimo: "unit" };
      borrador.items.push(it);
      document.getElementById("compraItems").insertAdjacentHTML("beforeend", htmlItem(it));
      guardarBorrador();
    }
    document.getElementById("compraBuscarProd").value = "";
    buscarProductos("");
    const campo = document.querySelector(`[data-ci="${CSS.escape(String(id))}"] [data-ci-campo="cantidad"]`);
    campo.focus(); campo.select();
    actualizarPago();
  }

  // Costo c/u y costo total se calculan entre sí: manda el último que se escribió
  function editarItem(caja, campo, valor) {
    const it = borrador.items.find(i => String(i.id) === caja.dataset.ci);
    if (!it) return;
    it[campo] = valor;
    if (campo !== "cantidad") it.ultimo = campo;
    const cant = parseInt(it.cantidad) || 0;
    const otro = it.ultimo === "unit" ? "total" : "unit";
    if (it[it.ultimo] === "") it[otro] = "";
    else if (cant) it[otro] = otro === "total" ? r2(parseFloat(it.unit) * cant).toFixed(2) : String(Math.round(parseFloat(it.total) / cant * 10000) / 10000);
    caja.querySelector(`[data-ci-campo="${otro}"]`).value = it[otro];
    pintarEfecto(it);
    actualizarPago();
    guardarBorrador();
  }

  async function subirFoto(archivo) {
    let blob = archivo;
    try {
      const img = await createImageBitmap(archivo);
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.8)) || archivo;
    } catch (e) {}
    const ruta = `${iso(new Date())}/compra-${borrador.clave}-${Date.now()}.jpg`;
    const { error } = await sb.storage.from("facturas").upload(ruta, blob, { contentType: "image/jpeg" });
    return error ? { error } : { ruta };
  }

  async function guardar() {
    if (guardando) return;
    const b = borrador, total = totalForm();
    const ir = (sel, msg) => { alert(msg); const el = document.querySelector(sel); if (el) el.focus(); };
    if (!b.proveedor.trim()) return ir('[data-cb="proveedor"]', "Escribe el nombre del proveedor.");
    if (!b.items.length) return ir("#compraBuscarProd", "Agrega al menos un producto.");
    for (const it of b.items) {
      const caja = `[data-ci="${CSS.escape(String(it.id))}"]`, n = nombreProd(producto(it.id));
      if (!/^\d+$/.test(String(it.cantidad).trim()) || !(parseInt(it.cantidad) > 0)) return ir(`${caja} [data-ci-campo="cantidad"]`, `¿Cuántas unidades de "${n}" compraste?`);
      if (it.total === "" || it.total === "." || !(parseFloat(it.total) >= 0)) return ir(`${caja} [data-ci-campo="unit"]`, `¿Cuánto te costó "${n}"?`);
    }
    if (!(total > 0)) return alert("El total de la compra debe ser mayor a $0.");
    const pago = b.pago === "todo" ? total : b.pago === "parte" ? r2(b.monto) : 0;
    if (b.pago === "parte" && !(pago > 0 && pago <= total)) return ir('[data-cb="monto"]', `Escribe cuánto pagaste (hasta ${dinero(total)}).`);
    if (pago > 0 && !b.cuenta) return ir('[data-cb="cuenta"]', "Elige de qué cuenta salió el dinero.");

    if (!esAdmin() && !foto && !confirm("Esta compra no tiene foto de la factura. El administrador la verá marcada como \"Sin foto de factura\".\n\n¿Guardarla así?")) return;

    const btn = document.querySelector("#compraForm [type=submit]");
    guardando = true; btn.disabled = true; btn.textContent = "Guardando…";
    try {
      let ruta = null;
      if (foto) {
        const r = await subirFoto(foto);
        if (r.error && !confirm(`No se pudo subir la foto (${r.error.message}).\n\n¿Guardar la compra sin la foto?`)) return;
        ruta = r.ruta || null;
      }
      const { data, error } = await sb.rpc("registrar_compra", { p: {
        clave: b.clave, fecha: b.fecha || iso(new Date()), proveedor: b.proveedor.trim(), sumar_stock: b.sumar,
        items: b.items.map(i => ({ producto_id: String(i.id), cantidad: parseInt(i.cantidad), subtotal: r2(i.total) })),
        pago_monto: pago, pago_cuenta_id: pago > 0 ? Number(b.cuenta) : null,
        factura: b.factura, nota: b.nota, foto_factura: ruta
      } });
      if (error && /fetch|network|load failed/i.test(error.message)) throw error;   // sin internet
      if (error) { alert("No se guardó la compra: " + error.message + "\n\nLo que escribiste sigue aquí. Puedes intentarlo otra vez."); return; }
      const ids = b.sumar ? b.items.map(i => String(i.id)) : [];
      borrador = null; foto = null; guardarBorrador();
      vista = "lista"; filtro.estado = "todas"; filtro.texto = "";
      await refrescar();
      window.scrollTo({ top: 0 });
      if (data && data.repetida) alert("Esta compra ya se había guardado antes. No se duplicó.");
      await ofrecerMostrar(ids);
      verCompra(data.id);
    } catch (e) {
      alert("No hay conexión. Lo que escribiste sigue aquí; inténtalo otra vez y no se duplicará.");
    } finally {
      guardando = false;
      if (btn.isConnected) { btn.disabled = false; btn.textContent = "Guardar compra"; }
    }
  }

  // La compra toca stock, costos y cuentas: se vuelven a leer
  async function refrescar() {
    await Promise.all([
      cargar(),
      typeof fetchProducts === "function" ? fetchProducts() : null,
      window.StockAdmin && window.StockAdmin.cargar(),
      window.CuentasAdmin && window.CuentasAdmin.cargar(),
      window.ReportesAdmin && window.ReportesAdmin.cargar()
    ]);
  }

  // Productos ocultos a mano que ahora sí tienen unidades
  async function ofrecerMostrar(ids) {
    if (!permiso("productos", "editar")) return;
    const conFotos = (p) => Array.isArray(p.imagenes) ? p.imagenes.length > 0 : !!p.imagenes;
    const ocultos = ids.map(producto).filter(p => p && p.disponible === false && stockDe(p.id) > 0 && conFotos(p));
    if (!ocultos.length || !confirm(`Están ocultos en la tienda y ahora tienen stock:\n\n${ocultos.map(p => "• " + nombreProd(p)).join("\n")}\n\n¿Mostrarlos otra vez a los clientes?`)) return;
    const { error } = await sb.from("productos").update({ disponible: true }).in("id", ocultos.map(p => p.id));
    if (error) alert("No se pudieron mostrar: " + error.message);
    else if (typeof fetchProducts === "function") await fetchProducts();
  }

  // ---------- detalle ----------
  const cerrarModal = () => document.getElementById("compraModal").classList.add("hidden");

  async function verCompra(id) {
    const c = compras.find(x => String(x.id) === String(id));
    if (!c) return;
    const d = debe(c), cuentas = K();
    document.getElementById("compraModalTitulo").textContent = `Compra #${c.id} · ${proveedorDe(c)}`;
    document.getElementById("compraModalBody").innerHTML = `
      <div class="flex items-center justify-between gap-2"><div class="text-stone-500">${fCorta(c.fecha)}${c.factura ? ` · Factura ${esc(c.factura)}` : ""}${c.creado_por ? ` · Anotó: ${esc(c.creado_por)}` : ""}</div>${etiqueta(c)}</div>
      ${c.nota ? `<p class="bg-[#fdf3f8] rounded-lg p-2 text-stone-700">${esc(c.nota)}</p>` : ""}
      <div class="border border-stone-100 rounded-xl divide-y divide-stone-100">
        ${(c.compra_items || []).map(i => `
          <div class="p-2.5 flex justify-between gap-3"><div class="min-w-0"><div class="font-semibold text-stone-900">${esc(i.titulo)}</div><div class="text-[11px] text-stone-500">${i.cantidad} × ${dinero(i.subtotal / i.cantidad)} · costo quedó en ${dinero(i.costo_nuevo)}</div></div><b class="shrink-0">${dinero(i.subtotal)}</b></div>`).join("")}
        <div class="p-2.5 flex justify-between font-extrabold text-sm"><span>Total</span><span>${dinero(c.total)}</span></div>
      </div>
      ${c.sumo_stock ? "" : `<p class="text-[11px] text-stone-500">Esta compra no sumó unidades al stock (ya estaban ingresadas).</p>`}
      ${pagos(c).length ? `<div><div class="font-bold text-stone-900 mb-1">Pagos</div>${pagos(c).map(m => `<div class="flex justify-between py-1"><span class="text-stone-600">${fCorta(m.fecha)} · ${esc(cuentas ? cuentas.nombreDe(m.cuenta_id) : "")}</span><b class="text-red-600">−${dinero(m.monto)}</b></div>`).join("")}</div>` : ""}
      ${d > 0 && registra() ? `
        <form id="compraPagoForm" data-id="${esc(c.id)}" class="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
          <div class="font-bold text-amber-900">Anotar un pago (debes ${dinero(d)})</div>
          <div class="grid grid-cols-2 gap-2">
            <select name="cuenta" required class="${inp} col-span-2">${cuentas ? cuentas.opcionesHtml("", "¿De qué cuenta sale?") : `<option value="">Primero crea una cuenta</option>`}</select>
            <input name="monto" data-decimal data-max="${d.toFixed(2)}" type="text" inputmode="decimal" autocomplete="off" required value="${d.toFixed(2)}" class="${inp} text-right font-bold">
            <input name="fecha" type="date" required max="${iso(new Date())}" value="${iso(new Date())}" class="${inp}">
          </div>
          <button type="submit" class="w-full py-2.5 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar pago</button>
        </form>` : ""}
      ${c.foto_factura ? `<a id="compraFotoVer" target="_blank" rel="noopener" class="block text-center py-2 rounded-lg border border-[#e9bfdf] text-[#8e1f3d] font-bold">Cargando foto de la factura…</a>` : `<div class="text-center py-2 rounded-lg bg-stone-50 text-stone-500">Sin foto de factura</div>`}
      <div class="flex justify-between gap-2 pt-3 border-t border-stone-100">
        ${c.estado === "activa" && esAdmin() ? `<button type="button" data-compra-anular="${esc(c.id)}" class="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg font-bold">Anular compra</button>` : "<span></span>"}
        ${registra() ? `<button type="button" data-compra-repetir="${esc(c.id)}" class="px-3 py-2 bg-stone-100 hover:bg-stone-200 rounded-lg font-bold">Repetir compra</button>` : ""}
      </div>`;
    document.getElementById("compraModal").classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
    if (c.foto_factura) {
      const { data } = await sb.storage.from("facturas").createSignedUrl(c.foto_factura, 3600);
      const a = document.getElementById("compraFotoVer");
      if (a && data && data.signedUrl) { a.href = data.signedUrl; a.textContent = "📎 Ver foto de la factura"; }
      else if (a) a.textContent = "No se pudo abrir la foto";
    }
  }

  async function pagar(form) {
    const f = new FormData(form), btn = form.querySelector("[type=submit]");
    if (btn.disabled) return;
    const monto = r2(f.get("monto")), max = parseFloat(form.elements.monto.dataset.max);
    if (!(monto > 0 && monto <= max)) { alert(`Escribe cuánto pagaste (hasta ${dinero(max)}).`); form.elements.monto.focus(); return; }
    btn.disabled = true;
    const { error } = await sb.rpc("pagar_compra", { p_compra_id: Number(form.dataset.id), p_cuenta_id: Number(f.get("cuenta")), p_monto: monto, p_fecha: f.get("fecha") });
    btn.disabled = false;
    if (error) { alert("No se pudo guardar el pago: " + error.message); return; }
    await refrescar();
    verCompra(form.dataset.id);
  }

  async function anular(id) {
    const c = compras.find(x => String(x.id) === String(id));
    if (!c || !confirm(`¿Anular la compra #${c.id} de ${proveedorDe(c)} por ${dinero(c.total)}?\n\n• El dinero regresa a tu cuenta${c.sumo_stock ? "\n• Las unidades se restan del stock" : ""}\n• El costo vuelve al de antes, si no lo cambiaste después\n\nSi te equivocaste en algo, anúlala y luego toca "Repetir compra" para corregirla.`)) return;
    const { error } = await sb.rpc("anular_compra", { p_compra_id: Number(id) });
    if (error) { alert("No se pudo anular: " + error.message); return; }
    await refrescar();
    verCompra(id);
  }

  function repetir(id) {
    const c = compras.find(x => String(x.id) === String(id));
    if (!c) return;
    if (borrador && borrador.items.length && !confirm("Tienes otra compra a medias. ¿Reemplazarla por esta?")) return;
    cerrarModal();
    abrirForm({
      proveedor: proveedorDe(c), sumar: c.sumo_stock,
      items: (c.compra_items || []).filter(i => producto(i.producto_id)).map(i => ({ id: i.producto_id, cantidad: String(i.cantidad), total: r2(i.subtotal).toFixed(2), unit: String(Math.round(i.subtotal / i.cantidad * 10000) / 10000), ultimo: "total" }))
    });
    guardarBorrador();
  }

  // ---------- eventos ----------
  function setup() {
    const sec = document.getElementById("sectionCompras");
    if (!sec || !(registra() || permiso("compras", "ver"))) return;
    document.getElementById("gastosAvisoCompras").classList.toggle("hidden", !registra());
    try { borrador = JSON.parse(localStorage.getItem(BORRADOR)) || null; } catch (e) {}
    document.getElementById("compraNuevaBtn").addEventListener("click", () => abrirForm());
    document.getElementById("comprasRefrescarBtn").addEventListener("click", cargar);
    sec.addEventListener("click", (e) => {
      let b;
      if ((b = e.target.closest("[data-compra-ver]"))) return void verCompra(b.dataset.compraVer);
      if ((b = e.target.closest("[data-compras-filtro]"))) { filtro.estado = b.dataset.comprasFiltro; render(); return; }
      if (e.target.closest("[data-compra-seguir]")) return abrirForm();
      if (e.target.closest("[data-compra-volver]")) { vista = "lista"; render(); return; }
      if ((b = e.target.closest("[data-compra-agregar]"))) return agregar(b.dataset.compraAgregar);
      if (e.target.closest("[data-rapido-abrir]")) return abrirRapido();
      if (e.target.closest("[data-rapido-cerrar]")) return cerrarRapido();
      if (e.target.closest("[data-rapido-crear]")) return void crearRapido();
      if ((b = e.target.closest("[data-ci-quitar]"))) {
        const caja = b.closest("[data-ci]");
        borrador.items = borrador.items.filter(i => String(i.id) !== caja.dataset.ci);
        caja.remove(); actualizarPago(); guardarBorrador(); return;
      }
      if (e.target.closest("[data-compra-descartar]")) {
        if (borrador.items.length && !confirm("¿Borrar lo que llevas de esta compra?")) return;
        borrador = null; foto = null; guardarBorrador(); vista = "lista"; render();
      }
    });
    sec.addEventListener("input", (e) => {
      const t = e.target;
      if (t.matches("[data-decimal]")) normalizarDecimal(t);
      if (t.id === "comprasBuscar") { filtro.texto = t.value; renderFilas(); return; }
      if (t.id === "compraBuscarProd") { buscarProductos(t.value); return; }
      if (t.dataset.ciCampo) { editarItem(t.closest("[data-ci]"), t.dataset.ciCampo, t.value); return; }
      if (t.name === "compraPago") borrador.pago = t.value;
      else if (t.dataset.cb) borrador[t.dataset.cb] = t.type === "checkbox" ? t.checked : t.value;
      else return;
      if (t.dataset.cb === "sumar") borrador.items.forEach(pintarEfecto);
      actualizarPago();
      guardarBorrador();
    });
    sec.addEventListener("change", (e) => { if (e.target.id === "compraFoto") foto = e.target.files[0] || null; });
    sec.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || !e.target.closest("#compraForm") || e.target.tagName !== "INPUT") return;
      e.preventDefault();   // Enter no guarda la compra por accidente
      if (e.target.id === "compraBuscarProd") { const p = document.querySelector("[data-compra-agregar]"); if (p) agregar(p.dataset.compraAgregar); else if (permiso("productos", "editar")) abrirRapido(); }
      if (e.target.dataset.rp) crearRapido();
    });
    sec.addEventListener("submit", (e) => { e.preventDefault(); if (e.target.id === "compraForm") guardar(); });
    const modal = document.getElementById("compraModal");
    modal.addEventListener("input", (e) => { if (e.target.matches("[data-decimal]")) normalizarDecimal(e.target); });
    modal.addEventListener("submit", (e) => { e.preventDefault(); if (e.target.id === "compraPagoForm") pagar(e.target); });
    modal.addEventListener("click", (e) => {
      let b;
      if (e.target === modal || e.target.closest("[data-close-modal='compraModal']")) return cerrarModal();
      if ((b = e.target.closest("[data-compra-anular]"))) return void anular(b.dataset.compraAnular);
      if ((b = e.target.closest("[data-compra-repetir]"))) repetir(b.dataset.compraRepetir);
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarModal(); });
    cargar();
  }

  function abrir() { render(); cargar(); }

  window.ComprasAdmin = { setup, abrir, cargar, render, porPagar };
})();
