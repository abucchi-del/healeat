// Dietas que maneja la app. El orden de este arreglo es el orden en pantalla.
// `clave` es la columna en la base de datos.
export const DIETAS = [
  { clave: 'celiaco',     nombre: 'Celíaco',     icono: 'mdi-barley-off' },
  { clave: 'vegano',      nombre: 'Vegano',      icono: 'mdi-leaf' },
  { clave: 'vegetariano', nombre: 'Vegetariano', icono: 'mdi-carrot' },
  { clave: 'keto',        nombre: 'Keto',        icono: 'mdi-lightning-bolt' },
  { clave: 'sin_lactosa', nombre: 'Sin lactosa', icono: 'mdi-cup-off-outline' },
  { clave: 'sin_azucar',  nombre: 'Sin azúcar',  icono: 'mdi-candy-off-outline' },
  { clave: 'kosher',      nombre: 'Kosher',      icono: 'mdi-star-david' },
  { clave: 'halal',       nombre: 'Halal',       icono: 'mdi-star-crescent' },
  { clave: 'organico',    nombre: 'Orgánico',    icono: 'mdi-sprout' },
];

export const NIVELES = [
  { clave: 'todos',    nombre: 'Todos' },
  { clave: '100',      nombre: '100%' },
  { clave: 'opciones', nombre: 'Con opciones' },
];

// Escapa texto para meterlo en HTML armado con template strings.
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
