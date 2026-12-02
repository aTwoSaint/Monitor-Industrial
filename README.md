# Monitor Industrial

## Qué problema resuelve

Permite probar una vista de supervisión industrial sin conectar máquinas reales. Simula la telemetría de cuatro equipos, muestra su estado en un dashboard y genera alertas cuando detecta valores anómalos o reglas temporizadas.

## Demo

![Demo animada del dashboard de Monitor Industrial](docs/demo.gif)

La demo se grabó con la aplicación en ejecución y muestra un pico de temperatura activado manualmente; las lecturas son sintéticas. [Ver captura estática](docs/captura.svg).

## Cómo ejecutarlo (3 comandos)

Requiere Node.js 20.19 o superior. Desde la raíz del repositorio:

```bash
cd simulador
npm ci
npm test && npm run build && npm start
```

Después abre `http://localhost:3000` en el navegador.

Para desarrollar el frontend React con recarga automática:

```bash
npm run dev
npm start
```

Vite sirve la interfaz en `http://localhost:5173` y redirige las llamadas `/api` al servidor Node en el puerto 3000.

## Arquitectura

```text
┌──────────────────────┐  HTTP API + SSE   ┌─────────────────────┐
│ React en el navegador│ ◄───────────────► │ Node.js             │
│ Gráficos y alertas   │                   │ API y reglas        │
└──────────────────────┘                   └──────┬────────┬─────┘
                                                  │        │
                                      cada segundo│        │ lecturas
                                                  ▼        ▼
                                         ┌────────────┐ ┌──────────────┐
                                         │ Simulador  │ │ SQLite       │
                                         │ de sensores│ │ histórico    │
                                         └────────────┘ └──────────────┘
```

Node.js sirve la API y la compilación de React desde el mismo origen. Vite se utiliza durante el desarrollo y para compilar el frontend. El navegador recibe las lecturas en vivo por Server-Sent Events (SSE).

## Decisiones

- El generador produce una lectura por segundo para cuatro máquinas, con ruido, picos y paradas ocasionales para simular fallos.
- Desde cada tarjeta se puede activar un pico de temperatura, una caída de presión o una parada manual. El fallo sigue activo hasta pulsar «Normalizar» o reiniciar la simulación, lo que permite observar también las alertas temporizadas.
- Se usa SSE para enviar cambios del servidor al navegador sin mantener consultas periódicas de las lecturas.
- Las alertas temporizadas se pueden ajustar desde el dashboard y cubren temperatura alta, presión baja y vibración alta. Los valores iniciales son 88 °C durante 5 s, 2,4 bar durante 5 s y 6 mm/s durante 5 s. También se pueden inicializar mediante `TEMP_ALERT_THRESHOLD`, `TEMP_ALERT_SECONDS`, `PRESSURE_ALERT_THRESHOLD`, `PRESSURE_ALERT_SECONDS`, `VIBRATION_ALERT_THRESHOLD` y `VIBRATION_ALERT_SECONDS`.
- La base de datos SQLite se implementa con `sql.js`, evitando dependencias que requieren compilación nativa. El histórico se consulta desde `/api/historico` y se filtra por máquina con `machineId` y por cantidad con `limit`.
- El detector de anomalías compara cada lectura con las últimas 20 de esa máquina. Si una métrica se aleja al menos 2,5 desviaciones estándar, genera una alerta de aviso.
- Mocha cubre la lógica del simulador, las reglas y la API. GitHub Actions ejecuta las pruebas y compila el frontend en cada push y pull request.

## Limitaciones conocidas

- Las lecturas son sintéticas; no hay conexión a sensores reales. Los umbrales y anomalías son ilustrativos y no deben utilizarse como sistema de seguridad industrial.
- El estado de la simulación y las reglas configuradas desde el dashboard viven en memoria y se comparten entre los navegadores conectados a una misma instancia.
- El histórico se guarda en un único fichero SQLite sin retención ni limpieza automática. En el plan gratuito de Render el almacenamiento es efímero y puede perderse al reiniciar o volver a desplegar el servicio. Render también puede suspender el servicio cuando no recibe tráfico.
- No hay autenticación ni control de acceso para la API o el histórico.
- El proyecto incluye configuración de Render, pero todavía no se ha verificado un despliegue público ni hay una URL activa.

## Próximos pasos

1. Desplegar el servicio en Render y añadir al README la URL pública cuando esté activa y verificada.
2. Evaluar almacenamiento persistente para conservar el histórico en el entorno alojado.
3. Añadir autenticación y conectar sensores reales solo después de definir requisitos de seguridad y operación.
