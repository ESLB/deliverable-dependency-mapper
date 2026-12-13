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

## Copias y respaldo

Antes del primer guardado de cada día, el servidor copia el archivo de datos tal
como estaba a una carpeta `copias/` a su lado:
`datos/copias/entregables-AAAA-MM-DD.json` (con `ENTREGABLES_DATOS`, junto a
ese archivo y con su nombre). Se conservan las 30 más recientes. Si la copia
falla (permisos, disco lleno), se avisa en la consola y se guarda igual.

Para respaldar o llevarse los datos basta con `datos/entregables.json`; las
copias son opcionales. Para volver a una copia: detener el servidor, ponerla en
lugar de `datos/entregables.json` y arrancarlo de nuevo.

## Vistas

- **Gestión**: tabla-árbol editable. Crear raíz e hijos, renombrar, mover entre
  hermanos, cambiar de padre, eliminar, despriorizar (el botón ⊘ de la fila), y
  el detalle del entregable seleccionado. Los botones de una fila (+ hijo, ↑, ↓,
  ⊘, ◎, ✕) solo se ven en la que está bajo el cursor, la seleccionada o la que
  tiene el foco; el botón de la cabecera «Entregable» pliega o expande todo
  (también Ctrl+Mayús+Espacio, y Ctrl+Espacio pliega una rama).
  El detalle muestra arriba lo que más se consulta (el estado, con las casillas
  **Hecho** y **Despriorizado**, personas, tag, descripción, dependencias y
  padre) y, en un plegable cerrado de entrada, «Criticidad, urgencia, días y
  fechas»: privada y separador (en una raíz), criticidad, urgencia, días que faltan y estimación
  inicial, suma y duración, tamaño (solo mientras falta definirlo),
  paralelizable, inicio, fecha tentativa y si llega, y lo que falta para
  terminarlo. El plegable se recuerda abierto o cerrado al recargar,
  y se abre solo si algo pide el foco dentro de él.
  **Depende de** y **Padre** se eligen con un buscador: se escribe parte del
  nombre (o de su ruta, en cualquier orden, sin tildes ni mayúsculas) y la
  lista enseña cada resultado con la ruta de la que cuelga, primero lo más
  cercano (hermanos, lo del mismo padre o abuelo, lo de su raíz) y lo pendiente
  antes que lo hecho; solo sale lo que se puede elegir.

  **Hecho** se marca solo en el detalle: en la fila no hay casilla (un clic
  suelto lo marcaba sin querer), y lo hecho se ve tachado y con una ✓ que no
  se pulsa. Marcar como hecho algo con hijos pide confirmación y dice cuántos
  pendientes cuelgan de él; desmarcar o marcar una hoja, no. Todo se deshace
  con Ctrl+Z. En el Mapa y en el Gantt se marca en el mismo detalle.
- **Mapa**: el mismo árbol dibujado, con las dependencias como flechas. Las
  tarjetas no se editan ni se arrastran: un clic en una la selecciona y muestra
  a su derecha el mismo detalle de Gestión, que sí se edita. Sin nada
  seleccionado no hay detalle y el mapa ocupa todo; un clic en el fondo quita
  la selección. Un doble clic, o «Ver en Gestión» en el detalle, lleva al
  entregable en Gestión.
- **Gantt**: lo pendiente puesto en el tiempo, de solo lectura. Nada se
  arrastra ni se edita en él: un clic en una fila o en una barra la selecciona
  y muestra el mismo detalle (como en el Mapa, solo con algo seleccionado y con
  «Ver en Gestión»), donde se corrigen días, inicio o tamaño, y el Gantt se
  pone al día. Ver «El Gantt», más abajo.

**Esconder el detalle.** El botón » de su cabecera lo esconde, en todas las
vistas, y la tabla, el mapa o el Gantt ocupan todo el ancho. Queda una
pestaña fina, «« Detalle», en el borde derecho (debajo, a la derecha, cuando
el detalle va debajo) para volver a mostrarlo. Se recuerda al recargar. Si algo pide el foco
en un control del detalle, se muestra solo. Con el detalle escondido, un clic
en una tarjeta del Mapa o en una fila del Gantt solo la selecciona.

La barra deja a la vista **Repaso** y **+ Raíz**; lo que se usa menos
(**Personas**, **Tags**, **Calendario**, **Exportar** y **Ayuda**) va en el menú **Más ▾**, que
se cierra al elegir, al hacer clic fuera y con Esc, y se recorre con las
flechas. El menú del foco (la ▾ pegada a su botón) funciona igual.

