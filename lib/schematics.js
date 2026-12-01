const fs = require('fs')
const path = require('path')
const nbt = require('prismarine-nbt')
const { Vec3 } = require('vec3')

const SCHEMATICS_DIR = path.join(__dirname, '..', 'schematics')

function ensureSchematicsDir() {
  if (!fs.existsSync(SCHEMATICS_DIR)) {
    fs.mkdirSync(SCHEMATICS_DIR, { recursive: true })
  }
}

function listSchematics() {
  ensureSchematicsDir()
  return fs.readdirSync(SCHEMATICS_DIR)
    .filter((f) => /\.(schem|schematic|litematic|json)$/i.test(f))
    .sort()
}

function stripBlockState(rawName) {
  return String(rawName || '')
    .replace(/^minecraft:/i, '')
    .replace(/\[.*\]$/, '')
    .trim()
    .toLowerCase()
}

function decodeVarIntArray(bytes) {
  const out = []
  let i = 0
  while (i < bytes.length) {
    let value = 0
    let shift = 0
    while (i < bytes.length) {
      const b = bytes[i++] & 0xff
      value |= (b & 0x7f) << shift
      if ((b & 0x80) === 0) break
      shift += 7
    }
    out.push(value)
  }
  return out
}

function parseSpongeSchem(root) {
  const schem = root.Schematic ? root.Schematic.value : root
  const width = schem.Width?.value || 0
  const height = schem.Height?.value || 0
  const length = schem.Length?.value || 0

  // Sponge v3 usa Blocks.Palette y Blocks.Data; v2 usa Palette y BlockData
  const blocksNode = schem.Blocks?.value || schem
  const paletteObj = blocksNode.Palette?.value || schem.Palette?.value || {}
  const dataArr = blocksNode.Data?.value || schem.BlockData?.value || []

  const idToName = new Map()
  for (const [stateName, tag] of Object.entries(paletteObj)) {
    idToName.set(Number(tag.value), stripBlockState(stateName))
  }

  const indices = decodeVarIntArray(dataArr)
  const entries = []
  for (let y = 0; y < height; y++) {
    for (let z = 0; z < length; z++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * length + z) * width + x
        const stateId = indices[idx]
        const name = idToName.get(stateId)
        if (!name || name === 'air' || name === 'cave_air' || name === 'void_air') continue
        entries.push({ offset: new Vec3(x, y, z), block: name })
        if (entries.length >= 6000) return entries
      }
    }
  }
  return entries
}

function parseLitematic(root) {
  const regions = root.Regions?.value || {}
  const entries = []

  for (const regionTag of Object.values(regions)) {
    const r = regionTag.value || {}
    const size = r.Size?.value || {}
    const pos = r.Position?.value || {}
    const sx = Math.abs(size.x?.value || 0)
    const sy = Math.abs(size.y?.value || 0)
    const sz = Math.abs(size.z?.value || 0)
    const ox = (pos.x?.value || 0) + ((size.x?.value || 0) < 0 ? (size.x.value + 1) : 0)
    const oy = (pos.y?.value || 0) + ((size.y?.value || 0) < 0 ? (size.y.value + 1) : 0)
    const oz = (pos.z?.value || 0) + ((size.z?.value || 0) < 0 ? (size.z.value + 1) : 0)

    const paletteList = r.BlockStatePalette?.value?.value || []
    const palette = paletteList.map((entry) => stripBlockState(entry?.Name?.value || 'air'))
    const rawLongs = r.BlockStates?.value || []
    if (!palette.length || !rawLongs.length) continue

    const bits = Math.max(2, Math.ceil(Math.log2(palette.length)))
    const mask = (1n << BigInt(bits)) - 1n
    // Convierte cada [hi, lo] int32 a BigInt unsigned de 64 bits
    const longs = rawLongs.map((pair) => {
      const hi = BigInt(pair[0] >>> 0)
      const lo = BigInt(pair[1] >>> 0)
      return (hi << 32n) | lo
    })

    const total = sx * sy * sz
    for (let i = 0; i < total; i++) {
      const bitIndex = i * bits
      const startLong = Math.floor(bitIndex / 64)
      const bitOffset = bitIndex % 64
      if (startLong >= longs.length) break
      let val = (longs[startLong] >> BigInt(bitOffset)) & mask
      if (bitOffset + bits > 64 && startLong + 1 < longs.length) {
        const carry = longs[startLong + 1] << BigInt(64 - bitOffset)
        val = (val | carry) & mask
      }
      const name = palette[Number(val)]
      if (!name || name === 'air' || name === 'cave_air' || name === 'void_air') continue
      const y = Math.floor(i / (sx * sz))
      const rem = i % (sx * sz)
      const z = Math.floor(rem / sx)
      const x = rem % sx
      entries.push({ offset: new Vec3(ox + x, oy + y, oz + z), block: name })
      if (entries.length >= 6000) return entries
    }
  }
  return entries
}

async function loadSchematicFile(filenameQuery) {
  ensureSchematicsDir()
  const files = listSchematics()
  const q = String(filenameQuery || '').toLowerCase().trim()
  const match = files.find((f) => f.toLowerCase() === q) ||
    files.find((f) => f.toLowerCase().includes(q))
  if (!match) {
    throw new Error(`No encontré el archivo "${filenameQuery}" en la carpeta schematics/. Disponibles: ${files.join(', ') || 'ninguno'}`)
  }

  const fullPath = path.join(SCHEMATICS_DIR, match)
  if (match.toLowerCase().endsWith('.json')) {
    const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'))
    const arr = Array.isArray(raw) ? raw : (Array.isArray(raw.blocks) ? raw.blocks : [])
    const entries = arr
      .filter((b) => b && b.block && b.block !== 'air')
      .map((b) => ({ offset: new Vec3(Math.round(b.x || 0), Math.round(b.y || 0), Math.round(b.z || 0)), block: stripBlockState(b.block) }))
    return { name: match, entries }
  }

  const buf = fs.readFileSync(fullPath)
  const { parsed } = await nbt.parse(buf)
  const root = parsed.value || {}

  const entries = match.toLowerCase().endsWith('.litematic')
    ? parseLitematic(root)
    : parseSpongeSchem(root)

  // Normaliza coordenadas mínimas para que empiece en Y=0 sobre las patas del bot
  if (entries.length > 0) {
    let minX = Infinity, minY = Infinity, minZ = Infinity
    for (const e of entries) {
      if (e.offset.x < minX) minX = e.offset.x
      if (e.offset.y < minY) minY = e.offset.y
      if (e.offset.z < minZ) minZ = e.offset.z
    }
    for (const e of entries) {
      e.offset = e.offset.offset(-minX, -minY, -minZ)
    }
  }

  return { name: match, entries }
}

module.exports = {
  SCHEMATICS_DIR,
  ensureSchematicsDir,
  listSchematics,
  loadSchematicFile
}
