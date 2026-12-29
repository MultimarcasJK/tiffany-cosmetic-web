// =====================================================================
// SISTEMA TIFFANY · USUARIOS Y PERMISOS (fase 10)
// - Quién entra al panel: el administrador (todo) o una empleada (con límites).
// - Módulo "Usuarios": empleadas, permisos, solicitudes, facturas,
//   registro de actividad y resumen del día.
// La seguridad real está en Supabase (fase10_usuarios.sql). Aquí solo se
// esconde lo que la empleada no puede usar, para que no se confunda.
// =====================================================================
(function () {
  const MODULOS = [
    { k: "pedidos",   n: "Pedidos",              a: [["ver", "Ver"], ["crear", "Crear pedidos"], ["estado", "Cambiar estado"]] },
    { k: "clientes",  n: "Clientes",             a: [["ver", "Ver"], ["editar", "Crear y editar"]] },
    { k: "stock",     n: "Stock",                a: [["ver", "Ver"], ["contar", "Contar / ajustar"], ["ingresar", "Ingreso de mercadería"]] },
    { k: "cobros",    n: "Cobros",               a: [["ver", "Ver"], ["registrar", "Registrar cobros"]] },
    { k: "cierre",    n: "Apertura y cierre",    a: [["usar", "Hacer apertura y cierre"]] },
    { k: "costos",    n: "Costos",               a: [["ver", "Ver costos"], ["editar", "Cambiar costos"]] },
    { k: "productos", n: "Productos y precios",  a: [["editar", "Crear, editar y cambiar precios"]] },
    { k: "gastos",    n: "Gastos",               a: [["usar", "Ver y registrar gastos"]] },
    { k: "compras",   n: "Compras a proveedores", a: [["ver", "Ver compras y costos"], ["registrar", "Registrar compras y pagos"]] },
    { k: "cuentas",   n: "Cuentas",              a: [["usar", "Ver saldos y mover dinero"]] },
    { k: "nomina",    n: "Nómina y servicios",   a: [["servicios", "Solo gastos de servicios"], ["usar", "Acceso completo (con personal y sueldos)"]] },
    { k: "reportes",  n: "Ventas y reportes",    a: [["ver", "Ver ganancias, reportes y panel"]] },
    { k: "balance",   n: "Balance y libro",      a: [["ver", "Acceso completo"]] }
  ];
  const RECOMENDADO = { pedidos: ["ver", "crear", "estado"], clientes: ["ver", "editar"], stock: ["ver", "contar", "ingresar"], cierre: ["usar"], costos: ["ver"] };
  const DIAS = [[1, "L"], [2, "M"], [3, "X"], [4, "J"], [5, "V"], [6, "S"], [7, "D"]];

  // Qué permiso abre cada botón del menú
  const MENU = {
    Panel: () => puede("reportes", "ver"),
    Orders: () => puede("pedidos", "ver"),
    Clientes: () => puede("clientes", "ver"),
    Stock: () => puede("stock", "ver"),
    Cobros: () => puede("cobros", "ver"),
    Products: () => puede("productos", "editar"),
    Catalogos: () => puede("productos", "editar"),
    Compras: () => puede("compras", "ver") || puede("compras", "registrar"),
    Cuentas: () => puede("cuentas", "usar"),
    Cierre: () => puede("cierre", "usar"),
    Gastos: () => puede("gastos", "usar"),
    Nomina: () => puede("nomina", "usar") || puede("nomina", "servicios"),
    Reportes: () => puede("reportes", "ver") || puede("costos", "ver"),
    Conta: () => puede("balance", "ver"),
    Usuarios: () => esAdmin()
  };

  let perfil = null;        // lo que devuelve mi_perfil()
  let listo = false;        // ¿ya se corrió fase10_usuarios.sql?
  let empleadas = [], solicitudes = [], facturas = [], actividad = [];
  let pestana = "empleadas";

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dinero = (n) => "$" + (parseFloat(n) || 0).toFixed(2);
  const hoyEc = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
  const fechaHora = (s) => s ? new Date(s).toLocaleString("es-EC", { timeZone: "America/Guayaquil", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
  const corto = (id) => String(id || "").slice(0, 8);

  function esAdmin() { return !perfil || perfil.admin === true; }
  function puede(modulo, accion) {
    if (esAdmin()) return true;
    return ((perfil.permisos || {})[modulo] || []).includes(accion);
  }
  window.puedeHacer = puede;
  window.esAdministrador = esAdmin;

  // ---------------------------------------------------------------------
  // Entrada al panel
  // ---------------------------------------------------------------------
  async function salirCon(mensaje) {
    try { await sb.auth.signOut(); } catch (e) {}
    alert(mensaje);
    window.location.reload();
    return false;
  }

  function motivoBloqueo(p) {
    if (!p || p.admin) return null;
    if (!p.existe) return "Esta cuenta no tiene acceso al panel de Tiffany Cosmetic.";
    if (!p.activo) return "Tu usuario está desactivado. Habla con el administrador.";
    if (!p.en_horario) {
      const h = p.hora_inicio && p.hora_fin ? ` (tu horario es de ${p.hora_inicio} a ${p.hora_fin})` : "";
      return `Estás fuera de tu horario de acceso${h}. Vuelve a entrar en tu horario.`;
    }
    return null;
  }

  async function leerPerfil() {
    const { data, error } = await sb.rpc("mi_perfil");
    if (error) return { error };
    if (data === true || data === false) return { data: { admin: data } };   // compatibilidad
    return { data };
  }

  // Devuelve true si puede entrar. Si no, cierra la sesión.
  async function iniciar() {
    let r;
    try { r = await leerPerfil(); } catch (e) { r = { error: e }; }
    if (r.error) {
      // fase10 aún no corrida: solo entra el administrador, como antes
      listo = false;
      const { data, error } = await sb.rpc("es_admin");
      if (error || data === true) { perfil = { admin: true }; aplicar(); return true; }
      return salirCon("Esta cuenta no tiene acceso al panel de Tiffany Cosmetic.");
    }
    listo = true;
    perfil = r.data;
    const bloqueo = motivoBloqueo(perfil);
    if (bloqueo) return salirCon(bloqueo);
    aplicar();
    if (!esAdmin()) setInterval(vigilar, 60000);   // si la desactivan o se acaba su horario, sale sola
    else { contarPendientes(); setInterval(contarPendientes, 120000); }
    return true;
  }

  async function vigilar() {
    let r;
    try { r = await leerPerfil(); } catch (e) { return; }
    if (r.error) return;
    const b = motivoBloqueo(r.data);
    if (b) return salirCon(b);
    const antes = JSON.stringify(perfil.permisos), ahora = JSON.stringify(r.data.permisos);
    perfil = r.data;
    if (antes !== ahora) aplicar();
  }

  function moduloPermitido(m) { return !MENU[m] || MENU[m](); }
  function primerModulo() {
    const b = [...document.querySelectorAll("[data-modulo]")].find(x => moduloPermitido(x.dataset.modulo));
    return b ? b.dataset.modulo : "Panel";
  }

  // Esconde lo que no puede usar
  function aplicar() {
    const admin = esAdmin();
    document.body.classList.toggle("modo-empleada", !admin);
    document.querySelectorAll("[data-modulo]").forEach(b => b.classList.toggle("hidden", !moduloPermitido(b.dataset.modulo)));
    // Títulos del menú sin botones visibles
    document.querySelectorAll("[data-menu-titulo]").forEach(t => {
      let sig = t.nextElementSibling, alguno = false;
      while (sig && !sig.hasAttribute("data-menu-titulo")) { if (sig.matches("[data-modulo]") && !sig.classList.contains("hidden")) alguno = true; sig = sig.nextElementSibling; }
      t.classList.toggle("lg:block", alguno);
    });
    const rol = document.getElementById("sistemaRol");
    if (rol) rol.textContent = admin ? "Administración" : (perfil.nombre || "Empleada");
    const ini = document.getElementById("sistemaIniciales");
    if (ini && !admin) ini.textContent = (perfil.nombre || "E").split(/\s+/).map(x => x[0]).join("").slice(0, 2).toUpperCase();
    document.querySelectorAll("[data-permiso]").forEach(el => {
      const [m, a] = el.dataset.permiso.split(":");
      el.classList.toggle("hidden", !puede(m, a));
    });
    // Si está en un módulo que ya no puede ver, se va al primero permitido
    const activo = document.querySelector("[data-modulo].activo");
    if (activo && !moduloPermitido(activo.dataset.modulo) && window.mostrarModulo) window.mostrarModulo(primerModulo());
    if (window.ReportesAdmin && window.ReportesAdmin.render) window.ReportesAdmin.render();
    if (window.NominaAdmin) window.NominaAdmin.render();
  }

  // ---------------------------------------------------------------------
  // Solicitudes de la empleada
  // ---------------------------------------------------------------------
  async function solicitar(tipo, datos) {
    const fila = { tipo, pedido_id: datos.pedido_id || null, motivo: datos.motivo || null, detalle: datos.detalle || null };
    const { error } = await sb.from("solicitudes").insert([fila]);
    if (error) { alert("No se pudo enviar la solicitud: " + error.message); return false; }
    return true;
  }

  // ---------------------------------------------------------------------
  // Módulo Usuarios (solo admin)
  // ---------------------------------------------------------------------
  async function contarPendientes() {
    if (!listo || !esAdmin()) return;
    const [s, f] = await Promise.all([
      sb.from("solicitudes").select("id").eq("estado", "pendiente"),
      sb.from("movimientos_stock").select("id").eq("revisado", false)
    ]);
    const n = (s.data || []).length + (f.data || []).length;
    const b = document.getElementById("usuariosBadge");
    if (b) { b.textContent = n; b.classList.toggle("hidden", !n); }
  }

  async function cargar() {
    const cont = document.getElementById("usuariosContenido");
    if (!cont) return;
    if (!listo) {
      cont.innerHTML = `<p class="p-6 text-center text-amber-800 bg-amber-50 rounded-xl">Falta un paso: corre <b>fase10_usuarios.sql</b> en Supabase para activar los usuarios y permisos.</p>`;
      return;
    }
    const [e, s, f] = await Promise.all([
      sb.rpc("empleadas_listar"),
      sb.from("solicitudes").select("*").order("creado_en", { ascending: false }).limit(100),
      sb.from("movimientos_stock").select("*").eq("tipo", "ingreso").order("fecha", { ascending: false }).limit(80)
    ]);
    empleadas = Array.isArray(e.data) ? e.data : [];
    solicitudes = s.data || [];
    facturas = (f.data || []).filter(m => m.foto_factura || m.revisado === false);
    if (pestana === "actividad") await cargarActividad();
    render();
    contarPendientes();
  }

  function render() {
    const cont = document.getElementById("usuariosContenido");
    if (!cont || !listo) return;
    const pend = solicitudes.filter(x => x.estado === "pendiente").length;
    const fact = facturas.filter(x => x.revisado === false).length;
    const tabs = [["empleadas", "Empleadas", empleadas.length], ["solicitudes", "Solicitudes", pend], ["facturas", "Facturas por revisar", fact], ["actividad", "Registro de actividad", null], ["resumen", "Resumen del día", null]];
    document.getElementById("usuariosTabs").innerHTML = tabs.map(([k, t, n]) =>
      `<button type="button" data-us-tab="${k}" class="px-3 py-1.5 rounded-lg whitespace-nowrap ${pestana === k ? "bg-pink-600 text-white font-bold" : "text-stone-600 hover:text-stone-900"}">${t}${n ? ` <span class="ml-1 text-[10px] px-1.5 rounded-full ${pestana === k ? "bg-pink-700/60" : k === "empleadas" ? "bg-stone-200 text-stone-700" : "bg-red-500 text-white"}">${n}</span>` : ""}</button>`).join("");
    cont.innerHTML = pestana === "empleadas" ? vistaEmpleadas()
      : pestana === "solicitudes" ? vistaSolicitudes()
      : pestana === "facturas" ? vistaFacturas()
      : pestana === "actividad" ? vistaActividad()
      : vistaResumen();
    if (pestana === "facturas") cargarFotos();
    if (pestana === "resumen") cargarResumen();
    if (window.lucide) window.lucide.createIcons();
  }

  // ---------- Empleadas ----------
  function resumenPermisos(p) {
    const partes = MODULOS.filter(m => (p.permisos || {})[m.k] && p.permisos[m.k].length).map(m => m.n);
    return partes.length ? partes.join(", ") : "Sin permisos";
  }
  function vistaEmpleadas() {
    if (!empleadas.length) return `
      <div class="p-8 text-center space-y-3">
        <p class="text-stone-500">Todavía no tienes empleadas con acceso al panel.</p>
        <button type="button" data-us-nueva class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-xl font-bold">+ Agregar empleada</button>
      </div>`;
    return `
      <div class="p-3 flex justify-end border-b border-stone-100"><button type="button" data-us-nueva class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-xl font-bold text-xs">+ Agregar empleada</button></div>
      <table class="w-full text-left text-xs">
        <thead class="bg-[#fdf3f8] text-stone-700 border-b border-[#e9bfdf] uppercase tracking-wider text-[10px]">
          <tr><th class="py-3 px-4">Empleada</th><th class="py-3 px-4">Estado</th><th class="py-3 px-4">Puede usar</th><th class="py-3 px-4">Horario</th><th class="py-3 px-4 text-center">Desc. máx.</th><th class="py-3 px-4">Último ingreso</th><th class="py-3 px-4 text-right">Acciones</th></tr>
        </thead>
        <tbody class="divide-y divide-stone-100">
          ${empleadas.map(p => `
            <tr class="${p.activo ? "" : "opacity-60"}">
              <td class="py-2.5 px-4"><div class="font-bold text-stone-900">${esc(p.nombre)}</div><div class="text-[11px] text-stone-500">${esc(p.email)}</div></td>
              <td class="py-2.5 px-4">${p.activo
                ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">Activa</span>${p.en_horario ? "" : `<div class="text-[10px] text-stone-500 mt-0.5">fuera de horario ahora</div>`}`
                : `<span class="px-2 py-0.5 rounded-full bg-stone-200 text-stone-600 font-bold text-[10px]">Desactivada</span>`}</td>
              <td class="py-2.5 px-4 text-stone-600 max-w-xs">${esc(resumenPermisos(p))}</td>
              <td class="py-2.5 px-4 text-stone-600 whitespace-nowrap">${p.hora_inicio && p.hora_fin ? `${p.hora_inicio} a ${p.hora_fin}` : "Cualquier hora"}<div class="text-[10px] text-stone-400">${(p.dias || []).length === 7 ? "Todos los días" : DIAS.filter(d => (p.dias || []).includes(d[0])).map(d => d[1]).join(" ")}</div></td>
              <td class="py-2.5 px-4 text-center font-bold">${parseFloat(p.descuento_max) || 0}%</td>
              <td class="py-2.5 px-4 text-stone-500 whitespace-nowrap">${fechaHora(p.ultimo_ingreso)}</td>
              <td class="py-2.5 px-4 text-right whitespace-nowrap">
                <button type="button" data-us-editar="${esc(p.user_id)}" class="px-2 py-1 bg-pink-50 hover:bg-pink-100 text-pink-700 rounded-lg font-bold">Permisos</button>
                <button type="button" data-us-clave="${esc(p.user_id)}" class="px-2 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg font-bold">Contraseña</button>
                <button type="button" data-us-activar="${esc(p.user_id)}" data-valor="${p.activo ? "0" : "1"}" class="px-2 py-1 rounded-lg font-bold ${p.activo ? "bg-red-50 hover:bg-red-100 text-red-700" : "bg-emerald-50 hover:bg-emerald-100 text-emerald-800"}">${p.activo ? "Desactivar" : "Activar"}</button>
              </td>
            </tr>`).join("")}
        </tbody>
      </table>`;
  }

  function abrirModal(html, titulo) {
    document.getElementById("usuariosModalTitulo").textContent = titulo;
    document.getElementById("usuariosModalBody").innerHTML = html;
    document.getElementById("usuariosModal").classList.remove("hidden");
    if (window.lucide) window.lucide.createIcons();
  }
  function cerrarModal() { document.getElementById("usuariosModal").classList.add("hidden"); }

  function formEmpleada(p) {
    const nueva = !p;
    p = p || { nombre: "", email: "", permisos: RECOMENDADO, descuento_max: 10, hora_inicio: "09:00", hora_fin: "20:00", dias: [1, 2, 3, 4, 5, 6, 7], activo: true };
    const tiene = (m, a) => ((p.permisos || {})[m] || []).includes(a);
    abrirModal(`
      <form id="usEmpleadaForm" class="space-y-4" data-user="${esc(p.user_id || "")}">
        <div class="grid sm:grid-cols-2 gap-3">
          <label class="space-y-1"><span class="font-semibold text-stone-700">Nombre *</span>
            <input name="nombre" required value="${esc(p.nombre)}" placeholder="Ej.: Glendys" class="w-full border border-stone-200 rounded-lg p-2"></label>
          <label class="space-y-1"><span class="font-semibold text-stone-700">Correo *</span>
            <input name="email" type="email" required value="${esc(p.email)}" ${nueva ? "" : "readonly"} placeholder="correo@ejemplo.com" class="w-full border border-stone-200 rounded-lg p-2 ${nueva ? "" : "bg-stone-50 text-stone-500"}"></label>
          ${nueva ? `<label class="space-y-1 sm:col-span-2"><span class="font-semibold text-stone-700">Contraseña * <span class="font-normal text-stone-400">(mínimo 6 caracteres; dásela a ella)</span></span>
            <input name="clave" type="text" required minlength="6" autocomplete="new-password" class="w-full border border-stone-200 rounded-lg p-2"></label>` : ""}
        </div>
        <div>
          <div class="flex items-center justify-between mb-1.5"><span class="font-bold text-stone-900">Qué puede hacer</span>
            <span class="flex gap-1"><button type="button" data-us-preset="recomendado" class="px-2 py-1 bg-pink-50 text-pink-700 rounded-lg font-bold text-[11px]">Recomendado</button>
            <button type="button" data-us-preset="nada" class="px-2 py-1 bg-stone-100 text-stone-600 rounded-lg font-bold text-[11px]">Quitar todo</button></span></div>
          <div class="border border-[#e9bfdf] rounded-xl divide-y divide-stone-100">
            ${MODULOS.map(m => `
              <div class="px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                <div class="sm:w-40 font-semibold text-stone-800">${m.n}</div>
                <div class="flex flex-wrap gap-x-4 gap-y-1">${m.a.map(([a, t]) => `
                  <label class="inline-flex items-center gap-1.5 text-stone-600"><input type="checkbox" data-perm="${m.k}:${a}" ${tiene(m.k, a) ? "checked" : ""} class="w-4 h-4 accent-[#ca305a]">${t}</label>`).join("")}</div>
              </div>`).join("")}
          </div>
          <p class="text-[11px] text-stone-500 mt-1.5">Cancelar pedidos nunca lo hace la empleada: ella lo solicita y tú lo apruebas en "Solicitudes". Borrar cosas también es solo tuyo.</p>
        </div>
        <div class="grid sm:grid-cols-3 gap-3">
          <label class="space-y-1"><span class="font-semibold text-stone-700">Descuento máximo (%)</span>
            <input name="descuento_max" type="number" min="0" max="100" step="1" value="${parseFloat(p.descuento_max) || 0}" class="w-full border border-stone-200 rounded-lg p-2">
            <span class="text-[10px] text-stone-500">Si quiere dar más, te llega para aprobar.</span></label>
          <label class="space-y-1"><span class="font-semibold text-stone-700">Entra desde</span>
            <input name="hora_inicio" type="time" value="${esc(p.hora_inicio || "")}" class="w-full border border-stone-200 rounded-lg p-2"></label>
          <label class="space-y-1"><span class="font-semibold text-stone-700">Hasta</span>
            <input name="hora_fin" type="time" value="${esc(p.hora_fin || "")}" class="w-full border border-stone-200 rounded-lg p-2">
            <span class="text-[10px] text-stone-500">Vacío = a cualquier hora. Hora de Ecuador.</span></label>
        </div>
        <div><span class="font-semibold text-stone-700">Días que puede entrar</span>
          <div class="flex gap-1.5 mt-1">${DIAS.map(([n, t]) => `<label class="cursor-pointer"><input type="checkbox" data-dia="${n}" ${(p.dias || []).includes(n) ? "checked" : ""} class="peer sr-only"><span class="inline-flex w-8 h-8 items-center justify-center rounded-lg border border-[#e9bfdf] font-bold text-stone-500 peer-checked:bg-pink-600 peer-checked:text-white peer-checked:border-pink-600">${t}</span></label>`).join("")}</div></div>
        <p id="usEmpleadaError" class="hidden text-red-600 font-semibold"></p>
        <div class="flex justify-end gap-2">
          <button type="button" data-us-cerrar class="px-4 py-2 bg-stone-100 hover:bg-stone-200 rounded-lg font-bold text-stone-700">Cancelar</button>
          <button type="submit" class="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-lg font-bold">${nueva ? "Crear empleada" : "Guardar"}</button>
        </div>
      </form>`, nueva ? "Nueva empleada" : "Permisos de " + p.nombre);
  }

  async function guardarEmpleada(form) {
    const f = new FormData(form);
    const err = document.getElementById("usEmpleadaError");
    const mostrarError = (t) => { err.textContent = t; err.classList.remove("hidden"); };
    err.classList.add("hidden");
    const email = String(f.get("email") || "").trim().toLowerCase();
    const nombre = String(f.get("nombre") || "").trim();
    const permisos = {};
    form.querySelectorAll("[data-perm]:checked").forEach(c => { const [m, a] = c.dataset.perm.split(":"); (permisos[m] = permisos[m] || []).push(a); });
    const dias = [...form.querySelectorAll("[data-dia]:checked")].map(c => parseInt(c.dataset.dia));
    if (!dias.length) return mostrarError("Marca al menos un día.");
    const hi = f.get("hora_inicio") || null, hf = f.get("hora_fin") || null;
    if ((hi && !hf) || (!hi && hf)) return mostrarError("Pon las dos horas (desde y hasta) o deja las dos vacías.");
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true; btn.textContent = "Guardando…";
    try {
      const nueva = !form.dataset.user;
      if (nueva) {
        // Se crea la cuenta con un cliente aparte para no cerrar tu sesión
        const alta = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "tiffany-alta-empleada" } });
        const { error } = await alta.auth.signUp({ email, password: String(f.get("clave")) });
        if (error && !/registered|already|exist/i.test(error.message)) {
          return mostrarError("No se pudo crear la cuenta: " + error.message + ". También puedes crearla en Supabase > Authentication > Add user y luego agregarla aquí con el mismo correo.");
        }
      }
      const actual = empleadas.find(x => x.user_id === form.dataset.user);
      const { error } = await sb.rpc("empleada_guardar", {
        p_email: email, p_nombre: nombre, p_permisos: permisos, p_descuento_max: parseFloat(f.get("descuento_max")) || 0,
        p_hora_inicio: hi, p_hora_fin: hf, p_dias: dias, p_activo: actual ? actual.activo : true
      });
      if (error) return mostrarError("No se pudo guardar: " + error.message);
      cerrarModal();
      await cargar();
      if (nueva) alert(`Listo. ${nombre} ya puede entrar en el mismo enlace del panel con:\n\nCorreo: ${email}\nContraseña: la que escribiste\n\nSolo verá lo que marcaste.`);
    } finally {
      btn.disabled = false; btn.textContent = "Guardar";
    }
  }

  async function cambiarClave(userId) {
    const p = empleadas.find(x => x.user_id === userId);
    const clave = prompt(`Nueva contraseña para ${p ? p.nombre : "la empleada"} (mínimo 6 caracteres).\nSe le cerrará la sesión y tendrá que entrar con la nueva.`);
    if (clave === null) return;
    if (clave.trim().length < 6) { alert("La contraseña debe tener al menos 6 caracteres."); return; }
    const { error } = await sb.rpc("empleada_clave", { p_user_id: userId, p_clave: clave.trim() });
    if (error) { alert("No se pudo cambiar: " + error.message); return; }
    alert("Contraseña cambiada.");
  }

  async function activar(userId, valor) {
    const p = empleadas.find(x => x.user_id === userId);
    if (!valor && !confirm(`¿Desactivar a ${p ? p.nombre : "esta empleada"}?\n\nSe le cierra la sesión al instante y no podrá entrar hasta que la actives otra vez.`)) return;
    const { error } = await sb.rpc("empleada_activar", { p_user_id: userId, p_activo: valor });
    if (error) { alert("No se pudo: " + error.message); return; }
    await cargar();
  }

  // ---------- Solicitudes ----------
  function itemsDe(o) {
    const d = o && o.detalle_productos;
    return (d && Array.isArray(d.items)) ? d.items : [];
  }
  function precioLista(id, qty) {
    const p = (products || []).find(x => String(x.id) === String(id));
    if (!p) return null;
    const u = parseFloat(p.precio_unitario ?? p.price) || 0, m = parseFloat(p.precio_mayor ?? p.mayor_price) || u, d = parseFloat(p.precio_docena ?? p.docena_price) || m;
    return qty >= 12 ? d : qty >= 3 ? m : u;
  }
  function vistaSolicitudes() {
    if (!solicitudes.length) return `<p class="p-8 text-center text-stone-400">No hay solicitudes.</p>`;
    const orden = [...solicitudes].sort((a, b) => (a.estado === "pendiente" ? 0 : 1) - (b.estado === "pendiente" ? 0 : 1));
    return `<div class="divide-y divide-stone-100">${orden.map(s => {
      const estado = s.estado === "pendiente" ? `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">Pendiente</span>`
        : s.estado === "aprobada" ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">Aprobada</span>`
        : `<span class="px-2 py-0.5 rounded-full bg-stone-200 text-stone-600 font-bold text-[10px]">Rechazada</span>`;
      let cuerpo = "";
      if (s.tipo === "cancelar_pedido") {
        const o = (orders || []).find(x => String(x.id) === String(s.pedido_id));
        cuerpo = `<div class="font-bold text-stone-900">Cancelar pedido #${esc(corto(s.pedido_id))}</div>
          <div class="text-stone-600">${o ? `${esc(o.nombre_cliente || "Cliente")} · ${dinero(o.total_pagar)} · estado: ${esc(o.estado_pedido || "pendiente")}` : "Pedido no encontrado en la lista"}</div>`;
      } else {
        const ped = (s.detalle && s.detalle.pedido) || {};
        const filas = itemsDe(ped).map(i => {
          const lista = precioLista(i.id, i.cantidad);
          const pct = lista ? Math.round((1 - i.precio_unitario / lista) * 1000) / 10 : null;
          return `<div>${i.cantidad}× ${esc(i.titulo)}: ${dinero(i.precio_unitario)}${lista ? ` <span class="text-stone-400">(lista ${dinero(lista)})</span>${pct > 0 ? ` <b class="text-red-600">−${pct}%</b>` : ""}` : ""}</div>`;
        }).join("");
        cuerpo = `<div class="font-bold text-stone-900">Venta con descuento mayor al permitido · ${esc(ped.nombre_cliente || "Cliente")} · ${dinero(ped.total_pagar)}</div>
          <div class="text-stone-600 text-[11px] mt-0.5">${filas}</div>`;
      }
      return `
        <div class="p-4 flex flex-col sm:flex-row sm:items-start gap-3 ${s.estado === "pendiente" ? "" : "opacity-70"}">
          <div class="flex-1 space-y-1">
            <div class="flex items-center gap-2 text-[11px] text-stone-500">${estado}<span>${esc(s.creado_nombre || "Empleada")} · ${fechaHora(s.creado_en)}</span></div>
            ${cuerpo}
            ${s.motivo ? `<div class="text-stone-700"><span class="text-stone-500">Motivo:</span> ${esc(s.motivo)}</div>` : ""}
            ${s.nota_admin ? `<div class="text-[11px] text-stone-500">Tu nota: ${esc(s.nota_admin)}</div>` : ""}
          </div>
          ${s.estado === "pendiente" ? `<div class="flex gap-2 shrink-0">
            <button type="button" data-us-aprobar="${s.id}" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">Aprobar</button>
            <button type="button" data-us-rechazar="${s.id}" class="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg font-bold">Rechazar</button></div>` : ""}
        </div>`;
    }).join("")}</div>`;
  }

  async function resolver(id, aprobar) {
    const s = solicitudes.find(x => String(x.id) === String(id));
    if (!s) return;
    let nota = null;
    if (!aprobar) { nota = prompt("¿Por qué la rechazas? (opcional, ella lo verá)", ""); if (nota === null) return; }
    if (aprobar && s.tipo === "cancelar_pedido") {
      const o = (orders || []).find(x => String(x.id) === String(s.pedido_id));
      // Si el pedido tiene pagos, pregunta qué pasó con el dinero
      const dineroCancelado = await window.PedidosAdmin.preguntarCancelacion(o || { id: s.pedido_id });
      if (!dineroCancelado) return;
      const { error } = await sb.from("pedidos").update({ estado_pedido: "cancelado" }).eq("id", s.pedido_id);
      if (error) { alert("No se pudo cancelar el pedido: " + error.message); return; }
      if (o) o.estado_pedido = "cancelado";
      await window.PedidosAdmin.aplicarDinero(o || { id: s.pedido_id }, dineroCancelado);
    }
    if (aprobar && s.tipo === "descuento") {
      const ped = s.detalle && s.detalle.pedido;
      if (!ped) { alert("La solicitud no trae los datos del pedido."); return; }
      if (!confirm(`¿Aprobar la venta de ${ped.nombre_cliente || "cliente"} por ${dinero(ped.total_pagar)}? Se guarda el pedido.`)) return;
      const payload = { ...ped, creado_por: s.creado_nombre || null };
      const { data, error } = await sb.from("pedidos").insert([payload]).select().single();
      if (error) { alert("No se pudo guardar el pedido: " + error.message); return; }
      if (Array.isArray(orders)) orders.unshift(data);
      if (window.PedidosAdmin && window.PedidosAdmin.registrarSaldoComoPagado) await window.PedidosAdmin.registrarSaldoComoPagado(data);
    }
    const { error } = await sb.from("solicitudes").update({ estado: aprobar ? "aprobada" : "rechazada", resuelto_en: new Date().toISOString(), nota_admin: nota || null }).eq("id", s.id);
    if (error) { alert("No se pudo guardar la respuesta: " + error.message); return; }
    if (typeof fetchOrders === "function") fetchOrders();
    if (window.StockAdmin) window.StockAdmin.cargar();
    await cargar();
  }

  // ---------- Facturas ----------
  function vistaFacturas() {
    if (!facturas.length) return `<p class="p-8 text-center text-stone-400">No hay ingresos de mercadería por revisar.</p>`;
    const nombreProd = (id) => { const p = (products || []).find(x => String(x.id) === String(id)); return p ? (p.titulo || p.title || p.nombre || id) : id; };
    return `<div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3">${facturas.map(m => `
      <div class="border ${m.revisado === false ? "border-amber-300 bg-amber-50/40" : "border-stone-200"} rounded-xl p-3 space-y-2">
        <div class="flex justify-between gap-2"><div class="font-bold text-stone-900">${esc(nombreProd(m.producto_id))}</div><div class="font-extrabold text-emerald-700 whitespace-nowrap">+${m.cantidad} u.</div></div>
        <div class="text-[11px] text-stone-500">${esc(m.creado_por || "—")} · ${fechaHora(m.fecha)}${m.nota ? " · " + esc(m.nota) : ""}</div>
        ${m.foto_factura ? `<a data-foto="${esc(m.foto_factura)}" target="_blank" rel="noopener" class="block aspect-[4/3] bg-stone-100 rounded-lg overflow-hidden"><img data-foto-img="${esc(m.foto_factura)}" alt="Factura" class="w-full h-full object-cover"></a>`
          : `<div class="aspect-[4/3] bg-stone-50 rounded-lg flex items-center justify-center text-stone-400 text-[11px]">Sin foto de factura</div>`}
        ${m.revisado === false ? `<button type="button" data-us-revisado="${m.id}" class="w-full px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold">Marcar como revisada</button>`
          : `<div class="text-center text-[11px] text-emerald-700 font-bold">✓ Revisada</div>`}
      </div>`).join("")}</div>`;
  }
  async function cargarFotos() {
    for (const el of document.querySelectorAll("[data-foto-img]")) {
      const { data } = await sb.storage.from("facturas").createSignedUrl(el.dataset.fotoImg, 3600);
      if (data && data.signedUrl) { el.src = data.signedUrl; el.parentElement.href = data.signedUrl; }
    }
  }
  async function marcarRevisado(id) {
    const { error } = await sb.rpc("ingreso_revisado", { p_id: parseInt(id) });
    if (error) { alert("No se pudo: " + error.message); return; }
    const m = facturas.find(x => String(x.id) === String(id));
    if (m) m.revisado = true;
    render(); contarPendientes();
  }

  // ---------- Actividad ----------
  const filtroAct = { persona: "", dia: "" };
  async function cargarActividad() {
    let q = sb.from("auditoria").select("*").order("fecha", { ascending: false }).limit(300);
    if (filtroAct.dia) {
      const desde = new Date(filtroAct.dia + "T00:00:00-05:00").toISOString(), hasta = new Date(filtroAct.dia + "T23:59:59-05:00").toISOString();
      q = q.gte("fecha", desde).lte("fecha", hasta);
    }
    const { data } = await q;
    actividad = data || [];
  }
  const ESTADO_TXT = { pendiente: "Pendiente", confirmado: "Confirmado", pagado: "Pagado", enviado: "Enviado", entregado: "Entregado", cancelado: "Cancelado" };
  function frase(a) {
    const d = a.datos || {};
    const nprod = (id) => { const p = (products || []).find(x => String(x.id) === String(id)); return p ? (p.titulo || p.title || p.nombre) : id; };
    const nuevo = (k) => Array.isArray(d[k]) ? d[k][1] : d[k];
    switch (a.tabla) {
      case "pedidos":
        if (a.accion === "insert") return `Creó un pedido de ${esc(d.nombre_cliente || "cliente")} por <b>${dinero(d.total_pagar)}</b>`;
        if (a.accion === "update" && d.estado_pedido) return `Cambió el pedido #${esc(corto(a.registro_id))} a <b>${esc(ESTADO_TXT[nuevo("estado_pedido")] || nuevo("estado_pedido"))}</b>`;
        if (a.accion === "delete") return `Borró el pedido #${esc(corto(a.registro_id))}`;
        return `Editó el pedido #${esc(corto(a.registro_id))}`;
      case "pagos": return a.accion === "insert" && d.monto < 0 ? `Registró una devolución de <b>${dinero(-d.monto)}</b> (${esc(d.metodo || "")})` : a.accion === "insert" ? `Registró un cobro de <b>${dinero(d.monto)}</b> (${esc(d.metodo || "")})` : a.accion === "delete" ? `Borró un cobro de ${dinero(d.monto)}` : "Editó un cobro";
      case "movimientos_stock": {
        const t = { ingreso: "Ingresó", conteo: "Contó", ajuste: "Ajustó", venta: "Venta de", devolucion: "Devolución de" }[d.tipo] || "Movió";
        return `${t} <b>${d.cantidad > 0 && d.tipo !== "conteo" ? "+" : ""}${d.cantidad}</b> de ${esc(nprod(d.producto_id))}${d.tipo === "conteo" && d.stock_resultante != null ? ` (quedó en ${d.stock_resultante})` : ""}`;
      }
      case "cierres_caja": return a.accion === "insert" ? "Hizo la <b>apertura</b> de caja" : d.cerrado_en ? "Hizo el <b>cierre</b> de caja" : "Editó la apertura/cierre";
      case "clientes": return a.accion === "insert" ? `Agregó al cliente ${esc(d.nombre || "")}` : `Editó al cliente #${esc(a.registro_id)}`;
      case "costos": return `Cambió el costo de ${esc(nprod(a.registro_id))}${nuevo("costo") != null ? ` a ${dinero(nuevo("costo"))}` : ""}`;
      case "productos": return a.accion === "update" ? `Editó el producto ${esc(nprod(a.registro_id))} (${Object.keys(d).map(esc).join(", ")})` : a.accion === "insert" ? `Creó el producto ${esc(d.titulo || a.registro_id)}` : `Borró el producto ${esc(d.titulo || a.registro_id)}`;
      case "gastos": return a.accion === "insert" ? `Registró un gasto de <b>${dinero(d.monto)}</b>${d.descripcion ? " (" + esc(d.descripcion) + ")" : ""}` : a.accion === "delete" ? `Borró un gasto de ${dinero(d.monto)}` : "Editó un gasto";
      case "movimientos_cuenta": return a.accion === "insert" ? `Movió dinero: ${dinero(d.monto)}${d.descripcion ? " (" + esc(d.descripcion) + ")" : ""}` : "Editó un movimiento de cuenta";
      case "compras": return a.accion === "insert" ? `Registró la compra a proveedor #${esc(a.registro_id)} por <b>${dinero(d.total)}</b>` : nuevo("estado") === "anulada" ? `Anuló la compra a proveedor #${esc(a.registro_id)}` : `Editó la compra a proveedor #${esc(a.registro_id)}`;
      case "solicitudes": return a.accion === "insert" ? `Pidió aprobación: ${d.tipo === "descuento" ? "descuento mayor" : "cancelar pedido"}` : `Respondió una solicitud: <b>${esc(nuevo("estado") || "")}</b>`;
      default: return `${esc(a.accion)} en ${esc(a.tabla)}`;
    }
  }
  function vistaActividad() {
    const personas = [...new Set(actividad.map(a => a.nombre).filter(Boolean))].sort();
    const lista = actividad.filter(a => a.user_id && (!filtroAct.persona || a.nombre === filtroAct.persona));
    return `
      <div class="p-3 flex flex-wrap gap-2 border-b border-stone-100">
        <select id="usActPersona" class="border border-stone-200 rounded-lg p-2 bg-white"><option value="">Todas las personas</option>${personas.map(p => `<option ${p === filtroAct.persona ? "selected" : ""}>${esc(p)}</option>`).join("")}</select>
        <input id="usActDia" type="date" value="${esc(filtroAct.dia)}" class="border border-stone-200 rounded-lg p-2">
        <span class="self-center text-stone-500">${lista.length} acciones</span>
      </div>
      ${lista.length ? `<div class="divide-y divide-stone-100">${lista.map(a => `
        <div class="px-4 py-2 flex gap-3 items-baseline">
          <span class="text-[11px] text-stone-400 w-28 shrink-0">${fechaHora(a.fecha)}</span>
          <span class="font-bold text-stone-800 w-28 shrink-0 truncate">${esc(a.nombre || "—")}</span>
          <span class="text-stone-700">${frase(a)}</span>
        </div>`).join("")}</div>` : `<p class="p-8 text-center text-stone-400">Sin actividad.</p>`}`;
  }

  // ---------- Resumen del día ----------
  let resumenFecha = hoyEc(), resumenTexto = "";
  function vistaResumen() {
    return `
      <div class="p-3 flex flex-wrap items-center gap-2 border-b border-stone-100">
        <input id="usResFecha" type="date" value="${esc(resumenFecha)}" class="border border-stone-200 rounded-lg p-2">
        <button type="button" id="usResWhatsapp" class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold inline-flex items-center gap-1.5"><i data-lucide="message-circle" class="w-4 h-4"></i>Enviar por WhatsApp</button>
        <button type="button" id="usResCopiar" class="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg font-bold">Copiar</button>
      </div>
      <div id="usResCuerpo" class="p-4"><p class="text-stone-400">Cargando…</p></div>`;
  }
  async function cargarResumen() {
    const cuerpo = document.getElementById("usResCuerpo");
    const { data, error } = await sb.rpc("resumen_empleadas", { p_fecha: resumenFecha });
    if (!cuerpo) return;
    if (error) { cuerpo.innerHTML = `<p class="text-red-600">No se pudo cargar: ${esc(error.message)}</p>`; return; }
    const lista = Array.isArray(data) ? data : [];
    const [y, m, d] = resumenFecha.split("-");
    const lineas = [`*Resumen del equipo · ${d}/${m}/${y}*`, ""];
    lista.forEach(r => {
      lineas.push(`👤 *${r.nombre}* (${r.primera}–${r.ultima})`);
      if (r.pedidos) lineas.push(`• Pedidos creados: ${r.pedidos} por $${(+r.ventas).toFixed(2)}`);
      if (r.cambios_estado) lineas.push(`• Cambios de estado: ${r.cambios_estado}`);
      if (r.cobros) lineas.push(`• Cobros: ${r.cobros} por $${(+r.cobrado).toFixed(2)}`);
      if (r.ingresos) lineas.push(`• Ingresos de mercadería: ${r.ingresos} (${r.unidades_ingresadas} u.)`);
      if (r.conteos) lineas.push(`• Conteos de stock: ${r.conteos}`);
      if (r.aperturas || r.cierres) lineas.push(`• Caja: ${r.aperturas ? "apertura" : ""}${r.aperturas && r.cierres ? " y " : ""}${r.cierres ? "cierre" : ""}`);
      if (r.clientes) lineas.push(`• Clientes nuevos: ${r.clientes}`);
      if (r.gastos) lineas.push(`• Gastos: ${r.gastos}`);
      if (r.solicitudes) lineas.push(`• Solicitudes enviadas: ${r.solicitudes}`);
      lineas.push("");
    });
    if (!lista.length) lineas.push("Nadie registró actividad este día.");
    resumenTexto = lineas.join("\n").trim();
    cuerpo.innerHTML = lista.length ? `<div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">${lista.map(r => `
      <div class="border border-[#e9bfdf] rounded-xl p-3 space-y-1">
        <div class="flex justify-between"><b class="text-stone-900">${esc(r.nombre)}</b><span class="text-[11px] text-stone-500">${esc(r.primera)} – ${esc(r.ultima)}</span></div>
        <div class="grid grid-cols-2 gap-1 text-[11px] text-stone-600">
          <span>Pedidos: <b>${r.pedidos}</b> (${dinero(r.ventas)})</span><span>Cobros: <b>${r.cobros}</b> (${dinero(r.cobrado)})</span>
          <span>Cambios de estado: <b>${r.cambios_estado}</b></span><span>Ingresos: <b>${r.ingresos}</b> (${r.unidades_ingresadas} u.)</span>
          <span>Conteos: <b>${r.conteos}</b></span><span>Caja: <b>${r.aperturas ? "apertura" : "—"}${r.cierres ? " · cierre" : ""}</b></span>
          <span>Clientes nuevos: <b>${r.clientes}</b></span><span>Solicitudes: <b>${r.solicitudes}</b></span>
        </div>
      </div>`).join("")}</div>` : `<p class="text-stone-400 text-center py-6">Nadie registró actividad este día.</p>`;
  }

  // ---------------------------------------------------------------------
  function setup() {
    const sec = document.getElementById("sectionUsuarios");
    if (!sec) return;
    sec.addEventListener("click", async (e) => {
      const t = e.target.closest("[data-us-tab]");
      if (t) { pestana = t.dataset.usTab; if (pestana === "actividad") await cargarActividad(); render(); return; }
      if (e.target.closest("[data-us-nueva]")) return formEmpleada(null);
      const ed = e.target.closest("[data-us-editar]");
      if (ed) return formEmpleada(empleadas.find(x => x.user_id === ed.dataset.usEditar));
      const cl = e.target.closest("[data-us-clave]");
      if (cl) return cambiarClave(cl.dataset.usClave);
      const ac = e.target.closest("[data-us-activar]");
      if (ac) return activar(ac.dataset.usActivar, ac.dataset.valor === "1");
      const ap = e.target.closest("[data-us-aprobar]");
      if (ap) return resolver(ap.dataset.usAprobar, true);
      const re = e.target.closest("[data-us-rechazar]");
      if (re) return resolver(re.dataset.usRechazar, false);
      const rv = e.target.closest("[data-us-revisado]");
      if (rv) return marcarRevisado(rv.dataset.usRevisado);
      if (e.target.closest("#usResWhatsapp")) return window.open("https://wa.me/?text=" + encodeURIComponent(resumenTexto), "_blank");
      if (e.target.closest("#usResCopiar")) { try { await navigator.clipboard.writeText(resumenTexto); alert("Resumen copiado."); } catch (_) { prompt("Copia el resumen:", resumenTexto); } return; }
      if (e.target.closest("#usuariosActualizar")) return cargar();
    });
    sec.addEventListener("change", async (e) => {
      if (e.target.id === "usActPersona") { filtroAct.persona = e.target.value; render(); }
      if (e.target.id === "usActDia") { filtroAct.dia = e.target.value; await cargarActividad(); render(); }
      if (e.target.id === "usResFecha") { resumenFecha = e.target.value || hoyEc(); cargarResumen(); }
    });
    const modal = document.getElementById("usuariosModal");
    modal.addEventListener("click", (e) => {
      if (e.target === modal || e.target.closest("[data-us-cerrar]")) return cerrarModal();
      const pr = e.target.closest("[data-us-preset]");
      if (pr) {
        const form = document.getElementById("usEmpleadaForm");
        form.querySelectorAll("[data-perm]").forEach(c => {
          const [m, a] = c.dataset.perm.split(":");
          c.checked = pr.dataset.usPreset === "recomendado" && (RECOMENDADO[m] || []).includes(a);
        });
      }
    });
    modal.addEventListener("submit", (e) => {
      if (e.target.id === "usEmpleadaForm") { e.preventDefault(); guardarEmpleada(e.target); }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarModal(); });
  }

  window.UsuariosAdmin = { iniciar, setup, cargar, render, aplicar, puede, esAdmin, moduloPermitido, primerModulo, solicitar, perfil: () => perfil, estaListo: () => listo };
})();
