# Entregables

Herramienta personal y local para mapear el trabajo pendiente como un árbol de
entregables: qué es crítico, qué falta definir y cuánto esfuerzo hay confirmado.

Es un servidor mínimo en Node y una página HTML con JavaScript. No tiene
dependencias, no tiene paso de build y no hace ninguna petición a internet.

## Cómo correrlo

Necesita Node 22 o superior.

```sh
pnpm start        # http://localhost:4310
pnpm test         # pruebas de la lógica y del servidor
pnpm dev          # igual que start, reiniciando al cambiar el servidor
```

Los datos se guardan solos en `datos/entregables.json`, que git ignora. Sin ese
archivo la herramienta empieza vacía. Para probarla con datos inventados:

```sh
mkdir -p datos && cp ejemplo/entregables.ejemplo.json datos/entregables.json
```

Variables de entorno opcionales: `PUERTO` (por defecto 4310) y
`ENTREGABLES_DATOS` (ruta de otro archivo de datos).

En WSL2 se abre desde el navegador de Windows en `http://localhost:4310`. El
servidor escucha solo en `127.0.0.1`: no es alcanzable desde la red, tampoco por
la IP de la máquina virtual de WSL.

## Vistas

- **Gestión**: tabla-árbol editable. Crear raíz e hijos, renombrar, mover entre
  hermanos, cambiar de padre, eliminar, y el detalle del entregable seleccionado
  (nota, dependencias, padre).
- **Mapa**: el mismo árbol dibujado, con las dependencias como flechas. Es de
  solo lectura; un doble clic lleva al entregable en Gestión.

Las dos comparten el resumen general, los filtros (todos, criticidad Alta, por
definir) y la exportación a Markdown.

## Modelo de datos

Un documento con una lista plana; el árbol sale del campo `padre`.

```json
{
  "version": 1,
  "revision": 12,
  "entregables": [
    {
      "id": "web",
      "padre": null,
      "nombre": "Renovación del sitio web",
      "criticidad": "alta",
      "urgencia": "media",
      "dias": 30,
      "desgloseIncompleto": true,
      "hecho": false,
      "nota": "",
      "dependeDe": []
    }
  ]
}
```

| Campo | Valores | Significado |
|---|---|---|
| `id` | texto único | Identificador. |
| `padre` | id o `null` | `null` es una raíz. |
| `nombre` | texto | |
| `criticidad` | `alta`, `media`, `baja` o `null` | La propia. `null` hereda la del padre. |
| `urgencia` | `alta`, `media`, `baja` o `null` | No se hereda. |
| `dias` | número ≥ 0 o `null` | En una hoja, el estimado en días de esfuerzo. En un entregable con hijos, un objetivo que no se suma. |
| `desgloseIncompleto` | booleano | A la rama todavía le faltan hojas por identificar. Solo cuenta si tiene hijos. |
| `hecho` | booleano | Marcado como hecho. En una rama cubre todo lo que cuelga de ella. |
| `nota` | texto | |
| `dependeDe` | lista de ids | Lo que tiene que estar hecho antes. |

El orden entre hermanos es el orden en la lista. `revision` sube en cada
guardado y sirve para no pisar cambios hechos desde otra pestaña. Al escribir el
archivo a mano se pueden omitir los campos opcionales; solo `id` es obligatorio.

Nada de lo calculado se guarda: criticidad efectiva, sumas y bloqueos se derivan
al cargar.

Si el archivo no es JSON válido o no cumple el modelo, la página avisa, no deja
editar y el archivo no se toca.

## Reglas y dónde cambiarlas

| Regla | Archivo |
|---|---|
| Niveles y definiciones de criticidad y urgencia | `lib/reglas.js` |
| Herencia de la criticidad: la efectiva es la más alta entre la propia y la heredada | `lib/reglas.js`, función `criticidadEfectiva` |
| Cuándo un entregable cuenta como hecho | `lib/reglas.js`, función `motivoHecho` |
| Qué entra en la suma de una rama y en el resumen; cuándo algo está bloqueado | `lib/sumas.js`, función `derivar` |
| Qué dependencias son válidas; validación del archivo | `lib/arbol.js` |
| Qué muestra cada filtro | `lib/filtros.js` |
| Formato de la exportación | `lib/markdown.js` |

Las reglas en vigor:

- Solo las hojas se estiman. Una hoja sin estimado es "no definida": no suma,
  solo se cuenta.
- Cada rama muestra la suma de sus hojas pendientes, por ejemplo
  `34 d confirmados + 3 hojas no definidas`.
- Lo hecho sale de las sumas. Una rama queda hecha si se marca o si todos sus
  hijos lo están y su desglose no está incompleto.
- Una dependencia bloquea mientras no esté hecha, y el bloqueo de una rama
  alcanza a lo que cuelga de ella. No se admiten dependencias con un ancestro o
  un descendiente, ni bloqueos circulares.

## Estructura

```
server.js      punto de entrada
servidor/      HTTP y archivo de datos (app.js, almacen.js)
lib/           lógica pura, compartida por el servidor, las pruebas y la página
public/        la página: app.js (estado y guardado), vista-gestion.js, vista-mapa.js
test/          pruebas con el runner de Node
ejemplo/       datos inventados para probar
datos/         tus datos (ignorada por git)
```
