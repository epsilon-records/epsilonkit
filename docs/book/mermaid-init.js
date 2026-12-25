// Renders ```mermaid fences in the mdBook HTML output using Mermaid 11 loaded
// from a CDN. If the reader is offline the code block simply remains visible.
;(function () {
  'use strict'

  function renderAll(mermaid) {
    var nodes = []
    document.querySelectorAll('code.language-mermaid').forEach(function (code) {
      var holder = document.createElement('div')
      holder.className = 'mermaid'
      holder.textContent = code.textContent
      var pre = code.parentElement
      if (pre && pre.tagName === 'PRE') {
        pre.replaceWith(holder)
      } else {
        code.replaceWith(holder)
      }
      nodes.push(holder)
    })
    if (nodes.length) {
      mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'loose' })
      mermaid.run({ nodes: nodes })
    }
  }

  window.addEventListener('load', function () {
    if (!document.querySelector('code.language-mermaid')) {
      return
    }
    import('https://cdn.jsdelivr.net/npm/mermaid@11/+esm')
      .then(function (mod) {
        renderAll(mod.default)
      })
      .catch(function () {
        /* offline: leave code blocks as-is */
      })
  })
})()
