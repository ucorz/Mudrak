#import "lib/macros.typ": *

#set document(title: "Thesis Title", author: "Your Name")
#set page(paper: "a4", margin: (x: 2.5cm, y: 2.5cm), numbering: "1")
#set text(font: "Libertinus Serif", size: 11pt, lang: "en")
#set par(justify: true)
#set heading(numbering: "1.1")
#set math.equation(numbering: "(1)")

// Each chapter starts on a new page.
#show heading.where(level: 1): it => {
  pagebreak(weak: true)
  v(1.5em)
  text(size: 20pt, it)
  v(0.8em)
}

// Title page
#align(center + horizon)[
  #text(size: 24pt, weight: "bold")[Thesis Title]
  #v(1em)
  A thesis submitted for the degree of \ Master of Science
  #v(2.5em)
  Your Name \
  Your University \
  2026
]

#pagebreak()
#outline()

#include "chapters/01-introduction.typ"
#include "chapters/02-method.typ"

#bibliography("refs.bib")