**Crear y ordenar.** «+ hijo», o Ctrl+Intro en cualquier control de la fila,
crea un hijo al final de los suyos. Un entregable nuevo nace con el cursor en
su nombre. Intro en el nombre de una fila, sea nueva o no, lo confirma y crea
el hermano siguiente justo debajo (detrás de lo que cuelga de ella), listo para
escribirlo: así se sigue de corrido (una racha). Intro o Esc en uno nuevo vacío
termina la racha. Para salir de un nombre sin crear nada: Tab, ↑ o ↓, o un
clic fuera (lo escrito se guarda en cada tecla). En el detalle y en la lista
«Para empezar», Intro confirma y sale del campo, salvo en plena racha.
El recién creado que se deja sin nombre y sin tocar nada más desaparece solo
al salir de él (con Tab, con ↑ o ↓ o con un clic fuera de su fila y de su
detalle), sin aviso: un «+ hijo» de más no deja basura. Eliminar una hoja no
pide confirmación; con algo colgando, sí. Subir, bajar (botones ↑ ↓ o
Alt+↑/↓) y meter un nivel (Alt+→) cuentan solo con los hermanos que se ven:
con un filtro, una búsqueda o «Solo pendientes», el hermano de arriba es el de
arriba a la vista.

**Duplicar.** «Duplicar», en la cabecera del detalle (en las tres vistas),
crea una copia justo debajo, al mismo nivel, con todo lo que cuelga de él.
Sirve de plantilla: se define uno bien y se duplica para cada caso. Se copia lo
que define el trabajo (personas, días, fechas, tag, descripción…) y se reinicia
el avance: nada de la copia nace hecho, despriorizado, revisado ni con
estimación inicial, y tampoco en ningún foco. Así la plantilla puede quedarse despriorizada, sin contar
ni salir en el Gantt. Solo el de arriba lleva « (copia)», y su nombre queda
seleccionado para cambiarlo. Las dependencias de algo de dentro pasan a su
copia; las de fuera se conservan. El original no cambia: una raíz con separador
conserva su barra y la copia nace con la suya. No pregunta: el aviso ofrece
«Deshacer».

**Deshacer.** Ctrl+Z deshace el último cambio de los datos y Ctrl+Mayús+Z o
Ctrl+Y lo rehacen; al eliminar, el aviso ofrece «Deshacer». Lo escrito en un
campo de una vez es un solo paso. Se recuerdan los últimos 100 pasos, solo en
la página: al recargar (o si la página se bloquea por un conflicto) se
pierden. Dentro de un campo de texto, Ctrl+Z es el del navegador (salvo en
«Depende de» y «Padre» mientras no se escribe en ellos: así se deshace lo que
se acaba de elegir), y con un diálogo abierto no actúa.

**Atajos de teclado:**

| Tecla | Dónde | Qué hace |
|---|---|---|
| Intro | nombre de una fila | Lo confirma y crea el hermano siguiente justo debajo (con un filtro, una búsqueda o el foco puestos, solo lo confirma) |
| Intro o Esc | uno recién creado y vacío | Lo descarta y termina la racha |
| Intro | días, o nombre en el detalle | Confirma y sale del campo |
| Ctrl+Intro | cualquier control de una fila | Crear un hijo, como su «+ hijo» (despliega la rama); en uno recién creado y vacío no hace nada |
| ↑ / ↓ | nombre de una fila | Pasar al nombre de la fila de arriba o de abajo, a la vista, y seleccionarla |
| Alt+↑ / Alt+↓ | fila (no en desplegables ni en los días) | Mover entre los hermanos a la vista |
| Alt+→ | fila | Meter un nivel: pasa a ser el último hijo de su hermano anterior a la vista |
| Alt+← | fila | Sacar un nivel: pasa a ser hermano de su padre, justo detrás de él |
| Ctrl+Espacio | cualquier control de una fila | Plegar o desplegar su rama, como su triángulo; el foco se queda donde está |
| Ctrl+Mayús+Espacio | cualquier control de una fila | Plegar todo o desplegar todo, como el botón de la cabecera; si su fila desaparece, el foco pasa al nombre de su raíz |
| Ctrl+. | cualquier control de una fila | Marcarla o desmarcarla en el foco activo, como su ◎; no escribe nada y el foco se queda donde está |
| Ctrl+Mayús+. | toda la página (no con un diálogo abierto) | Poner o quitar el foco activo, como su botón en la barra |
| Ctrl+Z | fuera de un campo de texto (o en «Depende de» y «Padre» sin nada escrito) | Deshacer |
| Ctrl+Mayús+Z o Ctrl+Y | fuera de un campo de texto (ídem) | Rehacer |
| ↓ / ↑, Intro, Esc | «Depende de» y «Padre», en el detalle | Recorrer los resultados, elegir (en «Depende de» el campo queda listo para otra), cerrar la lista; otro Esc o Tab sale sin cambiar nada |
| Esc | búsqueda | Borrarla |
| ↑ / ↓ | menú «Más» o del foco | Pasar de una opción a otra |
| Alt+↑ / Alt+↓ | un enfocado en «Prioridades…» | Subirlo o bajarlo en el orden de prioridad |
| ↑ / ↓ | un enfocado en «Prioridades…» | Pasar al de arriba o al de abajo |
| Intro | días, en el repaso | Dar la hoja por revisada y pasar a la siguiente |
| Ctrl+B | descripción | Negrita |
| Intro, Tab, Mayús+Tab | viñeta de la descripción | Abrir la siguiente, meterla un nivel, sacarla |
| Ctrl+rueda | mapa | Acercar o alejar |
| ↑ / ↓ | nombre de una fila del Gantt | Pasar a la fila de arriba o de abajo (el globo dice cuándo va) |
| Intro o Espacio | nombre de una fila del Gantt | Seleccionarla y ver su detalle |
| ← / → | nombre de una rama del Gantt | Plegarla o desplegarla |
| Ctrl+Espacio / Ctrl+Mayús+Espacio | nombre de una fila del Gantt «Por entregable» | Plegar o desplegar su rama / todo |

