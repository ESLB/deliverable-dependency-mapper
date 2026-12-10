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
  hermanos, cambiar de padre, eliminar, despriorizar (el botón ⊘ de la fila), y
  el detalle del entregable seleccionado (fecha tentativa, personas, nota,
  dependencias, lo que falta para terminarlo, padre).
- **Mapa**: el mismo árbol dibujado, con las dependencias como flechas. Es de
  solo lectura; un doble clic lleva al entregable en Gestión.

Las dos comparten el resumen general, la exportación a Markdown y lo que
decide qué se ve, que se suma entre sí:

- **Filtros**: todos, criticidad Alta, por definir y para empezar. «Para
  empezar» deja las hojas pendientes que no esperan a nada; en Gestión las
  muestra como una lista, de más a menos urgentes.
- **Búsqueda** por nombre, sin distinguir mayúsculas ni tildes.
- **Persona**: solo lo asignado a una persona.
- **Solo pendientes**: oculta lo hecho y lo despriorizado.

El botón **Personas** abre la lista de personas: agregarlas, cambiarles el
nombre, eliminarlas y ver cuánto tiene asignado cada una.

La **nota** de un entregable se escribe en un diálogo aparte, con sitio para
una nota larga y, al lado, cómo queda. Admite un formato mínimo:

- `**texto**` es negrita (Ctrl+B o el botón Negrita);
- una línea que empieza por `- ` es una viñeta; Intro abre la siguiente, Tab la
  mete un nivel y Mayús+Tab la saca;
- una línea en blanco separa párrafos.

## Modelo de datos

Un documento con una lista plana; el árbol sale del campo `padre`.

