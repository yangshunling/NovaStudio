<h1 align="center">
  <a href="https://github.com/yangshunling/NovaStudio"><img src="../../resources/logo.png" alt="Nova Studio" width="40" valign="middle" /></a> Nova Studio
</h1>

<p align="center">
  <a href="https://github.com/yangshunling/NovaStudio/releases"><img src="https://img.shields.io/github/v/release/yangshunling/NovaStudio?style=flat&amp;label=version&amp;color=2EA44F" alt="Última versión" /></a>
  <img src="https://img.shields.io/badge/Electron-31-47848F?style=flat&amp;logo=electron&amp;logoColor=white" alt="Electron: 31" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat&amp;logo=react&amp;logoColor=white" alt="React: 18" />
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat" alt="Plataforma: Windows, macOS, Linux" />
  <img src="https://img.shields.io/badge/license-MIT-F59E0B?style=flat" alt="Licencia: MIT" />
</p>

<p align="center">
  <a href="../../README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ko.md">한국어</a> · <a href="README.ja.md">日本語</a> · <b>Español</b> · <a href="README.ru.md">Русский</a>
</p>

<h3 align="center"><a href="https://github.com/yangshunling/NovaStudio/releases"><ins>Descargar Nova Studio</ins></a></h3>

<p align="center">Windows x64 · macOS (Intel y Apple Silicon) · Linux (AppImage / deb)</p>

<p align="center">
  <a href="../../resources/preview/封面.png"><img src="../../resources/preview/封面.png" alt="Portada de Nova Studio: una ventana para todo tu equipo digital de IA" width="100%" /></a>
</p>

<p align="center">
  <strong>Un entorno de trabajo local-first para tu equipo digital de IA.</strong><br>
  Convierte conversaciones puntuales en roles reutilizables, flujos orquestados y artefactos trazables.
</p>

<p align="center">
  <a href="#session">Espacio de sesión</a> · <a href="#teams">Equipos digitales</a> · <a href="#workflow">Flujos de trabajo</a> · <a href="#employees">Empleados digitales</a> · <a href="#assets">Recursos</a> · <a href="#workspace">Espacio de trabajo</a> · <a href="#usage">Estadísticas de uso</a> · <a href="#memory">Gestión de memoria</a> · <a href="#local-first">Local-first</a>
</p>

---

<a name="session"></a>

## 01 · Espacio de sesión

Varias sesiones se ejecutan en paralelo; el historial se conserva completo y se puede reproducir tras reiniciar.

<p align="center"><a href="../../resources/preview/Nova夜.png"><img src="../../resources/preview/Nova夜.png" alt="Espacio de sesión: lista de sesiones a la izquierda, chat y llamadas a herramientas en el centro, árbol de archivos y Git a la derecha" width="100%"></a></p>

<p align="center"><sub>Sesiones en paralelo · razonamiento y llamadas a herramientas expandibles · árbol de archivos, Git y terminal a la derecha</sub></p>

- Transmite en streaming el razonamiento, las llamadas a herramientas y las respuestas.
- Compatible con Markdown, tablas y resaltado de código.
- Modos de permisos y autorización de herramientas por sesión.
- Pega, arrastra o selecciona imágenes.

<a name="teams"></a>

## 02 · Equipos digitales

Reúne empleados digitales en un grupo y entrega la solicitud a todo el equipo como en un chat grupal: la asignación, el relevo y el resumen se hacen automáticamente.

<p align="center"><a href="../../resources/preview/数字团队.png"><img src="../../resources/preview/数字团队.png" alt="Equipos digitales: lista de equipos a la izquierda, chat grupal con asignaciones @ en el centro, archivos del espacio de trabajo a la derecha" width="100%"></a></p>

<p align="center"><sub>El coordinador asigna · los miembros relevan por turnos · contexto y espacio de trabajo compartidos</sub></p>

- El asistente general actúa como coordinador: primero relaciona la solicitud con el miembro más adecuado y la asigna con `@`; cuando ese miembro termina, retoma el control, programa el siguiente paso o resume cuando todo está listo.
- También puedes `@` a un miembro directamente en el cuadro de entrada; al terminar, el asistente general retoma el cierre igualmente.
- Todos los miembros comparten el mismo contexto de conversación, cada uno con su rol, skills, herramientas y memoria.
- Añade o quita miembros en cualquier momento; los nuevos ven de inmediato todo el historial del grupo.
- Consulta directamente a la derecha los archivos, Git y terminal del espacio de trabajo vinculado al equipo.

<a name="workflow"></a>

## 03 · Flujos de trabajo

