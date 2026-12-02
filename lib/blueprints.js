const { Vec3 } = require('vec3')

function addUnique(map, origin, x, y, z, kind = 'main', phase = 1) {
  const key = `${x},${y},${z}`
  if (!map.has(key)) {
    map.set(key, { pos: origin.offset(x, y, z), kind, phase })
  }
}

function getMegaBlueprintSpec(kindNorm) {
  if (kindNorm.includes('ciudadela') || kindNorm.includes('imperio')) return { id: 'ciudadela', w: 45, l: 45, h: 26, allowUpTo: 55 }
  if (kindNorm.includes('gran piramid') || kindNorm.includes('gran_piramid') || kindNorm.includes('megapiramid') || kindNorm.includes('giza')) return { id: 'gran_piramide', w: 55, l: 55, h: 28, allowUpTo: 61 }
  if (kindNorm.includes('catedral gotic') || kindNorm.includes('catedral_gotic') || kindNorm.includes('megacatedral')) return { id: 'catedral_gotica', w: 43, l: 31, h: 30, allowUpTo: 51 }
  if (kindNorm.includes('megatorre') || kindNorm.includes('babel') || kindNorm.includes('zigurat')) return { id: 'megatorre', w: 31, l: 31, h: 42, allowUpTo: 37 }
  if (kindNorm.includes('castillo')) return { id: 'castillo', w: 29, l: 29, h: 18, allowUpTo: 35 }
  if (kindNorm.includes('mansion') || kindNorm.includes('mansión')) return { id: 'mansion', w: 15, l: 15, h: 12, allowUpTo: 21 }
  if (kindNorm.includes('piramid') || kindNorm.includes('pirámid')) return { id: 'piramide', w: 21, l: 21, h: 11, allowUpTo: 23 }
  if (kindNorm.includes('coliseo') || kindNorm.includes('arena')) return { id: 'coliseo', w: 21, l: 21, h: 9, allowUpTo: 23 }
  if (kindNorm.includes('templo') || kindNorm.includes('catedral')) return { id: 'templo', w: 19, l: 13, h: 12, allowUpTo: 23 }
  if (kindNorm.includes('rascacielo') || kindNorm.includes('faro')) return { id: 'rascacielos', w: 9, l: 9, h: 20, allowUpTo: 13 }
  if (kindNorm.includes('fortaleza') || kindNorm.includes('muralla')) return { id: 'fortaleza', w: 21, l: 21, h: 8, allowUpTo: 25 }
  return null
}

