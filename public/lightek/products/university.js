/* university page interactions */
;(function () {
  "use strict"
  var K = Object.keys(LK.TRACKS),
    cur = K[0],
    tabs = document.getElementById("tabs"),
    tp = document.getElementById("tp")
  function draw() {
    var t = LK.TRACKS[cur]
    tabs.innerHTML = K.map(function (k) {
      return (
        '<button class="tab" role="tab" data-k="' +
        k +
        '" aria-selected="' +
        (k === cur) +
        '" tabindex="' +
        (k === cur ? 0 : -1) +
        '">' +
        LK.TRACKS[k].name +
        ' <span class="mono small muted">' +
        k +
        "</span></button>"
      )
    }).join("")
    tp.innerHTML =
      '<div class="card"><h3>' +
      t.name +
      '</h3><ul class="tree">' +
      t.mods
        .map(function (m) {
          return "<li>" + m + "</li>"
        })
        .join("") +
      '</ul><p class="small muted mt-4">Lab ' +
      t.lab[0] +
      ": " +
      t.lab[1] +
      '</p></div><div class="card"><h3>Sample lab rubric</h3><div class="tbl-wrap"><table class="tbl"><tbody>' +
      Object.keys(LK.W)
        .map(function (k) {
          return '<tr><td class="mono">' + k + '</td><td class="num">' + LK.W[k] + " pts</td></tr>"
        })
        .join("") +
      '</tbody></table></div><p class="small">Pass thresholds: Proficient 70, Ivy Distinction 85.</p><p><span class="pill pill-should">' +
      LK.esc(t.should.split(":")[0]) +
      '</span> <span class="small">' +
      LK.esc(t.should.split(":")[1]) +
      '</span></p><p><span class="pill pill-could">' +
      LK.esc(t.could.split(":")[0]) +
      '</span> <span class="small">' +
      LK.esc(t.could.split(":")[1]) +
      '</span></p><a class="btn" href="workspace.html?track=' +
      cur +
      "&lab=" +
      t.lab[0] +
      '">Launch lab in workspace</a></div>'
  }
  tabs.addEventListener("click", function (e) {
    var b = e.target.closest("[data-k]")
    if (b) {
      cur = b.getAttribute("data-k")
      draw()
      tabs.querySelector("[aria-selected=true]").focus()
    }
  })
  var vi = document.getElementById("vi"),
    vh = document.getElementById("vh"),
    vr = document.getElementById("vr"),
    M = {
      not_found: "No such credential on main.",
      pending: "Pending: not yet issued.",
      revoked: "Revoked. This credential is no longer valid.",
      mismatch: "Hash mismatch. Integrity check failed.",
      unavailable: "Hash checking requires HTTPS or localhost.",
    }
  document.getElementById("vb").onclick = function () {
    LK.verify(vi.value, vh.value).then(function (r) {
      vr.innerHTML = r.ok
        ? '<span class="pill pill-ok">verified</span> ' +
          LK.esc(r.e.credential_id) +
          " &middot; " +
          r.e.track +
          " &middot; " +
          r.e.tier +
          " &middot; main"
        : '<span class="pill pill-fail">not verified</span> ' + M[r.code]
    })
  }
  document.getElementById("vs").onclick = function () {
    var e = LK.S().cands.learner_demo_001.ledger[0]
    vi.value = e.credential_id
    vh.value = e.hash || ""
  }
  LK.ready.then(draw)
})()