Con un filtro o una búsqueda, Ctrl+Espacio y Ctrl+Mayús+Espacio no hacen nada,
como el triángulo y el botón: la tabla se muestra desplegada.

En Mac vale Cmd por Ctrl, salvo en Ctrl+Y (Cmd+Y es el historial del
navegador: para rehacer, Cmd+Mayús+Z) y en Ctrl+Espacio (Cmd+Espacio es del
sistema: para plegar, Ctrl+Espacio), y Opción es Alt. Por eso, en el nombre
de una fila, Opción con las flechas mueve la fila: Opción+←/→ ya no salta de
palabra en palabra.

La **Ayuda** (en «Más ▾») explica en corto qué hace la herramienta y cómo se
usa, por secciones, con una leyenda dibujada con las mismas piezas que la
página. Está pensada para quien la recibe sin contexto; el estado vacío la
menciona. Su contenido está en `public/vista-ayuda.js`, separado de cómo se
pinta.

Las tres vistas comparten el resumen general, la exportación a Markdown,
«Copiar resumen» y lo que decide qué se ve, que se suma entre sí:

- **Filtros**: todos, criticidad Alta, por definir y para empezar. «Para
  empezar» deja las hojas pendientes que no esperan a nada; en Gestión las
  muestra como una lista, de más a menos urgentes.
- **Búsqueda** por nombre, sin distinguir mayúsculas ni tildes.
- **Persona**: solo lo asignado a una persona.
- **Foco** (el botón «Foco · N», junto al de persona): para trabajar con unos
  pocos entregables de cualquier nivel. Se marcan con ◎ en su fila (o Ctrl+.
  en ella), con «En foco» en su detalle (en las tres vistas) y se ven con su
  número de prioridad delante del nombre («#1», en negrita y del color del
  acento), también en el Mapa y el Gantt. Las marcas son datos: se
  guardan en el archivo y se deshacen. El botón cuenta lo marcado y, pulsado
  (o con Ctrl+Mayús+.), deja ver solo lo marcado y lo que cuelga de ello, con
  sus ancestros atenuados como contexto, en las tres vistas (en el Gantt «Por
  persona», solo sus tareas). Sin marcas está deshabilitado. Puesto o quitado
  se recuerda al recargar. Solo esconde: sumas, duración, plazos, el programa
  del Gantt y el resumen se calculan con todo, y se sigue plegando. Cuentan
  solo las marcas a la vista (no las de lo privado oculto).
  Con el foco puesto, lo marcado en el activo se resalta para no perderlo
  entre lo demás: en Gestión, una franja del acento en el borde izquierdo (más
  ancha que la de la selección) y el nombre en negrita; en el Mapa, la tarjeta
  con el borde más grueso y del acento y el nombre en negrita; en el Gantt, la
  franja y la negrita en su nombre y un borde en su barra. Lo que cuelga de
  ello, lo traído por dependencia y los ancestros atenuados quedan como
  siempre. Sin el foco puesto no se resalta nada.
  - **Orden de prioridad.** Cada foco ordena lo marcado en él: todo lleva
    número, de 1 en adelante y sin huecos, y una misma tarea puede ser #1 en
    un foco y #4 en otro. Las vistas enseñan el número del foco activo (el
    botón ◎ de la fila sigue siendo ◎ o ◉: es el que marca). Lo recién
    marcado entra al final; al desmarcar, eliminar o quitar las marcas, los de
    detrás suben solos. Un archivo sin orden guardado abre con el orden del
    árbol. El orden solo informa: no cambia fechas, ni el Gantt, ni el orden
    del árbol.
  - **Prioridades…** (en el menú del foco) abre un diálogo con lo marcado en
    el activo, en su orden: cada uno con su número, nombre, la ruta de la que
    cuelga («Sistema nuevo › Fase 2», nada si es una raíz), responsables (las
    personas asignadas a él) y fecha tentativa (escrita como en «Copiar
    resumen»), y debajo, si tiene algo, **Necesita antes** (lo pendiente que
    hace falta antes para terminarlo, toda la cadena, en el orden en que hay
    que hacerlo; lo que necesitan dos enfocados sale en los dos) e **Incluye**
    (lo pendiente que cuelga de él, en el orden del árbol y sangrado por
    nivel); estas dos listas no llevan ruta. Se reordena con ↑ y ↓ de cada
    uno o con Alt+↑/↓, también con el foco puesto, y se deshace con Ctrl+Z (con
    el diálogo cerrado). **Copiar en Markdown** deja en el portapapeles lo
    mismo que se ve, con la ruta en cursiva bajo el título. Sin nada marcado lo
    dice en una línea.
  - **Varios focos.** Lo marcado se agrupa en focos con nombre («Hoy»,
    «Pedido de Ana», «Comité»), y un entregable puede estar en varios. Siempre
    hay uno **activo**: lo que se marca con ◎ o Ctrl+. va a él, y el botón lo
    nombra y cuenta lo suyo («Hoy · 3»). La flecha ▾ pegada al botón abre su
    menú: los focos, con el activo señalado y cuántos tiene marcados cada uno
    (elegir uno lo hace activo), «Quitar las marcas de «…»» (las del activo, de
    una vez), «Prioridades…» (ver arriba) y «Gestionar focos…», un diálogo para crearlos (el nuevo pasa a ser
    el activo), renombrarlos y eliminarlos (sin preguntar: el aviso ofrece
    «Deshacer»; el único que queda no se elimina). Con más de un foco, el detalle tiene
    una casilla por foco, para meter o sacar el entregable de cualquiera sin
    cambiar el activo. Un documento nuevo trae uno, «Foco»: con él solo, todo
    se ve como si no hubiera varios.
  - Con el foco puesto, cambiar de activo cambia la vista al instante (el
    Mapa se encuadra) y deselecciona lo que queda fuera; si el nuevo no tiene
    nada marcado a la vista, el foco se quita con un aviso. Al eliminar el
    activo, pasa a serlo el primero que queda, con lo mismo.
  - Con el foco puesto se ve también lo pendiente que hace falta antes de
    poder terminar lo que está en foco: sus dependencias y las de sus
    ancestros, en cadena, y de una dependencia que es una rama, lo pendiente
    que cuelga de ella (la regla de «lo que falta para terminar»). Se ve
    entero, con ◌ junto al nombre (su título dice a qué de lo marcado
    bloquea), y sus ancestros atenuados. No se marca: no cuenta en «Foco · N»
    ni lo toca «Quitar las marcas», y deja de verse al hacerse,
    despriorizarse o quitarse la dependencia. Lo que espera a lo marcado no
    entra.
  - Con el foco puesto se actualiza pero no se reorganiza: se cambia todo lo
    de cada entregable (nombre, estado, días, personas, fechas, marcas, orden
    de prioridad…), pero
    no se crea, no se mueve, no se cambia de nivel ni de padre, no se duplica
    ni se elimina. Esos botones están deshabilitados y sus atajos solo lo
    avisan; Intro en un nombre solo lo confirma.
  - Si se desmarca lo último, el foco se quita solo. Si lo seleccionado queda
    fuera (lo que vuelve al deshacer, un enlace a otro entregable), el foco se
    quita con un aviso. Al ponerlo, lo seleccionado que queda fuera deja de
    estarlo, y se despliega lo que lleva a cada marcado. Desmarcar algo con el
    foco puesto lo hace desaparecer de la vista. El Mapa se encuadra al poner
    o quitar el foco.