function generateMegaBlueprint(id, origin, w, l, h, hasGlass) {
  const map = new Map()
  const put = (x, y, z, kind = 'main', phase = 1) => addUnique(map, origin, x, y, z, kind, phase)
  const midX = Math.floor(w / 2)
  const midZ = Math.floor(l / 2)

  if (id === 'castillo') {
    // MEGA-CASTILLO MEDIEVAL (29x29x18 por defecto) en fases ordenadas de abajo hacia arriba:
    // Fase 1: Gran patio base (y = -1)
    // Fase 2: Murallas exteriores altas + gran portón arqueado + pasarela de guardia + escalera a muralla
    // Fase 3: 4 Torres esquineras gigantes (6x6, h=16) con pisos internos y almenas
    // Fase 4: Torres gemelas del portón (Barbacana)
    // Fase 5: Gran Torreón Real central de 3 pisos (13x13, h=18) con escaleras interiores y corona almenada
    const wallH = Math.max(7, Math.min(9, Math.floor(h * 0.42)))
    const towerW = w >= 25 ? 6 : 4
    const towerH = Math.max(15, h - 2)
    const keepH = Math.max(17, h)

    // FASE 1: Gran patio base completo (y = -1)
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < l; z++) put(x, -1, z, 'main', 1)
    }

    // FASE 2: Murallas exteriores + gran portón arqueado 5x5 en z=0 + pasarela de guardia de 2 bloques
    for (let y = 0; y <= wallH; y++) {
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          const isPerim = x === 0 || x === w - 1 || z === 0 || z === l - 1
          if (!isPerim) continue
          // Gran portón arqueado en z=0 (5 de ancho x 5 de alto)
          if (z === 0 && Math.abs(x - midX) <= 2 && y < 4) continue
          if (z === 0 && Math.abs(x - midX) <= 1 && y === 4) continue
          if (z === 0 && x === midX && y === 5) continue
          if (y === wallH && (x + z) % 2 !== 0) continue // Almenas en todo el perímetro
          put(x, y, z, 'main', 2)
        }
      }
    }
    // Pasarela de guardia de 2 bloques de ancho en y = wallH - 1
    for (let x = 1; x < w - 1; x++) {
      for (let z = 1; z < l - 1; z++) {
        if (x <= 2 || x >= w - 3 || z <= 2 || z >= l - 3) {
          put(x, wallH - 1, z, 'main', 2)
        }
      }
    }
    // Escalera ancha de 2 bloques desde el patio hasta la pasarela de la muralla izquierda
    for (let step = 0; step < wallH - 1; step++) {
      for (const sx of [3, 4]) {
        put(sx, step, Math.min(l - 4, 7 + step), 'main', 2)
      }
    }

    // FASE 3: 4 Torres esquineras gigantes (6x6) con pisos internos y almenas
    const corners = [[0, 0], [w - towerW, 0], [0, l - towerW], [w - towerW, l - towerW]]
    for (const [cx, cz] of corners) {
      for (let y = 0; y <= towerH; y++) {
        for (let dx = 0; dx < towerW; dx++) {
          for (let dz = 0; dz < towerW; dz++) {
            const isEdge = dx === 0 || dx === towerW - 1 || dz === 0 || dz === towerW - 1
            if (y === wallH - 1 || y === towerH - 1) {
              // Plataformas de piso y azotea de la torre
              put(cx + dx, y, cz + dz, 'main', 3)
            } else if (y === towerH) {
              if (isEdge && (dx + dz) % 2 === 0) put(cx + dx, y, cz + dz, 'main', 3)
            } else if (isEdge) {
              // Puerta interior de acceso en planta baja y en pasarela
              const isInnerDoorX = (cx === 0 && dx === towerW - 1) || (cx > 0 && dx === 0)
              const isInnerDoorZ = (cz === 0 && dz === towerW - 1) || (cz > 0 && dz === 0)
              if ((isInnerDoorX || isInnerDoorZ) && ((y >= 0 && y <= 2) || (y >= wallH && y <= wallH + 2)) && (dx === Math.floor(towerW / 2) || dz === Math.floor(towerW / 2))) {
                continue
              }
              // Aspilleras / ventanas defensivas
              if ((y === 3 || y === 4 || y === 10 || y === 11) && (dx === Math.floor(towerW / 2) || dz === Math.floor(towerW / 2))) continue
              put(cx + dx, y, cz + dz, 'main', 3)
            }
          }
        }
      }
    }

    // FASE 4: Torres gemelas del portón principal (Barbacana flanqueando la entrada en z=0..3)
    const gateTowers = [midX - 5, midX + 3]
    const gateTowerH = Math.min(towerH - 2, wallH + 5)
    for (const gx of gateTowers) {
      if (gx <= towerW || gx + 3 >= w - towerW) continue
      for (let y = 0; y <= gateTowerH; y++) {
        for (let dx = 0; dx < 3; dx++) {
          for (let dz = 0; dz < 3; dz++) {
            const isEdge = dx === 0 || dx === 2 || dz === 0 || dz === 2
            if (y === gateTowerH - 1) put(gx + dx, y, dz, 'main', 4)
            else if (y === gateTowerH && isEdge && (dx + dz) % 2 === 0) put(gx + dx, y, dz, 'main', 4)
            else if (isEdge) put(gx + dx, y, dz, 'main', 4)
          }
        }
      }
    }

    // FASE 5: Gran Torreón Real central de 3 pisos (13x13, h=18) con escaleras interiores y corona almenada
    const kx1 = Math.floor(w * 0.27)
    const kx2 = Math.floor(w * 0.73)
    const kz1 = Math.floor(l * 0.27)
    const kz2 = Math.floor(l * 0.73)
    const keepFloor2 = 5
    const keepFloor3 = 10
    const keepRoof = keepH - 2

    for (let y = 0; y <= keepH; y++) {
      for (let x = kx1; x <= kx2; x++) {
        for (let z = kz1; z <= kz2; z++) {
          const isKWall = x === kx1 || x === kx2 || z === kz1 || z === kz2
          if (y === keepFloor2 || y === keepFloor3 || y === keepRoof) {
            // Entrepisos dejando hueco de escalera de 2 bloques (x = kx1+1..kx1+2)
            const isStairHole = (y === keepFloor2 || y === keepFloor3) &&
              (x === kx1 + 1 || x === kx1 + 2) && z >= kz1 + 2 && z <= kz1 + 6
            if (!isStairHole) put(x, y, z, 'main', 5)
          } else if (y === keepH - 1 || y === keepH) {
            // Corona almenada del torreón real
            if (isKWall && (y === keepH - 1 || (x + z) % 2 === 0)) put(x, y, z, 'main', 5)
          } else if (isKWall && y < keepRoof) {
            // Gran entrada real en z = kz1 (3 de ancho x 4 de alto)
            if (z === kz1 && Math.abs(x - midX) <= 1 && y < 4) continue
            // Ventanales altos en cada piso del torreón
            const isKeepWinY = (y === 2 || y === 3 || y === keepFloor2 + 2 || y === keepFloor2 + 3 || y === keepFloor3 + 2 || y === keepFloor3 + 3)
            const isKeepWin = isKeepWinY && (
              ((x === kx1 || x === kx2) && Math.abs(z - midZ) <= 2) ||
              ((z === kz1 || z === kz2) && Math.abs(x - midX) <= 2 && !(z === kz1 && y < 5))
            )
            if (isKeepWin) {
              if (hasGlass) put(x, y, z, 'glass', 5)
              continue
            }
            put(x, y, z, 'main', 5)
          }
        }
      }
    }
    // Escaleras anchas de 2 bloques dentro del torreón (Piso 1 -> Piso 2 y Piso 2 -> Piso 3)
    for (let step = 0; step < keepFloor2; step++) {
      for (const sx of [kx1 + 1, kx1 + 2]) put(sx, step, Math.min(kz2 - 1, kz1 + 2 + step), 'main', 5)
    }
    for (let step = 0; step < keepFloor3 - keepFloor2; step++) {
      for (const sx of [kx1 + 1, kx1 + 2]) put(sx, keepFloor2 + step, Math.min(kz2 - 1, kz1 + 2 + step), 'main', 5)
    }
  } else if (id === 'mansion') {
    const floors = 3
    const floorH = 4
    const totalH = floors * floorH
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < l; z++) put(x, -1, z)
    }
    for (let y = 0; y < totalH; y++) {
      const localY = y % floorH
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          const isWall = x === 0 || x === w - 1 || z === 0 || z === l - 1
          if (!isWall) continue
          if (z === 0 && (x === midX || x === midX - 1) && y <= 2) continue
          const isWin = (localY === 1 || localY === 2) && (
            ((x === 0 || x === w - 1) && Math.abs(z - midZ) <= 3) ||
            ((z === 0 || z === l - 1) && Math.abs(x - midX) <= 3 && !(z === 0 && y < 4))
          )
          if (isWin) {
            if (hasGlass) put(x, y, z, 'glass')
            continue
          }
          put(x, y, z)
        }
      }
    }
    // Entrepisos + azotea + escalera continua
    for (let f = 1; f <= floors; f++) {
      const fy = f * floorH
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          const isHole = f < floors && (x === 1 || x === 2) && z >= 2 && z <= 6
          if (!isHole) put(x, fy, z)
        }
      }
      // Barandal en azotea
      if (f === floors) {
        for (let x = 0; x < w; x++) {
          for (let z = 0; z < l; z++) {
            if (x === 0 || x === w - 1 || z === 0 || z === l - 1) put(x, fy + 1, z)
          }
        }
      }
    }
    for (let f = 0; f < floors; f++) {
      for (let s = 0; s < floorH; s++) {
        put(1, f * floorH + s, Math.min(l - 2, 2 + s))
      }
    }
    // Balcón frontal en 2do piso
    for (let x = midX - 3; x <= midX + 3; x++) {
      put(x, floorH, -1)
      put(x, floorH, -2)
      put(x, floorH + 1, -2)
    }
  } else if (id === 'piramide') {
    const size = Math.max(15, w % 2 === 0 ? w + 1 : w)
    const layers = Math.floor(size / 2)
    const center = Math.floor(size / 2)
    for (let x = 0; x < size; x++) {
      for (let z = 0; z < size; z++) put(x, -1, z)
    }
    for (let y = 0; y <= layers; y++) {
      const min = y
      const max = size - 1 - y
      for (let x = min; x <= max; x++) {
        for (let z = min; z <= max; z++) {
          const isOuter = x === min || x === max || z === min || z === max
          if (!isOuter) continue
          // Entrada monumental frontal y pasillo hasta la cámara hueca
          if (z === min && Math.abs(x - center) <= 1 && y < 4) continue
          put(x, y, z)
        }
      }
    }
    // Pilares interiores en la cámara central
    for (let y = 0; y < 5; y++) {
      put(center - 3, y, center - 3)
      put(center + 3, y, center - 3)
      put(center - 3, y, center + 3)
      put(center + 3, y, center + 3)
    }
  } else if (id === 'coliseo') {
    const rOuter = Math.floor(Math.min(w, l) / 2)
    const cx = rOuter
    const cz = rOuter
    for (let x = 0; x <= rOuter * 2; x++) {
      for (let z = 0; z <= rOuter * 2; z++) {
        const d = Math.hypot(x - cx, z - cz)
        if (d <= rOuter + 0.4) put(x, -1, z)
        // 3 niveles de gradas escalonadas
        if (d >= rOuter - 3.5 && d <= rOuter + 0.4) {
          const tier = Math.min(3, Math.floor(d - (rOuter - 3.5)))
          for (let y = 0; y <= tier; y++) {
            if (Math.abs(x - cx) <= 1 && y < 3) continue // 2 entradas opuestas
            put(x, y, z)
          }
        }
        // Muro exterior alto con arcos
        if (d >= rOuter - 0.8 && d <= rOuter + 0.4) {
          for (let y = 0; y <= 8; y++) {
            if (Math.abs(x - cx) <= 1 && y < 4) continue
            const isArch = (y === 2 || y === 3 || y === 6 || y === 7) && ((x + z) % 3 === 0)
            if (isArch) continue
            put(x, y, z)
          }
        }
      }
    }
  } else if (id === 'templo') {
    // Base elevada 2 escalones + columnata exterior + techo a dos aguas
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < l; z++) put(x, -1, z)
    }
    // Columnas clásicas perimetrales cada 2 bloques
    for (let x = 0; x < w; x += 2) {
      for (let y = 0; y < 7; y++) {
        put(x, y, 0)
        put(x, y, l - 1)
      }
    }
    for (let z = 0; z < l; z += 2) {
      for (let y = 0; y < 7; y++) {
        put(0, y, z)
        put(w - 1, y, z)
      }
    }
    // Nave interior cerrada (retranqueada 2 bloques)
    for (let y = 0; y < 7; y++) {
      for (let x = 2; x < w - 2; x++) {
        for (let z = 2; z < l - 2; z++) {
          const isInnerWall = x === 2 || x === w - 3 || z === 2 || z === l - 3
          if (!isInnerWall) continue
          if (z === 2 && Math.abs(x - midX) <= 1 && y < 4) continue
          put(x, y, z)
        }
      }
    }
    // Techo a dos aguas
    const roofSteps = Math.floor(l / 2)
    for (let s = 0; s <= roofSteps; s++) {
      for (let x = 0; x < w; x++) {
        put(x, 7 + s, s)
        put(x, 7 + s, l - 1 - s)
      }
    }
  } else if (id === 'rascacielos') {
    const floors = 5
    const fh = 4
    const totalH = floors * fh
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < l; z++) put(x, -1, z)
    }
    for (let y = 0; y < totalH; y++) {
      const ly = y % fh
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          const isWall = x === 0 || x === w - 1 || z === 0 || z === l - 1
          if (!isWall) continue
          if (z === 0 && x === midX && y <= 2) continue
          const isWin = (ly === 1 || ly === 2) && x > 0 && x < w - 1 || ((x === 0 || x === w - 1) && z > 0 && z < l - 1 && (ly === 1 || ly === 2))
          if (isWin && !(x === 0 && z === 0) && !(x === w - 1 && z === 0) && !(x === 0 && z === l - 1) && !(x === w - 1 && z === l - 1)) {
            if (hasGlass) put(x, y, z, 'glass')
            continue
          }
          put(x, y, z)
        }
      }
    }
    for (let f = 1; f <= floors; f++) {
      const fy = f * fh
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          const hole = f < floors && (x === 1 || x === 2) && z >= 1 && z <= 4
          if (!hole) put(x, fy, z)
        }
      }
      if (f === floors) {
        for (let x = 0; x < w; x++) {
          for (let z = 0; z < l; z++) {
            if (x === 0 || x === w - 1 || z === 0 || z === l - 1) put(x, fy + 1, z)
          }
        }
      }
    }
    for (let f = 0; f < floors; f++) {
      for (let s = 0; s < fh; s++) put(1, f * fh + s, 1 + s)
    }
  } else if (id === 'ciudadela') {
    // GRAN CIUDADELA IMPERIAL (45x45x26, >12,000 bloques) — Ideal para construir toda la noche
    // Fase 1: Gran explanada imperial (y=-1)
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < l; z++) put(x, -1, z, 'main', 1)
    }
    // Fase 2: Muralla exterior doble (h=10) con 4 portones arqueados y pasarela de 3 bloques
    const outerH = 10
    for (let y = 0; y <= outerH; y++) {
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          const isOuter = x === 0 || x === w - 1 || z === 0 || z === l - 1
          const isInnerWall = (x === 2 || x === w - 3) && z >= 2 && z <= l - 3 || (z === 2 || z === l - 3) && x >= 2 && x <= w - 3
          if (y === outerH - 1 && (x <= 2 || x >= w - 3 || z <= 2 || z >= l - 3)) {
            put(x, y, z, 'main', 2)
            continue
          }
          if (!isOuter && !(isInnerWall && y < outerH - 1)) continue
          const isGate = ((z <= 2 || z >= l - 3) && Math.abs(x - midX) <= 2 && y < 6) ||
            ((x <= 2 || x >= w - 3) && Math.abs(z - midZ) <= 2 && y < 6)
          if (isGate) continue
          if (y === outerH && (x + z) % 2 !== 0) continue
          put(x, y, z, 'main', 2)
        }
      }
    }
    // Fase 3: 4 Colosales torres esquineras (8x8, h=22) con 3 pisos y almenas
    const tw = 8
    const tH = Math.max(22, h - 4)
    const corners = [[0, 0], [w - tw, 0], [0, l - tw], [w - tw, l - tw]]
    for (const [cx, cz] of corners) {
      for (let y = 0; y <= tH; y++) {
        for (let dx = 0; dx < tw; dx++) {
          for (let dz = 0; dz < tw; dz++) {
            const isEdge = dx === 0 || dx === tw - 1 || dz === 0 || dz === tw - 1
            if (y === 7 || y === 14 || y === tH - 1) put(cx + dx, y, cz + dz, 'main', 3)
            else if (y === tH) { if (isEdge && (dx + dz) % 2 === 0) put(cx + dx, y, cz + dz, 'main', 3) }
            else if (isEdge) {
              if ((y % 7 === 3 || y % 7 === 4) && (dx === 3 || dx === 4 || dz === 3 || dz === 4)) continue
              put(cx + dx, y, cz + dz, 'main', 3)
            }
          }
        }
      }
    }
    // Fase 4: Segundo anillo amurallado interior (27x27, h=14)
    const m1 = 9
    const m2 = w - 10
    const mz1 = 9
    const mz2 = l - 10
    for (let y = 0; y <= 14; y++) {
      for (let x = m1; x <= m2; x++) {
        for (let z = mz1; z <= mz2; z++) {
          const isRing = x === m1 || x === m2 || z === mz1 || z === mz2
          if (y === 13 && (x <= m1 + 1 || x >= m2 - 1 || z <= mz1 + 1 || z >= mz2 - 1)) {
            put(x, y, z, 'main', 4)
            continue
          }
          if (!isRing) continue
          if ((z === mz1 || z === mz2) && Math.abs(x - midX) <= 2 && y < 5) continue
          if (y === 14 && (x + z) % 2 !== 0) continue
          put(x, y, z, 'main', 4)
        }
      }
    }
    // Fase 5: Palacio Imperial Central (15x15, 4 pisos, h=26) con escaleras interiores
    const px1 = midX - 7
    const px2 = midX + 7
    const pz1 = midZ - 7
    const pz2 = midZ + 7
    for (let y = 0; y <= h; y++) {
      for (let x = px1; x <= px2; x++) {
        for (let z = pz1; z <= pz2; z++) {
          const isPWall = x === px1 || x === px2 || z === pz1 || z === pz2
          const isFloor = y === 6 || y === 12 || y === 18 || y === h - 2
          if (isFloor) {
            const hole = y < h - 2 && (x === px1 + 1 || x === px1 + 2) && z >= pz1 + 2 && z <= pz1 + 7
            if (!hole) put(x, y, z, 'main', 5)
          } else if (y === h - 1 || y === h) {
            if (isPWall && (y === h - 1 || (x + z) % 2 === 0)) put(x, y, z, 'main', 5)
          } else if (isPWall && y < h - 2) {
            if (z === pz1 && Math.abs(x - midX) <= 2 && y < 5) continue
            const ly = y % 6
            if ((ly === 2 || ly === 3) && (Math.abs(x - midX) <= 3 || Math.abs(z - midZ) <= 3) && !(z === pz1 && y < 6)) {
              if (hasGlass) put(x, y, z, 'glass', 5)
              continue
            }
            put(x, y, z, 'main', 5)
          }
        }
      }
    }
    for (let f = 0; f < 3; f++) {
      for (let s = 0; s < 6; s++) {
        put(px1 + 1, f * 6 + s, pz1 + 2 + s, 'main', 5)
        put(px1 + 2, f * 6 + s, pz1 + 2 + s, 'main', 5)
      }
    }
  } else if (id === 'gran_piramide') {
    // GRAN PIRÁMIDE DE GIZA (55x55x28, >11,000 bloques) — Monumento escalonado + cámara real + 4 obeliscos
    // Fase 1: Plataforma base (55x55)
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < l; z++) put(x, -1, z, 'main', 1)
    }
    // Fase 2: Cuerpo monumental escalonado (capas y=0..27, doble grosor para solidez arquitectónica)
    const maxLevels = Math.min(h, Math.floor(Math.min(w, l) / 2))
    for (let y = 0; y < maxLevels; y++) {
      const minX = y
      const maxX = w - 1 - y
      const minZ = y
      const maxZ = l - 1 - y
      const phaseNum = y < 10 ? 2 : y < 20 ? 3 : 4
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          const distEdge = Math.min(x - minX, maxX - x, z - minZ, maxZ - z)
          if (distEdge > 1) continue // Caparazón de 2 bloques de grosor
          // Gran corredor ceremonial de entrada en z = minZ..midZ
          if (z <= midZ && Math.abs(x - midX) <= 2 && y < 5) continue
          put(x, y, z, 'main', phaseNum)
        }
      }
    }
    // Fase 5: Cámara Real interior (15x15x9) + 4 obeliscos esquineros
    for (let y = 0; y <= 9; y++) {
      for (let x = midX - 7; x <= midX + 7; x++) {
        for (let z = midZ - 7; z <= midZ + 7; z++) {
          const isW = x === midX - 7 || x === midX + 7 || z === midZ - 7 || z === midZ + 7
          if (y === 9) put(x, y, z, 'main', 5)
          else if (isW && !(z === midZ - 7 && Math.abs(x - midX) <= 2 && y < 5)) put(x, y, z, 'main', 5)
        }
      }
    }
    for (const [ox, oz] of [[2, 2], [w - 5, 2], [2, l - 5], [w - 5, l - 5]]) {
      for (let y = 0; y <= 14; y++) {
        const span = y < 10 ? 3 : 1
        const off = y < 10 ? 0 : 1
        for (let dx = 0; dx < span; dx++) {
          for (let dz = 0; dz < span; dz++) put(ox + off + dx, y, oz + off + dz, 'main', 5)
        }
      }
    }
  } else if (id === 'catedral_gotica') {
    // GRAN CATEDRAL GÓTICA (43x31x30, >11,000 bloques) — Nave central, transepto, 2 campanarios de 30m y bóveda
    // Fase 1: Piso de la catedral
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < l; z++) put(x, -1, z, 'main', 1)
    }
    // Fase 2: Nave principal y muros laterales altos (h=18) con ventanales góticos
    const naveH = 18
    for (let y = 0; y <= naveH; y++) {
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          const isWall = x === 0 || x === w - 1 || z === 0 || z === l - 1
          if (!isWall) continue
          if (z === 0 && Math.abs(x - midX) <= 3 && y < 7) continue // Gran pórtico gótico
          const isArchWin = (y >= 4 && y <= 13) && ((x % 5 === 2 || x % 5 === 3) || (z % 5 === 2 || z % 5 === 3))
          if (isArchWin && !(x <= 8 && z <= 8) && !(x >= w - 9 && z <= 8)) {
            if (hasGlass) put(x, y, z, 'glass', 2)
            continue
          }
          put(x, y, z, 'main', 2)
        }
      }
    }
    // Fase 3: Columnatas interiores (2 hileras de pilares gruesos 2x2) + galerías laterales en y=9
    for (let x = 4; x < w - 4; x += 6) {
      for (const pz of [7, l - 9]) {
        for (let y = 0; y < naveH; y++) {
          put(x, y, pz, 'main', 3)
          put(x + 1, y, pz, 'main', 3)
          put(x, y, pz + 1, 'main', 3)
          put(x + 1, y, pz + 1, 'main', 3)
        }
      }
    }
    for (let x = 1; x < w - 1; x++) {
      for (let z = 1; z < l - 1; z++) {
        if (z <= 6 || z >= l - 7) put(x, 9, z, 'main', 3)
      }
    }
    // Fase 4: Techo abovedado escalonado (y=18..25)
    for (let step = 0; step <= 7; step++) {
      const y = naveH + step
      for (let x = 0; x < w; x++) {
        for (let z = step; z < l - step; z++) {
          if (z === step || z === l - 1 - step || step === 7) put(x, y, z, 'main', 4)
        }
      }
    }
    // Fase 5: 2 Campanarios gemelos monumentales en la fachada (9x9, altura 30)
    for (const bx of [0, w - 9]) {
      for (let y = 0; y <= h; y++) {
        for (let dx = 0; dx < 9; dx++) {
          for (let dz = 0; dz < 9; dz++) {
            const isEdge = dx === 0 || dx === 8 || dz === 0 || dz === 8
            if (y === 10 || y === 20 || y === h - 2) put(bx + dx, y, dz, 'main', 5)
            else if (y >= h - 1) { if (isEdge && (y === h - 1 || (dx + dz) % 2 === 0)) put(bx + dx, y, dz, 'main', 5) }
            else if (isEdge) {
              if ((y >= 22 && y <= 26) && (dx >= 3 && dx <= 5 || dz >= 3 && dz <= 5)) continue // Campanario abierto
              put(bx + dx, y, dz, 'main', 5)
            }
          }
        }
      }
    }
  } else if (id === 'megatorre') {
    // MEGATORRE / TORRE DE BABEL (31x31x42, >11,000 bloques) — 7 niveles escalonados con terrazas y salones internos
    const tiers = 7
    const tierH = 6
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < l; z++) put(x, -1, z, 'main', 1)
    }
    for (let t = 0; t < tiers; t++) {
      const inset = t * 2
      const x1 = inset
      const x2 = w - 1 - inset
      const z1 = inset
      const z2 = l - 1 - inset
      const yBase = t * tierH
      const phaseNum = Math.min(5, Math.floor(t / 2) + 2)
      for (let ly = 0; ly <= tierH; ly++) {
        const y = yBase + ly
        for (let x = x1; x <= x2; x++) {
          for (let z = z1; z <= z2; z++) {
            const isWall = x === x1 || x === x2 || z === z1 || z === z2
            if (ly === tierH) {
              // Techo/terraza del nivel dejando hueco de escalera central
              const hole = t < tiers - 1 && (x === x1 + 2 || x === x1 + 3) && z >= z1 + 2 && z <= z1 + 7
              if (!hole) put(x, y, z, 'main', phaseNum)
            } else if (isWall) {
              if (t === 0 && z === z1 && Math.abs(x - midX) <= 2 && ly < 4) continue
              if ((ly === 2 || ly === 3) && ((x - x1) % 4 === 2 || (z - z1) % 4 === 2)) {
                if (hasGlass) put(x, y, z, 'glass', phaseNum)
                continue
              }
              put(x, y, z, 'main', phaseNum)
            }
          }
        }
      }
      // Escalera ancha interior en cada nivel
      if (t < tiers - 1) {
        for (let s = 0; s < tierH; s++) {
          put(x1 + 2, yBase + s, Math.min(z2 - 1, z1 + 2 + s), 'main', phaseNum)
          put(x1 + 3, yBase + s, Math.min(z2 - 1, z1 + 2 + s), 'main', phaseNum)
        }
      }
    }
  } else if (id === 'fortaleza') {
    const wallH = 6
    for (let y = 0; y <= wallH; y++) {
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          const isOuter = x === 0 || x === w - 1 || z === 0 || z === l - 1
          const isWalkway = y === wallH - 1 && (x === 1 || x === w - 2 || z === 1 || z === l - 2)
          if (isWalkway) {
            put(x, y, z)
            continue
          }
          if (!isOuter) continue
          if ((z === 0 || z === l - 1) && Math.abs(x - midX) <= 1 && y < 4) continue
          if (y === wallH && (x + z) % 2 !== 0) continue
          put(x, y, z)
        }
      }
    }
    // 4 torres de esquina
    const tw = 4
    const corners = [[0, 0], [w - tw, 0], [0, l - tw], [w - tw, l - tw]]
    for (const [cx, cz] of corners) {
      for (let y = 0; y <= 9; y++) {
        for (let dx = 0; dx < tw; dx++) {
          for (let dz = 0; dz < tw; dz++) {
            const isEdge = dx === 0 || dx === tw - 1 || dz === 0 || dz === tw - 1
            if (y === 8) put(cx + dx, y, cz + dz)
            else if (y === 9) { if (isEdge && (dx + dz) % 2 === 0) put(cx + dx, y, cz + dz) }
            else if (isEdge) put(cx + dx, y, cz + dz)
          }
        }
      }
    }
  }

  return [...map.values()]
}

module.exports = {
  getMegaBlueprintSpec,
  generateMegaBlueprint
}
