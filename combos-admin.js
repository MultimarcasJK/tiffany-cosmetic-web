// =====================================================================
// SISTEMA TIFFANY · COMBOS (fase 14)
// Cada combo tiene su "receta" (productos y cantidades). Al venderlo,
// Supabase descuenta el stock de cada producto que lleva (no del combo)
// y lo marca Agotado solo si le falta alguno. Aquí: el editor de la
// receta dentro de "Editar producto", y cuántos combos se pueden armar.
// =====================================================================
(function () {
  let recetas = {};       // combo_id -> [{ producto_id, cantidad }]
  let listo = false;
  let edicion = [];       // receta que se está editando en el formulario
  let comboEditando = null;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => "$" + (parseFloat(n) || 0).toFixed(2);
  const lista = () => (typeof products !== "undefined" && Array.isArray(products)) ? products : [];
  const prod = (id) => lista().find(p => String(p.id) === String(id));
  const nombre = (p) => p ? (p.titulo || p.title || p.nombre || p.id) : "";
  const detal = (p) => parseFloat(p && (p.precio_unitario ?? p.price)) || 0;
  const costoDe = (id) => window.ReportesAdmin && window.ReportesAdmin.getCosto ? window.ReportesAdmin.getCosto(id) : undefined;
  const stockDe = (id) => window.StockAdmin && window.StockAdmin.getStock ? window.StockAdmin.getStock(id) : undefined;

  async function cargar() {
    if (typeof sb === "undefined" || !sb) return;
    const { data, error } = await sb.from("combo_componentes").select("*");
    listo = !error;
    recetas = {};
    (data || []).forEach(r => { (recetas[r.combo_id] = recetas[r.combo_id] || []).push({ producto_id: r.producto_id, cantidad: r.cantidad }); });
    if (window.StockAdmin && window.StockAdmin.render) window.StockAdmin.render();
  }

  const esCombo = (id) => !!(recetas[id] && recetas[id].length);
  const receta = (id) => recetas[id] || [];

  // Cuántos combos se pueden armar con el stock actual (undefined = ningún producto tiene control)
  function armables(id) {
    let min;
    receta(id).forEach(c => {
      const s = stockDe(c.producto_id);
      if (s === undefined) return;
      const n = Math.floor(Math.max(0, s) / c.cantidad);
      min = min === undefined ? n : Math.min(min, n);
    });
    return min;
  }

  // Suma de precios y costos de lo que lleva
  function totales(items) {
    let separado = 0, costo = 0, sinCosto = 0;
    items.forEach(c => {
      const p = prod(c.producto_id);
      separado += detal(p) * c.cantidad;
      const k = costoDe(c.producto_id);
      if (k === undefined) sinCosto++; else costo += k * c.cantidad;
    });
    return { separado: Math.round(separado * 100) / 100, costo: Math.round(costo * 100) / 100, sinCosto };
  }
  function costoCombo(id) {
    if (!esCombo(id)) return undefined;
    const t = totales(receta(id));
    return t.sinCosto ? undefined : t.costo;
  }

  // ---------- editor dentro de "Editar producto" ----------
  function abrirEditor(comboId) {
    comboEditando = comboId || null;
    edicion = receta(comboId).map(c => ({ ...c }));
    const caja = document.getElementById("comboEditor");
    if (!caja) return;
    const chk = document.getElementById("comboEsCombo");
    chk.checked = edicion.length > 0;
    document.getElementById("comboAviso").classList.toggle("hidden", listo);
    document.getElementById("comboLista").innerHTML = lista()
      .filter(p => String(p.id) !== String(comboId))
      .map(p => `<option value="${esc(nombre(p))}">${dinero(detal(p))}</option>`).join("");
    pintar();
  }

  function pintar() {
    const on = document.getElementById("comboEsCombo").checked;
    document.getElementById("comboCuerpo").classList.toggle("hidden", !on);
    if (!on) return;
    document.getElementById("comboItems").innerHTML = edicion.length ? edicion.map((c, i) => {
      const p = prod(c.producto_id), s = stockDe(c.producto_id), k = costoDe(c.producto_id);
      return `
        <div class="flex items-center gap-2 bg-white border border-[#e9bfdf] rounded-lg px-2 py-1.5">
          <input type="number" min="1" step="1" value="${c.cantidad}" data-combo-cant="${i}" class="w-12 border border-stone-200 rounded p-1 text-center font-bold">
          <div class="flex-1 min-w-0"><div class="font-semibold text-stone-800 truncate">${esc(nombre(p) || c.producto_id)}</div>
            <div class="text-[10px] text-stone-500">${dinero(detal(p))} c/u · costo ${k !== undefined ? dinero(k) : "sin cargar"} · stock ${s !== undefined ? s : "sin control"}</div></div>
          <button type="button" data-combo-quitar="${i}" class="p-1 text-stone-400 hover:text-red-600" title="Quitar">✕</button>
        </div>`;
    }).join("") : `<p class="text-stone-400 text-[11px]">Agrega los productos que trae el combo.</p>`;
    resumen();
  }

  function resumen() {
    const box = document.getElementById("comboResumen");
    if (!box) return;
    if (!edicion.length) { box.innerHTML = ""; return; }
    const t = totales(edicion);
    const precio = parseFloat(document.getElementById("editPrice").value) || 0;
    const ahorro = t.separado - precio;
    const g = precio - t.costo;
    const n = (() => { let m; edicion.forEach(c => { const s = stockDe(c.producto_id); if (s === undefined) return; const k = Math.floor(Math.max(0, s) / c.cantidad); m = m === undefined ? k : Math.min(m, k); }); return m; })();
    box.innerHTML = `
      <div class="grid grid-cols-2 gap-2">
        <div class="bg-white rounded-lg border border-stone-200 p-2"><div class="text-[10px] text-stone-500">Por separado</div><div class="font-bold text-stone-900">${dinero(t.separado)}</div>
          ${precio && ahorro > 0.009 ? `<div class="text-[10px] text-emerald-700 font-semibold">el cliente ahorra ${dinero(ahorro)}</div>` : precio && ahorro < -0.009 ? `<div class="text-[10px] text-amber-700 font-semibold">el combo sale ${dinero(-ahorro)} más caro</div>` : ""}</div>
        <div class="bg-white rounded-lg border border-stone-200 p-2"><div class="text-[10px] text-stone-500">🔒 Costo del combo</div><div class="font-bold text-stone-900">${dinero(t.costo)}</div>
          ${t.sinCosto ? `<div class="text-[10px] text-amber-700">${t.sinCosto} sin costo cargado</div>` : `<button type="button" id="comboUsarCosto" class="text-[10px] text-pink-700 font-bold underline">usar como costo</button>`}</div>
        <div class="bg-white rounded-lg border border-stone-200 p-2"><div class="text-[10px] text-stone-500">🔒 Ganancia (precio unitario)</div>
          <div class="font-bold ${g < 0 ? "text-red-600" : "text-emerald-700"}">${precio ? dinero(g) : "—"}</div>
          <div class="text-[10px] text-stone-500">${precio && t.costo ? Math.round(g / t.costo * 100) + "% sobre el costo" : ""}</div></div>
        <div class="bg-white rounded-lg border border-stone-200 p-2"><div class="text-[10px] text-stone-500">Se pueden armar</div><div class="font-bold text-stone-900">${n !== undefined ? n : "—"}</div>
          <div class="text-[10px] text-stone-500">${n !== undefined ? "con el stock de hoy" : "sus productos no tienen control de stock"}</div></div>
      </div>`;
  }

  function agregarDesdeInput() {
    const inp = document.getElementById("comboBuscar");
    const txt = inp.value.trim().toLowerCase();
    if (!txt) return;
    const p = lista().find(x => window.textoPlano(nombre(x)) === window.textoPlano(txt)) || lista().find(x => window.coincideBusqueda(nombre(x), txt));
    if (!p) { alert("No encontré ese producto. Escríbelo como sale en la lista."); return; }
    if (String(p.id) === String(comboEditando)) { alert("Un combo no puede llevarse a sí mismo."); return; }
    if (esCombo(p.id)) { alert("Ese producto también es un combo. Agrega mejor los productos sueltos que trae."); return; }
    const cant = Math.max(1, parseInt(document.getElementById("comboCant").value) || 1);
    const ya = edicion.find(c => String(c.producto_id) === String(p.id));
    if (ya) ya.cantidad += cant; else edicion.push({ producto_id: p.id, cantidad: cant });
    inp.value = ""; document.getElementById("comboCant").value = 1;
    pintar();
    inp.focus();
  }

  // Si quedó sin costo y la receta tiene todos los costos, se usa el del combo
  function costoSugerido() {
    if (!document.getElementById("comboEsCombo").checked || !edicion.length) return null;
    const t = totales(edicion);
    return t.sinCosto ? null : t.costo;
  }

  // Se llama después de guardar el producto
  async function guardarDe(comboId) {
    if (!listo || !comboId) return {};
    const on = document.getElementById("comboEsCombo").checked;
    const nueva = on ? edicion : [];
    const antes = receta(comboId);
    const igual = JSON.stringify([...antes].sort((a, b) => String(a.producto_id).localeCompare(String(b.producto_id))))
               === JSON.stringify([...nueva].map(c => ({ producto_id: c.producto_id, cantidad: c.cantidad })).sort((a, b) => String(a.producto_id).localeCompare(String(b.producto_id))));
    if (igual) return {};
    const quitar = antes.filter(a => !nueva.some(n => String(n.producto_id) === String(a.producto_id))).map(a => a.producto_id);
    if (quitar.length) {
      const { error } = await sb.from("combo_componentes").delete().eq("combo_id", comboId).in("producto_id", quitar);
      if (error) return { error };
    }
    if (nueva.length) {
      const { error } = await sb.from("combo_componentes").upsert(nueva.map(c => ({ combo_id: comboId, producto_id: c.producto_id, cantidad: c.cantidad })));
      if (error) return { error };
    }
    if (nueva.length) recetas[comboId] = nueva.map(c => ({ producto_id: c.producto_id, cantidad: c.cantidad })); else delete recetas[comboId];
    return {};
  }

  function setup() {
    const caja = document.getElementById("comboEditor");
    if (!caja) return;
    document.getElementById("comboEsCombo").addEventListener("change", (e) => {
      // Al marcarlo, la categoría pasa sola a la de combos (la que ya usas, p. ej. "COMBOS")
      if (e.target.checked) {
        const cat = document.getElementById("editCategory");
        if (cat && !/combo/i.test(cat.value)) {
          const existente = [...new Set(lista().map(p => p.categoria || p.category || "").filter(c => /^combos?$/i.test(c.trim())))];
          cat.value = existente[0] || "COMBOS";
        }
      }
      pintar();
    });
    document.getElementById("comboAgregar").addEventListener("click", agregarDesdeInput);
    document.getElementById("comboBuscar").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); agregarDesdeInput(); } });
    caja.addEventListener("click", (e) => {
      const q = e.target.closest("[data-combo-quitar]");
      if (q) { edicion.splice(+q.dataset.comboQuitar, 1); pintar(); return; }
      if (e.target.closest("#comboUsarCosto")) {
        const t = totales(edicion);
        document.getElementById("editCosto").value = t.costo.toFixed(2);
        if (window.actualizarMargenEdit) window.actualizarMargenEdit();
      }
    });
    caja.addEventListener("input", (e) => {
      const c = e.target.closest("[data-combo-cant]");
      if (c) { edicion[+c.dataset.comboCant].cantidad = Math.max(1, parseInt(c.value) || 1); resumen(); }
    });
    ["editPrice"].forEach(id => { const el = document.getElementById(id); if (el) el.addEventListener("input", resumen); });
    cargar();
  }

  window.CombosAdmin = { setup, cargar, esCombo, receta, armables, costoCombo, abrirEditor, guardarDe, costoSugerido, estaListo: () => listo };
})();
