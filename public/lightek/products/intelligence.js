/* intelligence page interactions */
;(function () {
  "use strict"
  var q = new URLSearchParams(location.search).get("stage"),
    F = q && LK.STAGES.hasOwnProperty(q) ? LK.SME[LK.STAGES[q]] : "All",
    sel = {},
    finds = document.getElementById("finds"),
    proj = document.getElementById("proj"),
    fl = document.getElementById("filters"),
    auto = false
  function draw() {
    var c = LK.cur(),
      open = c.branches.filter(function (b) {
        return b.status === "open"
      }),
      ids = Object.keys(sel).filter(function (k) {
        return (
          sel[k] &&
          open.some(function (b) {
            return b.id === k
          })
        )
      })
    fl.innerHTML = ["All"]
      .concat(LK.SME)
      .map(function (x) {
        return (
          '<button class="btn btn-sm' +
          (x === F ? "" : " btn-ghost") +
          '" data-f="' +
          x +
          '" aria-pressed="' +
          (x === F) +
          '">' +
          x +
          "</button>"
        )
      })
      .join("")
    finds.innerHTML =
      c.branches
        .filter(function (b) {
          return F === "All" || b.sme === F
        })
        .map(function (b) {
          return LK.h.branch(b, { select: 1, sel: sel })
        })
        .join("") || '<p class="muted">No findings for this SME.</p>'
    var d = ids.reduce(function (s, k) {
        return (
          s +
          c.branches.filter(function (b) {
            return b.id === k
          })[0].delta
        )
      }, 0),
      s = LK.score(c),
      p = Math.min(100, Math.round((s + d) * 10) / 10),
      blocked = auto && p < c.threshold
    proj.innerHTML =
      "<h3>Projected main</h3>" +
      LK.h.mastery(c) +
      "<p>Selected: <strong>" +
      ids.length +
      '</strong> &middot; delta <span class="chip">' +
      LK.sg(d) +
      "</span> &middot; projected <strong>" +
      p +
      "</strong> (" +
      LK.tier(p) +
      ')</p><label class="small"><input type="checkbox" id="auto"' +
      (auto ? " checked" : "") +
      "> Opt-in auto-merge (gated by threshold " +
      c.threshold +
      ')</label><div class="row mt-4"><button class="btn" id="mg"' +
      (ids.length && !blocked ? "" : " disabled") +
      '>Merge selected to main</button><button class="btn btn-danger" id="rb"' +
      (c.snaps.length ? "" : " disabled") +
      ">Snapshot Rollback (" +
      c.snaps.length +
      ')</button></div><p class="small muted">A snapshot is taken automatically before every merge.</p>' +
      (blocked
        ? '<p class="small gate-message">Auto-merge gated: projected score is below threshold.</p>'
        : "") +
      '<pre class="log" role="log">' +
      LK.esc(c.log.slice(-5).join("\n") || "no actions yet") +
      "</pre>"
  }
  fl.addEventListener("click", function (e) {
    var f = e.target.getAttribute("data-f")
    if (f) {
      F = f
      draw()
    }
  })
  finds.addEventListener("change", function (e) {
    if (e.target.className === "pick") {
      sel[e.target.getAttribute("data-id")] = e.target.checked
      if (auto) mergeSelection(true)
      draw()
    }
  })
  function mergeSelection(gated) {
    var ids = Object.keys(sel).filter(function (k) {
      return sel[k]
    })
    return LK.merge(ids, gated).then(function (merged) {
      if (merged) {
        sel = {}
        draw()
        LK.say("Merged to main")
      }
    })
  }
  proj.addEventListener("change", function (e) {
    if (e.target.id === "auto") {
      auto = e.target.checked
      if (auto) mergeSelection(true)
      draw()
    }
  })
  proj.addEventListener("click", function (e) {
    if (e.target.id === "mg") {
      mergeSelection(auto)
    }
    if (e.target.id === "rb") {
      LK.rollback()
      LK.say("Rolled back")
    }
  })
  LK.ready.then(function () {
    draw()
    LK.on(draw)
  })
})()
