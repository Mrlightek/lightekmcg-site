/* studio page interactions */
;(function () {
  "use strict"
  var ST = [
    [
      "gimp",
      "GIMP",
      "GIMP raster & alpha-mask editing",
      "Layers resolve to deterministic rasters; every alpha mask is hashed so a re-run cannot silently drift.",
      "Preview-res masks, 1px feather, hash check on edit only",
      "Full-res masks, locked feather, per-layer alpha hash verified",
    ],
    [
      "cad",
      "CAD",
      "CAD scene geometry & camera anchoring",
      "Geometry and camera sightlines are fixed; anchors lock subjects to the frame so continuity survives cuts.",
      "Coarse geometry, anchor-lock warnings only",
      "Full geometry, anchor locks enforced as errors",
    ],
    [
      "js",
      "JS",
      "JavaScript keyframes, transitions & filters",
      "Keyframes and easing run in JS. [FX: ...] and [PHYS: ...] directives inject filters and physics; SceneContinuityState carries props and lighting across shots.",
      "Fast filter approximations, single physics step",
      "Full filter chain, fixed seeds, physics sub-steps",
    ],
    [
      "png",
      "PNG Chunks",
      "Deterministic PNG sequence chunks",
      "Frames render as chunks across peer/worker nodes. Same inputs, same bytes. Without peers, the local standalone worker takes over.",
      "Small chunks, half resolution, single pass",
      "Full resolution, chunk checksums verified, re-queue on mismatch",
    ],
    [
      "mux",
      "Mux",
      "Final video & audio muxing",
      "Chunks join the NLE timeline (CRUD), with voice presets, captions, foley and beat sync driven by the Series & Character Bibles.",
      "Scratch audio, draft watermark",
      "Mastered audio, embedded captions, no watermark",
    ],
  ]
  var cur = 0,
    steps = document.getElementById("ex-steps"),
    panel = document.getElementById("ex-panel")
  function draw() {
    var s = ST[cur],
      p = LK.S().preset
    steps.innerHTML = ST.map(function (x, i) {
      return (
        '<li class="step"' +
        (i === cur ? ' aria-current="step"' : "") +
        '><span class="node">' +
        (i + 1) +
        '</span><button class="lbl" data-i="' +
        i +
        '">' +
        x[1] +
        "</button></li>"
      )
    }).join("")
    function col(k, t) {
      return (
        '<div class="card' +
        (p === k ? " active-preset" : "") +
        '"><span class="pill pill-' +
        k +
        '">' +
        k +
        "</span>" +
        (p === k ? ' <span class="small muted">active preset</span>' : "") +
        '<p class="preset-description">' +
        t +
        "</p></div>"
      )
    }
    panel.innerHTML =
      "<h3>" +
      s[2] +
      "</h3><p>" +
      s[3] +
      '</p><div class="grid">' +
      col("draft", s[4]) +
      col("final", s[5]) +
      '</div><div class="row mt-4"><button class="btn btn-ghost btn-sm" id="tg">Switch to ' +
      (p === "draft" ? "Final" : "Draft") +
      '</button><a class="btn btn-sm" href="intelligence.html?stage=' +
      s[0] +
      '">Simulate SME review for this stage</a></div>'
    document.getElementById("tg").onclick = function () {
      LK.setPreset(p === "draft" ? "final" : "draft")
    }
  }
  steps.addEventListener("click", function (e) {
    var i = e.target.getAttribute("data-i")
    if (i !== null) {
      cur = +i
      draw()
      steps.querySelector('[data-i="' + i + '"]').focus()
    }
  })
  LK.ready.then(function () {
    draw()
    LK.on(draw)
  })
})()
