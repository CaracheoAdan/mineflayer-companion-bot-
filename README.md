# Minecraft Autonomous Companion Bot (Mineflayer + Gemini AI + Lifelong Learning)

Bot autónomo avanzado para Minecraft construido con **Node.js**, **Mineflayer**, **mineflayer-pathfinder**, **ViaProxy** (compatible con servidores **26.3** mediante traducción a `1.21.11`), **Google Gemini** (lenguaje natural, tool calling y auto-reflexión) y una **Consola Web de Operaciones en vivo**.

Diseñado para jugar con reflejos y logística superiores a un jugador normal: aprende de su propia experiencia, construye mega-estructuras monumentales, mina diamantes de forma segura, sobrevive con MLG Water Bucket y **retoma automáticamente sus tareas incluso tras morir o reconectarse**.

---

## Características detalladas

### 1. Aprendizaje Autónomo Continuo estilo Voyager (`lib/learner.js`, `lib/memory.js`, `lib/ai-brain.js`)
- **Currículo progresivo de 8 niveles**: evalúa su equipo real y progresa solo:
  1. `Madera y Herramientas` → 2. `Reserva de Comida` → 3. `Equipo de Hierro y Escudo` → 4. `Pico de Diamante` → 5. `Armadura de Diamante` → 6. `Obsidiana y Encantamientos` → 7. `Equipo Encantado` → 8. `Nether Ready (32+ diamantes, agua y comida)`.
- **Auto-reflexión tras eventos (`reflectOnEvent`)**: cuando muere, se encierra en búnker, encuentra una ruta bloqueada o supera un nivel, analiza el contexto con Gemini (con límite de frecuencia y respaldo heurístico local) y guarda reglas accionables en `memory.json`.
- **Aprendizaje estadístico real**:
  - **Capas Y óptimas (`yLayerStats`)**: mide minerales obtenidos por pasos recorridos en cada capa `Y` y ajusta automáticamente la altura objetivo (siempre a salvo de bedrock `>= -52`).
  - **Combate adaptativo (`combatStats`)**: registra kills, muertes y daño recibido por tipo de mob para adaptar automáticamente la táctica (`melee`, `shield_kite` o `ranged`).
  - **Evasión activa de peligros (`dangerZones`)**: evita volver a zonas donde murió o encontró lava/rutas bloqueadas.
  - **Rendimiento de habilidades (`skills`)**: registra tasa de éxito y duración promedio de cada rutina.
  - **Auto-ajuste en tiempo real (`tuning`)**: mide velocidad real (`blq/min`) y tasa de acierto sobre ViaProxy para ajustar automáticamente `placeDelayMs` entre `10ms` y `85ms`.

### 2. Minería Autónoma Pro y Minero de Netherite (`lib/miner.js`)
- **Branch Mining profesional (ramales cada 3 bloques)**: baja en escalera segura `1x3` hasta la capa óptima (`Y = -52` diamantes/redstone, `Y = -16` oro, `Y = 16` hierro, `Y = 48` carbón/cobre) y abre pasillos paralelos cada 3 bloques para exponer ~3× más vetas.
- **Modo Minero de Netherite (`Y = 15` en el Nether)**: verifica dimensión Nether, equipa armadura de oro contra Piglins, revisa **2 bloques adelante contra lava rápida del Nether** y mina *Ancient Debris* (`!mina netherite`).
- **Límite duro anti-bedrock**: jamás pica hacia abajo en `Y <= -54`, ignora menas pegadas a bedrock (`Y <= -56`) y sube en escalera o pilar vertical si cae a `Y <= -55`.
- **Doble pico inteligente**: reserva el pico con *Fortune* / mejores encantamientos exclusivamente para menas valiosas y usa un pico secundario para piedra/deepslate común. Nunca pica minerales con espada.
- **Verificación real de drops**: confirma que cada mineral valioso entró al inventario; si quedó en un hueco, despeja el corredor `1x2` para recogerlo.
- **Cofres de seguridad en la mina y regreso automático a casa**:
  - Cada 28 diamantes crea un cofre temporal (`cofre_mina`) para proteger el botín.
  - Al terminar la expedición, **pasa primero a recoger todos sus cofres temporales de la mina**, rompe el cofre vacío, sube a la superficie, viaja por tramos de 40 bloques hasta `"casa"` (sin límite de 140m) y deposita automáticamente todo en los cofres de la base.
