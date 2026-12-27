import bulb from './assets/twemoji/1f4a1.svg?no-inline'
import sunglasses from './assets/twemoji/1f60e.svg?no-inline'
import smile from './assets/twemoji/1f642.svg?no-inline'
import people from './assets/twemoji/1f465.svg?no-inline'
import compass from './assets/twemoji/1f9ed.svg?no-inline'
import pushpin from './assets/twemoji/1f4cc.svg?no-inline'
import star from './assets/twemoji/2b50.svg?no-inline'
import alarmClock from './assets/twemoji/23f0.svg?no-inline'
import filmFrames from './assets/twemoji/1f39e.svg?no-inline'
import clapperboard from './assets/twemoji/1f3ac.svg?no-inline'

export const uiEmojiSources = {
  '💡': bulb,
  '😎': sunglasses,
  '🙂': smile,
  '👥': people,
  '🧭': compass,
  '📌': pushpin,
  '⭐️': star,
  '⏰': alarmClock,
  '🎞️': filmFrames,
  '🎬': clapperboard,
}

export type UiEmojiName = keyof typeof uiEmojiSources
