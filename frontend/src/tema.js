// Tema visual: "?tema=academico|sobrio|moderno" lo prueba y lo deja guardado en este
// navegador; "?tema=actual" vuelve al estilo de siempre. Sin elegir nada, queda el actual.
const CLAVE = 'controltech_tema'
const TEMAS = ['academico', 'sobrio', 'moderno']

function temaElegido() {
  try {
    const pedido = new URLSearchParams(window.location.search).get('tema')
    if (pedido === 'actual') { localStorage.removeItem(CLAVE); return null }
    if (TEMAS.includes(pedido)) { localStorage.setItem(CLAVE, pedido); return pedido }
    const guardado = localStorage.getItem(CLAVE)
    return TEMAS.includes(guardado) ? guardado : null
  } catch { return null }
}

const tema = temaElegido()
if (tema) document.documentElement.dataset.tema = tema
