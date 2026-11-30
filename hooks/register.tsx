import type { EngineInterface, Register, RenderElement } from 'claude-code'

const COMMAND = 'top'
const STYLE_COMMAND = 'top-style'
const LETTERS = 20
// An answer gets the button once it is about this many rows tall: by then
// its question has likely scrolled out of view above it.
const LONG_ROWS = 24
const ROW_WIDTH = 90
const POWERSHELL =
  'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
// Where a prompt the person sent themselves comes from: typed, sent from
// another device, sent by the app that hosts the session, or a button of
// the app's they pressed.
const PERSON = new Set([
  'composer',
  'bridge',
  'sdk',
  'auto-continuation',
  'unclassified',
])

// A text's first letters, as the window shows them: no digits or marks (a
// list's "1.", a table's bars), and no link's address.
const lettersOf = (text: string) =>
  text
    .slice(0, 600)
    .replace(/\]\([^)]*\)/g, '')
    .replace(/[^\p{L}]/gu, '')
    .slice(0, LETTERS)

// Roughly how many rows a text takes on screen; a wide character (Chinese,
// Japanese, Korean) counts as two columns.
const rowsOf = (text: string) => {
  let rows = 0

  for (const line of text.split('\n')) {
    let width = 0

    for (const char of line) {
      width += (char.codePointAt(0) ?? 0) > 0x2e7f ? 2 : 1
    }

    rows += Math.max(1, Math.ceil(width / ROW_WIDTH))
  }

  return rows
}

// What the button "back to the question" reads as words, and as a ring: the
// arrow alone, and the words shown beneath it under the pointer.
//
// In the words the arrow stands a little off the last character, by two
// spaces of set widths: a four-per-em space (U+2005) and a hair space
// (U+200A), 5.25 pixels together at the words' size. The widths tried, in
// pixels, and how each sat: a plain space alone (4.4), close against the
// words; a plain space and a six-per-em one (6.7), too far; a plain space and
// a hair space (6.1), still a little far. The characters are named by their
// numbers, so that none can be mistaken for a plain space here.
//
// While waiting, the words keep both spaces after them and lose the arrow
// alone (see WAIT_AS_MARK). The words themselves are in the language in use
// (see TEXT).
const ICON = '↑'
const GAP = String.fromCharCode(0x2005, 0x200a)

// The look of the button's row is four choices, each made by itself:
//
//   form   what the button is: its words, small and dim, or an arrow alone in
//          a ring, the words appearing beneath it under the pointer
//   sides  what stands beside the button: nothing, a hairline the width of the
//          answer, a short rule fading out away from the button, a trail of
//          dots thinning out away from it, or three even dots
//   align  where on the row the button stands. In the middle it has its sides
//          on both hands; at an edge, only on the hand that faces the row
//   wait   what the button shows while the jump runs: three dots hopping, an
//          arc going round, a spinner, or an arrow rising. The ring shows it
//          inside itself, or as itself; the words show it small, in the place
//          of the arrow that ends them
//
// A look is kept as its four words joined by colons (`ring:trail:center:hop`).
// The looks there were before the four could be mixed are kept by name, each
// standing for its own mix.
//
// One look was tried and dropped: a pill, the words in a frame with
// half-circle ends. The desktop lays a gray ground of its own behind a button
// under the pointer, which showed as a block inside the frame and cannot be
// taken away; the ring has that block too, inside it.
const FORMS = ['text', 'ring'] as const
const SIDES = ['none', 'full', 'fade', 'trail', 'three'] as const
const ALIGNS = ['left', 'center', 'right'] as const
const WAITS = ['hop', 'arc', 'spinner', 'rise'] as const
type Form = (typeof FORMS)[number]
type Sides = (typeof SIDES)[number]
type Align = (typeof ALIGNS)[number]
type Wait = (typeof WAITS)[number]
type Look = { form: Form; sides: Sides; align: Align; wait: Wait }

const PRESET_IDS = ['link', 'rule-full', 'rule-fade', 'dots', 'three'] as const
type Preset = (typeof PRESET_IDS)[number]
const PRESETS: Record<Preset, Look> = {
  link: { form: 'text', sides: 'none', align: 'left', wait: 'hop' },
  'rule-full': { form: 'text', sides: 'full', align: 'center', wait: 'hop' },
  'rule-fade': { form: 'text', sides: 'fade', align: 'center', wait: 'hop' },
  dots: { form: 'ring', sides: 'trail', align: 'center', wait: 'hop' },
  three: { form: 'ring', sides: 'three', align: 'center', wait: 'hop' },
}
const DEFAULT_LOOK = PRESETS.link
// Where the plugin's own store keeps the look chosen, and the option
// (plugin.json's `userConfig`) that names the look to start from before any
// is chosen.
const LOOK_KEY = 'look'
const STYLE_FIELD = 'style'

// Everything the plugin says is said in one of two languages: the one the
// person picked in the band (kept in the store), else the one the option
// names, else Chinese where the machine's own language is Chinese and English
// anywhere else.
const LANGS = ['zh', 'en'] as const
type Lang = (typeof LANGS)[number]
const LANG_KEY = 'lang'
const LANG_FIELD = 'language'
const LANG_NAMES: Record<Lang, string> = { zh: '中文', en: 'English' }
const langOf = (value: unknown): Lang | undefined =>
  LANGS.find(one => one === value)
const machineLang = (): Lang => {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale

    return locale.toLowerCase().startsWith('zh') ? 'zh' : 'en'
  } catch {
    return 'en'
  }
}

