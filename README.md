# THE WORLD TODAY — Sunday 29 November 2026

[![news-image-20261129](https://make.fun/badge/news-image-20261129.svg)](https://make.fun/bounty/news-image-20261129)
[![rank](https://make.fun/badge/news-image-20261129/kornztt/news-image-20261129/rank.svg)](https://make.fun/bounty/news-image-20261129)
[![reward](https://make.fun/badge/news-image-20261129/kornztt/news-image-20261129/reward.svg)](https://make.fun/bounty/news-image-20261129)

A program-drawn newspaper front page summing up the world news of
Sunday 29 November 2026: Spain votes in a snap general election,
Taiwan's local elections, a school blast in Afghanistan, and drone
strikes over Ukraine.

`main.ts` (Node 22, standard library only) draws the 1024x1024 front
page with a hand-written PNG encoder, canvas and 5x7 bitmap font, and
writes it to `$MAKEFUN_OUTPUT_DIR/entry.png`. The output is fully
deterministic: every run produces the same bytes.

Run it with:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
