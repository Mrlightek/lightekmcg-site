/* workspace page interactions */
;(function () {
  "use strict"
  var V = [
      ["overview", "Overview"],
      ["lab", "Lab"],
      ["branches", "Branches"],
      ["ledger", "Ledger"],
    ],
    v = new URLSearchParams(location.search).get("view"),
    view = V.some(function (x) {
      return x[0] === v
    })
      ? v
      : new URLSearchParams(location.search).has("lab")
        ? "lab"
        : "overview",
    tabs = document.getElementById("tabs"),
    el = document.getElementById("view"),
    W = LK.W
  function draw() {
    var S = LK.S(),
      c = LK.cur(),
      T = LK.TRACKS[S.track],
      sc = LK.score(c),
      h = ""
    document.querySelectorAll("[data-m]").forEach(function (b) {
      b.className = "btn btn-sm" + (b.getAttribute("data-m") === S.candidate ? "" : " btn-ghost")
    })
    tabs.innerHTML = V.map(function (x, i) {
      return (
        '<button class="tab" role="tab" data-v="' +
        x[0] +
        '" aria-selected="' +
        (x[0] === view) +
        '" tabindex="' +
        (x[0] === view ? 0 : -1) +
        '">' +
        (i + 1) +
        " " +
        x[1] +
        "</button>"
      )
    }).join("")
    if (view === "overview") {
      h =
        '<div class="split"><div class="card elev"><h3>' +
        LK.esc(c.label) +
        "</h3>" +
        LK.h.mastery(c) +
        '</div><div class="card"><h3>Active track</h3><select id="tr" aria-label="Track">' +
        Object.keys(LK.TRACKS)
          .map(function (k) {
            return (
              '<option value="' + k + '"' + (k === S.track ? " selected" : "") + ">" + k + "</option>"
            )
          })
          .join("") +
        '</select><p class="mt-4">' +
        T.name +
        ' &middot; <span class="mono">' +
        S.lab +
        '</span> <span class="pill pill-' +
        S.preset +
        '">' +
        S.preset +
        '</span></p><p class="small muted">Open branches: ' +
        c.branches.filter(function (b) {
          return b.status === "open"
        }).length +
        " &middot; Snapshots: " +
        c.snaps.length +
        "</p></div></div>"
    }
    if (view === "lab") {
      var done = sc >= c.threshold
      h =
        '<div class="split"><div class="card"><h3>Syllabus</h3><ul class="tree">' +
        T.mods
          .map(function (m) {
            return "<li>" + m + "</li>"
          })
          .join("") +
        '</ul><p><span class="pill pill-' +
        S.preset +
        '">' +
        S.preset +
        ' preset</span></p><h3 class="mt-4">Rubric</h3><div class="tbl-wrap"><table class="tbl"><tbody>' +
        Object.keys(W)
          .map(function (k) {
            return (
              '<tr><td class="mono">' +
              k +
              '</td><td class="num">' +
              W[k] +
              '</td><td><span class="pill ' +
              (c.checks[k] ? "pill-ok" : "pill-fail") +
              '">' +
              (c.checks[k] ? "pass" : "fail") +
              "</span></td></tr>"
            )
          })
          .join("") +
        '</tbody></table></div></div><div class="card"><h3>' +
        S.lab +
        ": " +
        T.lab[1] +
        '</h3><button class="btn" id="run">Run lab submission</button><pre class="log" role="log">' +
        LK.esc(c.log.slice(-8).join("\n") || "grader idle") +
        "</pre><p>Score: <strong>" +
        c.base0 +
        "</strong> &rarr; <strong>" +
        sc +
        '</strong> <span class="chip">' +
        LK.sg(sc - c.base0) +
        "</span> " +
        (done ? '<span class="pill pill-ok">threshold met</span>' : "") +
        "</p><h3>SME feedback</h3>" +
        c.branches
          .filter(function (b) {
            return b.status === "open"
          })
          .slice(0, 3)
          .map(function (b) {
            return (
              '<div class="card feedback-card"><span class="pill pill-sme">' +
              b.sme +
              '</span> <span class="small">' +
              LK.esc(b.title) +
              "</span></div>"
            )
          })
          .join("") +
        "</div></div>"
    }
    if (view === "branches") {
      var g = function (b) {
        return sc + b.delta >= c.threshold ? "ok" : "no"
      }
      function col(t, n) {
        return (
          '<div><div class="lane ' +
          t +
          '"><span class="pill pill-' +
          t +
          '">' +
          n +
          '</span><span class="line"></span></div><div class="stack">' +
          c.branches
            .filter(function (b) {
              return b.type === t
            })
            .map(function (b) {
              return LK.h.branch(b, { gate: g })
            })
            .join("") +
          "</div></div>"
        )
      }
      h =
        '<p class="small muted">Merge gate: score after merge must reach ' +
        c.threshold +
        '. Pass lab checks to unlock more.</p><div class="grid">' +
        col("should", "should/*") +
        col("could", "could/*") +
        '</div><button class="btn btn-danger mt-4" id="rb"' +
        (c.snaps.length ? "" : " disabled") +
        ">Snapshot Rollback (" +
        c.snaps.length +
        ")</button>"
    }
    if (view === "ledger") {
      h =
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Credential</th><th>Entry</th><th>Status</th><th>verified_hash</th><th>Integrity</th></tr></thead><tbody>' +
        c.ledger.map(LK.h.ledgerRow).join("") +
        '</tbody></table></div><div class="row mt-4"><button class="btn" id="xj">Export JSON</button><button class="btn btn-ghost" id="xt">Export transcript</button></div>'
    }
    el.innerHTML = h
  }
  function dl(n, t) {
    var a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob([t]))
    a.download = n
    document.body.appendChild(a)
    a.click()
    var url = a.href
    a.remove()
    setTimeout(function () {
      URL.revokeObjectURL(url)
    }, 1000)
  }
  document.addEventListener("click", function (e) {
    var t = e.target,
      m = t.getAttribute && t.getAttribute("data-m")
    if (m) return LK.setCand(m)
    if (t.getAttribute("data-v")) {
      view = t.getAttribute("data-v")
      draw()
      tabs.querySelector("[aria-selected=true]").focus()
    }
    if (t.id === "run")
      LK.runLab().then(function (k) {
        LK.say(k ? "Check passed" : "All checks pass")
      })
    if (t.id === "rb") {
      LK.rollback()
      LK.say("Rolled back")
    }
    if (t.getAttribute("data-merge"))
      LK.merge([t.getAttribute("data-merge")], true).then(function (merged) {
        LK.say(merged ? "Merged to main" : "Merge gate not met")
      })
    if (t.getAttribute("data-verify"))
      LK.verify(
        t.getAttribute("data-verify"),
        (
          LK.cur().ledger.filter(function (x) {
            return x.credential_id === t.getAttribute("data-verify")
          })[0] || {}
        ).hash,
      ).then(function (r) {
        LK.say(r.ok ? "Hash verified" : "Verification failed")
      })
    if (t.id === "xj") dl("transcript.json", JSON.stringify(LK.record(LK.cur()), null, 2))
    if (t.id === "xt") {
      var c = LK.cur()
      dl(
        "transcript.txt",
        c.ledger
          .map(function (e) {
            return e.credential_id + " " + e.entry_id + " " + e.status + " " + (e.hash || "-")
          })
          .join("\n"),
      )
    }
  })
  document.addEventListener("change", function (e) {
    if (e.target.id === "tr") LK.setTrack(e.target.value)
  })
  document.addEventListener("keydown", function (e) {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return
    var i = +e.key - 1
    if (V[i]) {
      view = V[i][0]
      draw()
    }
  })
  LK.ready.then(function () {
    draw()
    LK.on(draw)
  })
})()
