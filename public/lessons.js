// Lecciones y módulos. Las preguntas de examen viven en src/quiz.js: el navegador nunca las recibe con la respuesta.
export const LESSONS = {
  presupuesto: {
    title: "Presupuesto",
    text: "Es un plan para tu plata: antes de gastar, decidís cuánto va a cada cosa.",
    example: "Con $50.000 podés separar $25.000 para gastos, $15.000 para ahorrar y $10.000 para darte un gusto.",
  },
  necesidad: {
    title: "Necesidad o deseo",
    text: "Una necesidad es algo que hace falta. Un deseo es algo que querés, pero que puede esperar.",
    example: "Antes de comprar, preguntate: ¿lo necesito o lo quiero? Si lo querés, quizás conviene esperar una semana y ver si te sigue importando.",
  },
  primero: {
    title: "Primero ahorrá, después gastá",
    text: "Cuando cobrás, separá el ahorro antes de empezar a gastar. Si esperás a ver qué sobra, casi nunca sobra nada.",
    example: "Si el día 5 separás $10.000 apenas te llega la transferencia, al final del año juntaste $120.000.",
  },
  meta: {
    title: "Meta de ahorro",
    text: "Ahorrar es más fácil con un objetivo claro: qué querés, cuánto cuesta y para cuándo lo querés.",
    example: "Una bici de $240.000 ahorrando $20.000 por mes te lleva 12 meses. Si ganás premios, llegás antes.",
  },
  imprevistos: {
    title: "Fondo para imprevistos",
    text: "Es plata guardada para cosas que no esperabas: se rompe algo, perdés algo o un mes cobrás menos.",
    example: "Si un mes te descuentan por una nota baja, tu fondo te ayuda a no quedarte sin nada para gastar.",
  },
  deuda: {
    title: "Deuda",
    text: "Tener una deuda es deber plata: usaste algo que todavía no pagaste. Casi siempre termina costando más.",
    example: "En esta app, si tus costos superan tu mensualidad, quedás debiendo y se descuenta en la transferencia siguiente.",
  },
  inflacion: {
    title: "Inflación",
    text: "Hay inflación cuando casi todos los precios suben. Con la misma plata, cada vez comprás menos cosas.",
    example: "Si un alfajor sale $1.000 y los precios suben 10%, pasa a $1.100. Con $10.000 ya no te alcanza para 10 alfajores. Por eso tu mensualidad sube todos los meses: no es un premio, es para que puedas comprar lo mismo que antes.",
  },
  comparar: {
    title: "Comparar precios",
    text: "La misma cosa puede costar distinto en lugares distintos. Comparar antes de comprar es ganar plata sin trabajar más.",
    example: "Si un juego sale $30.000 en un lugar y $25.000 en otro, comparando te ahorraste $5.000: lo mismo que un premio por una buena nota.",
  },
  invertir: {
    title: "¿Qué es invertir?",
    text: "Invertir es poner tu plata a trabajar para que genere más plata, en lugar de dejarla quieta en un cajón.",
    example: "En vez de guardar $10.000 en un cajón, ponerlos en algo que dentro de un mes te devuelva $10.200.",
  },
  interes: {
    title: "Interés",
    text: "Es lo que te pagan por prestar tu plata. Y también lo que pagás vos si pedís plata prestada.",
    example: "Si prestás $10.000 al 3% por mes, al mes te devuelven $10.300: tus $10.000 más $300 de interés.",
  },
  compuesto: {
    title: "Interés compuesto",
    text: "Los intereses también ganan intereses. Al principio crece poquito, pero con el tiempo cada vez más rápido, como una bola de nieve.",
    example: "Probalo en el simulador de abajo: poné 36 meses y mirá cómo la parte verde crece cada vez más.",
  },
  plazofijo: {
    title: "Plazo fijo",
    text: "Le dejás plata al banco por un tiempo fijo, por ejemplo 30 días, y te la devuelve con interés. No la podés sacar antes.",
    example: "Si no vas a usar tu ahorro por un mes, un plazo fijo lo hace trabajar mientras tanto.",
  },
  acciones: {
    title: "Acciones",
    text: "Comprar una acción es ser dueño de un pedacito de una empresa. Si a la empresa le va bien, tu pedacito puede valer más; si le va mal, puede valer menos.",
    example: "Si la empresa que hace tus galletitas favoritas vende cada vez más, sus dueños (los que tienen acciones) ganan.",
  },
  bonos: {
    title: "Bonos",
    text: "Con un bono le prestás plata a un gobierno o a una empresa, y te la devuelven con interés en fechas que se saben de antemano.",
    example: "Es parecido a un plazo fijo, pero en vez de prestarle al banco le prestás a otro.",
  },
  fci: {
    title: "Fondo común de inversión",
    text: "Mucha gente junta su plata y un equipo de expertos la invierte en varias cosas a la vez.",
    example: "Con poca plata, como tu ahorro del mes, podés tener un poquito de muchas inversiones distintas.",
  },
  riesgo: {
    title: "Riesgo y rendimiento",
    text: "Lo que puede darte más ganancia, también puede salir peor. Lo más seguro suele ganar menos.",
    example: "Una alcancía no tiene riesgo pero no gana nada. Una acción puede ganar mucho o perder. Ninguna es mejor siempre: depende de para qué es la plata.",
  },
  diversificar: {
    title: "Diversificar",
    text: "Es no poner todos los huevos en la misma canasta: repartir la plata en distintas inversiones.",
    example: "Si ponés todo en una sola cosa y le va mal, perdés mucho. Si repartís, lo que va bien compensa lo que va mal.",
  },
  paciencia: {
    title: "Paciencia y largo plazo",
    text: "Las inversiones necesitan tiempo. Un día pueden bajar y otro subir; lo que importa es el resultado de muchos meses o años.",
    example: "Si cada vez que algo baja un poco lo vendés asustado, perdés. Los que esperan suelen ver crecer su plata.",
  },
  ipc: {
    title: "¿Qué es el IPC?",
    text: "Imaginá un changuito con lo que compra una familia: pan, leche, ropa, boletos, remedios. Cada mes el INDEC, la oficina de estadísticas del país, mira cuánto cuesta. El IPC dice cuánto subió ese changuito.",
    example: "Si el changuito costaba $100.000 y ahora $102.000, el IPC fue 2%. Entonces tu mensualidad también sube 2%. No es el precio del dólar ni lo decide un banco.",
  },
  porcentajes: {
    title: "Calcular porcentajes",
    text: "Un porcentaje es una parte de 100. El 10% de algo es dividirlo por 10; el 1% es dividirlo por 100.",
    example: "El 10% de una mensualidad de $50.000 es $5.000. El 20% es el doble: $10.000.",
  },
  real: {
    title: "Rendimiento real",
    text: "Lo que de verdad ganás es lo que rinde tu inversión menos la inflación. Si rinde 3% y la inflación es 2%, ganaste cerca de 1% de verdad.",
    example: "Si tu inversión rinde 2% y los precios suben 3%, tenés más pesos pero comprás menos cosas: en realidad perdiste.",
  },
  tipocambio: {
    title: "Tipo de cambio",
    text: "Es cuántos pesos hacen falta para comprar un dólar. Para pasar pesos a dólares dividís por el tipo de cambio; para pasar dólares a pesos, multiplicás.",
    example: "Con el dólar a $1.600, $48.000 son US$ 30 (48.000 ÷ 1.600).",
  },
  regla72: {
    title: "La regla del 72",
    text: "Un truco para saber en cuánto tiempo se duplica tu plata: dividí 72 por la tasa. Al 6% por año, se duplica en unos 12 años.",
    example: "Al 3% mensual, un ahorro se duplica en unos 24 meses (72 ÷ 3).",
  },
  cuotas: {
    title: "El costo de las cuotas",
    text: "Comprar en cuotas parece barato, pero hay que sumar todas las cuotas y compararlas con el precio de contado. Ojo: con inflación, las cuotas sin interés a veces convienen.",
    example: "Un juego de $60.000 de contado o 6 cuotas de $12.000: en cuotas pagás $72.000, o sea $12.000 más (20%).",
  },
  monedas: {
    title: "Pesos y dólares",
    text: "Cada país tiene su moneda. En Argentina mucha gente ahorra en dólares porque con la inflación el peso pierde valor.",
    example: "El precio del dólar en pesos cambia: un día está más caro y otro más barato. Por eso también tiene su riesgo.",
  },
};

export const MODULES = [
  { id: "m1", title: "Primeros pasos con la plata", level: "Nivel 1 · Inicial", cards: ["presupuesto","necesidad","primero","meta","comparar"] },
  { id: "m2", title: "Cuidar la plata", level: "Nivel 2 · Básico", cards: ["imprevistos","deuda","inflacion","ipc","interes"] },
  { id: "m3", title: "Hacer crecer la plata", level: "Nivel 3 · Intermedio", cards: ["invertir","compuesto","plazofijo","riesgo","paciencia"] },
  { id: "m4", title: "Dónde invertir", level: "Nivel 4 · Avanzado", cards: ["acciones","bonos","fci","diversificar","monedas"] },
  { id: "m5", title: "Hacer las cuentas", level: "Nivel 5 · Experto", cards: ["porcentajes","real","tipocambio","regla72","cuotas"] },
];