Los nodos referencian empleados digitales y las conexiones definen el orden. Las ramas se ejecutan en paralelo y convergen en un punto de unión; los resultados y artefactos de cada paso se guardan.

<p align="center"><a href="../../resources/preview/工作流.png"><img src="../../resources/preview/工作流.png" alt="Lienzo de flujo de trabajo: clarificación de requisitos, plan de arquitectura, implementación paralela de frontend y backend, revisión de código, pruebas de regresión" width="100%"></a></p>

<p align="center"><sub>Clarificación de requisitos → Plan de arquitectura → Implementación paralela de frontend / backend → Revisión de código → Pruebas de regresión → Fin</sub></p>

- Lienzo visual: arrastrar, zoom, auto-diseño y deshacer/rehacer.
- Ramas paralelas, puntos de unión y gestión de fallos.
- Puertas de revisión humana; continúa tras aplicar cambios.
- Depuración dentro del lienzo con registros de ejecución y artefactos trazables.

<a name="employees"></a>

## 04 · Empleados digitales

Persona, responsabilidades y capacidades disponibles: defínelo una vez y reutilízalo en todas partes.

<p align="center"><a href="../../resources/preview/数字员工.png"><img src="../../resources/preview/数字员工.png" alt="Tarjetas de empleados digitales: avatar, cargo, responsabilidades y MCP, Skill y bases de conocimiento vinculados" width="100%"></a></p>

<p align="center"><sub>Arquitecto · Product Manager · Analista de requisitos · Ingeniero frontend / backend · Ingeniero de pruebas · Analista de datos · Revisor de código</sub></p>

- Usa `@` en una sesión para elegir el empleado digital que responde en este turno.
- Los nodos del flujo referencian empleados directamente, sin duplicar configuración.
- Vincula MCP, Skill y bases de conocimiento a un empleado y actívalos o desactívalos con un clic.

<a name="assets"></a>

## 05 · Recursos

Skills, MCP, bases de conocimiento y prompts se registran como recursos reutilizables y se vinculan a los empleados digitales según sea necesario.

<p align="center"><a href="../../resources/preview/MCP.png"><img src="../../resources/preview/MCP.png" alt="Tarjeta de servicio MCP: transporte, endpoint, descripción y número de empleados que lo referencian" width="100%"></a></p>

<p align="center"><sub>MCP · gestión unificada de stdio / HTTP / SSE</sub></p>

- MCP: gestiona servicios stdio / HTTP / SSE en un solo lugar.
- Skill: crea, edita y elimina skills globales.
- Base de conocimiento: organiza materiales Markdown en carpetas, recupera bajo demanda e inyéctala en el contexto.
- Prompt: guarda instrucciones frecuentes y refiérete a ellas con `@` en el cuadro de entrada.

<a name="workspace"></a>

## 06 · Espacio de trabajo

Un árbol de archivos persistente, estado de Git y terminal a la derecha, sin salir de Nova.

<p align="center"><a href="../../resources/preview/工作区.png"><img src="../../resources/preview/工作区.png" alt="Espacio de trabajo: archivos modificados, diff, ramas y commits" width="100%"></a></p>

<p align="center"><sub>Archivos modificados · diff · ramas y commits en una misma consola</sub></p>

- Árbol de archivos persistente, expandible bajo demanda y con vista previa de solo lectura.
- Archivos modificados, diff, cambio de rama y commits en la misma consola.
- Terminal junto a la conversación, sin salir de Nova.

<a name="usage"></a>

## 07 · Estadísticas de uso

Cada chat, flujo de trabajo y ejecución automatizada se registra en un libro de uso local.

<p align="center"><a href="../../resources/preview/用量统计.png"><img src="../../resources/preview/用量统计.png" alt="Estadísticas de uso: métricas generales, gráfico apilado de consumo de tokens, composición de tokens, mapa de calor por franja horaria y sesiones destacadas" width="100%"></a></p>

<p align="center"><sub>Resumen por rango · tendencia y composición de tokens · mapa de calor horario · sesiones destacadas</sub></p>

- Resumen por rango: tokens, coste, turnos y porcentaje de lectura de caché, con Hoy / 7 días / 30 días / 90 días / Todo.
- Tendencia y composición: gráfico apilado de tokens con vista de tabla y desglose al hacer clic.
- Análisis multidimensional: mapa de calor horario, sesiones destacadas y rankings por origen, empleado digital, modelo y espacio de trabajo.
- Filtros y exportación: filtra por origen, empleado digital y modelo y exporta los detalles a Excel con un clic.
- El coste proviene del informe del CLI cuando está disponible; si no, se estima según el precio del modelo.

