# 016 — Compare World Series game days with a same-weekday typical day

**Decision** — The World Series card compares requests on the five game days with what a typical day of the same weekday looked like, from Sep 21 to Dec 15, leaving the game days out of that typical figure. Result: 7.6% fewer requests on game days.

**Why this came up** — Tarik asked to adapt NYC's Knicks slide to the Brewers' first World Series title (won 4–1 over the Rays; games Oct 23, 24, 26, 27, 28; parade Oct 30). The obvious comparison, game days against the average day, is misleading here for two reasons. Weekdays run about 3× busier than weekends in this data, so a comparison has to match weekdays. And the feed only became complete on Sep 21 (see 005), so anything earlier would make every fall day look busy.

**Options**
- **A. Same weekday, Sep 21–Dec 15, game days excluded.** Cost: a small sample (five games), so the number is a curiosity, not a finding.
- **B. Game days against the overall daily average.** Cost: mixes weekdays and weekends; the answer depends on which weekdays the games fell on.
- **C. Skip the card.** Cost: loses the one moment of the year every Milwaukeean shares.

**What we chose and why** — A, proposed by Claude and approved by Tarik with the story clarity design. A first estimate that kept game days inside the baseline gave 6.9%; excluding them gave 7.6%, which is the honest comparison. The card says "Just for fun. 5 games is a small sample." and the game count comes from the data.

**What we gave up** — Certainty. Five days can't show cause: weather, a holiday or a single big storm would move the number as much as baseball. We also use the median of same-weekday days, which ignores how much those days vary.

**How we'll know if this was right** — If the day-by-day numbers are re-pulled and the comparison is re-run, it still lands within a few points of 7.6%. Nobody who checks the city's numbers finds a game day we counted wrong.

**What actually happened** —
