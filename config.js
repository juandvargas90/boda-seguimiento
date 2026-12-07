// Configuración de la página de seguimiento de la boda
window.CONFIG = {                                         // Objeto global que lee app.js
  SUPABASE_URL: "https://wkalizgckbteomcjfuax.supabase.co", // URL del proyecto Supabase (vacío = modo demostración)
  SUPABASE_ANON_KEY: "sb_publishable_aZmypCgSMmGJwQRqaCyjaQ_WdjmjkOd", // Llave pública (publishable) de Supabase; es pública por diseño
  FECHA_BODA: "2027-01-30",                               // Fecha de la boda (AAAA-MM-DD) para la cuenta regresiva
  DIAS_ALERTA: 15,                                        // Días de anticipación para marcar una tarea como "Próxima"
  INVITACION_URL: "https://juandvargas90.github.io/ana-y-juan-invitacion/", // Dirección de la invitación (se le agrega ?i=código)
  LIMITE_CONFIRMAR: "2026-12-11",                         // Último día para confirmar asistencia (lo valida también la base)
  LIMITE_CONFIRMAR_TEXTO: "viernes 11 de diciembre",       // La misma fecha escrita para los mensajes y la página
  PAGADORES: ["Juan", "Ana", "Ambos", "Familia de Juan", "Familia de Ana"], // Quién puede pagar (además, "Otra persona" con nombre libre)
  MEDIOS: ["Transferencia", "Efectivo", "Tarjeta", "Otro"],       // Medios de pago
  ESTADOS: ["No iniciado", "En proceso", "Terminado"],         // Estados posibles, en el orden del tablero
  GRUPOS: {                                               // Grupos de tareas: la letra es el prefijo del código
    A: "Vestuario y arreglo – Ana",                       // Grupo A
    B: "Vestuario y arreglo – Juan",                      // Grupo B
    C: "Ceremonia religiosa y trámites",                  // Grupo C
    D: "Lugar y organización",                            // Grupo D
    E: "Fotografía, video y entretenimiento",             // Grupo E
    F: "Recepción y ambientación",                        // Grupo F
    G: "Invitados y comunicación",                        // Grupo G
    H: "Logística del día",                               // Grupo H
    I: "Presupuesto y cierre",                            // Grupo I
    J: "Luna de miel"                                     // Grupo J
  }                                                       // Fin de grupos
};                                                        // Fin de la configuración
