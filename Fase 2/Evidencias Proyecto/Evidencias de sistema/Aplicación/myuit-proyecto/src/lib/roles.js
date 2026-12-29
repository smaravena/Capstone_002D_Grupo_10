// Roles tal como se guardan en la columna usuario.rol_usu.
// Ajusta estos valores para que coincidan EXACTAMENTE (mayúsculas/espacios
// incluidos) con los datos reales de tu tabla `usuario`.
export const ROLES = {
  JEFA_TALLER: 'Jefa de taller', // acceso a todos los módulos
  CORTADORA: 'Cortadora', // permisos aún sin definir
  OPERARIA: 'Operaria', // permisos aún sin definir
  TRABAJADOR: 'Trabajador', // rol operativo equivalente a Cortadora y Operaria
}

// Roles que pueden entrar al módulo de pedidos.
// Los roles operativos solo trabajan desde "Mis trabajos".
export const ROLES_MODULO_PEDIDOS = [ROLES.JEFA_TALLER]

// Roles que pueden entrar al módulo de usuarios.
// Los roles operativos no tienen acceso a usuarios registrados.
export const ROLES_MODULO_USUARIOS = [ROLES.JEFA_TALLER]

// Roles que pueden entrar al módulo de clientes.
// Los roles operativos no tienen acceso a clientes.
export const ROLES_MODULO_CLIENTES = [ROLES.JEFA_TALLER]

// Roles que pueden entrar al módulo de precios (lista de precios fija de
// prendas escolares que se muestra en el landing público).
export const ROLES_MODULO_PRECIOS = [ROLES.JEFA_TALLER]

// Roles que pueden entrar a "Fichas" (tareas de corte/armado).
// Los roles operativos solo ven las suyas; Jefa de taller ve además todas
// las fichas y trabajos hechos del taller (ver FichasTrabajo.jsx).
export const ROLES_MODULO_MIS_TRABAJOS = [
  ROLES.CORTADORA,
  ROLES.OPERARIA,
  ROLES.TRABAJADOR,
  ROLES.JEFA_TALLER,
]

// Roles que ven el botón flotante de reporte semanal con IA.
// Debe coincidir con ROL_PERMITIDO en supabase/functions/reporte-semanal y
// con la policy RLS de la tabla reporte_semanal.
export const ROLES_REPORTE_IA = [ROLES.JEFA_TALLER]

// Roles que pueden entrar al dashboard de KPIs del negocio.
export const ROLES_MODULO_DASHBOARD = [ROLES.JEFA_TALLER]

// Ruta a la que se redirige a cada rol justo después de iniciar sesión.
export function getHomeRoute(role) {
  if (role === ROLES.JEFA_TALLER) return '/pedidos'
  if (ROLES_MODULO_DASHBOARD.includes(role)) return '/dashboard'
  if (ROLES_MODULO_MIS_TRABAJOS.includes(role)) return '/fichas'
  if (ROLES_MODULO_PEDIDOS.includes(role)) return '/pedidos'
  return '/'
}
