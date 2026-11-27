# Token Radar

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/picusoi466-bit/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/picusoi466-bit/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A token launch radar for the make.fun bounty "Build the best token launch radar".

`main.ts` reads the sealed snapshot of 758 DefiLlama protocols (as of 14 November 2026), ranks the pre-token ones by an implied value, and writes the board, the dashboard data, the dashboard and the dossier to `/output`.

**The value model** (`lib/model.ts`, model `radar-3`): implied value follows from the snapshot's own figures — TVL, seven-day change and how long the protocol has run with no token — never from a hardcoded list of names:

`implied = TVL × 0.35 × (1 + clamp(change_7d, −50, 150)/100 × 0.6) × (1 + min(age_days, 1460)/1460 × 0.5)`, capped at $100T.

The 0.35 base multiple is a stated assumption, not a market reading: the traded protocols in the snapshot show no single market-cap-to-TVL multiple (median 0.08, spread 0.03–0.28 across categories), so the model states one and applies it to every row alike — it scales every implied value and never moves a rank.

The board holds 226 rows: all 40 protocols on the snapshot's watchlist plus all 186 rankable pre-token protocols below the $50M floor (the whole early radar, not just the largest 160 by TVL). Protocols above the floor that the watchlist leaves out are never ranked: they are wrapped, staked or bridged products of tokens that already trade. Each row carries 6 concrete farm steps with costs and times, the weekly step fitted to the protocol's category. The dashboard is sortable and filterable, with a detail view for every protocol; watchlist rows carry a WL badge.

Run it: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>`
