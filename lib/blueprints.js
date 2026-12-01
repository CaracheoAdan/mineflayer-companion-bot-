const { Vec3 } = require('vec3')

function addUnique(map, origin, x, y, z, kind = 'main') {
  const key = `${x},${y},${z}`
  if (!map.has(key)) {
    map.set(key, { pos: origin.offset(x, y, z), kind })
  }
}

function getMegaBlueprintSpec(kindNorm) {
  if (kindNorm.includes('castillo')) return { id: 'castillo', w: 17, l: 17, h: 12, allowUpTo: 23 }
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
  const put = (x, y, z, kind = 'main') => addUnique(map, origin, x, y, z, kind)
  const midX = Math.floor(w / 2)
  const midZ = Math.floor(l / 2)

  if (id === 'castillo') {
    const wallH = 6
    const towerW = 4
    const towerH = Math.max(11, h)
    // Piso patio
    for (let x = 0; x < w; x++) {
      for (let z = 0; z < l; z++) put(x, -1, z)
    }
    // Murallas exteriores + almenas + pasarela interior
    for (let y = 0; y <= wallH; y++) {
      for (let x = 0; x < w; x++) {
        for (let z = 0; z < l; z++) {
          const isPerim = x === 0 || x === w - 1 || z === 0 || z === l - 1
          if (!isPerim) continue
          // Gran portón arqueado en z=0
          if (z === 0 && Math.abs(x - midX) <= 1 && y < 4) continue
          if (z === 0 && x === midX && y === 4) continue
          if (y === wallH && (x + z) % 2 !== 0) continue // Almenas
          put(x, y, z)
        }
      }
    }
    // Pasarela de guardia en y = wallH - 1
    for (let x = 1; x < w - 1; x++) {
      for (let z = 1; z < l - 1; z++) {
        if (x === 1 || x === w - 2 || z === 1 || z === l - 2) put(x, wallH - 1, z)
      }
    }
    // 4 torres esquineras altas con almenas
    const corners = [[0, 0], [w - towerW, 0], [0, l - towerW], [w - towerW, l - towerW]]
    for (const [cx, cz] of corners) {
      for (let y = 0; y <= towerH; y++) {
        for (let dx = 0; dx < towerW; dx++) {
          for (let dz = 0; dz < towerW; dz++) {
            const isEdge = dx === 0 || dx === towerW - 1 || dz === 0 || dz === towerW - 1
            if (y === towerH - 1) {
              put(cx + dx, y, cz + dz) // Plataforma superior
            } else if (y === towerH) {
              if (isEdge && (dx + dz) % 2 === 0) put(cx + dx, y, cz + dz)
            } else if (isEdge) {
              // Ventana de torre
              if ((y === 4 || y === 8) && (dx === 1 || dz === 1)) continue
              put(cx + dx, y, cz + dz)
            }
          }
        }
      }
    }
    // Torreón central de 2 pisos
    const kx1 = Math.floor(w * 0.3)
    const kx2 = Math.floor(w * 0.7)
    const kz1 = Math.floor(l * 0.3)
    const kz2 = Math.floor(l * 0.7)
    for (let y = 0; y <= 8; y++) {
      for (let x = kx1; x <= kx2; x++) {
        for (let z = kz1; z <= kz2; z++) {
          const isKWall = x === kx1 || x === kx2 || z === kz1 || z === kz2
          if (y === 4 || y === 8) {
            if (!(y === 4 && x === kx1 + 1 && z >= kz1 + 1 && z <= kz1 + 3)) put(x, y, z)
          } else if (isKWall) {
            if (z === kz1 && Math.abs(x - midX) <= 1 && y < 3) continue
            put(x, y, z)
          }
        }
      }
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
