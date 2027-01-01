/*
 * The guides' addresses on their own: the footer is on every page and runs in the browser, so it reads these and not
 * guides.ts, whose texts and exam dates would come along with it.
 */
export const GUIDES_PATH = "/poradniki";

export const GUIDE_PATHS = {
  learnWithExamax: `${GUIDES_PATH}/jak-uczyc-sie-z-examax`,
  buildTraining: `${GUIDES_PATH}/jak-ulozyc-trening`,
  prepareMatura: `${GUIDES_PATH}/jak-przygotowac-sie-do-matury`,
  beforeMatura: `${GUIDES_PATH}/co-robic-przed-matura`,
  improveMatura: `${GUIDES_PATH}/jak-poprawic-wynik-matury`,
  prepareE8: `${GUIDES_PATH}/jak-przygotowac-sie-do-egzaminu-osmoklasisty`,
} as const;
