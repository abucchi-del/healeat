# HealEat

App para encontrar locales aptos para celíacos y otras dietas en CABA: mapa, lista,
ficha de cada local y un panel de admin para cargar y corregir datos.

Corre en **Cloudflare Workers** con una base **D1**. No tiene paso de compilación:
lo que está en `public/` es exactamente lo que se publica.

## Cómo está armado

```
public/              Lo que ve la gente (se publica tal cual)
  index.html         App pública: mapa, lista y ficha
  app.js             Lógica de la app pública
  estilos.css        Estilos de la app pública
  dietas.js          Lista de dietas, íconos y orden (compartido con el admin)
  admin.html/.js/.css  Panel de admin en /admin
src/worker.js        API: /api/locales, /api/reportes y /api/admin/*
migrations/          Cambios a la base, en orden. Se aplican solos al publicar
  0001_esquema.sql   Tablas
  0002_carga_inicial.sql  Los 430 locales del CSV
scripts/
  cambios.py         Genera una migración para agregar, cambiar u ocultar locales
  csv_a_sql.py       Convierte el CSV de locales en la carga inicial
datos/locales.csv    Foto de los datos al momento de la carga inicial
```

Desde que la app está publicada, **la base D1 es la fuente de verdad**. Lo que cambies
en el admin queda en la base y no vuelve al CSV.

## Las tres formas de cambiar datos

| Forma | Para qué |
|---|---|
| **Panel de admin** (`/admin`) | Corregir un local puntual, ocultarlo, moverle el pin en el mapa, leer los reportes, ocultar reseñas. Con la API key de Google configurada, el botón *Autocompletar desde Google* trae dirección, barrio, teléfono, web, horario y ubicación. |
| **Pedírselo a Claude** | "Agregá tal local", "actualizá los horarios de estos cinco". Claude busca los datos, genera una migración con `scripts/cambios.py`, la sube a GitHub y Cloudflare la aplica sola. |
| **A mano con el script** | `python3 scripts/cambios.py cambios.json "descripcion"` y subir el archivo que crea. El formato está explicado al principio del script. |

## Primer despliegue (una sola vez)

1. **Crear la base.** En el panel de Cloudflare: *Storage & Databases → D1 → Create* con el
   nombre `healeat`. Copiá el *Database ID* y reemplazalo en `wrangler.jsonc`
   (o pasáselo a Claude y lo hace él).
2. **Conectar el repositorio.** *Workers & Pages → Create → Import a repository* → elegí `healeat`.
   En la configuración del build:
   - **Build command:** vacío
   - **Deploy command:** `npx wrangler d1 migrations apply healeat --remote && npx wrangler deploy`

   Si el primer despliegue falla con un error de permisos sobre D1, en
   *Settings → Builds → API token* agregale el permiso **D1: Edit** al token.
3. **Cargar los secretos.** En el Worker: *Settings → Variables and Secrets → Add*, tipo *Secret*:

   | Nombre | Valor |
   |---|---|
   | `ADMIN_EMAIL` | El email con el que vas a entrar al admin |
   | `ADMIN_PASSWORD` | Una contraseña larga y nueva |
   | `SESSION_SECRET` | Un texto largo al azar (por ejemplo, 40 letras y números) |
   | `GOOGLE_MAPS_API_KEY` | Opcional. Habilita *Autocompletar desde Google*. Necesita la *Places API (New)* activada en Google Cloud |

4. Listo: cada vez que se sube algo a la rama `main`, Cloudflare aplica las migraciones
   nuevas y publica. La app queda en `https://healeat.<tu-subdominio>.workers.dev`.

## Probar en la compu

```bash
npm install
cp .dev.vars.example .dev.vars    # y completá los valores
npm run db:local                  # crea la base local con los 430 locales
npm run dev                       # abre http://localhost:8787
```

## Notas técnicas

- **Mapa:** MapLibre GL con mosaicos de OpenFreeMap (gratis, sin API key).
- **Íconos:** Material Design Icons. Las dietas y sus íconos se cambian en `public/dietas.js`.
- **Sesión del admin:** cookie firmada con `SESSION_SECRET`, dura 7 días.
  Cambiar `SESSION_SECRET` cierra todas las sesiones abiertas.
- **Niveles de dieta:** cada dieta guarda `100` (cocina dedicada), `opciones` o nada.
- **Verificación:** `autodeclarado` muestra *Declarado por el local*; `verificado`
  muestra *Verificado por HealEat*.

## Alertas

Cada local puede tener `alerta_tipo` (`cierre` = puede estar cerrado, `dato` = otra advertencia) y `alerta` (el texto). Se ven en la lista y en la ficha. Se editan desde el admin o con `scripts/cambios.py` (`""` las saca).
