# Feature Map

Mapa de los flujos de la landing que verifica `npm run verify` en runtime.
El comando levanta la app con el `webServer` de Playwright (`npm run build && npm run start`),
corre la suite e2e en Chromium del sistema (`/usr/bin/chromium`) para los proyectos
`desktop` y `mobile`, y deja la evidencia en `.herdr/verify/`.

Comando exacto: `npm run verify`

## Flow registry

| Flow | Entrypoints | Qué cubre | Verification command |
| ---- | ----------- | --------- | -------------------- |
| `estructura-y-contenido` | `/es` | Secciones en orden, titular, ausencia de SAP, vocero, diagnóstico y CTA de WhatsApp | `npm run verify` |
| `jerarquia-de-lectura` | `/es` | Fuentes Geist, escalera tipográfica, números de sección e índice lateral | `npm run verify` |
| `marca` | `/es` | Lockup oficial del header | `npm run verify` |
| `navegacion-e-interaccion` | `/es` | Acordeón, índice desktop/mobile, menú mobile y CTA fijo | `npm run verify` |
| `bilinguismo` | `/en` | El titular en inglés está traducido | `npm run verify` |
| `chrome-compartido` | detalle de servicio | Selector de idioma, skip link y vuelta a la sección de servicios | `npm run verify` |
| `ancho-mobile` | `/es`, `/en` | Sin desborde horizontal en mobile | `npm run verify` |
| `llms-txt` | `/llms.txt` | 200, texto plano, links de servicio y co-founders | `npm run verify` |
| `datos-estructurados` | `/es`, `/en` | JSON-LD con los tres founders y solo el LinkedIn del vocero | `npm run verify` |
| `menu-mobile-y-consola` | `/es` y rutas internas | El menú mobile navega y ninguna ruta emite errores de hidratación | `npm run verify` |

La suite también ejecuta `e2e/i18n.spec.ts`, `e2e/seo-llmo.spec.ts`, `e2e/services-links.spec.ts` y `e2e/digital-product.spec.ts`. El detalle de comportamiento de la home está en `e2e/landing.spec.ts`.

## Evidencia esperada

- `.herdr/verify/verify.log`: salida de Playwright y del server.
- `.herdr/verify/playwright-report.json`: resultado por test.
- `.herdr/verify/html-report/`: reporte HTML.
- `.herdr/verify/test-results/`: screenshots y traces.
- `.herdr/verify/summary.json`: `ok: true` solo si Playwright terminó con exit 0.

`npm run verify` sale 0 si toda la suite pasa y distinto de 0 si falla.
