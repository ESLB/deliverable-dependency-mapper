// Diálogo de Ayuda: qué hace el programa y cómo se usa, para consultar. A la
// izquierda las secciones; a la derecha, la elegida.
//
// Arriba está el contenido y abajo cómo se pinta, para poder corregir el texto
// sin tocar lo demás. El texto se escribe con el mismo formato mínimo que las
// descripciones (ver lib/notas.js): `**negrita**`, viñetas con «- » (dos
// espacios más por nivel) y una línea en blanco entre párrafos. Lo que dice
// tiene que ser verdad respecto al código: las definiciones y las cifras que
// ya están en lib/ se toman de ahí, y la leyenda se dibuja con las mismas
// piezas y clases que la página, para que no se desactualice.

import { ETIQUETA_DE_HORA, HORAS, componerFecha, momentoLocal } from '/lib/fechas.js';
import { TOPE_DE_PASOS } from '/lib/historial.js';
import { partesDeLinea } from '/lib/notas.js';
import { CRITICIDAD_RAIZ_NUEVA, DEFINICION_CRITICIDAD, DEFINICION_URGENCIA, ETIQUETAS, ETIQUETA_DE_TAMANO, TAMANOS } from '/lib/reglas.js';
import { PALETA } from '/lib/tags.js';
import { h, pintarEn } from './dom.js';
import { MARCA_DE_FOCO, MARCA_POR_DEPENDENCIA, chipsDePersonas, fechaQueMostrar, lineaDeFecha, notaConFormato, pastillaDeCriticidad, senalDeFoco } from './piezas.js';
import { piezaDeLeyenda } from './vista-gantt.js';

const HORAS_DE_FECHA = HORAS.map((hora) => ETIQUETA_DE_HORA[hora]).join(', ').replace(/, ([^,]*)$/, ' o $1');

/** "Mínimo (≈ 1 semana) a Grande (≈ 10 meses)": el menor y el mayor de los tamaños. */
const TAMANOS_DE_AYUDA = [Object.keys(TAMANOS)[0], Object.keys(TAMANOS).at(-1)].map((tamano) => ETIQUETA_DE_TAMANO[tamano]).join(' a ');

// ---------------------------------------------------------------------------
// Contenido
// ---------------------------------------------------------------------------
//
// Cada sección tiene un `id`, un `titulo` y sus `bloques`, en orden. Un bloque es:
// - un texto con formato;
// - `{leyenda: [[pieza, texto], …]}`: una pieza de la página (ver PIEZAS) con lo que significa;
// - `{atajos: título, filas: [[teclas, qué hace], …]}`: una tabla de atajos. En
//   las teclas, «+» une las que se pulsan a la vez, y « o » y « / » separan alternativas;
// - `{archivoDeDatos: true}`: dónde está el archivo de datos.

