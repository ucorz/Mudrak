#set document(title: "Slides", author: "Your Name")
// 16:9 slides; Present mode shows one page at a time.
#set page(width: 25.4cm, height: 14.29cm, margin: (x: 2cm, y: 1.6cm), numbering: "1")
#set text(font: "Libertinus Serif", size: 22pt, lang: "en")

#let accent = rgb("#1f4e79")
#let slide-title(body) = block(below: 0.9em, text(size: 30pt, weight: "bold", fill: accent, body))

// Title slide
#align(center + horizon)[
  #text(size: 40pt, weight: "bold", fill: accent)[Presentation Title]
  #v(0.6em)
  Your Name · Example Conference · 2026
]

#pagebreak()

#slide-title[Three things to remember]
- Start with the question, not the method.
- Show one idea per slide.
- End with what the audience should do next.

#pagebreak()

#slide-title[One equation]
#v(1fr)
$ e^(i pi) + 1 = 0 $
#v(1fr)
#align(center, text(size: 18pt)[Euler's identity links five constants in one line.])