```json
{
  "version": 1,
  "revision": 12,
  "personas": [{ "id": "ana", "nombre": "Ana" }],
  "entregables": [
    {
      "id": "web",
      "padre": null,
      "nombre": "Renovación del sitio web",
      "criticidad": "alta",
      "urgencia": "media",
      "dias": 30,
      "fechaTentativa": "2027-03-31T18:00",
      "desgloseIncompleto": true,
      "hecho": false,
      "despriorizado": false,
      "nota": "",
      "dependeDe": [],
      "asignados": ["ana"]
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
| `fechaTentativa` | `"AAAA-MM-DDTHH:00"` o `null` | Fecha tentativa de finalización, en hora local. La hora solo puede ser `09`, `14` o `18`. |
| `desgloseIncompleto` | booleano | A la rama todavía le faltan hojas por identificar. Solo cuenta si tiene hijos. |
| `hecho` | booleano | Marcado como hecho. En una rama cubre todo lo que cuelga de ella. |
| `despriorizado` | booleano | Ya no se tiene que hacer. Sigue en su sitio, pero no cuenta. En una rama cubre todo lo que cuelga de ella. |
| `nota` | texto | Ayuda memoria, con negrita (`**así**`) y viñetas (líneas que empiezan por `- `). |
| `dependeDe` | lista de ids | Lo que tiene que estar hecho antes. |
| `asignados` | lista de ids de personas | Quién se encarga. Vale en hojas y en ramas. |

Cada persona de `personas` tiene un `id` único y un `nombre`. Los entregables
la nombran por su id: por eso cambiarle el nombre lo cambia en todas partes.

El orden entre hermanos es el orden en la lista. `revision` sube en cada
guardado y sirve para no pisar cambios hechos desde otra pestaña. Al escribir el
archivo a mano se pueden omitir los campos opcionales, también la lista de
personas; en un entregable solo `id` es obligatorio.

Nada de lo calculado se guarda: criticidad efectiva, situación (hecho,
despriorizado o pendiente), sumas, bloqueos, personas involucradas y caminos se
derivan al cargar.

Si el archivo no es JSON válido o no cumple el modelo, la página avisa, no deja
editar y el archivo no se toca.

## Reglas y dónde cambiarlas

| Regla | Archivo |
|---|---|
| Niveles y definiciones de criticidad y urgencia | `lib/reglas.js` |
| Herencia de la criticidad: la efectiva es la más alta entre la propia y la heredada | `lib/reglas.js`, función `criticidadEfectiva` |
| Cuándo un entregable está hecho, despriorizado o pendiente | `lib/reglas.js`, función `situacionDe` |
| Horas que se pueden elegir en la fecha tentativa y cómo se escribe | `lib/fechas.js` |
| Formato de las notas y ayudas para escribirlas | `lib/notas.js` |
| Qué entra en la suma de una rama y en el resumen; cuándo algo está bloqueado | `lib/sumas.js`, función `derivar` |
| Qué dependencias son válidas; validación del archivo | `lib/arbol.js` |
| Qué muestra cada filtro y cómo busca la búsqueda | `lib/filtros.js` |
| Orden de la lista «Para empezar» | `lib/filtros.js`, función `ordenarParaEmpezar` |
| Qué hace falta para terminar un entregable y cuál es su cadena más larga | `lib/camino.js`, función `caminoHasta` |
| Nombres de persona válidos; qué pasa al renombrar o eliminar; qué cuenta como carga de una persona | `lib/personas.js` |
| Qué personas muestra cada entregable | `lib/sumas.js`, función `derivar` |
| Formato de la exportación | `lib/markdown.js` |

Las reglas en vigor:

- Solo las hojas se estiman. Una hoja sin estimado es "no definida": no suma,
  solo se cuenta.
- Cada rama muestra la suma de sus hojas pendientes, por ejemplo
  `34 d confirmados + 3 hojas no definidas`.
- Lo hecho sale de las sumas. Una rama queda hecha si se marca o si todos sus
  hijos lo están y su desglose no está incompleto.
- Lo despriorizado ya no se tiene que hacer: sigue en su sitio en el árbol,
  pero no suma días, no cuenta como hoja no definida ni como hecho, y no
  bloquea a lo que dependía de él. Despriorizar una rama cubre todo lo que
  cuelga de ella. Manda sobre «hecho»: algo marcado de las dos formas cuenta
  como despriorizado. Los días de lo despriorizado se muestran aparte.
- Los hijos despriorizados no cuentan para su rama: queda hecha cuando lo están
  los demás, y despriorizada cuando lo están todos.
- La fecha tentativa no cambia ninguna cuenta ni ningún orden. Se resalta
  cuando ya pasó y el entregable sigue pendiente.
- Una dependencia bloquea mientras siga pendiente, y el bloqueo de una rama
  alcanza a lo que cuelga de ella. No se admiten dependencias con un ancestro o
  un descendiente, ni bloqueos circulares.
- «Para empezar» ordena por urgencia, luego por criticidad efectiva y luego por
  el orden del árbol. La urgencia no se hereda: una hoja sin urgencia va después
  de las que tienen alguna.
- Para terminar un entregable hacen falta sus hojas pendientes y todo lo que
  ellas y sus ancestros esperan. El detalle muestra dos cifras: **todo lo
  necesario**, la suma de ese esfuerzo contando cada hoja una vez, y la **cadena
  más larga**, la secuencia de hojas en la que cada una espera a la anterior,
  que es lo mínimo que falta aunque lo demás se haga en paralelo. Las hojas sin
  estimar cuentan 0 días, así que las dos cifras son un mínimo.
- Las personas no se heredan hacia abajo: estar asignado a una rama no asigna
  sus hojas. Hacia arriba sí se reúnen: cada rama muestra a sus personas y,
  aparte, a las que solo están en lo que cuelga de ella.
- La carga de una persona son sus hojas pendientes. Una hoja con varias
  personas cuenta entera para cada una, y estar en una rama no suma días.
- Eliminar a una persona la quita de todos los entregables. Dos personas no
  pueden llamarse igual, sin distinguir mayúsculas ni tildes.

## Estructura

```
server.js      punto de entrada
servidor/      HTTP y archivo de datos (app.js, almacen.js)
lib/           lógica pura, compartida por el servidor, las pruebas y la página
public/        la página: app.js (estado y guardado), vista-gestion.js, vista-mapa.js, vista-personas.js, vista-nota.js
test/          pruebas con el runner de Node
ejemplo/       datos inventados para probar
datos/         tus datos (ignorada por git)
```