- **Solo pendientes**: oculta lo hecho y lo despriorizado. El Gantt ya enseña
  solo lo pendiente.

Gestión y el Gantt comparten las ramas plegadas; el Mapa recuerda las suyas.

**El Gantt.** Su barra tiene dos segmentos, **Por entregable | Por persona** y
**Días | Semanas | Meses**, que se recuerdan al recargar (como la vista, que
también va en la dirección: `#gantt`), y una leyenda mínima. A la izquierda,
fija, la columna de nombres; a la derecha, el tiempo, con la cabecera fija
arriba (meses, y días o semanas; en Meses, años y meses).

- **Por entregable**: las mismas filas que Gestión, con sus filtros y su
  plegado (el triángulo pliega aquí también), pero solo lo pendiente. Una hoja
  con días es una barra sólida; sin días y con tamaño, una barra gris rayada;
  sin nada, una «?» donde empezaría. Una rama es una barra más fina y, si se
  alarga por su tamaño, lleva ese tramo gris rayado. El rombo es la fecha
  tentativa. Lo muy corto se dibuja con un ancho mínimo para que se vea.
- **Por persona**: un grupo por persona, en orden alfabético, y «Sin asignar»
  al final; dentro, sus hojas pendientes por orden de inicio (una hoja con dos
  personas sale en los dos grupos). La cabecera del grupo cuenta sus cruces, y
  en sus filas se sombrean además sus días libres. Respeta la persona y la
  búsqueda de la barra.
- Lo que **no cuadra** va en rojo, con una etiqueta corta junto a la barra si
  cabe: el tramo que se pasa de la fecha tentativa o del tamaño, una bandera en
  el inicio de lo que empieza tarde y, en «Por persona», el tramo en que se
  cruzan dos hojas de la misma persona.
- El fondo sombrea los fines de semana y los feriados (en Días y Semanas), y
  lleva la línea de hoy y una línea de puntos por cada repaso que cae en el rango.
- **Al pasar el ratón** por una barra, al tocarla o con el foco en su nombre,
  un globo dice su nombre, de qué día a qué día va (con la hora solo si no es
  el principio o el final de la jornada, y el año si no es el actual), sus días
  hábiles, sus personas, si es una estimación por tamaño, por qué empieza ahí y
  cada descuadre y cada cruce en una frase (los cruces, los tres primeros y
  cuántos más). También dicen su fecha la línea de hoy, los cortes de repaso, el
  rombo, los feriados y los días libres.
