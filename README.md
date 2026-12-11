# Entregables

Herramienta personal y local para mapear el trabajo pendiente como un árbol de
entregables: qué es crítico, qué falta definir, cuánto esfuerzo falta y si
llega a su fecha.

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
  el detalle del entregable seleccionado: arriba, lo que más se consulta
  (personas, tag, descripción, dependencias y padre); debajo, el resto (hecho,
  despriorizado, criticidad, urgencia, días que faltan y estimación inicial,
  duración, paralelizable, fecha tentativa y si llega, lo que falta para
  terminarlo).
- **Mapa**: el mismo árbol dibujado, con las dependencias como flechas. Es de
  solo lectura; un doble clic lleva al entregable en Gestión.

Las dos comparten el resumen general, la exportación a Markdown, «Copiar
resumen» y lo que decide qué se ve, que se suma entre sí:

- **Filtros**: todos, criticidad Alta, por definir y para empezar. «Para
  empezar» deja las hojas pendientes que no esperan a nada; en Gestión las
  muestra como una lista, de más a menos urgentes.
- **Búsqueda** por nombre, sin distinguir mayúsculas ni tildes.
- **Persona**: solo lo asignado a una persona.
- **Solo pendientes**: oculta lo hecho y lo despriorizado.

Una raíz se puede marcar como **privada** en su detalle, y la marca cubre todo
lo que cuelga de ella. Mientras haya alguna, la barra ofrece **Ocultar
privadas**: con eso puesto, lo privado no se ve ni cuenta en nada de lo que
muestra o saca la página (las dos vistas, el resumen general, Repaso, Personas,
«Copiar resumen» y la exportación). Sirve para compartir la pantalla. La
preferencia se recuerda al recargar; los datos guardados no cambian.

El botón **Personas** abre la lista de personas: agregarlas, cambiarles el
nombre, eliminarlas y ver cuánto tiene asignado cada una.

El botón **Tags** abre la lista de tags: cada uno tiene un nombre y un color, y
se pueden agregar, cambiar y eliminar. El color se elige en una paleta de
cuadrados con colores predefinidos; el último cuadrado deja elegir cualquier
otro. En el detalle de un entregable se elige
su tag; su fila en Gestión y su tarjeta en el Mapa toman ese color. El nombre
del tag no se repite en la fila: se ve en el detalle. Sirven para organizar a
la vista: no cuentan en nada.

El botón **Repaso** abre la lista de las hojas pendientes, de la fecha más
cercana a la más lejana, para poner al día cuánto le falta a cada una. Intro da
la hoja por revisada y pasa a la siguiente; «Sigue igual» hace lo mismo sin
tocar el número. Debajo van las ramas con fecha y si llegan. Arriba se ve qué
cambió desde el último repaso: avance, reestimación y alcance. Los cambios se
guardan solos; «Terminar repaso» anota además los totales del día en el
historial, que es contra lo que compara el repaso siguiente.

**Copiar resumen** deja en el portapapeles un texto para compartir fuera de la
herramienta, por chat o por correo: si llega a su fecha, cuánto trabajo falta y
qué está sin definir. El del resumen general cubre todas las raíces; el del
detalle (y el de la ficha del mapa), el entregable seleccionado con sus hijos
directos.

