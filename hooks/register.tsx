import type { EngineInterface, Register, RenderElement } from 'claude-code'

const COMMAND = 'top'
const STYLE_COMMAND = 'top-style'
// The pane the look is chosen in. (For a while it was chosen in the band above
// the prompt instead: the band is short and one row wide, so the choices had
// to be squeezed into five rows, and in English the first of them ran past the
// band's right edge.)
const PANE = 'top-style'
// What `/top` is given to say how the last jump went, and the name the store
// keeps that under, so it can be read after the session too.
const WHY = 'why'
const TRACE_KEY = 'last-jump'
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
// A button's number as its label carries it, for the script to find the
// pressed button by: a word joiner, then twelve zero-width spaces and
// non-joiners, one for each bit, the highest first. They take no room and
// draw nothing. The number is written wherever the row keeps words or a
// drawing's name through a press: the button is drawn waiting at once, and a
// ring that waits holds no words, so its number is in its drawings' names
// too. (The script cannot go by the answer's text alone: a message
// handed over from another conversation is drawn as a card, and opens with
// other words than it was written with.)
const MARKS = 4095
const signOf = (mark: number) =>
  String.fromCharCode(
    0x2060,
    ...Array.from({ length: 12 }, (_, bit) =>
      (mark >> (11 - bit)) & 1 ? 0x200c : 0x200b,
    ),
  )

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