export const SECCIONES = [
  {
    id: 'que-es',
    titulo: 'Qué es',
    bloques: [
      `Un mapa del trabajo pendiente. Cada cosa que hay que entregar es un **entregable**, y los entregables forman un árbol: qué es crítico, qué falta definir, cuánto esfuerzo falta y si llega a su fecha.

- **Raíz**: no cuelga de nada. Un proyecto, un objetivo grande.
- **Rama**: tiene entregables que cuelgan de ella, sus hijos.
- **Hoja**: no tiene hijos. Es el trabajo que de verdad se hace.

Los **días** se anotan en las hojas, y son los que les **faltan**: se ponen al día a medida que se avanza. Una hoja sin días es **no definida**: no suma, solo se cuenta.

Las ramas no se estiman: **suman** lo que les falta a sus hojas pendientes. Los días que se le pongan a una rama son un objetivo y no entran en la suma.

Arriba de todo, el resumen: días confirmados, hojas no definidas y ramas con el desglose incompleto de todo lo pendiente y, al lado, solo de lo que tiene criticidad Alta.`,
    ],
  },
  {
    id: 'vistas',
    titulo: 'Gestión y Mapa',
    bloques: [
      `- **Gestión** es donde se trabaja: una tabla-árbol en la que se crea, se ordena y se edita.
- **Mapa** dibuja el mismo árbol de izquierda a derecha, con las dependencias como flechas: A → B quiere decir que B espera a A. Sirve para ver el conjunto y qué bloquea a qué. Las tarjetas no se editan ni se mueven: lo seleccionado se edita en el detalle.

El **detalle** del entregable seleccionado va a la derecha (debajo, si la ventana es estrecha) y es el mismo en todas las vistas, también en el Gantt. Arriba, lo que más se consulta: si está hecho o despriorizado, personas, tag, descripción, dependencias y padre. El resto está en el plegable «Criticidad, urgencia, días y fechas».

Para que no distraiga, **»** en su cabecera lo esconde y la tabla o el mapa ocupan todo el ancho; la pestaña **« Detalle** del borde lo vuelve a mostrar. Se recuerda al recargar.

En el Mapa, un clic en una tarjeta la selecciona y muestra su detalle; un clic en el fondo quita la selección. Un **doble clic**, o «Ver en Gestión» en el detalle, lleva al entregable en Gestión. Se arrastra para moverse, **Ctrl + rueda** acerca o aleja, y «Ver todo» lo encuadra entero.

Las vistas comparten el resumen y lo que decide qué se ve. Gestión y el Gantt comparten las ramas plegadas; el Mapa recuerda las suyas.`,
    ],
  },
  {
    id: 'gantt',
    titulo: 'Gantt',
    bloques: [
      `El **Gantt** pone en el tiempo lo pendiente: cuándo empezaría y terminaría cada cosa, desde hoy. Es de **solo lectura**: un clic en una fila la selecciona y muestra su detalle, donde se corrigen sus días, su inicio o su tamaño, y el Gantt se pone al día solo. No se arrastra nada.

Cuenta igual que la **duración**: en cada nivel, lo paralelizable arranca a la vez al principio y lo demás hace fila detrás de lo paralelo más largo, uno tras otro en el orden del árbol. Las raíces también hacen fila entre sí, salvo las marcadas como paralelizables. Lo que espera a algo empieza cuando ese algo termina, y nada empieza antes de su **Inicio** ni del de sus ancestros. Cada hoja avanza con los feriados y los días libres de sus personas.`,
      {
        leyenda: [
          ['gantt-definida', 'Hoja con días: dura lo que le falta.'],
          ['gantt-estimada', 'Hoja sin días, dibujada con su **tamaño**. Es una idea a ojo para ver el conjunto: no es una fecha ni promete nada.'],
          ['gantt-sin-definir', 'Hoja sin días ni tamaño: no se sabe cuánto dura. Se marca donde empezaría.'],
          ['gantt-rama', 'Rama: de lo primero a lo último que cuelga de ella. Si le falta definir algo y tiene tamaño, se alarga hasta él (lo rayado), y lo que la espera empieza después.'],
          ['gantt-rombo', 'Fecha tentativa.'],
          ['gantt-descuadre', 'Lo que no cuadra, en rojo.'],
        ],
      },
      `Los **descuadres** llevan una etiqueta roja junto a la barra:

- **Pasa de su fecha**: termina después de su fecha tentativa.
- **No cabe en su tamaño**: lo que cuelga de una rama termina después de lo que dice su tamaño.
- **Empieza tarde**: tiene Inicio propio, pero arranca otro día más tarde porque hace fila, espera a algo o manda un inicio de arriba. Una bandera marca su inicio.

**Por persona** junta las hojas de cada una (las que no tienen a nadie, al final), por orden de inicio, con sus días libres sombreados. Un **cruce** es una persona en dos hojas que se pisan; solo cuenta entre hojas con días. Se resuelve haciendo que una espere a la otra (en «Depende de») o poniéndole un Inicio.

- **Escala**: Días, Semanas o Meses. La escala y el modo se recuerdan.
- **Al pasar el ratón**, al tocar o con el foco en un nombre, un globo dice exactamente cuándo: las fechas, los días hábiles, las personas, por qué empieza ahí y lo que no cuadra. También dicen su fecha la línea de hoy, los cortes de repaso (de puntos), el rombo y los feriados.
- Las filas son las de Gestión, con sus filtros y su plegado, pero solo lo pendiente. Los filtros solo esconden filas: las fechas se calculan con todo.`,
    ],
  },
  {
    id: 'crear',
    titulo: 'Crear y ordenar',
    bloques: [
      `- **+ Raíz** crea una raíz; **+ hijo**, en una fila (o **Ctrl+Intro** en cualquiera de sus campos), un hijo de ese entregable. Nace sin nombre, con el cursor en él.
- **Intro** en el nombre de una fila, nueva o no: nace otro justo debajo, al mismo nivel, para seguir de corrido. Intro o **Esc** en el nuevo vacío terminan. Para salir del nombre sin crear nada: Tab, ↑ o ↓, o un clic fuera. Con un filtro, una búsqueda o el foco puestos, Intro solo confirma el nombre.
- Lo recién creado que se deja sin nombre y sin tocar desaparece solo al salir de él.
- **Mover** entre hermanos: botones ↑ y ↓ de la fila, o Alt+↑ y Alt+↓.
- **Meter un nivel** (Alt+→): pasa a colgar del hermano de arriba. **Sacar un nivel** (Alt+←): pasa a estar al lado de su padre, justo detrás.
- Al mover y al meter un nivel solo cuentan los hermanos que se ven: con un filtro, una búsqueda o «Solo pendientes», el hermano de arriba es el de arriba a la vista.
- **Cambiar de padre**: campo «Padre» del detalle. Se lleva todo lo que cuelga de él. Se escribe parte del nombre (o de su ruta) y se elige con ↓ ↑ e Intro, o con un clic; sin escribir, sale primero lo más cercano.
- **Duplicar** (en la cabecera del detalle): una copia justo debajo, con todo lo que cuelga de él y sus datos (personas, días, dependencias…). Sirve de **plantilla**: define uno bien y duplícalo para cada caso. La copia nace sin nada hecho, despriorizado ni marcado para el foco, así que la plantilla puede quedarse despriorizada, sin contar.
- **Eliminar** (✕): una hoja se va sin preguntar; con algo colgando se pide confirmación.
- **Deshacer**: Ctrl+Z, o «Deshacer» en el aviso de abajo. **Rehacer**: Ctrl+Mayús+Z o Ctrl+Y. Vale para los últimos ${TOPE_DE_PASOS} cambios de los datos, hasta recargar la página.

Los botones de una fila (+ hijo, ↑, ↓, ⊘, ${MARCA_DE_FOCO.sin} y ✕) aparecen al pasar el ratón por ella o al seleccionarla.

Con el **foco** puesto nada de esto se puede: solo se edita. Quítalo antes (ver «Ver y filtrar»).`,
    ],
  },
  {
    id: 'campos',
    titulo: 'Qué significa cada campo',
    bloques: [
      '**Criticidad**: cuánto importa que salga bien.',
      {
        leyenda: [
          ['criticidad-alta', DEFINICION_CRITICIDAD.alta],
          ['criticidad-media', DEFINICION_CRITICIDAD.media],
          ['criticidad-baja', DEFINICION_CRITICIDAD.baja],
          ['criticidad-heredada', 'Heredada (borde discontinuo). Sin una propia, un hijo hereda la de su padre; con una propia, vale la más alta de las dos.'],
          ['criticidad-sin-definir', `Sin criticidad. Las raíces no heredan: una nueva nace con ${ETIQUETAS[CRITICIDAD_RAIZ_NUEVA]}.`],
        ],
      },
      '**Urgencia**: cuándo tendría que salir. No se hereda.',
      {
        leyenda: [
          ['urgencia-alta', DEFINICION_URGENCIA.alta],
          ['urgencia-media', DEFINICION_URGENCIA.media],
          ['urgencia-baja', DEFINICION_URGENCIA.baja],
        ],
      },
      `- **Días**: en una hoja, los de esfuerzo que le faltan; al cambiarlos queda revisada hoy. En una rama, un objetivo que no se suma.
- **Estimación inicial**: lo que se estimó al principio para una hoja. Se fija sola la primera vez que cambian sus días.
- **Suma**: lo que les falta a las hojas pendientes de la rama, como «34 d confirmados + 3 hojas no definidas». Lo hecho y lo despriorizado van aparte.
- **Desglose incompleto**: a la rama le faltan hojas por identificar. Mientras tanto, su duración es «al menos» y su plazo no se puede asegurar.
- **Paralelizable**: se puede hacer a la vez que lo demás paralelizable. Solo cambia la **duración**: lo que va en fila se suma y, de lo paralelizable, cuenta lo más largo. Una rama marcada se hace entera a la vez que lo demás.
- **Fecha tentativa**: un día y una hora (${HORAS_DE_FECHA}). No cambia ninguna cuenta: dice si **llega**, comparando lo que necesita (su duración o, si es más larga, la cadena de lo que espera) con los días hábiles que quedan. Un día hábil va de lunes a viernes, de 9am a 6pm, sin los feriados del Calendario; los días libres de las personas no se descuentan.
- **Inicio (no antes de)**: el día a partir del cual se puede empezar. Sin él, el Gantt lo pone en cuanto se pueda. Lo heredan los que cuelgan de él (manda el más tardío). No cambia ninguna cuenta.
- **Tamaño**: una idea a ojo para lo que falta definir (una hoja sin días o una rama con algo sin definir), de ${TAMANOS_DE_AYUDA}. Solo sirve para dibujarlo en el Gantt: no entra en sumas ni en «llega / no llega». Se ofrece solo mientras falte definir.
- **Depende de**: lo que tiene que estar hecho antes. Mientras siga pendiente, el entregable y lo que cuelga de él están **bloqueados**. Se agrega como el padre: escribiendo parte del nombre en «Agregar dependencia…»; solo salen las que se pueden agregar.
- **Hecho**: se marca en el detalle, arriba; en la fila, lo hecho va tachado y con ✓. En una rama cubre todo lo que cuelga, así que marcarla pide confirmación. Una rama no queda hecha sola aunque lo estén sus hijos: hay que marcarla.
- **Despriorizado** (en el detalle, o ⊘ en la fila): ya no se tiene que hacer. Sigue en su sitio, pero no suma, no bloquea ni cuenta como hecho. En una rama cubre todo lo que cuelga.
- **Para terminarlo** (en el detalle): todo el esfuerzo necesario, contando lo que espera, y la cadena más larga de hojas que se esperan unas a otras.`,
      {
        leyenda: [
          ['bloqueado', 'Espera a algo pendiente. Al pasar el ratón dice a qué.'],
          ['en-paralelo', 'Paralelizable, y cuenta en paralelo.'],
          ['en-fila', 'Paralelizable, pero espera a algo: hasta entonces cuenta en fila.'],
          ['incompleto', 'Rama con el desglose incompleto.'],
          ['fecha-no-llega', 'Fecha tentativa, bajo el nombre. En rojo si no llega o ya pasó.'],
          ['fecha-justo', 'En naranja si llega justo: menos de un día hábil de margen.'],
          ['hecho', 'Hecho. El nombre va tachado. Solo lo dice: se marca en el detalle.'],
          ['despriorizado', 'Ya no se tiene que hacer. El nombre va en cursiva.'],
        ],
      },
    ],
  },
  {
    id: 'ver',
    titulo: 'Ver y filtrar',
    bloques: [
      `Lo de la barra se suma: se ve lo que cumple todo lo puesto.

- **Filtros**: Todos; Criticidad Alta; Por definir (hojas pendientes sin días y ramas pendientes con el desglose incompleto); Para empezar (hojas pendientes que no esperan a nada, en Gestión como una lista de más a menos urgentes).
- **Buscar**: por nombre, sin distinguir mayúsculas ni tildes. Con varias palabras, tienen que estar todas. Esc la borra.
- **Foco** (el botón «Foco · N», con lo marcado): para trabajar solo con unos pocos. Marca lo que quieras, de cualquier nivel, con ${MARCA_DE_FOCO.sin} en su fila, con Ctrl+. en ella o con «En foco» en su detalle. Lo marcado lleva delante del nombre su número de prioridad en el foco activo («#1»). Al pulsar **Foco** (o Ctrl+Mayús+.) se ve solo lo marcado y lo que cuelga de ello, con sus ancestros atenuados, en las tres vistas, y lo marcado se resalta: una franja azul a la izquierda y el nombre en negrita (en el Mapa, un borde más grueso). Al pulsarlo otra vez, todo. Las marcas se guardan en el archivo. Las sumas, las fechas y el resumen no cambian: solo esconde.
  - **Prioridades** (en el menú ▾ del foco): lo marcado en el activo, en orden, con de dónde cuelga, quién y para cuándo; debajo, lo que **necesita antes** (en el orden en que hay que hacerlo) y lo que **incluye**. Se reordena con ↑ y ↓ o Alt+↑/↓, y **Copiar en Markdown** lo deja listo para pegar. Lo recién marcado entra al final. Cada foco tiene su orden, que solo informa: no cambia fechas ni el árbol.
  - **Varios focos**: la flecha ▾ junto al botón abre su menú. Ahí se elige el foco **activo** (con cuántos tiene marcados cada uno), se quitan de una vez sus marcas, se abren sus **Prioridades…** y, en **Gestionar focos…**, se crean («Hoy», «Pedido de Ana»…), se renombran y se eliminan. Lo que se marca con ${MARCA_DE_FOCO.sin} o Ctrl+. va al activo, y el botón dice su nombre; en el detalle hay una casilla por foco. Un entregable puede estar en varios. Con el foco puesto, cambiar de activo cambia la vista; si el nuevo no tiene nada marcado, el foco se quita.
  - También se ve, con ${MARCA_POR_DEPENDENCIA} junto al nombre, lo pendiente que hace falta antes de poder terminar lo que está en foco: sus dependencias y las de sus ancestros, en cadena. No se marca: deja de verse al hacerse o despriorizarse.
  - Con el foco puesto se cambia todo lo de cada entregable (nombre, estado, días, personas, fechas, marcas…), pero no se reorganiza: para crear, mover, cambiar de nivel o de padre, duplicar o eliminar, quítalo antes.
  - Si se desmarca lo último, o lo seleccionado queda fuera (al deshacer o al seguir un enlace), el foco se quita solo.
- **Persona**: solo lo asignado a esa persona. Aparece cuando hay personas.
- **Solo pendientes**: oculta lo hecho y lo despriorizado.

Con un filtro o una búsqueda, lo que coincide se ve con sus ancestros atenuados, y no se puede plegar.

- **Plegar**: ▾ y ▸ en cada rama, o Ctrl+Espacio en su fila; el de la cabecera «Entregable», o Ctrl+Mayús+Espacio, pliega o expande todo.
- **Personas** (en «Más ▾»): crearlas, renombrarlas y ver cuánto tiene cada una. Se asignan en el detalle y no pasan a lo que cuelga.
- **Tags** (en «Más ▾»): un nombre y un color. Se elige en el detalle y tiñe la fila y la tarjeta del mapa; lo que no tiene tag va en gris tenue. Solo dan color: no cuentan ni pasan a los hijos.
- **Calendario** (en «Más ▾»): los **feriados**, que no se trabajan para nadie, y los **días libres** de cada persona, por días sueltos, rangos o medias jornadas. «Llega / no llega» descuenta los feriados; los días libres solo frenan, en el Gantt, lo asignado a esa persona.
- **Separador debajo** (en el detalle de una raíz, en el plegable): una barra entre esa raíz y la siguiente, para agrupar raíces. Solo se ve.
- **Privada** (en el detalle de una raíz, en el plegable): con **Ocultar privadas** puesto, esa raíz y lo que cuelga de ella no se ven ni cuentan en nada, tampoco en lo que se copia o se exporta. Sirve para compartir la pantalla. El conmutador aparece cuando hay alguna.`,
      {
        leyenda: [
          ['personas', 'Borde continuo: asignada al entregable. Discontinuo: solo está en lo que cuelga de él.'],
          ['tag', 'Fila con el color de su tag.'],
          ['descripcion', 'Tiene descripción: un clic la abre.'],
          ['privada', 'Raíz privada.'],
          ['en-foco', 'Marcado en el foco activo: su número en el orden de prioridad.'],
          ['por-dependencia', 'Con el foco puesto: algo en foco lo espera.'],
        ],
      },
    ],
  },
  {
    id: 'repaso',
    titulo: 'Repaso',
    bloques: [
      `Para poner al día, cada cierto tiempo, cuánto le falta a cada hoja pendiente, y ver si llega a su fecha.

- Lista las hojas pendientes, de la fecha más cercana a la más lejana; las que no tienen fecha, al final.
- Escribe lo que falta y pulsa **Intro**: la hoja queda revisada y pasas a la siguiente. Si sigue igual, Intro o «Sigue igual» la dan por revisada sin tocar el número.
- Debajo, las ramas con fecha y si llegan.
- Arriba, qué cambió desde el último repaso: **avance** (hojas hechas o a las que les falta menos), **reestimación** (a las que les falta más, o que se definieron) y **alcance** (hojas nuevas menos las eliminadas, las despriorizadas y las desglosadas).

Todo se guarda solo. **Terminar repaso** anota además los totales del día, que es contra lo que compara el repaso siguiente. Cerrar sin terminarlo no pierde lo cambiado.`,
    ],
  },
  {
    id: 'compartir',
    titulo: 'Compartir',
    bloques: [
      `- **Copiar resumen** deja en el portapapeles un texto para pegar en un chat o un correo: si llega a su fecha, cuánto trabajo falta y qué está sin definir.
  - El del resumen general cubre todas las raíces, menos las despriorizadas.
  - El del detalle, ese entregable con sus hijos directos.
- **Copiar en Markdown**, en las prioridades del foco (menú ▾ del foco), copia lo marcado en el activo, en su orden, con lo que necesita antes y lo que incluye.
- **Exportar** (en «Más ▾») descarga todo el árbol en Markdown, sin mirar los filtros: el resumen y cada entregable con sus datos y su descripción. Los separadores salen como una línea horizontal.

Con **Ocultar privadas** puesto, ni lo copiado ni lo exportado trae nada privado.`,
    ],
  },
  {
    id: 'atajos',
    titulo: 'Atajos de teclado',
    bloques: [
      'En Mac, Cmd en lugar de Ctrl (para rehacer, Cmd+Mayús+Z: Cmd+Y es del navegador; para plegar, Ctrl+Espacio: Cmd+Espacio es del sistema) y Opción en lugar de Alt. En el nombre de una fila, Opción con las flechas mueve la fila, así que Opción+←/→ ya no salta de palabra en palabra.',
      {
        atajos: 'En la tabla de Gestión',
        filas: [
          ['Intro', 'En un nombre: crea otro justo debajo, al mismo nivel.'],
          ['Intro o Esc', 'En uno recién creado y vacío: lo descarta.'],
          ['Intro', 'En los días: confirma y sale del campo.'],
          ['Ctrl+Intro', 'En cualquier campo de una fila: crear un hijo, como «+ hijo».'],
          ['Tab / Mayús+Tab', 'Campo siguiente / anterior.'],
          ['↑ / ↓', 'En un nombre: pasar al de la fila de arriba o de abajo, que queda seleccionada.'],
          ['Alt+↑ / Alt+↓', 'Mover entre hermanos (fuera de los desplegables y de los días).'],
          ['Alt+→', 'Meter un nivel: pasa a colgar del hermano de arriba que se ve.'],
          ['Alt+←', 'Sacar un nivel: pasa a estar al lado de su padre.'],
          ['Ctrl+Espacio', 'En cualquier campo de una fila: plegar o desplegar su rama. El foco se queda donde está.'],
          ['Ctrl+Mayús+Espacio', 'Plegar todo o desplegar todo.'],
          ['Ctrl+.', 'En cualquier campo de una fila: marcarla o desmarcarla en el foco activo. El foco del teclado se queda donde está.'],
        ],
      },
      {
        atajos: 'En toda la página',
        filas: [
          ['Ctrl+Z', 'Deshacer. En un campo de texto, deshace lo escrito en él (en «Depende de» y «Padre» sin nada escrito, lo que se acaba de elegir).'],
          ['Ctrl+Mayús+Z o Ctrl+Y', 'Rehacer.'],
          ['Ctrl+Mayús+.', 'Poner o quitar el foco: ver solo lo marcado en el activo, o todo.'],
          ['Esc', 'Cerrar un diálogo o un menú («Más», el del foco). En la búsqueda, borrarla. En «Depende de» y «Padre», cerrar la lista; otro Esc sale sin cambiar nada.'],
          ['↑ / ↓', 'En un menú («Más», el del foco), pasar de una opción a otra.'],
        ],
      },
      {
        atajos: 'En las prioridades del foco',
        filas: [
          ['Alt+↑ / Alt+↓', 'Subir o bajar el enfocado en el orden de prioridad.'],
          ['↑ / ↓', 'Pasar al de arriba o al de abajo.'],
        ],
      },
      {
        atajos: 'En la descripción',
        filas: [
          ['Ctrl+B', 'Negrita.'],
          ['Intro', 'En una viñeta, abre la siguiente. En una vacía, la sube un nivel o la quita.'],
          ['Tab / Mayús+Tab', 'En una viñeta, la mete / saca un nivel.'],
        ],
      },
      {
        atajos: 'En el repaso',
        filas: [['Intro', 'En los días: da la hoja por revisada y pasa a la siguiente.']],
      },
      {
        atajos: 'En el mapa',
        filas: [
          ['Ctrl+rueda', 'Acercar o alejar.'],
          ['Rueda / Mayús+rueda', 'Moverse arriba y abajo / a los lados.'],
          ['Intro o Espacio', 'En una tarjeta: seleccionarla y ver su detalle.'],
        ],
      },
      {
        atajos: 'En el Gantt',
        filas: [
          ['↑ / ↓', 'En el nombre de una fila: pasar a la de arriba o la de abajo. El globo dice cuándo va.'],
          ['Intro o Espacio', 'En el nombre de una fila: seleccionarla y ver su detalle.'],
          ['← / →', 'En el nombre de una rama: plegarla o desplegarla.'],
          ['Ctrl+Espacio / Ctrl+Mayús+Espacio', 'En un nombre, «Por entregable»: plegar o desplegar la rama / todo.'],
        ],
      },
    ],
  },
  {
    id: 'datos',
    titulo: 'Tus datos',
    bloques: [
      'Todo se guarda solo, en un archivo de este ordenador. La marca de la barra dice si está «Guardado».',
      { archivoDeDatos: true },
      `- **Nada sale a internet**: el programa solo atiende a este ordenador y la página no pide nada de fuera.
- **Copias diarias**: antes del primer guardado de cada día se copia el archivo, tal como estaba, a la carpeta «copias» que hay a su lado, con la fecha en el nombre. Se guardan las 30 más recientes.
- **Para respaldar** o llevarte tus datos, basta con copiar ese archivo.
- **Para volver a una copia**: detén el programa, pon la copia en lugar del archivo, con el mismo nombre, y arráncalo otra vez.
- Si el archivo cambia por fuera mientras la página está abierta (desde otra pestaña, o a mano), la página deja de guardar para no pisarlo y pide recargar.
- Si el archivo está dañado, la página avisa y no lo toca.
- Lo que es de la pantalla (vista, filtro, el foco activo y si está puesto, plegado, detalle escondido, Ocultar privadas, modo y escala del Gantt) se recuerda en este navegador, no en el archivo. Los focos y sus marcas sí van en el archivo.`,
    ],
  },
];

