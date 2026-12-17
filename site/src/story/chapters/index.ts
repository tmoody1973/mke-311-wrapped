import type { City, Neighborhood } from '../../data/types.ts'
import type { Chapter } from '../Story.ts'
import { cheeseChapter } from './cheese.ts'
import { cityTopChapter } from './cityTop.ts'
import { citywideChapter } from './citywide.ts'
import { pickChapter } from './pick.ts'
import { questionsChapter } from './questions.ts'
import { summaryChapter } from './summary.ts'
import { titleChapter } from './title.ts'
import { topRequestsChapter } from './topRequests.ts'
import { awardsChapter } from './awards.ts'
import { worldSeriesChapter } from './worldSeries.ts'
import { yourHoodChapter } from './yourHood.ts'

/** The story's cards in order. Non-residential places skip the requests and cheese cards (too few people to say much). */
export const chaptersFor = (hood: Neighborhood | undefined, city: City): Chapter[] => [
  titleChapter(), citywideChapter(), cityTopChapter(), questionsChapter(),
  worldSeriesChapter(), ...(city.awards.length ? [awardsChapter()] : []),
  pickChapter(),
  ...(hood ? [yourHoodChapter(hood), ...(hood.nonResidential ? [] : [topRequestsChapter(hood), cheeseChapter(hood)])] : []),
  summaryChapter(hood),
]
