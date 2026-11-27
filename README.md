# Token Radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/picusoi466-bit/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/picusoi466-bit/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar for the make.fun bounty "Build the best token launch radar".

`main.ts` reads the sealed snapshot of 758 DefiLlama protocols (as of 14 November 2026), ranks the pre-token ones by an implied value, and writes the board, the dashboard data, the dashboard and the dossier to `/output`.

**The value model** (`lib/model.ts`, model `radar-2`): implied value follows from the snapshot's own figures — TVL, seven-day change and how long the protocol has run with no token — never from a hardcoded list of names:

`implied = TVL × 0.35 × (1 + clamp(change_7d, −50, 150)/100 × 0.6) × (1 + min(age_days, 1460)/1460 × 0.5)`, capped at $100T.

The board holds 200 rows: all 40 protocols on the snapshot's watchlist plus 160 pre-token protocols below the $50M floor, by TVL. Each row carries 6 concrete farm steps with costs and times. The dashboard is sortable and filterable, with a detail view for every protocol.

Run it: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>`