La **descripción** de un entregable se escribe en un diálogo aparte, con sitio
para una larga y, al lado, cómo queda. En los datos el campo se sigue llamando
`nota`. Admite un formato mínimo:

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
  "tags": [{ "id": "diseno", "nombre": "Diseño", "color": "#8b5cf6" }],
  "entregables": [
    {
      "id": "web",
      "padre": null,
      "nombre": "Renovación del sitio web",
      "criticidad": "alta",
      "urgencia": "media",
      "dias": 30,
      "estimacionInicial": null,
      "revisadoEl": null,
      "paralelizable": false,
      "fechaTentativa": "2027-03-31T18:00",
      "desgloseIncompleto": true,
      "hecho": false,
      "despriorizado": false,
      "privado": false,
      "nota": "",
      "dependeDe": [],
      "asignados": ["ana"],
      "tag": "diseno"
    }
  ],
  "repasos": [
    { "fecha": "2026-12-10T16:40", "faltan": 38, "sinDefinir": 2, "hechos": 4, "despriorizados": 5, "avance": 6, "reestimacion": 1, "alcance": 3 }
  ],
  "fotoDeRepaso": { "fecha": "2026-12-10T16:40", "hojas": { "web-textos": 6, "web-estilos": null } }
}
```

| Campo | Valores | Significado |
|---|---|---|
| `id` | texto único | Identificador. |
| `padre` | id o `null` | `null` es una raíz. |
| `nombre` | texto | |
| `criticidad` | `alta`, `media`, `baja` o `null` | La propia. `null` hereda la del padre. |
| `urgencia` | `alta`, `media`, `baja` o `null` | No se hereda. |
| `dias` | número ≥ 0 o `null` | En una hoja, los días de esfuerzo que le faltan. En un entregable con hijos, un objetivo que no se suma. |
| `estimacionInicial` | número ≥ 0 o `null` | Lo que se estimó al principio para la hoja. Se fija sola la primera vez que cambian sus días y ya no se mueve. Con `null` vale lo que diga `dias`. |
| `revisadoEl` | `"AAAA-MM-DDTHH:MM"` o `null` | Cuándo se puso al día por última vez lo que le falta a la hoja, en hora local. |
| `paralelizable` | booleano | En una hoja: se puede hacer a la vez que lo demás paralelizable. En una rama: toda ella se hace a la vez que lo demás. Solo cambia la duración. |
| `fechaTentativa` | `"AAAA-MM-DDTHH:00"` o `null` | Fecha tentativa de finalización, en hora local. La hora solo puede ser `09`, `14` o `18`. |
| `desgloseIncompleto` | booleano | A la rama todavía le faltan hojas por identificar. Solo cuenta si tiene hijos. |
| `hecho` | booleano | Marcado como hecho. En una rama cubre todo lo que cuelga de ella. |
| `despriorizado` | booleano | Ya no se tiene que hacer. Sigue en su sitio, pero no cuenta. En una rama cubre todo lo que cuelga de ella. |
| `privado` | booleano | Raíz privada: se esconde, con todo lo que cuelga de ella, mientras está puesto «Ocultar privadas». Solo puede ser `true` en una raíz. |
| `nota` | texto | Lo que la página llama «Descripción»: ayuda memoria, con negrita (`**así**`) y viñetas (líneas que empiezan por `- `). |
| `dependeDe` | lista de ids | Lo que tiene que estar hecho antes. |
| `asignados` | lista de ids de personas | Quién se encarga. Vale en hojas y en ramas. |
| `tag` | id de un tag o `null` | El tag que le da su color. Vale en hojas y en ramas, y no se hereda. |

Cada persona de `personas` tiene un `id` único y un `nombre`. Los entregables
la nombran por su id: por eso cambiarle el nombre lo cambia en todas partes.

Cada tag de `tags` tiene un `id` único, un `nombre` y un `color` escrito como
`"#8b5cf6"`. Los entregables también lo nombran por su id: cambiarle el nombre
o el color lo cambia en todos los que lo llevan.

`repasos` es el historial: una línea de totales por cada repaso terminado, del
más antiguo al más nuevo. `avance`, `reestimacion` y `alcance` comparan con el
repaso anterior y son `null` en el primero. Se conservan los últimos 250.
`fotoDeRepaso` guarda los días que le faltaban a cada hoja pendiente en el
último repaso, y solo en el último: cada repaso la reemplaza. Las dos cosas se
pueden borrar del archivo sin romper nada; solo se pierde la comparación con el
pasado.

El orden entre hermanos es el orden en la lista. `revision` sube en cada
guardado y sirve para no pisar cambios hechos desde otra pestaña. Al escribir el
archivo a mano se pueden omitir los campos opcionales, también las listas de
personas y de tags y los repasos; en un entregable solo `id` es obligatorio.

Nada de lo calculado se guarda: criticidad efectiva, situación (hecho,
despriorizado o pendiente), sumas, duración, plazos, bloqueos, personas
involucradas y caminos se derivan al cargar.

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
| Cuál es la estimación inicial de una hoja y cuándo se fija | `lib/reglas.js`, funciones `estimacionDe` y `estimacionAlCambiarDias` |
| Cómo se calcula la duración: qué va en fila y qué en paralelo | `lib/reglas.js`, funciones `duracionDeHoja`, `duracionDeRama` y `aporteDeRama` |
| Qué es un día hábil y cuántos hay entre dos momentos | `lib/fechas.js`, función `diasHabilesEntre` |
| Cuándo algo llega a su fecha, llega justo o no llega | `lib/plazo.js`, función `plazosDe` |
| Qué entra en un repaso, qué se anota y cómo se reparte el cambio entre avance, reestimación y alcance | `lib/repaso.js` |
| Qué dependencias son válidas; validación del archivo | `lib/arbol.js` |
| Qué es privado y cómo queda el documento al ocultarlo | `lib/privado.js` |
| Qué muestra cada filtro y cómo busca la búsqueda | `lib/filtros.js` |
| Orden de la lista «Para empezar» | `lib/filtros.js`, función `ordenarParaEmpezar` |
| Qué hace falta para terminar un entregable y cuál es su cadena más larga | `lib/camino.js`, función `caminoHasta` |
| Nombres de persona válidos; qué pasa al renombrar o eliminar; qué cuenta como carga de una persona; cuándo se avisa de una persona repetida en trabajos paralelos | `lib/personas.js` |
| Qué personas muestra cada entregable | `lib/sumas.js`, función `derivar` |
| Nombres y colores de tag válidos; qué pasa al cambiar o eliminar un tag; qué colores ofrece la paleta y en qué orden se proponen para un tag nuevo | `lib/tags.js`, constante `PALETA` |
| Cuánto tiñe un tag la fila y la tarjeta | `public/estilos.css`, reglas `.fila.con-tag` y `.nodo.con-tag` |
| Formato de la exportación | `lib/markdown.js` |
| Qué dice el resumen en texto para compartir | `lib/resumen.js` |

Las reglas en vigor:

- Solo las hojas se estiman. Los días de una hoja son los que le **faltan**, y
  se van poniendo al día. Una hoja sin días es "no definida": no suma, solo se
  cuenta.
- La **estimación inicial** de una hoja se fija sola la primera vez que cambian
  sus días (vale lo que tenía, o lo que se le pone si no tenía nada) y después
  solo cambia si se corrige a mano en el detalle. No se compara con lo que
  falta: son cosas distintas.
- Cada rama muestra la suma de lo que les falta a sus hojas pendientes, por
  ejemplo `34 d confirmados + 3 hojas no definidas`.
- Lo hecho sale de las sumas. A una hoja hecha no le falta nada, y en «hechos»
  cuenta por su estimación inicial; si se desmarca, vuelve a faltarle lo que le
  faltaba. Una rama solo queda hecha cuando se marca: aunque todos sus hijos
  lo estén, sigue pendiente (con 0 d por hacer) y sigue bloqueando a lo que la
  espera hasta que se da por terminada. Su casilla lo recuerda al pasar por
  encima.
- La **duración** es lo que tarda lo pendiente contando lo que se hace a la
  vez; la suma sigue siendo el esfuerzo. Tiene dos partes: lo que va en fila,
  que se suma, y lo paralelizable, de lo que cuenta solo lo más largo. Una hoja
  paralelizable y sin bloquear pone sus días en paralelo; cualquier otra, en
  fila. Una rama suma lo que sus hijos tienen en fila, se queda con el mayor de
  lo que tienen en paralelo y sube esas dos partes a su padre tal cual.
- Una hoja bloqueada va en fila aunque esté marcada como paralelizable, hasta
  que se hace lo que espera. Así nunca sale una duración más corta de lo real,
  aunque a veces salga algo más larga.
- Una rama marcada como paralelizable sube entera en paralelo: sirve para la
  cola de trabajo de una persona, que por dentro va en fila y por fuera se
  superpone con las demás. No vale mientras la rama esté bloqueada o algo de
  ella espere a algo de fuera.
- Sin nada marcado como paralelizable, la duración es igual a la suma. Con
  hojas no definidas o ramas incompletas es un mínimo ("al menos").
- La duración no mira a las personas. Si una misma persona está en dos trabajos
  que la duración da por superpuestos, la rama que los reúne lleva un aviso.
- Lo despriorizado ya no se tiene que hacer: sigue en su sitio en el árbol,
  pero no suma días, no cuenta como hoja no definida ni como hecho, y no
  bloquea a lo que dependía de él. Despriorizar una rama cubre todo lo que
  cuelga de ella. Manda sobre «hecho»: algo marcado de las dos formas cuenta
  como despriorizado. Los días de lo despriorizado se muestran aparte.
- Una rama queda despriorizada cuando lo están todos sus hijos, salvo que su
  desglose esté incompleto. Con unos hechos y otros despriorizados sigue
  pendiente hasta que se marca como hecha.
- La fecha tentativa no cambia ninguna cuenta. Ordena el repaso, y de ella sale
  el **plazo** de lo pendiente: lo que necesita contra los días hábiles que
  quedan. «Necesita» es su duración o, si es más larga, la cadena de lo que
  tiene que esperar. Con eso el plazo dice si llega, si llega justo (menos de un
  día hábil de margen), si no llega, si ya pasó o si no se sabe porque faltan
  hojas por definir. Es un mínimo: no sabe cuándo se empieza ni si las personas
  están libres.
- Un día hábil va de lunes a viernes, de 9am a 6pm; la mañana (hasta las 2pm) y
  la tarde valen medio día cada una. De hoy cuenta lo que queda de jornada. No
  se cuentan feriados.
- El repaso reparte el cambio de lo que falta en tres: **avance** (hojas hechas
  y hojas a las que les falta menos), **reestimación** (hojas a las que les
  falta más, o que pasaron de no estar definidas a estarlo) y **alcance** (hojas
  nuevas menos las eliminadas, las despriorizadas y las que se desglosaron en
  hijos). Una bajada siempre cuenta como avance: no se distingue el trabajo
  hecho de una estimación corregida a la baja.
- Una dependencia bloquea mientras siga pendiente, y el bloqueo de una rama
  alcanza a lo que cuelga de ella. No se admiten dependencias con un ancestro o
  un descendiente, ni bloqueos circulares.
- Solo una raíz se marca como **privada**, y con ella lo es todo lo que cuelga.
  Al colgar una raíz privada de otro entregable pierde la marca: pasa a ser tan
  privada como su raíz nueva.
- Con «Ocultar privadas» puesto, la página trabaja como si lo privado no
  existiera: no suma, no dura, no carga a nadie y no bloquea, así que lo que
  esperaba a algo privado se ve como si no esperara a nada. Lo que se copia y
  se exporta en ese momento tampoco lo trae. Sin ponerlo, todo sale entero.
- Los cambios se hacen siempre sobre todos los datos. Con lo privado oculto,
  cambiar las dependencias de un entregable conserva las que apuntan a algo
  oculto, y subir o bajar una raíz la pasa de largo de las raíces ocultas.
- El repaso con lo privado oculto lista y compara solo lo que se ve, y no
  enseña el historial, cuyos totales son de todo el trabajo. «Terminar repaso»
  anota siempre los totales de todo, también de lo oculto.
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
- Un entregable lleva un tag o ninguno. El tag es solo suyo: no pasa a lo que
  cuelga de él ni le viene de su padre, y un hijo nuevo nace sin tag.
- Los tags no entran en ninguna cuenta ni cambian el orden: solo dan color. La
  exportación a Markdown dice el tag de cada entregable; «Copiar resumen», no.
- Eliminar un tag deja sin tag a los entregables que lo llevaban. Dos tags no
  pueden llamarse igual, sin distinguir mayúsculas ni tildes; sí pueden
  compartir color.

## Estructura

```
server.js      punto de entrada
servidor/      HTTP y archivo de datos (app.js, almacen.js)
lib/           lógica pura, compartida por el servidor, las pruebas y la página
public/        la página: app.js (estado y guardado), vista-gestion.js, vista-mapa.js, vista-personas.js, vista-tags.js, vista-nota.js, vista-repaso.js
test/          pruebas con el runner de Node
ejemplo/       datos inventados para probar
datos/         tus datos (ignorada por git)
```
