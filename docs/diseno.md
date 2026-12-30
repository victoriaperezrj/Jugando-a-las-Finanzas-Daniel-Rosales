# Decisiones de diseño

**Objetivo.** Pasar la app original, que funcionaba dentro de Claude, a una versión independiente que cualquier familia pueda usar, sin que el uso dependa de tener cuenta en Claude.

**Fuera de alcance.** Mover plata de verdad y traer datos de la versión anterior (no tenía movimientos ni exámenes cargados).

## Alternativas

| Opción | A favor | En contra |
| --- | --- | --- |
| **Cloudflare Worker + D1 (elegida)** | Página, servidor y base en un solo lugar. Se publica desde GitHub | Hay que mantener el manejo de usuarios propio |
| Firebase | Usuarios y tiempo real resueltos | Los chicos necesitarían un correo, real o inventado, y corregir exámenes en el servidor exige el plan pago |
| Supabase | Postgres y usuarios resueltos | El plan gratis limita los proyectos y los pausa por inactividad |

## Diferencias con la original

| Antes | Ahora | Por qué |
| --- | --- | --- |
| Examen con reintentos ilimitados y respuestas a la vista | Un intento por día, corregido en el servidor, sin mostrar cuáles estaban mal | Se podía aprobar todo por descarte en minutos |
| El premio se sumaba solo | Lo confirma un adulto | Suma todos los meses del año |
| Modo hijos guardado en el navegador | Permisos en el servidor | Se salía borrando los datos del navegador |
| Un movimiento atrasado se perdía o cambiaba el pasado | La transferencia hecha queda fija y la diferencia pasa a la próxima | Lo que muestra la app tiene que coincidir con lo transferido |
| Nombres en el código | Se cargan desde la app | El repo es público |

## Varias familias

- **Todo cuelga de la familia.** Cada persona, tarea y meta tiene la suya, y el servidor la toma de la sesión, nunca de lo que manda el navegador. `test/families.test.js` prueba que una familia no pueda leer ni tocar nada de otra.
- **El usuario es de la familia, no de cada persona.** Es un dato para toda la casa y el celular lo recuerda, así que los chicos siguen entrando solo con su clave. También permite que dos familias usen la misma clave sin que el aviso de "ya está en uso" delate la de otra.
- **La familia que ya existía no cambia nada**: entra sin usuario, con las claves de siempre. Sus datos se marcan solos la primera vez que corre esta versión.
- **El alta es abierta y con topes.** Pedir un código a cada familia sumaría un paso que alguien tendría que atender. A cambio hay un máximo de familias, de altas por conexión y de personas por familia.
- **Tres pasos y nada vacío**: quiénes son, qué reciben, premios y multas. Los premios se proponen en proporción a lo que recibe cada hijo y las tareas ya vienen cargadas. Si se corta a la mitad, sigue al volver a entrar.
- **La mensualidad puede no ser plata.** Los minutos o los puntos no tienen inflación, dólar ni horas de trabajo, así que esas partes desaparecen. Las lecciones no cambian: siguen siendo de finanzas.
- **Quien creó la familia la maneja**: cambia el usuario, borra personas y puede borrar todo con su clave. Son datos de chicos, y tienen que poder irse cuando la familia quiera.
- **Volver a una versión anterior a esta mezclaría las familias**, porque aquella no las distingue. Si hay más de una, los arreglos van hacia adelante.

## Premiar, multar y dar cuentas

- **Lo que más hace un adulto está primero**: a quién y qué, en dos toques. Cada hijo tiene su par de botones, así no hay que fijarse cuál quedó elegido, que es como se multa al que no era.
- **Se aplica sin pedir confirmación y se puede deshacer.** Una pregunta en cada premio cansa y se termina aceptando sin leer.
- **Al abrir la lista se ve qué tiene hoy**, para que dos adultos no multen dos veces por lo mismo.
- **El dólar MEP lo pide el servidor**, como mucho cada tres minutos y una sola vez para todas las familias. El navegador no habla con otras páginas y la cotización queda guardada por si no responden.
- **Un precio muy distinto al anterior se descarta** y se usa la segunda página.
- **La cuenta se muestra entera**, no solo el resultado: que un chico pregunte si está bien calculado es justo lo que la app quiere enseñar.

## Práctica y seguimiento