// One language's words. `name` is what the button reads, and `nameWidth` the
// room in pixels those words need at the button's small size, with a little
// to spare: the words shown beneath the ring are given that much.
type Words = {
  name: string
  nameWidth: number
  forms: Record<Form, string>
  sides: Record<Sides, string>
  aligns: Record<Align, string>
  waits: Record<Wait, string>
  presets: Record<Preset, string>
  // The band.
  title: string
  presetsTitle: string
  formTitle: string
  sidesTitle: string
  alignTitle: string
  waitTitle: string
  tryIt: string
  done: string
  // The commands.
  topCommand: string
  styleCommand: string
  opened: string
  closed: string
  current: (look: string) => string
  noSuch: (typed: string, presets: string) => string
  switched: (look: string) => string
  notKept: (why: string) => string
  styleFailed: string
  jumpFailed: (why: string) => string
  jumpBroken: string
  // A look, and the looks kept by name, as a line of text.
  describe: (look: Look) => string
  presetList: string
  // What a drawing says to a reader that cannot see it.
  sideAlt: string
  ringAlt: string
  waitAlt: string
  roomAlt: string
}
const zhNames = {
  forms: { text: '文字', ring: '圆环' },
  sides: {
    none: '无',
    full: '通栏细线',
    fade: '渐隐细线',
    trail: '渐疏圆点',
    three: '三个圆点',
  },
  aligns: { left: '靠左', center: '居中', right: '靠右' },
  waits: {
    hop: '三点跳动',
    arc: '圆环走弧',
    spinner: '内圈加载环',
    rise: '箭头上升',
  },
  presets: {
    link: '文字链',
    'rule-full': '通栏分隔线',
    'rule-fade': '居中渐隐分隔线',
    dots: '点线圆钮',
    three: '三点圆钮',
  },
} as const
const enNames = {
  forms: { text: 'Text', ring: 'Ring' },
  sides: {
    none: 'None',
    full: 'Full rule',
    fade: 'Fading rule',
    trail: 'Dot trail',
    three: 'Three dots',
  },
  aligns: { left: 'Left', center: 'Center', right: 'Right' },
  waits: {
    hop: 'Hopping dots',
    arc: 'Orbiting arc',
    spinner: 'Spinner',
    rise: 'Rising arrow',
  },
  presets: {
    link: 'Text link',
    'rule-full': 'Full rule',
    'rule-fade': 'Fading rule',
    dots: 'Dot-trail ring',
    three: 'Three-dot ring',
  },
} as const
const TEXT: Record<Lang, Words> = {
  zh: {
    name: '回到开头',
    nameWidth: 60,
    ...zhNames,
    title: '按钮样式',
    presetsTitle: '预设',
    formTitle: '按钮形态',
    sidesTitle: '两侧装饰',
    alignTitle: '对齐位置',
    waitTitle: '加载动画',
    tryIt: '点一下上面预览里的按钮可以试看',
    done: '确认',
    topCommand: '跳到最近一条提问',
    styleCommand: '在输入框上方打开或收起「回到开头」按钮的样式选择',
    opened: '已在输入框上方打开样式选择，再输入一次或点「确认」收起。',
    closed: '已收起样式选择。',
    current: look => `当前样式：${look}。`,
    noSuch: (typed, presets) => `没有叫「${typed}」的样式。预设：${presets}。`,
    switched: look => `按钮样式已切换为：${look}。`,
    notKept: why => `样式已切换，但没能保存：${why}`,
    styleFailed: '没能切换按钮样式：插件出错了。',
    jumpFailed: why => `没能跳到提问处：${why}`,
    jumpBroken: '没能跳到提问处：插件出错了。',
    describe: look =>
      `${zhNames.forms[look.form]} · 两侧${zhNames.sides[look.sides]} · ` +
      `${zhNames.aligns[look.align]} · 加载时${zhNames.waits[look.wait]}`,
    presetList: PRESET_IDS.map(id => `${id}（${zhNames.presets[id]}）`).join(
      '、',
    ),
    sideAlt: '分隔装饰',
    ringAlt: '按钮边框',
    waitAlt: '正在跳转',
    roomAlt: '留白',
  },
  en: {
    name: 'Back to top',
    nameWidth: 84,
    ...enNames,
    title: 'Button style',
    presetsTitle: 'Presets',
    formTitle: 'Button',
    sidesTitle: 'Beside it',
    alignTitle: 'Position',
    waitTitle: 'While loading',
    tryIt: 'Click the sample above to try it',
    done: 'Done',
    topCommand: 'Jump to your latest question',
    styleCommand:
      'Open or close the style chooser for the "Back to top" button, above the prompt',
    opened:
      'Style chooser opened above the prompt. Run this again or press Done to close it. ',
    closed: 'Style chooser closed. ',
    current: look => `Current style: ${look}.`,
    noSuch: (typed, presets) =>
      `No style is named "${typed}". Presets: ${presets}.`,
    switched: look => `Button style set to: ${look}.`,
    notKept: why => `The style was changed, but could not be saved: ${why}`,
    styleFailed: 'The button style could not be changed: the plugin failed.',
    jumpFailed: why => `Could not jump to the question: ${why}`,
    jumpBroken: 'Could not jump to the question: the plugin failed.',
    describe: look =>
      `${enNames.forms[look.form]} · ` +
      `${enNames.sides[look.sides].toLowerCase()} beside it · ` +
      `${enNames.aligns[look.align].toLowerCase()} · ` +
      `${enNames.waits[look.wait].toLowerCase()} while loading`,
    presetList: PRESET_IDS.map(id => `${id} (${enNames.presets[id]})`).join(
      ', ',
    ),
    sideAlt: 'Divider',
    ringAlt: 'Button outline',
    waitAlt: 'Jumping',
    roomAlt: 'Spacing',
  },
}

const specOf = (look: Look) =>
  `${look.form}:${look.sides}:${look.align}:${look.wait}`

// The look a stored or typed value names: a preset's name, or four words
// joined by colons. Anything else names none.
const lookOf = (value: unknown): Look | undefined => {
  if (typeof value !== 'string') {
    return undefined
  }

  const preset = PRESET_IDS.find(id => id === value)

  if (preset !== undefined) {
    return PRESETS[preset]
  }

  const words = value.split(':')
  const form = FORMS.find(one => one === words[0])
  const sides = SIDES.find(one => one === words[1])
  const align = ALIGNS.find(one => one === words[2])
  const wait = WAITS.find(one => one === words[3])

  if (
    words.length !== 4 ||
    form === undefined ||
    sides === undefined ||
    align === undefined ||
    wait === undefined
  ) {
    return undefined
  }

  return { form, sides, align, wait }
}

