/* Lightek shared demo state + chrome. No deps, no network, no PII. */
;(function () {
  "use strict"
  var KEY = "lightek.products.demo.v1",
    storage = null,
    mem = null,
    subs = [],
    S
  try {
    storage = window.localStorage
    storage.getItem(KEY)
  } catch (e) {
    storage = null
  }
  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key)
  }
  var SME = ["Graphics/LookDev", "CAD/Spatial", "Motion/Timing", "Render/Pipeline"]
  var STAGES = { gimp: 0, cad: 1, js: 2, png: 3, mux: 2 }
  var W = {
    gimp_mask_alignment: 30,
    cad_camera_anchor_lock: 25,
    js_keyframe_filter_injection: 25,
    png_sequence_chunk_integrity: 20,
  }
  var TRACKS = {
    graphics_lookdev: {
      name: "Graphics & LookDev",
      lab: ["LAB-GFX-101-02", "Alpha matte & mask feathering"],
      mods: [
        "GFX-101 Alpha mattes",
        "GFX-102 Mask feathering (requires GFX-101)",
        "GFX-201 Series & Character Bible consistency (requires GFX-102)",
      ],
      should: "should/mask-edge-halo: redo matte at 2px feather",
      could: "could/bible-palette-lock: honors palette audit",
    },
    cad_spatial: {
      name: "CAD & Spatial",
      lab: ["LAB-CAD-201-03", "Camera anchor lock"],
      mods: [
        "CAD-101 Scene geometry",
        "CAD-201 Camera sightlines & anchor locks (requires CAD-101)",
        "CAD-202 SceneContinuityState (requires CAD-201)",
      ],
      should: "should/camera-anchor-drift: re-lock anchor on shot 4",
      could: "could/sightline-variants: honors alternate framing study",
    },
    motion_timing: {
      name: "Motion & Timing",
      lab: ["LAB-MOT-201-04", "Keyframes & injected filters"],
      mods: [
        "MOT-101 Keyframe curves & easing",
        "MOT-201 Injected JS filters [FX]/[PHYS] (requires MOT-101)",
        "MOT-202 Beat sync, captions & foley timing (requires MOT-201)",
      ],
      should: "should/ease-overshoot: fix overshoot on title transition",
      could: "could/beat-snap-polish: honors beat-sync elective",
    },
    pipeline_systems: {
      name: "Pipeline & Systems",
      lab: ["LAB-PIP-301-01", "Deterministic chunk integrity"],
      mods: [
        "PIP-101 PNG sequence chunks",
        "PIP-301 Worker load balancing (requires PIP-101)",
        "PIP-302 Draft vs. Final discipline (requires PIP-301)",
      ],
      should: "should/chunk-bottleneck: rebalance idle worker",
      could: "could/chunk-size-tuning: honors Final-preset throughput lab",
    },
    production_craft: {
      name: "Production Craft Capstones",
      lab: ["LAB-PRD-401-01", "Capstone: short-form master"],
      mods: [
        "PRD-401 Capstone brief & Series Bible",
        "PRD-402 Full pipeline run (requires all four tracks)",
        "PRD-403 Muxed master review (requires PRD-402)",
      ],
      should: "should/mux-sync-drift: fix caption offset",
      could: "could/foley-layering: honors foley elective",
    },
  }
  function clone(o) {
    return JSON.parse(JSON.stringify(o))
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]
    })
  }
  function sg(n) {
    n = Math.round(n * 10) / 10
    return (n >= 0 ? "+" : "") + n.toFixed(1)
  }
  function sum(ck) {
    var s = 0
    for (var k in W) if (ck[k]) s += W[k]
    return s
  }
  function tier(s) {
    return s >= 85 ? "Ivy Distinction" : s >= 70 ? "Proficient" : s >= 40 ? "Practitioner" : "Novice"
  }
  function score(c) {
    var s = sum(c.checks)
    c.branches.forEach(function (b) {
      if (b.status === "merged") s += b.delta
    })
    return Math.min(100, Math.round(s * 10) / 10)
  }
  function fx() {
    var L = [
      ["BR-S01", "should/mask-edge-halo", 0, 4.5, "Halo on alpha edge at 2px feather"],
      ["BR-S02", "should/camera-anchor-drift", 1, 6, "Camera anchor drifts 3px across shot 4"],
      ["BR-S03", "should/chunk-bottleneck", 3, 3.5, "Worker 2 idles while chunk 9 queues"],
      ["BR-C01", "could/ease-curve-polish", 2, 2.5, "Smoother ease-out on title transition"],
      ["BR-C02", "could/chunk-size-tuning", 3, 3, "Larger chunks on Final preset"],
    ]
    var E = [
      ["BR-S01", "should/mask-score-recalibration", 0, 4.5, "Mask rubric over-penalises soft feathers"],
      ["BR-S02", "should/anchor-rule-tightening", 1, 6, "Anchor-lock rule misses sub-pixel drift"],
      ["BR-S03", "should/branch-routing-fix", 3, 3.5, "Chunk findings routed to wrong SME"],
      ["BR-C01", "could/easing-heuristic-tuning", 2, 2.5, "Easing classifier lacks overshoot case"],
      ["BR-C02", "could/router-speedup", 3, 3, "Cache SME rule lookups per run"],
    ]
    function br(a) {
      return a.map(function (x) {
        return {
          id: x[0],
          name: x[1],
          type: x[1].split("/")[0],
          sme: SME[x[2]],
          delta: x[3],
          title: x[4],
          status: "open",
        }
      })
    }
    function cd(id, type, label, thr, ck, B, led) {
      return {
        id: id,
        type: type,
        label: label,
        threshold: thr,
        checks: ck,
        base0: sum(ck),
        branches: br(B),
        ledger: led,
        snaps: [],
        log: [],
      }
    }
    function le(c, e, t, ti, st) {
      return { credential_id: c, entry_id: e, track: t, tier: ti, status: st, branch: "main" }
    }
    var o = {
      candidate: "learner_demo_001",
      preset: "draft",
      track: "motion_timing",
      lab: "LAB-MOT-201-04",
      cands: {},
    }
    o.cands.learner_demo_001 = cd(
      "learner_demo_001",
      "human",
      "Human learner",
      70,
      {
        gimp_mask_alignment: 1,
        cad_camera_anchor_lock: 0,
        js_keyframe_filter_injection: 1,
        png_sequence_chunk_integrity: 0,
      },
      L,
      [
        le("CRD-GFX-0001", "LDG-0001", "graphics_lookdev", "Practitioner", "issued"),
        le("CRD-MOT-0002", "LDG-0002", "motion_timing", "Proficient", "pending"),
        le("CRD-PIP-0000", "LDG-0000", "pipeline_systems", "Novice", "revoked"),
      ],
    )
    o.cands.engine_li_001 = cd(
      "engine_li_001",
      "engine",
      "Lightek Intelligence (engine_li_001)",
      85,
      {
        gimp_mask_alignment: 1,
        cad_camera_anchor_lock: 1,
        js_keyframe_filter_injection: 0,
        png_sequence_chunk_integrity: 1,
      },
      E,
      [
        le("CRD-LI-0001", "LDG-L001", "pipeline_systems", "Proficient", "issued"),
        le("CRD-LI-0002", "LDG-L002", "production_craft", "Ivy Distinction", "pending"),
      ],
    )
    return o
  }
  function sha(s) {
    var b = new TextEncoder().encode(s)
    if (window.crypto && crypto.subtle)
      return crypto.subtle.digest("SHA-256", b).then(function (d) {
        return Array.prototype.map
          .call(new Uint8Array(d), function (x) {
            return ("0" + x.toString(16)).slice(-2)
          })
          .join("")
      })
    return Promise.resolve(null)
  }
  function hashIn(e) {
    return [e.credential_id, e.entry_id, e.track, e.tier].join("|")
  }
  function hashAll() {
    var p = []
    Object.keys(S.cands).forEach(function (k) {
      S.cands[k].ledger.forEach(function (e) {
        if (e.status !== "pending" && !e.hash)
          p.push(
            sha(hashIn(e)).then(function (h) {
              if (h) e.hash = "sha256:" + h
            }),
          )
      })
    })
    return Promise.all(p)
  }
  function load() {
    var r = mem
    try {
      if (storage) r = storage.getItem(KEY)
    } catch (e) {
      storage = null
    }
    try {
      S = r ? JSON.parse(r) : fx()
      if (!S.cands || !has(S.cands, S.candidate) || !has(TRACKS, S.track)) S = fx()
    } catch (e) {
      S = fx()
    }
  }
  function save() {
    mem = JSON.stringify(S)
    try {
      if (storage) storage.setItem(KEY, mem)
    } catch (e) {
      storage = null
    }
    subs.forEach(function (f) {
      f(S)
    })
  }
  function cur() {
    return S.cands[S.candidate]
  }
  function applyParams() {
    var q = new URLSearchParams(location.search),
      v = q.get("candidate")
    if (v === "learner") v = "learner_demo_001"
    if (has(S.cands, v)) S.candidate = v
    v = q.get("track")
    if (has(TRACKS, v)) {
      S.track = v
      S.lab = TRACKS[v].lab[0]
    }
    v = q.get("lab")
    Object.keys(TRACKS).forEach(function (k) {
      if (TRACKS[k].lab[0] === v) {
        S.track = k
        S.lab = v
      }
    })
    v = q.get("preset")
    if (v === "draft" || v === "final") S.preset = v
  }
  function snap(c) {
    c.snaps.push(clone({ checks: c.checks, branches: c.branches, ledger: c.ledger }))
  }
  function issue(c) {
    var sc = score(c),
      p = []
    c.ledger.forEach(function (e) {
      if (e.status === "pending" && sc >= c.threshold) {
        e.status = "issued"
        e.tier = tier(sc)
        p.push(
          sha(hashIn(e)).then(function (h) {
            if (h) e.hash = "sha256:" + h
          }),
        )
        c.log.push("ledger: " + e.credential_id + " issued on main")
      }
    })
    return Promise.all(p)
  }
  function merge(ids, gated) {
    var c = cur(),
      picked = c.branches.filter(function (b) {
        return b.status === "open" && ids.indexOf(b.id) !== -1
      })
    var delta = picked.reduce(function (total, b) {
      return total + b.delta
    }, 0)
    if (!picked.length || (gated && score(c) + delta < c.threshold)) return Promise.resolve(false)
    snap(c)
    picked.forEach(function (b) {
      b.status = "merged"
      c.log.push("merged " + b.name + " to main (" + sg(b.delta) + ")")
    })
    return issue(c).then(function () {
      save()
      return true
    })
  }
  function rollback() {
    var c = cur(),
      p = c.snaps.pop()
    if (!p) return false
    c.checks = p.checks
    c.branches = p.branches
    c.ledger = p.ledger
    c.log.push("snapshot rollback: main restored")
    save()
    return true
  }
  function runLab() {
    var c = cur(),
      k = Object.keys(W).filter(function (x) {
        return !c.checks[x]
      })[0]
    if (!k) {
      c.log.push("grader: all rubric checks already pass")
      save()
      return Promise.resolve(null)
    }
    snap(c)
    c.checks[k] = 1
    c.log.push("grader[" + S.preset + "]: " + k + " PASS (+" + W[k] + ")")
    return issue(c).then(function () {
      save()
      return k
    })
  }
  function verify(id, h) {
    h = (h || "").trim().replace(/^sha256:/, "")
    var f = null
    Object.keys(S.cands).forEach(function (k) {
      S.cands[k].ledger.forEach(function (e) {
        if (e.credential_id === (id || "").trim()) f = e
      })
    })
    if (!f) return Promise.resolve({ ok: false, code: "not_found" })
    if (f.status === "pending") return Promise.resolve({ ok: false, code: "pending", e: f })
    if (f.status === "revoked") return Promise.resolve({ ok: false, code: "revoked", e: f })
    return sha(hashIn(f)).then(function (x) {
      if (!x) return { ok: false, code: "unavailable", e: f }
      if (h === x && f.hash === "sha256:" + x) {
        f.verified = true
        save()
        return { ok: true, e: f }
      }
      return { ok: false, code: "mismatch", e: f }
    })
  }
  function reset() {
    S = fx()
    applyParams()
    return hashAll().then(save)
  }
  function record(c) {
    return {
      schema: "LightekUniversityLabRecord/1",
      record_id: "REC-" + c.id + "-" + S.lab,
      candidate_id: c.id,
      candidate_type: c.type,
      track: S.track,
      lab_id: S.lab,
      preset: S.preset,
      score: score(c),
      threshold: c.threshold,
      delta: Math.round((score(c) - c.base0) * 10) / 10,
      tier: tier(score(c)),
      checks: Object.keys(W).map(function (k) {
        return { id: k, weight: W[k], pass: !!c.checks[k] }
      }),
      branch: "main",
      branches: c.branches.map(function (b) {
        return { name: b.name, sme: b.sme, delta: b.delta, status: b.status }
      }),
      ledger: c.ledger.map(function (e) {
        return {
          credential_id: e.credential_id,
          entry_id: e.entry_id,
          status: e.status,
          tier: e.tier,
          verified_hash: e.hash || null,
        }
      }),
    }
  }
  /* html builders (all interpolated text escaped) */
  function mastery(c) {
    var s = score(c),
      t = tier(s)
    return (
      '<div class="mastery"><div class="row"><span class="pill pill-tier" data-t="' +
      t +
      '">' +
      t +
      '</span><strong class="num">' +
      s +
      '</strong><span class="chip">' +
      sg(s - c.base0) +
      '</span><span class="pill ' +
      (c.type === "engine" ? "pill-could" : "pill-sme") +
      '">' +
      (c.type === "engine" ? "Lightek Intelligence candidate" : "Human candidate") +
      '</span></div><progress class="mastery-progress" max="100" value="' +
      s +
      '" aria-label="Mastery score"></progress><p class="small muted">Threshold ' +
      c.threshold +
      " &middot; " +
      (s >= c.threshold ? "met" : Math.round((c.threshold - s) * 10) / 10 + " to go") +
      "</p></div>"
    )
  }
  function branch(b, o) {
    o = o || {}
    var m = b.status === "merged",
      g = o.gate ? o.gate(b) : null
    return (
      '<article class="card branch' +
      (m ? " is-merged" : "") +
      '"><div class="row">' +
      (o.select && !m
        ? '<input type="checkbox" class="pick" data-id="' +
          b.id +
          '" aria-label="Select ' +
          esc(b.name) +
          '"' +
          (o.sel && o.sel[b.id] ? " checked" : "") +
          ">"
        : "") +
      '<span class="pill pill-' +
      b.type +
      '">' +
      esc(b.name) +
      '</span><span class="pill pill-sme">' +
      b.sme +
      '</span><span class="chip">' +
      sg(b.delta) +
      "</span>" +
      (m ? '<span class="pill pill-main">merged to main</span>' : "") +
      "</div><p>" +
      esc(b.title) +
      "</p>" +
      (g && !m
        ? '<button class="btn btn-sm" data-merge="' +
          b.id +
          '"' +
          (g === "ok" ? "" : " disabled") +
          ">Merge to main</button>" +
          (g === "ok" ? "" : ' <span class="small muted">gate not met</span>')
        : "") +
      "</article>"
    )
  }
  function ledgerRow(e) {
    var h = e.hash
    return (
      '<tr><td class="mono">' +
      esc(e.credential_id) +
      '</td><td class="mono">' +
      esc(e.entry_id) +
      '</td><td><span class="pill pill-' +
      e.status +
      '">' +
      e.status +
      '</span> <span class="small muted">main</span></td><td>' +
      (h
        ? '<code class="hash" title="' +
          h +
          '">' +
          h.slice(0, 17) +
          "&hellip;" +
          h.slice(-6) +
          '</code> <button class="btn btn-sm btn-ghost" data-copy="' +
          h +
          '">Copy</button>'
        : '<span class="muted">&mdash;</span>') +
      "</td><td>" +
      (e.verified
        ? '<span class="pill pill-ok">hash verified</span>'
        : h
          ? '<button class="btn btn-sm" data-verify="' + e.credential_id + '">Verify</button>'
          : '<span class="muted small">n/a</span>') +
      "</td></tr>"
    )
  }
  var LK = (window.LK = {
    S: function () {
      return S
    },
    cur: cur,
    score: score,
    tier: tier,
    sg: sg,
    esc: esc,
    sha: sha,
    TRACKS: TRACKS,
    SME: SME,
    STAGES: STAGES,
    W: W,
    merge: merge,
    rollback: rollback,
    runLab: runLab,
    verify: verify,
    reset: reset,
    record: record,
    on: function (f) {
      subs.push(f)
    },
    setCand: function (k) {
      if (has(S.cands, k)) {
        S.candidate = k
        save()
      }
    },
    setPreset: function (p) {
      if (p === "draft" || p === "final") {
        S.preset = p
        save()
      }
    },
    setTrack: function (k) {
      if (has(TRACKS, k)) {
        S.track = k
        S.lab = TRACKS[k].lab[0]
        save()
      }
    },
    say: function (m) {
      var l = document.getElementById("live")
      if (l) l.textContent = m
    },
    h: { mastery: mastery, branch: branch, ledgerRow: ledgerRow },
  })
  load()
  applyParams()
  LK.ready = hashAll().then(save)
  window.addEventListener("storage", function (e) {
    if (e.key === KEY) {
      load()
      subs.forEach(function (f) {
        f(S)
      })
    }
  })
  /* shared chrome */
  var PAGES = [
    ["studio.html", "Studio", "studio"],
    ["intelligence.html", "Intelligence", "intelligence"],
    ["university.html", "University", "university"],
    ["workspace.html", "Workspace", "university"],
    ["design-system.html", "Design System", "studio"],
  ]
  var FOOT = {
    studio: [
      ["intelligence.html?stage=cad", "Run the CAD SME simulation"],
      ["university.html", "Learn the pipeline"],
      ["workspace.html?track=pipeline_systems", "Open a pipeline lab"],
    ],
    intelligence: [
      ["studio.html", "See the pipeline"],
      ["workspace.html?candidate=engine_li_001", "Engine degree workspace"],
      ["university.html#engine", "Engine Degree Track"],
    ],
    university: [
      ["workspace.html?track=motion_timing&lab=LAB-MOT-201-04", "Launch a lab"],
      ["intelligence.html", "How scoring works"],
      ["studio.html", "Lightek Studio"],
    ],
  }
  function chrome() {
    var f = location.pathname.split("/").pop() || "studio.html",
      b = document.body,
      p = b.getAttribute("data-pillar") || "studio"
    var links = PAGES.map(function (x) {
      return (
        '<li><a href="' +
        x[0] +
        '" data-p="' +
        x[2] +
        '"' +
        (x[0] === f ? ' aria-current="page"' : "") +
        ">" +
        x[1] +
        "</a></li>"
      )
    }).join("")
    var opts = Object.keys(S.cands)
      .map(function (k) {
        return '<option value="' + k + '">' + esc(S.cands[k].label) + "</option>"
      })
      .join("")
    var d = document.createElement("div")
    d.innerHTML =
      '<a class="skip" href="#main">Skip to content</a><header class="nav"><nav class="wrap nav-in" aria-label="Lightek products"><a class="brand" href="studio.html">Lightek<span>MCG</span></a><button class="btn btn-ghost btn-sm nav-toggle" aria-expanded="false" aria-controls="nav-links">Menu</button><ul class="nav-links" id="nav-links">' +
      links +
      '</ul></nav></header><div class="util"><div class="wrap util-in"><label>Candidate <select id="u-cand">' +
      opts +
      '</select></label><label>Preset <select id="u-preset"><option value="draft">Draft</option><option value="final">Final</option></select></label><span class="small muted">Demo state &middot; local to this browser &middot; no personal data</span><button class="btn btn-sm btn-ghost" id="u-reset">Reset Demo State</button></div></div><div id="live" class="sr-only" aria-live="polite"></div>'
    Array.prototype.slice
      .call(d.children)
      .reverse()
      .forEach(function (n) {
        b.insertBefore(n, b.firstChild)
      })
    var ft = document.createElement("footer")
    ft.innerHTML =
      '<div class="wrap foot"><div><strong>Lightek</strong><br>Studio &middot; Intelligence &middot; University<br><span class="small">Interactive preview. Lab records and credentials use sample data.</span></div><div>' +
      PAGES.map(function (x) {
        return '<a href="' + x[0] + '">' + x[1] + "</a>"
      }).join("") +
      "</div><div>" +
      (FOOT[p] || FOOT.studio)
        .map(function (x) {
          return '<a href="' + x[0] + '">' + x[1] + " &rarr;</a>"
        })
        .join("") +
      "</div></div>"
    b.appendChild(ft)
    var nav = document.querySelector(".nav"),
      tg = nav.querySelector(".nav-toggle")
    function tgl(o) {
      nav.classList.toggle("open", o)
      tg.setAttribute("aria-expanded", o)
    }
    tg.onclick = function () {
      tgl(!nav.classList.contains("open"))
    }
    nav.addEventListener("click", function (e) {
      if (e.target.tagName === "A") tgl(false)
    })
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("open")) {
        tgl(false)
        tg.focus()
      }
    })
    var sc = document.getElementById("u-cand"),
      sp = document.getElementById("u-preset")
    function sync() {
      sc.value = S.candidate
      sp.value = S.preset
    }
    sync()
    LK.on(sync)
    sc.onchange = function () {
      LK.setCand(sc.value)
    }
    sp.onchange = function () {
      LK.setPreset(sp.value)
    }
    document.getElementById("u-reset").onclick = function () {
      LK.reset().then(function () {
        LK.say("Demo state reset")
      })
    }
  }
  document.addEventListener("DOMContentLoaded", chrome)
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-copy]")
    if (!t) return
    var v = t.getAttribute("data-copy"),
      o = t.textContent
    ;(navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).catch(function () {
      var a = document.createElement("textarea")
      a.value = v
      document.body.appendChild(a)
      a.select()
      try {
        document.execCommand("copy")
      } catch (x) {}
      a.remove()
    })
    t.textContent = "Copied"
    setTimeout(function () {
      t.textContent = o
    }, 1200)
  })
  document.addEventListener("keydown", function (e) {
    var t = e.target
    if (
      !t.getAttribute ||
      t.getAttribute("role") !== "tab" ||
      (e.key !== "ArrowRight" && e.key !== "ArrowLeft")
    )
      return
    var l = Array.prototype.slice.call(t.parentNode.querySelectorAll("[role=tab]")),
      i = l.indexOf(t) + (e.key === "ArrowRight" ? 1 : -1)
    i = (i + l.length) % l.length
    l[i].focus()
    l[i].click()
    e.preventDefault()
  })
})()
