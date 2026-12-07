// ===== Lógica de la página de seguimiento de la boda =====
(function () {                                                        // Encapsula todo para no ensuciar el ámbito global
  "use strict";                                                       // Modo estricto: detecta errores comunes

  // ---------- Configuración y estado ----------
  const C = window.CONFIG;                                            // Configuración definida en config.js
  const LOCAL = ["localhost", "127.0.0.1", ""].includes(location.hostname); // ¿Se abrió en el computador (pruebas) y no en internet?
  const SIN_CONFIG = !C.SUPABASE_URL || !C.SUPABASE_ANON_KEY;         // ¿Falta la conexión a Supabase?
  const DEMO = SIN_CONFIG && LOCAL;                                   // Modo demostración solo en pruebas locales, nunca en la página publicada
  const $ = (s) => document.querySelector(s);                         // Atajo para buscar un elemento
  const S = {                                                         // Estado de la aplicación
    tareas: [],                                                       // Lista de tareas cargadas
    pagos: [],                                                        // Pagos registrados (todas las tareas)
    fpagos: { pagador: "", mes: "" },                                 // Filtros de la lista de movimientos
    historial: [],                                                    // Últimos cambios registrados
    miembros: [],                                                     // Personas autorizadas (correo y nombre)
    vista: "inicio",                                                  // Vista activa
    filtros: { texto: "", grupo: "", responsable: "", estado: "", semaforo: "" }, // Filtros activos
    editando: null,                                                   // Tarea abierta en el modal (null = nueva)
    api: null,                                                        // Capa de datos (demo o Supabase)
    cli: null,                                                        // Cliente de Supabase
    usuario: null,                                                    // Usuario con sesión iniciada
    inv: { grupos: [], personas: [], canciones: [], error: null },    // Invitados, confirmaciones y canciones
    finv: { envia: "", estado: "", texto: "" }                        // Filtros de la vista de invitados
  };                                                                  // Fin del estado
  const CAMPOS = ["codigo", "grupo", "categoria", "tarea", "responsable", "lider", "prioridad", "fecha_limite", "estado", // Campos editables…
    "proveedor", "valor_total", "fecha_proximo_pago", "proximo_paso", "depende_de", "observaciones", "checklist"]; // …que se envían a la base de datos
  const ETIQUETAS = { tarea: "nombre", grupo: "grupo", categoria: "categoría", responsable: "responsable", lider: "líder", // Nombres legibles de campos…
    prioridad: "prioridad", fecha_limite: "fecha límite", estado: "estado", proveedor: "proveedor", valor_total: "valor total", // …para describir…
    valor_abonado: "abono", fecha_proximo_pago: "próximo pago", proximo_paso: "próximo paso", depende_de: "dependencias",     // …los cambios…
    observaciones: "observaciones", codigo: "código", checklist: "checklist", adjuntos: "fotos y archivos" };                                                                        // …en el historial
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]; // Meses abreviados

  // ---------- Utilidades ----------
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); // Escapa texto para HTML
  const hoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };               // Fecha de hoy a medianoche
  const aFecha = (s) => { if (!s) return null; const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }; // "AAAA-MM-DD" → fecha local
  const dias = (s) => Math.round((aFecha(s) - hoy()) / 86400000);                              // Días entre hoy y una fecha
  const fmtFecha = (s) => { const f = aFecha(s); return f ? `${f.getDate()} ${MESES[f.getMonth()]} ${f.getFullYear()}` : "Sin fecha"; }; // Fecha legible
  const fmtCOP = (n) => (n === null || n === undefined || n === "") ? "–" : "$" + Number(n).toLocaleString("es-CO", { maximumFractionDigits: 0 }); // Pesos colombianos
  const clase = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "-"); // Texto → clase CSS ("En proceso" → "en-proceso")
  const vacioANulo = (v) => (v === "" || v === undefined ? null : v);                           // Convierte vacío en null
  const aPesos = (txt) => { const d = String(txt ?? "").replace(/[.,]\d{1,2}$/, "").replace(/\D/g, ""); return d ? Number(d) : null; }; // "32.636.217" o "$ 1,450,000" → 32636217 (quita puntos, comas, $ y centavos)
  const lista = (t) => (Array.isArray(t && t.checklist) ? t.checklist : []); // Checklist de una tarea (siempre una lista)
  const adjuntosDe = (t) => (Array.isArray(t && t.adjuntos) ? t.adjuntos : []); // Fotos y archivos de una tarea (siempre una lista)
  const pagosDe = (id) => S.pagos.filter((p) => String(p.tarea_id) === String(id)); // Pagos de una tarea
  const tareaDe = (id) => S.tareas.find((t) => String(t.id) === String(id)); // Tarea por id
  const hoyISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }; // Fecha de hoy "AAAA-MM-DD" en hora local
  const progreso = (t) => { const l = lista(t); return { hechos: l.filter((i) => i.hecho).length, total: l.length }; }; // Ítems hechos y total
  const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null); // Compara valores, incluidas listas
  const conPuntos = (n) => (n === null || n === undefined || n === "") ? "" : Number(n).toLocaleString("es-CO", { maximumFractionDigits: 0 }); // 32636217 → "32.636.217"

  function semaforo(t) {                                              // Calcula el semáforo de una tarea
    if (t.estado === "Terminado") return "Terminado";                 // Las terminadas no se evalúan
    if (!t.fecha_limite) return "Sin fecha";                          // Sin fecha límite
    const d = dias(t.fecha_limite);                                   // Días que faltan
    if (d < 0) return "Vencida";                                      // Fecha pasada
    if (d <= C.DIAS_ALERTA) return "Próxima";                         // Vence pronto
    return "A tiempo";                                                // Todo bien
  }                                                                   // Fin de semaforo

  const saldo = (t) => (t.valor_total === null || t.valor_total === undefined) ? null : Math.max(0, Number(t.valor_total) - Number(t.valor_abonado || 0)); // Saldo pendiente

  function bloqueadaPor(t) {                                          // Devuelve las dependencias que aún no están listas
    if (!t.depende_de || t.estado === "Terminado") return [];         // Sin dependencias o ya terminada: nada
    return t.depende_de.split(/[,\s]+/).filter(Boolean)               // Separa los códigos
      .map((c) => c.toUpperCase())                                    // Los pasa a mayúsculas
      .filter((c) => { const p = S.tareas.find((x) => x.codigo === c); return p && p.estado !== "Terminado"; }); // Deja solo las pendientes
  }                                                                   // Fin de bloqueadaPor

  function nombreDe(email) {                                          // Nombre de una persona a partir de su correo
    if (!email) return "Alguien";                                     // Sin correo
    const m = S.miembros.find((x) => x.email.toLowerCase() === String(email).toLowerCase()); // Busca en miembros
    return m ? m.nombre : (email === "demo" ? "Tú (demo)" : email);   // Nombre o el mismo correo
  }                                                                   // Fin de nombreDe

  function hace(iso) {                                                // Tiempo relativo ("hace 2 h")
    const min = Math.round((Date.now() - new Date(iso)) / 60000);     // Minutos transcurridos
    if (min < 1) return "ahora";                                      // Menos de un minuto
    if (min < 60) return `hace ${min} min`;                           // Minutos
    if (min < 1440) return `hace ${Math.round(min / 60)} h`;          // Horas
    return `hace ${Math.round(min / 1440)} d`;                        // Días
  }                                                                   // Fin de hace

  let temporizadorAviso;                                              // Temporizador del aviso
  function aviso(msg) {                                               // Muestra un aviso breve abajo
    const a = $("#aviso");                                            // Elemento del aviso
    a.textContent = msg;                                              // Pone el texto
    a.classList.add("visible");                                       // Lo muestra
    clearTimeout(temporizadorAviso);                                  // Cancela el ocultado anterior
    temporizadorAviso = setTimeout(() => a.classList.remove("visible"), 2600); // Lo oculta en 2,6 s
  }                                                                   // Fin de aviso

  // ---------- Capa de datos: modo demostración ----------
  function apiDemo() {                                                // Guarda en memoria y en el navegador
    const CLAVE = "boda-seguimiento-demo";                            // Clave de almacenamiento local
    let datos = null;                                                 // Tareas en memoria
    try { datos = JSON.parse(localStorage.getItem(CLAVE)); } catch (e) { datos = null; } // Intenta leer lo guardado
    if (!Array.isArray(datos)) datos = window.DATOS_INICIALES.map((t, i) => ({ id: i + 1, ...t })); // Si no hay, usa los datos iniciales
    const hist = [];                                                  // Historial en memoria
    let pagos = [];                                                   // Pagos de demostración
    try { pagos = JSON.parse(localStorage.getItem(CLAVE + "-pagos")) || []; } catch (e) { pagos = []; } // Intenta leer los guardados
    if (!pagos.length) datos.filter((t) => Number(t.valor_abonado) > 0).forEach((t, i) => pagos.push({ id: i + 1, tarea_id: t.id, fecha: null, monto: Number(t.valor_abonado), pagado_por: "Juan", medio: null, nota: "Pago de demostración" })); // Crea pagos a partir de los abonos
    const recalcular = () => {                                        // Recalcula el abonado de cada tarea con sus pagos
      datos.forEach((t) => { const s = pagos.filter((p) => p.tarea_id === t.id).reduce((a, p) => a + Number(p.monto), 0); t.valor_abonado = s || null; }); // Suma por tarea
      try { localStorage.setItem(CLAVE + "-pagos", JSON.stringify(pagos)); localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) { /* sin almacenamiento */ } // Guarda
    };                                                                // Fin de recalcular
    const persistir = () => { try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) { /* sin almacenamiento */ } }; // Guarda si se puede
    const invDemo = {                                                 // Invitados ficticios para probar la vista
      grupos: [                                                       // Grupos (un mensaje cada uno)
        { codigo: "demo01", para: "Ana y Juan", envia: "Juan", celular: "573000000000", orden: 0, es_prueba: true, enviado_en: null, respondido_en: null }, // Prueba
        { codigo: "demo02", para: "Tía Luz y Pedro", envia: "Ana", celular: "573000000001", orden: 1, es_prueba: false, enviado_en: "2026-11-02T15:00:00Z", enviado_por: "demo", respondido_en: "2026-11-03T15:00:00Z" }, // Respondió
        { codigo: "demo03", para: "Primo Andrés", envia: "Juan", celular: "573000000002", orden: 2, es_prueba: false, enviado_en: "2026-11-02T16:00:00Z", enviado_por: "demo", respondido_en: null }, // Enviado sin respuesta
        { codigo: "demo04", para: "Familia Gómez", envia: "Ana", celular: "573000000003", orden: 3, es_prueba: false, enviado_en: null, respondido_en: null } // Sin enviar
      ],                                                              // Fin de grupos
      personas: [                                                     // Personas de cada grupo
        { id: 1, codigo: "demo01", nombre: "Ana", orden: 0, asiste: null }, { id: 2, codigo: "demo01", nombre: "Juan", orden: 1, asiste: null }, // Prueba
        { id: 3, codigo: "demo02", nombre: "Tía Luz", orden: 0, asiste: true }, { id: 4, codigo: "demo02", nombre: "Pedro", orden: 1, asiste: false }, // Respondió
        { id: 5, codigo: "demo03", nombre: "Andrés", orden: 0, asiste: null }, // Sin respuesta
        { id: 6, codigo: "demo04", nombre: "Marta", orden: 0, asiste: null }, { id: 7, codigo: "demo04", nombre: "Luis", orden: 1, asiste: null }, { id: 8, codigo: "demo04", nombre: "Sofía", orden: 2, asiste: null } // Sin enviar
      ],                                                              // Fin de personas
      canciones: [                                                    // Canciones sugeridas
        { id: 1, codigo: "demo02", nombre: null, cancion: "Vivir mi vida", artista: "Marc Anthony", creado_en: "2026-11-03T15:05:00Z" }, // Con enlace
        { id: 2, codigo: null, nombre: "Tía Rosa", cancion: "vivir mi vida", artista: "marc anthony", creado_en: "2026-11-04T10:00:00Z" }, // Repetida (otra escritura)
        { id: 3, codigo: "demo02", nombre: null, cancion: "La bilirrubina", artista: null, creado_en: "2026-11-03T15:06:00Z" } // Sin artista
      ]                                                               // Fin de canciones
    };                                                                // Fin de invitados de demostración
    return {                                                          // Métodos de la capa
      async listar() { return datos.map((t) => ({ ...t })); },        // Devuelve copia de las tareas
      async historial() { return hist.slice(0, 30); },                // Devuelve los últimos 30 cambios
      async guardar(t) {                                              // Crea o edita
        const ahora = new Date().toISOString();                       // Momento actual
        if (t.id) {                                                   // Si ya existe
          const i = datos.findIndex((x) => x.id === t.id);            // Busca su posición
          const cambios = {};                                         // Diferencias
          CAMPOS.forEach((k) => { if (!igual(datos[i][k], t[k])) cambios[k] = { antes: datos[i][k] ?? null, despues: t[k] ?? null }; }); // Compara campo por campo
          datos[i] = { ...datos[i], ...t, actualizado_en: ahora, actualizado_por: "demo" }; // Actualiza
          if (Object.keys(cambios).length) hist.unshift({ tarea_codigo: t.codigo, tarea_titulo: t.tarea, accion: "editó", cambios, usuario: "demo", fecha: ahora }); // Anota
        } else {                                                      // Si es nueva
          t.id = Math.max(0, ...datos.map((x) => x.id)) + 1;          // Le asigna un id
          datos.push({ ...t, actualizado_en: ahora, actualizado_por: "demo" }); // La agrega
          hist.unshift({ tarea_codigo: t.codigo, tarea_titulo: t.tarea, accion: "creó", usuario: "demo", fecha: ahora }); // Anota
        }                                                             // Fin del if
        persistir();                                                  // Guarda en el navegador
        return t;                                                     // Devuelve la tarea
      },                                                              // Fin de guardar
      async eliminar(t) {                                             // Elimina una tarea
        datos = datos.filter((x) => x.id !== t.id);                   // La quita de la lista
        hist.unshift({ tarea_codigo: t.codigo, tarea_titulo: t.tarea, accion: "eliminó", usuario: "demo", fecha: new Date().toISOString() }); // Anota
        persistir();                                                  // Guarda en el navegador
      },                                                              // Fin de eliminar
      escuchar() { /* en demo no hay otros usuarios */ },             // Sin tiempo real
      async adjuntar() { throw new Error("Las fotos solo funcionan en la página publicada"); }, // Sin almacenamiento en demo
      async quitarAdjunto() { throw new Error("Las fotos solo funcionan en la página publicada"); }, // Sin almacenamiento en demo
      async urls() { return {}; },                                   // Sin enlaces en demo
      async listarPagos() { return pagos.map((p) => ({ ...p })); },    // Pagos de demostración
      async guardarPago(p, archivo) {                                 // Crea o edita un pago
        if (archivo) throw new Error("Los comprobantes solo funcionan en la página publicada"); // Sin almacenamiento en demo
        if (p.id) { const i = pagos.findIndex((x) => x.id === p.id); pagos[i] = { ...pagos[i], ...p }; } // Edita
        else { p.id = Math.max(0, ...pagos.map((x) => x.id)) + 1; pagos.push({ ...p }); } // Crea
        recalcular();                                                 // Actualiza abonados
        return p;                                                     // Devuelve el pago
      },                                                              // Fin de guardarPago
      async eliminarPago(p) { pagos = pagos.filter((x) => x.id !== p.id); recalcular(); }, // Elimina y recalcula
      async listarInvitados() { return invDemo; },                   // Invitados de demostración
      async marcarEnviado(codigo, enviado) { const g = invDemo.grupos.find((x) => x.codigo === codigo); g.enviado_en = enviado ? new Date().toISOString() : null; g.enviado_por = enviado ? "demo" : null; }, // Marca en memoria
      escucharInvitados() { /* en demo no hay otros usuarios */ }    // Sin tiempo real
    };                                                                // Fin de métodos
  }                                                                   // Fin de apiDemo

  // ---------- Capa de datos: Supabase ----------
  function apiSupabase(cli) {                                         // Lee y escribe en la base de datos
    const fila = (t) => { const f = {}; CAMPOS.forEach((k) => { f[k] = k === "checklist" ? lista(t) : vacioANulo(t[k]); }); return f; }; // Solo campos editables (checklist nunca vacío)
    return {                                                          // Métodos de la capa
      async listar() {                                                // Trae todas las tareas
        const { data, error } = await cli.from("tareas").select("*").order("codigo"); // Consulta ordenada por código
        if (error) throw error;                                       // Propaga el error
        return data;                                                  // Devuelve las filas
      },                                                              // Fin de listar
      async historial() {                                             // Trae los últimos cambios
        const { data, error } = await cli.from("historial").select("*").order("fecha", { ascending: false }).limit(30); // 30 más recientes
        if (error) throw error;                                       // Propaga el error
        return data;                                                  // Devuelve las filas
      },                                                              // Fin de historial
      async guardar(t, original) {                                    // Crea o edita (original = cómo estaba antes de editar)
        let datos = fila(t);                                          // Por defecto, todos los campos editables
        if (t.id && original) {                                       // Si es edición y se conoce la versión anterior…
          const antes = fila(original);                               // …campos como estaban al abrir la tarea
          const nuevo = fila(t);                                      // Campos como quedaron al guardar
          datos = {};                                                 // Solo se enviarán los campos cambiados
          CAMPOS.forEach((k) => { const cambio = k === "checklist" ? !igual(nuevo[k], antes[k]) : String(nuevo[k] ?? "") !== String(antes[k] ?? ""); if (cambio) datos[k] = nuevo[k]; }); // Compara campo por campo
          if (!Object.keys(datos).length) return t;                   // Nada cambió: no se escribe
        }                                                             // Así no se pisan cambios que hizo la otra persona en otros campos
        const consulta = t.id                                         // Si tiene id…
          ? cli.from("tareas").update(datos).eq("id", t.id)           // …actualiza solo esos campos
          : cli.from("tareas").insert(datos);                         // …si no, inserta una nueva
        const { data, error } = await consulta.select().single();     // Ejecuta y devuelve la fila guardada
        if (error) throw error;                                       // Propaga el error
        return data;                                                  // Devuelve la fila
      },                                                              // Fin de guardar
      async eliminar(t) {                                             // Elimina una tarea
        const { error } = await cli.from("tareas").delete().eq("id", t.id); // Borra por id
        if (error) throw error;                                       // Propaga el error
        const rutas = adjuntosDe(t).map((a) => a.ruta)                // Archivos que tenía la tarea…
          .concat(pagosDe(t.id).filter((p) => p.comprobante && p.comprobante.ruta).map((p) => p.comprobante.ruta)); // …y comprobantes de sus pagos
        if (rutas.length) await cli.storage.from("adjuntos").remove(rutas); // Los borra del almacenamiento (si falla, quedan huérfanos pero no visibles)
      },                                                              // Fin de eliminar
      async adjuntar(t, archivo) {                                    // Sube un archivo y lo agrega a la tarea
        const ext = ((archivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg"); // Extensión limpia
        const ruta = `${t.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`; // Ruta única: carpeta por tarea
        const { error: e1 } = await cli.storage.from("adjuntos").upload(ruta, archivo, { contentType: archivo.type, upsert: false }); // Sube el archivo
        if (e1) throw e1;                                             // Propaga el error
        const nuevo = { ruta, nombre: archivo.name, tipo: archivo.type, tamano: archivo.size, subido_por: S.usuario ? S.usuario.email : null, fecha: new Date().toISOString() }; // Datos del adjunto
        const { data: actual, error: e2 } = await cli.from("tareas").select("adjuntos").eq("id", t.id).single(); // Lee la lista actual (por si el otro también subió algo)
        if (e2) { await cli.storage.from("adjuntos").remove([ruta]); throw e2; } // Si falla, deshace la subida
        const listaNueva = [...adjuntosDe(actual), nuevo];            // Agrega el nuevo al final
        const { error: e3 } = await cli.from("tareas").update({ adjuntos: listaNueva }).eq("id", t.id); // Guarda solo la lista de adjuntos
        if (e3) { await cli.storage.from("adjuntos").remove([ruta]); throw e3; } // Si falla, deshace la subida
        return listaNueva;                                            // Devuelve la lista actualizada
      },                                                              // Fin de adjuntar
      async quitarAdjunto(t, ruta) {                                  // Quita un archivo de la tarea
        const { data: actual, error: e1 } = await cli.from("tareas").select("adjuntos").eq("id", t.id).single(); // Lista actual
        if (e1) throw e1;                                             // Propaga el error
        const listaNueva = adjuntosDe(actual).filter((a) => a.ruta !== ruta); // Lista sin ese archivo
        const { error: e2 } = await cli.from("tareas").update({ adjuntos: listaNueva }).eq("id", t.id); // Guarda la lista
        if (e2) throw e2;                                             // Propaga el error
        await cli.storage.from("adjuntos").remove([ruta]);            // Borra el archivo del almacenamiento
        return listaNueva;                                            // Devuelve la lista actualizada
      },                                                              // Fin de quitarAdjunto
      async listarPagos() {                                           // Trae todos los pagos
        const { data, error } = await cli.from("pagos").select("*").order("fecha", { ascending: false, nullsFirst: false }).order("id", { ascending: false }); // Más recientes primero
        if (error) throw error;                                       // Propaga el error
        return data;                                                  // Devuelve las filas
      },                                                              // Fin de listarPagos
      async guardarPago(p, archivo) {                                 // Crea o edita un pago (con comprobante opcional)
        const datos = { tarea_id: p.tarea_id, fecha: p.fecha, monto: p.monto, pagado_por: p.pagado_por, medio: p.medio, nota: p.nota, comprobante: p.comprobante ?? null }; // Campos del pago
        let nuevaRuta = null;                                         // Ruta del comprobante nuevo (si se sube)
        if (archivo) {                                                // Si trae comprobante nuevo
          const ext = ((archivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg"); // Extensión limpia
          nuevaRuta = `pagos/${p.tarea_id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`; // Ruta única
          const { error: e1 } = await cli.storage.from("adjuntos").upload(nuevaRuta, archivo, { contentType: archivo.type, upsert: false }); // Sube el comprobante
          if (e1) throw e1;                                           // Propaga el error
          datos.comprobante = { ruta: nuevaRuta, nombre: archivo.name, tipo: archivo.type }; // Lo asocia al pago
        }                                                             // Fin del comprobante
        const consulta = p.id ? cli.from("pagos").update(datos).eq("id", p.id) : cli.from("pagos").insert(datos); // Edita o crea
        const { data, error } = await consulta.select().single();     // Ejecuta
        if (error) { if (nuevaRuta) await cli.storage.from("adjuntos").remove([nuevaRuta]); throw error; } // Si falla, deshace la subida
        const anterior = p.comprobanteAnterior;                       // Comprobante que había antes
        if (anterior && anterior.ruta && (!datos.comprobante || datos.comprobante.ruta !== anterior.ruta)) await cli.storage.from("adjuntos").remove([anterior.ruta]); // Borra el reemplazado o quitado
        return data;                                                  // Devuelve el pago guardado
      },                                                              // Fin de guardarPago
      async eliminarPago(p) {                                         // Elimina un pago
        const { error } = await cli.from("pagos").delete().eq("id", p.id); // Borra la fila
        if (error) throw error;                                       // Propaga el error
        if (p.comprobante && p.comprobante.ruta) await cli.storage.from("adjuntos").remove([p.comprobante.ruta]); // Borra su comprobante
      },                                                              // Fin de eliminarPago
      async urls(rutas) {                                             // Enlaces temporales (1 hora) para ver archivos privados
        if (!rutas.length) return {};                                 // Sin archivos, nada que pedir
        const { data, error } = await cli.storage.from("adjuntos").createSignedUrls(rutas, 3600); // Pide los enlaces
        if (error) throw error;                                       // Propaga el error
        const mapa = {};                                              // Ruta → enlace
        (data || []).forEach((d) => { if (d.signedUrl) mapa[d.path] = d.signedUrl; }); // Llena el mapa
        return mapa;                                                  // Devuelve el mapa
      },                                                              // Fin de urls
      escuchar(alCambiar) {                                           // Se suscribe a cambios en tiempo real
        cli.channel("cambios-boda")                                   // Canal propio
          .on("postgres_changes", { event: "*", schema: "public", table: "tareas" }, alCambiar) // Cualquier cambio en tareas
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "historial" }, alCambiar) // Nuevas entradas de historial
          .on("postgres_changes", { event: "*", schema: "public", table: "pagos" }, alCambiar) // Cualquier cambio en pagos
          .subscribe();                                               // Activa la suscripción
      },                                                              // Fin de escuchar
      async listarInvitados() {                                       // Trae grupos, personas y canciones
        const [g, p, c] = await Promise.all([                         // Tres consultas en paralelo
          cli.from("inv_grupos").select("*").order("orden"),           // Grupos en el orden del Excel
          cli.from("inv_personas").select("*").order("orden"),         // Personas
          cli.from("inv_canciones").select("*").order("creado_en", { ascending: false }) // Canciones, más recientes primero
        ]);                                                           // Fin de las consultas
        const error = g.error || p.error || c.error;                  // Primer error, si hubo
        if (error) throw error;                                       // Propaga el error
        return { grupos: g.data, personas: p.data, canciones: c.data }; // Devuelve todo
      },                                                              // Fin de listarInvitados
      async marcarEnviado(codigo, enviado) {                          // Marca o desmarca un grupo como enviado
        const datos = enviado ? { enviado_en: new Date().toISOString(), enviado_por: S.usuario ? S.usuario.email : null } : { enviado_en: null, enviado_por: null }; // Fecha y quién (o vacío)
        const { error } = await cli.from("inv_grupos").update(datos).eq("codigo", codigo); // Guarda
        if (error) throw error;                                       // Propaga el error
      },                                                              // Fin de marcarEnviado
      escucharInvitados(alCambiar) {                                  // Tiempo real de invitados (canal aparte: si las tablas aún no existen, no afecta las tareas)
        cli.channel("cambios-invitados")                              // Canal propio
          .on("postgres_changes", { event: "*", schema: "public", table: "inv_grupos" }, alCambiar)    // Enviados y respuestas
          .on("postgres_changes", { event: "*", schema: "public", table: "inv_personas" }, alCambiar)  // Confirmaciones
          .on("postgres_changes", { event: "*", schema: "public", table: "inv_canciones" }, alCambiar) // Canciones nuevas
          .subscribe();                                               // Activa la suscripción
      }                                                               // Fin de escucharInvitados
    };                                                                // Fin de métodos
  }                                                                   // Fin de apiSupabase

  // ---------- Carga de datos ----------
  async function cargar() {                                           // Trae tareas e historial y redibuja
    try {                                                             // Intenta
      const [tareas, historial, pagos] = await Promise.all([S.api.listar(), S.api.historial(), S.api.listarPagos()]); // Tres consultas en paralelo
      S.tareas = tareas;                                              // Guarda las tareas
      S.pagos = pagos;                                                // Guarda los pagos
      S.historial = historial;                                        // Guarda el historial
    } catch (e) {                                                     // Si falla
      aviso("No se pudo cargar: " + (e.message || e));                // Avisa
    }                                                                 // Fin del try
    try {                                                             // Invitados por separado: si falla, las tareas igual se ven
      S.inv = { ...(await S.api.listarInvitados()), error: null };    // Grupos, personas y canciones
    } catch (e) {                                                     // Si las tablas aún no existen u otro error
      S.inv = { grupos: [], personas: [], canciones: [], error: e.message || String(e) }; // Guarda el error para mostrarlo en la vista
    }                                                                 // Fin del try de invitados
    render();                                                         // Redibuja
  }                                                                   // Fin de cargar

  let temporizadorRecarga;                                            // Temporizador para agrupar recargas
  const programarRecarga = () => { clearTimeout(temporizadorRecarga); temporizadorRecarga = setTimeout(cargar, 400); }; // Recarga una vez tras varios eventos

  // ---------- Filtros ----------
  function filtradas() {                                              // Aplica los filtros a las tareas
    const f = S.filtros;                                              // Filtros activos
    const q = f.texto.trim().toLowerCase();                           // Texto buscado
    return S.tareas.filter((t) =>                                     // Filtra
      (!f.grupo || t.grupo === f.grupo) &&                            // Por grupo
      (!f.responsable || t.responsable === f.responsable) &&          // Por responsable
      (!f.estado || t.estado === f.estado) &&                         // Por estado
      (!f.semaforo || semaforo(t) === f.semaforo) &&                  // Por semáforo
      (!q || [t.codigo, t.tarea, t.categoria, t.proveedor, t.proximo_paso, t.observaciones, t.grupo] // Campos donde buscar
        .some((v) => String(v || "").toLowerCase().includes(q)))      // Coincide en alguno
    );                                                                // Fin del filtro
  }                                                                   // Fin de filtradas

  function gruposOrdenados(lista) {                                   // Grupos en el orden de config, más los que aparezcan
    const base = Object.values(C.GRUPOS);                             // Grupos configurados
    const extra = [...new Set(lista.map((t) => t.grupo))].filter((g) => !base.includes(g)); // Grupos no configurados
    return [...base, ...extra];                                       // Unión ordenada
  }                                                                   // Fin de gruposOrdenados

  // ---------- Piezas visuales reutilizables ----------
  const chipEstado = (e) => `<span class="chip estado-${clase(e)}">${esc(e)}</span>`;        // Etiqueta de estado
  function chipFecha(t) {                                             // Etiqueta de fecha con color de semáforo
    const s = semaforo(t);                                            // Semáforo
    if (s === "Terminado") return `<span class="chip terminado">✓ ${esc(fmtFecha(t.fecha_limite))}</span>`; // Terminada
    if (s === "Sin fecha") return `<span class="chip">Sin fecha</span>`;                          // Sin fecha
    const d = dias(t.fecha_limite);                                   // Días restantes
    const extra = s === "Vencida" ? ` · hace ${-d} d` : (d === 0 ? " · hoy" : ` · en ${d} d`);  // Texto complementario
    return `<span class="chip ${clase(s)}">${esc(fmtFecha(t.fecha_limite))}${extra}</span>`;   // Etiqueta final
  }                                                                   // Fin de chipFecha
  function chipChecklist(t) {                                         // Etiqueta "☑ 2/5" con el avance del checklist
    const p = progreso(t);                                            // Ítems hechos y total
    if (!p.total) return "";                                          // Sin checklist, sin etiqueta
    return `<span class="chip${p.hechos === p.total ? " terminado" : ""}" title="Checklist">☑ ${p.hechos}/${p.total}</span>`; // Verde si está completo
  }                                                                   // Fin de chipChecklist
  function chipAdjuntos(t) {                                          // Etiqueta "📎 2" con la cantidad de adjuntos
    const n = adjuntosDe(t).length;                                   // Cantidad de fotos y archivos
    return n ? `<span class="chip" title="Fotos y archivos">📎 ${n}</span>` : ""; // Solo si hay
  }                                                                   // Fin de chipAdjuntos
  function chipBloqueo(t) {                                           // Etiqueta "espera a…"
    const b = bloqueadaPor(t);                                        // Dependencias pendientes
    return b.length ? `<span class="chip bloqueada" title="Depende de tareas no terminadas">⏳ ${esc(b.join(", "))}</span>` : ""; // Solo si hay
  }                                                                   // Fin de chipBloqueo
  function filaTarea(t, derecha) {                                    // Fila compacta clicable
    return `<div class="fila" data-id="${t.id}"><span class="codigo">${esc(t.codigo)}</span>` + // Código
      `<span class="texto">${esc(t.tarea)} <span class="sub">${esc(t.responsable)}${t.lider ? " · lidera " + esc(t.lider) : ""}</span></span>` + // Nombre y responsable
      `${derecha || chipFecha(t)}</div>`;                             // Parte derecha
  }                                                                   // Fin de filaTarea

  // ---------- Vista: Inicio ----------
  function vistaInicio() {                                            // Resumen general
    const T = S.tareas;                                               // Todas las tareas
    const n = (e) => T.filter((t) => t.estado === e).length;          // Conteo por estado
    const listos = n("Terminado");                                    // Tareas terminadas
    const venc = T.filter((t) => semaforo(t) === "Vencida").sort((a, b) => a.fecha_limite.localeCompare(b.fecha_limite)); // Vencidas, más antiguas primero
    const prox = T.filter((t) => semaforo(t) === "Próxima").sort((a, b) => a.fecha_limite.localeCompare(b.fecha_limite)); // Próximas, más cercanas primero
    const saldoTotal = T.reduce((s, t) => s + (saldo(t) || 0), 0);    // Saldo pendiente total
    const avance = T.length ? Math.round((listos / T.length) * 100) : 0; // Porcentaje de avance
    let h = `<div class="kpis">` +                                    // Indicadores
      `<div class="kpi ok"><b>${avance}%</b><span>Avance (${listos} de ${T.length})</span></div>` + // Avance
      `<div class="kpi"><b>${n("En proceso")}</b><span>En proceso</span></div>` +                  // En proceso
      `<div class="kpi alerta"><b>${venc.length}</b><span>Vencidas</span></div>` +                 // Vencidas
      `<div class="kpi proximo"><b>${prox.length}</b><span>Vencen en ≤${C.DIAS_ALERTA} días</span></div>` + // Próximas
      `<div class="kpi"><b style="font-size:26px">${fmtCOP(saldoTotal)}</b><span>Saldo por pagar</span></div>` + // Saldo
      `</div>`;                                                       // Fin de indicadores
    h += `<div class="dos-columnas"><div>`;                           // Columna izquierda
    h += `<h2 class="seccion-titulo">Avance por grupo</h2>`;          // Título
    h += `<div class="leyenda"><span><i style="background:var(--salvia)"></i>Terminado</span><span><i style="background:var(--azul);opacity:.7"></i>En proceso</span></div>`; // Leyenda
    gruposOrdenados(T).forEach((g) => {                               // Por cada grupo
      const G = T.filter((t) => t.grupo === g);                       // Tareas del grupo
      if (!G.length) return;                                          // Omite grupos vacíos
      const pct = (e) => (G.filter((t) => t.estado === e).length / G.length) * 100; // Porcentaje por estado
      const v = G.filter((t) => semaforo(t) === "Vencida").length;    // Vencidas del grupo
      h += `<div class="grupo-avance" data-grupo="${esc(g)}" title="Ver en la lista">` + // Fila clicable
        `<span class="nombre">${esc(g)}${v ? ` <span class="chip vencida">${v} vencida${v > 1 ? "s" : ""}</span>` : ""}</span>` + // Nombre y vencidas
        `<span class="cifra">${G.filter((t) => t.estado === "Terminado").length}/${G.length}</span>` + // Listas/total
        `<div class="barra"><i class="b-listo" style="width:${pct("Terminado")}%"></i><i class="b-proceso" style="width:${pct("En proceso")}%"></i></div></div>`; // Barra
    });                                                               // Fin de grupos
    h += `</div><div>`;                                               // Columna derecha
    h += `<h2 class="seccion-titulo">Vencidas</h2>`;                  // Título
    h += venc.length ? venc.map((t) => filaTarea(t)).join("") : `<p class="vacio">Nada vencido. 🎉</p>`; // Lista o mensaje
    h += `<h2 class="seccion-titulo">Próximos ${C.DIAS_ALERTA} días</h2>`; // Título
    h += prox.length ? prox.map((t) => filaTarea(t)).join("") : `<p class="vacio">Nada vence en los próximos ${C.DIAS_ALERTA} días.</p>`; // Lista o mensaje
    h += `<h2 class="seccion-titulo">Actividad reciente</h2>`;        // Título
    h += S.historial.length ? S.historial.slice(0, 12).map(describir).join("") : `<p class="vacio">Aún no hay cambios registrados.</p>`; // Historial
    h += `</div></div>`;                                              // Cierra columnas
    return h;                                                         // Devuelve el HTML
  }                                                                   // Fin de vistaInicio

  function describir(ev) {                                            // Texto de un evento del historial
    let detalle = "";                                                 // Detalle del cambio
    if (ev.accion === "editó" && ev.cambios) {                        // Si fue edición
      detalle = Object.entries(ev.cambios).slice(0, 3).map(([k, v]) => // Hasta 3 campos
        k === "estado" ? `estado: ${esc(v.antes)} → <b>${esc(v.despues)}</b>` : esc(ETIQUETAS[k] || k) // Estado con detalle; otros solo el nombre
      ).join(", ");                                                   // Separados por coma
      detalle = detalle ? ` (${detalle})` : "";                       // Entre paréntesis
    }                                                                 // Fin del if
    if (ev.cambios && ev.cambios.pago) detalle = ` (${fmtCOP(ev.cambios.pago.monto)} · pagó ${esc(ev.cambios.pago.pagado_por)})`; // Detalle de un pago
    return `<div class="actividad"><b>${esc(nombreDe(ev.usuario))}</b> ${esc(ev.accion)} <span class="codigo">${esc(ev.tarea_codigo)}</span> ${esc(ev.tarea_titulo)}${detalle} <small>· ${hace(ev.fecha)}</small></div>`; // Línea final
  }                                                                   // Fin de describir

  // ---------- Vista: Tablero ----------
  function vistaTablero() {                                           // Columnas por estado
    const lista = filtradas();                                        // Tareas filtradas
    const orden = { "Vencida": 0, "Próxima": 1, "A tiempo": 2, "Sin fecha": 3, "Terminado": 4 }; // Prioridad visual del semáforo
    return `<div class="tablero">` + C.ESTADOS.map((e) => {           // Una columna por estado
      const col = lista.filter((t) => t.estado === e)                 // Tareas de ese estado
        .sort((a, b) => orden[semaforo(a)] - orden[semaforo(b)] || String(a.fecha_limite || "9").localeCompare(String(b.fecha_limite || "9"))); // Urgentes primero
      return `<section class="columna" data-estado="${esc(e)}"><h3><span>${esc(e)}</span><span>${col.length}</span></h3>` + // Encabezado
        `<div class="columna-tarjetas">` + (col.map(tarjeta).join("") || `<p class="vacio">—</p>`) + `</div></section>`; // Tarjetas con desplazamiento propio
    }).join("") + `</div>`;                                           // Cierra el tablero
  }                                                                   // Fin de vistaTablero

  function tarjeta(t) {                                               // Tarjeta del tablero
    return `<article class="tarjeta sem-${clase(semaforo(t))}" draggable="true" data-id="${t.id}">` + // Contenedor arrastrable
      `<span class="codigo">${esc(t.codigo)} · ${esc(t.categoria || t.grupo)}</span>` + // Código y categoría
      `<div class="titulo">${esc(t.tarea)}</div>` +                   // Nombre
      `<div class="meta"><span class="chip">${esc(t.responsable)}</span>${chipFecha(t)}` + // Responsable y fecha
      `${t.prioridad === "Alta" ? `<span class="chip alta">Alta</span>` : ""}${chipChecklist(t)}${chipAdjuntos(t)}${chipBloqueo(t)}</div>` + // Prioridad y bloqueo
      `${t.proximo_paso ? `<div class="paso">→ ${esc(t.proximo_paso)}</div>` : ""}` + // Próximo paso
      `<div class="mover"><select data-mover="${t.id}" aria-label="Cambiar estado">${C.ESTADOS.map((e) => `<option${e === t.estado ? " selected" : ""}>${esc(e)}</option>`).join("")}</select></div>` + // Selector (celular)
      `</article>`;                                                   // Cierra la tarjeta
  }                                                                   // Fin de tarjeta

  // ---------- Vista: Lista ----------
  function vistaLista() {                                             // Tabla agrupada
    const lista = filtradas();                                        // Tareas filtradas
    let h = `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><span class="sub">${lista.length} de ${S.tareas.length} tareas</span><button class="btn" id="btn-csv">Descargar CSV (Excel)</button></div>`; // Conteo y exportar
    gruposOrdenados(lista).forEach((g) => {                           // Por grupo
      const G = lista.filter((t) => t.grupo === g).sort((a, b) => a.codigo.localeCompare(b.codigo)); // Tareas del grupo ordenadas
      if (!G.length) return;                                          // Omite vacíos
      h += `<div class="grupo-bloque"><h3>${esc(g)}<small>${G.filter((t) => t.estado === "Terminado").length}/${G.length} terminadas</small></h3>`; // Título del grupo
      h += `<table class="tabla"><thead><tr><th>Código</th><th>Tarea</th><th>Responsable</th><th>Fecha límite</th><th>Estado</th><th>Prioridad</th></tr></thead><tbody>`; // Encabezados
      h += G.map((t) => `<tr data-id="${t.id}">` +                    // Fila clicable
        `<td class="codigo">${esc(t.codigo)}</td>` +                  // Código
        `<td><b>${esc(t.tarea)}</b><span class="sub">${esc(t.categoria || "")}${t.proximo_paso ? " · → " + esc(t.proximo_paso) : ""}</span>${chipChecklist(t)}${chipAdjuntos(t)}${chipBloqueo(t)}</td>` + // Nombre, categoría, próximo paso y checklist
        `<td data-l="Responsable">${esc(t.responsable)}${t.lider ? `<span class="sub">lidera ${esc(t.lider)}</span>` : ""}</td>` + // Responsable y líder
        `<td data-l="Fecha">${chipFecha(t)}</td>` +                   // Fecha con semáforo
        `<td data-l="Estado">${chipEstado(t.estado)}</td>` +          // Estado
        `<td data-l="Prioridad">${esc(t.prioridad)}</td></tr>`).join(""); // Prioridad
      h += `</tbody></table></div>`;                                  // Cierra la tabla
    });                                                               // Fin de grupos
    if (!lista.length) h += `<p class="vacio">Ninguna tarea coincide con los filtros.</p>`; // Sin resultados
    return h;                                                         // Devuelve el HTML
  }                                                                   // Fin de vistaLista

  // ---------- Vista: Cronograma ----------
  function vistaCronograma() {                                        // Tareas agrupadas por mes
    const lista = filtradas();                                        // Tareas filtradas
    const boda = aFecha(C.FECHA_BODA);                                // Fecha de la boda
    const claveMes = (f) => `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}`; // "2026-10"
    const meses = {};                                                 // Mapa mes → tareas
    lista.filter((t) => t.fecha_limite).forEach((t) => { const k = claveMes(aFecha(t.fecha_limite)); (meses[k] = meses[k] || []).push(t); }); // Agrupa por mes
    const kBoda = claveMes(boda);                                     // Mes de la boda
    meses[kBoda] = meses[kBoda] || [];                                // Asegura que aparezca el mes de la boda
    const kHoy = claveMes(hoy());                                     // Mes actual
    let h = "";                                                       // HTML acumulado
    Object.keys(meses).sort().forEach((k) => {                        // Meses en orden
      const [y, m] = k.split("-").map(Number);                        // Año y mes
      const nombre = new Date(y, m - 1, 1).toLocaleDateString("es-CO", { month: "long", year: "numeric" }); // "octubre de 2026"
      const items = meses[k].sort((a, b) => a.fecha_limite.localeCompare(b.fecha_limite)); // Ordena por fecha
      h += `<div class="mes${k === kHoy ? " actual" : ""}"><h3>${esc(nombre)}<small>${items.length} tarea${items.length === 1 ? "" : "s"}${k === kHoy ? " · mes actual" : ""}</small></h3><div>`; // Encabezado del mes
      let puesta = k !== kBoda;                                       // Si es el mes de la boda, falta poner el hito
      items.forEach((t) => {                                          // Por cada tarea
        if (!puesta && aFecha(t.fecha_limite) > boda) { h += hitoBoda(); puesta = true; } // Inserta el hito en su lugar
        h += `<div class="fila" data-id="${t.id}"><span class="dia">${aFecha(t.fecha_limite).getDate()}</span><span class="texto">${esc(t.tarea)} <span class="sub">${esc(t.codigo)} · ${esc(t.responsable)}</span></span>${chipEstado(t.estado)} ${chipFecha(t)}</div>`; // Fila
      });                                                             // Fin de tareas
      if (!puesta) h += hitoBoda();                                   // Hito al final si no se puso
      h += `</div></div>`;                                            // Cierra el mes
    });                                                               // Fin de meses
    const sinFecha = lista.filter((t) => !t.fecha_limite);            // Tareas sin fecha
    if (sinFecha.length) h += `<div class="mes"><h3>Sin fecha<small>${sinFecha.length} tarea${sinFecha.length === 1 ? "" : "s"}</small></h3><div>${sinFecha.map((t) => filaTarea(t, chipEstado(t.estado))).join("")}</div></div>`; // Bloque sin fecha
    return h;                                                         // Devuelve el HTML
  }                                                                   // Fin de vistaCronograma
  const hitoBoda = () => `<div class="hito">💍 ${esc(aFecha(C.FECHA_BODA).getDate())} · ¡Nos casamos!</div>`; // Marca del día de la boda

  // ---------- Vista: Pagos (balance general) ----------
  const comprometido = (t) => Math.max(Number(t.valor_total || 0), Number(t.valor_abonado || 0)); // Lo comprometido (si no hay total, al menos lo pagado)
  const mesDe = (f) => (f ? f.slice(0, 7) : "sin-fecha");            // "2026-10" o "sin-fecha"
  const nombreMes = (m) => m === "sin-fecha" ? "Sin fecha" : new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleDateString("es-CO", { month: "long", year: "numeric" }); // "octubre de 2026"

  function vistaPagos() {                                             // Balance general de dinero
    const T = S.tareas.filter((t) => Number(t.valor_total) > 0 || Number(t.valor_abonado) > 0 || t.fecha_proximo_pago || pagosDe(t.id).length); // Tareas con plata
    const tot = T.reduce((a, t) => a + comprometido(t), 0);           // Total comprometido
    const pag = S.pagos.reduce((a, p) => a + Number(p.monto), 0);     // Total pagado (suma de movimientos)
    const sal = T.reduce((a, t) => a + (saldo(t) || 0), 0);           // Saldo pendiente
    let h = `<div class="kpis">` +                                    // Indicadores
      `<div class="kpi"><b style="font-size:26px">${fmtCOP(tot)}</b><span>Total comprometido</span></div>` + // Total
      `<div class="kpi ok"><b style="font-size:26px">${fmtCOP(pag)}</b><span>Pagado (${S.pagos.length} pagos)</span></div>` + // Pagado
      `<div class="kpi alerta"><b style="font-size:26px">${fmtCOP(sal)}</b><span>Saldo pendiente</span></div>` + // Saldo
      `<div class="kpi"><b>${tot ? Math.round((pag / tot) * 100) : 0}%</b><span>Pagado del total</span></div></div>`; // Porcentaje
    h += `<div class="acciones-pagos"><button class="btn btn-primario" id="btn-nuevo-pago">＋ Registrar pago</button><button class="btn" id="btn-csv-pagos">Descargar pagos (Excel)</button></div>`; // Acciones

    h += `<div class="dos-columnas"><div>`;                           // Columna izquierda
    h += `<h2 class="seccion-titulo">Quién ha pagado</h2>`;           // Título
    const porPersona = {};                                            // Persona → total
    S.pagos.forEach((p) => { porPersona[p.pagado_por] = (porPersona[p.pagado_por] || 0) + Number(p.monto); }); // Suma por persona
    const personas = Object.entries(porPersona).sort((a, b) => b[1] - a[1]); // Mayor aporte primero
    h += personas.length ? personas.map(([n, v]) => `<div class="persona" data-filtrar-pagador="${esc(n)}" title="Ver sus pagos"><span>${esc(n)}</span><b>${fmtCOP(v)} <small class="sub" style="display:inline">${pag ? Math.round((v / pag) * 100) : 0}%</small></b>` + // Nombre, total y porcentaje
      `<div class="barra"><i style="width:${pag ? (v / pag) * 100 : 0}%"></i></div></div>`).join("") : `<p class="vacio">Aún no hay pagos registrados.</p>`; // Barra
    h += `</div><div>`;                                               // Columna derecha
    h += `<h2 class="seccion-titulo">Próximos pagos</h2>`;            // Título
    const pend = T.filter((t) => (saldo(t) || 0) > 0).sort((a, b) => String(a.fecha_proximo_pago || "9").localeCompare(String(b.fecha_proximo_pago || "9"))); // Con saldo, por fecha
    h += pend.length ? pend.map((t) => {                              // Una fila por tarea con saldo
      const f = t.fecha_proximo_pago;                                 // Fecha del próximo pago
      const chip = !f ? `<span class="chip">Fecha por definir</span>` : dias(f) < 0 ? `<span class="chip vencida">${esc(fmtFecha(f))} · vencido</span>` : dias(f) <= C.DIAS_ALERTA ? `<span class="chip proxima">${esc(fmtFecha(f))} · en ${dias(f)} d</span>` : `<span class="chip a-tiempo">${esc(fmtFecha(f))}</span>`; // Color según cercanía
      return `<div class="fila" data-id="${t.id}"><span class="codigo">${esc(t.codigo)}</span><span class="texto">${esc(t.proveedor || t.tarea)} <span class="sub">Saldo ${fmtCOP(saldo(t))}</span></span>${chip}</div>`; // Fila
    }).join("") : `<p class="vacio">No hay saldos pendientes con valor total registrado.</p>`; // Sin pendientes
    h += `</div></div>`;                                              // Cierra columnas

    h += `<h2 class="seccion-titulo">Por proveedor</h2>`;             // Título
    const P = T.slice().sort((a, b) => (saldo(b) || 0) - (saldo(a) || 0)); // Mayor saldo primero
    h += `<table class="tabla"><thead><tr><th>Código</th><th>Proveedor / tarea</th><th class="num">Valor total</th><th class="num">Pagado</th><th class="num">Saldo</th><th>Próximo pago</th><th>Estado</th></tr></thead><tbody>`; // Encabezados
    h += P.map((t) => `<tr data-id="${t.id}"><td class="codigo">${esc(t.codigo)}</td>` + // Fila clicable
      `<td><b>${esc(t.proveedor || "Sin proveedor")}</b><span class="sub">${esc(t.tarea)}</span></td>` + // Proveedor y tarea
      `<td data-l="Total" class="num">${fmtCOP(t.valor_total)}</td><td data-l="Pagado" class="num">${fmtCOP(t.valor_abonado)}</td>` + // Total y pagado
      `<td data-l="Saldo" class="num"><b>${fmtCOP(saldo(t))}</b></td>` + // Saldo
      `<td data-l="Próximo pago">${t.fecha_proximo_pago ? esc(fmtFecha(t.fecha_proximo_pago)) : `<span class="sub">Por definir</span>`}</td>` + // Próximo pago
      `<td data-l="Estado">${chipEstado(t.estado)}</td></tr>`).join(""); // Estado
    h += `</tbody><tfoot><tr><td></td><td>Total</td><td class="num" data-l="Total">${fmtCOP(tot)}</td><td class="num" data-l="Pagado">${fmtCOP(pag)}</td><td class="num" data-l="Saldo">${fmtCOP(sal)}</td><td></td><td></td></tr></tfoot></table>`; // Totales

    h += `<h2 class="seccion-titulo">Movimientos</h2>`;               // Título
    const meses = [...new Set(S.pagos.map((p) => mesDe(p.fecha)))].sort().reverse(); // Meses con pagos
    h += `<div class="filtros-pagos"><label class="filtro" title="Muestra solo los pagos hechos por esta persona"><span>Quién pagó</span><select id="fp-pagador"><option value="">Todas las personas</option>${Object.keys(porPersona).sort().map((n) => `<option${S.fpagos.pagador === n ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>` + // Filtro por persona
      `</label><label class="filtro" title="Muestra solo los pagos de este mes (según la fecha del pago)"><span>Mes del pago</span><select id="fp-mes"><option value="">Todos los meses</option>${meses.map((m) => `<option value="${m}"${S.fpagos.mes === m ? " selected" : ""}>${esc(nombreMes(m))}</option>`).join("")}</select></label></div>`; // Filtro por mes
    const M = pagosFiltrados();                                       // Movimientos filtrados
    h += M.length ? `<table class="tabla"><thead><tr><th>Fecha</th><th>Tarea</th><th class="num">Monto</th><th>Pagado por</th><th>Medio</th><th>Soporte</th></tr></thead><tbody>` + // Encabezados
      M.map((p) => { const t = tareaDe(p.tarea_id) || {}; return `<tr data-pago="${p.id}">` + // Fila clicable (edita el pago)
        `<td data-l="Fecha">${p.fecha ? esc(fmtFecha(p.fecha)) : `<span class="sub">Sin fecha</span>`}</td>` + // Fecha
        `<td><b>${esc(t.proveedor || t.tarea || "")}</b><span class="sub">${esc(t.codigo || "")}${p.nota ? " · " + esc(p.nota) : ""}</span></td>` + // Tarea y nota
        `<td data-l="Monto" class="num"><b>${fmtCOP(p.monto)}</b></td><td data-l="Pagado por">${esc(p.pagado_por)}</td>` + // Monto y quién
        `<td data-l="Medio">${esc(p.medio || "—")}</td><td data-l="Soporte">${p.comprobante ? `<a data-comprobante="${esc(p.comprobante.ruta)}" href="#">📎 Ver</a>` : "—"}</td></tr>`; }).join("") + // Medio y comprobante
      `</tbody><tfoot><tr><td></td><td>Total (${M.length})</td><td class="num" data-l="Total">${fmtCOP(M.reduce((a, p) => a + Number(p.monto), 0))}</td><td></td><td></td><td></td></tr></tfoot></table>` // Total filtrado
      : `<p class="vacio">No hay pagos con estos filtros.</p>`;       // Sin resultados
    return h;                                                         // Devuelve el HTML
  }                                                                   // Fin de vistaPagos

  function pagosFiltrados() {                                         // Pagos según los filtros de movimientos
    return S.pagos.filter((p) => (!S.fpagos.pagador || p.pagado_por === S.fpagos.pagador) && (!S.fpagos.mes || mesDe(p.fecha) === S.fpagos.mes)) // Por persona y mes
      .sort((x, y) => String(y.fecha || "0").localeCompare(String(x.fecha || "0")) || y.id - x.id); // Más recientes primero; sin fecha al final
  }                                                                   // Fin de pagosFiltrados

  async function enlazarComprobantes(raiz) {                          // Pone enlaces temporales a los comprobantes visibles
    const links = [...raiz.querySelectorAll("[data-comprobante]")];   // Enlaces sin resolver
    const faltan = [...new Set(links.map((a) => a.dataset.comprobante))].filter((r) => !urlsAdjuntos[r]); // Rutas sin enlace
    try { Object.assign(urlsAdjuntos, await S.api.urls(faltan)); } catch (e) { /* se queda sin enlace */ } // Pide los enlaces
    links.forEach((a) => { const u = urlsAdjuntos[a.dataset.comprobante]; if (u) { a.href = u; a.target = "_blank"; a.rel = "noopener"; } }); // Los asigna
  }                                                                   // Fin de enlazarComprobantes

  // ---------- Dibujo general ----------
  // ---------- Invitados ----------
  const personasDe = (codigo) => S.inv.personas.filter((p) => p.codigo === codigo).sort((a, b) => a.orden - b.orden || a.id - b.id); // Personas de un grupo
  const enlaceDe = (g) => `${C.INVITACION_URL}?i=${g.codigo}`;          // Enlace personal de la invitación
  function estadoGrupo(g) {                                           // En qué va un grupo
    if (g.respondido_en) return "respondio";                          // Ya confirmó (sí o no)
    if (g.enviado_en) return "enviado";                               // Enviado, sin respuesta
    return "pendiente";                                               // Aún no se envía
  }                                                                   // Fin de estadoGrupo
  const hoyBogota = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10); // Fecha de hoy en Bogotá (UTC-5, sin horario de verano)
  function mensajeWhatsApp(g, recordatorio) {                         // Texto del mensaje (singular o plural)
    const varios = personasDe(g.codigo).length > 1;                   // ¿Es para varias personas?
    const enlace = enlaceDe(g);                                       // Enlace personal
    if (recordatorio) return `¡Hola ${g.para}! 🤍\n\n` +              // Saludo del recordatorio
      `Sabemos que diciembre llega con mil cosas y que los días se pasan volando, así que con todo el cariño ${varios ? "les" : "te"} quisimos dar un poquito más de tiempo: ampliamos la confirmación de asistencia hasta el *${C.LIMITE_CONFIRMAR_TEXTO}*. 🗓️\n\n` + // Comprensión y nueva fecha
      `Para nosotros es muy especial saber si ${varios ? "nos acompañarán" : "nos acompañarás"} ese día, porque ${varios ? "son parte" : "eres parte"} de nuestra historia 💛. Solo ${varios ? "les toma" : "te toma"} un minutico:\n\n` + // Por qué importa
      `🌸 ${varios ? "Su" : "Tu"} invitación:\n${enlace}\n\n` +      // Enlace
      `¡Gracias por tanto cariño!\nAna & Juan 🤍`;                     // Firma
    return `¡Hola ${g.para}! 💌\n\n` +                                // Saludo con el nombre del destinatario
      `*¡Nos casamos!* 💍🤍\n\n` +                                     // La noticia
      `Con muchísima ilusión queremos compartir ${varios ? "con ustedes" : "contigo"} la invitación a uno de los días más felices de nuestras vidas.\n\n` + // Invitación
      `✨ *Sábado 30 de enero de 2027* ✨\n` +                         // Fecha
      (hoyBogota() === "2026-10-30" ? `*¡Hoy faltan exactamente 3 meses!* ⏳\n` : "") + // Solo el día que faltan 3 meses exactos
      `\n` +                                                           // Espacio antes del siguiente párrafo
      `Nos haría muy ${varios ? "felices que nos acompañaran" : "feliz que nos acompañaras"}.\n\n` + // Deseo
      `🌸 ${varios ? "Abran aquí su" : "Abre aquí tu"} invitación:\n${enlace}\n\n` + // Enlace
      `🗓️ ${varios ? "Confírmennos" : "Confírmanos"} ${varios ? "su" : "tu"} asistencia antes del *${C.LIMITE_CONFIRMAR_TEXTO}*.\n\n` + // Fecha límite para confirmar
      `¡Estamos contando los días para celebrar juntos! 🥂\n\n` +     // Cierre
      `Con mucho cariño,\nAna & Juan 🤍`;                              // Firma
  }                                                                   // Fin de mensajeWhatsApp
  const linkWhatsApp = (g, recordatorio) => `https://api.whatsapp.com/send?phone=${g.celular}&text=${encodeURIComponent(mensajeWhatsApp(g, recordatorio))}`; // Abre el chat con el mensaje escrito (esta dirección conserva mejor los emojis)
  function gruposFiltrados() {                                        // Grupos según los filtros de la vista
    const q = S.finv.texto.trim().toLowerCase();                      // Texto buscado
    return S.inv.grupos.filter((g) => (!S.finv.envia || g.envia === S.finv.envia) && // Quién envía
      (!S.finv.estado || (S.finv.estado === "no-asisten" ? personasDe(g.codigo).some((p) => p.asiste === false) : estadoGrupo(g) === S.finv.estado)) && // Estado
      (!q || (g.para + " " + personasDe(g.codigo).map((p) => p.nombre).join(" ")).toLowerCase().includes(q))); // Búsqueda por nombre
  }                                                                   // Fin de gruposFiltrados
  function htmlGrupos() {                                             // Lista de grupos (se redibuja sola al buscar)
    const G = gruposFiltrados();                                      // Grupos visibles
    if (!G.length) return `<p class="vacio">No hay grupos con estos filtros.</p>`; // Sin resultados
    return G.map((g) => {                                             // Una tarjeta por grupo
      const est = estadoGrupo(g);                                     // Estado del grupo
      const chip = { respondio: `<span class="chip a-tiempo">Respondió</span>`, enviado: `<span class="chip proxima">Enviado · sin respuesta</span>`, pendiente: `<span class="chip">Sin enviar</span>` }[est]; // Etiqueta de estado
      const personas = personasDe(g.codigo).map((p) => `<span class="inv-persona ${p.asiste === true ? "si" : p.asiste === false ? "no" : ""}">${p.asiste === true ? "✓" : p.asiste === false ? "✗" : "·"} ${esc(p.nombre)}</span>`).join(""); // Personas con su respuesta
      const accion = est === "enviado"                                // Botón de WhatsApp según el estado
        ? `<a class="btn" href="${esc(linkWhatsApp(g, true))}" target="_blank" rel="noopener" data-wa="${g.codigo}">⏰ Recordar por WhatsApp</a>` // Recordatorio
        : `<a class="btn ${est === "pendiente" ? "btn-primario" : ""}" href="${esc(linkWhatsApp(g, false))}" target="_blank" rel="noopener" data-wa="${g.codigo}">💬 ${est === "pendiente" ? "Enviar" : "Reenviar"} por WhatsApp</a>`; // Envío
      const marca = g.enviado_en ? `Enviado ${esc(hace(g.enviado_en))}${g.enviado_por ? " por " + esc(nombreDe(g.enviado_por) || g.enviado_por) : ""}` : "Marcar como enviado"; // Texto de la casilla
      return `<div class="inv-grupo ${est}">` +                        // Tarjeta
        `<div class="inv-cabeza"><b>${esc(g.para)}</b>${g.es_prueba ? `<span class="chip bloqueada">Prueba</span>` : ""}${chip}<span class="inv-envia">Envía ${esc(g.envia)}</span></div>` + // Nombre, estado y quién envía
        `<div class="inv-personas">${personas}</div>` +              // Personas
        `<div class="inv-acciones">${accion}` +                        // WhatsApp
        `<label class="inv-check"><input type="checkbox" data-enviado="${g.codigo}" ${g.enviado_en ? "checked" : ""}> ${marca}</label>` + // Casilla de enviado
        `<button class="btn-link" data-copiar-mensaje="${g.codigo}" title="Copia el mensaje completo para pegarlo donde quieras">${est === "enviado" ? "Copiar recordatorio" : "Copiar mensaje"}</button></div>` + // Copiar el mensaje que corresponde
        `</div>`;                                                     // Fin de la tarjeta
    }).join("");                                                      // Une las tarjetas
  }                                                                   // Fin de htmlGrupos
  function vistaInvitados() {                                         // Resumen y envío de invitaciones
    if (S.inv.error) return `<p class="vacio">Aún no están creadas las tablas de invitados en Supabase (ejecuta <b>07_invitados.sql</b> y <b>08_invitados_datos.sql</b>). Detalle: ${esc(S.inv.error)}</p>`; // Falta la base
    const reales = S.inv.grupos.filter((g) => !g.es_prueba).map((g) => g.codigo); // Grupos reales (sin el de prueba)
    const P = S.inv.personas.filter((p) => reales.includes(p.codigo)); // Personas reales
    const si = P.filter((p) => p.asiste === true).length, no = P.filter((p) => p.asiste === false).length; // Asisten / no asisten
    const enviados = S.inv.grupos.filter((g) => !g.es_prueba && g.enviado_en).length; // Grupos enviados
    const faltanDias = dias(C.LIMITE_CONFIRMAR);                      // Días para el cierre
    let h = `<div class="kpis">` +                                    // Indicadores
      `<div class="kpi"><b>${P.length}</b><span>Invitados (${reales.length} mensajes)</span></div>` + // Total
      `<div class="kpi ok"><b>${si}</b><span>Asisten</span></div>` +   // Sí
      `<div class="kpi alerta"><b>${no}</b><span>No asisten</span></div>` + // No
      `<div class="kpi proximo"><b>${P.length - si - no}</b><span>Sin responder</span></div>` + // Pendientes
      `<div class="kpi"><b>${enviados}/${reales.length}</b><span>Mensajes enviados</span></div></div>`; // Envíos
    h += `<p class="inv-plazo">${faltanDias > 0 ? `Faltan <b>${faltanDias} días</b> para el cierre de confirmaciones (${esc(C.LIMITE_CONFIRMAR_TEXTO)}).` : faltanDias === 0 ? "<b>Hoy</b> cierran las confirmaciones." : "Las confirmaciones ya cerraron."}</p>`; // Plazo
    h += `<div class="filtros-pagos inv-filtros">` +                  // Filtros
      `<label class="filtro"><span>Envía</span><select id="fi-envia"><option value="">Ana y Juan</option>${["Ana", "Juan"].map((n) => `<option${S.finv.envia === n ? " selected" : ""}>${n}</option>`).join("")}</select></label>` + // Quién envía
      `<label class="filtro"><span>Estado</span><select id="fi-estado">${[["", "Todos"], ["pendiente", "Sin enviar"], ["enviado", "Enviado · sin respuesta"], ["respondio", "Respondió"], ["no-asisten", "Con alguien que no asiste"]].map(([v, t]) => `<option value="${v}"${S.finv.estado === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>` + // Estado
      `<label class="filtro"><span>Buscar</span><input id="fi-texto" type="search" placeholder="Nombre…" value="${esc(S.finv.texto)}"></label>` + // Búsqueda
      `<button class="btn" id="btn-csv-invitados">Descargar invitados (Excel)</button></div>`; // Descarga
    h += `<div id="inv-lista">${htmlGrupos()}</div>`;                  // Lista de grupos
    return h;                                                         // Devuelve el HTML
  }                                                                   // Fin de vistaInvitados
  const clave = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); // Texto comparable (sin tildes ni mayúsculas)
  function cancionesAgrupadas() {                                     // Une canciones repetidas aunque estén escritas distinto
    const mapa = new Map();                                           // clave → canción agrupada
    S.inv.canciones.forEach((c) => {                                  // Cada sugerencia
      const k = clave(c.cancion) + "|" + clave(c.artista);            // Misma canción y artista
      const quien = c.codigo ? ((S.inv.grupos.find((g) => g.codigo === c.codigo) || {}).para || c.codigo) : (c.nombre || "Sin nombre"); // Quién la sugirió
      if (!mapa.has(k)) mapa.set(k, { cancion: c.cancion, artista: c.artista, quienes: [], fecha: c.creado_en }); // Primera vez
      const a = mapa.get(k); a.quienes.push(quien); if (c.creado_en > a.fecha) a.fecha = c.creado_en; // Suma quién y la fecha más reciente
    });                                                               // Fin del recorrido
    return [...mapa.values()].sort((x, y) => y.quienes.length - x.quienes.length || String(y.fecha).localeCompare(String(x.fecha))); // Más pedidas primero
  }                                                                   // Fin de cancionesAgrupadas
  function vistaCanciones() {                                         // Canciones sugeridas por los invitados
    if (S.inv.error) return `<p class="vacio">Aún no están creadas las tablas de invitados en Supabase. Detalle: ${esc(S.inv.error)}</p>`; // Falta la base
    const A = cancionesAgrupadas();                                   // Canciones agrupadas
    let h = `<div class="kpis"><div class="kpi"><b>${S.inv.canciones.length}</b><span>Sugerencias</span></div>` + // Total de sugerencias
      `<div class="kpi ok"><b>${A.length}</b><span>Canciones distintas</span></div></div>`; // Distintas
    h += `<div class="acciones-pagos"><button class="btn" id="btn-csv-canciones">Descargar canciones (Excel)</button></div>`; // Descarga
    h += A.length ? `<table class="tabla tabla-canciones"><thead><tr><th>Canción</th><th>Artista</th><th>Sugerida por</th><th>Última vez</th></tr></thead><tbody>` + // Encabezados
      A.map((c) => `<tr><td><b>${esc(c.cancion)}</b>${c.quienes.length > 1 ? ` <span class="chip a-tiempo">×${c.quienes.length}</span>` : ""}</td>` + // Canción y veces
        `<td data-l="Artista">${esc(c.artista || "—")}</td><td data-l="Sugerida por">${esc(c.quienes.join(", "))}</td><td data-l="Última vez">${esc(hace(c.fecha))}</td></tr>`).join("") + // Artista, quién y cuándo
      `</tbody></table>` : `<p class="vacio">Aún no hay canciones sugeridas.</p>`; // Sin canciones
    return h;                                                         // Devuelve el HTML
  }                                                                   // Fin de vistaCanciones
  function descargarArchivo(nombre, filas) {                          // Descarga filas como CSV para Excel
    const celda = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;  // Encierra en comillas y escapa comillas
    const blob = new Blob(["﻿" + filas.map((f) => f.map(celda).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }); // BOM para tildes en Excel
    const a = document.createElement("a");                            // Enlace temporal
    a.href = URL.createObjectURL(blob);                               // Apunta al archivo
    a.download = `${nombre}_${new Date().toISOString().slice(0, 10)}.csv`; // Nombre con fecha
    a.click();                                                        // Descarga
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);              // Libera memoria
  }                                                                   // Fin de descargarArchivo
  function descargarCSVInvitados() {                                  // Una fila por persona
    const filas = [["para", "persona", "respuesta", "envia", "estado", "enviado", "respondido", "enlace"]]; // Encabezado
    gruposFiltrados().forEach((g) => personasDe(g.codigo).forEach((p) => filas.push([g.para, p.nombre, p.asiste === true ? "Asiste" : p.asiste === false ? "No asiste" : "Sin responder", g.envia, estadoGrupo(g), g.enviado_en ? g.enviado_en.slice(0, 10) : "", g.respondido_en ? g.respondido_en.slice(0, 10) : "", enlaceDe(g)]))); // Filas
    descargarArchivo("boda_invitados", filas);                       // Descarga
  }                                                                   // Fin de descargarCSVInvitados
  function descargarCSVCanciones() {                                  // Una fila por canción distinta
    descargarArchivo("boda_canciones", [["cancion", "artista", "veces", "sugerida_por"]].concat(cancionesAgrupadas().map((c) => [c.cancion, c.artista, c.quienes.length, c.quienes.join(", ")]))); // Descarga
  }                                                                   // Fin de descargarCSVCanciones

  const VISTAS = { inicio: vistaInicio, tablero: vistaTablero, lista: vistaLista, cronograma: vistaCronograma, pagos: vistaPagos, invitados: vistaInvitados, canciones: vistaCanciones }; // Mapa vista → función
  function render() {                                                 // Redibuja la vista activa
    const d = dias(C.FECHA_BODA);                                     // Días a la boda
    $("#dias-faltan").textContent = d > 0 ? d : (d === 0 ? "¡Hoy!" : "💍"); // Contador
    $("#filtros").hidden = !["tablero", "lista", "cronograma"].includes(S.vista); // Filtros solo en estas vistas
    $("#btn-nueva").hidden = ["invitados", "canciones"].includes(S.vista); // Sin "Nueva tarea" en invitados y canciones
    $("#lista-categorias").innerHTML = [...new Set(S.tareas.map((t) => t.categoria).filter(Boolean))].sort().map((c) => `<option value="${esc(c)}">`).join(""); // Sugerencias de categoría
    $("#vista").innerHTML = VISTAS[S.vista]();                        // Dibuja la vista
    if (S.vista === "pagos") enlazarComprobantes($("#vista"));        // Enlaces a comprobantes de pago
    if ($("#modal").open && S.editando) dibujarPagosTarea();          // Si hay una tarea abierta, refresca sus pagos
    document.querySelectorAll(".pestana").forEach((b) => b.classList.toggle("activa", b.dataset.vista === S.vista)); // Marca la pestaña activa
  }                                                                   // Fin de render

  function irA(vista) {                                               // Cambia de vista
    S.vista = vista;                                                  // Guarda la vista
    try { localStorage.setItem("boda-vista", vista); } catch (e) { /* sin almacenamiento */ } // Recuerda la vista
    render();                                                         // Redibuja
    window.scrollTo(0, 0);                                            // Sube al inicio
  }                                                                   // Fin de irA

  // ---------- Cambios de estado rápidos ----------
  async function cambiarEstado(id, estado) {                          // Mueve una tarea a otro estado
    const t = S.tareas.find((x) => String(x.id) === String(id));      // Busca la tarea
    if (!t || t.estado === estado) return;                            // Nada que hacer
    const anterior = t.estado;                                        // Guarda el estado anterior
    t.estado = estado;                                                // Cambio optimista en pantalla
    render();                                                         // Redibuja de inmediato
    try {                                                             // Intenta guardar
      await S.api.guardar({ ...t }, { ...t, estado: anterior });      // Guarda solo el cambio de estado
      aviso(`${t.codigo} → ${estado}`);                               // Confirma
      await cargar();                                                 // Recarga datos
    } catch (e) {                                                     // Si falla
      t.estado = anterior;                                            // Revierte
      render();                                                       // Redibuja
      aviso("No se pudo guardar: " + (e.message || e));               // Avisa
    }                                                                 // Fin del try
  }                                                                   // Fin de cambiarEstado

  // ---------- Modal de edición ----------
  const form = $("#form-tarea");                                      // Formulario del modal
  form.addEventListener("input", (ev) => {                            // Mientras se escribe en el formulario
    if (!ev.target.classList.contains("campo-dinero")) return;        // Solo en los campos de dinero
    const n = aPesos(ev.target.value);                                // Lee el número escrito
    ev.target.value = conPuntos(n);                                   // Lo muestra con puntos de miles
  });                                                                 // Fin del formateo en vivo
  function abrirModal(t) {                                            // Abre el modal para editar o crear
    S.editando = t || null;                                           // Guarda la tarea en edición
    form.reset();                                                     // Limpia el formulario
    const base = t || { estado: "No iniciado", prioridad: "Media", responsable: "Ambos", grupo: S.filtros.grupo || Object.values(C.GRUPOS)[0] }; // Valores por defecto
    CAMPOS.forEach((k) => { if (form.elements[k]) form.elements[k].value = base[k] ?? ""; }); // Llena cada campo
    ["valor_total", "valor_abonado"].forEach((k) => { form.elements[k].value = conPuntos(base[k]); }); // Muestra montos con puntos de miles
    S.checklist = lista(base).map((i) => ({ texto: i.texto, hecho: !!i.hecho })); // Copia editable del checklist
    $("#checklist-texto").value = "";                                 // Limpia el campo de nuevo ítem
    dibujarChecklist();                                               // Dibuja los ítems
    dibujarAdjuntos();                                                // Dibuja fotos y archivos
    dibujarPagosTarea();                                              // Dibuja los pagos de la tarea
    $("#modal-titulo").textContent = t ? `${t.codigo} · Editar tarea` : "Nueva tarea"; // Título
    $("#btn-eliminar").hidden = !t;                                   // Eliminar solo al editar
    $("#confirmar-eliminar").hidden = true;                           // Oculta la confirmación
    $("#modal-meta").textContent = t && t.actualizado_en ? `Última modificación: ${nombreDe(t.actualizado_por)} · ${new Date(t.actualizado_en).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}` : ""; // Última modificación
    $("#modal").showModal();                                          // Muestra el modal
  }                                                                   // Fin de abrirModal

  // ---------- Checklist dentro del modal ----------
  function dibujarChecklist() {                                       // Dibuja los ítems del checklist en el modal
    const p = { hechos: S.checklist.filter((i) => i.hecho).length, total: S.checklist.length }; // Avance actual
    $("#checklist-progreso").textContent = p.total ? `${p.hechos} de ${p.total}` : "sin ítems"; // Texto de avance
    $("#checklist-lista").innerHTML = S.checklist.map((i, n) =>       // Un renglón por ítem
      `<li class="${i.hecho ? "hecho" : ""}">` +                      // Tachado si está hecho
      `<input type="checkbox" data-item="${n}" ${i.hecho ? "checked" : ""} aria-label="Marcar ítem">` + // Casilla
      `<input type="text" data-texto="${n}" value="${esc(i.texto)}" aria-label="Texto del ítem">` + // Texto editable
      `<button type="button" class="btn-link" data-quitar="${n}" aria-label="Quitar ítem">✕</button></li>` // Botón quitar
    ).join("");                                                       // Une los renglones
  }                                                                   // Fin de dibujarChecklist

  function agregarItem() {                                            // Agrega el ítem escrito en el campo de nuevo ítem
    const campo = $("#checklist-texto");                              // Campo de texto
    const texto = campo.value.trim();                                 // Texto sin espacios sobrantes
    if (!texto) return;                                               // Si está vacío, no hace nada
    S.checklist.push({ texto, hecho: false });                        // Agrega el ítem sin marcar
    campo.value = "";                                                 // Limpia el campo
    dibujarChecklist();                                               // Redibuja
  }                                                                   // Fin de agregarItem

  $("#checklist-agregar").addEventListener("click", () => { agregarItem(); $("#checklist-texto").focus(); }); // Botón Agregar
  $("#checklist-texto").addEventListener("keydown", (ev) => {         // Enter en el campo de nuevo ítem
    if (ev.key !== "Enter") return;                                   // Solo la tecla Enter
    ev.preventDefault();                                              // Evita que Enter guarde todo el formulario
    agregarItem();                                                    // Agrega el ítem
  });                                                                 // Fin de Enter
  $("#checklist-lista").addEventListener("change", (ev) => {          // Marcar o desmarcar un ítem
    const n = ev.target.dataset.item;                                 // Posición del ítem
    if (n === undefined) return;                                      // Solo casillas
    S.checklist[n].hecho = ev.target.checked;                         // Guarda la marca
    dibujarChecklist();                                               // Redibuja (tachado y avance)
  });                                                                 // Fin de marcar
  $("#checklist-lista").addEventListener("input", (ev) => {           // Editar el texto de un ítem
    const n = ev.target.dataset.texto;                                // Posición del ítem
    if (n !== undefined) S.checklist[n].texto = ev.target.value;      // Guarda el texto nuevo
  });                                                                 // Fin de editar
  $("#checklist-lista").addEventListener("keydown", (ev) => {         // Enter dentro de un ítem
    if (ev.key === "Enter" && ev.target.dataset.texto !== undefined) ev.preventDefault(); // No guarda todo el formulario
  });                                                                 // Fin de Enter en ítems
  $("#checklist-lista").addEventListener("click", (ev) => {           // Quitar un ítem
    const n = ev.target.dataset.quitar;                               // Posición del ítem
    if (n === undefined) return;                                      // Solo botones de quitar
    S.checklist.splice(Number(n), 1);                                 // Lo quita de la lista
    dibujarChecklist();                                               // Redibuja
  });                                                                 // Fin de quitar

  // ---------- Fotos y archivos dentro del modal ----------
  const LIMITE_MB = 10;                                               // Tamaño máximo por archivo (igual al de Supabase)
  let urlsAdjuntos = {};                                              // Enlaces temporales ya pedidos (ruta → enlace)

  async function comprimir(archivo) {                                 // Reduce fotos grandes antes de subirlas
    if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(archivo.type)) return archivo; // PDF y GIF se suben tal cual
    const url = URL.createObjectURL(archivo);                         // Enlace local a la foto
    try {                                                             // Intenta comprimir
      const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; }); // Carga la foto
      const escala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)); // Lado mayor a máximo 1600 px
      const lienzo = document.createElement("canvas");                // Lienzo para redibujar
      lienzo.width = Math.round(img.naturalWidth * escala);           // Ancho nuevo
      lienzo.height = Math.round(img.naturalHeight * escala);         // Alto nuevo
      lienzo.getContext("2d").drawImage(img, 0, 0, lienzo.width, lienzo.height); // Dibuja la foto reducida
      const blob = await new Promise((ok) => lienzo.toBlob(ok, "image/jpeg", 0.82)); // La guarda como JPG de buena calidad
      if (!blob || blob.size >= archivo.size) return archivo;         // Si no ganó nada, deja la original
      return new File([blob], archivo.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }); // Foto comprimida
    } catch (e) {                                                     // Si el navegador no puede leerla (p. ej. HEIC en Chrome)
      return archivo;                                                 // Sube la original
    } finally {                                                       // Siempre
      URL.revokeObjectURL(url);                                       // Libera memoria
    }                                                                 // Fin del try
  }                                                                   // Fin de comprimir

  async function dibujarAdjuntos() {                                  // Dibuja las miniaturas en el modal
    const t = S.editando;                                             // Tarea abierta
    const lista = adjuntosDe(t);                                      // Sus adjuntos
    const input = $("#adjuntos-input");                               // Selector de archivos
    const nota = $("#adjuntos-nota");                                 // Nota explicativa
    input.disabled = !t || DEMO;                                      // Solo se puede adjuntar a tareas ya guardadas y en la página publicada
    $("#adjuntos-boton").classList.toggle("deshabilitado", input.disabled); // Aspecto de botón inactivo
    nota.textContent = !t ? "Guarda la tarea primero para poder adjuntar fotos." : DEMO ? "Las fotos solo funcionan en la página publicada." : ""; // Explica por qué no se puede
    $("#adjuntos-estado").textContent = lista.length ? String(lista.length) : ""; // Cantidad junto al título
    const cont = $("#adjuntos-lista");                                // Contenedor de miniaturas
    cont.innerHTML = lista.map((a) => {                               // Una ficha por archivo
      const esImagen = /^image\//.test(a.tipo || "");                 // ¿Es foto?
      const cuerpo = esImagen ? `<img alt="${esc(a.nombre)}" data-foto="${esc(a.ruta)}">` : `<span class="adjunto-doc">📄<small>${esc(a.nombre)}</small></span>`; // Miniatura o ícono de PDF
      return `<div class="adjunto"><a data-abrir="${esc(a.ruta)}" href="#" title="${esc(a.nombre)}">${cuerpo}</a>` + // Enlace para abrir en grande
        `<button type="button" class="adjunto-quitar" data-quitar-adj="${esc(a.ruta)}" aria-label="Quitar archivo">✕</button></div>`; // Botón quitar
    }).join("");                                                      // Une las fichas
    const faltan = lista.map((a) => a.ruta).filter((r) => !urlsAdjuntos[r]); // Enlaces que aún no se tienen
    try { Object.assign(urlsAdjuntos, await S.api.urls(faltan)); } catch (e) { /* sin enlaces, se verá sin miniatura */ } // Pide los enlaces
    cont.querySelectorAll("[data-foto]").forEach((img) => { const u = urlsAdjuntos[img.dataset.foto]; if (u) img.src = u; }); // Pone las miniaturas
    cont.querySelectorAll("[data-abrir]").forEach((a) => { const u = urlsAdjuntos[a.dataset.abrir]; if (u) { a.href = u; a.target = "_blank"; a.rel = "noopener"; } }); // Enlaces para ver en grande
  }                                                                   // Fin de dibujarAdjuntos

  function actualizarAdjuntosLocal(listaNueva) {                      // Refleja la lista nueva en pantalla sin recargar todo
    S.editando.adjuntos = listaNueva;                                 // En la tarea abierta
    const t = S.tareas.find((x) => x.id === S.editando.id);           // En la lista general
    if (t) t.adjuntos = listaNueva;                                   // Actualiza
    render();                                                         // Redibuja (etiqueta 📎)
    dibujarAdjuntos();                                                // Redibuja miniaturas
  }                                                                   // Fin de actualizarAdjuntosLocal

  $("#adjuntos-input").addEventListener("change", async (ev) => {     // Al elegir fotos o archivos
    const archivos = [...ev.target.files];                            // Archivos elegidos
    ev.target.value = "";                                             // Permite volver a elegir el mismo archivo
    if (!archivos.length || !S.editando) return;                      // Nada que hacer
    const estado = $("#adjuntos-nota");                               // Texto de progreso
    for (let i = 0; i < archivos.length; i++) {                       // Uno por uno
      estado.textContent = `Subiendo ${i + 1} de ${archivos.length}…`; // Progreso
      try {                                                           // Intenta subir
        const archivo = await comprimir(archivos[i]);                 // Comprime si es foto
        if (archivo.size > LIMITE_MB * 1024 * 1024) throw new Error(`"${archivo.name}" pesa más de ${LIMITE_MB} MB`); // Demasiado grande
        actualizarAdjuntosLocal(await S.api.adjuntar(S.editando, archivo)); // Sube y actualiza la pantalla
      } catch (e) {                                                   // Si falla
        aviso("No se pudo subir: " + (e.message || e));               // Avisa
      }                                                               // Fin del try
    }                                                                 // Fin del ciclo
    estado.textContent = "";                                          // Limpia el progreso
    aviso(archivos.length > 1 ? "Archivos agregados" : "Archivo agregado"); // Confirma
  });                                                                 // Fin de elegir archivos

  $("#adjuntos-lista").addEventListener("click", async (ev) => {      // Clics en las miniaturas
    const abrir = ev.target.closest("[data-abrir]");                  // ¿Tocó una miniatura?
    if (abrir && abrir.getAttribute("href") === "#") { ev.preventDefault(); aviso("Cargando el archivo, intenta de nuevo en un momento"); return; } // Enlace aún no listo
    const b = ev.target.closest("[data-quitar-adj]");                 // ¿Tocó quitar?
    if (!b) return;                                                   // Nada más que hacer
    if (!b.dataset.confirmar) { b.dataset.confirmar = "1"; b.textContent = "¿Quitar?"; b.classList.add("confirmar"); return; } // Primer toque: pide confirmación
    try {                                                             // Segundo toque: quita
      actualizarAdjuntosLocal(await S.api.quitarAdjunto(S.editando, b.dataset.quitarAdj)); // Quita y actualiza la pantalla
      aviso("Archivo quitado");                                       // Confirma
    } catch (e) { aviso("No se pudo quitar: " + (e.message || e)); }  // Avisa si falla
  });                                                                 // Fin de clics en miniaturas

  // ---------- Pagos dentro de la tarea ----------
  function dibujarPagosTarea() {                                      // Lista de pagos en el modal de la tarea
    const t = S.editando;                                             // Tarea abierta
    const lista = t ? pagosDe(t.id) : [];                             // Sus pagos
    $("#btn-pago-tarea").disabled = !t;                               // Solo tareas ya guardadas
    $("#pagos-tarea-nota").textContent = t ? "" : "Guarda la tarea primero para poder registrar pagos."; // Explica por qué no se puede
    $("#pagos-tarea-estado").textContent = lista.length ? `${lista.length} · ${fmtCOP(lista.reduce((a, p) => a + Number(p.monto), 0))}` : ""; // Cantidad y total
    const actual = t ? tareaDe(t.id) : null;                          // Versión más reciente de la tarea
    if (actual) form.elements.valor_abonado.value = conPuntos(actual.valor_abonado); // Abonado calculado al día
    $("#pagos-tarea-lista").innerHTML = lista.map((p) =>              // Un renglón por pago
      `<div class="pago-fila" data-pago-tarea="${p.id}"><b>${fmtCOP(p.monto)}</b><span>${esc(p.pagado_por)}</span>` + // Monto y quién
      `<span class="sub">${p.fecha ? esc(fmtFecha(p.fecha)) : "sin fecha"}${p.medio ? " · " + esc(p.medio) : ""}${p.nota ? " · " + esc(p.nota) : ""}</span>${p.comprobante ? "<span>📎</span>" : ""}</div>` // Fecha, medio, nota y soporte
    ).join("");                                                       // Une los renglones
  }                                                                   // Fin de dibujarPagosTarea
  $("#btn-pago-tarea").addEventListener("click", () => { if (S.editando) abrirPago(null, S.editando.id); }); // Registrar pago desde la tarea
  $("#pagos-tarea-lista").addEventListener("click", (ev) => {         // Clic en un pago de la tarea
    const f = ev.target.closest("[data-pago-tarea]");                 // Renglón tocado
    if (f) abrirPago(S.pagos.find((x) => String(x.id) === f.dataset.pagoTarea)); // Lo edita
  });                                                                 // Fin de clic

  // ---------- Ventana de pago ----------
  const formPago = $("#form-pago");                                   // Formulario del pago
  let pagoEditando = null;                                            // Pago abierto (null = nuevo)
  function abrirPago(pago, tareaId) {                                 // Abre la ventana para crear o editar un pago
    pagoEditando = pago || null;                                      // Guarda cuál se edita
    formPago.reset();                                                 // Limpia el formulario
    formPago.elements.tarea_id.innerHTML = `<option value="">Elige la tarea…</option>` + S.tareas.slice().sort((a, b) => a.codigo.localeCompare(b.codigo)) // Lista de tareas…
      .map((t) => `<option value="${t.id}">${esc(t.codigo)} · ${esc(t.proveedor ? t.proveedor + " – " : "")}${esc(t.tarea)}</option>`).join(""); // …con código y proveedor
    const lista = C.PAGADORES;                                        // Personas predefinidas
    formPago.elements.pagado_por.innerHTML = lista.map((n) => `<option>${esc(n)}</option>`).join("") + `<option value="__otro">Otra persona…</option>`; // Opciones de quién pagó
    formPago.elements.medio.innerHTML = `<option value="">—</option>` + C.MEDIOS.map((m) => `<option>${esc(m)}</option>`).join(""); // Opciones de medio
    const b = pago || { tarea_id: tareaId || "", fecha: hoyISO(), pagado_por: S.usuario ? nombreDe(S.usuario.email) : "Juan", medio: "Transferencia" }; // Valores por defecto
    formPago.elements.tarea_id.value = b.tarea_id || "";              // Tarea
    formPago.elements.monto.value = conPuntos(b.monto);               // Monto con puntos de miles
    formPago.elements.fecha.value = b.fecha || "";                    // Fecha
    const conocido = lista.includes(b.pagado_por);                    // ¿Es una persona de la lista?
    formPago.elements.pagado_por.value = conocido ? b.pagado_por : "__otro"; // Selecciona o marca "otra persona"
    formPago.elements.pagado_otro.value = conocido ? "" : (b.pagado_por || ""); // Nombre libre
    $("#pago-otro-label").hidden = conocido;                          // Muestra el campo de nombre si aplica
    formPago.elements.medio.value = b.medio || "";                    // Medio
    formPago.elements.nota.value = b.nota || "";                      // Nota
    const comp = pago && pago.comprobante;                            // Comprobante actual
    $("#pago-comprobante-actual").innerHTML = comp ? `Actual: <a data-comprobante="${esc(comp.ruta)}" href="#">📎 ${esc(comp.nombre || "comprobante")}</a> · <label style="display:inline"><input type="checkbox" name="quitar_comprobante"> quitarlo</label> · o elige otro para reemplazarlo:` : (DEMO ? "Los comprobantes solo funcionan en la página publicada." : ""); // Comprobante actual o aviso
    if (comp) enlazarComprobantes($("#pago-comprobante-actual"));     // Enlace temporal al comprobante
    $("#pago-titulo").textContent = pago ? "Editar pago" : "Registrar pago"; // Título
    const bEl = $("#btn-pago-eliminar");                              // Botón eliminar
    bEl.hidden = !pago; bEl.dataset.confirmar = ""; bEl.textContent = "Eliminar"; // Solo al editar, sin confirmación pendiente
    $("#modal-pago").showModal();                                     // Muestra la ventana
  }                                                                   // Fin de abrirPago

  formPago.elements.pagado_por.addEventListener("change", (ev) => {   // Cambio en "Pagado por"
    $("#pago-otro-label").hidden = ev.target.value !== "__otro";      // Muestra el nombre libre solo para "otra persona"
    if (ev.target.value === "__otro") formPago.elements.pagado_otro.focus(); // Pone el cursor ahí
  });                                                                 // Fin del cambio
  formPago.addEventListener("input", (ev) => {                        // Formato del monto mientras se escribe
    if (ev.target.classList.contains("campo-dinero")) ev.target.value = conPuntos(aPesos(ev.target.value)); // Puntos de miles
  });                                                                 // Fin del formato
  formPago.addEventListener("submit", async (ev) => {                 // Guardar el pago
    ev.preventDefault();                                              // Evita el cierre automático
    const boton = formPago.querySelector("[type=submit]");            // Botón guardar
    if (boton.disabled) return;                                       // Evita doble envío
    const el = formPago.elements;                                     // Atajo a los campos
    const quien = el.pagado_por.value === "__otro" ? el.pagado_otro.value.trim() : el.pagado_por.value; // Quién pagó
    const monto = aPesos(el.monto.value);                             // Monto en pesos
    if (!el.tarea_id.value) return aviso("Elige la tarea del pago");  // Validación: tarea
    if (!monto) return aviso("Escribe el monto del pago");            // Validación: monto
    if (!quien) return aviso("Escribe quién pagó");                   // Validación: quién
    const p = { ...(pagoEditando || {}), tarea_id: Number(el.tarea_id.value), monto, fecha: el.fecha.value || null, pagado_por: quien, medio: el.medio.value || null, nota: el.nota.value.trim() || null }; // Pago a guardar
    p.comprobanteAnterior = pagoEditando ? pagoEditando.comprobante : null; // Para borrar el anterior si se reemplaza
    if (el.quitar_comprobante && el.quitar_comprobante.checked) p.comprobante = null; // Quitar comprobante
    let archivo = el.comprobante.files[0] || null;                    // Comprobante nuevo
    boton.disabled = true;                                            // Bloquea el botón
    try {                                                             // Intenta guardar
      if (archivo) archivo = await comprimir(archivo);                // Comprime si es foto
      if (archivo && archivo.size > LIMITE_MB * 1024 * 1024) throw new Error(`el comprobante pesa más de ${LIMITE_MB} MB`); // Demasiado grande
      await S.api.guardarPago(p, archivo);                            // Guarda en la base
      $("#modal-pago").close();                                       // Cierra la ventana
      aviso(pagoEditando ? "Pago actualizado" : `Pago de ${fmtCOP(monto)} registrado`); // Confirma
      await cargar();                                                 // Recarga (abonados, balance, historial)
    } catch (e) {                                                     // Si falla
      aviso("No se pudo guardar el pago: " + (e.message || e));       // Avisa
    } finally {                                                       // Siempre
      boton.disabled = false;                                         // Libera el botón
    }                                                                 // Fin del try
  });                                                                 // Fin de guardar pago
  $("#btn-pago-eliminar").addEventListener("click", async (ev) => {   // Eliminar pago (dos toques)
    const b = ev.currentTarget;                                       // Botón
    if (!b.dataset.confirmar) { b.dataset.confirmar = "1"; b.textContent = "¿Seguro? Toca de nuevo"; return; } // Primer toque: confirma
    try {                                                             // Segundo toque: elimina
      await S.api.eliminarPago(pagoEditando);                         // Elimina en la base
      $("#modal-pago").close();                                       // Cierra
      aviso("Pago eliminado");                                        // Confirma
      await cargar();                                                 // Recarga
    } catch (e) { aviso("No se pudo eliminar: " + (e.message || e)); } // Avisa si falla
  });                                                                 // Fin de eliminar pago
  document.querySelectorAll("[data-cerrar-pago]").forEach((b) => b.addEventListener("click", () => $("#modal-pago").close())); // Botones de cerrar

  function descargarCSVPagos() {                                      // Descarga los movimientos filtrados para Excel
    const celda = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;  // Encierra en comillas y escapa comillas
    const filas = [["fecha", "codigo", "tarea", "proveedor", "monto", "pagado_por", "medio", "nota", "comprobante"].join(";")] // Encabezado
      .concat(pagosFiltrados().map((p) => { const t = tareaDe(p.tarea_id) || {}; return [p.fecha, t.codigo, t.tarea, t.proveedor, p.monto, p.pagado_por, p.medio, p.nota, p.comprobante ? "sí" : ""].map(celda).join(";"); })); // Filas
    const blob = new Blob(["﻿" + filas.join("\r\n")], { type: "text/csv;charset=utf-8" }); // BOM para que Excel lea tildes
    const a = document.createElement("a");                            // Enlace temporal
    a.href = URL.createObjectURL(blob);                               // Apunta al archivo
    a.download = `boda_pagos_${new Date().toISOString().slice(0, 10)}.csv`; // Nombre con fecha
    a.click();                                                        // Descarga
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);              // Libera memoria
  }                                                                   // Fin de descargarCSVPagos

  function siguienteCodigo(grupo) {                                   // Siguiente código libre del grupo
    const letra = Object.keys(C.GRUPOS).find((k) => C.GRUPOS[k] === grupo) || "X"; // Letra del grupo
    const max = S.tareas.filter((t) => t.codigo.startsWith(letra + "-")) // Códigos de ese grupo
      .reduce((m, t) => Math.max(m, parseInt(t.codigo.split("-")[1], 10) || 0), 0); // Número más alto
    return `${letra}-${String(max + 1).padStart(2, "0")}`;            // Siguiente, con dos dígitos
  }                                                                   // Fin de siguienteCodigo

  form.addEventListener("submit", async (ev) => {                     // Al guardar el formulario
    ev.preventDefault();                                              // Evita el cierre automático
    const boton = form.querySelector("[type=submit]");                // Botón Guardar
    if (boton.disabled) return;                                       // Evita doble envío
    const t = { ...(S.editando || {}) };                              // Parte de la tarea original (o vacía)
    CAMPOS.forEach((k) => { if (form.elements[k]) t[k] = vacioANulo(form.elements[k].value.trim()); }); // Lee cada campo
    t.valor_total = aPesos(form.elements.valor_total.value);          // Convierte el valor total a número entero de pesos (el abonado lo calcula la base)
    agregarItem();                                                    // Si quedó un ítem escrito sin agregar, lo agrega
    t.checklist = S.checklist.filter((i) => i.texto.trim()).map((i) => ({ texto: i.texto.trim(), hecho: !!i.hecho })); // Checklist limpio (sin ítems vacíos)
    if (t.depende_de) t.depende_de = t.depende_de.toUpperCase().split(/[,\s]+/).filter(Boolean).join(", "); // Normaliza dependencias
    if (!S.editando) t.codigo = siguienteCodigo(t.grupo);             // Código para tareas nuevas
    boton.disabled = true;                                            // Bloquea el botón
    try {                                                             // Intenta guardar
      await S.api.guardar(t, S.editando);                             // Guarda solo los campos que cambiaron
      $("#modal").close();                                            // Cierra el modal
      aviso(S.editando ? "Cambios guardados" : `Tarea ${t.codigo} creada`); // Confirma
      await cargar();                                                 // Recarga
    } catch (e) {                                                     // Si falla
      aviso("No se pudo guardar: " + (e.message || e));               // Avisa
    } finally {                                                       // Siempre
      boton.disabled = false;                                         // Libera el botón
    }                                                                 // Fin del try
  });                                                                 // Fin de submit

  $("#btn-eliminar").addEventListener("click", () => { $("#confirmar-eliminar").hidden = false; }); // Pide confirmación
  $("#btn-eliminar-si").addEventListener("click", async () => {       // Confirma la eliminación
    try {                                                             // Intenta eliminar
      await S.api.eliminar(S.editando);                               // Elimina
      $("#modal").close();                                            // Cierra el modal
      aviso(`Tarea ${S.editando.codigo} eliminada`);                  // Confirma
      await cargar();                                                 // Recarga
    } catch (e) { aviso("No se pudo eliminar: " + (e.message || e)); } // Avisa si falla
  });                                                                 // Fin de eliminar
  document.querySelectorAll("[data-cerrar]").forEach((b) => b.addEventListener("click", () => $("#modal").close())); // Botones de cerrar

  // ---------- Exportar CSV ----------
  function descargarCSV() {                                           // Descarga las tareas filtradas para Excel
    const cols = ["codigo", "grupo", "categoria", "tarea", "responsable", "lider", "prioridad", "fecha_limite", "estado", "proveedor", "valor_total", "valor_abonado", "fecha_proximo_pago", "proximo_paso", "depende_de", "observaciones"]; // Columnas
    const celda = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;  // Encierra en comillas y escapa comillas
    const filas = [cols.concat("semaforo", "saldo", "checklist", "adjuntos").join(";")]        // Encabezado (punto y coma para Excel en español)
      .concat(filtradas().map((t) => cols.map((c) => celda(t[c])).concat(celda(semaforo(t)), celda(saldo(t)), celda(progreso(t).total ? `${progreso(t).hechos}/${progreso(t).total}` : ""), celda(adjuntosDe(t).length || "")).join(";"))); // Filas
    const blob = new Blob(["﻿" + filas.join("\r\n")], { type: "text/csv;charset=utf-8" }); // BOM para que Excel lea tildes
    const a = document.createElement("a");                            // Enlace temporal
    a.href = URL.createObjectURL(blob);                               // Apunta al archivo
    a.download = `boda_tareas_${new Date().toISOString().slice(0, 10)}.csv`; // Nombre con fecha
    a.click();                                                        // Descarga
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);              // Libera memoria
  }                                                                   // Fin de descargarCSV

  // ---------- Eventos de la vista (delegados) ----------
  const vista = $("#vista");                                          // Contenedor de vistas
  vista.addEventListener("click", (ev) => {                           // Clics dentro de la vista
    if (ev.target.closest("select")) return;                          // Ignora clics en selectores
    if (ev.target.closest("#btn-csv")) return descargarCSV();         // Botón de CSV
    if (ev.target.closest("#btn-nuevo-pago")) return abrirPago(null, null); // Registrar pago desde la pestaña Pagos
    if (ev.target.closest("#btn-csv-pagos")) return descargarCSVPagos(); // Descargar pagos
    if (ev.target.closest("#btn-csv-invitados")) return descargarCSVInvitados(); // Descargar invitados
    if (ev.target.closest("#btn-csv-canciones")) return descargarCSVCanciones(); // Descargar canciones
    if (ev.target.closest("[data-wa]")) { aviso("Cuando envíes el mensaje en WhatsApp, marca la casilla de enviado"); return; } // El enlace abre WhatsApp solo
    const cop = ev.target.closest("[data-copiar-mensaje]");           // Copiar el mensaje completo de un grupo
    if (cop) {                                                        // Si se tocó "Copiar mensaje" o "Copiar recordatorio"
      const g = S.inv.grupos.find((x) => x.codigo === cop.dataset.copiarMensaje); // Grupo
      const recordatorio = estadoGrupo(g) === "enviado";              // Ya enviado y sin respuesta → recordatorio
      const texto = mensajeWhatsApp(g, recordatorio);                 // Mensaje completo con su enlace
      const listo = () => aviso(recordatorio ? "Recordatorio copiado" : "Mensaje copiado"); // Confirmación
      const respaldo = () => {                                        // Si el navegador no deja usar el portapapeles moderno
        const t = document.createElement("textarea");                 // Caja de texto temporal
        t.value = texto; t.style.position = "fixed"; t.style.opacity = "0"; // Fuera de la vista
        document.body.appendChild(t); t.select();                     // La agrega y selecciona el texto
        const ok = document.execCommand("copy");                      // Copia a la antigua
        t.remove();                                                   // Limpia
        ok ? listo() : aviso("No se pudo copiar en este navegador");  // Resultado
      };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(texto).then(listo, respaldo); else respaldo(); // Copia
      return;                                                         // Fin
    }
    if (ev.target.closest(".inv-check")) return;                      // La casilla se maneja en "change"
    const comp = ev.target.closest("[data-comprobante]");             // Enlace a un comprobante
    if (comp) { if (comp.getAttribute("href") === "#") { ev.preventDefault(); aviso("Cargando el comprobante, intenta de nuevo en un momento"); } return; } // Deja abrir el enlace (o avisa si aún no está listo)
    const fp = ev.target.closest("[data-filtrar-pagador]");           // Persona en "Quién ha pagado"
    if (fp) { S.fpagos.pagador = fp.dataset.filtrarPagador; render(); document.querySelector("#fp-pagador").scrollIntoView({ behavior: "smooth", block: "center" }); return; } // Filtra sus movimientos
    const pg = ev.target.closest("[data-pago]");                      // Fila de un movimiento
    if (pg) return abrirPago(S.pagos.find((x) => String(x.id) === pg.dataset.pago)); // Edita el pago
    const g = ev.target.closest("[data-grupo]");                      // Fila de avance por grupo
    if (g) { S.filtros.grupo = g.dataset.grupo; $("#f-grupo").value = g.dataset.grupo; return irA("lista"); } // Abre la lista filtrada
    const el = ev.target.closest("[data-id]");                        // Elemento de tarea
    if (el) abrirModal(S.tareas.find((t) => String(t.id) === el.dataset.id)); // Abre el modal
  });                                                                 // Fin de clics
  vista.addEventListener("change", (ev) => {                          // Cambios en selectores de la vista
    if (ev.target.dataset.mover) cambiarEstado(ev.target.dataset.mover, ev.target.value); // Selector de estado (celular)
    if (ev.target.id === "fp-pagador") { S.fpagos.pagador = ev.target.value; render(); } // Filtro de movimientos por persona
    if (ev.target.id === "fp-mes") { S.fpagos.mes = ev.target.value; render(); } // Filtro de movimientos por mes
    if (ev.target.id === "fi-envia") { S.finv.envia = ev.target.value; render(); } // Filtro de invitados por quién envía
    if (ev.target.id === "fi-estado") { S.finv.estado = ev.target.value; render(); } // Filtro de invitados por estado
    if (ev.target.dataset.enviado) {                                  // Casilla "enviado"
      const casilla = ev.target, codigo = casilla.dataset.enviado;   // Casilla y grupo
      casilla.disabled = true;                                        // Evita doble clic
      S.api.marcarEnviado(codigo, casilla.checked)                    // Guarda en la base
        .then(() => { aviso(casilla.checked ? "Marcado como enviado" : "Desmarcado"); return cargar(); }) // Confirma y recarga
        .catch((e) => { casilla.checked = !casilla.checked; casilla.disabled = false; aviso("No se pudo guardar: " + (e.message || e)); }); // Revierte si falla
    }                                                                 // Fin de la casilla
  });                                                                 // Fin de cambios
  vista.addEventListener("input", (ev) => {                           // Escritura en la vista
    if (ev.target.id !== "fi-texto") return;                          // Solo la búsqueda de invitados
    S.finv.texto = ev.target.value;                                   // Guarda el texto
    $("#inv-lista").innerHTML = htmlGrupos();                         // Redibuja solo la lista (no pierde el cursor)
  });                                                                 // Fin de escritura
  vista.addEventListener("dragstart", (ev) => {                       // Empieza a arrastrar una tarjeta
    const t = ev.target.closest(".tarjeta");                          // Tarjeta arrastrada
    if (!t) return;                                                   // Solo tarjetas
    ev.dataTransfer.setData("text/plain", t.dataset.id);              // Guarda su id
    t.classList.add("arrastrando");                                   // Estilo de arrastre
  });                                                                 // Fin de dragstart
  vista.addEventListener("dragend", (ev) => { ev.target.classList && ev.target.classList.remove("arrastrando"); }); // Termina el arrastre
  vista.addEventListener("dragover", (ev) => {                        // Pasa sobre una columna
    const c = ev.target.closest(".columna");                          // Columna destino
    if (!c) return;                                                   // Solo columnas
    ev.preventDefault();                                              // Permite soltar
    document.querySelectorAll(".columna.sobre").forEach((x) => x !== c && x.classList.remove("sobre")); // Quita resaltado a otras
    c.classList.add("sobre");                                         // Resalta esta
  });                                                                 // Fin de dragover
  vista.addEventListener("drop", (ev) => {                            // Suelta la tarjeta
    const c = ev.target.closest(".columna");                          // Columna destino
    if (!c) return;                                                   // Solo columnas
    ev.preventDefault();                                              // Evita comportamiento por defecto
    c.classList.remove("sobre");                                      // Quita resaltado
    cambiarEstado(ev.dataTransfer.getData("text/plain"), c.dataset.estado); // Cambia el estado
  });                                                                 // Fin de drop

  // ---------- Pestañas y filtros ----------
  document.querySelectorAll(".pestana").forEach((b) => b.addEventListener("click", () => irA(b.dataset.vista))); // Cambia de vista
  [["#f-texto", "texto", "input"], ["#f-grupo", "grupo", "change"], ["#f-responsable", "responsable", "change"], ["#f-estado", "estado", "change"], ["#f-semaforo", "semaforo", "change"]] // Filtro, clave y evento
    .forEach(([sel, clave, evento]) => $(sel).addEventListener(evento, (ev) => { S.filtros[clave] = ev.target.value; render(); })); // Actualiza y redibuja
  $("#f-limpiar").addEventListener("click", () => {                   // Limpia filtros
    Object.keys(S.filtros).forEach((k) => { S.filtros[k] = ""; });    // Vacía cada filtro
    ["#f-texto", "#f-grupo", "#f-responsable", "#f-estado", "#f-semaforo"].forEach((s) => { $(s).value = ""; }); // Vacía los controles
    render();                                                         // Redibuja
  });                                                                 // Fin de limpiar
  $("#btn-nueva").addEventListener("click", () => abrirModal(null));  // Botón de nueva tarea

  function llenarSelects() {                                          // Llena listas desplegables con la configuración
    const grupos = Object.values(C.GRUPOS);                           // Nombres de grupos
    $("#f-grupo").innerHTML += grupos.map((g) => `<option>${esc(g)}</option>`).join(""); // Filtro de grupo
    $("#f-estado").innerHTML += C.ESTADOS.map((e) => `<option>${esc(e)}</option>`).join(""); // Filtro de estado
    form.elements.grupo.innerHTML = grupos.map((g) => `<option>${esc(g)}</option>`).join(""); // Grupo en el modal
    form.elements.estado.innerHTML = C.ESTADOS.map((e) => `<option>${esc(e)}</option>`).join(""); // Estado en el modal
    $("#fecha-boda-texto").textContent = aFecha(C.FECHA_BODA).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" }); // Fecha en el encabezado
  }                                                                   // Fin de llenarSelects

  // ---------- Ingreso y arranque ----------
  function mostrar(id) {                                              // Muestra una sola pantalla
    ["#pantalla-login", "#pantalla-denegado", "#app"].forEach((s) => { $(s).hidden = s !== id; }); // Oculta las demás
  }                                                                   // Fin de mostrar

  async function mostrarApp() {                                       // Entra a la aplicación
    mostrar("#app");                                                  // Muestra la app
    $("#usuario-email").textContent = S.usuario ? (nombreDe(S.usuario.email) || S.usuario.email) : ""; // Nombre del usuario
    try { const v = localStorage.getItem("boda-vista"); if (v && VISTAS[v]) S.vista = v; } catch (e) { /* sin almacenamiento */ } // Recupera la última vista
    await cargar();                                                   // Carga datos
  }                                                                   // Fin de mostrarApp

  let entrando = false;                                               // Evita entrar dos veces
  async function entrar(sesion) {                                     // Valida la sesión y entra
    if (entrando || !sesion) return;                                  // Ya entrando o sin sesión
    entrando = true;                                                  // Marca
    S.usuario = sesion.user;                                          // Guarda el usuario
    const { data, error } = await S.cli.from("miembros").select("email, nombre"); // Lee miembros (solo visible para miembros)
    if (error || !data || !data.length) {                             // Si no es miembro
      $("#denegado-email").textContent = sesion.user.email;           // Muestra el correo
      mostrar("#pantalla-denegado");                                  // Pantalla de acceso denegado
      entrando = false;                                               // Permite reintentar
      return;                                                         // Termina
    }                                                                 // Fin del if
    S.miembros = data;                                                // Guarda miembros
    await mostrarApp();                                               // Entra
    S.api.escuchar(programarRecarga);                                 // Escucha cambios en tiempo real
    S.api.escucharInvitados(programarRecarga);                        // Y los de invitados (canal aparte)
    setInterval(() => { if (document.visibilityState === "visible") cargar(); }, 60000); // Respaldo: recarga cada minuto
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") cargar(); }); // Al volver a la página (p. ej. desbloquear el celular), recarga al instante
  }                                                                   // Fin de entrar

  function pasoCodigo(mostrar) {                                      // Cambia entre el paso del correo y el del código
    $("#form-login").hidden = mostrar;                                // Oculta o muestra el formulario de correo
    $("#form-codigo").hidden = !mostrar;                              // Muestra u oculta el formulario del código
    $("#login-instruccion").textContent = mostrar                     // Instrucción según el paso
      ? `Te enviamos un código de 6 dígitos a ${$("#login-email").value.trim() || "tu correo"}. Escríbelo aquí (revisa también correo no deseado).` // Paso 2
      : "Escribe tu correo y te enviamos un código para entrar.";     // Paso 1
    if (mostrar) $("#login-codigo").focus();                          // Pone el cursor en el código
  }                                                                   // Fin de pasoCodigo

  $("#form-login").addEventListener("submit", async (ev) => {         // Pide el código de ingreso
    ev.preventDefault();                                              // Evita recargar la página
    const email = $("#login-email").value.trim();                     // Correo escrito
    const msg = $("#login-mensaje");                                  // Mensaje de resultado
    msg.textContent = "Enviando…";                                    // Estado intermedio
    const { error } = await S.cli.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } }); // Envía el correo con el código
    const limite = error && /rate limit/i.test(error.message);          // ¿Se superó el límite de correos por hora?
    if (limite) {                                                     // Si se superó el límite
      msg.textContent = "Se enviaron muchos correos en poco tiempo. Si ya tienes un código reciente, úsalo; si no, espera una hora."; // Explica
      return;                                                         // No avanza
    }                                                                 // Fin del if
    if (error) { msg.textContent = "No se pudo enviar: " + error.message; return; } // Otro error
    msg.textContent = "";                                             // Limpia el mensaje
    pasoCodigo(true);                                                 // Pasa al paso del código
  });                                                                 // Fin del formulario de correo

  $("#form-codigo").addEventListener("submit", async (ev) => {        // Valida el código
    ev.preventDefault();                                              // Evita recargar la página
    const email = $("#login-email").value.trim();                     // Correo del paso 1
    const token = $("#login-codigo").value.replace(/\D/g, "");        // Código, solo números
    const msg = $("#login-mensaje");                                  // Mensaje de resultado
    if (!email) { msg.textContent = "Primero escribe tu correo."; pasoCodigo(false); return; } // Falta el correo
    msg.textContent = "Validando…";                                   // Estado intermedio
    const { error } = await S.cli.auth.verifyOtp({ email, token, type: "email" }); // Valida el código con Supabase
    if (error) {                                                      // Si el código no sirve
      msg.textContent = /expired|invalid/i.test(error.message)        // Mensaje según el error
        ? "El código no es válido o ya venció. Usa el más reciente o pide uno nuevo." // Código vencido o incorrecto
        : "No se pudo validar: " + error.message;                     // Otro error
      return;                                                         // No avanza
    }                                                                 // Fin del if
    msg.textContent = "";                                             // Limpia el mensaje; onAuthStateChange hace el ingreso
  });                                                                 // Fin del formulario del código

  $("#btn-ya-tengo").addEventListener("click", () => {                // Ya tiene un código
    if (!$("#login-email").reportValidity()) return;                  // Pide primero un correo válido
    pasoCodigo(true);                                                 // Pasa al paso del código
  });                                                                 // Fin de "ya tengo un código"
  $("#btn-otro-correo").addEventListener("click", () => pasoCodigo(false)); // Vuelve al paso del correo

  const salir = async () => { if (S.cli) await S.cli.auth.signOut(); location.reload(); }; // Cierra sesión
  $("#btn-salir").addEventListener("click", salir);                   // Botón Salir
  $("#btn-salir-denegado").addEventListener("click", salir);          // Botón en pantalla denegada

  async function iniciar() {                                          // Punto de arranque
    llenarSelects();                                                  // Prepara listas
    if (DEMO) {                                                       // Sin Supabase configurado
      S.api = apiDemo();                                              // Datos locales
      S.usuario = null;                                               // Sin usuario real
      $("#banner-demo").hidden = false;                               // Muestra el aviso de demo
      $("#btn-salir").hidden = true;                                  // Oculta Salir
      return mostrarApp();                                            // Entra directo
    }                                                                 // Fin del modo demo
    try { localStorage.removeItem("boda-seguimiento-demo"); } catch (e) { /* sin almacenamiento */ } // Borra datos de prueba viejos de este navegador
    if (SIN_CONFIG || !window.supabase) {                             // Publicada pero sin conexión (versión vieja en caché o fallo de red)
      document.body.innerHTML = `<div class="login"><div class="login-card"><h1>Actualiza la página</h1><p class="login-texto">Tu navegador cargó una versión vieja o no pudo conectarse. Presiona <b>Ctrl + F5</b> (en celular, cierra y vuelve a abrir la página).</p></div></div>`; // Mensaje claro en vez de modo demostración
      return;                                                         // No continúa
    }                                                                 // Fin de la verificación
    S.cli = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY); // Crea el cliente de Supabase
    S.api = apiSupabase(S.cli);                                       // Capa de datos real
    S.cli.auth.onAuthStateChange((evento, sesion) => { if (evento === "SIGNED_IN") entrar(sesion); }); // Entra al abrir el enlace
    const { data } = await S.cli.auth.getSession();                   // Revisa si ya hay sesión guardada
    if (data.session) entrar(data.session); else mostrar("#pantalla-login"); // Entra o pide correo
  }                                                                   // Fin de iniciar

  iniciar();                                                          // Arranca la aplicación
})();                                                                 // Fin del encapsulado