/** Una fecha de ejemplo, a una semana de hoy, para dibujar una fecha tentativa con su aviso. */
function fechaDeEjemplo(situacion, necesita, habiles) {
  const dentroDeUnaSemana = new Date(Date.now() + 7 * 86_400_000);
  const ahora = momentoLocal(new Date());
  const entregable = { fechaTentativa: componerFecha(momentoLocal(dentroDeUnaSemana).slice(0, 10), 18) };
  return lineaDeFecha(fechaQueMostrar(entregable, { estado: situacion, necesita, habiles, esMinimo: false, porEspera: false }, ahora));
}

const NOMBRES_DE_EJEMPLO = new Map([['ana', 'Ana'], ['luis', 'Luis']]);

/** Las piezas de la leyenda, dibujadas como en la página: mismas funciones y mismas clases. */
const PIEZAS = {
  'criticidad-alta': () => pastillaDeCriticidad({ valor: 'alta', origen: 'propia' }),
  'criticidad-media': () => pastillaDeCriticidad({ valor: 'media', origen: 'propia' }),
  'criticidad-baja': () => pastillaDeCriticidad({ valor: 'baja', origen: 'propia' }),
  'criticidad-heredada': () => pastillaDeCriticidad({ valor: 'alta', origen: 'heredada' }),
  'criticidad-sin-definir': () => pastillaDeCriticidad({ valor: null, origen: null }),
  // En la fila, la urgencia es un desplegable con esta forma.
  'urgencia-alta': () => h('span', { class: 'chip urg-alta' }, ETIQUETAS.alta),
  'urgencia-media': () => h('span', { class: 'chip urg-media' }, ETIQUETAS.media),
  'urgencia-baja': () => h('span', { class: 'chip urg-baja' }, ETIQUETAS.baja),
  bloqueado: () => h('span', { class: 'marca bloqueado' }, 'bloqueado'),
  hecho: () => h('span', { class: 'marca hecho' }, '✓'),
  despriorizado: () => h('span', { class: 'marca despriorizado' }, 'despriorizado'),
  privada: () => h('span', { class: 'marca privado' }, 'privada'),
  'en-foco': () => senalDeFoco(),
  'por-dependencia': () => h('span', { class: 'marca por-dependencia', role: 'img', 'aria-label': 'Lo espera algo en foco' }, MARCA_POR_DEPENDENCIA),
  incompleto: () => h('span', { class: 'marca incompleto' }, 'incompleto'),
  'en-paralelo': () => h('span', { class: 'paralelo-de-fila' }, '∥ en paralelo'),
  'en-fila': () => h('span', { class: 'paralelo-de-fila en-fila' }, '∥ en fila: espera'),
  'fecha-no-llega': () => fechaDeEjemplo('no-llega', 6, 4),
  'fecha-justo': () => fechaDeEjemplo('justo', 4, 4.5),
  descripcion: () => h('span', { class: 'marca con-nota' }, '✎'),
  personas: () => chipsDePersonas({ propias: ['ana'], deAbajo: ['luis'] }, NOMBRES_DE_EJEMPLO),
  tag: () => h('span', { class: 'fila con-tag ayuda-fila-con-tag', style: { '--tag': PALETA[2].color } }, 'Maqueta de la portada'),
  'gantt-definida': () => piezaDeLeyenda('definida'),
  'gantt-estimada': () => piezaDeLeyenda('estimada'),
  'gantt-sin-definir': () => piezaDeLeyenda('sin-definir'),
  'gantt-rama': () => piezaDeLeyenda('rama'),
  'gantt-rombo': () => piezaDeLeyenda('rombo'),
  'gantt-descuadre': () => piezaDeLeyenda('descuadre'),
};