- **La práctica y el examen no se mezclan.** Las lecciones muestran la respuesta en el momento, porque así se aprende. Por eso no dan plata y sus preguntas no son las del examen.
- **El nivel de un tema sale de las últimas cinco respuestas**, no de todas. Si un chico aprendió algo que antes no le salía, se nota enseguida.
- **Los adultos ven el error, no solo el porcentaje.** “Respondió esto y era esto otro” sirve para ayudar; un 60% no. Al chico se le muestra qué tema repasar, sin la pregunta ni la respuesta del examen.
- **Cada lección se arma según cómo viene el tema.** Nuevo o difícil: preguntas de base y números chicos. En camino: un desafío al final. Sabido: dos desafíos y sin explicación previa. Así no se aburre el que va adelante ni se frustra el que recién arranca.
- **Lo que cuesta va antes que lo nuevo, una vez por día.** Si se insistiera más, un tema difícil trabaría todo el camino. Un tema sabido que lleva una semana sin uso vuelve para refrescarlo.
- **La racha perdona una falta por semana.** Tiene que invitar a volver, no dar miedo a perderla.
- **La racha en equipo dice cuántos practicaron, no quién falta.** Los hermanos colaboran y nadie queda señalado. Por lo mismo no hay tabla de posiciones, vidas que se agotan ni avisos que den culpa.
- **Se adapta sin IA.** La lección y el repaso se arman con las respuestas de cada chico. No tiene costo, no manda datos de menores a otro servicio y siempre explica lo mismo de la misma forma. Un tutor que converse sería un paso aparte.
- **Las respuestas esperan en el celular** hasta que el servidor confirma que las recibió. Quedarse sin internet no borra una lección.
- **La canción no se guarda en la app.** Una grabación tiene dueño y este repositorio es público, así que se guarda solo el link y suena en el reproductor oficial, cuando el chico toca el botón. El ritmo que arranca solo es propio.

## Tareas y estrellas

- **Las estrellas no se convierten en plata.** Pagar cada tarea de la casa convierte la ayuda en una negociación. La plata sigue dependiendo de las reglas de la mensualidad, y las estrellas dan una mascota que crece y una salida en familia.
- **La meta es de todos.** Suma las estrellas de los hermanos, así colaboran en lugar de competir. Cada chico ve el total, pero no el detalle de los demás.
- **La mascota no se enferma ni retrocede.** Un día sin tareas no castiga.
- **Los accesorios se abren aprendiendo.** Dependen de cuántas respuestas bien lleva cada chico; no se compran, no se pierden y el servidor controla que estén abiertos.
- **Se marca solo el día de hoy** y sin aprobación de un adulto, que puede ver todo y desmarcar. Pedir permiso por cada cepillado de dientes haría que se deje de usar.
- **Es opcional.** Hasta que un adulto carga tareas o una meta, los chicos ven solo su mascota, que eligen al entrar por primera vez.

## Seguridad

- **Se entra con el usuario de la familia y una clave**: es un juego familiar y un ingreso largo hace que se deje de usar. Sirve cualquier texto o número, sin largo máximo, y no se repite dentro de la familia, porque también es lo que identifica a la persona. No distingue mayúsculas, y si son solo números ignora puntos, guiones y espacios: un teléfono se puede escribir de cualquier forma.
- **El único piso son 4 caracteres**, sin 0000, 1234 ni parecidos: la dirección es pública y con menos entraría cualquiera. Se puede usar un teléfono o un cumpleaños, pero el formulario avisa que los conoce toda la familia, y cada adulto puede cambiar la suya desde el inicio.
- **Límite de intentos.** Una clave corta tiene pocas combinaciones, así que lo que protege es no dejar probarlas. Desde el décimo error, cada conexión espera 30 segundos, y la espera se duplica hasta 1 hora. Con 100 errores en un día en una misma familia, la entrada de esa familia queda en pausa hasta que se vencen; las demás y quien ya está adentro no lo notan. Un usuario que no existe responde igual que una clave equivocada. El costo es que alguien podría provocar esa pausa a propósito.
- **Entrar bien no borra los errores anteriores**: si no, con una clave propia se podrían probar las demás sin límite.
- **Hay un solo link, sin datos de nadie.** Antes cada persona tenía el suyo con la clave adentro: confundía, y reenviarlo era regalar la cuenta. Los que ya se mandaron no se rompen: dejan la clave escrita y falta tocar Entrar.
- **Sesión de 180 días desde el último uso**, en una cookie `HttpOnly`, `Secure`, `SameSite=Strict`. En la base quedan solo los hash de sesiones y claves. El de la clave usa PBKDF2 con una sal por familia, no por persona, porque hay que encontrar a la persona a partir de ella; si se filtra la base, eso no protege a una clave corta.
- **Cambiar una clave** anula la anterior y cierra las sesiones de esa persona, salvo la que hace el cambio.
- **Solo los adultos dan de alta**, y confirman que son mayores de 18 años. El registro abierto crea una familia nueva y vacía; nadie se puede sumar por su cuenta a una que existe. Se puede cargar a alguien sin clave: aparece en la lista y no puede entrar hasta que se le ponga una.
- **La primera cuenta es la que administra la app**: se muestra aparte de su familia y no puede ver los datos de las otras. A quien creó cada familia ningún otro adulto le puede cambiar el nombre ni la clave.
- La tabla `users`, de la versión con usuario y contraseña, se copia a `people` al arrancar y queda sin uso. Así las dos versiones conviven mientras se publica y se puede volver atrás.
- La primera cuenta exige `SETUP_CODE`, para que nadie se adueñe de una instalación recién publicada.

