// Dietas que maneja la app. El orden de este arreglo es el orden en pantalla.
// `clave` es la columna en la base de datos; `apto` completa el sello "100% …".
export const DIETAS = [
  { clave: 'celiaco',     nombre: 'Celíaco',     icono: 'mdi-barley-off', apto: 'sin gluten' },
  { clave: 'vegano',      nombre: 'Vegano',      icono: 'mdi-leaf', apto: 'vegano' },
  { clave: 'vegetariano', nombre: 'Vegetariano', icono: 'mdi-carrot', apto: 'vegetariano' },
  { clave: 'keto',        nombre: 'Keto',        icono: 'mdi-lightning-bolt', apto: 'keto' },
  { clave: 'sin_lactosa', nombre: 'Sin lactosa', icono: 'mdi-cup-off-outline', apto: 'sin lactosa' },
  { clave: 'sin_azucar',  nombre: 'Sin azúcar',  icono: 'mdi-candy-off-outline', apto: 'sin azúcar' },
  { clave: 'kosher',      nombre: 'Kosher',      icono: 'mdi-star-david', apto: 'kosher' },
  { clave: 'halal',       nombre: 'Halal',       icono: 'mdi-star-crescent', apto: 'halal' },
  { clave: 'organico',    nombre: 'Orgánico',    icono: 'mdi-sprout', apto: 'orgánico' },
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