// ---------------------------------------------------------------------------
// Pintado
// ---------------------------------------------------------------------------

/** La sección abierta. Se recuerda mientras dura la página, no al recargar. */
let seccionAbierta = SECCIONES[0].id;

/** Un texto de una línea con su negrita. */
const enLinea = (texto) => partesDeLinea(texto).map((parte) => (parte.negrita ? h('strong', parte.texto) : parte.texto));

/** "Ctrl+Mayús+Z o Ctrl+Y": cada tecla en su <kbd>, con los separadores como texto. */
function teclas(texto) {
  return texto.split(/( o | \/ )/).map((trozo, i) => (i % 2 === 1 ? trozo : trozo.split('+').map((tecla, j) => [j > 0 && '+', h('kbd', tecla)])));
}

function pintarBloque(bloque, { estado }) {
  if (typeof bloque === 'string') return notaConFormato(bloque);
  if (bloque.leyenda) {
    return h(
      'dl',
      { class: 'ayuda-leyenda' },
      bloque.leyenda.map(([pieza, texto]) => h('div', h('dt', PIEZAS[pieza]()), h('dd', enLinea(texto)))),
    );
  }
  if (bloque.atajos) {
    return h(
      'table',
      { class: 'ayuda-atajos' },
      h('caption', bloque.atajos),
      h('tbody', bloque.filas.map(([combinacion, que]) => h('tr', h('th', { scope: 'row' }, teclas(combinacion)), h('td', que)))),
    );
  }
  if (bloque.archivoDeDatos) {
    return h('p', { class: 'ayuda-archivo' }, estado.rutaDeDatos ? h('code', estado.rutaDeDatos) : 'El archivo es datos/entregables.json, en la carpeta del programa, salvo que se arranque con otro.');
  }
  return null;
}