<a name="memory"></a>

## 08 · Gestión de memoria

Memoria global, de proyecto y de empleado en un solo lugar: extraída de las conversaciones, filtrada por ámbito e inyectada automáticamente en las nuevas sesiones.

<p align="center"><a href="../../resources/preview/记忆管理.png"><img src="../../resources/preview/记忆管理.png" alt="Resumen de gestión de memoria: tarjetas de memoria global, de proyecto y de empleado con memorias actualizadas recientemente" width="100%"></a></p>

<p align="center"><sub>Resumen · recuento global / proyecto / empleado · memorias actualizadas recientemente</sub></p>

- Tres ámbitos: preferencias globales del usuario, conocimiento del proyecto por espacio de trabajo y convenciones de trabajo por empleado digital.
- Un archivado por turno: el modelo decide primero el ámbito y luego resume; el host valida, deduplica entre ámbitos y escribe en el ámbito correcto.
- Búsqueda y filtros: memoria de proyecto por espacio de trabajo y categoría, memoria de empleado por empleado y categoría, y memoria global por categoría.
- Tarjetas de una línea con fijadas primero; fijar, editar, eliminar o crear memorias en cualquier ámbito.
- Prioridad de inyección: proyecto > empleado > global, cada ámbito con su propio presupuesto y instantánea de sesión.

<a name="local-first"></a>

## Local-first

Tu código, materiales e historial de conversaciones no se almacenan en ningún servicio en la nube de Nova. Todo el estado permanece en tu propia máquina.

Sin cuentas en la nube de Nova, alojamiento de modelos, vectorización de bases de conocimiento, colaboración multiusuario ni sistemas de permisos: una sola máquina, un solo usuario, local-first.

<a name="quick-start"></a>

## Inicio rápido

### Instalar y usar

