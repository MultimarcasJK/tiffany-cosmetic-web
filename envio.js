// =====================================================================
// TIFFANY · COSTO APROXIMADO DE ENVÍO (lo usan la tienda y el sistema)
// Las tarifas se cambian en el sistema: Pedidos > Tarifas de envío.
// Si esa tabla aún no existe en Supabase, se usan las de POR_DEFECTO.
// =====================================================================
window.EnvioTiffany = (function () {
  const GUAYAQUIL = "Guayaquil (ciudad)";
  const RETIRO = "Retiro en el local"; // el cliente lo recoge: no paga envío
  const PROVINCIAS = ["Azuay", "Bolívar", "Cañar", "Carchi", "Chimborazo", "Cotopaxi", "El Oro", "Esmeraldas", "Galápagos", "Guayas",
    "Imbabura", "Loja", "Los Ríos", "Manabí", "Morona Santiago", "Napo", "Orellana", "Pastaza", "Pichincha", "Santa Elena",
    "Santo Domingo de los Tsáchilas", "Sucumbíos", "Tungurahua", "Zamora Chinchipe"];

  const POR_DEFECTO = {
    guayaquil: 3,              // dentro de Guayaquil
    provincias: 7,             // resto del país
    especial: null,            // destinos especiales; null = "por confirmar"
    especiales: ["Galápagos"], // provincias o ciudades
    unidades_max: 30           // desde esta cantidad la caja pesa más: "por confirmar"
  };
  let tarifas = { ...POR_DEFECTO };

  // Ciudades conocidas, para reconocer lo que la gente escribe a mano
  const CIUDADES = {
    quito: "Pichincha", cayambe: "Pichincha", sangolqui: "Pichincha", cuenca: "Azuay", ambato: "Tungurahua", riobamba: "Chimborazo",
    machala: "El Oro", manta: "Manabí", portoviejo: "Manabí", chone: "Manabí", quevedo: "Los Ríos", babahoyo: "Los Ríos",
    ibarra: "Imbabura", otavalo: "Imbabura", tulcan: "Carchi", latacunga: "Cotopaxi", salinas: "Santa Elena", "la libertad": "Santa Elena",
    duran: "Guayas", samborondon: "Guayas", daule: "Guayas", milagro: "Guayas", "santo domingo": "Santo Domingo de los Tsáchilas",
    "lago agrio": "Sucumbíos", "nueva loja": "Sucumbíos", coca: "Orellana", tena: "Napo", puyo: "Pastaza", macas: "Morona Santiago",
    zamora: "Zamora Chinchipe", guaranda: "Bolívar", azogues: "Cañar", "puerto ayora": "Galápagos", "san cristobal": "Galápagos"
  };

  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const contiene = (texto, palabra) => !!palabra && (" " + texto + " ").includes(" " + palabra + " ");
  const r2 = (n) => Math.round((parseFloat(n) || 0) * 100) / 100;

  // Deja las tarifas siempre usables, aunque se guarde algo raro
  function limpiar(t) {
    t = t && typeof t === "object" ? t : {};
    const num = (v, def) => (v !== null && v !== "" && isFinite(v) && Number(v) >= 0 ? r2(v) : def);
    return {
      guayaquil: num(t.guayaquil, POR_DEFECTO.guayaquil),
      provincias: num(t.provincias, POR_DEFECTO.provincias),
      especial: num(t.especial, null),
      especiales: Array.isArray(t.especiales) ? t.especiales.map(x => String(x).trim()).filter(Boolean) : POR_DEFECTO.especiales,
      unidades_max: Math.round(num(t.unidades_max, POR_DEFECTO.unidades_max))
    };
  }

  // Devuelve true si las tarifas vinieron de Supabase
  async function cargar(cliente) {
    if (!cliente) return false;
    try {
      const { data, error } = await cliente.from("config_tienda").select("valor").eq("clave", "envio").maybeSingle();
      if (error || !data) return false;
      tarifas = limpiar(data.valor);
      return true;
    } catch (e) { return false; }
  }

  // "Quito / Pichincha", "guayaquil", "Manta"… -> provincia (o "" si no se reconoce)
  function adivinar(texto) {
    const t = norm(texto);
    if (!t) return "";
    if (contiene(t, "guayaquil") || contiene(t, "gye")) return GUAYAQUIL;
    const prov = PROVINCIAS.find(p => contiene(t, norm(p)));
    if (prov) return prov;
    const ciudad = Object.keys(CIUDADES).find(c => contiene(t, c));
    return ciudad ? CIUDADES[ciudad] : "";
  }

  // -> { valor: número o null (por confirmar), destino, motivo }
  function calcular({ provincia, ciudad, unidades }) {
    if (provincia === RETIRO) return { valor: 0, destino: RETIRO, motivo: "", retiro: true };
    const c = norm(ciudad), p = norm(provincia);
    const esGye = provincia === GUAYAQUIL || ((!p || p === "guayas") && contiene(c, "guayaquil"));
    const especial = !esGye && tarifas.especiales.some(e => { const n = norm(e); return n === p || contiene(c, n); });
    const destino = esGye ? "Guayaquil" : especial ? "Destino especial" : "Fuera de Guayaquil";
    const valor = esGye ? tarifas.guayaquil : especial ? tarifas.especial : tarifas.provincias;
    if (valor === null) return { valor: null, destino, motivo: "destino" };
    if (tarifas.unidades_max > 0 && (unidades || 0) >= tarifas.unidades_max) return { valor: null, destino, motivo: "peso", desde: valor };
    return { valor, destino, motivo: "" };
  }

  return { GUAYAQUIL, RETIRO, PROVINCIAS, POR_DEFECTO, cargar, calcular, adivinar, limpiar, tarifas: () => tarifas, usar: (t) => { tarifas = limpiar(t); } };
})();
