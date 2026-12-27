// =====================================================================
// SISTEMA TIFFANY · FASE 3: STOCK
// Conteo inicial, ingresos de mercadería, ajustes, historial y alertas.
// El stock vive en la tabla privada "inventario" y solo cambia registrando
// un movimiento en "movimientos_stock" (Supabase hace la suma).
// Usa las variables globales de admin.html: sb y products.
// =====================================================================
(function () {
  let inventario = {};        // producto_id -> fila de inventario
  let listo = false;          // false si falta correr fase3_stock.sql
  let cargado = false;
  const filtro = { texto: "", tipo: "todos" };

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nombre = (p) => p.titulo || p.title || "Sin título";
  const categoria = (p) => p.categoria || p.category || "";
  const fechaHora = (s) => new Date(s).toLocaleString("es-EC", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const TIPOS_MOV = {
    ingreso:    { nombre: "Ingreso",    clase: "bg-emerald-100 text-emerald-800" },
    venta:      { nombre: "Venta",      clase: "bg-pink-100 text-pink-800" },
    devolucion: { nombre: "Devolución", clase: "bg-sky-100 text-sky-800" },
    ajuste:     { nombre: "Ajuste",     clase: "bg-amber-100 text-amber-800" },
    conteo:     { nombre: "Conteo",     clase: "bg-stone-200 text-stone-700" }
  };

  function estadoDe(p) {
    const inv = inventario[p.id];
    if (!inv) return p.disponible === false ? "oculto" : "sin";   // agotado desde antes, sin conteo
    if (inv.stock <= 0) return p.disponible === false ? "agotado" : "contar"; // activado sin cantidad: falta contarlo
    if (inv.stock <= inv.stock_minimo) return "bajo";
    return "ok";
  }

  function resumen() {
    const lista = (typeof products === "undefined" ? [] : products);
    let bajo = 0, agotados = 0, controlados = 0, unidades = 0, porContar = 0;
    lista.forEach(p => {
      const e = estadoDe(p);
      if (e === "oculto") { agotados++; return; }
      if (e === "sin") return;
      controlados++;
      unidades += Math.max(0, inventario[p.id].stock);
      if (e === "bajo") bajo++;
      if (e === "contar") porContar++;
      if (e === "agotado") agotados++;
    });
    return { total: lista.length, controlados, bajo, agotados, unidades, porContar, listo };
  }

  async function cargar() {
    if (typeof sb === "undefined" || !sb) return;
    const { data, error } = await sb.from("inventario").select("*");
    const aviso = document.getElementById("stockAviso");
    if (error) {
      listo = false;
      aviso.textContent = "Falta un paso: corre fase3_stock.sql en Supabase para activar el control de stock.";
      aviso.classList.remove("hidden");
    } else {
      listo = true;
      inventario = {};
      (data || []).forEach(r => { inventario[r.producto_id] = r; });
      aviso.classList.add("hidden");
    }
    cargado = true;
    render();
    if (window.SistemaPanel) window.SistemaPanel.render();
  }

  function render() {
    const tbody = document.getElementById("stockTabla");
    if (!tbody) return;
    const r = resumen();

    const badge = document.getElementById("stockBadge");
    if (badge) {
      const n = r.bajo + r.agotados;
      badge.textContent = n;
      badge.classList.toggle("hidden", n === 0);
      badge.title = `${r.bajo} con stock bajo, ${r.agotados} agotados`;
    }

    const k = (t, v, d, c = "") => `<div class="kpi"><div class="kpi-titulo">${t}</div><div class="kpi-valor ${c}">${v}</div><div class="text-[11px] text-stone-500 mt-1">${d}</div></div>`;
    document.getElementById("stockKpis").innerHTML =
      k("Con control de stock", r.controlados, `de ${r.total} productos`) +
      k("Stock bajo", r.bajo, "en el mínimo o menos", r.bajo ? "text-amber-700" : "") +
      k("Agotados", r.agotados, "ocultos en la tienda", r.agotados ? "text-red-600" : "") +
      k("Unidades en bodega", r.unidades.toLocaleString("es-EC"), "suma de todo el stock");

    const ocultos = (products || []).filter(p => estadoDe(p) === "oculto").length;
    const agotCtrl = r.agotados - ocultos;
    const filtros = [["todos", "Todos", r.total], ["bajo", "Stock bajo", r.bajo], ["agotado", "Agotados", r.agotados], ["ok", "Con stock", r.controlados - r.bajo - agotCtrl - r.porContar], ["contar", "Por contar", r.porContar], ["sin", "Sin control", r.total - r.controlados - ocultos]];
    document.getElementById("stockFiltros").innerHTML = filtros.map(([id, n, c]) =>
      `<button type="button" data-stock-filtro="${id}" class="px-3 py-1.5 rounded-lg whitespace-nowrap ${filtro.tipo === id ? "bg-pink-600 text-white font-bold" : "text-stone-600 hover:text-stone-900"}">${n} <span class="opacity-70">${c}</span></button>`).join("");

    const t = filtro.texto.trim().toLowerCase();
    const orden = { agotado: 0, oculto: 0, contar: 1, bajo: 1, ok: 2, sin: 3 };
    const lista = (products || [])
      .filter(p => filtro.tipo === "todos" || estadoDe(p) === filtro.tipo || (filtro.tipo === "agotado" && estadoDe(p) === "oculto"))
      .filter(p => !t || (nombre(p) + " " + categoria(p)).toLowerCase().includes(t))
      .sort((a, b) => (orden[estadoDe(a)] - orden[estadoDe(b)]) || nombre(a).localeCompare(nombre(b), "es"));

    if (!lista.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-stone-400">${cargado ? "Ningún producto en este filtro." : "Cargando stock…"}</td></tr>`;
      return;
    }

    const colores = {
      ok: "bg-emerald-100 text-emerald-800 border-emerald-200",
      bajo: "bg-amber-100 text-amber-800 border-amber-300",
      agotado: "bg-red-100 text-red-700 border-red-200",
      sin: "bg-stone-100 text-stone-400 border-stone-200",
      contar: "bg-sky-50 text-sky-700 border-sky-200 text-[10px]",
      oculto: "bg-red-50 text-red-600 border-red-200 text-[10px]"
    };
    tbody.innerHTML = lista.map(p => {
      const inv = inventario[p.id];
      const e = estadoDe(p);
      const id = esc(p.id);
      const K = window.CombosAdmin;
      if (!inv && K && K.esCombo(p.id)) {
        const n = K.armables(p.id);
        const partes = K.receta(p.id).map(c => { const q = products.find(x => String(x.id) === String(c.producto_id)); return `${c.cantidad}× ${nombre(q) || c.producto_id}`; }).join(", ");
        return `
        <tr class="hover:bg-stone-50/80">
          <td class="py-2 px-4">
            <div class="font-bold text-stone-900 max-w-xs truncate" title="${esc(nombre(p))}">🎁 ${esc(nombre(p))}</div>
            <div class="text-[10px] text-stone-500 max-w-xs truncate" title="${esc(partes)}">Lleva: ${esc(partes)}</div>
            ${p.disponible === false ? `<span class="text-[10px] text-red-600 font-semibold">Oculto en la tienda</span>` : ""}
          </td>
          <td class="py-2 px-4 text-stone-500">${esc(categoria(p))}</td>
          <td class="py-2 px-4 text-center">
            <span class="inline-block min-w-[3rem] px-2 py-1 rounded-lg border font-extrabold text-sm ${n === undefined ? colores.sin : n <= 0 ? colores.agotado : "bg-violet-50 text-violet-800 border-violet-200"}" title="Combos que se pueden armar con el stock de sus productos">${n === undefined ? "—" : n}</span>
          </td>
          <td class="py-2 px-4 text-center text-stone-300">—</td>
          <td class="py-2 px-4 text-[10px] text-stone-500" colspan="2">Combo: se descuenta de los productos que lleva${n !== undefined ? ` · alcanza para <b>${n}</b>` : ""}</td>
        </tr>`;
      }
      return `
        <tr class="hover:bg-stone-50/80">
          <td class="py-2 px-4">
            <div class="font-bold text-stone-900 max-w-xs truncate" title="${esc(nombre(p))}">${esc(nombre(p))}</div>
            ${p.disponible === false ? `<span class="text-[10px] text-red-600 font-semibold">Oculto en la tienda</span>` : ""}
          </td>
          <td class="py-2 px-4 text-stone-500">${esc(categoria(p))}</td>
          <td class="py-2 px-4 text-center">
            <span class="inline-block min-w-[3rem] px-2 py-1 rounded-lg border font-extrabold text-sm ${colores[e]}">${e === "contar" ? "Por contar" : inv ? inv.stock : (e === "oculto" ? "Agotado" : "—")}</span>
          </td>
          <td class="py-2 px-4 text-center">
            ${inv ? `<input type="number" min="0" value="${inv.stock_minimo}" data-stock-minimo="${id}" ${puede("contar") ? "" : "disabled"} class="w-14 border border-stone-200 rounded-lg p-1 text-center">` : `<span class="text-stone-300">—</span>`}
          </td>
          <td class="py-2 px-4">
            <div class="flex items-center gap-1 ${puede("contar") ? "" : "hidden"}">
              <input type="number" min="0" placeholder="${inv ? "Hay…" : "Cantidad"}" title="${inv ? "Escribe cuántos hay" : "Escribe la cantidad, o déjalo vacío para activarlo y contarlo después"}" data-stock-conteo="${id}" class="w-20 border border-stone-200 rounded-lg p-1.5 text-center">
              <button type="button" data-stock-guardar="${id}" class="px-2 py-1.5 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">${inv ? "Ajustar" : "Activar"}</button>
            </div>
          </td>
          <td class="py-2 px-4 text-right whitespace-nowrap">
            <button type="button" data-stock-ingreso="${id}" class="${puede("ingresar") || puede("contar") ? "" : "hidden"} px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg font-bold">+ Ingreso</button>
            <button type="button" data-stock-historial="${id}" class="px-2 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg font-bold">Historial</button>
          </td>
        </tr>`;
    }).join("");
  }

  // ---------- acciones ----------
  async function registrar(productoId, tipo, cantidad, nota, extra) {
    if (!listo) { alert("Primero corre fase3_stock.sql en Supabase."); return false; }
    if (!cantidad && inventario[productoId]) return true;   // sin cambios
    const { data, error } = await sb.from("movimientos_stock")
      .insert([{ producto_id: productoId, tipo, cantidad, nota: nota || null, ...(extra || {}) }]).select().single();
    if (error) { alert("No se pudo guardar el stock: " + error.message); return false; }
    const inv = inventario[productoId] || (inventario[productoId] = { producto_id: productoId, stock_minimo: 3, agotado_auto: false });
    inv.stock = data.stock_resultante;
    // Si estaba agotado desde antes (oculto a mano) y ahora tiene stock, ofrecer mostrarlo
    const p = (products || []).find(x => String(x.id) === String(productoId));
    if (p && p.disponible === false && inv.stock > 0 &&
        confirm(`"${nombre(p)}" está oculto en la tienda. Ahora tiene ${inv.stock} unidades. ¿Mostrarlo otra vez a los clientes?`)) {
      const { error: e2 } = await sb.from("productos").update({ disponible: true }).eq("id", productoId);
      if (e2) alert("No se pudo mostrar el producto: " + e2.message); else p.disponible = true;
    }
    // La tienda puede haber cambiado a agotado/disponible: refrescar productos
    if (typeof fetchProducts === "function") fetchProducts().then(render);
    return true;
  }

  async function guardarConteo(productoId) {
    const input = document.querySelector(`[data-stock-conteo="${CSS.escape(productoId)}"]`);
    if (input.value.trim() === "" && !inventario[productoId]) { await activarSinConteo(productoId); return; }
    const valor = parseInt(input.value);
    if (isNaN(valor) || valor < 0) { input.focus(); return; }
    const actual = inventario[productoId] ? inventario[productoId].stock : 0;
    const ok = await registrar(productoId, "conteo", valor - actual, inventario[productoId] ? `Conteo: había ${actual}, hay ${valor}` : "Conteo inicial");
    if (ok) render();
  }

  // Fijar la cantidad desde otra pantalla (Ventas y reportes → Costos)
  async function fijarStock(productoId, valor) {
    const v = parseInt(valor);
    if (isNaN(v) || v < 0) return false;
    const actual = inventario[productoId] ? inventario[productoId].stock : 0;
    if (inventario[productoId] && v === actual) return true;
    const ok = await registrar(productoId, "conteo", v - actual, inventario[productoId] ? `Conteo: había ${actual}, hay ${v}` : "Conteo inicial");
    if (ok) render();
    return ok;
  }

  async function quitarControl(productoId) {
    if (!inventario[productoId]) return true;
    const { error } = await sb.from("inventario").delete().eq("producto_id", productoId);
    if (error) { alert("No se pudo quitar el control de stock: " + error.message); return false; }
    // Si el sistema lo había ocultado por llegar a 0, se vuelve a mostrar en la tienda
    if (inventario[productoId].agotado_auto) await sb.from("productos").update({ disponible: true }).eq("id", productoId);
    delete inventario[productoId];
    render();
    if (typeof fetchProducts === "function") fetchProducts().then(render);
    return true;
  }

  // Activar el control sin poner cantidad: queda "Por contar" y NO se oculta de la tienda.
  // Cuando se cuente (tú o tu empleada) el stock queda bien. Si estaba oculto, se vuelve a mostrar al tener stock.
  async function activarSinConteo(productoId) {
    if (!listo) { alert("Primero corre fase3_stock.sql en Supabase."); return false; }
    const p = (products || []).find(x => String(x.id) === String(productoId));
    const fila = { producto_id: productoId, stock: 0, stock_minimo: 3, agotado_auto: !!(p && p.disponible === false) };
    const { error } = await sb.from("inventario").insert([fila]);
    if (error) { alert("No se pudo activar: " + error.message); return false; }
    inventario[productoId] = fila;
    render();
    return true;
  }

  async function guardarMinimo(productoId, valor) {
    const v = Math.max(0, parseInt(valor) || 0);
    const { error } = await sb.from("inventario").update({ stock_minimo: v }).eq("producto_id", productoId);
    if (error) { alert("No se pudo guardar el mínimo: " + error.message); return; }
    inventario[productoId].stock_minimo = v;
    render();
  }

  // Permisos (fase 10)
  const esAdmin = () => !window.esAdministrador || window.esAdministrador();
  const puede = (a) => !window.puedeHacer || window.puedeHacer("stock", a);

  // Foto de la factura: se achica y se guarda en la carpeta privada "facturas"
  async function subirFactura(archivo, productoId) {
    let blob = archivo;
    try {
      const img = await createImageBitmap(archivo);
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.8)) || archivo;
    } catch (e) {}
    const hoy = new Date().toISOString().slice(0, 10);
    const ruta = `${hoy}/${String(productoId).replace(/[^a-z0-9_-]/gi, "").slice(0, 40)}-${Date.now()}.jpg`;
    const { error } = await sb.storage.from("facturas").upload(ruta, blob, { contentType: "image/jpeg" });
    if (error) { alert("No se pudo subir la foto: " + error.message + "\n\nSi es la primera vez, corre fase10_usuarios.sql en Supabase."); return null; }
    return ruta;
  }

  function abrirIngreso(productoId) {
    const p = products.find(x => String(x.id) === String(productoId));
    const inv = inventario[productoId];
    document.getElementById("stockModalTitulo").textContent = "Ingreso de mercadería";
    document.getElementById("stockModalBody").innerHTML = `
      <div class="bg-[#fdf3f8] rounded-xl p-3"><div class="font-bold text-stone-900">${esc(nombre(p))}</div>
        <div class="text-stone-500">Stock actual: <b>${inv ? inv.stock : "sin control"}</b></div></div>
      <form id="stockIngresoForm" class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <label class="space-y-1"><span class="font-semibold text-stone-700">Tipo</span>
            <select name="tipo" class="w-full border border-stone-200 rounded-lg p-2">
              <option value="ingreso">Ingreso (compra / llegó mercadería)</option>
              ${puede("contar") ? `<option value="ajuste_menos">Salida (dañado, regalo, uso propio)</option>` : ""}
            </select></label>
          <label class="space-y-1"><span class="font-semibold text-stone-700">Unidades *</span>
            <input name="cantidad" type="number" min="1" required class="w-full border border-stone-200 rounded-lg p-2"></label>
        </div>
        <label class="block space-y-1"><span class="font-semibold text-stone-700">Nota</span>
          <input name="nota" placeholder="Ej.: proveedor, factura, motivo…" class="w-full border border-stone-200 rounded-lg p-2"></label>
        <label class="block space-y-1" data-solo-ingreso><span class="font-semibold text-stone-700">Foto de la factura <span class="font-normal text-stone-400">${esAdmin() ? "(opcional)" : "(si la tienes)"}</span></span>
          <input name="foto" type="file" accept="image/*" capture="environment" class="w-full border border-stone-200 rounded-lg p-2 bg-white">
          <span class="text-[10px] text-stone-500">${esAdmin() ? "Queda guardada en privado con el ingreso." : "El administrador la revisa después."}</span></label>
        <div class="flex justify-end"><button type="submit" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar</button></div>
      </form>`;
    const formIng = document.getElementById("stockIngresoForm");
    formIng.querySelector("[name=tipo]").addEventListener("change", (e) => {
      formIng.querySelector("[data-solo-ingreso]").classList.toggle("hidden", e.target.value !== "ingreso");
    });
    formIng.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const n = Math.abs(parseInt(f.get("cantidad")) || 0);
      if (!n) return;
      const salida = f.get("tipo") === "ajuste_menos";
      const btn = ev.target.querySelector("[type=submit]");
      let extra = null;
      const archivo = f.get("foto");
      if (!salida && !esAdmin() && !(archivo && archivo.size) && !confirm("Este ingreso no tiene foto de la factura. El administrador lo verá marcado como \"Sin foto de factura\".\n\n¿Guardarlo así?")) return;
      if (!salida && archivo && archivo.size) {
        btn.disabled = true; btn.textContent = "Subiendo foto…";
        const ruta = await subirFactura(archivo, productoId);
        btn.disabled = false; btn.textContent = "Guardar";
        if (!ruta) return;
        extra = { foto_factura: ruta };
      }
      const ok = await registrar(productoId, salida ? "ajuste" : "ingreso", salida ? -n : n, String(f.get("nota") || "").trim(), extra);
      if (ok) { cerrar(); render(); }
    });
    abrir();
  }

  async function abrirHistorial(productoId) {
    const p = productoId ? products.find(x => String(x.id) === String(productoId)) : null;
    document.getElementById("stockModalTitulo").textContent = p ? "Historial · " + nombre(p) : "Últimos movimientos de stock";
    document.getElementById("stockModalBody").innerHTML = `<p class="text-stone-400">Cargando…</p>`;
    abrir();
    let q = sb.from("movimientos_stock").select("*").order("fecha", { ascending: false }).limit(150);
    if (productoId) q = q.eq("producto_id", productoId);
    const { data, error } = await q;
    if (error) { document.getElementById("stockModalBody").innerHTML = `<p class="text-red-600">No se pudo cargar: ${esc(error.message)}</p>`; return; }
    const nombres = {};
    products.forEach(x => { nombres[x.id] = nombre(x); });
    const filas = (data || []).map(m => {
      const t = TIPOS_MOV[m.tipo] || { nombre: m.tipo, clase: "bg-stone-100" };
      return `
        <div class="flex items-center gap-2 p-2 rounded-lg border border-stone-100">
          <span class="text-stone-400 whitespace-nowrap w-24">${esc(fechaHora(m.fecha))}</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${t.clase}">${t.nombre}</span>
          <span class="flex-1 truncate text-stone-700">${p ? "" : `<b>${esc(nombres[m.producto_id] || m.producto_id)}</b> · `}${esc(m.nota || "")}${m.creado_por ? ` <span class="text-stone-400">· ${esc(m.creado_por)}</span>` : ""}${m.foto_factura ? ` <span title="Tiene foto de factura">📎</span>` : ""}</span>
          <span class="font-extrabold ${m.cantidad >= 0 ? "text-emerald-700" : "text-red-600"}">${m.cantidad > 0 ? "+" : ""}${m.cantidad}</span>
          <span class="text-stone-500 w-12 text-right">= ${m.stock_resultante ?? "-"}</span>
        </div>`;
    }).join("");
    document.getElementById("stockModalBody").innerHTML = `
      <div class="space-y-1.5">${filas || `<p class="text-stone-400">Todavía no hay movimientos.</p>`}</div>
      ${p && inventario[productoId] ? `
        <div class="pt-3 border-t border-stone-100 flex justify-between items-center">
          <span class="text-stone-500">¿Ya no quieres controlar el stock de este producto?</span>
          <button type="button" id="stockQuitarControl" class="solo-admin px-3 py-1.5 text-red-600 hover:bg-red-50 rounded-lg font-bold">Quitar control</button>
        </div>` : ""}`;
    const quitar = document.getElementById("stockQuitarControl");
    if (quitar) quitar.addEventListener("click", async () => {
      if (!confirm(`¿Dejar de controlar el stock de ${nombre(p)}? El historial se conserva.`)) return;
      const { error: err } = await sb.from("inventario").delete().eq("producto_id", productoId);
      if (err) { alert("No se pudo: " + err.message); return; }
      delete inventario[productoId];
      cerrar(); render();
    });
  }

  function abrir() { document.getElementById("stockModal").classList.remove("hidden"); if (window.lucide) window.lucide.createIcons(); }
  function cerrar() { document.getElementById("stockModal").classList.add("hidden"); }

  function setup() {
    document.getElementById("stockBuscar").addEventListener("input", (e) => { filtro.texto = e.target.value; render(); });
    document.getElementById("stockFiltros").addEventListener("click", (e) => {
      const b = e.target.closest("[data-stock-filtro]");
      if (b) { filtro.tipo = b.dataset.stockFiltro; render(); }
    });
    document.getElementById("stockRefrescarBtn").addEventListener("click", cargar);
    document.getElementById("stockMovimientosBtn").addEventListener("click", () => abrirHistorial(null));
    const tabla = document.getElementById("stockTabla");
    tabla.addEventListener("click", (e) => {
      const g = e.target.closest("[data-stock-guardar]");
      if (g) return guardarConteo(g.dataset.stockGuardar);
      const i = e.target.closest("[data-stock-ingreso]");
      if (i) return abrirIngreso(i.dataset.stockIngreso);
      const h = e.target.closest("[data-stock-historial]");
      if (h) return abrirHistorial(h.dataset.stockHistorial);
    });
    tabla.addEventListener("keydown", (e) => {
      const c = e.target.closest("[data-stock-conteo]");
      if (c && e.key === "Enter") { e.preventDefault(); guardarConteo(c.dataset.stockConteo); }
    });
    tabla.addEventListener("change", (e) => {
      const m = e.target.closest("[data-stock-minimo]");
      if (m) guardarMinimo(m.dataset.stockMinimo, m.value);
    });
    const modal = document.getElementById("stockModal");
    modal.addEventListener("click", (e) => { if (e.target === modal) cerrar(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrar(); });
    cargar();
  }

  window.StockAdmin = { setup, cargar, render, resumen, fijarStock, quitarControl, getStock: (id) => inventario[id] ? inventario[id].stock : undefined, estaCargado: () => cargado };
})();
