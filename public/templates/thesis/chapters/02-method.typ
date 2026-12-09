#import "../lib/macros.typ": *

= Method <ch-method>
The pipeline has three stages, shown in @fig-pipeline: the source is parsed, laid out, and written
as pages.

#figure(image("../images/diagram.svg", width: 70%), caption: [The three stages of the pipeline.]) <fig-pipeline>

The time taken grows with the number of pages $n$ and the cost $c$ of laying out one page:
$ T(n) = c n + T_0. $ <eq-time>

#note[By @eq-time, halving $c$ saves more than any change to $T_0$ once $n$ is large.]

== Data
#lorem(60)
