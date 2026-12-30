// Práctica diaria: ejercicios cortos con respuesta y explicación al instante.
// No dan plata, así que pueden viajar al navegador. Las preguntas de examen son otras y viven en src/quiz.js.
import { LESSONS, MODULES } from './lessons.js';

const op = (q, right, ...rest) => ({ q, options: [right, ...rest.slice(0, -1)], right, why: rest[rest.length - 1] });
const vf = (q, right, why) => ({ q, options: ['Verdadero', 'Falso'], right: right ? 'Verdadero' : 'Falso', why, fixed: true });
const num = (q, right, why, unit = '$') => ({ q, right: String(right), why, unit });
const pesos = (n) => `$${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;

/** Preguntas escritas a mano. En `op`, la primera opción es la correcta; la pantalla las mezcla. */
const BANK = {
  presupuesto: [
    op('Te llegan $50.000. ¿Qué hacés primero si armás un presupuesto?', 'Decidir cuánto va a cada cosa', 'Gastar y anotar después', 'Guardar todo y no usar nada', 'El presupuesto se arma antes de gastar: así la plata va a donde vos querés.'),
    vf('Un presupuesto sirve solo para la gente que tiene mucha plata.', false, 'Sirve con cualquier monto. Con poca plata ayuda todavía más.'),
    op('Tu plan decía $10.000 para gustos y ya gastaste $12.000. ¿Qué pasó?', 'Te pasaste $2.000 del plan', 'Ahorraste $2.000', 'El plan se cumplió', 'Gastaste $2.000 más de lo planeado. Ahora toca sacarlos de otra parte.'),
    op('Este mes gastaste menos de lo planeado. ¿Qué conviene hacer con lo que sobró?', 'Sumarlo a tu ahorro o a tu meta', 'Gastarlo rápido', 'Borrar el presupuesto', 'Lo que sobra te acerca a tu meta.'),
  ],
  necesidad: [
    op('¿Cuál de estas es una necesidad?', 'Un abrigo para el invierno', 'Una funda nueva para el celular', 'Una skin para un juego', 'El abrigo hace falta. Lo otro está bueno, pero puede esperar.'),
    op('Ves unas zapatillas geniales y las tuyas están bien. Comprarlas es…', 'Un deseo', 'Una necesidad', 'Una deuda', 'Si las que tenés sirven, las nuevas son un deseo.'),
    vf('Comprar un deseo está siempre mal.', false, 'Está bien darse gustos, si ya cubriste lo que hace falta y entra en tu plan.'),
    op('No sabés si comprar algo. ¿Qué truco ayuda?', 'Esperar una semana y ver si todavía lo querés', 'Comprarlo antes de que se acabe', 'Preguntarle al vendedor', 'Muchas ganas se pasan solas en unos días.'),
    op('Tenés $8.000. Necesitás una carpeta de $6.000 y querés un helado de $4.000. ¿Qué va primero?', 'La carpeta', 'El helado', 'Las dos juntas', 'Primero la necesidad. Te quedan $2.000 para juntar para el helado.'),
  ],
  primero: [
    op('¿Qué quiere decir “primero ahorrá, después gastá”?', 'Separar el ahorro apenas cobrás', 'Ahorrar lo que sobre', 'No gastar nunca', 'Si esperás a que sobre, casi nunca sobra.'),
    vf('Si separás el ahorro el mismo día que cobrás, es más fácil no gastarlo.', true, 'Lo que ya no ves en tu billetera no te tienta.'),
    op('Dos amigos cobran lo mismo. Ana separa $5.000 el primer día y Leo espera a fin de mes. ¿Quién suele juntar más?', 'Ana', 'Leo', 'Los dos igual', 'Ana ahorra seguro. Leo depende de que le sobre.'),
    op('Cobrás el día 5. ¿Cuándo conviene separar el ahorro?', 'El 5', 'El 20', 'El 31, si queda algo', 'Cuanto antes, mejor: el mismo día.'),
  ],
  meta: [
    op('¿Cuál es una buena meta de ahorro?', 'Juntar $60.000 para una pelota, en 4 meses', 'Tener mucha plata', 'Ahorrar algún día', 'Una buena meta dice qué querés, cuánto cuesta y para cuándo.'),
    op('Te falta la mitad de tu meta y ganás un premio. ¿Qué pasa si lo sumás?', 'Llegás antes', 'Llegás más tarde', 'No cambia nada', 'Todo lo que sumás acorta el tiempo.'),
    vf('Si una meta es muy grande, conviene dividirla en partes más chicas.', true, 'Ir cumpliendo partes te muestra que avanzás.'),
  ],
  imprevistos: [
    op('¿Cuál de estos es un imprevisto?', 'Se te rompe la mochila', 'El cumpleaños de tu mamá', 'Las vacaciones de verano', 'El cumpleaños y las vacaciones ya sabés cuándo son. La rotura, no.'),
    vf('Si usaste tu fondo para imprevistos, después conviene volver a llenarlo.', true, 'Así está listo para la próxima.'),
    op('Sale un juego nuevo y no te alcanza. ¿Usás el fondo para imprevistos?', 'No, es para emergencias', 'Sí, para eso está', 'Sí, si es barato', 'Un juego no es una emergencia. Para eso está tu meta de ahorro.'),
    op('¿Dónde conviene tener el fondo para imprevistos?', 'En un lugar seguro y fácil de usar', 'En algo que no puedas sacar por un año', 'Prestado a un amigo', 'Tiene que estar a mano: no sabés cuándo lo vas a necesitar.'),
  ],
  deuda: [
    op('Pedís $1.000 y prometés devolver $1.200. ¿Cuánto te costó pedir?', '$200', '$1.200', 'Nada', 'Devolvés $200 más de lo que recibiste: ese es el costo.'),
    vf('Una deuda desaparece si no la mirás.', false, 'Sigue ahí, y muchas veces crece por los intereses.'),
    op('En esta app, tus costos fueron más grandes que tu mensualidad. ¿Qué pasa?', 'Lo que falta se descuenta el mes siguiente', 'Se borra y empezás de cero', 'Te dan un premio', 'Queda como deuda y baja tu próxima transferencia.'),
    op('Debés plata y te llega un premio. ¿Qué conviene hacer primero?', 'Pagar la deuda', 'Gastarlo', 'Pedir más prestado', 'Cuanto antes la pagás, menos te cuesta.'),
  ],
  inflacion: [
    op('Ayer una gaseosa costaba $2.000 y hoy $2.200. ¿Qué pasó?', 'Subió el precio', 'Tu plata vale más', 'La gaseosa es más grande', 'Es la misma gaseosa y hace falta más plata: eso es inflación, si pasa con casi todo.'),
    vf('Con inflación, $10.000 guardados en un cajón compran cada vez menos.', true, 'Los billetes son los mismos, pero los precios suben.'),
    op('Los precios subieron 10% y tu mensualidad quedó igual. ¿Podés comprar…?', 'Menos cosas', 'Más cosas', 'Lo mismo', 'Todo sale más y vos tenés lo mismo.'),
    op('¿Por qué tu mensualidad se ajusta todos los meses?', 'Para que puedas seguir comprando lo mismo', 'Para darte un premio', 'Porque gastaste menos', 'El ajuste compensa la suba de precios. No es un premio.'),
    op('El mes pasado comprabas 5 figuritas con $5.000. Ahora, con los mismos $5.000, comprás 4. ¿Qué pasó?', 'Subieron los precios', 'Se achicaron los billetes', 'Compraste mal', 'La plata es la misma, pero cada figurita sale más. Eso es inflación.'),
    vf('Si sube solamente el precio de los helados, hay inflación.', false, 'La inflación es cuando suben casi todos los precios, no uno solo.'),
  ],
  comparar: [
    op('Un paquete de 2 alfajores sale $2.400 y uno de 6 sale $6.000. ¿En cuál es más barato cada alfajor?', 'En el de 6', 'En el de 2', 'En los dos igual', 'En el de 2, cada uno sale $1.200. En el de 6, $1.000.'),
    vf('El producto más caro es siempre el mejor.', false, 'A veces pagás la marca. Hay que mirar qué te dan por esa plata.'),
    op('Una oferta dice “llevá 3 y pagá 2”, pero necesitás uno solo. ¿Conviene?', 'No, terminás gastando más', 'Sí, siempre', 'Sí, porque dice oferta', 'Si no te hacen falta los otros, gastás el doble de lo necesario.'),
  ],
  invertir: [
    op('¿En cuál caso estás invirtiendo?', 'Ponés $10.000 para que en unos meses sean más', 'Comprás golosinas por $10.000', 'Guardás $10.000 en un cajón', 'Invertir es poner la plata a trabajar para que genere más.'),
    vf('Guardar plata en una alcancía es invertir.', false, 'La alcancía guarda, pero no hace crecer. Eso es ahorrar.'),
    op('Comprás limones por $3.000, hacés limonada y vendés por $5.000. ¿Cuánto ganaste?', '$2.000', '$5.000', '$8.000', 'A los $5.000 hay que restarles los $3.000 que pusiste.'),
    op('¿Qué plata conviene invertir?', 'La que no vas a necesitar por un tiempo', 'La del colectivo de mañana', 'La que le debés a alguien', 'Invertir lleva tiempo. Lo que necesitás pronto tiene que estar a mano.'),
  ],
  interes: [
    op('Prestás plata y te devuelven un poco más. ¿Cómo se llama ese “poco más”?', 'Interés', 'Inflación', 'Presupuesto', 'El interés es lo que se paga por usar plata de otro.'),
    vf('Si pedís plata prestada, el interés lo pagás vos.', true, 'El que presta cobra interés; el que pide, lo paga.'),
    op('Un banco te paga 2% por mes y otro 3%. Vos ponés la plata. ¿Cuál te da más?', 'El de 3%', 'El de 2%', 'Los dos igual', 'Cuando prestás vos, un interés más alto te da más.'),
  ],
  compuesto: [
    op('Ponés $1.000 al 10% por mes y no sacás nada. ¿Cuánto tenés a los 2 meses?', '$1.210', '$1.200', '$1.100', 'El primer mes tenés $1.100. El segundo ganás 10% de $1.100, o sea $110.'),
    vf('En el interés compuesto, los intereses que ganaste también ganan intereses.', true, 'Por eso crece como una bola de nieve.'),
    op('¿Qué hace que el interés compuesto crezca más?', 'Dejarlo mucho tiempo', 'Sacar la ganancia todos los meses', 'Mirarlo seguido', 'El tiempo es su mejor amigo: cada mes gana sobre un número más grande.'),
    op('Sacás los intereses todos los meses y los gastás. ¿Sigue siendo interés compuesto?', 'No, porque ya no se suman', 'Sí, igual', 'Sí, pero más rápido', 'Para que haya bola de nieve, los intereses tienen que quedarse adentro.'),
  ],
  plazofijo: [
    op('Pusiste plata en un plazo fijo de 30 días. El día 10 la querés sacar. ¿Podés?', 'No, hay que esperar a que termine', 'Sí, cuando quieras', 'Sí, y te dan el doble', 'Por eso se llama “fijo”: aceptás esperar a cambio del interés.'),
    vf('En un plazo fijo sabés desde el principio cuánto te van a devolver.', true, 'La tasa se fija el primer día.'),
    op('¿Para qué plata sirve un plazo fijo de 30 días?', 'Para la que no vas a usar este mes', 'Para la que necesitás mañana', 'Para la que ya gastaste', 'Queda quieta 30 días, así que tiene que ser plata que no te haga falta.'),
    op('El plazo fijo rinde 2% y los precios suben 4%. ¿Ganaste poder de compra?', 'No, los precios subieron más', 'Sí, porque tenés más pesos', 'Quedaste igual', 'Tenés más pesos, pero comprás menos cosas.'),
  ],
  acciones: [
    op('Tenés una acción de una heladería y vende cada vez más. ¿Qué puede pasar con tu acción?', 'Puede valer más', 'Desaparece', 'Te regalan helado', 'Si a la empresa le va bien, su pedacito suele valer más.'),
    vf('Una acción puede bajar de precio.', true, 'Si a la empresa le va mal, tu pedacito vale menos.'),
    op('¿Cuál es la diferencia entre una acción y un plazo fijo?', 'En la acción no sabés cuánto vas a ganar', 'La acción es más segura', 'El plazo fijo te hace dueño del banco', 'El plazo fijo te dice cuánto paga. La acción puede subir o bajar.'),
    op('Una empresa se divide en 100 acciones y tenés 5. ¿Qué parte es tuya?', 'El 5%', 'La mitad', 'El 50%', '5 de 100 es el 5%.'),
  ],
  bonos: [
    op('Con un bono, ¿vos sos…?', 'El que presta la plata', 'El dueño de la empresa', 'El que debe la plata', 'Prestás, y te devuelven con interés.'),
    vf('Un bono dice de antemano en qué fechas te van a pagar.', true, 'Las fechas y los intereses están escritos desde el principio.'),
    op('¿Qué riesgo tiene un bono?', 'Que quien pidió la plata no pueda pagarla', 'Ninguno', 'Que se convierta en acción', 'Si a quien le prestaste le va muy mal, puede no devolverte todo.'),
    op('Una empresa pide plata prestada a mucha gente y promete devolverla con interés. ¿Qué está vendiendo?', 'Bonos', 'Acciones', 'Cuotas', 'Si es un préstamo, es un bono. Si vende pedacitos de la empresa, son acciones.'),
  ],
  fci: [
    op('Tenés poca plata y querés invertir en muchas cosas a la vez. ¿Qué te sirve?', 'Un fondo común de inversión', 'Una sola acción', 'Una alcancía', 'En el fondo juntan la plata de mucha gente y la reparten.'),
    vf('En un fondo común, vos elegís cada día qué comprar.', false, 'De eso se ocupa un equipo de expertos.'),
    op('¿A qué se parece un fondo común de inversión?', 'A una vaquita: cada uno pone y se compra entre todos', 'A un regalo', 'A una deuda', 'Cada uno es dueño de la parte que puso.'),
    vf('Un fondo común de inversión nunca puede perder.', false, 'Depende de en qué invierta. Algunos son muy tranquilos y otros se mueven mucho.'),
  ],
  riesgo: [
    op('Alguien te promete duplicar tu plata en una semana, “sin riesgo”. ¿Qué pensás?', 'Que seguramente es una trampa', 'Que hay que aprovechar', 'Que es lo normal', 'Mucha ganancia, rápida y sin riesgo no existe.'),
    op('Ordenadas de menos a más riesgo:', 'Alcancía, plazo fijo, acciones', 'Acciones, plazo fijo, alcancía', 'Plazo fijo, acciones, alcancía', 'La alcancía no se mueve, el plazo fijo te dice cuánto paga y la acción puede subir o bajar.'),
    vf('Si algo puede darte mucha ganancia, también puede salir peor.', true, 'Riesgo y ganancia van de la mano.'),
    op('Vas a necesitar la plata en un mes. ¿Qué conviene?', 'Algo seguro', 'Algo muy riesgoso', 'Da igual', 'Si algo riesgoso baja justo ese mes, no te da tiempo de esperar a que suba.'),
  ],
  diversificar: [
    op('¿Cuál de estas personas está diversificando?', 'La que reparte entre plazo fijo, bonos y acciones', 'La que pone todo en una empresa', 'La que gasta en muchos negocios', 'Repartir baja el golpe si algo sale mal.'),
    vf('“No pongas todos los huevos en la misma canasta” habla de diversificar.', true, 'Si se cae una canasta, no perdés todos.'),
    op('Tenés $10.000 en cuatro inversiones iguales y una pierde todo. ¿Cuánto te queda?', '$7.500', '$0', '$10.000', 'Cada una tenía $2.500. Perdiste una sola parte.'),
    op('Comprás acciones de tres heladerías. ¿Estás bien diversificado?', 'No mucho: si hace frío, les va mal a las tres', 'Sí, son tres empresas', 'Sí, porque el helado es rico', 'Conviene repartir en cosas que no dependan de lo mismo.'),
  ],
  paciencia: [
    op('Tu inversión bajó un poco esta semana y no necesitás la plata. ¿Qué suele convenir?', 'Esperar tranquilo', 'Vender asustado', 'Poner todo en otra cosa', 'Una semana dice poco. Lo que importa son muchos meses o años.'),
    vf('Las inversiones suben todos los días si las elegís bien.', false, 'Hasta las buenas tienen días malos.'),
    op('¿Quién tiene más tiempo para que su inversión crezca?', 'Alguien de 12 años', 'Alguien de 60 años', 'Los dos igual', 'Empezar temprano es una ventaja enorme.'),
    op('Plantás un árbol y lo desenterrás cada semana para ver si creció. ¿A qué se parece?', 'A vender cada vez que tu inversión baja', 'A diversificar', 'A ahorrar primero', 'Para que crezca hay que dejarlo quieto un tiempo.'),
  ],
  ipc: [
    op('¿Qué mide el IPC?', 'Cuánto subieron los precios', 'Cuánta plata tiene el país', 'El precio del dólar', 'Es el Índice de Precios al Consumidor.'),
    op('¿Quién publica el IPC en Argentina?', 'El INDEC', 'La AFA', 'Tu banco', 'El INDEC es el organismo oficial de estadísticas.'),
    vf('Si el IPC es 2%, todos los precios subieron exactamente 2%.', false, 'Es un promedio: algunas cosas subieron más y otras menos.'),
    op('Un changuito con lo que compra una familia costaba $100.000 y ahora $103.000. ¿De cuánto fue el IPC?', '3%', '103%', '$3.000', 'Subió $3.000, que es el 3% de $100.000. El IPC se dice en porcentaje.'),
    vf('El IPC dice cuánto subió el dólar.', false, 'Mira lo que compran las familias: comida, ropa, boletos, remedios. El dólar es otra cosa.'),
    op('¿Para qué se usa el IPC en tu mensualidad?', 'Para subirla igual que los precios', 'Para descontarte lo que gastaste', 'Para elegir en qué gastar', 'Si los precios suben 2%, tu mensualidad también sube 2%.'),
  ],
  porcentajes: [
    op('¿Cuál es la forma más rápida de sacar el 10%?', 'Dividir por 10', 'Dividir por 100', 'Restar 10', 'El 10% es una de cada diez partes.'),
    vf('El 50% de algo es la mitad.', true, '50 de cada 100 es la mitad.'),
  ],
  real: [
    op('Tu plata creció 5% y los precios subieron 5%. ¿Qué pasó?', 'Podés comprar lo mismo que antes', 'Podés comprar más', 'Perdiste todo', 'Los pesos crecieron igual que los precios.'),
    vf('Si tenés más pesos que antes, seguro ganaste.', false, 'Depende de cuánto subieron los precios.'),
    op('¿Qué inversión fue mejor de verdad?', 'Una que rindió 3% con inflación de 1%', 'Una que rindió 8% con inflación de 9%', 'Las dos igual', 'La primera ganó cerca de 2% real. La segunda perdió.'),
  ],
  tipocambio: [
    op('El dólar pasa de $1.500 a $1.600. ¿Qué pasó?', 'Hacen falta más pesos por cada dólar', 'Hacen falta menos pesos por cada dólar', 'El peso vale más', 'El dólar se puso más caro.'),
    op('Tenés dólares y querés saber cuántos pesos son. ¿Qué cuenta hacés?', 'Multiplicar por el tipo de cambio', 'Dividir por el tipo de cambio', 'Restar el tipo de cambio', 'De dólares a pesos se multiplica. De pesos a dólares se divide.'),
  ],
  regla72: [
    op('¿Para qué sirve la regla del 72?', 'Para saber en cuánto se duplica tu plata', 'Para calcular la inflación', 'Para pasar pesos a dólares', 'Dividís 72 por la tasa y tenés el tiempo aproximado.'),
    vf('Con una tasa más alta, la plata tarda más en duplicarse.', false, 'Al revés: cuanto más alta la tasa, menos tarda.'),
  ],
  cuotas: [
    op('Antes de comprar en cuotas, ¿qué hay que mirar?', 'Cuánto suman todas las cuotas', 'Solo cuánto sale cada cuota', 'El color del envase', 'Una cuota chica puede esconder un total muy grande.'),
    vf('Con inflación, unas cuotas sin interés pueden convenir.', true, 'Pagás el mismo número cuando los pesos ya valen menos.'),
  ],
  monedas: [
    op('¿Qué riesgo tiene ahorrar en dólares?', 'Que su precio puede bajar', 'Ninguno', 'Que se convierta en euros', 'Suele proteger de la inflación, pero su precio también cambia.'),
    vf('Todos los países usan la misma moneda.', false, 'Brasil usa el real; Chile, el peso chileno; Estados Unidos, el dólar.'),
    op('Viajás a Brasil. ¿Qué moneda usan ahí?', 'El real', 'El peso argentino', 'El euro', 'Antes de viajar se cambia plata a la moneda del lugar.'),
    op('¿Por qué los precios de muchas cosas importadas siguen al dólar?', 'Porque se compran en dólares', 'Porque son verdes', 'Porque lo dice el IPC', 'Si el dólar sube, traerlas cuesta más pesos.'),
  ],
};

/** Desafíos: dos pasos o dos temas juntos. Aparecen cuando el tema ya va bien. */
const CHALLENGE = {
  presupuesto: [
    op('Tenés $40.000: la mitad es para gastos fijos y $8.000 para ahorrar. ¿Cuánto te queda para gustos?', '$12.000', '$20.000', '$32.000', 'La mitad es $20.000. Menos $8.000 de ahorro, quedan $12.000.'),
    op('Todos los meses te pasás en “gustos” y te sobra en “salidas”. ¿Qué conviene?', 'Cambiar los montos del plan', 'Dejar de anotar', 'Pedir un adelanto', 'Un presupuesto se corrige: si siempre falla en lo mismo, el plan no era realista.'),
  ],
  necesidad: [
    op('Se rompió tu mochila. Hay una de $30.000 que dura y una de marca de $70.000. ¿Qué parte es un deseo?', 'Los $40.000 de diferencia', 'Los $70.000', 'Nada, porque la necesitás', 'Necesitás una mochila. La marca es un deseo, y cuesta $40.000 más.'),
    op('¿Cuál puede ser necesidad para uno y deseo para otro?', 'Una bicicleta', 'El agua', 'Una skin', 'Para quien va a la escuela en bici es necesidad. Para pasear, puede ser un deseo.'),
  ],
  primero: [
    op('Cobrás $50.000 y separás el 20% el primer día. ¿Cuánto juntás en 3 meses?', '$30.000', '$10.000', '$60.000', 'El 20% de $50.000 es $10.000. Por 3 meses, $30.000.'),
    op('Este mes te subieron la mensualidad $4.000. ¿Qué ayuda más a tu ahorro?', 'Separar parte de esa suba desde el primer día', 'Gastarla toda, porque antes no la tenías', 'Esperar a ver si sobra', 'Lo nuevo es lo más fácil de ahorrar: todavía no te acostumbraste a gastarlo.'),
  ],
  meta: [
    op('Querés algo de $60.000. Ya tenés $15.000 y ahorrás $9.000 por mes. ¿Cuántos meses faltan?', '5', '6', '7', 'Faltan $45.000. Dividido $9.000, son 5 meses.'),
    op('Tu meta es en pesos y para dentro de un año. ¿Qué hay que revisar cada tanto?', 'Si subió el precio', 'Nada, el precio no cambia', 'Solo el color', 'Con inflación el precio sube: quizás tengas que ahorrar un poco más por mes.'),
  ],
  comparar: [
    op('Un jugo de 1 litro sale $1.800 y uno de 1,5 litros sale $2.400. ¿Cuál conviene por litro?', 'El de 1,5 litros', 'El de 1 litro', 'Son iguales', '$2.400 ÷ 1,5 = $1.600 por litro. El otro sale $1.800.'),
    op('Una oferta dice “segunda unidad al 50%”. Cada una sale $4.000. ¿Cuánto te sale cada una si llevás dos?', '$3.000', '$2.000', '$4.000', 'Pagás $4.000 + $2.000 = $6.000. Dividido dos, $3.000 cada una.'),
  ],
  imprevistos: [
    op('Tu fondo tiene $20.000 y arreglar el celular sale $26.000. ¿Qué conviene?', 'Usar el fondo y juntar los $6.000 que faltan', 'Pedir prestados los $26.000', 'Usar la plata de todas tus metas', 'Para eso está el fondo. Te falta poco, y después lo volvés a llenar.'),
    op('Usaste tu fondo de imprevistos. ¿Qué hacés después?', 'Volver a llenarlo de a poco', 'Cerrarlo', 'Olvidarte', 'El próximo imprevisto va a llegar igual.'),
  ],
  deuda: [
    op('Debés $10.000 al 5% por mes y no pagás nada en 2 meses. ¿Cuánto debés, más o menos?', '$11.025', '$10.500', '$10.000', 'El primer mes $10.500. El segundo, 5% más sobre eso: $11.025.'),
    op('Tenés $5.000 y debés $5.000 con interés. ¿Qué conviene primero?', 'Pagar la deuda', 'Ahorrarlos en una alcancía', 'Gastarlos', 'La deuda crece por el interés. Pagarla te ahorra esa plata.'),
  ],
  inflacion: [
    op('Tenés $20.000 en un cajón y los precios suben 10%. ¿Cuánto necesitás ahora para comprar lo mismo?', '$22.000', '$20.000', '$18.000', 'El 10% de $20.000 es $2.000. Hacen falta $22.000 y tenés $20.000.'),
    op('Tu mensualidad subió 5% y los precios subieron 8%. ¿Cómo quedaste?', 'Podés comprar un poco menos', 'Podés comprar más', 'Igual que antes', 'Tenés más pesos, pero los precios subieron más.'),
  ],
  ipc: [
    op('Los precios suben 10% un mes y 10% el siguiente. Algo de $1.000, ¿a cuánto llega?', '$1.210', '$1.200', '$1.020', 'Primero $1.100. Después el 10% de $1.100, que es $110: $1.210.'),
    op('Un mes el IPC fue 4% y al siguiente 2%. ¿Qué pasó con los precios el segundo mes?', 'Siguieron subiendo, más despacio', 'Bajaron', 'Quedaron igual', 'Si el IPC es mayor que cero, los precios suben. Con 2% suben menos que con 4%.'),
  ],
  interes: [
    op('Prestás $20.000 al 5% por mes durante 3 meses y te pagan el interés cada mes. ¿Cuánto ganás?', '$3.000', '$1.000', '$5.000', 'Cada mes, 5% de $20.000 = $1.000. En 3 meses, $3.000.'),
    op('Te prestan $10.000 y devolvés $11.500. ¿Cuánto fue el interés?', '15%', '11,5%', '1,5%', 'Pagás $1.500 de más, que es el 15% de $10.000.'),
  ],
  invertir: [
    op('Ponés $10.000 en ingredientes y vendés tortas por $16.000. Volvés a poner todo. ¿Qué estás haciendo?', 'Reinvertir la ganancia', 'Pedir una deuda', 'Gastar', 'Usás lo que ganaste para hacer crecer el negocio.'),
    op('Una inversión de $20.000 devolvió $19.000. ¿Qué pasó?', 'Perdiste 5%', 'Ganaste $19.000', 'Perdiste 19%', 'Perdiste $1.000, que es el 5% de $20.000.'),
  ],
  compuesto: [
    op('Ponés $10.000 al 10% por mes, sin sacar nada. ¿Cuánto hay a los 3 meses?', '$13.310', '$13.000', '$11.000', '$11.000, después $12.100 y después $13.310. Los $310 de más son interés sobre interés.'),
    op('Dos amigos invierten igual, pero uno saca el interés cada mes. ¿Quién termina con más?', 'El que lo deja', 'El que lo saca', 'Los dos igual', 'Si lo dejás, el interés también gana interés.'),
  ],
  plazofijo: [
    op('Un plazo fijo rinde 3% en el mes y los precios subieron 4%. ¿Te conviene?', 'Perdés un poco, pero menos que dejándola en un cajón', 'Ganás 3% de verdad', 'Es lo mismo que el cajón', 'Contra los precios perdés cerca de 1%. En el cajón perderías cerca de 4%.'),
    op('Vas a necesitar la plata en 10 días. ¿Sirve un plazo fijo de 30?', 'No, todavía va a estar guardada', 'Sí, la sacás cuando quieras', 'Sí, siempre conviene', 'En un plazo fijo común la plata queda quieta hasta que termina el plazo.'),
  ],
  riesgo: [
    op('Tenés plata para dos cosas: un regalo el mes que viene y la universidad en 8 años. ¿Con cuál podés arriesgar más?', 'Con la de la universidad', 'Con la del regalo', 'Con las dos igual', 'Con 8 años por delante hay tiempo de esperar si baja.'),
    op('Una inversión puede subir 50% o bajar 50%. Ponés $10.000, sube y después baja. ¿Cuánto queda?', '$7.500', '$10.000', '$5.000', 'Sube a $15.000. Después pierde la mitad: $7.500.'),
  ],
  paciencia: [
    op('Tu inversión bajó 10% y necesitás la plata recién en 5 años. ¿Qué mirás primero?', 'Si el motivo por el que la elegiste sigue igual', 'Solo el precio de hoy', 'Lo que hacen los demás', 'Si el motivo no cambió, una baja no es razón para vender.'),
    vf('Si algo bajó 20%, tiene que subir 20% para volver a donde estaba.', false, 'De $100 baja a $80. Para volver a $100 necesita subir 25%.'),
  ],
  acciones: [
    op('Tenés 5 acciones de $2.000. Suben 10%. ¿Cuánto valen todas juntas?', '$11.000', '$10.000', '$10.010', 'Valían $10.000. El 10% es $1.000 más.'),
    op('Una empresa vende mucho pero gasta más de lo que gana. ¿Qué puede pasar con su acción?', 'Puede bajar', 'Sube seguro', 'No cambia nunca', 'Vender mucho no alcanza: importa cuánto gana.'),
  ],
  bonos: [
    op('Un bono de $10.000 te paga $500 por año y al final te devuelve lo que pusiste. ¿Cuánto recibís en total en 3 años?', '$11.500', '$10.500', '$1.500', 'Tres pagos de $500 son $1.500, más los $10.000.'),
    op('Dos bonos iguales: uno paga 5% y otro 20%. ¿Qué te dice el de 20%?', 'Que hay más riesgo de que no paguen', 'Que es un regalo', 'Que es más seguro', 'Quien ofrece mucho más suele hacerlo porque cuesta que le presten.'),
  ],
  fci: [
    op('Un fondo tiene 10 inversiones y una pierde la mitad. ¿Qué le pasa al fondo?', 'Baja un poco', 'Pierde la mitad', 'Desaparece', 'Es solo una de diez: si las demás no cambian, baja cerca de 5%.'),
    op('El fondo A ganó 4% y cobra 1%. El fondo B ganó 3,5% y no cobra. ¿Cuál te dejó más?', 'El B', 'El A', 'Los dos igual', 'Al A le quedan 3%. El B te deja 3,5%.'),
  ],
  diversificar: [
    op('Repartís $30.000 en tres partes iguales. Una sube 20%, otra baja 20% y otra queda igual. ¿Cuánto tenés?', '$30.000', '$36.000', '$24.000', 'Una suma $2.000 y otra resta $2.000. Se compensan.'),
    op('¿Cuál de estas mezclas está mejor repartida?', 'Plazo fijo, dólares y acciones de varios países', 'Cinco acciones de bancos argentinos', 'Todo en dólares', 'Son cosas distintas: no les va mal a todas por el mismo motivo.'),
  ],
  monedas: [
    op('Compraste US$ 10 a $1.500 y ahora el dólar está a $1.400. ¿Cuánto perdiste en pesos?', '$1.000', '$100', '$14.000', 'Pagaste $15.000 y hoy valen $14.000.'),
    op('El dólar subió 5% y los precios en pesos subieron 10%. ¿Tus dólares compran más o menos acá?', 'Menos', 'Más', 'Lo mismo', 'Los precios subieron más que el dólar.'),
  ],
  porcentajes: [
    op('Algo de $20.000 tiene 25% de descuento y después 10% más sobre ese precio. ¿Cuánto pagás?', '$13.500', '$13.000', '$15.000', 'Primero queda en $15.000. El 10% de eso es $1.500: pagás $13.500.'),
    op('Pagaste $8.000 por algo que costaba $10.000. ¿Qué descuento te hicieron?', '20%', '25%', '2%', 'Son $2.000 menos, que es el 20% de $10.000.'),
  ],
  real: [
    op('Tu plazo fijo te dio $300 por $10.000 y los precios subieron 3%. ¿Cuánto ganaste de verdad?', 'Nada: quedaste igual', '$300', 'Perdiste $300', '$300 es el 3% de $10.000, lo mismo que subieron los precios.'),
    op('¿Con cuál terminás comprando más cosas?', 'Rinde 6% con inflación de 2%', 'Rinde 10% con inflación de 9%', 'Rinde 4% con inflación de 4%', 'La primera gana cerca de 4% real; la segunda, 1%; la tercera, nada.'),
  ],
  tipocambio: [
    op('Un juego sale US$ 20 y el dólar está a $1.500, más 10% de impuesto. ¿Cuántos pesos pagás?', '$33.000', '$30.000', '$31.500', '20 × $1.500 = $30.000. El 10% es $3.000 más.'),
    op('En una casa de cambio el dólar dice “compra $1.450, venta $1.500”. Querés comprar US$ 10. ¿Cuánto pagás?', '$15.000', '$14.500', '$29.500', 'Ellos te venden a $1.500. A $1.450 te los compran a vos.'),
  ],
  regla72: [
    op('Querés que tu plata se duplique en 6 años. ¿Qué tasa por año necesitás, más o menos?', '12%', '6%', '72%', '72 ÷ 6 = 12.'),
    op('Al 8% por año, ¿en cuánto tiempo tu plata se multiplica por 4?', '18 años', '9 años', '36 años', 'Se duplica en 9 años, y en otros 9 se vuelve a duplicar.'),
  ],
  cuotas: [
    op('$60.000 de contado con 10% de descuento, o 3 cuotas de $20.000. ¿Cuánto ahorrás de contado?', '$6.000', '$20.000', 'Nada', 'Las cuotas suman $60.000. De contado pagás $54.000.'),
    op('Tenés $30.000 por mes y ya pagás cuotas por $18.000. ¿Conviene sumar otra de $10.000?', 'No: te quedarían solo $2.000', 'Sí, entra justo', 'Sí, las cuotas no cuentan', 'Las cuotas se suman, y cualquier imprevisto te dejaría debiendo.'),
  ],
};

/** Ejercicios de cuentas: cada semilla da números distintos, así no se aprenden de memoria. */
const step = (n, from, to, by) => from + (n % (Math.floor((to - from) / by) + 1)) * by;
const MAKE = {
  presupuesto: (a, b) => {
    const total = step(a, 20000, 80000, 10000);
    const part = step(b, 5000, 15000, 1000);
    return num(`Tenés ${pesos(total)} y separás ${pesos(part)} para ahorrar. ¿Cuánto te queda para lo demás?`, total - part, `${pesos(total)} − ${pesos(part)} = ${pesos(total - part)}.`);
  },
  primero: (a, b) => {
    const m = step(a, 2000, 12000, 1000);
    const n = step(b, 3, 12, 1);
    return num(`Separás ${pesos(m)} apenas cobrás, todos los meses. ¿Cuánto juntás en ${n} meses?`, m * n, `${pesos(m)} × ${n} = ${pesos(m * n)}.`);
  },
  meta: (a, b) => {
    const m = step(a, 5000, 20000, 2500);
    const n = step(b, 3, 10, 1);
    return num(`Querés algo de ${pesos(m * n)} y ahorrás ${pesos(m)} por mes. ¿Cuántos meses tardás?`, n, `${pesos(m * n)} ÷ ${pesos(m)} = ${n} meses.`, 'meses');
  },
  comparar: (a, b) => {
    const cheap = step(a, 12000, 40000, 2000);
    const dif = step(b, 1500, 9000, 500);
    return num(`En un local sale ${pesos(cheap + dif)} y en otro ${pesos(cheap)}. ¿Cuánto ahorrás si comparás?`, dif, `${pesos(cheap + dif)} − ${pesos(cheap)} = ${pesos(dif)}.`);
  },
  interes: (a, b) => {
    const m = step(a, 10000, 60000, 10000);
    const p = step(b, 2, 9, 1);
    return num(`Prestás ${pesos(m)} al ${p}%. ¿Cuánto ganás de interés?`, (m * p) / 100, `El 1% de ${pesos(m)} es ${pesos(m / 100)}. Por ${p}, son ${pesos((m * p) / 100)}.`);
  },
  ipc: (a, b) => {
    const m = step(a, 1000, 9000, 1000);
    const p = step(b, 1, 9, 1);
    return num(`Algo cuesta ${pesos(m)} y los precios suben ${p}%. ¿Cuánto pasa a costar?`, m + (m * p) / 100, `El ${p}% de ${pesos(m)} es ${pesos((m * p) / 100)}. Sumado, da ${pesos(m + (m * p) / 100)}.`);
  },
  porcentajes: (a, b) => {
    const m = step(a, 10000, 90000, 10000);
    const p = [10, 20, 30, 50, 1, 5, 25][b % 7];
    return num(`Calculá el ${p}% de ${pesos(m)}.`, (m * p) / 100, `El 1% es ${pesos(m / 100)}. Por ${p}, son ${pesos((m * p) / 100)}.`);
  },
  real: (a, b) => {
    const inf = step(a, 1, 5, 1);
    const more = step(b, 1, 4, 1);
    return num(`Tu inversión rinde ${inf + more}% y la inflación es ${inf}%. ¿Cuánto ganaste de verdad, más o menos?`, more, `${inf + more}% − ${inf}% = ${more}%.`, '%');
  },
  tipocambio: (a, b) => {
    const usd = step(a, 5, 60, 5);
    const price = [1400, 1500, 1600, 2000][b % 4];
    return num(`Con el dólar a ${pesos(price)}, ¿cuántos dólares son ${pesos(usd * price)}?`, usd, `${pesos(usd * price)} ÷ ${pesos(price)} = ${usd}.`, 'US$');
  },
  regla72: (a) => {
    const r = [2, 3, 4, 6, 8, 9, 12][a % 7];
    return num(`Con una tasa del ${r}% por año, ¿en cuántos años se duplica la plata, más o menos?`, 72 / r, `72 ÷ ${r} = ${72 / r} años.`, 'años');
  },
  cuotas: (a, b) => {
    const n = [3, 6, 12][b % 3];
    const each = step(a, 4000, 15000, 1000);
    const cash = Math.floor((n * each * 0.8) / 1000) * 1000;
    return num(`Sale ${pesos(cash)} de contado o ${n} cuotas de ${pesos(each)}. ¿Cuánto más pagás en cuotas?`, n * each - cash, `${n} × ${pesos(each)} = ${pesos(n * each)}. Menos ${pesos(cash)}, son ${pesos(n * each - cash)}.`);
  },
};

export const PRACTICE_STARS = 2; // por practicar al menos una lección en el día
export const CONCEPTS = MODULES.flatMap((m) => m.cards);
export const ICON = {
  presupuesto: '🗂️', necesidad: '🎒', primero: '🐷', meta: '🎯', comparar: '🔎',
  imprevistos: '🛟', deuda: '⛓️', inflacion: '🎈', ipc: '📈', interes: '🤝',
  invertir: '🌱', compuesto: '⛄', plazofijo: '🏦', riesgo: '🎢', paciencia: '🐢',
  acciones: '🍕', bonos: '📜', fci: '🫙', diversificar: '🧺', monedas: '💱',
  porcentajes: '➗', real: '⚖️', tipocambio: '💵', regla72: '✨', cuotas: '💳',
};

/** Para los adultos: cómo charlar cada tema con algo de todos los días. */
export const TIPS = {
  presupuesto: 'Antes de ir al súper, armen juntos la lista y un tope de gasto. Al volver, miren si lo cumplieron.',
  necesidad: 'La próxima vez que pida algo, preguntale: “¿lo necesitás o lo querés?”. Que lo decida y lo explique.',
  primero: 'El día que le llega la mensualidad, preguntale cuánto separa antes de gastar nada.',
  meta: 'Pedile que elija algo que quiera y calculen juntos en cuántos meses llega.',
  comparar: 'En el súper, dale dos tamaños del mismo producto y que diga cuál conviene por unidad.',
  imprevistos: 'Contale un gasto que no esperabas este año y cómo lo resolviste.',
  deuda: 'Si te pide un adelanto, anoten cuánto debe y descuéntenlo juntos de la próxima mensualidad.',
  inflacion: 'Busquen un ticket viejo y comparen los precios con los de hoy.',
  ipc: 'Cuando salga el IPC del mes, calculen juntos cuánto sube su mensualidad.',
  interes: 'Jugá a prestarle $1.000 y que te devuelva $1.050. Que diga cuál es el interés.',
  invertir: 'Piensen algo chico para vender, como limonada: cuánto ponen y cuánto les tendría que quedar.',
  compuesto: 'Abran el simulador de la app con 36 meses y miren cómo crece la parte verde.',
  plazofijo: 'Mostrale un plazo fijo real: cuánto se pone, por cuántos días y cuánto devuelve.',
  riesgo: 'Preguntale qué haría si alguien le promete duplicar su plata en una semana.',
  paciencia: 'Planten una semilla y usala de ejemplo: no crece más rápido por mirarla.',
  acciones: 'Que elija una empresa que conoce y piense qué la haría valer más o menos.',
  bonos: 'Hagan un “bono” en papel: te presta $1.000 y le devolvés $1.100 en una fecha escrita.',
  fci: 'Compará con una vaquita: todos ponen un poco y compran algo que solos no podían.',
  diversificar: 'Pongan monedas en varios vasos y saquen uno. ¿Cuánto se perdió? ¿Y si estaba todo en uno?',
  monedas: 'Miren juntos cuánto sale hoy un dólar y cuánto salía hace un año.',
  porcentajes: 'Ante un cartel de descuento, que calcule cuánto baja. El 10% es sacarle un cero.',
  real: 'Preguntale: si tu plata sube 2% y los alfajores 5%, ¿comprás más o menos alfajores?',
  tipocambio: 'Busquen el precio de un juego en dólares y pásenlo a pesos.',
  regla72: 'Pregunten en el banco una tasa anual y dividan 72 por ese número.',
  cuotas: 'Ante una compra en cuotas, que sume todas y las compare con el precio de contado.',
};

/** Ejercicio a partir de su id: "deuda:2" es fijo, "deuda:+0" un desafío y "meta:~481" sale de una semilla. null si no existe. */
export function exercise(id) {
  const m = /^([a-z0-9]+):([~+]?)(\d{1,6})$/.exec(String(id));
  if (!m) return null;
  const [, concept, kind, n] = m;
  if (!Object.keys(BANK).includes(concept)) return null;
  const item = kind === '~' ? MAKE[concept]?.(+n % 97, Math.floor(+n / 97)) : (kind ? CHALLENGE : BANK)[concept][+n];
  return item ? { id, concept, ...item } : null;
}

/** ¿La respuesta está bien? En los números no importan puntos, espacios ni signos. */
export const isRight = (ex, pick) => (ex.options ? pick === ex.right : String(pick).replace(/[^\d]/g, '') === ex.right);

/** Una respuesta como se lee en pantalla: "$5.000", "US$ 20", "4 meses". */
export function answerText(ex, value) {
  if (ex.options) return value;
  const n = pesos(String(value).replace(/\D/g, '') || 0);
  if (ex.unit === '$') return n;
  if (ex.unit === 'US$') return `US$ ${n.slice(1)}`;
  return ex.unit === '%' ? `${n.slice(1)}%` : `${n.slice(1)} ${ex.unit}`;
}

const shuffled = (list, random) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
/** Una cuenta inventada. Las semillas bajas dan números chicos y redondos. */
const made = (concept, random, small) => {
  const pick = () => Math.floor(random() * (small ? 4 : 97));
  return `${concept}:~${pick() + 97 * pick()}`;
};

/** Cuántos desafíos y cuántas preguntas de base lleva la lección según cómo viene el tema. El resto son cuentas. */
const MIX = { nuevo: [0, 3], cuesta: [0, 3], camino: [1, 2], firme: [2, 1] };

/**
 * Lección de un tema: 5 ejercicios a la medida de quien la hace, de lo más fácil a lo más difícil.
 * Si el tema es nuevo o cuesta, preguntas de base y números chicos; si ya va bien, suma desafíos.
 */
export function lessonFor(concept, level = 'nuevo', random = Math.random) {
  const [hard, base] = MIX[level];
  const from = (bank, mark) => shuffled(bank[concept].map((_, i) => `${concept}:${mark}${i}`), random);
  const top = from(CHALLENGE, '+').slice(0, MAKE[concept] ? hard : Math.max(hard, 5 - BANK[concept].length));
  const list = from(BANK, '').slice(0, MAKE[concept] ? base : 5 - top.length);
  const asked = new Set();
  while (list.length + top.length < 5) {
    const id = made(concept, random, !hard);
    const { q } = exercise(id);
    if (!asked.has(q)) list.push(id);
    asked.add(q);
  }
  return [...list, ...top];
}

const DAY = 86_400_000;
const REFRESH = 7; // días sin tocar un tema que ya sabía

/** ¿Conviene refrescarlo? Lo que no se usa se olvida, aunque se haya sabido bien. */
export const isStale = (record, today) => levelOf(record) === 'firme' && Date.parse(today) - Date.parse(record.date) >= REFRESH * DAY;

/**
 * El próximo tema entre los del nivel: primero lo que cuesta (una vez por día, para no trabarse), después lo nuevo
 * y al final lo que conviene refrescar. null si está todo al día.
 */
export function nextOf(cards, concepts, today) {
  const hard = cards.filter((c) => levelOf(concepts[c]) === 'cuesta');
  return hard.find((c) => concepts[c].date !== today) ?? cards.find((c) => levelOf(concepts[c]) === 'nuevo') ?? hard[0] ?? cards.find((c) => isStale(concepts[c], today)) ?? null;
}

/**
 * Repaso personal de 6 ejercicios: primero lo que le cuesta, después lo que está aprendiendo
 * y lo que hace más tiempo que no practica.
 */
export function reviewFor(learned, random = Math.random) {
  const weight = { cuesta: 0, camino: 1, firme: 2 };
  const pct = (c) => learned[c].last.reduce((a, b) => a + b, 0) / learned[c].last.length;
  const known = CONCEPTS.filter((c) => learned[c]).sort(
    (a, b) => weight[levelOf(learned[a])] - weight[levelOf(learned[b])] || pct(a) - pct(b) || learned[a].date.localeCompare(learned[b].date),
  );
  if (!known.length) return [];
  const pools = known.slice(0, 3).map((c) => lessonFor(c, levelOf(learned[c]), random));
  const out = [];
  for (let i = 0; out.length < 6 && i < 5; i++) for (const p of pools) if (p[i] && out.length < 6) out.push(p[i]);
  return out;
}

/** Cómo viene un tema según sus últimas 5 respuestas (la más nueva primero). */
export function levelOf(record) {
  if (!record?.last.length) return 'nuevo';
  const last = record.last.slice(0, 5);
  const pct = last.reduce((a, b) => a + b, 0) / last.length;
  if (last.length >= 4 && pct >= 0.8) return 'firme';
  return last.length >= 3 && pct < 0.6 ? 'cuesta' : 'camino';
}

const share = (record) => record.last.slice(0, 5).reduce((a, b) => a + b, 0) / Math.min(5, record.last.length);

/** Los temas para reforzar, del más flojo al menos. Con menos de tres respuestas no se dice nada: sería juzgar por un error suelto. */
export const weakest = (concepts) =>
  CONCEPTS.filter((c) => concepts[c]?.last.length >= 3 && share(concepts[c]) < 0.8).sort((a, b) => share(concepts[a]) - share(concepts[b]) || concepts[b].last.length - concepts[a].last.length);

export const titleOf = (concept) => LESSONS[concept].title.replace(/[¿?]/g, '');
