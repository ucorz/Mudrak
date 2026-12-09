#set document(title: "Your Name – Résumé", author: "Your Name")
#set page(paper: "a4", margin: (x: 1.8cm, y: 1.6cm))
#set text(font: "Libertinus Serif", size: 10.5pt, lang: "en")

#let accent = rgb("#1f4e79")

// Section headings: small capitals in the accent colour, with a rule under them.
#show heading.where(level: 1): it => block(above: 1.3em, below: 0.7em)[
  #text(fill: accent, size: 12pt, weight: "bold", upper(it.body))
  #v(-0.55em)
  #line(length: 100%, stroke: 0.6pt + accent)
]

// One job or degree: the title and place on the left, the dates on the right, details below.
#let entry(title, place, dates, details) = grid(
  columns: (1fr, auto),
  row-gutter: 0.5em,
  [*#title* · #place], align(right, text(fill: luma(90), dates)),
  grid.cell(colspan: 2, details),
)

#align(center)[
  #text(size: 22pt, weight: "bold")[Your Name]
  #v(0.15em)
  your.name\@example.com · +00 00000 00000 · City, Country · example.com
]

= Experience
#entry([Senior Analyst], [Example Company], [2022 – present])[
  - Led a team of four that rebuilt the monthly reporting pipeline, cutting it from five days to one.
  - Wrote the internal style guide for technical reports.
]
#v(0.4em)
#entry([Analyst], [Another Company], [2019 – 2022])[
  - Built forecasting models used by three product teams.
  - Presented quarterly findings to senior management.
]

= Education
#entry([M.Sc. in Statistics], [Example University], [2017 – 2019])[
  Thesis: _Robust estimators for small samples._
]
#v(0.4em)
#entry([B.Sc. in Mathematics], [Example College], [2014 – 2017])[
  First class with distinction.
]

= Skills
#grid(
  columns: (auto, 1fr),
  column-gutter: 1.2em,
  row-gutter: 0.6em,
  [*Languages*], [English (fluent), Hindi (native)],
  [*Tools*], [Typst, Python, R, SQL, Git],
  [*Interests*], [Open data, technical writing, long-distance running],
)
