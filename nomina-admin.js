// =====================================================================
// SISTEMA TIFFANY · FASE 7: NÓMINA Y SERVICIOS
// Personal, sueldos/adelantos/bonos pagados y gastos fijos de servicios.
// Cada pago crea su gasto (Sueldos / Servicios) y sale de la cuenta elegida.
// Usa la variable global sb de admin.html.
// =====================================================================
(function () {
  const FRECUENCIAS = { semanal: "Semanal", quincenal: "Quincenal", mensual: "Mensual" };
  const TIPOS = { sueldo: "Sueldo", adelanto: "Adelanto", bono: "Bono", final: "Liquidación final" };
  const CAT_SERVICIO = ["Servicios", "Arriendo", "Publicidad", "Envíos", "Empaques", "Comisiones", "Otros"];

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => ((parseFloat(n) || 0) < 0 ? "-$" : "$") + Math.abs(parseFloat(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const r2 = (n) => Math.round((parseFloat(n) || 0) * 100) / 100;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const deIso = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
  const fCorta = (s) => (s ? deIso(String(s).slice(0, 10)).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" }) : "");
  const fMini = (s) => (s ? deIso(String(s).slice(0, 10)).toLocaleDateString("es-EC", { day: "numeric", month: "short" }) : "");
  const waNumero = (t) => { const d = String(t || "").replace(/[^0-9]/g, ""); return !d ? "" : d.startsWith("0") ? "593" + d.substring(1) : d; };
  const mensual = (e) => r2((parseFloat(e.sueldo_base) || 0) * (e.frecuencia === "semanal" ? 52 / 12 : e.frecuencia === "quincenal" ? 2 : 1));

  let empleados = [], liquidaciones = [], servicios = [], gastosServ = [];
  let listo = false, cargado = false;
  let pestana = "personal";
  const filtro = { texto: "", estado: "todos", empleado: "", desde: "", hasta: "" };

  const K = () => (window.CuentasAdmin && window.CuentasAdmin.estaListo() ? window.CuentasAdmin : null);
  const empPorId = (id) => empleados.find(e => String(e.id) === String(id));

  // Empleada con "Solo gastos de servicios": no ve personal ni sueldos.
  // (La seguridad real está en Supabase: fase10 y fase12.)
  const soloServicios = () => !!window.puedeHacer && !window.puedeHacer("nomina", "usar") && window.puedeHacer("nomina", "servicios");
  const puedeBorrar = () => !window.esAdministrador || window.esAdministrador();

  async function cargar() {
    if (typeof sb === "undefined" || !sb) return;
    const [e, l, s, g] = await Promise.all([
      soloServicios() ? { data: [] } : sb.from("empleados").select("*").order("nombre", { ascending: true }),
      soloServicios() ? { data: [] } : sb.from("liquidaciones").select("*").order("fecha", { ascending: false }),
      sb.from("servicios").select("*").order("nombre", { ascending: true }),
      sb.from("gastos").select("*").order("fecha", { ascending: false })
    ]);
    const aviso = document.getElementById("nominaAviso");
    listo = !(e.error || l.error || s.error);
    if (aviso) {
      aviso.textContent = "Falta un paso: corre fase7_nomina.sql en Supabase para activar Nómina y Servicios.";
      aviso.classList.toggle("hidden", listo);
    }
    empleados = (e.data || []).slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), "es"));
    liquidaciones = (l.data || []).slice().sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.id - a.id));
    servicios = (s.data || []).slice().sort((a, b) => (a.dia_pago || 99) - (b.dia_pago || 99) || String(a.nombre).localeCompare(String(b.nombre), "es"));
    gastosServ = (g.data || []).filter(x => x.servicio_id != null);
    cargado = true;
    render();
  }

  async function refrescarOtros() {
    if (window.ReportesAdmin) window.ReportesAdmin.cargar();
    if (window.CuentasAdmin) window.CuentasAdmin.cargar();
  }

  // ---------- pantalla ----------
  function render() {
    const cont = document.getElementById("nominaContenido");
    if (!cont) return;
    const solo = soloServicios();
    if (solo) pestana = "servicios";
    const poner = (id, normal, corto) => { const el = document.getElementById(id); if (el) el.textContent = solo ? corto : normal; };
    poner("nominaMenuTexto", "Nómina y servicios", "Gastos de servicios");
    poner("nominaTitulo", "Nómina y gastos de servicios", "Gastos de servicios");
    poner("nominaSubtitulo", "Tu personal, sueldos, adelantos y gastos fijos. Cada pago se guarda como gasto y sale de la cuenta que elijas.",
      "Luz, agua, internet, arriendo y otros gastos fijos. Cada pago se guarda como gasto y sale de la cuenta que elijas.");
    const activos = empleados.filter(e => e.activo !== false);
    const tabs = [["personal", "1. Directorio de personal", empleados.length, "users"], ["liquidaciones", "2. Liquidaciones y sueldos", liquidaciones.length, "hand-coins"], ["servicios", "3. Gastos de servicios", servicios.length, "plug-zap"]]
      .filter(([v]) => !solo || v === "servicios")
      .map(t => solo ? [t[0], "Gastos de servicios", t[2], t[3]] : t);
    document.getElementById("nominaTabs").innerHTML = tabs.map(([v, t, n, ic]) => `
      <button type="button" data-nom-tab="${v}" class="px-3 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition ${pestana === v ? "bg-[#ca305a] text-white shadow-md shadow-pink-600/30" : "bg-[#fdf3f8] text-[#8e1f3d] hover:bg-pink-100 border border-[#e9bfdf]"}">
        <i data-lucide="${ic}" class="w-4 h-4"></i><span>${t} (${n})</span></button>`).join("");
    const badge = document.getElementById("nominaBadge");
    if (badge) {
      const pend = serviciosPendientes().filter(s => s.estado === "vencido").length;
      badge.textContent = pend; badge.classList.toggle("hidden", !pend);
    }
    if (!cargado) { cont.innerHTML = `<p class="py-10 text-center text-stone-400 text-xs">Cargando…</p>`; return; }
    cont.innerHTML = pestana === "personal" ? vistaPersonal(activos) : pestana === "liquidaciones" ? vistaLiquidaciones() : vistaServicios();
    if (window.lucide) window.lucide.createIcons();
  }

  const kpi = (t, v, d, cl = "", ic = "") => `<div class="kpi"><div class="flex items-center justify-between"><div class="kpi-titulo">${t}</div>${ic ? `<i data-lucide="${ic}" class="w-4 h-4 text-[#ca305a]"></i>` : ""}</div><div class="kpi-valor ${cl}">${v}</div><div class="text-[11px] text-stone-500 mt-1">${d}</div></div>`;
  const btnIcono = (attr, id, icono, titulo, cl = "text-stone-500 hover:text-stone-900 hover:bg-stone-100") => `<button type="button" ${attr}="${esc(id)}" class="p-1.5 rounded-lg ${cl}" title="${titulo}"><i data-lucide="${icono}" class="w-3.5 h-3.5"></i></button>`;

  // 1) Personal
  function vistaPersonal(activos) {
    const t = filtro.texto.trim().toLowerCase();
    const filas = empleados.filter(e => (filtro.estado === "todos" || (filtro.estado === "activos" ? e.activo !== false : e.activo === false))
      && (!t || window.coincideBusqueda([e.nombre, e.cedula, e.cargo, e.telefono].join(" "), t)));
    const chip = (v, txt) => `<button type="button" data-nom-estado="${v}" class="px-3 py-1.5 rounded-lg font-bold ${filtro.estado === v ? "bg-[#ca305a] text-white" : "text-stone-600 hover:bg-stone-100"}">${txt}</button>`;
    const badgeF = { semanal: "bg-amber-50 text-amber-800 border-amber-200", quincenal: "bg-sky-50 text-sky-800 border-sky-200", mensual: "bg-violet-50 text-violet-800 border-violet-200" };
    return `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        ${kpi("Total registrados", empleados.length, "colaboradores en planilla", "", "users")}
        ${kpi("Activos", activos.length, "ganando sueldo actualmente", "text-emerald-700", "circle-check")}
        ${kpi("Inactivos", empleados.length - activos.length, "pausados o liquidados", "", "circle-x")}
        ${kpi("Nómina estimada / mes", dinero(activos.reduce((a, e) => a + mensual(e), 0)), "suma de sueldos base al mes", "text-[#ca305a]", "wallet")}
      </div>
      <div class="bg-white p-3 rounded-2xl border border-[#e9bfdf] shadow-sm flex flex-col md:flex-row md:items-center gap-2 text-xs">
        <input id="nomBuscar" value="${esc(filtro.texto)}" placeholder="Buscar por nombre, cédula o cargo…" class="flex-1 border border-stone-200 rounded-lg p-2">
        <div class="flex items-center gap-1 bg-stone-50 rounded-xl p-1">${chip("todos", "Todos")}${chip("activos", "Activos")}${chip("inactivos", "Inactivos")}</div>
        <button type="button" data-nom-nuevo-emp class="px-3 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-xl font-bold flex items-center justify-center gap-1.5"><i data-lucide="user-plus" class="w-4 h-4"></i>Nuevo empleado</button>
      </div>
      <div class="bg-white rounded-2xl border border-[#e9bfdf] shadow-sm overflow-hidden"><div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-[#fdf3f8] text-stone-700 border-b border-[#e9bfdf] uppercase tracking-wider text-[10px]">
            <tr><th class="py-3 px-4">Empleado / cargo</th><th class="py-3 px-4">Cédula</th><th class="py-3 px-4">Contacto</th><th class="py-3 px-4 text-right">Sueldo base</th>
                <th class="py-3 px-4">Frecuencia</th><th class="py-3 px-4">Datos de pago</th><th class="py-3 px-4 text-center">Estado</th><th class="py-3 px-4 text-right">Acciones</th></tr>
          </thead>
          <tbody class="divide-y divide-stone-100">
            ${filas.length ? filas.map(e => {
              const wa = waNumero(e.telefono);
              const ult = liquidaciones.find(l => String(l.empleado_id) === String(e.id) && l.tipo === "sueldo");
              return `
              <tr class="hover:bg-stone-50/80 ${e.activo === false ? "opacity-60" : ""}">
                <td class="py-2.5 px-4"><div class="font-bold text-stone-900">${esc(e.nombre)}</div><div class="text-[10px] text-stone-500">${esc(e.cargo || "")}</div>
                  ${ult ? `<div class="text-[10px] text-stone-400">Último sueldo: ${fMini(ult.fecha)}</div>` : ""}</td>
                <td class="py-2.5 px-4 font-mono text-stone-600">${esc(e.cedula || "") || `<i class="text-stone-400">No registrada</i>`}</td>
                <td class="py-2.5 px-4">${wa ? `<a href="https://wa.me/${wa}" target="_blank" rel="noopener" class="text-emerald-700 hover:underline font-semibold">${esc(e.telefono)}</a>` : `<span class="text-stone-400">—</span>`}</td>
                <td class="py-2.5 px-4 text-right font-bold">${dinero(e.sueldo_base)}</td>
                <td class="py-2.5 px-4"><span class="px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${badgeF[e.frecuencia] || ""}">${esc(FRECUENCIAS[e.frecuencia] || e.frecuencia)}</span></td>
                <td class="py-2.5 px-4 text-stone-600 max-w-[200px] truncate">${esc(e.datos_pago || "") || `<i class="text-stone-400">No especificado</i>`}</td>
                <td class="py-2.5 px-4 text-center"><button type="button" data-nom-toggle="${esc(e.id)}" class="px-2.5 py-1 rounded-full text-[10px] font-bold ${e.activo !== false ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-stone-100 text-stone-500 border border-stone-200"}">${e.activo !== false ? "● Activo" : "○ Inactivo"}</button></td>
                <td class="py-2.5 px-4 text-right whitespace-nowrap">
                  <button type="button" data-nom-liquidar="${esc(e.id)}" class="px-2.5 py-1 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">$ Liquidar</button>
                  ${btnIcono("data-nom-editar-emp", e.id, "pencil", "Editar")}
                  ${btnIcono("data-nom-borrar-emp", e.id, "trash-2", "Eliminar", "text-red-500 hover:text-red-700 hover:bg-red-50")}
                </td>
              </tr>`;
            }).join("") : `<tr><td colspan="8" class="py-10 text-center text-stone-400">${empleados.length ? "Nadie coincide con la búsqueda." : "Todavía no has registrado personal. Toca “Nuevo empleado”."}</td></tr>`}
          </tbody>
        </table>
      </div></div>`;
  }

  // 2) Liquidaciones
  function vistaLiquidaciones() {
    const hoy = new Date();
    const inicioMes = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    const delMes = liquidaciones.filter(l => l.fecha >= inicioMes);
    const filas = liquidaciones.filter(l => (!filtro.empleado || String(l.empleado_id) === String(filtro.empleado))
      && (!filtro.desde || l.fecha >= filtro.desde) && (!filtro.hasta || l.fecha <= filtro.hasta));
    const total = filas.reduce((a, l) => a + (parseFloat(l.total) || 0), 0);
    const colores = { sueldo: "bg-emerald-50 text-emerald-800 border-emerald-200", adelanto: "bg-amber-50 text-amber-800 border-amber-200", bono: "bg-sky-50 text-sky-800 border-sky-200", final: "bg-violet-50 text-violet-800 border-violet-200" };
    const cuentaNombre = (id) => (window.CuentasAdmin && id ? window.CuentasAdmin.nombreDe(id) : "");
    return `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        ${kpi("Pagado este mes", dinero(delMes.reduce((a, l) => a + (parseFloat(l.total) || 0), 0)), `${delMes.length} pagos al personal`, "text-[#ca305a]", "hand-coins")}
        ${kpi("Sueldos del mes", dinero(delMes.filter(l => l.tipo === "sueldo" || l.tipo === "final").reduce((a, l) => a + (parseFloat(l.total) || 0), 0)), "sueldos y liquidaciones", "", "banknote")}
        ${kpi("Adelantos del mes", dinero(delMes.filter(l => l.tipo === "adelanto").reduce((a, l) => a + (parseFloat(l.total) || 0), 0)), "se descuentan del próximo sueldo", "text-amber-700", "clock")}
        ${kpi("Bonos del mes", dinero(delMes.filter(l => l.tipo === "bono").reduce((a, l) => a + (parseFloat(l.total) || 0), 0)), "extras pagados", "text-sky-700", "gift")}
      </div>
      <div class="bg-white p-3 rounded-2xl border border-[#e9bfdf] shadow-sm flex flex-col md:flex-row md:items-center gap-2 text-xs">
        <select id="nomFiltroEmp" class="border border-stone-200 rounded-lg p-2 font-semibold"><option value="">Todo el personal</option>${empleados.map(e => `<option value="${esc(e.id)}" ${String(filtro.empleado) === String(e.id) ? "selected" : ""}>${esc(e.nombre)}</option>`).join("")}</select>
        <div class="flex items-center gap-1.5"><input type="date" id="nomDesde" value="${esc(filtro.desde)}" class="border border-stone-200 rounded-lg p-1.5"><span class="text-stone-400">a</span><input type="date" id="nomHasta" value="${esc(filtro.hasta)}" class="border border-stone-200 rounded-lg p-1.5"></div>
        <span class="md:ml-auto font-bold text-stone-900">Total: ${dinero(total)}</span>
        <button type="button" data-nom-liquidar="" class="px-3 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-xl font-bold flex items-center justify-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i>Registrar pago</button>
      </div>
      <div class="bg-white rounded-2xl border border-[#e9bfdf] shadow-sm overflow-hidden"><div class="overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-[#fdf3f8] text-stone-700 border-b border-[#e9bfdf] uppercase tracking-wider text-[10px]">
            <tr><th class="py-3 px-4">Fecha</th><th class="py-3 px-4">Empleado</th><th class="py-3 px-4">Tipo</th><th class="py-3 px-4">Período</th>
                <th class="py-3 px-4 text-right">Sueldo</th><th class="py-3 px-4 text-right">Bonos</th><th class="py-3 px-4 text-right">Descuentos</th><th class="py-3 px-4 text-right">Total pagado</th><th class="py-3 px-4">Cuenta</th><th class="py-3 px-4"></th></tr>
          </thead>
          <tbody class="divide-y divide-stone-100">
            ${filas.length ? filas.map(l => `
              <tr class="hover:bg-stone-50/80">
                <td class="py-2.5 px-4 text-stone-500 whitespace-nowrap">${fCorta(l.fecha)}</td>
                <td class="py-2.5 px-4 font-bold text-stone-900">${esc(l.empleado_nombre)}${l.nota ? `<div class="text-[10px] font-normal text-stone-500 max-w-[180px] truncate">${esc(l.nota)}</div>` : ""}</td>
                <td class="py-2.5 px-4"><span class="px-2 py-0.5 rounded-md border text-[10px] font-bold ${colores[l.tipo] || ""}">${esc(TIPOS[l.tipo] || l.tipo)}</span></td>
                <td class="py-2.5 px-4 text-stone-500 whitespace-nowrap">${l.periodo_desde ? `${fMini(l.periodo_desde)} – ${fMini(l.periodo_hasta)}` : "—"}</td>
                <td class="py-2.5 px-4 text-right">${parseFloat(l.sueldo) ? dinero(l.sueldo) : "—"}</td>
                <td class="py-2.5 px-4 text-right text-sky-700">${parseFloat(l.bonos) ? "+" + dinero(l.bonos) : "—"}</td>
                <td class="py-2.5 px-4 text-right text-red-600">${parseFloat(l.descuentos) ? "−" + dinero(l.descuentos) : "—"}</td>
                <td class="py-2.5 px-4 text-right font-extrabold text-stone-900">${dinero(l.total)}</td>
                <td class="py-2.5 px-4 text-stone-600">${esc(cuentaNombre(l.cuenta_id) || "—")}</td>
                <td class="py-2.5 px-4 text-right whitespace-nowrap">
                  ${btnIcono("data-nom-recibo", l.id, "printer", "Recibo")}
                  ${btnIcono("data-nom-borrar-liq", l.id, "trash-2", "Eliminar", "text-red-500 hover:text-red-700 hover:bg-red-50")}
                </td>
              </tr>`).join("") : `<tr><td colspan="10" class="py-10 text-center text-stone-400">No hay pagos al personal en este filtro.</td></tr>`}
          </tbody>
        </table>
      </div></div>`;
  }

  // 3) Servicios: estado de este mes
  function serviciosPendientes() {
    const hoy = new Date();
    const inicioMes = iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    const ultimoDia = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
    return servicios.filter(s => s.activo !== false).map(s => {
      const pagos = gastosServ.filter(g => String(g.servicio_id) === String(s.id));
      const pagadoMes = pagos.filter(g => String(g.fecha).slice(0, 10) >= inicioMes).reduce((a, g) => a + (parseFloat(g.monto) || 0), 0);
      const dia = s.dia_pago ? Math.min(s.dia_pago, ultimoDia) : null;
      let estado = "pendiente";
      if (pagadoMes > 0) estado = "pagado";
      else if (dia && hoy.getDate() > dia) estado = "vencido";
      else if (dia && dia - hoy.getDate() <= 3) estado = "pronto";
      return { s, pagos, pagadoMes: r2(pagadoMes), ultimo: pagos[0], dia, estado };
    });
  }

  function vistaServicios() {
    const lista = serviciosPendientes();
    const inactivos = servicios.filter(s => s.activo === false);
    const estimado = lista.reduce((a, x) => a + (parseFloat(x.s.monto_estimado) || 0), 0);
    const pagado = lista.reduce((a, x) => a + x.pagadoMes, 0);
    const porPagar = lista.filter(x => x.estado !== "pagado");
    const estilos = {
      pagado: ["bg-emerald-50 text-emerald-700 border-emerald-200", "✓ Pagado"],
      pendiente: ["bg-stone-100 text-stone-600 border-stone-200", "Pendiente"],
      pronto: ["bg-amber-50 text-amber-800 border-amber-200", "Vence pronto"],
      vencido: ["bg-red-50 text-red-700 border-red-200", "Vencido"]
    };
    const tarjeta = (x, inactivo = false) => {
      const s = x.s; const [cl, txt] = estilos[x.estado] || estilos.pendiente;
      return `
        <div class="bg-white rounded-2xl border ${x.estado === "vencido" ? "border-red-300" : "border-[#e9bfdf]"} shadow-sm p-4 flex flex-col gap-2 text-xs ${inactivo ? "opacity-60" : ""}">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0"><div class="font-bold text-stone-900 text-sm truncate">${esc(s.nombre)}</div>
              <div class="text-[11px] text-stone-500 truncate">${esc([s.categoria, s.proveedor, s.referencia ? "Ref. " + s.referencia : ""].filter(Boolean).join(" · "))}</div></div>
            ${inactivo ? `<span class="px-2 py-0.5 rounded-full border text-[10px] font-bold bg-stone-100 text-stone-500">Pausado</span>` : `<span class="px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${cl}">${txt}</span>`}
          </div>
          <div class="flex items-end justify-between">
            <div><div class="text-[10px] text-stone-500 uppercase font-bold tracking-wider">Estimado / mes</div><div class="text-xl font-extrabold">${dinero(s.monto_estimado)}</div></div>
            <div class="text-right text-[11px] text-stone-500">${s.dia_pago ? `Se paga el día <b>${s.dia_pago}</b>` : "Sin día fijo"}${x.pagadoMes ? `<div class="text-emerald-700 font-bold">Pagado: ${dinero(x.pagadoMes)}</div>` : ""}${x.ultimo ? `<div>Último: ${fMini(x.ultimo.fecha)}</div>` : ""}</div>
          </div>
          <div class="flex items-center gap-1.5 pt-1">
            ${inactivo ? "" : `<button type="button" data-nom-pagar-serv="${esc(s.id)}" class="flex-1 py-1.5 ${x.estado === "pagado" ? "bg-[#fdf3f8] text-[#8e1f3d] border border-[#e9bfdf]" : "bg-pink-600 hover:bg-pink-700 text-white"} rounded-lg font-bold">${x.estado === "pagado" ? "Pagar otra vez" : "$ Pagar"}</button>`}
            ${btnIcono("data-nom-editar-serv", s.id, "pencil", "Editar")}
            ${puedeBorrar() ? btnIcono("data-nom-borrar-serv", s.id, "trash-2", "Eliminar", "text-red-500 hover:text-red-700 hover:bg-red-50") : ""}
          </div>
        </div>`;
    };
    const historial = gastosServ.slice(0, 40);
    return `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        ${kpi("Gastos fijos / mes", dinero(estimado), `${lista.length} servicios activos`, "text-[#ca305a]", "plug-zap")}
        ${kpi("Pagado este mes", dinero(pagado), `${lista.filter(x => x.estado === "pagado").length} pagados`, "text-emerald-700", "circle-check")}
        ${kpi("Falta pagar", dinero(porPagar.reduce((a, x) => a + (parseFloat(x.s.monto_estimado) || 0), 0)), `${porPagar.length} servicios`, porPagar.length ? "text-amber-700" : "", "clock")}
        ${kpi("Vencidos", lista.filter(x => x.estado === "vencido").length, "pasó su día de pago", lista.some(x => x.estado === "vencido") ? "text-red-600" : "", "triangle-alert")}
      </div>
      <div class="flex justify-end"><button type="button" data-nom-nuevo-serv class="px-3 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5"><i data-lucide="plus" class="w-4 h-4"></i>Nuevo servicio</button></div>
      ${servicios.length ? `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">${lista.map(x => tarjeta(x)).join("")}${inactivos.map(s => tarjeta({ s, pagadoMes: 0, estado: "pendiente" }, true)).join("")}</div>`
        : `<div class="bg-white rounded-2xl border border-dashed border-[#e9bfdf] p-8 text-center text-xs text-stone-500">Agrega tus gastos fijos: luz, agua, internet, arriendo, plan del celular… Así el sistema te avisa cuáles faltan pagar cada mes.</div>`}
      ${historial.length ? `
      <div class="bg-white rounded-2xl border border-[#e9bfdf] shadow-sm overflow-hidden">
        <div class="p-3 border-b border-stone-100 font-bold text-sm text-stone-900">Últimos pagos de servicios</div>
        <div class="overflow-x-auto"><table class="w-full text-left text-xs"><tbody class="divide-y divide-stone-100">
          ${historial.map(g => { const s = servicios.find(x => String(x.id) === String(g.servicio_id)); return `
            <tr><td class="py-2 px-4 text-stone-500 whitespace-nowrap">${fCorta(g.fecha)}</td><td class="py-2 px-4 font-semibold">${esc(s ? s.nombre : "Servicio")}</td>
              <td class="py-2 px-4 text-stone-500">${esc(g.descripcion || "")}</td><td class="py-2 px-4 text-stone-500">${esc(g.metodo || "")}</td>
              <td class="py-2 px-4 text-right font-bold text-red-600">${dinero(g.monto)}</td></tr>`; }).join("")}
        </tbody></table></div>
      </div>` : ""}`;
  }

  // ---------- modal ----------
  const inp = "w-full border border-stone-200 rounded-lg p-2";
  const campo = (etq, inner, cls = "") => `<label class="space-y-1 ${cls}"><span class="font-semibold text-stone-700">${etq}</span>${inner}</label>`;
  function abrirModal(titulo, html) {
    document.getElementById("nominaModalTitulo").textContent = titulo;
    document.getElementById("nominaModalBody").innerHTML = html;
    document.getElementById("nominaModal").classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
  }
  const cerrarModal = () => document.getElementById("nominaModal").classList.add("hidden");
  const exigir = () => { if (!listo) { alert("Primero corre fase7_nomina.sql en Supabase."); return false; } return true; };
  const selCuenta = (elegida) => (K() ? `<select name="cuenta_id" class="${inp}">${K().opcionesHtml(elegida)}</select>` : `<select name="cuenta_id" class="${inp}" disabled><option value="">Activa Cuentas para elegir</option></select>`);

  // Empleado
  function abrirEmpleado(id) {
    if (!exigir()) return;
    const e = id ? empPorId(id) : null;
    abrirModal(e ? `Editar · ${e.nombre}` : "Nuevo empleado", `
      <form id="empForm" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${campo("Nombre completo *", `<input name="nombre" required value="${esc(e ? e.nombre : "")}" class="${inp}">`, "sm:col-span-2")}
        ${campo("Cargo", `<input name="cargo" value="${esc(e ? e.cargo || "" : "")}" placeholder="Ej.: vendedora, despachador…" class="${inp}">`)}
        ${campo("Cédula", `<input name="cedula" value="${esc(e ? e.cedula || "" : "")}" class="${inp}">`)}
        ${campo("Teléfono / WhatsApp", `<input name="telefono" value="${esc(e ? e.telefono || "" : "")}" placeholder="09…" class="${inp}">`)}
        ${campo("Fecha de ingreso", `<input name="fecha_ingreso" type="date" value="${esc(e ? e.fecha_ingreso || "" : "")}" class="${inp}">`)}
        ${campo("Sueldo base *", `<input name="sueldo_base" type="number" step="0.01" min="0" required value="${e ? r2(e.sueldo_base).toFixed(2) : ""}" class="${inp} text-right font-bold">`)}
        ${campo("Frecuencia de pago", `<select name="frecuencia" class="${inp}">${Object.entries(FRECUENCIAS).map(([k, v]) => `<option value="${k}" ${(e ? e.frecuencia : "mensual") === k ? "selected" : ""}>${v}</option>`).join("")}</select>`)}
        ${campo("Datos de pago", `<input name="datos_pago" value="${esc(e ? e.datos_pago || "" : "")}" placeholder="Ej.: Efectivo, o Pichincha ahorros 22…" class="${inp}">`)}
        ${campo("Pagar normalmente desde", selCuenta(e ? e.cuenta_id : null))}
        ${campo("Notas privadas", `<input name="notas" value="${esc(e ? e.notas || "" : "")}" class="${inp}">`, "sm:col-span-2")}
        ${e ? `<label class="sm:col-span-2 flex items-center gap-2 font-semibold text-stone-700"><input type="checkbox" name="activo" ${e.activo !== false ? "checked" : ""} class="w-4 h-4 accent-[#ca305a]"> Activo (desmárcalo si ya no trabaja contigo)</label>` : ""}
        <div class="sm:col-span-2 flex justify-end"><button type="submit" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar</button></div>
      </form>`);
    document.getElementById("empForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const txt = (k) => String(f.get(k) || "").trim() || null;
      const datos = { nombre: txt("nombre"), cargo: txt("cargo"), cedula: txt("cedula"), telefono: txt("telefono"), fecha_ingreso: f.get("fecha_ingreso") || null,
        sueldo_base: r2(f.get("sueldo_base")), frecuencia: f.get("frecuencia"), datos_pago: txt("datos_pago"), notas: txt("notas"),
        cuenta_id: f.get("cuenta_id") ? Number(f.get("cuenta_id")) : null };
      if (!datos.nombre) return;
      if (e) datos.activo = f.get("activo") === "on";
      const { error } = e ? await sb.from("empleados").update(datos).eq("id", e.id) : await sb.from("empleados").insert([datos]);
      if (error) { alert("No se pudo guardar: " + error.message); return; }
      cerrarModal(); await cargar();
    });
  }

  async function borrarEmpleado(id) {
    const e = empPorId(id);
    if (!e || !confirm(`¿Eliminar a ${e.nombre} del directorio?\n\nSus pagos ya registrados NO se borran (quedan en el historial).\nSi solo dejó de trabajar, mejor márcalo como Inactivo.`)) return;
    const { error } = await sb.from("empleados").delete().eq("id", e.id);
    if (error) { alert("No se pudo eliminar: " + error.message); return; }
    await cargar();
  }

  async function toggleEmpleado(id) {
    const e = empPorId(id);
    if (!e) return;
    const { error } = await sb.from("empleados").update({ activo: e.activo === false }).eq("id", e.id);
    if (error) { alert("No se pudo cambiar: " + error.message); return; }
    await cargar();
  }

  // Período sugerido según la frecuencia
  function periodoSugerido(e) {
    const h = new Date();
    if (!e || e.frecuencia === "mensual") return [iso(new Date(h.getFullYear(), h.getMonth(), 1)), iso(new Date(h.getFullYear(), h.getMonth() + 1, 0))];
    if (e.frecuencia === "quincenal") return h.getDate() <= 15 ? [iso(new Date(h.getFullYear(), h.getMonth(), 1)), iso(new Date(h.getFullYear(), h.getMonth(), 15))] : [iso(new Date(h.getFullYear(), h.getMonth(), 16)), iso(new Date(h.getFullYear(), h.getMonth() + 1, 0))];
    return [iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() - 6)), iso(h)];
  }
  // Adelantos dados después del último sueldo pagado
  function adelantosPendientes(empId) {
    const ultSueldo = liquidaciones.find(l => String(l.empleado_id) === String(empId) && (l.tipo === "sueldo" || l.tipo === "final"));
    return r2(liquidaciones.filter(l => String(l.empleado_id) === String(empId) && l.tipo === "adelanto" && (!ultSueldo || l.fecha > ultSueldo.fecha || (l.fecha === ultSueldo.fecha && l.id > ultSueldo.id)))
      .reduce((a, l) => a + (parseFloat(l.total) || 0), 0));
  }

  function abrirLiquidacion(empId) {
    if (!exigir()) return;
    const activos = empleados.filter(e => e.activo !== false || String(e.id) === String(empId));
    if (!activos.length) { alert("Primero registra a tu personal en el Directorio."); pestana = "personal"; render(); return; }
    const e0 = empPorId(empId) || activos[0];
    abrirModal("Registrar pago al personal", `
      <form id="liqForm" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${campo("Empleado *", `<select name="empleado_id" class="${inp}">${activos.map(e => `<option value="${esc(e.id)}" ${String(e.id) === String(e0.id) ? "selected" : ""}>${esc(e.nombre)}${e.cargo ? " · " + esc(e.cargo) : ""}</option>`).join("")}</select>`, "sm:col-span-2")}
        <div class="sm:col-span-2 flex bg-stone-100 rounded-xl p-1 gap-1">
          ${Object.entries(TIPOS).map(([v, t]) => `<label class="flex-1"><input type="radio" name="tipo" value="${v}" ${v === "sueldo" ? "checked" : ""} class="peer sr-only"><span class="block text-center py-2 rounded-lg cursor-pointer font-bold text-stone-600 peer-checked:bg-white peer-checked:text-[#ca305a] peer-checked:shadow">${t}</span></label>`).join("")}
        </div>
        <div class="sm:col-span-2 grid grid-cols-2 gap-3" data-solo-sueldo>
          ${campo("Período desde", `<input name="periodo_desde" type="date" class="${inp}">`)}
          ${campo("Período hasta", `<input name="periodo_hasta" type="date" class="${inp}">`)}
        </div>
        ${campo(`<span data-etq-monto>Sueldo del período</span>`, `<input name="sueldo" type="number" step="0.01" min="0" class="${inp} text-right font-bold">`)}
        <div data-solo-sueldo>${campo("Bonos / extras (+)", `<input name="bonos" type="number" step="0.01" min="0" value="0" class="${inp} text-right">`)}</div>
        <div data-solo-sueldo>${campo("Descuentos (−)", `<input name="descuentos" type="number" step="0.01" min="0" value="0" class="${inp} text-right">`)}
          <p class="text-[10px] text-amber-700 mt-1" data-ayuda-adelanto></p></div>
        ${campo("Sale de la cuenta", selCuenta(e0.cuenta_id))}
        ${campo("Fecha de pago", `<input name="fecha" type="date" value="${iso(new Date())}" class="${inp}">`)}
        ${campo("Nota", `<input name="nota" placeholder="Ej.: horas extra, faltó un día…" class="${inp}">`, "sm:col-span-2")}
        <div class="sm:col-span-2 bg-[#fdf3f8] border border-[#e9bfdf] rounded-xl p-3 flex items-center justify-between">
          <span class="font-bold text-[#8e1f3d] uppercase tracking-wider text-[10px]">Total a pagar</span><span id="liqTotal" class="text-2xl font-extrabold text-[#ca305a]">$0.00</span>
        </div>
        <p class="sm:col-span-2 text-[11px] text-stone-500">Se registra también como gasto <b>Sueldos</b> y se descuenta de la cuenta elegida.</p>
        <div class="sm:col-span-2 flex justify-end"><button type="submit" id="liqGuardar" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Registrar pago</button></div>
      </form>`);
    const form = document.getElementById("liqForm");
    const v = (n) => form.querySelector(`[name=${n}]`);
    const tipoActual = () => form.querySelector("[name=tipo]:checked").value;
    const llenarEmpleado = () => {
      const e = empPorId(v("empleado_id").value);
      const [d1, d2] = periodoSugerido(e);
      v("periodo_desde").value = d1; v("periodo_hasta").value = d2;
      const t = tipoActual();
      v("sueldo").value = (t === "sueldo" || t === "final") && e ? r2(e.sueldo_base).toFixed(2) : "";
      const ad = e ? adelantosPendientes(e.id) : 0;
      v("descuentos").value = (t === "sueldo" || t === "final") && ad ? ad.toFixed(2) : "0";
      form.querySelector("[data-ayuda-adelanto]").textContent = ad ? `Incluye ${dinero(ad)} de adelantos sin descontar.` : "";
      if (K() && e && e.cuenta_id && v("cuenta_id")) v("cuenta_id").value = String(e.cuenta_id);
      actualizar();
    };
    const actualizar = () => {
      const t = tipoActual();
      const conDetalle = t === "sueldo" || t === "final";
      form.querySelectorAll("[data-solo-sueldo]").forEach(el => el.classList.toggle("hidden", !conDetalle));
      form.querySelector("[data-etq-monto]").textContent = conDetalle ? (t === "final" ? "Monto de la liquidación" : "Sueldo del período") : `Monto del ${TIPOS[t].toLowerCase()}`;
      const total = conDetalle ? r2(r2(v("sueldo").value) + r2(v("bonos").value) - r2(v("descuentos").value)) : r2(v("sueldo").value);
      document.getElementById("liqTotal").textContent = dinero(total);
      document.getElementById("liqTotal").classList.toggle("text-red-600", total <= 0);
      return total;
    };
    v("empleado_id").addEventListener("change", llenarEmpleado);
    form.querySelectorAll("[name=tipo]").forEach(r => r.addEventListener("change", llenarEmpleado));
    form.addEventListener("input", actualizar);
    llenarEmpleado();
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const total = actualizar();
      if (total <= 0) { alert("El total a pagar debe ser mayor a $0."); return; }
      const e = empPorId(v("empleado_id").value);
      const t = tipoActual();
      const conDetalle = t === "sueldo" || t === "final";
      const cuenta_id = K() && v("cuenta_id").value ? Number(v("cuenta_id").value) : null;
      const fecha = v("fecha").value || iso(new Date());
      const pd = conDetalle ? v("periodo_desde").value || null : null, ph = conDetalle ? v("periodo_hasta").value || null : null;
      const nota = v("nota").value.trim() || null;
      const btn = document.getElementById("liqGuardar"); btn.disabled = true; btn.textContent = "Guardando…";
      try {
        const desc = `${TIPOS[t]} ${e.nombre}${pd ? ` (${fMini(pd)} – ${fMini(ph)})` : ""}${nota ? " · " + nota : ""}`;
        const gasto = { fecha, categoria: "Sueldos", descripcion: desc, monto: total, metodo: cuenta_id ? K().nombreDe(cuenta_id) : (e.datos_pago || "Efectivo") };
        if (cuenta_id) gasto.cuenta_id = cuenta_id;
        const g = await sb.from("gastos").insert([gasto]).select().single();
        if (g.error) { alert("No se pudo registrar el gasto: " + g.error.message); return; }
        const fila = { empleado_id: e.id, empleado_nombre: e.nombre, tipo: t, fecha, periodo_desde: pd, periodo_hasta: ph,
          sueldo: r2(v("sueldo").value), bonos: conDetalle ? r2(v("bonos").value) : 0, descuentos: conDetalle ? r2(v("descuentos").value) : 0,
          total, cuenta_id, gasto_id: g.data ? g.data.id : null, nota };
        const l = await sb.from("liquidaciones").insert([fila]);
        if (l.error) {
          if (g.data) await sb.from("gastos").delete().eq("id", g.data.id);
          alert("No se pudo registrar el pago: " + l.error.message); return;
        }
        if (t === "final" && e.activo !== false && confirm(`¿Marcar a ${e.nombre} como inactivo?`)) await sb.from("empleados").update({ activo: false }).eq("id", e.id);
        cerrarModal();
        pestana = "liquidaciones";
        await cargar(); refrescarOtros();
      } finally { btn.disabled = false; btn.textContent = "Registrar pago"; }
    });
  }

  async function borrarLiquidacion(id) {
    const l = liquidaciones.find(x => String(x.id) === String(id));
    if (!l || !confirm(`¿Eliminar el pago de ${dinero(l.total)} a ${l.empleado_nombre}?\nTambién se borra su gasto y se devuelve el dinero a la cuenta.`)) return;
    const { error } = await sb.from("liquidaciones").delete().eq("id", l.id);
    if (error) { alert("No se pudo eliminar: " + error.message); return; }
    if (l.gasto_id) await sb.from("gastos").delete().eq("id", l.gasto_id);
    await cargar(); refrescarOtros();
  }

  function recibo(id) {
    const l = liquidaciones.find(x => String(x.id) === String(id));
    if (!l) return;
    const e = empPorId(l.empleado_id) || {};
    const w = window.open("", "_blank");
    if (!w) { alert("Permite las ventanas emergentes para imprimir."); return; }
    const fila = (a, b, cl = "") => `<tr><td>${a}</td><td class="n ${cl}">${b}</td></tr>`;
    w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Recibo · ${esc(l.empleado_nombre)}</title><style>
      body{font-family:Arial,Helvetica,sans-serif;color:#1c1917;max-width:620px;margin:30px auto;font-size:12px}
      .cab{border-bottom:3px solid #ca305a;padding-bottom:10px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:flex-end}
      .marca{color:#430b1b;font-size:18px;font-weight:800} .sub{color:#8e1f3d;font-weight:700;font-size:10px;letter-spacing:.1em}
      table{width:100%;border-collapse:collapse;margin-top:10px} td{padding:7px 4px;border-bottom:1px solid #f1e4ec} .n{text-align:right} .r{color:#dc2626} .v{color:#0369a1}
      .tot td{font-size:15px;font-weight:800;border-top:2px solid #ca305a;border-bottom:none;color:#ca305a} .gris{color:#78716c}
      .firmas{display:flex;justify-content:space-between;margin-top:70px} .firmas div{width:42%;border-top:1px solid #444;text-align:center;padding-top:6px}
    </style></head><body>
      <div class="cab"><div><div class="marca">TIFFANY COSMETIC</div><div class="sub">RECIBO DE PAGO AL PERSONAL</div></div><div class="gris">N° ${esc(l.id)}<br>${fCorta(l.fecha)}</div></div>
      <p><b>${esc(l.empleado_nombre)}</b>${e.cedula ? " · C.I. " + esc(e.cedula) : ""}${e.cargo ? "<br><span class='gris'>" + esc(e.cargo) + "</span>" : ""}</p>
      <p class="gris">Concepto: <b>${esc(TIPOS[l.tipo] || l.tipo)}</b>${l.periodo_desde ? ` · Período ${fCorta(l.periodo_desde)} al ${fCorta(l.periodo_hasta)}` : ""}</p>
      <table>
        ${fila(l.tipo === "sueldo" || l.tipo === "final" ? "Sueldo" : "Monto", dinero(l.sueldo || l.total))}
        ${parseFloat(l.bonos) ? fila("Bonos / extras", "+" + dinero(l.bonos), "v") : ""}
        ${parseFloat(l.descuentos) ? fila("Descuentos / adelantos", "−" + dinero(l.descuentos), "r") : ""}
        <tr class="tot"><td>TOTAL PAGADO</td><td class="n">${dinero(l.total)}</td></tr>
      </table>
      ${l.nota ? `<p class="gris">Nota: ${esc(l.nota)}</p>` : ""}
      <div class="firmas"><div>Entregado por<br>Tiffany Cosmetic</div><div>Recibí conforme<br>${esc(l.empleado_nombre)}</div></div>
      <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`);
    w.document.close();
  }

  // Servicios
  function abrirServicio(id) {
    if (!exigir()) return;
    const s = id ? servicios.find(x => String(x.id) === String(id)) : null;
    const cats = [...new Set([s ? s.categoria : "Servicios", ...CAT_SERVICIO])];
    abrirModal(s ? `Editar · ${s.nombre}` : "Nuevo gasto fijo / servicio", `
      <form id="servForm" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${campo("Nombre *", `<input name="nombre" required value="${esc(s ? s.nombre : "")}" placeholder="Ej.: Luz del local, Internet, Arriendo" class="${inp}">`, "sm:col-span-2")}
        ${campo("Categoría (para Reportes)", `<select name="categoria" class="${inp}">${cats.map(c => `<option ${s && s.categoria === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>`)}
        ${campo("Proveedor", `<input name="proveedor" value="${esc(s ? s.proveedor || "" : "")}" placeholder="Ej.: CNEL, Netlife, Claro" class="${inp}">`)}
        ${campo("N° de cuenta / contrato", `<input name="referencia" value="${esc(s ? s.referencia || "" : "")}" class="${inp}">`)}
        ${campo("Valor estimado al mes *", `<input name="monto_estimado" type="number" step="0.01" min="0" required value="${s ? r2(s.monto_estimado).toFixed(2) : ""}" class="${inp} text-right font-bold">`)}
        ${campo("Día de pago (1–31)", `<input name="dia_pago" type="number" min="1" max="31" value="${esc(s ? s.dia_pago || "" : "")}" class="${inp}">`)}
        ${campo("Pagar normalmente desde", selCuenta(s ? s.cuenta_id : null))}
        ${campo("Notas", `<input name="notas" value="${esc(s ? s.notas || "" : "")}" class="${inp}">`, "sm:col-span-2")}
        ${s ? `<label class="sm:col-span-2 flex items-center gap-2 font-semibold text-stone-700"><input type="checkbox" name="activo" ${s.activo !== false ? "checked" : ""} class="w-4 h-4 accent-[#ca305a]"> Activo (desmárcalo para pausarlo)</label>` : ""}
        <div class="sm:col-span-2 flex justify-end"><button type="submit" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Guardar</button></div>
      </form>`);
    document.getElementById("servForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const txt = (k) => String(f.get(k) || "").trim() || null;
      const dia = parseInt(f.get("dia_pago"), 10);
      const datos = { nombre: txt("nombre"), categoria: f.get("categoria") || "Servicios", proveedor: txt("proveedor"), referencia: txt("referencia"),
        monto_estimado: r2(f.get("monto_estimado")), dia_pago: dia >= 1 && dia <= 31 ? dia : null, notas: txt("notas"),
        cuenta_id: f.get("cuenta_id") ? Number(f.get("cuenta_id")) : null };
      if (!datos.nombre) return;
      if (s) datos.activo = f.get("activo") === "on";
      const { error } = s ? await sb.from("servicios").update(datos).eq("id", s.id) : await sb.from("servicios").insert([datos]);
      if (error) { alert("No se pudo guardar: " + error.message); return; }
      cerrarModal(); await cargar();
    });
  }

  async function borrarServicio(id) {
    const s = servicios.find(x => String(x.id) === String(id));
    if (!s || !confirm(`¿Eliminar el servicio "${s.nombre}"?\nLos pagos que ya hiciste se quedan en Gastos.`)) return;
    const { error } = await sb.from("servicios").delete().eq("id", s.id);
    if (error) { alert("No se pudo eliminar: " + error.message); return; }
    await cargar();
  }

  function abrirPagoServicio(id) {
    const s = servicios.find(x => String(x.id) === String(id));
    if (!s) return;
    const mes = new Date().toLocaleDateString("es-EC", { month: "long", year: "numeric" });
    abrirModal(`Pagar · ${s.nombre}`, `
      <form id="pagoServForm" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${campo("Monto pagado *", `<input name="monto" type="number" step="0.01" min="0.01" required value="${r2(s.monto_estimado) ? r2(s.monto_estimado).toFixed(2) : ""}" class="${inp} text-right font-bold">`)}
        ${campo("Fecha", `<input name="fecha" type="date" value="${iso(new Date())}" class="${inp}">`)}
        ${campo("Sale de la cuenta", selCuenta(s.cuenta_id))}
        ${campo("Detalle", `<input name="descripcion" value="${esc(`${s.nombre} ${mes}`)}" class="${inp}">`)}
        <p class="sm:col-span-2 text-[11px] text-stone-500">Se guarda como gasto <b>${esc(s.categoria)}</b> y se descuenta de la cuenta elegida.</p>
        <div class="sm:col-span-2 flex justify-end"><button type="submit" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">Registrar pago</button></div>
      </form>`);
    document.getElementById("pagoServForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const monto = r2(f.get("monto"));
      if (monto <= 0) return;
      const cuenta_id = K() && f.get("cuenta_id") ? Number(f.get("cuenta_id")) : null;
      const gasto = { fecha: f.get("fecha") || iso(new Date()), categoria: s.categoria || "Servicios", descripcion: String(f.get("descripcion") || "").trim() || s.nombre,
        monto, metodo: cuenta_id ? K().nombreDe(cuenta_id) : "Efectivo", servicio_id: s.id };
      if (cuenta_id) gasto.cuenta_id = cuenta_id;
      const { error } = await sb.from("gastos").insert([gasto]);
      if (error) { alert("No se pudo registrar: " + error.message); return; }
      cerrarModal(); await cargar(); refrescarOtros();
    });
  }

  function setup() {
    const sec = document.getElementById("sectionNomina");
    if (!sec) return;
    sec.addEventListener("click", (e) => {
      const g = (sel) => e.target.closest(sel);
      let b;
      if ((b = g("[data-nom-tab]"))) { pestana = b.dataset.nomTab; render(); return; }
      if ((b = g("[data-nom-estado]"))) { filtro.estado = b.dataset.nomEstado; render(); return; }
      if (g("[data-nom-nuevo-emp]")) { abrirEmpleado(null); return; }
      if ((b = g("[data-nom-editar-emp]"))) { abrirEmpleado(b.dataset.nomEditarEmp); return; }
      if ((b = g("[data-nom-borrar-emp]"))) { borrarEmpleado(b.dataset.nomBorrarEmp); return; }
      if ((b = g("[data-nom-toggle]"))) { toggleEmpleado(b.dataset.nomToggle); return; }
      if ((b = g("[data-nom-liquidar]"))) { abrirLiquidacion(b.dataset.nomLiquidar); return; }
      if ((b = g("[data-nom-borrar-liq]"))) { borrarLiquidacion(b.dataset.nomBorrarLiq); return; }
      if ((b = g("[data-nom-recibo]"))) { recibo(b.dataset.nomRecibo); return; }
      if (g("[data-nom-nuevo-serv]")) { abrirServicio(null); return; }
      if ((b = g("[data-nom-editar-serv]"))) { abrirServicio(b.dataset.nomEditarServ); return; }
      if ((b = g("[data-nom-borrar-serv]"))) { borrarServicio(b.dataset.nomBorrarServ); return; }
      if ((b = g("[data-nom-pagar-serv]"))) { abrirPagoServicio(b.dataset.nomPagarServ); return; }
    });
    sec.addEventListener("input", (e) => {
      if (e.target.id === "nomBuscar") {
        filtro.texto = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const n = document.getElementById("nomBuscar"); n.focus(); n.setSelectionRange(pos, pos);
      }
    });
    sec.addEventListener("change", (e) => {
      if (e.target.id === "nomFiltroEmp") { filtro.empleado = e.target.value; render(); }
      if (e.target.id === "nomDesde") { filtro.desde = e.target.value; render(); }
      if (e.target.id === "nomHasta") { filtro.hasta = e.target.value; render(); }
    });
    document.getElementById("nominaRefrescarBtn").addEventListener("click", cargar);
    const modal = document.getElementById("nominaModal");
    modal.addEventListener("click", (e) => { if (e.target === modal || e.target.closest("[data-close-modal='nominaModal']")) cerrarModal(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarModal(); });
    cargar();
  }

  window.NominaAdmin = { setup, cargar, render };
})();