- El rango va del lunes de esta semana (o del de la semana del último repaso,
  si fue en las últimas cuatro) hasta pasado el fin del programa y las fechas
  tentativas, con un margen. Un programa puede acabar dentro de muchos años
  (todo en fila y con tamaños grandes): se dibuja como mucho un año en Días,
  tres en Semanas y diez en Meses, y la barra dice hasta cuándo sigue; lo que
  empieza después lleva una marca «→» en el borde.
- Sin nada pendiente, o si los filtros lo esconden todo, dice una frase en vez
  de la cuadrícula.

Una raíz puede llevar un **separador debajo** (en su detalle): una barra que la
separa, con lo que cuelga de ella, de la raíz siguiente, para agrupar raíces a
la vista. Se dibuja como una banda sólida, más gruesa y oscura que el borde
entre dos raíces, en Gestión (no en la lista «Para empezar»), en el Mapa (con
más espacio), en el Gantt «Por entregable» y en la exportación (`---`). No
cuenta en nada. La
barra va encima de la raíz siguiente que se ve, así que un grupo sigue
separado aunque su raíz con separador esté oculta por un filtro, «Solo pendientes» u
«Ocultar privadas».

Una raíz se puede marcar como **privada** en su detalle, y la marca cubre todo
lo que cuelga de ella. Mientras haya alguna, la barra ofrece **Ocultar
privadas**: con eso puesto, lo privado no se ve ni cuenta en nada de lo que
muestra o saca la página (las dos vistas, el resumen general, Repaso, Personas,
«Copiar resumen» y la exportación). Sirve para compartir la pantalla. La
preferencia se recuerda al recargar; los datos guardados no cambian.

**Personas** (en «Más ▾») abre la lista de personas: agregarlas, cambiarles el
nombre, eliminarlas y ver cuánto tiene asignado cada una.

**Tags** (en «Más ▾») abre la lista de tags: cada uno tiene un nombre y un color, y
se pueden agregar, cambiar y eliminar. El color se elige en una paleta de
cuadrados con colores predefinidos; el último cuadrado deja elegir cualquier
otro. En el detalle de un entregable se elige
su tag; su fila en Gestión y su tarjeta en el Mapa toman ese color, y las que
no tienen tag van de un gris tenue, para que no salten en blanco entre las
teñidas. El nombre del tag no se repite en la fila: se ve en el detalle. Sirven para organizar a
la vista: no cuentan en nada.

**Calendario** (en «Más ▾») abre lo que no se trabaja: los **feriados**, que
valen para todos, y los **días libres** de cada persona (se ven de una en una,
eligiéndola en el título de la sección). Cada uno se agrega con «desde»,
«hasta» (vacío es el mismo día) y la parte del día: todo el día, la mañana o
la tarde. Se leen como «vie 25 dic» o «lun 1 – vie 19 feb · mañana», con el
año cuando no es el actual, y cada uno tiene su ✕ para quitarlo. Lo que ya
pasó queda al final y atenuado; no se borra solo. Un rango con «hasta» antes
de «desde», o uno igual a otro ya anotado, se rechaza dentro del diálogo.
«Llega / no llega» descuenta los feriados; los días libres solo frenan, en el
Gantt, lo asignado a esa persona.

En el detalle, dentro del plegable, dos campos más sirven al Gantt y no
cambian ninguna cuenta:

- **Inicio (no antes de)**: un día, que se puede quitar con su ✕. Sin él, el
  Gantt lo pone en cuanto se pueda. Lo heredan los que cuelgan de él, y manda
  el más tardío: el detalle dice cuándo le viene uno de un ancestro y de cuál.
- **Tamaño**: a ojo, de Mínimo a Grande. Solo aparece mientras el Gantt lo
  usa: en una hoja pendiente sin días y en una rama pendiente con algo sin
  definir o con el desglose incompleto. No entra en sumas ni en «llega / no
  llega».

Ninguno de los dos se ve en las filas de la tabla.

El botón **Repaso** abre la lista de las hojas pendientes, de la fecha más
cercana a la más lejana, para poner al día cuánto le falta a cada una. Intro da
la hoja por revisada y pasa a la siguiente; «Sigue igual» hace lo mismo sin
tocar el número. Debajo van las ramas con fecha y si llegan. Arriba se ve qué
cambió desde el último repaso: avance, reestimación y alcance. Los cambios se
guardan solos; «Terminar repaso» anota además los totales del día en el
historial, que es contra lo que compara el repaso siguiente.

