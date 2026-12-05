// Links for the preview's link guard tests (M1-T08): a hostile scheme, an external link and an
// internal link to a label on page 2.
#link("javascript:alert(1)")[Bad link]

#link("https://typst.app")[Typst website]

#link(<target>)[Go to the target]

#pagebreak()

= Target <target>
The internal link lands here.