- **Supervivencia subterránea**: escape inmediato de asfixia por grava/arena, escudo contra lagos de lava (`isOverLava`), defensa *hit-and-run* + escudo contra Creepers en cueva, auto-crafteo de antorchas y picos de repuesto, y descarte de basura cuando se llena la mochila.

### 3. Mega-Constructor en Ráfaga, Arquitecto IA e Importador `.schem`/`.litematic` (`lib/builder.js`, `lib/blueprints.js`, `lib/ai-builder.js`, `lib/schematics.js`)
- **Construcción en Ráfaga (*Burst-Place*) + Locomoción Directa**: coloca en ráfaga continua todos los bloques al alcance (`<= 4.35` bloques) sin esperar A*, usa locomoción vectorial directa en distancias cortas y bloquea **un solo material uniforme** abundante en la zona (`cobblestone` en superficie, `cobbled_deepslate` bajo tierra, o los tablones del bosque cercano).
- **Persistencia en disco (`active_build.json`)**: recuerda coordenadas exactas, dimensiones y bloque; al reiniciar escanea el progreso real en el mundo y continúa donde se quedó (`!sigue construyendo la casa`).
- **Acabados reales**: coloca antorchas interiores en cada piso y puertas en la entrada principal al terminar.
- **Arquitecto 3D por IA (`lib/ai-builder.js`)**: diseña y construye cualquier estructura que pidas (`!diseña y construye un barco pirata`) usando primitivas (`boxes`, `cylinders`, `domes`, `pyramids`, `roofs`, `blocks`) hasta 5,000 bloques y guarda el plano en `schematics/ai_<nombre>.json`.
- **Importador de `.schem` / `.litematic` / `.json` (`lib/schematics.js`)**: coloca archivos en `schematics/` y constrúyelos con `!construye plano <nombre>`.
- **Portal al Nether automático**: `!construye portal al nether` arma el marco `4×5`, lo enciende con mechero y guarda el waypoint `"portal_nether"`.
- **Recolección masiva automática**: si se queda sin material en inventario y cofres, abre cantera o tala árboles hasta juntar **10 stacks (`640 bloques`)** y regresa solo a seguir la obra.
- **Casa grande de 2 pisos por defecto**: mínimo `11×11×8` (Planta Baja con entrada `2×3`, escalera interior, Entrepiso con hueco de escalera, Planta Alta con ventanas panorámicas y techo).
- **Anclado a sus patas + cofres siempre adentro**: toma exactamente el nivel `Y` donde está parado como base del primer piso, reemplaza solo 1 capa de suelo (`Y - 1`), detecta todos los cofres/hornos/mesas/camas cercanos (radio 14) y ajusta tamaño/origen para envolverlos todos adentro sin romper ninguno.
- **7 Mega-Construcciones monumentales (1,200 – 2,400+ bloques)**:
  - `castillo`: fortaleza medieval `17×17` con 4 torres esquineras altas con almenas, muralla con pasarela de guardia, arco de entrada y torreón central de 2 pisos.
  - `mansion`: mansión moderna de 3 pisos (`15×15×12`) con balcones, ventanales, escalera continua y azotea mirador.
  - `piramide`: pirámide escalonada `21×21` con entrada monumental y cámara interior hueca con pilares.
  - `coliseo` (`arena`): anfiteatro `21×21` con gradas en 3 niveles, arcos perimetrales y 2 entradas opuestas.
  - `templo` (`catedral`): templo `19×13` con columnata exterior clásica, nave interior y techo a dos aguas.
  - `rascacielos` (`faro`): torre de 5 pisos (`9×9×20`) con escalera interior y mirador superior.
  - `fortaleza` (`muralla`): perímetro fortificado `21×21` con pasarela de arqueros y 4 torres de esquina.