// The drawings. A graphical surface draws what stands beside the button, the
// ring and what the ring shows while waiting as vectors, in a gray that sits
// between a light and a dark page, so one drawing serves both. A surface with
// no vector element (the terminal) draws characters instead.
const GRAY = '#8a8a8a'
const svg = (width: number, height: number, inside: string, fit = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" ` +
  `height="${height}" viewBox="0 0 ${width} ${height}"${fit}>` +
  inside +
  `</svg>`

// What stands beside the button is drawn as tall as the button it stands
// beside, its marks across its middle: the words are this tall a drawing, the
// ring its own height.
const RULE_HEIGHT = 9
const RING_SIZE = 32
const DASHES = '─'.repeat(12)
const TRAIL_TEXT = '· · · ·  ·  ·   ·'
const THREE_TEXT = '·  ·  ·'

// full: a hairline wider than any row, given no width of its own, so it is
// fitted to the room it has, and stretched there without keeping its
// proportions.
const FULL_WIDTH = 1200
const fullRule = (height: number) =>
  svg(
    FULL_WIDTH,
    height,
    `<rect x="0" y="${(height - 1) / 2}" width="${FULL_WIDTH}" height="1" ` +
      `fill="${GRAY}" fill-opacity="0.45"/>`,
    ' preserveAspectRatio="none"',
  )

// fade: a rule strongest beside the button and gone at its outer end. It is
// this long where the row has the room; in a narrower row it is fitted to the
// room it has, so the whole fade is squeezed in rather than its outer end cut
// off.
const SIDE_WIDTH = 280
const fadeRule = (at: 'left' | 'right', height: number) => {
  const [outer, inner] = at === 'left' ? [0, SIDE_WIDTH] : [SIDE_WIDTH, 0]

  return svg(
    SIDE_WIDTH,
    height,
    `<defs><linearGradient id="fade" gradientUnits="userSpaceOnUse" ` +
      `x1="${outer}" y1="0" x2="${inner}" y2="0">` +
      `<stop offset="0" stop-color="${GRAY}" stop-opacity="0"/>` +
      `<stop offset="1" stop-color="${GRAY}" stop-opacity="0.6"/>` +
      `</linearGradient></defs>` +
      `<rect x="0" y="${(height - 1) / 2}" width="${SIDE_WIDTH}" height="1" ` +
      `fill="url(#fade)"/>`,
    ' preserveAspectRatio="none"',
  )
}

// trail: dots that start beside the button and, going outward, stand farther
// apart, grow smaller and fade, so the trail thins out to nothing. In a
// narrower row the drawing is scaled down whole, kept against the button, so
// the dots stay round.
const trailDots = (at: 'left' | 'right', height: number) => {
  let dots = ''
  let from = 6
  let gap = 8
  let radius = 1.6
  let opacity = 0.7

  while (from < SIDE_WIDTH - 2) {
    const x = at === 'right' ? from : SIDE_WIDTH - from

    dots +=
      `<circle cx="${x.toFixed(1)}" cy="${height / 2}" ` +
      `r="${radius.toFixed(2)}" fill="${GRAY}" ` +
      `fill-opacity="${opacity.toFixed(2)}"/>`
    from += gap
    gap *= 1.12
    radius = Math.max(0.5, radius * 0.93)
    opacity *= 0.9
  }

  return svg(
    SIDE_WIDTH,
    height,
    dots,
    ` preserveAspectRatio="${at === 'left' ? 'xMaxYMid' : 'xMinYMid'} meet"`,
  )
}

// three: three dots of one size, evenly apart, as the mark printers set
// between sections of a text (a dinkus). The same drawing serves both hands.
const THREE_GAP = 12
const threeDots = (height: number) =>
  svg(
    2 * THREE_GAP + 8,
    height,
    [0, 1, 2]
      .map(
        at =>
          `<circle cx="${4 + at * THREE_GAP}" cy="${height / 2}" r="1.75" ` +
          `fill="${GRAY}" fill-opacity="0.7"/>`,
      )
      .join(''),
  )

// Each drawing is made once, the first time a row needs it.
const drawings = new Map<string, string>()
const sideDrawing = (
  sides: Exclude<Sides, 'none'>,
  at: 'left' | 'right',
  height: number,
) => {
  const name = `${sides}:${at}:${height}`
  let made = drawings.get(name)

  if (made === undefined) {
    made =
      sides === 'full'
        ? fullRule(height)
        : sides === 'fade'
          ? fadeRule(at, height)
          : sides === 'trail'
            ? trailDots(at, height)
            : threeDots(height)
    drawings.set(name, made)
  }

  return made
}
// The same in characters, as read on the hand named.
const sideText = (sides: Exclude<Sides, 'none'>, at: 'left' | 'right') =>
  sides === 'three'
    ? THREE_TEXT
    : sides !== 'trail'
      ? DASHES
      : at === 'right'
        ? TRAIL_TEXT
        : [...TRAIL_TEXT].reverse().join('')

// The ring, one in gray at rest and a stronger one laid over it under the
// pointer; it gives the button its size and the arrow is centered on it. It
// is wide enough to hold the gray ground the desktop lays behind a button
// under the pointer, some 25 by 17 around a small arrow.
const ring = (opacity: number) =>
  svg(
    RING_SIZE,
    RING_SIZE,
    `<circle cx="${RING_SIZE / 2}" cy="${RING_SIZE / 2}" ` +
      `r="${(RING_SIZE - 1) / 2}" fill="none" stroke="${GRAY}" ` +
      `stroke-opacity="${opacity}" stroke-width="1"/>`,
  )
const RING_REST = ring(0.6)
const RING_LIT = ring(1)

// The room kept beneath the ring for the words, as wide and as tall as they
// need, drawn empty; and what the words hang under, as wide as that room and
// as tall as the ring. How wide the words are goes by the language (see
// Words' `nameWidth`).
const HINT_HEIGHT = 20
const empty = (width: number, height: number) =>
  svg(width, height, `<rect width="${width}" height="${height}" fill="none"/>`)
// A row drawn tight (the sample in the band) keeps no such room and shows
// nothing under the pointer: in the band the desktop draws what a hover
// reveals as a card floating over the band, not in its place, so the words
// came up in a white box above the ring. The ring then stands in the middle
// of its frame, which leaves the same room inside its border on every side.

// What the ring shows while the jump runs. The plugin draws it: left to the
// surface, the desktop draws a spinner of its own in the button's place, which
// stands two thirds of a pixel right of the ring's middle (measured; one
// device pixel at 150% scaling). Moving the ring to meet it only put the ring
// off the arrow instead. Each drawing here is an even number of pixels wide
// and tall, so its middle falls on the ring's.
const WAIT_TEXT = '···'
const turning = (cx: number, cy: number, seconds: number) =>
  `<animateTransform attributeName="transform" type="rotate" ` +
  `from="0 ${cx} ${cy}" to="360 ${cx} ${cy}" dur="${seconds}s" ` +
  `repeatCount="indefinite"/>`
// The arrow as the button writes it: the same character, at the size of the
// button's small words, in the face a surface writes with where its own has no
// arrow, and in the gray the desktop draws dim words in on a light page
// (measured). A drawing cannot name the surface's own face or its colors, so
// this is as near as it comes: an arrow drawn in lines of its own looked like
// another arrow altogether beside the one it took the place of. It comes up
// from below, through the middle, and goes out above, fading in and out. `at`
// is where across the drawing the arrow's middle stands; left out, the middle.
//
// The small words are 14 pixels to the em on the desktop (measured: four
// Chinese characters, each an em wide, stand 14 apart).
const SMALL_EM = 14
const WORDS_GRAY = '#666666'
const risingArrow = (width: number, height: number, at = width / 2) => {
  const reach = Math.ceil(height / 2)

  return svg(
    width,
    height,
    `<g>` +
      `<text x="${at}" y="${height / 2}" text-anchor="middle" ` +
      `dominant-baseline="central" font-size="${SMALL_EM}" ` +
      `fill="${WORDS_GRAY}" ` +
      `font-family="system-ui, 'Segoe UI', sans-serif">&#8593;</text>` +
      `<animateTransform attributeName="transform" type="translate" ` +
      `values="0 ${reach};0 0;0 -${reach}" keyTimes="0;0.5;1" dur="1s" ` +
      `repeatCount="indefinite"/>` +
      `<animate attributeName="opacity" values="0;1;0" keyTimes="0;0.5;1" ` +
      `dur="1s" repeatCount="indefinite"/>` +
      `</g>`,
  )
}

// hop: three dots in a row, each hopping up and back in turn. They rest on
// the drawing's middle and hop up from it: where they rest is where the eye
// puts them, each being at rest most of the time.
const HOP_REST = 6
const HOP_TOP = 2
const WAIT_HOP = svg(
  18,
  12,
  [0, 1, 2]
    .map(
      at =>
        `<circle cx="${3 + at * 6}" cy="${HOP_REST}" r="1.75" fill="${GRAY}">` +
        `<animate attributeName="cy" dur="0.9s" begin="${at * 0.15}s" ` +
        `repeatCount="indefinite" calcMode="spline" ` +
        `values="${HOP_REST};${HOP_TOP};${HOP_REST};${HOP_REST}" ` +
        `keyTimes="0;0.3;0.6;1" ` +
        `keySplines="0.33 0 0.67 1;0.33 0 0.67 1;0 0 1 1"/>` +
        `</circle>`,
    )
    .join(''),
)
// spinner: a small ring inside the ring, a stronger arc going round it.
const WAIT_SPINNER = svg(
  18,
  18,
  `<circle cx="9" cy="9" r="7" fill="none" stroke="${GRAY}" ` +
    `stroke-opacity="0.3" stroke-width="1.5"/>` +
    `<circle cx="9" cy="9" r="7" fill="none" stroke="${GRAY}" ` +
    `stroke-width="1.5" stroke-linecap="round" stroke-dasharray="11 33">` +
    turning(9, 9, 0.9) +
    `</circle>`,
)
// rise: the arrow coming up through the ring and fading out, over and over.
const WAIT_RISE = risingArrow(20, 20)
// arc: a stronger arc going round the ring itself, laid over it; the arrow
// stays where it is.
const WAIT_ARC = svg(
  RING_SIZE,
  RING_SIZE,
  `<circle cx="${RING_SIZE / 2}" cy="${RING_SIZE / 2}" ` +
    `r="${(RING_SIZE - 1) / 2}" fill="none" stroke="${GRAY}" ` +
    `stroke-width="1.5" stroke-linecap="round" stroke-dasharray="24 73.4">` +
    turning(RING_SIZE / 2, RING_SIZE / 2, 1.1) +
    `</circle>`,
)

// The same four for the words, drawn small: while waiting the words lose the
// arrow that ends them and the mark stands where the arrow stood. There being
// no ring for an arc to go round, `arc` is the arc alone going round, and
// `spinner` the same over a faint ring. The marks are in the gray of the
// words themselves.
//
// Two things keep the row from stirring. The row is as wide waiting as not:
// an empty drawing stands after the words, as wide as the arrow they lost.
// And the mark is where the arrow was: it is laid over the button from its
// right edge, the arrow's middle having stood 14 device pixels (nine and a
// third; measured off the desktop at 150% scaling) in from that edge, inside
// the room the button leaves around its words. So the drawing is wide enough
// to reach back over that room, and its mark stands that far in from its
// right.
//
// The arrow's width is read off the face, not off the screen: the desktop's
// own face has no arrow and Windows writes it in Segoe UI, where it is 6.61
// pixels wide at the words' 14. That agrees with what the screen shows (a
// plain space and the arrow came to 16 device pixels there, and the arrow's
// middle to 11.5 past the last character: a space of 4.4 and an arrow of
// 6.6), and with the words having stepped right when the two were counted as
// ten and two thirds together, a quarter of a pixel short.
//
// A known flaw, should that reading be off: a width out by a fraction of a
// pixel leaves the row's edges on the same pixels, but in the middle of a row
// of some widths (the transcript at its usual width; not the pane, nor a
// narrow window) the fraction is rounded the other way and the words step by
// a pixel as the waiting begins.
//
// What cannot mend it, each tried on the desktop:
//   - the mark after the button in the row: it was past the room the button
//     leaves around its words, some seven pixels right of where the arrow
//     had been;
//   - writing the same characters while waiting, the arrow in no color, so
//     that the widths were one and the same: the desktop draws a button's
//     words in view whatever color is asked for the arrow, be it asked by
//     name (`transparent`) or written out (`#00000000`), on a Text inside
//     the words' Text or one beside it; and under the resting button's own
//     key it went on drawing the button it had (the waiting button has a
//     key of its own).
// What would: the arrow out of the button altogether, beside it, at rest as
// well. The ground the desktop lays behind a button under the pointer would
// then end before the arrow, and a press on the arrow would do nothing.
const MARK_SLOT = 6.61
const MARK_WIDTH = 20
const MARK_HEIGHT = 14
const MARK_AT = MARK_WIDTH - 28 / 3
const smallRing = (dash: string, track: boolean) =>
  svg(
    MARK_WIDTH,
    MARK_HEIGHT,
    (track
      ? `<circle cx="${MARK_AT}" cy="7" r="3.75" fill="none" ` +
        `stroke="${WORDS_GRAY}" stroke-opacity="0.3" stroke-width="1.5"/>`
      : '') +
      `<circle cx="${MARK_AT}" cy="7" r="3.75" fill="none" ` +
      `stroke="${WORDS_GRAY}" stroke-width="1.5" stroke-linecap="round" ` +
      `stroke-dasharray="${dash}">` +
      turning(MARK_AT, 7, 0.9) +
      `</circle>`,
  )
const WAIT_AS_MARK: Record<Wait, string> = {
  hop: svg(
    MARK_WIDTH,
    MARK_HEIGHT,
    [-1, 0, 1]
      .map(
        at =>
          `<circle cx="${MARK_AT + at * 3.5}" cy="7" r="1.1" ` +
          `fill="${WORDS_GRAY}">` +
          `<animate attributeName="cy" dur="0.9s" ` +
          `begin="${(at + 1) * 0.15}s" repeatCount="indefinite" ` +
          `calcMode="spline" values="7;3.5;7;7" keyTimes="0;0.3;0.6;1" ` +
          `keySplines="0.33 0 0.67 1;0.33 0 0.67 1;0 0 1 1"/>` +
          `</circle>`,
      )
      .join(''),
  ),
  arc: smallRing('7.5 16', false),
  spinner: smallRing('6 17.5', true),
  rise: risingArrow(MARK_WIDTH, MARK_HEIGHT, MARK_AT),
}
const MARK_ROOM = empty(MARK_SLOT, MARK_HEIGHT)

// What takes the arrow's place in the ring while waiting, by the look's
// `wait`; `arc` takes no place, the arrow staying.
const WAIT_IN_RING: Record<
  Exclude<Wait, 'arc'>,
  { source: string; width: number; height: number }
> = {
  hop: { source: WAIT_HOP, width: 18, height: 12 },
  spinner: { source: WAIT_SPINNER, width: 18, height: 18 },
  rise: { source: WAIT_RISE, width: 20, height: 20 },
}

// What a row is drawn from: its look; a name, which its button and its hover
// answer to; whether its button is waiting; what a press runs, which resolves
// when the wait is over; and whether it is drawn with no room above or below
// it, as the sample in the band is, where room is short. `lang` is the
// language its words are in.
type Row = {
  look: Look
  lang: Lang
  name: string
  isWaiting: boolean
  press: () => Promise<unknown>
  isTight?: boolean
}
type Where = Parameters<EngineInterface['ui']['resolve']>[0]

// Draws the button's row: the button, and what stands beside it.
function drawRow($: EngineInterface, e: Where, row: Row) {
  const { look, lang, name, isWaiting, press, isTight = false } = row
  const words = TEXT[lang]
  const hintDrop = empty(words.nameWidth, RING_SIZE)
  const hintRoom = empty(words.nameWidth, HINT_HEIGHT)
  const table = $.ui.resolve(e)
  const { Box, Button, Text } = table
  // The terminal is asked by name: its table answers for `Svg` too, though it
  // draws none, and a tree holding one is refused there.
  const Svg = e.surface !== 'terminal' && 'Svg' in table ? table.Svg : undefined
  // The ring as a drawing; where the surface draws none, the ring is a border
  // and stands in the row as the words do.
  const isDrawnRing = look.form === 'ring' && Svg !== undefined
  const height = isDrawnRing ? RING_SIZE : RULE_HEIGHT

  // What stands on one hand of the button: nothing on the hand of the edge
  // the button stands at. A drawing given no width of its own is as wide as
  // the Box it is in lets it be; the Box gives way when the row is short of
  // room, and a hairline's also takes its share of the room to spare.
  const side = (at: 'left' | 'right') => {
    if (look.sides === 'none' || look.align === at) {
      return false
    }

    if (Svg === undefined) {
      return <Text dimColor>{sideText(look.sides, at)}</Text>
    }

    return (
      <Box
        flexGrow={look.sides === 'full' ? 1 : 0}
        flexShrink={1}
        minWidth={0}
        overflow="hidden"
      >
        <Svg
          source={sideDrawing(look.sides, at, height)}
          alt={words.sideAlt}
          height={height}
        />
      </Box>
    )
  }

  let button

  if (look.form === 'text') {
    // The keyed Box is the button's own size, so the words answer the pointer
    // only while it is on them: they come to full strength, and where
    // nothing stands beside them they are underlined too, as a link is.
    //
    // While waiting, the words are written without the space and the arrow
    // that end them; an empty drawing after them keeps the row as wide as it
    // was, and the look's mark is laid over the button from its right edge,
    // to stand where the arrow stood (see WAIT_AS_MARK). The words are then
    // in the mark's own gray whether or not the pointer is on them, so the
    // two stay of a color.
    // A surface that draws no vectors writes dots in the arrow's place. The
    // waiting button is another button to the surface, under a key of its
    // own, so its words are drawn afresh; a press on it does nothing, a jump
    // being under way. The press is not handed back to the surface to wait
    // on, which would draw the button waiting its own way.
    const pressIt = () => {
      void press()
    }

    button = (
      <Box
        key={`${name}-box`}
        position="relative"
        flexDirection="row"
        alignItems="center"
        flexShrink={0}
      >
        {isWaiting ? (
          Svg === undefined ? (
            <Button key={`${name}-waiting`} plain dimColor onPress={pressIt}>
              <Text size="footnote" dimColor>
                {`${words.name} ${WAIT_TEXT}`}
              </Text>
            </Button>
          ) : (
            <Button key={`${name}-waiting`} plain onPress={pressIt}>
              <Text size="footnote" color={WORDS_GRAY}>
                {`${words.name}${GAP}`}
              </Text>
            </Button>
          )
        ) : (
          <Button key={name} plain dimColor onPress={pressIt}>
            <Text
              size="footnote"
              dimColor
              hover={
                look.sides === 'none'
                  ? { dimColor: false, underline: true }
                  : { dimColor: false }
              }
            >
              {`${words.name}${GAP}${ICON}`}
            </Text>
          </Button>
        )}
        {isWaiting && Svg !== undefined && (
          <Svg
            source={MARK_ROOM}
            alt={words.roomAlt}
            width={MARK_SLOT}
            height={MARK_HEIGHT}
          />
        )}
        {isWaiting && Svg !== undefined && (
          <Box
            position="absolute"
            top={0}
            left={0}
            right={0}
            bottom={0}
            flexDirection="row"
            justifyContent="flex-end"
            alignItems="center"
          >
            <Svg
              source={WAIT_AS_MARK[look.wait]}
              alt={words.waitAlt}
              width={MARK_WIDTH}
              height={MARK_HEIGHT}
            />
          </Box>
        )}
      </Box>
    )
  } else {
    // The button is the arrow alone. It is given no `label` beside the arrow:
    // the desktop draws a label in place of the children, so naming the
    // button put the words in the ring. The press is not handed back to the
    // surface to wait on (see WAIT_IN_RING's note).
    const arrow = (
      <Button
        key={name}
        plain
        dimColor
        onPress={() => {
          void press()
        }}
      >
        <Text size="footnote">{ICON}</Text>
      </Button>
    )

    if (Svg === undefined) {
      // A border three rows tall; no words are shown beneath it.
      button = (
        <Box borderStyle="round" borderColor="subtle" paddingX={1}>
          {isWaiting ? <Text dimColor>{WAIT_TEXT}</Text> : arrow}
        </Box>
      )
    } else {
      const waiting = look.wait === 'arc' ? undefined : WAIT_IN_RING[look.wait]

      // Under the pointer the words show beneath the ring. Room for them is
      // kept there at all times, an empty drawing of their size, and they
      // are laid over it, so showing them moves nothing and nothing cuts
      // them off. (Laid over what is below the row instead, taking no room,
      // they did not show at all.)
      //
      // Only the pointer on the ring's own strip shows them. The keyed Box
      // is as tall as the ring and as wide as the words, the ring in its
      // middle, and the room beneath it is no part of it; the words belong
      // to that Box and are hung from it: a Box laid over it holds an empty
      // drawing as tall as the ring, and the words under that, so they come
      // out beneath the ring, in its middle, on one row. The keyed Box is as
      // wide as the words because the desktop cuts what is laid over a Box
      // at that Box's sides: over a Box only the ring's width, the words
      // lost both ends. (A hover `scope` naming the ring and words placed
      // elsewhere as one group shows nothing on the desktop: neither the
      // words nor the ring's stronger drawing answered the pointer.) What
      // is in the ring is laid on last, so it stays on top and takes the
      // press.
      button = (
        <Box flexDirection="column" alignItems="center" flexShrink={0}>
          <Box key={`${name}-box`} position="relative">
            <Svg
              source={hintDrop}
              alt={words.roomAlt}
              width={words.nameWidth}
              height={RING_SIZE}
            />
            <Box
              position="absolute"
              top={0}
              left={0}
              right={0}
              flexDirection="row"
              justifyContent="center"
            >
              <Svg
                source={RING_REST}
                alt={words.ringAlt}
                width={RING_SIZE}
                height={RING_SIZE}
              />
            </Box>
            {!isTight && (
              <Box
                position="absolute"
                top={0}
                left={0}
                right={0}
                flexDirection="row"
                justifyContent="center"
                display="none"
                hover={{ display: 'flex' }}
              >
                <Svg
                  source={RING_LIT}
                  alt={words.ringAlt}
                  width={RING_SIZE}
                  height={RING_SIZE}
                />
              </Box>
            )}
            {isWaiting && waiting === undefined && (
              <Box
                position="absolute"
                top={0}
                left={0}
                right={0}
                flexDirection="row"
                justifyContent="center"
              >
                <Svg
                  source={WAIT_ARC}
                  alt={words.waitAlt}
                  width={RING_SIZE}
                  height={RING_SIZE}
                />
              </Box>
            )}
            {!isTight && (
              <Box
                position="absolute"
                top={0}
                left={0}
                right={0}
                flexDirection="column"
                alignItems="center"
                display="none"
                hover={{ display: 'flex' }}
              >
                <Svg
                  source={hintDrop}
                  alt={words.roomAlt}
                  width={words.nameWidth}
                  height={RING_SIZE}
                />
                <Text size="footnote" dimColor>
                  {words.name}
                </Text>
              </Box>
            )}
            <Box
              position="absolute"
              top={0}
              left={0}
              right={0}
              bottom={0}
              flexDirection="row"
              justifyContent="center"
              alignItems="center"
            >
              {isWaiting && waiting !== undefined ? (
                <Svg
                  source={waiting.source}
                  alt={words.waitAlt}
                  width={waiting.width}
                  height={waiting.height}
                />
              ) : (
                arrow
              )}
            </Box>
          </Box>
          {!isTight && (
            <Svg
              source={hintRoom}
              alt={words.roomAlt}
              width={words.nameWidth}
              height={HINT_HEIGHT}
            />
          )}
        </Box>
      )
    }
  }

  // A row is left above the button, and a little room under it, so what
  // follows does not crowd it: a step, not a whole row, since the answer's
  // own row already ends in some room. Under a drawn ring that room is the
  // words' own. The drawn ring and what stands beside it are set against the
  // row's top, so the marks beside it cross its middle whatever is beneath.
  return (
    <Box
      marginTop={isTight ? 0 : 1}
      marginBottom={isTight || isDrawnRing ? 0 : 'xs'}
      flexDirection="row"
      justifyContent={
        look.align === 'left'
          ? 'flex-start'
          : look.align === 'right'
            ? 'flex-end'
            : 'center'
      }
      alignItems={isDrawnRing ? 'flex-start' : 'center'}
      gap="sm"
      overflow={look.sides === 'none' ? 'visible' : 'hidden'}
    >
      {side('left')}
      {button}
      {side('right')}
    </Box>
  )
}

// Runs the script that moves the desktop window's conversation to a question:
// the one asked right before the answer opening with `answer`, else the one
// opening with `question`, else the last on screen. Where no question was
// asked before that answer (a conversation holding only answers handed to it,
// as a subagent's does), it moves to where the answer itself starts. Resolves
// to nothing once the view moved, or to why not, as the script or the system
// said it.
async function jump(
  $: EngineInterface,
  answer: string,
  question: string,
): Promise<string | undefined> {
  try {
    // A parameter with nothing to say is left out: PowerShell refuses an
    // empty value, and a lone '-' as one.
    const ran = await $.process.run(
      [
        POWERSHELL,
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        `${$.plugin.root}/scripts/jump.ps1`,
        ...(answer === '' ? [] : ['-Answer', answer]),
        ...(question === '' ? [] : ['-Head', question]),
      ],
      { timeoutMs: 20_000 },
    )

    if (ran.exitCode === 0) {
      return undefined
    }

    return ran.stdout.trim() || ran.stderr.trim() || `exit ${ran.exitCode}`
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

// Keeps a value in the plugin's own store, for the sessions to come: the look
// chosen, or the language. Resolves to nothing once kept, or to why not.
async function keep(
  $: EngineInterface,
  key: string,
  value: string,
): Promise<string | undefined> {
  try {
    await $.store.set(key, value)

    return undefined
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

export const register: Register = (on, options) => {
  // The look in use: the one the store keeps, read as the session starts;
  // until then, and where none is kept, the one the option names.
  let look = lookOf(options[STYLE_FIELD]) ?? DEFAULT_LOOK
  // The language in use, found the same way: the store's, else the option's,
  // else the machine's.
  let lang = langOf(options[LANG_FIELD]) ?? machineLang()
  // The opening of the prompt the person sent last; '' until one is sent.
  let latestQuestion = ''
  // The answers, by id, whose button was pressed and whose jump has not yet
  // ended.
  const jumping = new Set<string>()
  // Whether the look is being chosen, in the band above the prompt; and
  // whether the sample button there is being tried.
  let isChoosing = false
  let isTrying = false

  on('session.start', async ($, e, next) => {
    // What the store keeps is read first, so the commands are named in the
    // language the person picked.
    const keptLook = lookOf(await $.store.get(LOOK_KEY))
    const keptLang = langOf(await $.store.get(LANG_KEY))

    look = keptLook ?? look
    lang = keptLang ?? lang

    if (keptLook !== undefined || keptLang !== undefined) {
      $.ui.invalidate('ui.render')
    }

    await $.command.register({
      name: COMMAND,
      description: TEXT[lang].topCommand,
    })
    await $.command.register({
      name: STYLE_COMMAND,
      description: TEXT[lang].styleCommand,
      argumentHint: `[${PRESET_IDS.join('|')}]`,
    })

    return next(e)
    // Whatever goes wrong here, the session starts as it would have.
  }).catch(($, e, next) => next(e))

  on('prompt.submit', ($, e, next) => {
    const letters = lettersOf(e.text)
    const isQuestion =
      e.command === undefined &&
      e.isMeta !== true &&
      PERSON.has(e.origin.kind) &&
      letters !== ''

    if (isQuestion) {
      latestQuestion = letters
    }

    return next(e)
    // Whatever goes wrong here, the prompt is sent as it was.
  }).catch(($, e, next) => next(e))

  on('command.run', { command: COMMAND }, async $ => {
    const why = await jump($, '', latestQuestion)

    return why === undefined
      ? {}
      : { text: TEXT[lang].jumpFailed(why), isTextDisplayOnly: true as const }
  }).catch(() => ({
    text: TEXT[lang].jumpBroken,
    isTextDisplayOnly: true as const,
  }))

  // With nothing after it, opens the band the look is chosen in, or closes
  // it when open; with a look's name or its four words, takes that look.
  on('command.run', { command: STYLE_COMMAND }, async ($, e) => {
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })
    // A caller other than the prompt may leave the arguments out altogether.
    const typed = String(e.args ?? '').trim()
    const words = TEXT[lang]

    if (typed === '') {
      isChoosing = !isChoosing
      $.ui.invalidate('ui.render')

      return say(
        (isChoosing ? words.opened : words.closed) +
          words.current(words.describe(look)),
      )
    }

    const wanted = lookOf(typed)

    if (wanted === undefined) {
      return say(words.noSuch(typed, words.presetList))
    }

    // Drawn with at once, then kept.
    look = wanted
    $.ui.invalidate('ui.render')

    const problem = await keep($, LOOK_KEY, specOf(wanted))

    return say(
      problem === undefined
        ? words.switched(words.describe(wanted))
        : words.notKept(problem),
    )
  }).catch(() => ({
    text: TEXT[lang].styleFailed,
    isTextDisplayOnly: true as const,
  }))

  // The button stands on a row of its own under each long answer: in view
  // when the reader has reached the answer's end, out of view near its start.
  // The answer itself is the engine's to draw, untouched.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const isLong =
      e.props.isSummary !== true && rowsOf(e.props.text) >= LONG_ROWS

    if (!isLong) {
      return next(e)
    }

    const { Box } = $.ui.resolve(e)
    const id = e.requestId
    const answer = lettersOf(e.props.text)
    // One jump at a time for an answer. The ring draws its own waiting, so
    // it is drawn again when the jump starts and when it ends.
    const press = async () => {
      if (jumping.has(id)) {
        return
      }

      jumping.add(id)
      $.ui.invalidate('ui.render')

      try {
        const why = await jump($, answer, '')

        if (why !== undefined) {
          $.ui.toast(TEXT[lang].jumpFailed(why))
        }
      } finally {
        jumping.delete(id)
        $.ui.invalidate('ui.render')
      }
    }

    return (
      <Box flexDirection="column">
        {await next(e)}
        {drawRow($, e, {
          look,
          lang,
          name: 'to-question',
          isWaiting: jumping.has(id),
          press,
        })}
      </Box>
    )
  })

  // The look is chosen in the band above the prompt, while it is open: a
  // sample of the row as it now is, whose button waits a moment when pressed
  // and goes nowhere; then a row for each of the four choices, its name and a
  // button for each thing it can be, the one in use marked; the looks kept by
  // name; the two languages; and a button that closes it. Closed, the band is
  // left as it would have been; a survey has the band to itself.
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (!isChoosing || e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)
    const words = TEXT[lang]
    // Takes a look: drawn with at once, here and under every answer, then
    // kept.
    const take = (wanted: Look) => async () => {
      look = wanted
      $.ui.invalidate('ui.render')

      const problem = await keep($, LOOK_KEY, specOf(wanted))

      if (problem !== undefined) {
        $.ui.toast(TEXT[lang].notKept(problem))
      }
    }
    // Takes a language, the same way.
    const speak = (wanted: Lang) => async () => {
      lang = wanted
      $.ui.invalidate('ui.render')
      await keep($, LANG_KEY, wanted)
    }
    const tryIt = async () => {
      if (isTrying) {
        return
      }

      isTrying = true
      $.ui.invalidate('ui.render')

      try {
        await $.clock.sleep(1600)
      } finally {
        isTrying = false
        $.ui.invalidate('ui.render')
      }
    }
    const close = () => {
      isChoosing = false
      $.ui.invalidate('ui.render')
    }
    // One group: what it chooses, then its buttons, and any words after them.
    const group = (
      title: string,
      buttons: readonly RenderElement[],
      after?: string,
    ) => (
      <Box flexDirection="row" alignItems="center" gap="sm">
        {title !== '' && (
          <Text size="footnote" dimColor>
            {title}
          </Text>
        )}
        {buttons}
        {after !== undefined && (
          <Text size="footnote" dimColor>
            {after}
          </Text>
        )}
      </Box>
    )
    // One choice: a button for each thing it can be.
    const choice = <T extends string>(
      id: string,
      title: string,
      all: readonly T[],
      names: Record<T, string>,
      now: T,
      withIt: (one: T) => Look,
      after?: string,
    ) =>
      group(
        title,
        all.map(one => (
          <Button
            key={`${id}-${one}`}
            variant={one === now ? 'primary' : 'secondary'}
            onPress={take(withIt(one))}
          >
            {names[one]}
          </Button>
        )),
        after,
      )
    // A look kept by name names no waiting of its own: taking one keeps the
    // waiting chosen, and one is marked as in use whatever the waiting is.
    const named = (id: Preset): Look => ({ ...PRESETS[id], wait: look.wait })
    const spec = specOf(look)

    // The band is given little height (some 260 pixels on the desktop, past
    // which it scrolls and what is below is out of sight), so the whole is
    // kept to five rows: a heading that also holds the looks kept by name,
    // the languages and the button that closes; the sample, in a frame of its
    // own, with no room above or below it; and three rows of choices, the two
    // shortest choices sharing one. Groups that share a row wrap where the
    // band is narrow.
    return (
      <Box flexDirection="column" gap="sm">
        <Box flexDirection="row" alignItems="center" gap="md">
          <Text weight="medium">{words.title}</Text>
          <Box flexDirection="row" flexWrap="wrap" flexShrink={1}>
            {group(
              words.presetsTitle,
              PRESET_IDS.map(id => (
                <Button
                  key={`preset-${id}`}
                  variant={
                    specOf(named(id)) === spec ? 'primary' : 'secondary'
                  }
                  onPress={take(named(id))}
                >
                  {words.presets[id]}
                </Button>
              )),
            )}
          </Box>
          <Box flexGrow={1} />
          {group(
            '',
            LANGS.map(one => (
              <Button
                key={`lang-${one}`}
                variant={one === lang ? 'primary' : 'secondary'}
                onPress={speak(one)}
              >
                {LANG_NAMES[one]}
              </Button>
            )),
          )}
          <Button key="close" role="dismiss" onPress={close}>
            {words.done}
          </Button>
        </Box>
        <Box
          flexDirection="column"
          borderStyle="round"
          borderColor="subtle"
          paddingX="md"
        >
          {drawRow($, e, {
            look,
            lang,
            name: 'sample',
            isWaiting: isTrying,
            press: tryIt,
            isTight: true,
          })}
        </Box>
        <Box flexDirection="row" flexWrap="wrap" columnGap="lg" rowGap="sm">
          {choice('form', words.formTitle, FORMS, words.forms, look.form, form => ({
            ...look,
            form,
          }))}
          {choice(
            'align',
            words.alignTitle,
            ALIGNS,
            words.aligns,
            look.align,
            align => ({ ...look, align }),
          )}
        </Box>
        {choice('sides', words.sidesTitle, SIDES, words.sides, look.sides, sides => ({
          ...look,
          sides,
        }))}
        {choice(
          'wait',
          words.waitTitle,
          WAITS,
          words.waits,
          look.wait,
          wait => ({ ...look, wait }),
          words.tryIt,
        )}
      </Box>
    )
  })
}