## Entrada y bienvenida

- **La entrada es igual para cualquiera**: no saluda ni nombra a nadie. Clave, Entrar y adentro, sin pantallas en el medio. El saludo aparece recién con la sesión abierta.
- **Es una escena, no un formulario**: tribuna azul, piso claro y un carpincho con una moneda en la cabeza. Abajo, una hoja con lo único que hay que hacer. Al escribir en el celular la escena se achica y el formulario queda arriba del teclado; no vuelve a crecer, para no mover el botón justo al tocarlo.
- **Dos colores: blanco y azul.** El celeste es el mismo azul, más claro. Verde y rojo quedan solo para lo que suma y lo que resta, y los animales conservan el suyo. El ícono es un carpincho con una moneda en la cabeza: argentino, tranquilo y distinto del chanchito de siempre. Va con su marrón, porque en blanco parecía un oso.
- **Quien entra por primera vez ve "Crear mi familia" sin bajar**: por eso ahí la escena es más chica.
- **Cada inicio tiene un número que manda.** Los adultos ven la próxima transferencia; quien administra, el uso de la app; los chicos, su racha, sus estrellas y los temas que ya saben. Lo que se hace más seguido va elevado en el centro de la barra: registrar para los adultos, aprender para los chicos.
- **Claro u oscuro sigue al celular** y se puede fijar a mano desde el encabezado; la elección queda en ese dispositivo. `theme.js` corre antes que los estilos para que no parpadee al abrir, y en automático no interviene: lo resuelve el CSS.
- **Se diseña para la pantalla que deja libre el navegador**, no para la del teléfono: un Samsung de 360 px muestra unos 612 de alto. La entrada entra completa y el botón queda arriba del teclado; en cada sección lo primero que se ve es lo que se usa, con una explicación de una o dos líneas.
- **La letra agrandada del celular achica el ancho útil**: con 130%, 360 px pasan a 277. Se prueba desde 240 px, y las reglas para el celular acostado miran la orientación además del alto, porque con la letra grande una pantalla parada también es baja.
- **Nombre, modo de pantalla y salida van en un solo menú** para que el encabezado del celular sea de un renglón.
- **Sin funciones de JavaScript recientes** (`structuredClone`, `findLast`, `Object.hasOwn`, `.at`): los navegadores de algunos celulares van varios años atrás. Lo controla `test/theme.test.js`.
- **La mascota se elige adentro**, en el mismo panel del saludo, la primera vez.
- **La clave se puede guardar en el celular**: el campo se lo indica al navegador. Quien la olvida depende de que otra persona se la cambie.
- **La primera pantalla no espera a otro sitio.** Las letras están en la app, los módulos se piden todos juntos y lo que no depende de otra respuesta se consulta a la vez, porque la base puede estar en otro continente. `test/speed.test.js` controla las idas y vueltas.
- **"Para arrancar"** les muestra a los adultos qué falta (chicos, claves, tareas, meta familiar) y desaparece cuando está todo.

## Control de la app

- **Se guarda en la propia base**, sin servicios de medición: son datos de chicos y no salen de acá. Se anotan cada apertura (cuánto tardó, tipo de celular y tamaño de pantalla) y los errores, y se borran a los 90 días. El pie de la app lo avisa.
- **De las otras familias se ven solo totales**: cuántos son, cuánto la usaron y cuándo. Ni nombres ni respuestas. La pantalla de alta lo avisa.
- **Quien administra no suma en el uso**: probar la app no es usarla.
- **Un error repetido es una sola fila** con su cuenta. Al marcarlo resuelto sale de la lista, y vuelve si pasa de nuevo.
- **`report.js` va primero y con JavaScript antiguo**, para enterarse también cuando el navegador no puede abrir la app. En ese caso lo dice en pantalla en lugar de quedar en "Cargando…". No manda la dirección completa, porque los links viejos traían la clave, e ignora las extensiones del navegador.
- **Avisar errores no exige sesión**, porque la entrada también puede fallar. A cambio, quien no entró tiene un tope de errores distintos y de frecuencia.
