/* design-system page interactions */
;(function () {
  "use strict"
  var T = [
    "bg-canvas",
    "bg-surface",
    "bg-elevated",
    "bg-inset",
    "border-strong",
    "text-primary",
    "text-secondary",
    "text-muted",
    "studio",
    "studio-alt",
    "main",
    "should",
    "could",
    "danger",
    "uni",
    "verify",
  ]
  document.getElementById("sw").innerHTML = T.map(function (t) {
    return '<div><div class="swatch swatch-' + t + '"></div><code>--' + t + "</code></div>"
  }).join("")
  LK.ready.then(function () {
    var c = LK.cur()
    document.getElementById("ds-b").innerHTML = LK.h.branch(c.branches[0]) + LK.h.branch(c.branches[3])
    document.getElementById("ds-m").innerHTML = LK.h.mastery(c)
    document.getElementById("ds-l").innerHTML = c.ledger.map(LK.h.ledgerRow).join("")
  })
})()