**Copiar resumen** deja en el portapapeles un texto para compartir fuera de la
herramienta, por chat o por correo: si llega a su fecha, cuánto trabajo falta y
qué está sin definir. El del resumen general cubre todas las raíces, menos las
despriorizadas; el del
detalle, el entregable seleccionado con sus hijos directos.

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
  "personas": [{ "id": "ana", "nombre": "Ana", "libres": [{ "desde": "2027-01-04", "hasta": "2027-01-08", "parte": "dia" }] }],
  "tags": [{ "id": "diseno", "nombre": "Diseño", "color": "#8b5cf6" }],
  "focos": [{ "id": "foco", "nombre": "Foco", "orden": [] }, { "id": "hoy", "nombre": "Hoy", "orden": ["web"] }],
  "feriados": [{ "desde": "2026-12-25", "hasta": "2026-12-25", "parte": "dia" }],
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
      "inicio": null,
      "tamano": "mediano",
      "desgloseIncompleto": true,
      "hecho": false,
      "despriorizado": false,
      "privado": false,
      "separador": false,
      "nota": "",
      "dependeDe": [],
      "asignados": ["ana"],
      "tag": "diseno",
      "focos": ["hoy"]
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
| `inicio` | `"AAAA-MM-DD"` o `null` | «No antes de»: no empieza antes de las 9am de ese día. Vale en hojas y en ramas, y lo hereda lo que cuelga de él (cuenta el más tardío). Solo cambia el Gantt. |
| `tamano` | `minimo`, `pequeno`, `mediano`, `grande` o `null` | Tamaño a ojo: unos 5, 21, 84 o 210 días hábiles. Solo sirve para dibujar el Gantt: no entra en sumas, duración ni plazos. |
| `desgloseIncompleto` | booleano | A la rama todavía le faltan hojas por identificar. Solo cuenta si tiene hijos. |
| `hecho` | booleano | Marcado como hecho. En una rama cubre todo lo que cuelga de ella. |
| `despriorizado` | booleano | Ya no se tiene que hacer. Sigue en su sitio, pero no cuenta. En una rama cubre todo lo que cuelga de ella. |
| `privado` | booleano | Raíz privada: se esconde, con todo lo que cuelga de ella, mientras está puesto «Ocultar privadas». Solo puede ser `true` en una raíz. |
| `separador` | booleano | Raíz con una barra debajo que la separa de la siguiente, para agrupar raíces a la vista. No cuenta en nada. Solo puede ser `true` en una raíz; si el archivo lo trae en otro sitio, se quita al leerlo. |
| `nota` | texto | Lo que la página llama «Descripción»: ayuda memoria, con negrita (`**así**`) y viñetas (líneas que empiezan por `- `). |
| `dependeDe` | lista de ids | Lo que tiene que estar hecho antes. |
| `asignados` | lista de ids de personas | Quién se encarga. Vale en hojas y en ramas. |
| `tag` | id de un tag o `null` | El tag que le da su color. Vale en hojas y en ramas, y no se hereda. |
| `focos` | lista de ids de focos | Los focos en los que está marcado: con el foco puesto se ve solo lo marcado en el activo, lo que cuelga de ello y lo pendiente que lo bloquea. No cuenta en nada. Una copia nace sin ninguno. Su lugar en el orden de prioridad de cada foco lo dice el `orden` del foco. |

Cada persona de `personas` tiene un `id` único, un `nombre` y sus días libres
(`libres`). Los entregables la nombran por su id: por eso cambiarle el nombre
lo cambia en todas partes.

`feriados` (del documento) y `libres` (de cada persona) son listas de rangos
`{ "desde": "AAAA-MM-DD", "hasta": "AAAA-MM-DD", "parte": "dia" | "manana" | "tarde" }`,
con `desde` no posterior a `hasta`. La parte vale para cada día del rango: la
mañana es de 9am a 2pm y la tarde de 2pm a 6pm. Al leer se ordenan por
`desde`; escritos a mano, sin `hasta` son un solo día y sin `parte`, el día
entero. Un archivo sin ellos vale como sin feriados ni días libres.