const PRESET_IDS = ['link', 'rule-fade', 'dots', 'three'] as const
type Preset = (typeof PRESET_IDS)[number]
const PRESETS: Record<Preset, Look> = {
  link: { form: 'text', sides: 'none', align: 'left', wait: 'hop' },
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
// Two sets of keys jump with no button pressed, each named by the way it
// goes: `up` to the nearest question above the view, `down` to the first one
// below. For each: the option that names its keys, where the store keeps the
// keys `/top-key` took for it (`off` for none), which then win over the
// option, and how the script is told its keys when started.
const WAYS = ['up', 'down'] as const
type Way = (typeof WAYS)[number]
const HOTKEY_FIELDS: Record<Way, string> = { up: 'hotkey', down: 'hotkeyDown' }
const HOTKEY_KEYS: Record<Way, string> = { up: 'hotkey', down: 'hotkey-down' }
const HOTKEY_FLAGS: Record<Way, string> = { up: '-Hotkey', down: '-HotkeyDown' }
// The command that shows or changes the keys, and what it is told for none.
const KEY_COMMAND = 'top-key'
const NO_KEYS = 'off'
// What the command takes for a way, the way's own name among them.
const WAY_WORDS = new Map<string, Way>([
  ['up', 'up'],
  ['上', 'up'],
  ['down', 'down'],
  ['下', 'down'],
])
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
  // The pane.
  paneTitle: string
  sampleTitle: string
  formTitle: string
  sidesTitle: string
  alignTitle: string
  waitTitle: string
  presetsTitle: string
  langTitle: string
  now: (look: string) => string
  // The commands.
  topCommand: string
  styleCommand: string
  opened: string
  unplaced: string
  current: (look: string) => string
  noSuch: (typed: string, presets: string) => string
  switched: (look: string) => string
  notKept: (why: string) => string
  styleFailed: string
  jumpFailed: (why: string) => string
  jumpBroken: string
  // The keys, as `/top-key` speaks of them.
  keyCommand: string
  ways: Record<Way, string>
  keysLine: (way: string, keys: string, state: string) => string
  keysLineNone: (way: string) => string
  keysHelp: string
  keysReady: string
  keysBusy: string
  keysWaiting: string
  keysUnread: (why: string) => string
  keysSet: (way: string, keys: string) => string
  keysSetBusy: (way: string, keys: string) => string
  keysOff: (way: string) => string
  keysBad: (typed: string) => string
  keysWhich: string
  keysSame: (keys: string) => string
  keysNotKept: (why: string) => string
  keysFailed: string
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
    'rule-fade': '渐隐分割线',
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
    paneTitle: '回到开头 · 样式',
    sampleTitle: '预览（点一下按钮可以看加载时的样子）',
    formTitle: '按钮形态',
    sidesTitle: '两侧装饰',
    alignTitle: '对齐位置',
    waitTitle: '加载动画',
    presetsTitle: '预设搭配',
    langTitle: '语言',
    now: look => `当前：${look}`,
    topCommand: '跳到最近一条提问',
    styleCommand: '打开「回到开头」按钮的样式面板',
    opened: '已打开样式面板。',
    unplaced: '样式面板现在没法显示。',
    current: look => `当前样式：${look}。`,
    noSuch: (typed, presets) => `没有叫「${typed}」的样式。预设：${presets}。`,
    switched: look => `按钮样式已切换为：${look}。`,
    notKept: why => `样式已切换，但没能保存：${why}`,
    styleFailed: '没能切换按钮样式：插件出错了。',
    jumpFailed: why => `没能跳到提问处：${why}`,
    jumpBroken: '没能跳到提问处：插件出错了。',
    keyCommand: '查看或更改跳到上一条、下一条提问的快捷键',
    ways: { up: '向上', down: '向下' },
    keysLine: (way, keys, state) => `${way}：${keys}（${state}）`,
    keysLineNone: way => `${way}：没有设快捷键`,
    keysHelp:
      '向上是跳到上一条提问，向下是跳到下一条。更换：/top-key up ctrl+alt+home 或 /top-key down ctrl+alt+end；关闭：/top-key up off。',
    keysReady: '已就绪',
    keysBusy: '这组键正被别的程序占着',
    keysWaiting: '后台脚本启动后生效',
    keysUnread: why => `没能用上：${why}`,
    keysSet: (way, keys) => `${way}的快捷键已改为 ${keys}。`,
    keysSetBusy: (way, keys) =>
      `${way}的快捷键已改为 ${keys}，但这组键正被别的程序占着，按了不会有反应。换一组，或者关掉占用它的程序。`,
    keysOff: way => `${way}的快捷键已关闭。`,
    keysBad: typed =>
      `「${typed}」不是能用的快捷键。写法是一个键加上 ctrl、alt、shift、win 中的至少一个，用 + 连接，例如 alt+1。`,
    keysWhich:
      '要说明改的是哪一组键：/top-key up alt+1 改向上的，/top-key down alt+2 改向下的。',
    keysSame: keys => `${keys} 已经是另一个方向的快捷键了，两个方向要用不同的键。`,
    keysNotKept: why => `快捷键已更改，但没能保存：${why}`,
    keysFailed: '没能更改快捷键：插件出错了。',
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
    paneTitle: 'Back to top · Style',
    sampleTitle: 'Sample (click the button to see it loading)',
    formTitle: 'Button',
    sidesTitle: 'Beside it',
    alignTitle: 'Position',
    waitTitle: 'While loading',
    presetsTitle: 'Presets',
    langTitle: 'Language',
    now: look => `Now: ${look}`,
    topCommand: 'Jump to your latest question',
    styleCommand: 'Open the style panel for the "Back to top" button',
    opened: 'Style panel opened. ',
    unplaced: 'The style panel cannot be shown right now. ',
    current: look => `Current style: ${look}.`,
    noSuch: (typed, presets) =>
      `No style is named "${typed}". Presets: ${presets}.`,
    switched: look => `Button style set to: ${look}.`,
    notKept: why => `The style was changed, but could not be saved: ${why}`,
    styleFailed: 'The button style could not be changed: the plugin failed.',
    jumpFailed: why => `Could not jump to the question: ${why}`,
    jumpBroken: 'Could not jump to the question: the plugin failed.',
    keyCommand: 'Show or change the shortcuts that jump to the question above or below',
    ways: { up: 'Up', down: 'Down' },
    keysLine: (way, keys, state) => `${way}: ${keys} (${state})`,
    keysLineNone: way => `${way}: no shortcut`,
    keysHelp:
      'Up goes to the question above, down to the one below. Other keys: /top-key up ctrl+alt+home or /top-key down ctrl+alt+end. None: /top-key up off.',
    keysReady: 'ready',
    keysBusy: 'another program holds these keys',
    keysWaiting: 'takes effect once the background script starts',
    keysUnread: why => `could not be used: ${why}`,
    keysSet: (way, keys) => `${way} shortcut set to ${keys}.`,
    keysSetBusy: (way, keys) =>
      `${way} shortcut set to ${keys}, but another program holds those keys, so pressing them does nothing. Pick other keys, or close the program that holds them.`,
    keysOff: way => `${way} shortcut turned off.`,
    keysBad: typed =>
      `"${typed}" is not a shortcut that can be used. Write one key and at least one of ctrl, alt, shift and win, joined by +, such as alt+1.`,
    keysWhich:
      'Say which shortcut to change: /top-key up alt+1 for the one going up, /top-key down alt+2 for the one going down.',
    keysSame: keys =>
      `${keys} is already the shortcut for the other way. The two need different keys.`,
    keysNotKept: why => `The shortcut was changed, but could not be saved: ${why}`,
    keysFailed: 'The shortcut could not be changed: the plugin failed.',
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
  // The button's number, as its label carries it; '' for none.
  sign?: string
}
type Where = Parameters<EngineInterface['ui']['resolve']>[0]