1. **Instala Nova Studio** — descarga el instalador para tu plataforma desde [Releases](https://github.com/yangshunling/NovaStudio/releases) o ejecútalo desde el código fuente como se describe abajo.
2. **Inicia Nova Studio** — detecta automáticamente el Claude Code local.
3. **Instala Claude Code** — si no se detecta, haz clic en instalación con un clic.
4. **Empieza una sesión** — chatea directamente; vincula un espacio de trabajo cuando necesites acceso a archivos.
5. **Crea un empleado** — completa persona y responsabilidades y selecciona MCP, Skill y bases de conocimiento.
6. **Monta un flujo de trabajo** — arrastra nodos al lienzo, configura paralelismo y revisión y haz clic en «Depurar».

### Ejecutar desde el código fuente

Requiere Node.js 22+ y npm 9+. Los scripts de empaquetado cubren Windows, macOS y Linux; al subir un tag `v*`, GitHub Actions compila y publica las tres plataformas automáticamente.

```bash
npm install           # Instalar dependencias
npm run dev           # Modo desarrollo: ventana con recarga en caliente
npm run build         # Compilar a out/
npm run package:win   # Empaquetar el instalador de Windows en release/
npm run package:mac   # Empaquetar dmg / zip de macOS en release/
npm run package:linux # Empaquetar AppImage / deb de Linux en release/
```

<a name="docs"></a>

## Documentación

27 documentos de ingeniería que cubren posicionamiento de producto, decisiones de arquitectura y detalles de implementación.

| Categoría | Documentos |
|---|---|
| Producto y diseño | [Posicionamiento y panorama funcional](../design/00-产品定位与功能全景.md) · [Páginas y especificaciones de interacción](../design/01-页面与交互规格.md) · [Sistema de diseño y temas](../design/02-设计系统与皮肤.md) |
| Arquitectura base | [Stack tecnológico y estructura del proyecto](../design/03-技术栈与工程结构.md) · [Arquitectura del sistema y decisiones clave](../design/04-系统架构与关键决策.md) |
| Datos e IPC | [Modelo de datos y base de datos](../design/05-数据模型与数据库.md) · [Referencia del contrato IPC](../design/06-IPC契约参考.md) |
| Frontend y runtime | [Arquitectura frontend y gestión de estado](../design/07-前端架构与状态管理.md) · [Abstracción del runtime de Agent](../design/08-Agent运行时抽象.md) · [Capa de adaptación de Claude Code](../design/09-Claude-Code适配层.md) |
| Sesiones y equipos | [Subsistema de sesiones y chat](../design/10-会话与聊天子系统.md) · [Pendientes, prompts e informes semanales](../design/11-待办提示词与周报.md) · [Equipo de IA: colaboración en grupo](../design/26-AI团队-群组协作.md) |
| Espacio de trabajo y tareas | [Espacio de trabajo: archivos, Git y terminal](../design/12-工作区-文件-Git-终端.md) · [Centro de tareas y disparadores](../design/16-任务中心与触发器.md) |
| Flujos de trabajo | [Modelo de grafo y validación](../design/13-工作流-图模型与校验.md) · [Programación y ejecución](../design/14-工作流-调度与执行.md) · [Revisión, reanudación y artefactos](../design/15-工作流-审核续跑与产物.md) |
| Empleados digitales | [Empleados digitales y vinculación de capacidades](../design/17-数字员工与能力绑定.md) |
| Recursos de capacidad | [Gestión de servicios MCP](../design/18-MCP服务管理.md) · [Gestión de skills](../design/19-Skill技能管理.md) · [Base de conocimiento y búsqueda de texto completo](../design/20-知识库与全文检索.md) |
| Memoria y configuración | [Sistema de memoria del Agent](../design/21-Agent记忆系统.md) · [Configuración y ajustes de Agent](../design/22-设置与Agent配置.md) |
| Garantía de ingeniería | [Seguridad y aislamiento de datos](../design/23-安全与数据隔离.md) · [Compilación, empaquetado, publicación y actualizaciones](../design/24-构建打包发布与更新.md) · [Pruebas y garantía de calidad](../design/25-测试与质量保障.md) |

## Hoja de ruta

> Los nombres de menú coinciden con la barra lateral. Los elementos marcados como «Planificado» son orientativos y no suponen un compromiso de versión.

| Menú | Descripción | Estado |
|---|---|---|
| Sesiones | Sesiones paralelas con salida en streaming, permisos de herramientas, imágenes y reproducción del historial | ✅ |
| Espacio de trabajo | Árbol de archivos, cambios de Git y terminal | ✅ |
| Tareas pendientes | Pendientes e informes semanales | ✅ |
| Flujos de trabajo | Editor visual, ramas paralelas, revisión humana, ejecuciones de varias instancias y reanudación | ✅ |
| Disparadores | Disparadores programados y basados en eventos | ✅ |
| Automatización | Ejecución desatendida con tablero de tareas | ✅ |
| MCP | Gestión unificada de servicios stdio / HTTP / SSE | ✅ |
| SKILL | Crear, editar y gestionar skills globales | ✅ |
| Prompts | Guarda instrucciones frecuentes y referéncialas con @ en el cuadro de entrada | ✅ |
| Base de conocimiento | Organiza materiales Markdown en carpetas, recupera bajo demanda e inyecta en el contexto | ✅ |
| Empleados digitales | Personas reutilizables con MCP, Skill y bases de conocimiento vinculados | ✅ |
| Configuración del agente | Detecta el CLI local y configura conexión y modelos | ✅ |
| Memoria | Memoria global, de proyecto y de empleado: gestión en la página de memoria y captura automática de conversaciones | ✅ |
| Uso | Libro de uso local, estadísticas multidimensionales y exportación a Excel | ✅ |
| Entrega | Paquetes para Windows / macOS / Linux, lanzamientos con CI y comprobación de actualizaciones | ✅ |
| Equipos digitales | El coordinador asigna y varios empleados colaboran por turnos con contexto y espacio de trabajo compartidos | ✅ |
| Organización inteligente | Estructura de equipo y reglas de asignación para automatizar el trabajo recurrente | Planificado |

## Comunidad y soporte

- **WeChat**: escanea el código QR para añadir al autor en WeChat y enviar comentarios o charlar.

  <img src="../../resources/qrcode/wechat-qr.png" alt="Código QR de WeChat del autor" width="160" />

- **Cuenta oficial de WeChat**: sígue para conocer las novedades del proyecto y artículos de desarrollo de IA.

  <img src="../../resources/qrcode/wechat-official-qr.jpg" alt="Código QR de la cuenta oficial de WeChat del autor" width="160" />

- **Contacto**: para colaboraciones o consultas privadas:
  - [yang_shunling@163.com](mailto:yang_shunling@163.com)
  - [yangshunling007@gmail.com](mailto:yangshunling007@gmail.com)
- **Comentarios e ideas**: ¿has encontrado un problema o tienes una sugerencia? [Abre un issue](https://github.com/yangshunling/NovaStudio/issues).
- **Apóyanos**: dale una [Star](https://github.com/yangshunling/NovaStudio) al repositorio y sigue las próximas actualizaciones.

## Licencia

Nova Studio es software libre y de código abierto, publicado bajo la [licencia MIT](../../LICENSE).
