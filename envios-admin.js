// =====================================================================
// SISTEMA TIFFANY · FASE 15: TARIFAS DE ENVÍO
// Ventana para cambiar lo que la tienda le muestra al cliente como envío
// aproximado. Los cálculos están en envio.js; el envío de cada pedido se
// agrega en pedidos-admin.js.
// =====================================================================
(function () {
  const E = window.EnvioTiffany;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Página pública de Servientrega Ecuador para cotizar a mano
  const COTIZADOR = "https://www.servientrega.com.ec/Cotizador/Nacional";

  async function abrir() {
    await E.cargar(sb);
    const t = E.tarifas();
    const campo = (id, titulo, valor, ayuda) => `
      <label class="block space-y-1"><span class="font-semibold text-stone-700">${titulo}</span>
        <input id="${id}" type="number" min="0" step="0.01" value="${valor ?? ""}" class="w-full border border-stone-200 rounded-lg p-2">
        ${ayuda ? `<span class="block text-[11px] text-stone-400">${ayuda}</span>` : ""}</label>`;
    const capa = document.createElement("div");
    capa.id = "tarifasEnvioModal";
    capa.className = "fixed inset-0 overflow-y-auto bg-stone-900/60 backdrop-blur-sm flex items-center justify-center p-4";
    capa.style.zIndex = "70";
    capa.innerHTML = `
      <form role="dialog" aria-modal="true" aria-labelledby="teTitulo" class="bg-white rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-3 text-xs max-h-[92vh] overflow-y-auto">
        <div>
          <h3 id="teTitulo" class="text-base font-bold text-stone-900">🚚 Tarifas de envío</h3>
          <p class="text-stone-500 mt-1">Es lo que ve el cliente en la tienda como envío aproximado.</p>
        </div>
        <div class="grid grid-cols-2 gap-3">
          ${campo("teGye", "Dentro de Guayaquil ($)", t.guayaquil)}
          ${campo("teProv", "Fuera de Guayaquil ($)", t.provincias)}
        </div>
        ${campo("teEsp", "Destinos especiales ($)", t.especial, "Déjalo vacío para que diga \"Por confirmar\".")}
        <label class="block space-y-1"><span class="font-semibold text-stone-700">¿Cuáles son destinos especiales?</span>
          <textarea id="teLista" rows="2" class="w-full border border-stone-200 rounded-lg p-2">${esc(t.especiales.join(", "))}</textarea>
          <span class="block text-[11px] text-stone-400">Provincias o ciudades, separadas por coma.</span></label>
        ${campo("teMax", "Caja pesada: desde cuántas unidades", t.unidades_max, "Desde esa cantidad el envío sale \"Por confirmar\". Pon 0 para no usarlo.")}
        <a href="${COTIZADOR}" target="_blank" rel="noopener" class="inline-block text-pink-700 font-bold hover:underline">Abrir cotizador de Servientrega ↗</a>
        <div class="flex justify-end gap-2 pt-2 border-t border-stone-100">
          <button type="button" data-te-cerrar class="px-3 py-2 text-stone-500 font-semibold">Cerrar</button>
          <button type="submit" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar tarifas</button>
        </div>
      </form>`;
    const v = (id) => capa.querySelector("#" + id).value.trim();
    const cerrar = () => capa.remove();
    capa.addEventListener("click", (e) => { if (e.target === capa || e.target.closest("[data-te-cerrar]")) cerrar(); });
    capa.querySelector("form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (v("teGye") === "" || v("teProv") === "") { alert("Escribe el valor para Guayaquil y para fuera de Guayaquil."); return; }
      const nuevas = E.limpiar({ guayaquil: v("teGye"), provincias: v("teProv"), especial: v("teEsp"), especiales: v("teLista").split(/[,\n]/), unidades_max: v("teMax") || 0 });
      const btn = e.target.querySelector("[type=submit]");
      btn.disabled = true; btn.textContent = "Guardando…";
      const { error } = await sb.from("config_tienda").upsert({ clave: "envio", valor: nuevas, actualizado_en: new Date().toISOString() });
      btn.disabled = false; btn.textContent = "Guardar tarifas";
      if (error) { alert("No se pudieron guardar: " + error.message + "\n\nSi es la primera vez, corre fase15_envios.sql en Supabase."); return; }
      E.usar(nuevas);
      cerrar();
      alert("Listo. La tienda ya muestra estas tarifas.");
    });
    document.body.appendChild(capa);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const b = document.getElementById("tarifasEnvioBtn");
    if (b) b.addEventListener("click", abrir);
  });
  window.EnviosAdmin = { abrir, COTIZADOR };
})();