// Draws the button's row: the button, and what stands beside it.
function drawRow($: EngineInterface, e: Where, row: Row) {
  const { look, lang, name, isWaiting, press, isTight = false, sign = '' } =
    row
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
                {`${words.name}${GAP}${sign}`}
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
              {`${words.name}${GAP}${ICON}${sign}`}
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
              alt={`${words.waitAlt}${sign}`}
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
        <Text size="footnote">{`${ICON}${sign}`}</Text>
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
                alt={`${words.ringAlt}${sign}`}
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
                  alt={`${words.waitAlt}${sign}`}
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
                  alt={`${words.waitAlt}${sign}`}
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

// The script that stays: one PowerShell kept running for the session, which
// has paid for its start and for the accessibility API's (about a second,
// most of what a jump by a fresh script costs) before any jump is asked for.
type Helper = {
  // The keys that make it jump with no button pressed, for each way; '' for
  // none. With keys to hold it does not leave for being idle.
  hotkeys: Record<Way, string>
  // What it last said of each way's keys, for `/top why` and `/top-key`; what
  // is told the next thing it says of them, once; and what is told each jump
  // keys asked for, with the way it went and how.
  keys: Partial<Record<Way, string>>
  onKeys: Partial<Record<Way, (said: string) => void>>
  onHot?: (way: Way, said: string) => void
  // The folder it reads requests from; none until it is ready, and once it
  // has left (it leaves when nothing was asked of it for a while).
  folder?: string
  // Whether one is wanted while none runs, and what wakes its keeper.
  isWanted: boolean
  wake?: () => void
  // The requests sent so far, and those not yet answered, by id.
  count: number
  waiting: Map<string, (said: string) => void>
}

// How long the helper may take over a jump before the fresh script is run in
// its place, and how what a request reads opens when the helper did not
// answer it, with why after.
const ASK_TIMEOUT = 5000
const UNANSWERED = 'unanswered'
// How many times in a row the helper may fail to stay before it is given up
// for the session, and how soon an end counts as failing.
const HELPER_TRIES = 3
const HELPER_STAYED = 10_000

// The command that runs the script, less what one run is told.
const scriptOf = (root: string) => [
  POWERSHELL,
  '-NoProfile',
  '-NonInteractive',
  '-ExecutionPolicy',
  'Bypass',
  '-File',
  `${root}/scripts/jump.ps1`,
]

// Says a helper is wanted: its keeper starts one if none runs.
const want = (helper: Helper) => {
  helper.isWanted = true
  helper.wake?.()
}

// The keys the option names, as the script is told them: lower case, no
// spaces. '' where the option is left empty, says `off` or `none`, or holds
// anything but key names joined by "+"; whether the names are keys is the
// script's to say.
const hotkeyOf = (value: unknown) => {
  const keys = typeof value === 'string' ? value.toLowerCase().replace(/\s/g, '') : ''

  return keys === 'off' || keys === 'none' || !/^[a-z0-9]+(\+[a-z0-9]+)+$/.test(keys)
    ? ''
    : keys
}

// Whether keys, tidied as above, are keys the script can hold: one key it
// knows by name and at least one of the keys held with it. `/top-key` goes by
// this, so that it can refuse at once what the script would refuse later.
const HELD_WITH = new Set(['ctrl', 'control', 'alt', 'shift', 'win'])
const KEY_NAME =
  /^(?:[a-z0-9]|f(?:[1-9]|1[0-2])|home|end|pageup|pagedown|up|down|left|right|space|insert|delete)$/
const isHotkey = (keys: string) => {
  const words = keys.split('+')
  const named = words.filter(word => !HELD_WITH.has(word))

  return (
    words.length > named.length &&
    named.length === 1 &&
    KEY_NAME.test(named[0] ?? '')
  )
}

// Tells a helper that is ready the keys to hold for a way from now on, by a
// file in its folder. Resolves to whether it was told.
async function tell(
  $: EngineInterface,
  helper: Helper,
  way: Way,
): Promise<boolean> {
  if (helper.folder === undefined) {
    return false
  }

  try {
    await $.fs.write(
      `${helper.folder}\\keys-${way}.txt`,
      `${helper.hotkeys[way]}\nend\n`,
    )

    return true
  } catch {
    return false
  }
}

// How long `/top-key` waits for the helper to say what became of the keys.
const KEYS_TIMEOUT = 4000

// A line's first word as a way, and what follows it; nothing where the word
// names no way.
const waySaid = (line: string): [Way, string] | undefined => {
  const [word = '', ...said] = line.split(' ')
  const way = WAYS.find(one => one === word)

  return way === undefined ? undefined : [way, said.join(' ')]
}

// Runs the helper until it ends, reading what it says: "ready <folder>" once
// it can be asked, then "done <id> <how it went>" for each jump; and, of the
// keys it was told for a way, "hotkey <way> on <keys>", "hotkey <way> off
// <why>", "hotkey <way> busy <keys>" (another program holds them) or "hotkey
// <way> none", then "hot <way> <how it went>" for each jump they asked for.
// Last, "changed" when it leaves because its file was written anew.
async function serve($: EngineInterface, helper: Helper): Promise<void> {
  try {
    // The keys it starts with. Should others be named before it is ready,
    // it is told those as soon as it is.
    const startedWith = { ...helper.hotkeys }
    const child = $.process.spawn({
      argv: [
        ...scriptOf($.plugin.root),
        '-Serve',
        ...WAYS.flatMap(way =>
          startedWith[way] === '' ? [] : [HOTKEY_FLAGS[way], startedWith[way]],
        ),
      ],
    })
    let rest = ''

    for await (const { stream, text } of child) {
      if (stream !== 'stdout') {
        continue
      }

      const lines = (rest + text).split('\n')

      rest = lines.pop() ?? ''

      for (const raw of lines) {
        const line = raw.trim()

        if (line.startsWith('ready ')) {
          helper.folder = line.slice('ready '.length)

          for (const way of WAYS) {
            if (helper.hotkeys[way] !== startedWith[way]) {
              void tell($, helper, way)
            }
          }
        } else if (line.startsWith('done ')) {
          const [, id = '', ...said] = line.split(' ')

          helper.waiting.get(id)?.(said.join(' '))
        } else if (line.startsWith('hotkey ')) {
          const told = waySaid(line.slice('hotkey '.length))

          if (told !== undefined) {
            const [way, said] = told
            const heard = helper.onKeys[way]

            helper.keys[way] = said
            helper.onKeys[way] = undefined
            heard?.(said)
          }
        } else if (line.startsWith('hot ')) {
          const told = waySaid(line.slice('hot '.length))

          if (told !== undefined) {
            helper.onHot?.(...told)
          }
        } else if (line === 'changed') {
          // Its file was written anew and it is leaving: another is wanted
          // at once, which reads the file as it now is.
          helper.isWanted = true
        }
      }
    }
  } catch {
    // It could not start, or ended badly: the fresh script serves meanwhile.
  } finally {
    helper.folder = undefined
    helper.keys = {}

    for (const answer of helper.waiting.values()) {
      answer(`${UNANSWERED}: the helper left`)
    }
  }
}

// Keeps a helper for as long as the session lasts: starts one when one is
// wanted, and again when it has left and is wanted anew. Started from
// `session.start`, whose children live as long as the module.
async function tend($: EngineInterface, helper: Helper): Promise<void> {
  let failures = 0

  while (failures < HELPER_TRIES) {
    if (!helper.isWanted) {
      await new Promise<void>(resolve => {
        helper.wake = resolve
      })
    }

    helper.isWanted = false
    helper.wake = undefined

    const began = Date.now()

    await serve($, helper)
    failures = Date.now() - began < HELPER_STAYED ? failures + 1 : 0
  }
}

// Asks the helper for a jump, by a file in its folder. Resolves to what it
// said: "ok", why not, or UNANSWERED and why when it did not say.
async function ask(
  $: EngineInterface,
  helper: Helper,
  answer: string,
  question: string,
  mark: number,
): Promise<string> {
  const id = String(++helper.count)

  try {
    const answered = new Promise<string>(resolve => {
      helper.waiting.set(id, resolve)
    })

    await $.fs.write(
      `${helper.folder}\\ask-${id}.txt`,
      `${answer}\n${question}\n${mark}\nend\n`,
    )

    return await Promise.race([
      answered,
      $.clock.sleep(ASK_TIMEOUT).then(() => `${UNANSWERED}: no word in time`),
    ])
  } catch (error) {
    return `${UNANSWERED}: ${error instanceof Error ? error.message : String(error)}`
  } finally {
    helper.waiting.delete(id)
  }
}

// How a jump went: `why` when the view did not move, and `how` it was tried,
// for `/top why`.
type Jumped = { why?: string; how: string }

// Moves the desktop window's conversation to a question: the one asked right
// before the answer opening with `answer`, else the one opening with
// `question`, else the last on screen. Where no question was asked before
// that answer (a conversation holding only answers handed to it, as a
// subagent's does), it moves to where the answer itself starts. `mark` is
// the pressed button's number, 0 for none: the answer is found by its button
// first, and by its opening where the button is not found.
//
// The helper is asked where one is ready, which takes a fraction of a second;
// else a fresh script is run, which takes a second and more. `why` is as the
// script or the system said it.
//
// (The app's own `$.ui.scroll` was tried for this: the desktop app refuses to
// move its conversation for a plugin, "transcript not scrollable here". And a
// hook on the drawing of the questions' rows, even one passing each on
// untouched, makes the desktop app draw them another way, which the script
// no longer knows a question by.)
async function jump(
  $: EngineInterface,
  helper: Helper,
  answer: string,
  question: string,
  mark: number,
): Promise<Jumped> {
  const began = Date.now()
  const took = () => `${Date.now() - began}ms`
  let how = 'no helper'

  if (helper.folder !== undefined) {
    const said = await ask($, helper, answer, question, mark)

    if (!said.startsWith(UNANSWERED)) {
      return {
        why: said === 'ok' ? undefined : said,
        how: `helper ${took()}: ${said}`,
      }
    }

    how = `helper ${said} after ${took()}`
  }

  try {
    // A parameter with nothing to say is left out: PowerShell refuses an
    // empty value, and a lone '-' as one.
    const ran = await $.process.run(
      [
        ...scriptOf($.plugin.root),
        ...(answer === '' ? [] : ['-Answer', answer]),
        ...(question === '' ? [] : ['-Head', question]),
        ...(mark === 0 ? [] : ['-Mark', String(mark)]),
      ],
      { timeoutMs: 20_000 },
    )
    const why =
      ran.exitCode === 0
        ? undefined
        : ran.stdout.trim() || ran.stderr.trim() || `exit ${ran.exitCode}`

    return { why, how: `${how}; script ${took()}: ${why ?? 'ok'}` }
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error)

    return { why, how: `${how}; script ${took()} threw: ${why}` }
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
  // How the last jump went, for `/top why`.
  let trace = 'no jump yet'
  // The script that stays, once one is wanted. A jump its keys asked for is
  // remembered as any other is, for `/top why`.
  const helper: Helper = {
    hotkeys: {
      up: hotkeyOf(options[HOTKEY_FIELDS.up]),
      down: hotkeyOf(options[HOTKEY_FIELDS.down]),
    },
    keys: {},
    onKeys: {},
    isWanted: false,
    count: 0,
    waiting: new Map(),
    onHot: (way, said) => {
      trace = `hotkey ${way}: ${said}`
    },
  }
  // Whether there are keys to hold at all.
  const hasKeys = () => WAYS.some(way => helper.hotkeys[way] !== '')
  // The answers, by id, whose button was pressed and whose jump has not yet
  // ended.
  const jumping = new Set<string>()
  // The number each answer's button carries on the desktop, by the answer's
  // id, given out as the buttons are first drawn.
  const marks = new Map<string, number>()
  // Whether the pane's sample button is being tried.
  let isTrying = false

  on('session.start', async ($, e, next) => {
    // What the store keeps is read first, so the commands are named in the
    // language the person picked.
    const keptLook = lookOf(await $.store.get(LOOK_KEY))
    const keptLang = langOf(await $.store.get(LANG_KEY))

    look = keptLook ?? look
    lang = keptLang ?? lang

    // The keys `/top-key` took for a way win over the option's: none, or keys
    // the script can hold. Anything else kept there leaves the option's.
    for (const way of WAYS) {
      const keptKeys = await $.store.get(HOTKEY_KEYS[way])

      if (keptKeys === NO_KEYS) {
        helper.hotkeys[way] = ''
      } else if (isHotkey(hotkeyOf(keptKeys))) {
        helper.hotkeys[way] = hotkeyOf(keptKeys)
      }
    }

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
    await $.command.register({
      name: KEY_COMMAND,
      description: TEXT[lang].keyCommand,
      argumentHint: `[${WAYS.join('|')}] [alt+1|${NO_KEYS}]`,
    })

    // The helper's keeper, for the session's life: it starts a helper once
    // one is wanted, which is when a button is first drawn. (Off Windows no
    // helper can start, and the keeper gives up after a few tries.)
    void tend($, helper)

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

  on('command.run', { command: COMMAND }, async ($, e) => {
    // `/top why` says how the last jump went, for when one goes wrong; and,
    // where keys are named, what the helper last said of them.
    if (String(e.args ?? '').trim() === WHY) {
      const keys = WAYS.filter(way => helper.hotkeys[way] !== '').map(
        way =>
          `\nhotkey ${way} ${helper.hotkeys[way]}: ${helper.keys[way] ?? 'no helper'}`,
      )

      return { text: trace + keys.join(''), isTextDisplayOnly: true as const }
    }

    want(helper)

    const { why, how } = await jump($, helper, '', latestQuestion, 0)

    trace = `/top: ${how}`
    await keep($, TRACE_KEY, trace)

    return why === undefined
      ? {}
      : { text: TEXT[lang].jumpFailed(why), isTextDisplayOnly: true as const }
  }).catch(() => ({
    text: TEXT[lang].jumpBroken,
    isTextDisplayOnly: true as const,
  }))

  // With nothing after it, opens the pane the look is chosen in; with a
  // look's name or its four words, takes that look.
  on('command.run', { command: STYLE_COMMAND }, async ($, e) => {
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })
    // A caller other than the prompt may leave the arguments out altogether.
    const typed = String(e.args ?? '').trim()
    const words = TEXT[lang]

    if (typed === '') {
      const opened = await $.ui.open({ id: PANE, title: words.paneTitle })

      return say(
        (opened.isPlaced ? words.opened : words.unplaced) +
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

  // With nothing after it, says each way's keys and how they stand; with a
  // way and keys after it, takes those for that way, and with `off` in their
  // place, none. The helper is told at once where one is ready, and what it
  // says of the keys is the answer; where none is, the keys are the ones the
  // next helper starts with.
  on('command.run', { command: KEY_COMMAND }, async ($, e) => {
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })
    const typed = String(e.args ?? '').trim()
    const words = TEXT[lang]
    // How keys stand, from what the helper last said of them.
    const stateOf = (said: string | undefined) =>
      said === undefined
        ? words.keysWaiting
        : said.startsWith('on')
          ? words.keysReady
          : said.startsWith('busy')
            ? words.keysBusy
            : words.keysUnread(said.replace(/^off\s*/, ''))
    // A line for each way, then how the command is used.
    const all = () =>
      [
        ...WAYS.map(way =>
          helper.hotkeys[way] === ''
            ? words.keysLineNone(words.ways[way])
            : words.keysLine(
                words.ways[way],
                helper.hotkeys[way],
                stateOf(helper.keys[way]),
              ),
        ),
        words.keysHelp,
      ].join('\n')
    const [first = '', ...others] = typed.split(/\s+/)
    const way = WAY_WORDS.get(first.toLowerCase())
    const named = others.join(' ')

    if (typed === '' || (way !== undefined && named === '')) {
      return say(all())
    }

    // Keys with no way before them: which set is meant is not guessed.
    if (way === undefined) {
      return say(words.keysWhich)
    }

    const isOff = [NO_KEYS, 'none'].includes(named.toLowerCase())
    const keys = isOff ? '' : hotkeyOf(named)

    if (!isOff && !isHotkey(keys)) {
      return say(words.keysBad(named))
    }

    // One set of keys cannot go both ways.
    if (!isOff && WAYS.some(other => other !== way && helper.hotkeys[other] === keys)) {
      return say(words.keysSame(keys))
    }

    helper.hotkeys[way] = keys

    // What the helper says of the new keys, where one is there to say it.
    const heard = new Promise<string>(resolve => {
      helper.onKeys[way] = resolve
    })
    const said = (await tell($, helper, way))
      ? await Promise.race([
          heard,
          $.clock.sleep(KEYS_TIMEOUT).then(() => undefined),
        ])
      : undefined

    helper.onKeys[way] = undefined

    // With keys to hold and no helper, one is wanted now.
    if (keys !== '' && helper.folder === undefined) {
      want(helper)
    }

    const problem = await keep($, HOTKEY_KEYS[way], isOff ? NO_KEYS : keys)
    const name = words.ways[way]

    if (problem !== undefined) {
      return say(words.keysNotKept(problem))
    }

    if (isOff) {
      return say(words.keysOff(name))
    }

    if (said?.startsWith('busy')) {
      return say(words.keysSetBusy(name, keys))
    }

    if (said?.startsWith('off')) {
      return say(words.keysLine(name, keys, stateOf(said)))
    }

    return say(words.keysSet(name, keys))
  }).catch(() => ({
    text: TEXT[lang].keysFailed,
    isTextDisplayOnly: true as const,
  }))

  // The button stands on a row of its own under each long answer: in view
  // when the reader has reached the answer's end, out of view near its start.
  // The answer itself is the engine's to draw, untouched.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    // With keys named, a helper is wanted as soon as the desktop app draws
    // any answer, long or not: the keys may be pressed where no button is.
    if (e.surface === 'desktop' && hasKeys()) {
      want(helper)
    }

    const isLong =
      e.props.isSummary !== true && rowsOf(e.props.text) >= LONG_ROWS

    if (!isLong) {
      return next(e)
    }

    const { Box } = $.ui.resolve(e)
    const id = e.requestId
    const answer = lettersOf(e.props.text)
    // The script finds the pressed button by its number on the desktop
    // alone: a terminal may draw the characters that carry it.
    let mark = 0

    // A button on the desktop app is about to be in view: a helper is
    // wanted, so that a press on it finds one ready.
    if (e.surface === 'desktop') {
      mark = marks.get(id) ?? (marks.size % MARKS) + 1
      marks.set(id, mark)
      want(helper)
    }

    // One jump at a time for an answer, and the button is drawn waiting
    // meanwhile: drawn again when the jump starts and when it ends. With a
    // helper ready that is a quarter of a second, which the person asked to
    // see all the same, as the sign that the press was taken.
    const press = async () => {
      if (jumping.has(id)) {
        return
      }

      jumping.add(id)
      $.ui.invalidate('ui.render')
      want(helper)

      try {
        const { why, how } = await jump($, helper, answer, '', mark)

        trace = `button #${mark}: ${how}`

        if (why !== undefined) {
          $.ui.toast(TEXT[lang].jumpFailed(why))
        }
      } finally {
        jumping.delete(id)
        $.ui.invalidate('ui.render')
      }

      await keep($, TRACE_KEY, trace)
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
          sign: mark === 0 ? '' : signOf(mark),
        })}
      </Box>
    )
  })

  // The pane the look is chosen in: a sample of the row as it now is, whose
  // button waits a moment when pressed and goes nowhere; then one group of
  // buttons for each of the four choices, the one in use marked; the looks
  // kept by name; the two languages; and the look in use, in words.
  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) => {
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
    // Takes a language, the same way; the pane's title follows it.
    const speak = (wanted: Lang) => async () => {
      lang = wanted
      $.ui.invalidate('ui.render')
      await keep($, LANG_KEY, wanted)
      await $.ui.open({ id: PANE, title: TEXT[wanted].paneTitle })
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
    // One group: what it chooses on a row of its own, then its buttons, which
    // wrap where the pane is narrow.
    const group = (title: string, buttons: readonly RenderElement[]) => (
      <Box flexDirection="column">
        <Text size="footnote" dimColor>
          {title}
        </Text>
        <Box flexDirection="row" flexWrap="wrap" gap="xs">
          {buttons}
        </Box>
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
      )
    // A look kept by name names no waiting of its own: taking one keeps the
    // waiting chosen, and one is marked as in use whatever the waiting is.
    const named = (id: Preset): Look => ({ ...PRESETS[id], wait: look.wait })
    const spec = specOf(look)

    return (
      <Box flexDirection="column" gap={1} paddingX={1}>
        <Box flexDirection="column">
          <Text size="footnote" dimColor>
            {words.sampleTitle}
          </Text>
          {drawRow($, e, {
            look,
            lang,
            name: 'sample',
            isWaiting: isTrying,
            press: tryIt,
          })}
        </Box>
        {choice('form', words.formTitle, FORMS, words.forms, look.form, form => ({
          ...look,
          form,
        }))}
        {choice('sides', words.sidesTitle, SIDES, words.sides, look.sides, sides => ({
          ...look,
          sides,
        }))}
        {choice(
          'align',
          words.alignTitle,
          ALIGNS,
          words.aligns,
          look.align,
          align => ({ ...look, align }),
        )}
        {choice('wait', words.waitTitle, WAITS, words.waits, look.wait, wait => ({
          ...look,
          wait,
        }))}
        {group(
          words.presetsTitle,
          PRESET_IDS.map(id => (
            <Button
              key={`preset-${id}`}
              variant={specOf(named(id)) === spec ? 'primary' : 'secondary'}
              onPress={take(named(id))}
            >
              {words.presets[id]}
            </Button>
          )),
        )}
        {group(
          words.langTitle,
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
        <Text size="footnote" dimColor>
          {words.now(words.describe(look))}
        </Text>
      </Box>
    )
  })
}
