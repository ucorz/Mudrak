// 60 small pages, for the preview's virtualisation tests (M1-T08).
#set page(width: 10cm, height: 10cm)
#for i in range(60) [
  = Page #(i + 1)
  #lorem(20)
  #pagebreak(weak: true)
]