- **Modo imparable**:
  - Ordenamiento por capa `Y` y **vecino más cercano** (`sortPlanByLayerAndProximity`) para construir 2–3× más rápido.
  - **Andamio/pilar automático (`pillarUpTowardY`)** para alcanzar pisos altos y techos, hasta 25 pasadas de completado.
  - Despeja automáticamente bloques que estorban (tierra, pasto, árboles, piedra) protegiendo cofres y utilidades.
  - **Auto-recolección de materiales (`gatherMaterialForBuild`)**: si se queda sin material en inventario y cofres, busca hasta 48 bloques alrededor (e incluso excava fuera de la casa hasta llegar a la capa de piedra si está sobre llanura de tierra) y regresa a continuar la obra.
- También soporta **reemplazo masivo de materiales** (`reemplaza madera por piedra`) y **aplanado de terreno** (`aplana`).

### 4. Combate Pro, Boss Hunter, Guardaespaldas, Explorador y Pesca AFK (`bot.js`, `lib/survival.js`)
- **Cazador de Bosses y Raids (`!caza boss`, `!mata al dragon`, `!mata al wither`, `!defiende raid`)**: bebe pociones, destruye cristales del End primero, dispara arco con *strafing* lateral y mete *Jump-Crits* cuerpo a cuerpo.
- **Modo Guardaespaldas Pro (`!guardaespaldas`)**: te escolta de cerca con escudo, arco y antorchas, y rescata tu loot automáticamente si caes.
- **Modo Explorador / Cartógrafo (`!explora`)**: camina en espiral descubriendo aldeas, portales en ruinas, dungeons/spawners, geodas y strongholds, guardando un waypoint por cada hallazgo.
- **Granja de Pesca AFK (`!pesca afk`)**: pesca continua con su mejor caña encantada depositando libros encantados, monturas y tesoros en el cofre cercano.
- **Auto-reparación con *Mending***: si una herramienta con *Mending* baja de 30% de durabilidad, la equipa y recoge orbes de XP cercanos para repararla.
- **Cola de Misiones (*Task Queue*)**: encadena órdenes con `luego`, `despues` o `;` (ej. `!mina 32 hierro, luego cocina, luego guarda todo`) o gestiónalas en vivo desde el Panel Web.
- **Equipo Multi-Bot (`start-team.ps1`)**: lanza 2 o 3 bots coordinados (`GeminiMiner`, `GeminiBuilder`, `GeminiGuard`) en puertos `3000..3002` compartiendo `waypoints.json`, `memory.json` y cofres.
- **MLG Water Bucket automático**: detecta caídas rápidas (`velocity.y < -0.62`), equipa la cubeta de agua, la coloca justo antes del impacto y la recoge al instante (**0 daño por caída**).
- **Cubo de agua y Kit Completo de 6 herramientas obligatorio**: mantiene y craftea automáticamente **espada, pico, hacha, pala, azada y cubo con agua** (llena el cubo en la fuente de agua más cercana y jamás los deposita al vaciar inventario).
- **Combate nivel Pro**:
  - **Golpes críticos reales (*Jump-Crits*)**: salta y golpea justo al empezar a caer (**+50% de daño**).
  - **Strafing lateral + escudo** contra esqueletos y saqueadores; retiro táctico + escudo contra Creepers.
  - **Filtro de altura (`±5` bloques de `Y`) y línea de visión (`raycast`)**: ignora mobs en cuevas subterráneas o detrás de muros cerrados.
  - **Autodefensa universal (`defendImmediateSelfThreat`)**: se defiende inmediatamente de zombies/mobs cercanos incluso mientras construye, cosecha o viaja.
- **Movimiento fluido y destrabe universal**:
  - `allowSprinting = true` y `scafoldingBlocks = []` (no pone tierra basura al caminar).
  - **Auto-Jump nativo en `physicsTick`**: salta al instante contra cualquier bloque de 1 de altura bajo la cintura.
  - **Instintos de destrabe por 3 niveles**: abrir puertas / saltar adelante → salto + strafe → pilar vertical si cae en un hoyo o picar bloque natural que obstruye.
  - **Puertas inteligentes**: abre puertas/vallas al pasar y las cierra 1.6s después.
  - **Casa automática en la cama**: cada vez que duerme en una cama (o reaparece tras morir), actualiza automáticamente el waypoint `"casa"` a esa cama.
