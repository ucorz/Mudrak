// Helpers shared by every chapter. Each chapter imports them itself, because an included file
// doesn't see the imports of the file that includes it.

// A term defined for the first time.
#let term(body) = text(weight: "bold", body)

// A shaded note beside the main text.
#let note(body) = block(fill: luma(240), inset: 8pt, radius: 3pt, width: 100%, body)