export function pintarAyuda(cuerpo, contexto) {
  const { acciones } = contexto;
  const seccion = SECCIONES.find((s) => s.id === seccionAbierta) ?? SECCIONES[0];
  const abrir = (id) => {
    if (id === seccionAbierta) return;
    seccionAbierta = id;
    pintarAyuda(cuerpo, contexto);
    cuerpo.querySelector('.ayuda-contenido').scrollTop = 0;
  };

  pintarEn(
    cuerpo,
    h('h2', { id: 'ayuda-titulo' }, 'Ayuda'),
    h(
      'div',
      { class: 'ayuda-columnas' },
      h(
        'nav',
        { class: 'ayuda-indice', 'aria-label': 'Secciones de la ayuda' },
        h(
          'ul',
          SECCIONES.map((s) =>
            h('li', h('button', { type: 'button', 'aria-current': s.id === seccion.id ? 'true' : null, onclick: () => abrir(s.id) }, s.titulo)),
          ),
        ),
      ),
      h(
        'section',
        { class: 'ayuda-contenido', 'aria-labelledby': 'ayuda-seccion' },
        h('h3', { id: 'ayuda-seccion' }, seccion.titulo),
        seccion.bloques.map((bloque) => pintarBloque(bloque, contexto)),
      ),
    ),
    h('div', { class: 'dialogo-botones' }, h('button', { type: 'button', onclick: acciones.cerrarAyuda }, 'Cerrar')),
  );
}
