// Separadores entre raíces: una barra debajo de una raíz para agrupar a la
// vista las raíces que van juntas. No cuentan en nada. Módulo puro.
//
// La marca (`separador`) es de una raíz, pero la barra se dibuja encima de la
// raíz que viene después: así un grupo sigue separado aunque la raíz marcada
// no se vea por un filtro, por «Solo pendientes» o por «Ocultar privadas».

/**
 * Las raíces a la vista que llevan la barra encima.
 *
 * Una raíz a la vista la lleva si alguna raíz entre la raíz a la vista
 * anterior (incluida) y ella (excluida), en el orden del documento completo,
 * tiene `separador`. La primera raíz a la vista nunca la lleva, y tras la
 * última no se dibuja nada.
 *
 * `lista` tiene que ser la lista completa, con lo oculto: con «Ocultar
 * privadas» las raíces privadas no están en el documento que se muestra, y
 * sus separadores también tienen que agrupar. Lo devuelto son solo ids de
 * `aLaVista`, así que no dice nada de lo oculto más allá de dónde va la barra.
 *
 * @param {{id: string, padre: string|null, separador?: boolean}[]} lista los entregables del documento completo
 * @param {Iterable<string>} aLaVista ids de lo que se ve; lo que no sea raíz no cuenta
 * @returns {Set<string>}
 */
export function raicesConBarraEncima(lista, aLaVista) {
  const seVe = new Set(aLaVista);
  const conBarra = new Set();
  let hayAnterior = false;
  let barraPendiente = false;
  for (const raiz of lista) {
    if (raiz.padre !== null) continue;
    if (seVe.has(raiz.id)) {
      if (hayAnterior && barraPendiente) conBarra.add(raiz.id);
      hayAnterior = true;
      barraPendiente = false;
    }
    if (raiz.separador === true) barraPendiente = true;
  }
  return conBarra;
}