- **Tareas persistentes tras morir o reconectar (`activeUserTask`)**: al revivir, primero va a recoger su loot en `ultima_muerte` (si está a ≤ 80m), se re-equipa y **retoma automáticamente** la construcción, minería o tarea que estaba haciendo.

### 5. Blindaje Global Anti-Congelamiento (`bot.js`)
- **Timeouts globales en `bot.once('login')`** aplicados a todos los módulos: `bot.pathfinder.goto` (`16s`), `bot.placeBlock` (`4s`), `bot.craft` (`7.5s`) y `digWithTimeout` dinámico en minería.
- **Watchdog de actividad y `isBusyAction`**: libera automáticamente candados trabados (>18s), reinicia tareas congeladas (>75s) y reconecta si el socket con ViaProxy queda en silencio >30s.
- **Protección contra saturación de ViaProxy**: lock de no-solapamiento (`isMainTickRunning`) en el loop principal, `try/catch` en `tick_end` y *backoff* exponencial en reconexiones (hasta 30s).

### 6. Gestión de Cofres, Granja y Base (`lib/chests.js`, `lib/gathering.js`, `lib/survival.js`)
- **Organizador inteligente por categorías**: clasifica cofres en `comida`, `madera`, `piedra`, `minerales`, `equipo` y `otros`, deposita excedentes conservando el kit de 6 herramientas + armadura + comida, y craftea cofres nuevos si se llenan.
- **Crafteo universal recursivo**: acepta nombres en español o inglés, sub-craftea ingredientes (troncos → tablones → palos → mesa) y extrae materiales faltantes de cofres cercanos.
- **Encantamiento automático** en mesa de encantamientos, **hornos automáticos**, **granja/cosecha/siembra**, **caza y reproducción de animales**, **patrullaje de base** y **comercio con aldeanos**.

### 7. Consola Web de Operaciones en Vivo (`lib/dashboard.js` — `http://127.0.0.1:3000`)
Interfaz de pantalla completa (`100vh`) en 3 columnas con cero parpadeo (`setHtmlIfChanged`) y 7 pestañas:
- **`CONSOLE`**: logs en vivo filtrables por categoría, búsqueda, pausa, caja de comandos con **historial `↑ / ↓`** y **Mission Queue** en la barra lateral.
- **`MINIMAP`**: mapa topográfico estilo Minecraft con zoom independiente, pan, doble clic para caminar y **filtros de capas** (`Mobs`, `Ores`, `Chests`, `Lava`, `Trail`).
- **`BUILDER`**: selector de material, botones de 1 clic para las 8 mega-construcciones + `Portal Nether`, **AI 3D Architect** y lista de `schematics/` con botón **`Build`**.
- **`BRAIN`**: currículo Voyager (8 niveles), velocidad récord (`blq/min`) y `placeDelayMs` auto-ajustado, tasa de éxito, capas `Y` óptimas analizadas, tasa de éxito por habilidad/decisión, reglas aprendidas y tácticas de combate.
- **`WORLD & CHAT`**: gráfica en vivo de TPS y diamantes/hora, Waypoints CRUD y chat del servidor.
- **`PLAYERS & MOBS`** y **`CONTROL`**: jugadores online, entidades cercanas y pad manual W/A/S/D.
- **Inventario Pro**: buscador en tiempo real, botones **`Eq`** (equipar) y **`Drop`** por ítem, botón **`Junk`** (tirar basura) y barra de **Live Construction**.

---

## Pruebas automatizadas

```bash
npm test
```
Ejecuta [test/run-tests.js](test/run-tests.js) verificando sintaxis de todos los módulos, los 7 mega-planos, el importador de schematics, el motor de memoria/auto-tuning y el currículo de 8 niveles.

---

## Arquitectura del proyecto

