/* Shared behaviour of the Table view mockups: device toggle, pixel sprites and map drawing. */
const TILE = 16
const COLUMNS = 12
const ROWS = 11
const GID_MASK = 0x1fffffff

/** Sets the background position of every `[data-t]` element to its tile of the Kenney sheet. */
function paintSprites(root = document) {
  for (const el of root.querySelectorAll("[data-t]")) {
    const t = Number(el.dataset.t)
    el.classList.add("spr")
    el.style.backgroundPosition = `${((t % COLUMNS) / (COLUMNS - 1)) * 100}% ${(Math.floor(t / COLUMNS) / (ROWS - 1)) * 100}%`
  }
}

/** The tablet/TV toggle; the choice is kept across pages. */
function setupDeviceToggle() {
  const saved = localStorage.getItem("tw-device") ?? "tablet"
  document.body.dataset.device = saved
  for (const button of document.querySelectorAll("[data-device-choice]")) {
    button.setAttribute("aria-pressed", String(button.dataset.deviceChoice === saved))
    button.addEventListener("click", () => {
      localStorage.setItem("tw-device", button.dataset.deviceChoice)
      document.body.dataset.device = button.dataset.deviceChoice
      for (const other of document.querySelectorAll("[data-device-choice]"))
        other.setAttribute("aria-pressed", String(other === button))
    })
  }
}

const sheet = new Image()
sheet.src = new URL("tilemap_packed.png", document.currentScript.src).href
const pendingMaps = []

const sideColors = { hero: "#5ab4ff", foe: "#ff5a4a", ally: "#a6e36b", npc: "#d9c38a" }

/**
 * Draws the window (x, y, w, h) in tiles of a pack map, with a strong grid and tokens:
 * `{ x, y, tile, side, label, hp: [current, max], active }`.
 */
function drawMap(canvas, { map, x, y, w, h, tokens = [], scale = 4, fog = [] }) {
  const job = () => {
    const data = window.MAPS[map]
    const size = TILE * scale
    canvas.width = w * size
    canvas.height = h * size
    const ctx = canvas.getContext("2d")
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = "#0b1414"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    for (const layer of data.layers) {
      for (let row = 0; row < h; row++) {
        for (let col = 0; col < w; col++) {
          const gid = (layer[(y + row) * data.w + (x + col)] ?? 0) & GID_MASK
          if (gid === 0) continue
          const index = gid - 1
          ctx.drawImage(
            sheet,
            (index % COLUMNS) * TILE,
            Math.floor(index / COLUMNS) * TILE,
            TILE,
            TILE,
            col * size,
            row * size,
            size,
            size,
          )
        }
      }
    }
    for (const [fx, fy, fw, fh] of fog) {
      ctx.fillStyle = "rgba(5, 10, 10, 0.82)"
      ctx.fillRect((fx - x) * size, (fy - y) * size, fw * size, fh * size)
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.38)"
    ctx.lineWidth = Math.max(1, scale / 2)
    for (let col = 0; col <= w; col++) {
      ctx.beginPath()
      ctx.moveTo(col * size, 0)
      ctx.lineTo(col * size, h * size)
      ctx.stroke()
    }
    for (let row = 0; row <= h; row++) {
      ctx.beginPath()
      ctx.moveTo(0, row * size)
      ctx.lineTo(w * size, row * size)
      ctx.stroke()
    }
    for (const token of tokens) {
      const tx = (token.x - x) * size
      const ty = (token.y - y) * size
      const color = sideColors[token.side] ?? "#fff"
      if (token.active) {
        ctx.fillStyle = "rgba(255, 214, 90, 0.45)"
        ctx.fillRect(tx - size * 0.2, ty - size * 0.2, size * 1.4, size * 1.4)
      }
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)"
      ctx.fillRect(tx, ty, size, size)
      const index = token.tile
      ctx.drawImage(
        sheet,
        (index % COLUMNS) * TILE,
        Math.floor(index / COLUMNS) * TILE,
        TILE,
        TILE,
        tx + size * 0.08,
        ty + size * 0.08,
        size * 0.84,
        size * 0.84,
      )
      ctx.strokeStyle = color
      ctx.lineWidth = scale * 1.2
      ctx.strokeRect(tx + scale * 0.6, ty + scale * 0.6, size - scale * 1.2, size - scale * 1.2)
      if (token.hp) {
        const [current, max] = token.hp
        const ratio = current / max
        ctx.fillStyle = "#111"
        ctx.fillRect(tx, ty + size - scale * 2.2, size, scale * 2.2)
        ctx.fillStyle = ratio > 0.5 ? "#4cc35a" : ratio > 0.25 ? "#e8c043" : "#e0483a"
        ctx.fillRect(tx + scale * 0.4, ty + size - scale * 1.8, (size - scale * 0.8) * ratio, scale * 1.4)
      }
      if (token.label) {
        ctx.font = `${scale * 3}px "Press Start 2P", monospace`
        const width = ctx.measureText(token.label).width + scale * 2
        const lx = tx + size / 2 - width / 2
        const ly = ty - scale * 4.2
        ctx.fillStyle = "rgba(0, 0, 0, 0.8)"
        ctx.fillRect(lx, ly, width, scale * 4)
        ctx.fillStyle = color
        ctx.fillText(token.label, lx + scale, ly + scale * 3.4)
      }
    }
  }
  pendingMaps.push(job)
}

function drawPendingMaps() {
  const run = () => pendingMaps.forEach((job) => job())
  if (sheet.complete) document.fonts.ready.then(run)
  else sheet.addEventListener("load", () => document.fonts.ready.then(run))
}

document.addEventListener("DOMContentLoaded", () => {
  setupDeviceToggle()
  paintSprites()
  drawPendingMaps()
})
