#set document(title: "A Short Paper", author: "Your Name")
#set page(paper: "a4", margin: (x: 2cm, y: 2.5cm), numbering: "1")
#set text(size: 11pt, lang: "en")
#set par(justify: true)
#set heading(numbering: "1.1")
#set math.equation(numbering: "(1)")

#align(center)[
  #text(size: 17pt, weight: "bold")[A Short Paper]
  #v(0.4em)
  Your Name · Your Institution
]

#block(inset: (x: 1.5cm))[*Abstract.* #lorem(45)]

= Introduction
#lorem(60) This builds on earlier work @knuth1984.

= Method
The energy of a particle is given by @eq-energy.
$ E = m c^2 $ <eq-energy>

#figure(image("figure.svg", width: 55%), caption: [A simple figure.]) <fig-diagram>
As @fig-diagram shows, #lorem(30)

= Results
#figure(
  table(columns: 3, [*Trial*], [*Time (s)*], [*Error*], [1], [0.42], [0.010], [2], [0.39], [0.008]),
  caption: [Results of two trials.],
)

= Conclusion
#lorem(40)

#bibliography("refs.bib")
