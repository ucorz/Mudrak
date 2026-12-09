#set document(title: "Math Notes", author: "Your Name")
#set page(paper: "a4", margin: 2.2cm, numbering: "1")
#set text(font: "New Computer Modern", size: 11pt, lang: "en")
#set heading(numbering: "1.")
#set math.equation(numbering: "(1)")

// Theorems are numbered by their own counter; a proof ends with a square.
#let theorem-counter = counter("theorem")
#let theorem(title: none, body) = {
  theorem-counter.step()
  block(fill: rgb("#eef3fb"), stroke: (left: 2pt + rgb("#3b6fb6")), inset: 10pt, radius: 3pt, width: 100%)[
    *Theorem #context theorem-counter.display()*#if title != none [ (#title)]. #body
  ]
}
#let proof(body) = block(inset: (x: 10pt, y: 4pt), width: 100%)[
  _Proof._ #body #h(1fr) $square$
]

#align(center, text(size: 18pt, weight: "bold")[Math Notes])

= Sums
#theorem(title: "Gauss")[
  For every natural number $n$,
  $ sum_(k=1)^n k = (n (n + 1)) / 2. $ <eq-gauss>
]
#proof[
  Write the sum twice, once forwards and once backwards, and add the two term by term: each of the
  $n$ pairs adds up to $n + 1$, so twice the sum is $n (n + 1)$.
]

= Matrices
The determinant of a $2 times 2$ matrix is the product of its diagonal minus the product of the
other two entries:
$ A = mat(1, 2; 3, 4), quad det A = 1 dot 4 - 2 dot 3 = -2. $ <eq-det>
Since @eq-det is not zero, $A$ is invertible.

#theorem[
  A square matrix $A$ is invertible if and only if $det A != 0$.
]
#proof[
  If $A B = I$ then $det A det B = 1$, so $det A != 0$. Conversely, the adjugate gives
  $A^(-1) = 1 / (det A) "adj" A$.
]

= Integrals
$ integral_0^1 x^2 dif x = lr([x^3 / 3])_0^1 = 1 / 3. $
Together with @eq-gauss, this is the first step towards Riemann sums.