Cada foco de `focos` tiene un `id` único, un `nombre` y su `orden` de
prioridad: los ids de lo marcado en él, del n.º 1 al último. Los entregables
lo nombran por su id. Siempre hay al menos uno: un archivo sin la lista (o con
ella vacía) recibe uno llamado «Foco», y lo que un archivo de antes marcaba con
`"enFoco": true` pasa al primero al leerlo. Lo que está marcado lo dicen los
entregables (`focos`); `orden` solo dice en qué lugar va cada uno, y al leer
se pone al día con eso: un foco sin `orden` (los de antes) lo recibe en el
orden del árbol, y uno que no cuadra pierde lo que no está marcado y suma al
final lo que falta. Cuál es el activo y si está puesto es de la pantalla, no
del archivo.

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
| Horas que se pueden elegir en la fecha tentativa y cómo se escribe; cómo se escribe un rango de días (`formatoDeDias`) | `lib/fechas.js` |
| Formato de las notas y ayudas para escribirlas | `lib/notas.js` |
| Qué entra en la suma de una rama y en el resumen; cuándo algo está bloqueado | `lib/sumas.js`, función `derivar` |
| Cuál es la estimación inicial de una hoja y cuándo se fija | `lib/reglas.js`, funciones `estimacionDe` y `estimacionAlCambiarDias` |
| Cómo se calcula la duración: qué va en fila y qué en paralelo | `lib/reglas.js`, funciones `duracionDeHoja`, `duracionDeRama` y `aporteDeRama` |
| Qué es un día hábil y cuántos hay entre dos momentos | `lib/fechas.js`, función `diasHabilesEntre` |
| Qué medias jornadas se trabaja con feriados y días libres; cómo se cuentan y se avanzan días hábiles sobre ellas; tope de una cuenta | `lib/calendario.js`, constante `TOPE_DE_DIAS` |
| Días de cada tamaño y su nombre | `lib/reglas.js`, constantes `TAMANOS` y `ETIQUETA_DE_TAMANO` |
| Cuándo el detalle ofrece el tamaño | `public/vista-gestion.js`, función `campoDeTamano` |
| Cuándo empieza y termina cada cosa en el Gantt, cuándo se alarga una rama por su tamaño, qué es un descuadre y un cruce | `lib/gantt.js`, función `programar` |
| Qué días dibuja el Gantt (desde cuándo, el margen y el tope de cada escala), cuánto mide un día en cada escala, dónde cae una hora dentro del día y qué dice la cabecera | `lib/escala.js`, constante `ESCALAS` y función `rangoDelGantt` |
| Qué filas tiene el Gantt en cada modo y en qué orden; qué dice el globo de una barra, cada descuadre y cada cruce; cuántos cruces cuenta | `lib/filas-gantt.js`, funciones `filasPorEntregable`, `gruposPorPersona` y `globoDeBarra` |
| Cómo se dibujan las barras del Gantt, sus etiquetas y su leyenda; alto de fila y ancho de la columna de nombres | `public/vista-gantt.js` y, en `public/estilos.css`, las reglas `.gantt-*` (las medidas deben coincidir) |
| Cuándo algo llega a su fecha, llega justo o no llega | `lib/plazo.js`, función `plazosDe` |
| Qué entra en un repaso, qué se anota y cómo se reparte el cambio entre avance, reestimación y alcance | `lib/repaso.js` |
| Qué dependencias son válidas; validación del archivo | `lib/arbol.js` |
| Qué se copia y qué se reinicia al duplicar | `lib/arbol.js`, función `duplicar` |
| Qué es privado y cómo queda el documento al ocultarlo | `lib/privado.js` |
| Dónde va la barra entre grupos de raíces, también con raíces ocultas | `lib/separadores.js`, función `raicesConBarraEncima` |
| Qué se puede deshacer, cuántos pasos se recuerdan y qué cambios seguidos son un solo paso | `lib/historial.js` |
| Cuándo se hace la copia del día y cuántas se conservan | `servidor/almacen.js`, constante `COPIAS_QUE_SE_CONSERVAN` |
| Qué dice la Ayuda | `public/vista-ayuda.js`, constante `SECCIONES` |
| Qué muestra cada filtro y cómo busca la búsqueda | `lib/filtros.js` |
| En qué orden ofrece el buscador de «Depende de» y «Padre» y qué coincide | `lib/buscador.js`, funciones `ordenarPorCercania` y `buscarEntre`; cuántos pinta, `public/buscador.js`, constante `TOPE` |
| Nombres de foco válidos; qué pasa al renombrar o eliminar un foco (el último no se elimina) y al quitar sus marcas; cómo se lee un archivo sin focos o con `enFoco` | `lib/focos.js` |
| Orden de prioridad de cada foco: dónde entra lo recién marcado, cómo se cierra la numeración, cómo se lee un archivo sin orden, cómo se reordena | `lib/focos.js`, funciones `marcar`, `alinearOrdenes`, `conLista`, `ordenDelFoco` y `moverEnElOrden` |
| Qué dice «Prioridades…» y lo que copia: qué necesita antes cada enfocado y en qué orden, qué incluye, cómo se escriben responsables y fecha, y el Markdown | `lib/prioridades.js` |
| Cómo se resalta lo marcado con el foco puesto | `public/piezas.js`, función `estaResaltado`, y en `public/estilos.css`, las reglas `.fila.enfocada`, `.nodo.enfocado` y `.gantt-fila.enfocada` |
| Qué se ve con el foco puesto (lo marcado en el foco activo y lo que cuelga de ello, lo que lo bloquea, y sus ancestros de contexto) | `lib/filtros.js`, funciones `idsDelFoco`, `dependenciasDelFoco` y `alcanceDelFoco` |
| Qué no se puede hacer con el foco puesto | `public/piezas.js`, función `motivoParaNoReorganizar`, y `public/app.js`, constante `REORGANIZAN` |
| Cuándo se quita solo el foco; qué foco pasa a ser el activo si el suyo deja de existir | `public/app.js`, funciones `revisarFoco` y `recalcular` |
| Orden de la lista «Para empezar» | `lib/filtros.js`, función `ordenarParaEmpezar` |
| Qué hace falta para terminar un entregable y cuál es su cadena más larga | `lib/camino.js`, funciones `pendientesNecesarios` y `caminoHasta` |
| Nombres de persona válidos; qué pasa al renombrar o eliminar; qué cuenta como carga de una persona; cuándo se avisa de una persona repetida en trabajos paralelos | `lib/personas.js` |
| Qué personas muestra cada entregable | `lib/sumas.js`, función `derivar` |
| Nombres y colores de tag válidos; qué pasa al cambiar o eliminar un tag; qué colores ofrece la paleta y en qué orden se proponen para un tag nuevo | `lib/tags.js`, constante `PALETA` |
| Cómo se ve la barra entre grupos de raíces | `public/estilos.css`, variable `--barra-de-grupos` |
| Cuánto tiñe un tag la fila y la tarjeta, y el gris de lo que no tiene tag | `public/estilos.css`, reglas `.fila` y `.nodo`, y variable `--sin-tag` |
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
  espera hasta que se da por terminada. Su detalle lo recuerda junto a la
  casilla «Hecho».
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
  quedan, descontando los feriados del Calendario. «Necesita» es su duración o, si es más larga, la cadena de lo que
  tiene que esperar. Con eso el plazo dice si llega, si llega justo (menos de un
  día hábil de margen), si no llega, si ya pasó o si no se sabe porque faltan
  hojas por definir. Es un mínimo: no sabe cuándo se empieza ni mira los días
  libres de las personas.
