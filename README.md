# Pi Focus

Una extensión de Pi-Bolt para leer la conversación sin perder los mensajes entre comandos.

```text
◇ Revisando los archivos de configuración…
✓ 2 acciones · 2 bash

Encontré la causa. Voy a comprobar el cambio.

✓ 3 acciones · 2 read · 1 edit · config.ts
✗ bash
La prueba de integración falló.
```

## Instalación

Con Pi-Bolt 1.7.2 (Pi 1.11.0):

```sh
pi-bolt install git:github.com/Superpapotas/pi-focus
```

Abre Pi-Bolt o ejecuta `/reload` en la sesión actual. Si ya tienes una copia manual en `~/.pi/agent/extensions/pi-focus/`, usa solo una de las dos instalaciones.

## Uso

Escribe `/focus` para elegir una vista o usa `Ctrl+Alt+F` para cambiar de modo si tu terminal admite ese atajo.

| Comando | Vista |
| --- | --- |
| `/focus focus` | Última línea no vacía de cada bloque de pensamiento visible y resumen de acciones. Es la vista inicial. |
| `/focus minimal` | Oculta los bloques de pensamiento y las acciones correctas. Conserva los errores. |
| `/focus full` | Muestra los detalles de las herramientas y el texto de pensamiento que Pi permita mostrar. |

`Ctrl+O` expande o contrae las herramientas. `Ctrl+T` controla si Pi muestra los bloques de pensamiento.

Pi Focus agrupa las llamadas de **un mismo mensaje del asistente**. Las llamadas de mensajes diferentes se muestran por separado. Los errores no se cuentan como éxitos. Los mensajes intermedios y las respuestas finales se conservan completos.

La extensión cambia la presentación, no el historial ni el contexto del modelo. Guarda la vista elegida en `pi-focus-mode` dentro del directorio de configuración del agente. No necesita claves ni servicios externos.

## Desinstalación

```sh
pi-bolt remove git:github.com/Superpapotas/pi-focus
```
