# Minecraft Autonomous Companion Bot (Mineflayer + Gemini AI)

Bot autónomo de Minecraft construido con **Node.js**, **Mineflayer**, **mineflayer-pathfinder**, **ViaProxy** (compatible con servidores **26.3** mediante traducción a `1.21.11`) y **Google Gemini** para comprensión en lenguaje natural, tool calling y aprendizaje persistente.

---

## Características principales

### Minería autónoma y expediciones largas (`lib/miner.js`)
- Baja en **escalera segura 1x3** hasta la altura óptima del mineral (`Y=-54` diamantes/redstone, `Y=-16` oro, `Y=16` hierro, `Y=48` carbón/cobre) y realiza túneles de búsqueda sin picar nunca directo hacia abajo ni hacia lava.
- **Verificación real en inventario**: comprueba que cada diamante/mineral valioso realmente entró al inventario; si quedó en un hueco, despeja el corredor `1x2` (cintura + cabeza) para recogerlo.
- **Selección de herramientas encantadas**: prioriza automáticamente picos y espadas encantados (Fortuna, Eficiencia, Irrompibilidad, Reparación) y nunca pica menas con espada.
- **Auto-crafteo en la mina**: craftea antorchas con el carbón minado y picos de repuesto cuando baja la durabilidad; guarda minerales valiosos en un cofre de seguridad cada 28 diamantes (`cofre_mina`).
- **Escape de bedrock y hoyos**: si queda rodeado por bedrock o en un pozo, abre salida lateral, en escalera hacia arriba o en pilar vertical `1x1`.
- **Gestión de inventario**: tira basura de bajo valor (tierra, grava, exceso de adoquín, carne podrida) cuando se llena la mochila.

### Supervivencia y combate (`bot.js`, `lib/survival.js`)
- **Protecciones anti-muerte**: auto-comer temprano (`vida <= 16` o `hambre <= 17`), **búnker de emergencia 1x2** si baja a vida crítica (`<= 8`) o sin comida en cueva profunda, retiro táctico con escudo contra creepers, auto-tótem en mano secundaria, pociones de emergencia y cubeta de agua contra fuego.
- **Puertas inteligentes**: abre puertas de madera y puertas de valla cerradas al caminar y las cierra 1.6s después de cruzarlas.
- **Dormir automático de noche** si hay una cama cercana.
- **PvP y defensa**: ataca mobs hostiles, jugadores específicos por nombre o modo PvP libre.
- **Crafteo universal recursivo**: craftea cualquier ítem de Minecraft en español o inglés (sub-craftea tablones, palos y mesa de crafteo, y saca ingredientes faltantes de cofres cercanos) + **encantamiento automático** en mesa de encantamientos.

### Gestión de cofres, construcción y granja (`lib/chests.js`, `lib/builder.js`, `lib/gathering.js`)
- **Organizador por categorías**: separa cofres por `comida`, `madera`, `piedra/bloques`, `minerales`, `equipo` y `otros`, deposita el inventario del bot y craftea/coloca cofres nuevos si hacen falta.
- **Constructor avanzado**: reemplaza bloques de un material por otro en la casa (sin tocar cofres, camas ni hornos), construye estructuras (`casa`, `torre`, `muro`, `piso`, `techo`) sacando material de cofres cercanos y aplana terreno.
- **Granja completa**: cosecha y replanta cultivos maduros y siembra semillas en tierra arada vacía.

### Memoria, auto-aprendizaje y Panel Web (`lib/memory.js`, `lib/ai-brain.js`, `lib/dashboard.js`)
- **Memoria persistente local (`memory.json`)**: recuerda coordenadas de vetas encontradas, zonas de peligro/muerte y lecciones aprendidas que se inyectan en el cerebro de Gemini.
- **Modo jugador autónomo (`juega solo`)**: decide solo qué necesita (comida, armadura, madera, carbón, hierro, diamantes) y progresa solo.
- **Panel Web técnico en vivo (`http://127.0.0.1:3000`)**: telemetría en una sola pantalla (`100vh`) con vida, hambre, coordenadas, inventario en tabla, memoria, consola filtrable por categoría y caja de comandos.

---

## Arquitectura del proyecto

```text
├── bot.js               # Núcleo del bot, eventos, combate, supervivencia y comandos
├── start-bot.ps1        # Arranca ViaProxy (si no corre) y el bot automáticamente
├── start-proxy.ps1      # Arranca ViaProxy leyendo variables desde .env
├── .env.example         # Plantilla de configuración (copiar a .env)
└── lib/
    ├── ai-brain.js      # Integración con Gemini (Tool Calling JSON + reflexión)
    ├── builder.js       # Reemplazo de bloques, construcción de estructuras y aplanado
    ├── chests.js        # Organizador de cofres por categorías y depósito rápido
    ├── dashboard.js     # Consola y telemetría web local en tiempo real
    ├── gathering.js     # Caza, reproducción de animales, túneles y refugio rápido
    ├── memory.js        # Memoria persistente de vetas, peligros y lecciones
    ├── miner.js         # Minería autónoma, verificación de drops y escape de bedrock
    ├── survival.js      # Crafteo recursivo, hornos, cofres y encantamientos
    └── waypoints.js     # Guardado local de coordenadas (casa, muerte, cofre_mina)
```

---

## Instalación y uso

### Requisitos
- **Node.js 20+**
- **Java 21+** (para ViaProxy, si tu servidor es versión `26.3`)
- **ViaProxy**: descarga el `.jar` más reciente desde [ViaProxy Releases](https://github.com/ViaVersion/ViaProxy/releases) y colócalo en la raíz del proyecto.

### Configuración
1. Instala las dependencias:
   ```bash
   npm install
   ```
2. Crea tu archivo `.env` copiando `.env.example`:
   ```powershell
   Copy-Item .env.example .env
   ```
3. Edita `.env` con la dirección de tu servidor (`PROXY_TARGET_ADDRESS`) y, opcionalmente, tu `GEMINI_API_KEY`.
4. Inicia el bot y el proxy:
   ```powershell
   .\start-bot.ps1
   ```
5. Abre el panel web en tu navegador: **`http://127.0.0.1:3000`**.

---

## Comandos principales en el chat

Por defecto el bot **ignora las pláticas normales entre jugadores** para no interrumpir su trabajo. Llámalo con `gemini ...`, `bot ...` o `!comando` (desde el Panel Web no hace falta prefijo):

| Categoría | Ejemplos |
|---|---|
| Minería | `!mina 32 diamantes`, `!mina carbon`, `!mina hierro`, `!tala madera` |
| Cofres | `!ordena los cofres por tipo de items`, `!guarda todo lo de tu inventario en los cofres`, `!traeme hierro` |
| Crafteo y encantamientos | `!craftea pantalon de hierro`, `!crea las piezas de armadura que te faltan`, `!encanta` |
| Construcción | `!remplaza toda la madera de la casa por piedra`, `!construye una casa de piedra`, `!aplana` |
| Granja y base | `!cultiva`, `!ponte a trabajar`, `!cocina`, `!duerme`, `!guarda casa`, `!ve a casa` |
| Combate y PvP | `!ataca a <jugador>`, `!modo pvp`, `!pelea conmigo`, `!pacifico` |
| Autonomía y control | `!juega solo`, `!que has aprendido`, `!estado`, `!para` |
| Modo de escucha | `gemini escucha todo` / `gemini solo cuando te llame` |