```text
├── bot.js               # Núcleo del bot, blindaje global, combate pro, MLG, auto-jump y tareas persistentes
├── start-bot.ps1        # Arranca ViaProxy (si no corre) y ejecuta bot.js automáticamente
├── start-proxy.ps1      # Arranca ViaProxy leyendo variables desde .env
├── .env.example         # Plantilla de configuración (copiar a .env, nunca subir .env)
└── lib/
    ├── ai-brain.js      # Integración con Google Gemini (Tool Calling JSON + reflexión)
    ├── blueprints.js    # 7 mega-construcciones monumentales (castillo, mansión, pirámide, coliseo, templo, rascacielos, fortaleza)
    ├── builder.js       # Constructor imparable (casa 2 pisos, andamios, auto-recolección, reemplazo y aplanado)
    ├── chests.js        # Organizador de cofres por categorías y depósito inteligente
    ├── dashboard.js     # Consola Web de Operaciones en tiempo real (6 pestañas + Drop de inventario)
    ├── gathering.js     # Caza, reproducción de animales, túneles y refugio rápido
    ├── learner.js       # Motor de aprendizaje continuo, auto-reflexión y currículo Voyager de 8 niveles
    ├── memory.js        # Memoria persistente local (vetas, capas Y, combate, peligros, lecciones y skills)
    ├── miner.js         # Minería autónoma (branch mining, doble pico, cofres seguros, anti-bedrock y regreso a casa)
    ├── survival.js      # Crafteo recursivo, hornos, cofres y encantamientos
    └── waypoints.js     # Guardado local de coordenadas (casa, ultima_muerte, cofre_mina, personalizados)
```

---

## Instalación y configuración

### Requisitos
- **Node.js 20+**
- **Java 21+** (para ViaProxy, si tu servidor es versión `26.3`)
- **ViaProxy**: descarga el `.jar` más reciente desde [ViaProxy Releases](https://github.com/ViaVersion/ViaProxy/releases) y colócalo en la raíz del proyecto.

### Pasos
1. Instala dependencias:
   ```bash
   npm install
   ```
2. Crea tu archivo `.env` a partir de la plantilla:
   ```powershell
   Copy-Item .env.example .env
   ```
3. Configura las variables en `.env`:
   - `PROXY_TARGET_ADDRESS`: dirección `host:puerto` de tu servidor Minecraft.
   - `PROXY_TARGET_VERSION`: versión del servidor (ej. `26.3`).
   - `BOT_USERNAME`: nombre del bot en el servidor.
   - `GEMINI_API_KEY`: clave de Google Gemini (opcional; habilita lenguaje natural y reflexiones con IA).
   - `ALLOWED_PLAYERS`: lista separada por comas de jugadores autorizados a darle órdenes (vacío = cualquiera).
4. Inicia el proxy y el bot:
   ```powershell
   .\start-bot.ps1
   ```
5. Abre la Consola Web en **`http://127.0.0.1:3000`**.

---

## Guía rápida de comandos en el chat

Por defecto el bot responde únicamente cuando lo llamas con **`gemini ...`**, **`bot ...`** o **`!comando`** (desde el Panel Web no requiere prefijo):

| Categoría | Comandos de ejemplo |
|---|---|
| Minería | `!mina 32 diamantes`, `!mina hierro`, `!mina carbon`, `!mina obsidiana`, `!tala madera` |
| Mega-Construcciones | `!construye una casa`, `!construye un castillo`, `!construye una mansion`, `!construye una piramide`, `!construye un coliseo`, `!construye un templo`, `!construye un rascacielos`, `!construye una fortaleza` |
| Edición de terreno | `!remplaza madera por piedra`, `!aplana`, `!construye una torre de piedra` |
| Herramientas y Crafteo | `!crea tus herramientas`, `!craftea pantalon de hierro`, `!crea las piezas de armadura que te faltan`, `!encanta` |
| Cofres e Inventario | `!ordena cofres`, `!guarda todo`, `!traeme hierro`, `!dame diamante`, `!dame tierra` |
| Base y Waypoints | `!duerme`, `!guarda casa`, `!ve a casa`, `!ve por tu loot`, `!ponte a trabajar`, `!patrulla`, `!tradea`, `!cultiva`, `!cocina` |
| Aprendizaje Autónomo | `!aprende solo` (`!juega solo`), `!progreso`, `!que has aprendido` |
| Combate y PvP | `!ataca a <jugador>`, `!modo pvp`, `!pelea conmigo`, `!pacifico`, `!sigueme` |
| Control y Escucha | `!para`, `!estado`, `gemini escucha todo`, `gemini solo cuando te llame` |
