# Decisiones de diseño

**Objetivo.** Pasar la app original, que funcionaba dentro de Claude, a una versión independiente para una sola familia, sin que el uso dependa de tener cuenta en Claude.

**Fuera de alcance.** Varias familias, mover plata de verdad y traer datos de la versión anterior (no tenía movimientos ni exámenes cargados).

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

## Tareas y estrellas

- **Las estrellas no se convierten en plata.** Pagar cada tarea de la casa convierte la ayuda en una negociación. La plata sigue dependiendo de las reglas de la mensualidad, y las estrellas dan una mascota que crece y una salida en familia.
- **La meta es de todos.** Suma las estrellas de los hermanos, así colaboran en lugar de competir. Cada chico ve el total, pero no el detalle de los demás.
- **La mascota no se enferma ni retrocede.** Un día sin tareas no castiga.
- **Se marca solo el día de hoy** y sin aprobación de un adulto, que puede ver todo y desmarcar. Pedir permiso por cada cepillado de dientes haría que se deje de usar.
- **Es opcional.** Hasta que un adulto carga tareas o una meta, los chicos no ven la sección.

## Seguridad

- **Se entra solo con un número**, sin usuario ni contraseña: es un juego familiar y una clave larga hace que se deje de usar. Lo elige un adulto, de 6 a 8 cifras, y no se repite, porque también es lo que identifica a la persona.
- **La app sugiere uno al azar.** Se puede poner una fecha de cumpleaños, pero el formulario avisa que es lo primero que probaría alguien que conoce a la familia. No acepta 000000, 123456 ni parecidos.
- **Límite de intentos.** Un número de 6 cifras tiene un millón de combinaciones, así que lo que protege es no dejar probarlas. Desde el décimo error, cada conexión espera 30 segundos, y la espera se duplica hasta 1 hora. Con 200 errores en un día entre todas las conexiones, la entrada queda en pausa hasta que se vencen; quien ya está adentro no lo nota. El costo es que alguien podría provocar esa pausa a propósito.
- **Entrar bien no borra los errores anteriores**: si no, con un número propio se podrían probar los demás sin límite.
- **El link personal trae el número** después de `#`, que el navegador no manda al servidor, y se borra de la barra al entrar. Quien tenga el link entra como esa persona.
- **Sesión de 180 días desde el último uso**, en una cookie `HttpOnly`, `Secure`, `SameSite=Strict`. En la base quedan solo los hash de sesiones y números. El del número usa PBKDF2 con una sal común, porque hay que encontrar a la persona a partir de él; con tan pocas combinaciones, eso no lo protege si se filtra la base.
- **Cambiar un número** anula el anterior y cierra las sesiones de esa persona, salvo la que hace el cambio.
- **Solo los adultos dan de alta**, y confirman que son mayores de 18 años. No hay registro abierto, porque la dirección es pública y un adulto ve los datos de todos los chicos.
- **Abrir el link de otra persona con una sesión iniciada pregunta** qué hacer en vez de cambiar de cuenta.
- La tabla `users`, de la versión con usuario y clave, se copia a `people` al arrancar y queda sin uso. Así las dos versiones conviven mientras se publica y se puede volver atrás.
- La primera cuenta exige `SETUP_CODE`, para que nadie se adueñe de una instalación recién publicada.
