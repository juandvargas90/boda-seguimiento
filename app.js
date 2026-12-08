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
    finv: { envia: "", estado: "", texto: "" },                       // Filtros de la vista de invitados
    art: { items: [], error: null },                                  // Artículos del inventario de compras
    fart: { modo: "articulos", texto: "", estado: "", categoria: "", persona: "", meta: "" } // Modo y filtros del inventario
  };                                                                  // Fin del estado
  const CAMPOS = ["codigo", "grupo", "categoria", "tarea", "responsable", "lider", "prioridad", "fecha_limite", "estado", // Campos editables…
    "proveedor", "valor_total", "fecha_proximo_pago", "proximo_paso", "depende_de", "observaciones", "checklist"]; // …que se envían a la base de datos
  const ETIQUETAS = { tarea: "nombre", grupo: "grupo", categoria: "categoría", responsable: "responsable", lider: "líder", // Nombres legibles de campos…
    prioridad: "prioridad", fecha_limite: "fecha límite", estado: "estado", proveedor: "proveedor", valor_total: "valor total", // …para describir…
    valor_abonado: "abono", fecha_proximo_pago: "próximo pago", proximo_paso: "próximo paso", depende_de: "dependencias",     // …los cambios…
    observaciones: "observaciones", codigo: "código", checklist: "checklist", adjuntos: "fotos y archivos", // …de tareas…
    nombre: "nombre", cantidad: "cantidad", meta: "meta", tarea_id: "tarea", fecha_compra: "fecha de compra", valor_estimado: "presupuesto", valor_real: "precio", // …y de artículos
    comprado_por: "quién lo compró", guarda: "quién lo guarda", llevar: "llevar a la Hacienda", lleva: "quién lo lleva", dia_llevar: "día", entregado: "entregado", // …del inventario…
    destino: "después de la boda", destino_hecho: "destino listo", notas: "notas" };                                                                         // …en el historial                                                                        // …en el historial
  const CAMPOS_ART = ["nombre", "cantidad", "meta", "categoria", "tarea_id", "estado", "proveedor", "fecha_compra", "valor_estimado", "valor_real", // Campos editables del artículo…
    "comprado_por", "guarda", "llevar", "lleva", "dia_llevar", "entregado", "destino", "destino_hecho", "notas"]; // …que se envían a la base de datos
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
    let arts = null;                                                  // Artículos de demostración
    try { arts = JSON.parse(localStorage.getItem(CLAVE + "-inventario")); } catch (e) { arts = null; } // Intenta leer los guardados
    if (!Array.isArray(arts)) {                                       // Si no hay, crea unos de ejemplo
      const idDe = (c) => (datos.find((t) => t.codigo === c) || {}).id || null; // Id de una tarea por código
      arts = [                                                        // Ejemplos
        { id: 1, nombre: "Lazos para sillas", cantidad: 120, meta: 150, categoria: "Recepción y ambientación", tarea_id: idDe("F-01"), estado: "Recibido", proveedor: "Tienda de telas", fecha_compra: "2026-11-20", valor_estimado: 300000, valor_real: 276000, comprado_por: "Ana", guarda: "Ana", llevar: true, lleva: "Juan", dia_llevar: "2027-01-29", entregado: false, destino: "Se vende", destino_hecho: false, notas: "Color salvia", adjuntos: [] },
        { id: 2, nombre: "Libro de firmas", cantidad: 1, categoria: "Recepción y ambientación", tarea_id: null, estado: "Comprado", proveedor: "Papelería", fecha_compra: "2026-12-01", valor_estimado: 80000, valor_real: 95000, comprado_por: "Juan", guarda: "Juan", llevar: true, lleva: "Juan", dia_llevar: "2027-01-30", entregado: false, destino: "Recuerdo", destino_hecho: false, notas: null, adjuntos: [] },
        { id: 3, nombre: "Gemelos", cantidad: 1, categoria: "Vestuario y arreglo – Juan", tarea_id: null, estado: "Por comprar", proveedor: null, fecha_compra: null, valor_estimado: 150000, valor_real: null, comprado_por: null, guarda: null, llevar: false, lleva: null, dia_llevar: null, entregado: false, destino: null, destino_hecho: false, notas: null, adjuntos: [] }
      ];                                                              // Fin de ejemplos
    }                                                                 // Fin de artículos de demostración
    const guardarArts = () => { try { localStorage.setItem(CLAVE + "-inventario", JSON.stringify(arts)); } catch (e) { /* sin almacenamiento */ } }; // Guarda si se puede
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
      escucharInvitados() { /* en demo no hay otros usuarios */ },   // Sin tiempo real
      async listarInventario() { return arts.map((a) => ({ ...a })); }, // Artículos de demostración
      async guardarArticulo(a) {                                      // Crea o edita un artículo
        const ahora = new Date().toISOString();                       // Momento actual
        if (a.id) { const i = arts.findIndex((x) => x.id === a.id); arts[i] = { ...arts[i], ...a, actualizado_en: ahora, actualizado_por: "demo" }; hist.unshift({ tarea_codigo: "INV", tarea_titulo: a.nombre, accion: "actualizó en el inventario", usuario: "demo", fecha: ahora }); } // Edita
        else { a.id = Math.max(0, ...arts.map((x) => x.id)) + 1; arts.push({ adjuntos: [], ...a, creado_en: ahora, actualizado_en: ahora, actualizado_por: "demo" }); hist.unshift({ tarea_codigo: "INV", tarea_titulo: a.nombre, accion: "agregó al inventario", usuario: "demo", fecha: ahora }); } // Crea
        guardarArts();                                                // Guarda en el navegador
        return { ...arts.find((x) => x.id === a.id) };                // Devuelve el artículo
      },                                                              // Fin de guardarArticulo
      async eliminarArticulo(a) { arts = arts.filter((x) => x.id !== a.id); guardarArts(); }, // Elimina
      async adjuntarArticulo() { throw new Error("Las fotos solo funcionan en la página publicada"); }, // Sin almacenamiento en demo
      async quitarAdjuntoArticulo() { throw new Error("Las fotos solo funcionan en la página publicada"); }, // Sin almacenamiento en demo
      escucharInventario() { /* en demo no hay otros usuarios */ }   // Sin tiempo real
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
      },                                                              // Fin de escucharInvitados
      async listarInventario() {                                      // Trae todos los artículos
        const { data, error } = await cli.from("inventario").select("*").order("nombre"); // Consulta
        if (error) throw error;                                       // Propaga el error
        return data;                                                  // Devuelve las filas
      },                                                              // Fin de listarInventario
      async guardarArticulo(a, original) {                            // Crea o edita (solo los campos cambiados)
        const filaArt = (x) => { const f = {}; CAMPOS_ART.forEach((k) => { f[k] = typeof x[k] === "boolean" ? x[k] : vacioANulo(x[k]); }); return f; }; // Campos editables
        let datos = filaArt(a);                                       // Por defecto, todos
        if (a.id && original) {                                       // En edición…
          const antes = filaArt(original), nuevo = filaArt(a);        // …compara con cómo estaba
          datos = {};                                                 // Solo lo que cambió
          CAMPOS_ART.forEach((k) => { if (String(nuevo[k] ?? "") !== String(antes[k] ?? "")) datos[k] = nuevo[k]; }); // Campo por campo
          if (!Object.keys(datos).length) return a;                   // Nada cambió
        }                                                             // Así no se pisan cambios de la otra persona
        const consulta = a.id ? cli.from("inventario").update(datos).eq("id", a.id) : cli.from("inventario").insert(datos); // Edita o crea
        const { data, error } = await consulta.select().single();     // Ejecuta
        if (error) throw error;                                       // Propaga el error
        return data;                                                  // Devuelve la fila
      },                                                              // Fin de guardarArticulo
      async eliminarArticulo(a) {                                     // Elimina un artículo y sus fotos
        const { error } = await cli.from("inventario").delete().eq("id", a.id); // Borra la fila
        if (error) throw error;                                       // Propaga el error
        const rutas = adjuntosDe(a).map((x) => x.ruta);               // Sus archivos
        if (rutas.length) await cli.storage.from("adjuntos").remove(rutas); // Los borra del almacenamiento
      },                                                              // Fin de eliminarArticulo
      async adjuntarArticulo(a, archivo) {                            // Sube una foto o factura al artículo
        const ext = ((archivo.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg"); // Extensión limpia
        const ruta = `inventario/${a.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`; // Ruta única: carpeta por artículo
        const { error: e1 } = await cli.storage.from("adjuntos").upload(ruta, archivo, { contentType: archivo.type, upsert: false }); // Sube
        if (e1) throw e1;                                             // Propaga el error
        const nuevo = { ruta, nombre: archivo.name, tipo: archivo.type, tamano: archivo.size, subido_por: S.usuario ? S.usuario.email : null, fecha: new Date().toISOString() }; // Datos del archivo
        const { data: actual, error: e2 } = await cli.from("inventario").select("adjuntos").eq("id", a.id).single(); // Lista actual
        if (e2) { await cli.storage.from("adjuntos").remove([ruta]); throw e2; } // Si falla, deshace
        const listaNueva = [...adjuntosDe(actual), nuevo];            // Agrega al final
        const { error: e3 } = await cli.from("inventario").update({ adjuntos: listaNueva }).eq("id", a.id); // Guarda la lista
        if (e3) { await cli.storage.from("adjuntos").remove([ruta]); throw e3; } // Si falla, deshace
        return listaNueva;                                            // Devuelve la lista
      },                                                              // Fin de adjuntarArticulo
      async quitarAdjuntoArticulo(a, ruta) {                          // Quita una foto del artículo
        const { data: actual, error: e1 } = await cli.from("inventario").select("adjuntos").eq("id", a.id).single(); // Lista actual
        if (e1) throw e1;                                             // Propaga el error
        const listaNueva = adjuntosDe(actual).filter((x) => x.ruta !== ruta); // Sin ese archivo
        const { error: e2 } = await cli.from("inventario").update({ adjuntos: listaNueva }).eq("id", a.id); // Guarda
        if (e2) throw e2;                                             // Propaga el error
        await cli.storage.from("adjuntos").remove([ruta]);            // Borra el archivo
        return listaNueva;                                            // Devuelve la lista
      },                                                              // Fin de quitarAdjuntoArticulo
      escucharInventario(alCambiar) {                                 // Tiempo real del inventario (canal aparte)
        cli.channel("cambios-inventario")                             // Canal propio
          .on("postgres_changes", { event: "*", schema: "public", table: "inventario" }, alCambiar) // Cualquier cambio
          .subscribe();                                               // Activa la suscripción
      }                                                               // Fin de escucharInventario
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
    try {                                                             // Inventario por separado: si falla, lo demás igual se ve
      S.art = { items: await S.api.listarInventario(), error: null }; // Artículos
    } catch (e) {                                                     // Si la tabla aún no existe u otro error
      S.art = { items: [], error: e.message || String(e) };           // Guarda el error para mostrarlo
    }                                                                 // Fin del try del inventario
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
      `${t.prioridad === "Alta" ? `<span class="chip alta">Alta</span>` : ""}${chipChecklist(t)}${chipAdjuntos(t)}${chipInventario(t)}${chipBloqueo(t)}</div>` + // Prioridad y bloqueo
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
        `<td><b>${esc(t.tarea)}</b><span class="sub">${esc(t.categoria || "")}${t.proximo_paso ? " · → " + esc(t.proximo_paso) : ""}</span>${chipChecklist(t)}${chipAdjuntos(t)}${chipInventario(t)}${chipBloqueo(t)}</td>` + // Nombre, categoría, próximo paso y checklist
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
    const compras = sumar(activosArt(S.art.items), "valor_real");    // Compras del inventario (van aparte)
    if (compras) h += `<p class="inv-plazo">Además, las compras del <a href="#" data-ir-presupuesto-inv>Inventario</a> suman <b>${fmtCOP(compras)}</b> (no están incluidas en estos totales).</p>`; // Nota con enlace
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

  // ---------- Vista: Inventario de compras ----------
  const LISTO_ART = ["Recibido", "En el lugar"];                      // Estados en los que el artículo ya está en nuestras manos
  const activosArt = (l) => l.filter((a) => a.estado !== "Devuelto"); // Sin los devueltos
  const artsDe = (id) => S.art.items.filter((a) => String(a.tarea_id) === String(id)); // Artículos de una tarea
  const artDe = (id) => S.art.items.find((a) => String(a.id) === String(id)); // Artículo por id
  const chipArt = (e) => `<span class="chip art-${clase(e)}">${esc(e)}</span>`; // Etiqueta de estado del artículo
  const sumar = (l, k) => l.reduce((s, a) => s + Number(a[k] || 0), 0); // Suma un campo de dinero
  const nombreDia = (f) => { const d = C.DIAS_LLEVAR.find(([v]) => v === f); return d ? d[1] : (f ? fmtFecha(f) : "Día por definir"); }; // "Viernes 29 de enero"
  const personasInv = () => [...new Set(C.PERSONAS_INVENTARIO.concat(S.art.items.flatMap((a) => [a.comprado_por, a.guarda, a.lleva])).filter(Boolean))]; // Personas conocidas
  const faltanDe = (a) => (a.meta ? Math.max(0, Number(a.meta) - Number(a.cantidad || 0)) : 0); // Unidades que faltan para la meta
  const cantTexto = (a) => (a.meta ? `${a.cantidad}/${a.meta}` : String(a.cantidad)); // "120/150" o "120"
  function chipMeta(a) {                                              // Etiqueta de avance contra la meta
    if (!a.meta) return "";                                           // Sin meta, sin etiqueta
    const f = faltanDe(a);                                            // Lo que falta
    return f ? `<span class="chip proxima" title="Faltan para la meta">faltan ${f}</span>` : `<span class="chip terminado" title="Meta cumplida">✓ meta</span>`; // Ámbar si falta, verde si se cumplió
  }                                                                   // Fin de chipMeta
  function chipInventario(t) {                                        // Etiqueta "🛍 2/3" en tareas con artículos
    const l = activosArt(artsDe(t.id));                               // Artículos vigentes de la tarea
    if (!l.length) return "";                                         // Sin artículos, sin etiqueta
    const r = l.filter((a) => LISTO_ART.includes(a.estado)).length;   // Ya recibidos
    return `<span class="chip${r === l.length ? " terminado" : ""}" title="Artículos del inventario recibidos">🛍 ${r}/${l.length}</span>`; // Verde si están todos
  }                                                                   // Fin de chipInventario

  function artFiltrados() {                                           // Artículos según los filtros
    const f = S.fart, q = f.texto.trim().toLowerCase();               // Filtros y texto buscado
    return S.art.items.filter((a) =>                                  // Filtra
      (!f.estado || a.estado === f.estado) &&                         // Por estado
      (!f.categoria || (a.categoria || "") === f.categoria) &&         // Por categoría
      (!f.meta || (f.meta === "incompletos" ? faltanDe(a) > 0 : a.meta && !faltanDe(a))) && // Por meta (incompletos o cumplidos)
      (!f.persona || [a.comprado_por, a.guarda, a.lleva].includes(f.persona)) && // Por persona (compró, guarda o lleva)
      (!q || [a.nombre, a.proveedor, a.notas, a.categoria, a.comprado_por, a.guarda, a.lleva, (tareaDe(a.tarea_id) || {}).codigo] // Campos donde buscar
        .some((v) => String(v || "").toLowerCase().includes(q))))     // Coincide en alguno
      .sort((x, y) => String(x.nombre).localeCompare(String(y.nombre), "es")); // Orden alfabético
  }                                                                   // Fin de artFiltrados

  function vistaInventario() {                                        // Inventario: resumen, modos y filtros
    if (S.art.error) return `<p class="vacio">Aún no está creada la tabla del inventario en Supabase (ejecuta <b>09_inventario.sql</b> en el SQL Editor). Detalle: ${esc(S.art.error)}</p>`; // Falta la base
    const A = activosArt(S.art.items);                                // Artículos vigentes
    const porComprar = A.filter((a) => a.estado === "Por comprar").length; // Aún sin comprar
    const porRecibir = A.filter((a) => a.estado === "Comprado").length; // Comprados que no han llegado
    const llevar = A.filter((a) => a.llevar), entregados = llevar.filter((a) => a.entregado).length; // Para la Hacienda
    const f = S.fart;                                                 // Filtros activos
    let h = `<div class="kpis">` +                                    // Indicadores
      `<div class="kpi"><b>${A.length}</b><span>Artículos</span></div>` + // Total
      `<div class="kpi ok"><b style="font-size:26px">${fmtCOP(sumar(A, "valor_real"))}</b><span>Gastado</span></div>` + // Gastado
      `<div class="kpi proximo"><b>${porComprar + porRecibir}</b><span>Faltan por recibir (${porComprar} sin comprar)</span></div>` + // Pendientes
      `<div class="kpi alerta" data-filtrar-meta title="Ver los artículos a los que les falta cantidad" style="cursor:pointer"><b>${sumar(A.map((a) => ({ f: faltanDe(a) })), "f")}</b><span>Unidades por conseguir (${A.filter((a) => faltanDe(a) > 0).length} artículos bajo la meta)</span></div>` + // Faltante contra la meta
      `<div class="kpi"><b>${entregados}/${llevar.length}</b><span>Entregados en la Hacienda</span></div></div>`; // Hacienda
    const modos = [["articulos", "Artículos"], ["presupuesto", "Presupuesto"], ["hacienda", `Llevar a la Hacienda${llevar.length ? ` (${llevar.length})` : ""}`], ["despues", "Después de la boda"]]; // Modos de la vista
    h += `<div class="modos-inv" role="tablist">${modos.map(([v, t]) => `<button class="modo-inv${f.modo === v ? " activo" : ""}" data-modo-inv="${v}">${esc(t)}</button>`).join("")}</div>`; // Selector de modo
    if (f.modo !== "presupuesto") {                                   // El presupuesto es general, sin filtros
      const sel = (id, actual, opciones, todos) => `<select id="${id}"><option value="">${todos}</option>${opciones.map((o) => `<option${o === actual ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>`; // Selector con su opción "todos"
      h += `<div class="filtros-pagos inv-filtros">` +                // Filtros
        `<label class="filtro"><span>Buscar</span><input id="fa-texto" type="search" placeholder="Artículo, tienda, nota…" value="${esc(f.texto)}"></label>` + // Búsqueda
        `<label class="filtro"><span>Estado</span>${sel("fa-estado", f.estado, C.ESTADOS_INVENTARIO, "Todos")}</label>` + // Estado
        `<label class="filtro"><span>Categoría</span>${sel("fa-categoria", f.categoria, Object.values(C.GRUPOS), "Todas")}</label>` + // Categoría
        `<label class="filtro"><span>Persona</span>${sel("fa-persona", f.persona, personasInv(), "Todas")}</label>` + // Quién compró, guarda o lleva
        `<label class="filtro"><span>Meta</span><select id="fa-meta">${[["", "Todos"], ["incompletos", "Les falta cantidad"], ["cumplidos", "Meta cumplida"]].map(([v, t]) => `<option value="${v}"${f.meta === v ? " selected" : ""}>${t}</option>`).join("")}</select></label>` + // Avance contra la meta
        `<button class="btn-link" id="fa-limpiar">Limpiar</button><button class="btn" id="btn-csv-inventario">Descargar (Excel)</button></div>`; // Limpiar y descargar
    }                                                                 // Fin de filtros
    h += `<div id="art-contenido">${htmlInventario()}</div>`;         // Contenido del modo
    return h;                                                         // Devuelve el HTML
  }                                                                   // Fin de vistaInventario

  function htmlInventario() {                                         // Contenido según el modo
    if (!S.art.items.length) return `<p class="vacio">Aún no hay artículos. Toca <b>＋ Nuevo artículo</b> para agregar el primero (desde el celular puedes tomarle foto a la factura).</p>`; // Vacío
    return { articulos: htmlArticulos, presupuesto: htmlPresupuestoInv, hacienda: htmlHacienda, despues: htmlDespues }[S.fart.modo](); // Dibuja el modo
  }                                                                   // Fin de htmlInventario

  function htmlArticulos() {                                          // Tabla de artículos por categoría
    const L = artFiltrados();                                         // Artículos visibles
    let h = `<p class="sub">${L.length} de ${S.art.items.length} artículos</p>`; // Conteo
    const cats = [...Object.values(C.GRUPOS), ""];                    // Categorías en orden (y sin categoría al final)
    cats.forEach((c) => {                                             // Por categoría
      const G = L.filter((a) => (a.categoria || "") === c || (c === "" && a.categoria && !cats.includes(a.categoria))); // Artículos de la categoría
      if (!G.length) return;                                          // Omite vacías
      h += `<div class="grupo-bloque"><h3>${esc(c || "Sin categoría")}<small>${G.length} · ${fmtCOP(sumar(activosArt(G), "valor_real"))}</small></h3>`; // Título con total
      h += `<table class="tabla"><thead><tr><th>Artículo</th><th class="num">Cantidad / meta</th><th>Estado</th><th class="num">Precio</th><th>Lo guarda</th><th>Tarea</th></tr></thead><tbody>`; // Encabezados
      h += G.map((a) => { const t = tareaDe(a.tarea_id); const n = adjuntosDe(a).length; return `<tr data-art="${a.id}">` + // Fila clicable
        `<td><b>${esc(a.nombre)}</b><span class="sub">${[a.proveedor, a.fecha_compra ? fmtFecha(a.fecha_compra) : "", a.llevar ? "🚚 Hacienda" : "", n ? "📎 " + n : ""].filter(Boolean).map(esc).join(" · ")}</span></td>` + // Nombre y detalles
        `<td data-l="Cantidad" class="num">${esc(cantTexto(a))}${a.meta ? `<span class="sub">${chipMeta(a)}</span>` : ""}</td><td data-l="Estado">${chipArt(a.estado)}</td>` + // Cantidad y estado
        `<td data-l="Precio" class="num">${fmtCOP(a.valor_real)}${a.valor_estimado ? `<span class="sub">presup. ${fmtCOP(a.valor_estimado)}</span>` : ""}</td>` + // Precio y presupuesto
        `<td data-l="Lo guarda">${esc(a.guarda || "—")}</td><td data-l="Tarea">${t ? `<span class="codigo">${esc(t.codigo)}</span>` : "—"}</td></tr>`; }).join(""); // Quién guarda y tarea
      h += `</tbody></table></div>`;                                  // Cierra la tabla
    });                                                               // Fin de categorías
    if (!L.length) h += `<p class="vacio">Ningún artículo coincide con los filtros.</p>`; // Sin resultados
    return h;                                                         // Devuelve el HTML
  }                                                                   // Fin de htmlArticulos

  function htmlPresupuestoInv() {                                     // Presupuesto contra gastado por categoría
    const A = activosArt(S.art.items);                                // Artículos vigentes
    const fila = (nombre, G, pie) => {                                // Una fila de la tabla
      const pres = sumar(G, "valor_estimado"), gas = sumar(G, "valor_real"); // Presupuesto y gastado
      const falta = sumar(G.filter((a) => a.estado === "Por comprar"), "valor_estimado"); // Lo que falta comprar (según presupuesto)
      const dif = gas + falta - pres;                                 // Proyección contra presupuesto
      const td = (l, v, extra) => `<td data-l="${l}" class="num${extra || ""}">${v}</td>`; // Celda numérica
      return `<tr${pie ? "" : ` data-filtrar-cat="${esc(nombre)}"`}><td>${pie ? "Total" : `<b>${esc(nombre)}</b>`}<span class="sub">${G.length} artículo${G.length === 1 ? "" : "s"}</span></td>` + // Categoría
        td("Presupuesto", fmtCOP(pres)) + td("Gastado", fmtCOP(gas)) + td("Falta comprar", fmtCOP(falta)) + // Montos
        td("Diferencia", pres ? (dif > 0 ? `+${fmtCOP(dif)}` : dif < 0 ? `−${fmtCOP(-dif)}` : "$0") : "–", pres && dif ? (dif > 0 ? " sobre" : " bajo") : "") + `</tr>`; // Diferencia
    };                                                                // Fin de fila
    const cats = [...new Set(A.map((a) => a.categoria || "Sin categoría"))].sort((x, y) => { const o = Object.values(C.GRUPOS); return (o.indexOf(x) + 1 || 99) - (o.indexOf(y) + 1 || 99); }); // Categorías con artículos, en orden
    let h = `<p class="inv-plazo">La <b>diferencia</b> compara lo gastado más lo que falta por comprar contra el presupuesto. Rojo: nos pasamos; verde: vamos por debajo. Estas compras van aparte de los pagos a proveedores de la pestaña Pagos.</p>`; // Explicación
    h += `<table class="tabla tabla-presupuesto"><thead><tr><th>Categoría</th><th class="num">Presupuesto</th><th class="num">Gastado</th><th class="num">Falta comprar</th><th class="num">Diferencia</th></tr></thead><tbody>`; // Encabezados
    h += cats.map((c) => fila(c, A.filter((a) => (a.categoria || "Sin categoría") === c))).join(""); // Filas
    h += `</tbody><tfoot>${fila("Total", A, true)}</tfoot></table>`;  // Totales
    return h;                                                         // Devuelve el HTML
  }                                                                   // Fin de htmlPresupuestoInv

  function filaCheck(a, attr, marcado, detalle) {                     // Renglón con casilla (Hacienda y después de la boda)
    return `<div class="art-check${marcado ? " hecho" : ""}">` +       // Contenedor
      (attr ? `<input type="checkbox" ${attr}="${a.id}" ${marcado ? "checked" : ""} aria-label="Marcar ${esc(a.nombre)}">` : `<span class="art-check-vacio"></span>`) + // Casilla (o espacio)
      `<div class="texto" data-art="${a.id}"><b>${esc(a.nombre)}</b>${a.cantidad > 1 || a.meta ? ` ×${esc(cantTexto(a))}` : ""} ${chipMeta(a)}<span class="sub">${detalle}</span></div>${chipArt(a.estado)}</div>`; // Nombre, detalle y estado
  }                                                                   // Fin de filaCheck

  function htmlHacienda() {                                           // Checklist de lo que se lleva a la Hacienda
    const L = activosArt(artFiltrados()).filter((a) => a.llevar);     // Artículos que se llevan
    if (!L.length) return `<p class="vacio">Nada por ahora. En cada artículo marca <b>Hay que llevarlo a la Hacienda</b> para que aparezca en esta lista.</p>`; // Vacío
    let h = `<p class="inv-plazo">Marca la casilla cuando el artículo quede entregado en la Hacienda La Victoria o en manos de Monte Carlo.</p>`; // Instrucción
    const diasLlevar = [...C.DIAS_LLEVAR.map(([v]) => v), ""];              // Días en orden (y sin día al final)
    diasLlevar.forEach((d) => {                                       // Por día
      const G = L.filter((a) => (a.dia_llevar || "") === d || (d === "" && a.dia_llevar && !diasLlevar.includes(a.dia_llevar))); // Artículos de ese día
      if (!G.length) return;                                          // Omite días vacíos
      const ok = G.filter((a) => a.entregado).length;                 // Entregados
      h += `<div class="grupo-bloque"><h3>${esc(nombreDia(d))}<small>${ok} de ${G.length} entregados</small></h3>`; // Título del día
      h += `<div class="barra barra-sola"><i class="b-listo" style="width:${(ok / G.length) * 100}%"></i></div>`; // Avance
      h += G.sort((x, y) => Number(x.entregado) - Number(y.entregado) || String(x.lleva || "").localeCompare(String(y.lleva || ""))) // Pendientes primero, por quién lleva
        .map((a) => filaCheck(a, "data-entregar", a.entregado, `Lo lleva ${esc(a.lleva || "por definir")}${a.guarda ? " · lo guarda " + esc(a.guarda) : ""}${a.notas ? " · " + esc(a.notas) : ""}`)).join(""); // Renglones
      h += `</div>`;                                                  // Cierra el día
    });                                                               // Fin de días
    return h;                                                         // Devuelve el HTML
  }                                                                   // Fin de htmlHacienda

  function htmlDespues() {                                            // Qué pasa con cada cosa después de la boda
    const L = artFiltrados().filter((a) => a.estado !== "Devuelto" || a.destino); // Artículos que siguen con nosotros (o ya con destino)
    let h = `<p class="inv-plazo">Define qué pasa con cada artículo cuando termine la boda y márcalo cuando esté hecho.</p>`; // Instrucción
    C.DESTINOS.forEach((d) => {                                       // Por destino
      const G = L.filter((a) => a.destino === d);                     // Artículos con ese destino
      if (!G.length) return;                                          // Omite vacíos
      const ok = G.filter((a) => a.destino_hecho).length;             // Ya hechos
      h += `<div class="grupo-bloque"><h3>${esc(d)}<small>${ok} de ${G.length} listos</small></h3>` + // Título
        G.map((a) => filaCheck(a, "data-destino-hecho", a.destino_hecho, `${a.guarda ? "Lo guarda " + esc(a.guarda) : "Sin responsable"}${a.proveedor ? " · " + esc(a.proveedor) : ""}`)).join("") + `</div>`; // Renglones
    });                                                               // Fin de destinos
    const sin = L.filter((a) => !a.destino);                          // Sin destino definido
    if (sin.length) h += `<div class="grupo-bloque"><h3>Por definir<small>${sin.length} artículo${sin.length === 1 ? "" : "s"}</small></h3>` + sin.map((a) => filaCheck(a, "", false, "Toca para elegir qué pasa con él")).join("") + `</div>`; // Pendientes de decidir
    return h;                                                         // Devuelve el HTML
  }                                                                   // Fin de htmlDespues

  function descargarCSVInventario() {                                 // Descarga los artículos filtrados para Excel
    const filas = [["articulo", "cantidad", "meta", "faltan", "categoria", "estado", "tarea", "proveedor", "fecha_compra", "presupuesto", "precio", "compro", "guarda", "llevar_hacienda", "lleva", "dia", "entregado", "despues", "despues_hecho", "notas", "adjuntos"]]; // Encabezado
    artFiltrados().forEach((a) => filas.push([a.nombre, a.cantidad, a.meta, a.meta ? faltanDe(a) : "", a.categoria, a.estado, (tareaDe(a.tarea_id) || {}).codigo, a.proveedor, a.fecha_compra, a.valor_estimado, a.valor_real, a.comprado_por, a.guarda, a.llevar ? "sí" : "", a.lleva, a.dia_llevar, a.entregado ? "sí" : "", a.destino, a.destino_hecho ? "sí" : "", a.notas, adjuntosDe(a).length || ""])); // Filas
    descargarArchivo("boda_inventario", filas);                       // Descarga
  }                                                                   // Fin de descargarCSVInventario

  async function marcarArticulo(id, cambios) {                        // Cambio rápido desde las casillas
    const a = artDe(id);                                              // Artículo
    if (!a) return;                                                   // Ya no existe
    const nuevo = { ...a, ...cambios };                               // Versión con el cambio
    try {                                                             // Intenta guardar
      await S.api.guardarArticulo(nuevo, a);                          // Guarda solo lo que cambió
      aviso("Guardado");                                              // Confirma
      await cargar();                                                 // Recarga
      revisarCierreTarea(nuevo);                                      // ¿Ya se puede cerrar la tarea?
    } catch (e) { aviso("No se pudo guardar: " + (e.message || e)); render(); } // Avisa y redibuja como estaba
  }                                                                   // Fin de marcarArticulo

  function revisarCierreTarea(a) {                                    // Ofrece cerrar la tarea cuando ya llegó todo
    if (!a || !a.tarea_id || !LISTO_ART.includes(a.estado)) return;   // Solo artículos recibidos y con tarea
    const t = tareaDe(a.tarea_id);                                    // Tarea relacionada
    if (!t || t.estado === "Terminado") return;                       // Ya está cerrada
    const l = activosArt(artsDe(t.id));                               // Sus artículos vigentes
    if (!l.length || !l.every((x) => LISTO_ART.includes(x.estado))) return; // Aún falta alguno
    if (window.confirm(`Ya están recibidos todos los artículos de ${t.codigo} · ${t.tarea}.\n\n¿Marcar la tarea como Terminada?`)) cambiarEstado(t.id, "Terminado"); // Pregunta y cierra
  }                                                                   // Fin de revisarCierreTarea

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
      `Estamos contando los días para el 30 de enero, y en esa cuenta ${varios ? "ustedes ocupan" : "tú ocupas"} un lugar muy especial. 💛\n\n` + // Lugar especial
      `Por eso ${varios ? "les" : "te"} dimos un poquito más de tiempo: hasta el *${C.LIMITE_CONFIRMAR_TEXTO}* ${varios ? "pueden confirmarnos su" : "puedes confirmarnos tu"} asistencia, desde la tarjeta _"¿Nos acompañas?"_ de ${varios ? "su" : "tu"} invitación.\n\n` + // Nueva fecha y dónde confirmar
      `🌸 ${varios ? "Su" : "Tu"} invitación:\n${enlace}\n\n` +      // Enlace
      `Con todo el amor,\nAna & Juan 🤍`;                              // Firma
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

  const VISTAS = { inicio: vistaInicio, tablero: vistaTablero, lista: vistaLista, cronograma: vistaCronograma, pagos: vistaPagos, inventario: vistaInventario, invitados: vistaInvitados, canciones: vistaCanciones }; // Mapa vista → función
  function render() {                                                 // Redibuja la vista activa
    const d = dias(C.FECHA_BODA);                                     // Días a la boda
    $("#dias-faltan").textContent = d > 0 ? d : (d === 0 ? "¡Hoy!" : "💍"); // Contador
    $("#filtros").hidden = !["tablero", "lista", "cronograma"].includes(S.vista); // Filtros solo en estas vistas
    $("#btn-nueva").hidden = ["invitados", "canciones"].includes(S.vista); // Sin "Nueva tarea" en invitados y canciones
    $("#btn-nueva").textContent = S.vista === "inventario" ? "＋ Nuevo artículo" : "＋ Nueva tarea"; // En inventario, crea artículos
    $("#btn-nueva").setAttribute("aria-label", $("#btn-nueva").textContent.slice(2)); // Nombre accesible
    $("#lista-categorias").innerHTML = [...new Set(S.tareas.map((t) => t.categoria).filter(Boolean))].sort().map((c) => `<option value="${esc(c)}">`).join(""); // Sugerencias de categoría
    $("#vista").innerHTML = VISTAS[S.vista]();                        // Dibuja la vista
    if (S.vista === "pagos") enlazarComprobantes($("#vista"));        // Enlaces a comprobantes de pago
    if ($("#modal").open && S.editando) { dibujarPagosTarea(); dibujarArticulosTarea(); } // Si hay una tarea abierta, refresca sus pagos y artículos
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
    dibujarArticulosTarea();                                          // Dibuja los artículos del inventario de la tarea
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

  // ---------- Artículos del inventario dentro de la tarea ----------
  function dibujarArticulosTarea() {                                  // Lista de artículos en el modal de la tarea
    const t = S.editando;                                             // Tarea abierta
    const l = t ? artsDe(t.id) : [];                                  // Sus artículos
    const act = activosArt(l), r = act.filter((a) => LISTO_ART.includes(a.estado)).length; // Vigentes y recibidos
    $("#btn-art-tarea").disabled = !t || !!S.art.error;               // Solo tareas guardadas y con la tabla creada
    $("#art-tarea-nota").textContent = !t ? "Guarda la tarea primero para poder agregar artículos." : S.art.error ? "Falta crear la tabla del inventario en Supabase." : ""; // Explica por qué no se puede
    $("#art-tarea-estado").textContent = act.length ? `${r} de ${act.length} recibidos` : ""; // Avance
    $("#art-tarea-lista").innerHTML = l.map((a) =>                    // Un renglón por artículo
      `<div class="pago-fila" data-art-tarea="${a.id}"><b>${esc(a.nombre)}</b>${a.cantidad > 1 || a.meta ? `<span>×${esc(cantTexto(a))}</span>` : ""}${chipArt(a.estado)}${chipMeta(a)}` + // Nombre, cantidad y estado
      `<span class="sub">${[a.valor_real ? fmtCOP(a.valor_real) : "", a.guarda ? "guarda " + a.guarda : ""].filter(Boolean).map(esc).join(" · ")}</span></div>` // Precio y quién guarda
    ).join("");                                                       // Une los renglones
  }                                                                   // Fin de dibujarArticulosTarea
  $("#btn-art-tarea").addEventListener("click", () => { if (S.editando) abrirArticulo(null, { tarea_id: S.editando.id, categoria: S.editando.grupo }); }); // Nuevo artículo ligado a la tarea
  $("#art-tarea-lista").addEventListener("click", (ev) => {           // Clic en un artículo de la tarea
    const f = ev.target.closest("[data-art-tarea]");                  // Renglón tocado
    if (f) abrirArticulo(artDe(f.dataset.artTarea));                  // Lo abre
  });                                                                 // Fin de clic

  // ---------- Ventana del artículo ----------
  const formArt = $("#form-articulo");                                // Formulario del artículo
  let artEditando = null;                                             // Artículo abierto (null = nuevo)
  let artPendientes = [];                                             // Fotos elegidas antes de guardar un artículo nuevo
  const opciones = (vacio, lista) => (vacio !== null ? `<option value="">${esc(vacio)}</option>` : "") + lista.map((o) => Array.isArray(o) ? `<option value="${esc(o[0])}">${esc(o[1])}</option>` : `<option>${esc(o)}</option>`).join(""); // Opciones de un selector

  function abrirArticulo(a, porDefecto) {                             // Abre la ventana para crear o editar un artículo
    artEditando = a || null;                                          // Guarda cuál se edita
    artPendientes = [];                                               // Sin fotos pendientes
    formArt.reset();                                                  // Limpia el formulario
    const el = formArt.elements;                                      // Atajo a los campos
    el.estado.innerHTML = opciones(null, C.ESTADOS_INVENTARIO);       // Estados
    el.categoria.innerHTML = opciones("Sin categoría", Object.values(C.GRUPOS)); // Categorías (los grupos)
    el.tarea_id.innerHTML = opciones("Sin tarea", S.tareas.slice().sort((x, y) => x.codigo.localeCompare(y.codigo)).map((t) => [t.id, `${t.codigo} · ${t.tarea}`])); // Tareas
    el.dia_llevar.innerHTML = opciones("Por definir", C.DIAS_LLEVAR); // Días para llevar
    el.destino.innerHTML = opciones("Por definir", C.DESTINOS);       // Destinos
    $("#lista-personas-inv").innerHTML = personasInv().map((p) => `<option value="${esc(p)}">`).join(""); // Sugerencias de personas
    const b = a || { cantidad: 1, estado: "Por comprar", comprado_por: S.usuario ? nombreDe(S.usuario.email) : "", ...(porDefecto || {}) }; // Valores por defecto
    CAMPOS_ART.forEach((k) => { const c = el[k]; if (!c) return; if (c.type === "checkbox") c.checked = !!b[k]; else c.value = b[k] ?? ""; }); // Llena cada campo
    ["valor_estimado", "valor_real"].forEach((k) => { el[k].value = conPuntos(b[k]); }); // Montos con puntos de miles
    $("#art-llevar-detalle").hidden = !b.llevar;                      // Detalles de la Hacienda solo si se lleva
    $("#art-titulo").textContent = a ? "Editar artículo" : "Nuevo artículo"; // Título
    const bEl = $("#btn-art-eliminar");                               // Botón eliminar
    bEl.hidden = !a; bEl.dataset.confirmar = ""; bEl.textContent = "Eliminar"; // Solo al editar
    $("#art-meta").textContent = a && a.actualizado_en ? `Última modificación: ${nombreDe(a.actualizado_por)} · ${new Date(a.actualizado_en).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}` : ""; // Última modificación
    dibujarAdjuntosArt();                                             // Fotos y facturas
    $("#modal-articulo").showModal();                                 // Muestra la ventana
    if (!a) el.nombre.focus();                                        // Cursor en el nombre para escribir rápido
  }                                                                   // Fin de abrirArticulo

  formArt.addEventListener("input", (ev) => {                         // Formato del dinero mientras se escribe
    if (ev.target.classList.contains("campo-dinero")) ev.target.value = conPuntos(aPesos(ev.target.value)); // Puntos de miles
  });                                                                 // Fin del formato
  formArt.addEventListener("change", (ev) => {                        // Cambios que ajustan otros campos
    const el = formArt.elements;                                      // Atajo
    if (ev.target.name === "llevar") $("#art-llevar-detalle").hidden = !ev.target.checked; // Muestra u oculta los detalles de la Hacienda
    if (ev.target.name === "estado" && ev.target.value !== "Por comprar" && !el.fecha_compra.value) el.fecha_compra.value = hoyISO(); // Al comprarlo, pone la fecha de hoy
    if (ev.target.name === "entregado" && ev.target.checked) el.estado.value = "En el lugar"; // Entregado = ya está en el lugar
  });                                                                 // Fin de cambios

  async function dibujarAdjuntosArt() {                               // Miniaturas del artículo
    const a = artEditando;                                            // Artículo abierto
    const lista = adjuntosDe(a);                                      // Fotos ya subidas
    const input = $("#art-adjuntos-input");                           // Selector de archivos
    input.disabled = DEMO;                                            // En demo no hay almacenamiento
    $("#art-adjuntos-boton").classList.toggle("deshabilitado", input.disabled); // Aspecto inactivo
    $("#art-adjuntos-nota").textContent = DEMO ? "Las fotos solo funcionan en la página publicada." : artPendientes.length ? "Se subirán al guardar." : ""; // Nota
    $("#art-adjuntos-estado").textContent = lista.length + artPendientes.length ? String(lista.length + artPendientes.length) : ""; // Cantidad
    const cont = $("#art-adjuntos-lista");                            // Contenedor
    const ficha = (cuerpo, quitar) => `<div class="adjunto">${cuerpo}<button type="button" class="adjunto-quitar" ${quitar} aria-label="Quitar archivo">✕</button></div>`; // Ficha con botón quitar
    cont.innerHTML = lista.map((x) => ficha(`<a data-abrir="${esc(x.ruta)}" href="#" title="${esc(x.nombre)}">${/^image\//.test(x.tipo || "") ? `<img alt="${esc(x.nombre)}" data-foto="${esc(x.ruta)}">` : `<span class="adjunto-doc">📄<small>${esc(x.nombre)}</small></span>`}</a>`, `data-quitar-adj="${esc(x.ruta)}"`)).join("") + // Subidas
      artPendientes.map((f, i) => ficha(/^image\//.test(f.type) ? `<img alt="${esc(f.name)}" src="${URL.createObjectURL(f)}">` : `<span class="adjunto-doc">📄<small>${esc(f.name)}</small></span>`, `data-quitar-pend="${i}"`)).join(""); // Pendientes
    const faltan = lista.map((x) => x.ruta).filter((r) => !urlsAdjuntos[r]); // Enlaces que faltan
    try { Object.assign(urlsAdjuntos, await S.api.urls(faltan)); } catch (e) { /* sin miniatura */ } // Los pide
    cont.querySelectorAll("[data-foto]").forEach((img) => { const u = urlsAdjuntos[img.dataset.foto]; if (u) img.src = u; }); // Miniaturas
    cont.querySelectorAll("[data-abrir]").forEach((x) => { const u = urlsAdjuntos[x.dataset.abrir]; if (u) { x.href = u; x.target = "_blank"; x.rel = "noopener"; } }); // Ver en grande
  }                                                                   // Fin de dibujarAdjuntosArt

  async function subirArticulo(a, archivos) {                         // Sube fotos a un artículo ya guardado
    let listaNueva = adjuntosDe(a);                                   // Lista actual
    for (let i = 0; i < archivos.length; i++) {                       // Una por una
      $("#art-adjuntos-nota").textContent = `Subiendo ${i + 1} de ${archivos.length}…`; // Progreso
      try {                                                           // Intenta subir
        const archivo = await comprimir(archivos[i]);                 // Comprime si es foto
        if (archivo.size > LIMITE_MB * 1024 * 1024) throw new Error(`"${archivo.name}" pesa más de ${LIMITE_MB} MB`); // Demasiado grande
        listaNueva = await S.api.adjuntarArticulo(a, archivo);        // Sube y guarda la lista
        a.adjuntos = listaNueva;                                      // La refleja en el artículo
      } catch (e) { aviso("No se pudo subir: " + (e.message || e)); } // Avisa si falla
    }                                                                 // Fin del ciclo
    return listaNueva;                                                // Devuelve la lista final
  }                                                                   // Fin de subirArticulo

  $("#art-adjuntos-input").addEventListener("change", async (ev) => { // Al elegir o tomar fotos
    const archivos = [...ev.target.files];                            // Archivos elegidos
    ev.target.value = "";                                             // Permite elegir el mismo otra vez
    if (!archivos.length) return;                                     // Nada que hacer
    if (!artEditando) { artPendientes.push(...archivos); return dibujarAdjuntosArt(); } // Artículo nuevo: se suben al guardar
    await subirArticulo(artEditando, archivos);                       // Sube de una vez
    const x = artDe(artEditando.id); if (x) x.adjuntos = artEditando.adjuntos; // Actualiza la lista general
    dibujarAdjuntosArt();                                             // Redibuja
    aviso(archivos.length > 1 ? "Archivos agregados" : "Archivo agregado"); // Confirma
  });                                                                 // Fin de elegir archivos

  $("#art-adjuntos-lista").addEventListener("click", async (ev) => {  // Clics en las miniaturas
    const abrir = ev.target.closest("[data-abrir]");                  // ¿Tocó una miniatura?
    if (abrir && abrir.getAttribute("href") === "#") { ev.preventDefault(); aviso("Cargando el archivo, intenta de nuevo en un momento"); return; } // Aún no listo
    const p = ev.target.closest("[data-quitar-pend]");                // ¿Quitar una pendiente?
    if (p) { artPendientes.splice(Number(p.dataset.quitarPend), 1); return dibujarAdjuntosArt(); } // La quita sin preguntar (no se ha subido)
    const b = ev.target.closest("[data-quitar-adj]");                 // ¿Quitar una subida?
    if (!b) return;                                                   // Nada más
    if (!b.dataset.confirmar) { b.dataset.confirmar = "1"; b.textContent = "¿Quitar?"; b.classList.add("confirmar"); return; } // Primer toque: confirma
    try {                                                             // Segundo toque: quita
      artEditando.adjuntos = await S.api.quitarAdjuntoArticulo(artEditando, b.dataset.quitarAdj); // Quita en la base
      const x = artDe(artEditando.id); if (x) x.adjuntos = artEditando.adjuntos; // Actualiza la lista general
      dibujarAdjuntosArt();                                           // Redibuja
      aviso("Archivo quitado");                                       // Confirma
    } catch (e) { aviso("No se pudo quitar: " + (e.message || e)); }  // Avisa si falla
  });                                                                 // Fin de clics en miniaturas

  formArt.addEventListener("submit", async (ev) => {                  // Guardar el artículo
    ev.preventDefault();                                              // Evita el cierre automático
    const boton = formArt.querySelector("[type=submit]");             // Botón guardar
    if (boton.disabled) return;                                       // Evita doble envío
    const el = formArt.elements;                                      // Atajo
    const a = { ...(artEditando || {}) };                             // Parte del original (o vacío)
    CAMPOS_ART.forEach((k) => { const c = el[k]; if (!c) return; a[k] = c.type === "checkbox" ? c.checked : vacioANulo(c.value.trim()); }); // Lee cada campo
    a.cantidad = Math.max(0, parseInt(el.cantidad.value, 10) || 0);   // Cantidad entera (puede ser 0 si aún no tenemos ninguna)
    a.meta = parseInt(el.meta.value, 10) > 0 ? parseInt(el.meta.value, 10) : null; // Meta entera (vacía = sin meta)
    a.valor_estimado = aPesos(el.valor_estimado.value);               // Presupuesto en pesos
    a.valor_real = aPesos(el.valor_real.value);                       // Precio en pesos
    a.tarea_id = el.tarea_id.value ? Number(el.tarea_id.value) : null; // Tarea (número o vacío)
    if (!a.nombre) return aviso("Escribe qué artículo es");           // Validación
    boton.disabled = true;                                            // Bloquea el botón
    try {                                                             // Intenta guardar
      const guardado = await S.api.guardarArticulo(a, artEditando);   // Guarda solo lo que cambió
      if (!artEditando && artPendientes.length && guardado && guardado.id) await subirArticulo(guardado, artPendientes); // Sube las fotos del artículo nuevo
      $("#modal-articulo").close();                                   // Cierra la ventana
      aviso(artEditando ? "Artículo actualizado" : `"${a.nombre}" agregado al inventario`); // Confirma
      await cargar();                                                 // Recarga
      revisarCierreTarea(a);                                          // ¿Ya se puede cerrar la tarea?
    } catch (e) {                                                     // Si falla
      aviso("No se pudo guardar: " + (e.message || e));               // Avisa
    } finally {                                                       // Siempre
      boton.disabled = false;                                         // Libera el botón
    }                                                                 // Fin del try
  });                                                                 // Fin de guardar
  $("#btn-art-eliminar").addEventListener("click", async (ev) => {    // Eliminar artículo (dos toques)
    const b = ev.currentTarget;                                       // Botón
    if (!b.dataset.confirmar) { b.dataset.confirmar = "1"; b.textContent = "¿Seguro? Toca de nuevo"; return; } // Primer toque
    try {                                                             // Segundo toque
      await S.api.eliminarArticulo(artEditando);                      // Elimina en la base
      $("#modal-articulo").close();                                   // Cierra
      aviso("Artículo eliminado");                                    // Confirma
      await cargar();                                                 // Recarga
    } catch (e) { aviso("No se pudo eliminar: " + (e.message || e)); } // Avisa si falla
  });                                                                 // Fin de eliminar
  document.querySelectorAll("[data-cerrar-art]").forEach((b) => b.addEventListener("click", () => $("#modal-articulo").close())); // Botones de cerrar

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
    if (ev.target.closest("#btn-csv-inventario")) return descargarCSVInventario(); // Descargar inventario
    const modo = ev.target.closest("[data-modo-inv]");               // Selector de modo del inventario
    if (modo) { S.fart.modo = modo.dataset.modoInv; return render(); } // Cambia de modo
    if (ev.target.closest("[data-filtrar-meta]")) { Object.assign(S.fart, { modo: "articulos", meta: "incompletos" }); return render(); } // Ver los que les falta cantidad
    if (ev.target.closest("#fa-limpiar")) { Object.assign(S.fart, { texto: "", estado: "", categoria: "", persona: "", meta: "" }); return render(); } // Limpia filtros del inventario
    if (ev.target.closest("[data-ir-presupuesto-inv]")) { ev.preventDefault(); S.fart.modo = "presupuesto"; return irA("inventario"); } // Desde Pagos al presupuesto del inventario
    const fc = ev.target.closest("[data-filtrar-cat]");              // Fila de categoría en el presupuesto
    if (fc) { Object.assign(S.fart, { modo: "articulos", categoria: fc.dataset.filtrarCat === "Sin categoría" ? "" : fc.dataset.filtrarCat }); return render(); } // Ve sus artículos
    if (ev.target.closest(".art-check input")) return;                // Las casillas se manejan en "change"
    const ar = ev.target.closest("[data-art]");                       // Artículo del inventario
    if (ar) return abrirArticulo(artDe(ar.dataset.art));              // Lo abre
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
    if (["fa-estado", "fa-categoria", "fa-persona", "fa-meta"].includes(ev.target.id)) { S.fart[ev.target.id.slice(3)] = ev.target.value; $("#art-contenido").innerHTML = htmlInventario(); } // Filtros del inventario
    if (ev.target.dataset.entregar) marcarArticulo(ev.target.dataset.entregar, ev.target.checked ? { entregado: true, estado: "En el lugar" } : { entregado: false }); // Casilla "entregado en la Hacienda"
    if (ev.target.dataset.destinoHecho) marcarArticulo(ev.target.dataset.destinoHecho, { destino_hecho: ev.target.checked }); // Casilla "ya se hizo"
    if (ev.target.dataset.enviado) {                                  // Casilla "enviado"
      const casilla = ev.target, codigo = casilla.dataset.enviado;   // Casilla y grupo
      casilla.disabled = true;                                        // Evita doble clic
      S.api.marcarEnviado(codigo, casilla.checked)                    // Guarda en la base
        .then(() => { aviso(casilla.checked ? "Marcado como enviado" : "Desmarcado"); return cargar(); }) // Confirma y recarga
        .catch((e) => { casilla.checked = !casilla.checked; casilla.disabled = false; aviso("No se pudo guardar: " + (e.message || e)); }); // Revierte si falla
    }                                                                 // Fin de la casilla
  });                                                                 // Fin de cambios
  vista.addEventListener("input", (ev) => {                           // Escritura en la vista
    if (ev.target.id === "fa-texto") { S.fart.texto = ev.target.value; $("#art-contenido").innerHTML = htmlInventario(); return; } // Búsqueda del inventario (no pierde el cursor)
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
  $("#btn-nueva").addEventListener("click", () => (S.vista === "inventario" ? abrirArticulo(null) : abrirModal(null))); // Botón de nueva tarea (o nuevo artículo)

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
    S.api.escucharInventario(programarRecarga);                       // Y los del inventario (canal aparte)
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
