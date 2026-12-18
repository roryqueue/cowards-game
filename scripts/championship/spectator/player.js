// Embedded in the standalone player. Do not attach future event labels to
// the accessibility tree before an explicit reveal.
const progressKey = "cowards-watch-" + edition
const resumeKey = progressKey + gameKey
const moments = el("moments")
let options
function stashMoments() {
  options = Array.from(moments.children)
  if (el("reveal").getAttribute("aria-expanded") !== "true")
    moments.replaceChildren()
}
el("reveal").onclick = () => {
  const open = el("spoilers").hidden
  el("reveal").setAttribute("aria-expanded", String(open))
  el("reveal").textContent = open
    ? "Hide result and exchanges"
    : "Reveal result and exchanges"
  el("spoilers").hidden = !open
  el("spoilers").textContent = open ? frames.at(-1)[1] : ""
  if (open) {
    moments.replaceChildren(...options)
    for (const opt of moments.options)
      if (opt.value) opt.textContent = caption(opt.dataset.canonical)
  } else moments.replaceChildren()
  moments.hidden = !open
  document.querySelector('label[for="moments"]').hidden = !open
}
moments.hidden = true
document.querySelector('label[for="moments"]').hidden = true
el("mode").value = "cinema"
const stored = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}
const saved = stored(resumeKey)
if (
  saved &&
  Number.isSafeInteger(saved.n) &&
  saved.n > 0 &&
  saved.n < publicEvents.length &&
  !location.hash
) {
  el("resume").hidden = false
  el("resume").onclick = () => {
    if (["spectator", "bottom", "top"].includes(saved.view))
      camera.value = saved.view
    pause()
    seek(saved.n)
  }
}
function inspectEvent(n) {
  const event = publicEvents[n]
  el("inspection").textContent = JSON.stringify(event, null, 2)
  if (n === 0 || (el("gate") && !el("gate").hidden)) return
  el("resume").hidden = true
  try {
    const value = JSON.stringify({ key: gameKey, n, view: camera.value })
    localStorage.setItem(progressKey, value)
    localStorage.setItem(resumeKey, value)
  } catch {
    /* Storage is optional on file URLs and private browsers. */
  }
}
if (el("gate"))
  el("enter").onclick = () => {
    el("gate").hidden = true
    el("fixture").hidden = false
    el("cinema").focus()
    show(index)
  }