- Un día hábil va de lunes a viernes, de 9am a 6pm; la mañana (hasta las 2pm) y
  la tarde valen medio día cada una. De hoy cuenta lo que queda de jornada. Un
  feriado quita lo que cubre (el día o media jornada) para todos. Un día libre
  de una persona solo lo quita para lo que tiene asignado, y con varias
  personas asignadas el trabajo avanza mientras alguna esté.
- El **Gantt** pone en el tiempo lo pendiente y cuenta lo mismo que la
  duración: lo paralelo empieza a la vez y lo que va en fila espera a que
  termine lo paralelo más largo, y luego va uno detrás de otro en el orden del
  árbol. Una rama paralela es un bloque con su propia fila. Lo que espera a
  algo empieza cuando ese algo termina, aunque eso lo adelante en la fila.
  Nada empieza antes de su `inicio` (ni del de sus ancestros). Cada hoja avanza
  con los feriados y los días libres de sus personas.
- En el Gantt una hoja sin días se dibuja con lo que dice su tamaño, como
  estimada; sin tamaño no mide nada. Una rama a la que le falta definir algo y
  tiene tamaño se alarga hasta su inicio más su tamaño, con un tramo estimado:
  lo que la espera, y la fila si va en fila, empieza después. Si lo que cuelga
  de ella ya termina más tarde, «no cabe». Con todo definido, el tamaño no
  cuenta.
- El Gantt avisa de **descuadres**: una rama que no cabe en su tamaño, algo que
  termina después de su fecha tentativa y algo con inicio propio que arranca
  otro día más tarde por la fila, por esperar a algo o por el inicio de arriba
  (no por saltar días no hábiles). Y de **cruces**: dos hojas con días de una
  misma persona que se pisan. Las estimadas por tamaño no cruzan.
- La vista Gantt programa siempre el documento a la vista entero (sin lo
  privado, si está oculto): los filtros, la búsqueda, la persona, el foco
  y el plegado solo esconden filas, nunca cambian una fecha. Lo hecho y lo despriorizado no
  salen.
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
  privada como su raíz nueva. Lo que sale de una raíz privada (al volverlo raíz
  o al colgarlo de una que no lo es) deja de ser privado, y la página lo avisa,
  sin nombres.
- El **separador** también es solo de una raíz, y al colgarla de otro
  entregable (o meterla un nivel) lo pierde. Una raíz a la vista lleva la barra
  encima si alguna raíz entre la anterior a la vista (incluida) y ella, en el
  orden real del documento, tiene separador; la primera a la vista nunca la
  lleva. Con «Ocultar privadas» la regla mira el documento entero, pero solo
  dice dónde va la barra.
- Con «Ocultar privadas» puesto, la página trabaja como si lo privado no
  existiera: no suma, no dura, no carga a nadie y no bloquea, así que lo que
  esperaba a algo privado se ve como si no esperara a nada. Lo que se copia y
  se exporta en ese momento tampoco lo trae. Sin ponerlo, todo sale entero.
- Los cambios se hacen siempre sobre todos los datos. Con lo privado oculto,
  cambiar las dependencias de un entregable conserva las que apuntan a algo
  oculto. Subir, bajar y meter un nivel pasan de largo a los hermanos que no
  se ven, sea por «Ocultar privadas», por un filtro, por la búsqueda, por la
  persona o por «Solo pendientes»: el hermano
  anterior o siguiente es el que está a la vista.
- Deshacer y rehacer cambian el documento entero por el de antes o el de
  después; la revisión que usa el servidor para detectar otras pestañas nunca
  retrocede. Crear un entregable, escribir su nombre y moverlo con el teclado
  es un solo paso, aunque entre medias se pase con Tab por sus otros campos, y
  si se descarta por quedar vacío no deja rastro. Si entre medias se hizo otro
  cambio (moverlo con ↑ ↓ o con «Padre», o cambiar un campo y devolverlo a como
  estaba), el descarte es un paso más, y deshacerlo lo trae de vuelta vacío.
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
public/        la página: app.js (estado, guardado y barra), vista-gestion.js, vista-mapa.js, vista-gantt.js, vista-personas.js, vista-focos.js, vista-prioridades.js, vista-tags.js, vista-calendario.js, vista-nota.js, vista-repaso.js, vista-ayuda.js, buscador.js, piezas.js y dom.js
test/          pruebas con el runner de Node
ejemplo/       datos inventados para probar
datos/         tus datos y sus copias diarias en datos/copias/ (ignorada por git)
```
