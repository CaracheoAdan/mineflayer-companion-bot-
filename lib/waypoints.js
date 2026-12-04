const fs = require('fs')
const path = require('path')

const BOT_DATA_DIR = process.env.BOT_DATA_DIR || path.join(__dirname, '..')
try { if (!fs.existsSync(BOT_DATA_DIR)) fs.mkdirSync(BOT_DATA_DIR, { recursive: true }) } catch (_) {}
const WAYPOINTS_FILE = path.join(BOT_DATA_DIR, 'waypoints.json')

function loadWaypoints() {
  try {
    if (!fs.existsSync(WAYPOINTS_FILE)) return {}
    const raw = fs.readFileSync(WAYPOINTS_FILE, 'utf8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch (_) {
    return {}
  }
}

function saveWaypoints(data) {
  try {
    fs.writeFileSync(WAYPOINTS_FILE, JSON.stringify(data, null, 2), 'utf8')
  } catch (err) {
    console.error('[Waypoints] Error guardando:', err.message)
  }
}

function setWaypoint(name, pos, dimension = 'overworld') {
  const key = String(name).toLowerCase().trim()
  const all = loadWaypoints()
  all[key] = {
    x: Math.floor(pos.x),
    y: Math.floor(pos.y),
    z: Math.floor(pos.z),
    dimension: String(dimension || 'overworld'),
    updatedAt: new Date().toISOString()
  }
  saveWaypoints(all)
  return all[key]
}

function getWaypoint(name) {
  const key = String(name).toLowerCase().trim()
  const all = loadWaypoints()
  return all[key] || null
}

function deleteWaypoint(name) {
  const key = String(name).toLowerCase().trim()
  const all = loadWaypoints()
  if (!all[key]) return false
  delete all[key]
  saveWaypoints(all)
  return true
}

function listWaypoints() {
  return loadWaypoints()
}

module.exports = {
  setWaypoint,
  getWaypoint,
  deleteWaypoint,
  listWaypoints
}
