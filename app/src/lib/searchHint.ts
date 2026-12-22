import { SEARCH_EXAMPLES } from './search'

// Steps through the examples instead of picking at random, so a refresh never repeats the last one
const KEY = 'optcg-search-hint'
const turn = (Number(localStorage.getItem(KEY)) || 0) % SEARCH_EXAMPLES.length
localStorage.setItem(KEY, String(turn + 1))

export const searchHint = `Try ${SEARCH_EXAMPLES[turn]}`
