import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

type Engine = Parameters<TestBody>[0]
type On = Parameters<TestBody>[1]

const ANSWER = {
  plugin: 'back-to-top',
  surface: 'desktop',
  component: 'AssistantMessage',
} as const

// The pane the look is chosen in.
const PANE = {
  plugin: 'back-to-top',
  surface: 'desktop',
  component: 'Pane',
  requestId: 'top-style',
  props: {
    title: '回到开头 · 样式',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

// A command as the person types it at the prompt.
const TYPED = {
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
} as const

const BODY = Array.from({ length: 30 }, (_, i) => `第 ${i + 1} 行文字`).join(
  '\n',
)

// The language is named for every test, so that none goes by the language of
// the machine it runs on: Chinese for most, English for those about English.
const ZH = { options: { language: 'zh' } } as const
const EN = { options: { language: 'en' } } as const

// The hook that stands for the script the jump runs: it records each run and
// answers that the view moved.
const jumps = (on: On) => {
  const ran: string[][] = []
  on('process.run', (_, e) => {
    ran.push([...e.argv])

    return {
      value: {
        exitCode: 0,
        stdout: 'ok',
        stderr: '',
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })

  return ran
}

test('a long answer gets the button on a row of its own, and a press runs the jump', ZH, async ($, on) => {
  const ran = jumps(on)
  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-long',
    props: { text: `${BODY}\n\n最后一段的最后一句。`, isFirstOfReply: true },
  })

  expect(await ui.find({ type: 'Button', key: 'to-question' })).toBeDefined()

  await ui.press({ key: 'to-question' })
  expect(ran.length).toBe(1)
  expect(ran[0]?.slice(-4)).toEqual([
    '-Answer',
    '第行文字第行文字第行文字第行文字第行文字',
    '-Mark',
    '1',
  ])
  await ui.unmount()
})

test('with no look chosen the button is a link: its words alone, nothing beside them', ZH, async $ => {
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({
      ...ANSWER,
      surface,
      requestId: `msg-link-${surface}`,
      props: { text: BODY, isFirstOfReply: true },
    })

    expect(await ui.find({ type: 'Button', key: 'to-question' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /回到开头\s+↑/ })).toBeDefined()
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /─{6,}/ })).toBeUndefined()
    await ui.unmount()
  }
})

// The looks kept by name, as the option names one to start from.
for (const style of ['rule-fade'] as const) {
  test(`the ${style} look draws the words with a rule beside them`, { options: { style, language: 'zh' } }, async $ => {
    for (const surface of ['desktop', 'terminal'] as const) {
      const ui = await $.ui.mount({
        ...ANSWER,
        surface,
        requestId: `msg-${style}-${surface}`,
        props: { text: BODY, isFirstOfReply: true },
      })

      expect(await ui.find({ type: 'Button', key: 'to-question' })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /回到开头\s+↑/ })).toBeDefined()

      // The rule is a drawing on the desktop and dashes on the terminal.
      if (surface === 'desktop') {
        expect(await ui.find({ type: 'Svg' })).toBeDefined()
      } else {
        expect(await ui.find({ type: 'Svg' })).toBeUndefined()
        expect(await ui.find({ type: 'Text', text: /─{6,}/ })).toBeDefined()
      }

      await ui.unmount()
    }
  })
}

for (const style of ['dots', 'three'] as const) {
  test(`the ${style} look draws the arrow alone in a ring, dots beside it, and a press on it runs the jump`, { options: { style, language: 'zh' } }, async ($, on) => {
    const ran = jumps(on)

    for (const surface of ['desktop', 'terminal'] as const) {
      const ui = await $.ui.mount({
        ...ANSWER,
        surface,
        requestId: `msg-${style}-${surface}`,
        props: { text: BODY, isFirstOfReply: true },
      })

      expect(await ui.find({ type: 'Button', key: 'to-question' })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /^↑/ })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /─{6,}/ })).toBeUndefined()

      // The dots are a drawing on the desktop and dot characters on the
      // terminal.
      if (surface === 'desktop') {
        expect(await ui.find({ type: 'Svg' })).toBeDefined()
      } else {
        expect(await ui.find({ type: 'Svg' })).toBeUndefined()
        expect(await ui.find({ type: 'Text', text: /· +· +·/ })).toBeDefined()
      }

      // The arrow lies over the ring, and a press on it still runs the jump.
      // Once the jump has ended the arrow is back, to be pressed again.
      await ui.press({ key: 'to-question' })
      expect(await ui.find({ type: 'Button', key: 'to-question' })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /^↑/ })).toBeDefined()
      await ui.unmount()
    }

    expect(ran.length).toBe(2)
  })
}

// The hooks that stand for the plugin's own store: what is kept, read and
// written in memory, and handed back so a test can read what was kept.
const store = (on: On, entries: Record<string, unknown> = {}) => {
  const held: Record<string, unknown> = { ...entries }
  on('store.get', (_, e) => ({ value: held[e.key] }))
  on('store.set', (_, e) => {
    held[e.key] = e.value

    return { value: undefined }
  })

  return held
}

// Starts the session as the engine does, so the plugin reads the look kept.
const start = async (
  $: Engine,
  on: On,
) => {
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
}

test('a look kept in the store, any mix of the four choices, is the one drawn', ZH, async ($, on) => {
  store(on, { look: 'ring:fade:right:arc' })
  await start($, on)

  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-kept',
    props: { text: BODY, isFirstOfReply: true },
  })

  // A ring, though no look kept by name is a ring with a rule beside it.
  expect(await ui.find({ type: 'Text', text: /^↑/ })).toBeDefined()
  expect(await ui.find({ type: 'Svg' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /回到开头\s+↑/ })).toBeUndefined()
  await ui.unmount()
})

test('a kept value that names no look leaves the look the option names', { options: { style: 'three', language: 'zh' } }, async ($, on) => {
  store(on, { look: 'ring:neon:left:hop' })
  await start($, on)

  const ui = await $.ui.mount({
    ...ANSWER,
    surface: 'terminal',
    requestId: 'msg-bad',
    props: { text: BODY, isFirstOfReply: true },
  })

  expect(await ui.find({ type: 'Text', text: /^·  ·  ·$/ })).toBeDefined()
  await ui.unmount()
})

// The hook that stands for the surface seating a pane: it records each open,
// with the title asked for, and answers that the pane was placed.
const panes = (on: On) => {
  const opened: { id: string; title?: string }[] = []
  on('ui.open', (_, e) => {
    opened.push({ id: e.id, title: e.title })

    return { value: { isPlaced: true } }
  })

  return opened
}

// The command with nothing after it, as the person types it.
const ask = ($: Engine) =>
  $.command.run({ ...TYPED, command: 'top-style', args: '' })

test('/top-style with nothing after it opens the pane and says the look in use', ZH, async ($, on) => {
  const opened = panes(on)
  const said = await ask($)

  expect(opened).toEqual([{ id: 'top-style', title: '回到开头 · 样式' }])
  expect(said.text).toContain('已打开样式面板')
  expect(said.text).toContain('当前样式：文字 · 两侧无 · 靠左')
})

test('the pane shows a sample and a button for each choice, and a press takes and keeps the look', ZH, async ($, on) => {
  const kept = store(on)
  const pane = await $.ui.mount(PANE)

  // The sample is the row as it now is: the link, its words and no ring.
  expect(await pane.find({ type: 'Button', key: 'sample' })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /回到开头\s+↑/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /^↑/ })).toBeUndefined()
  expect(await pane.find({ type: 'Text', text: /当前：文字 · 两侧无 · 靠左/ })).toBeDefined()

  await pane.press({ key: 'form-ring' })
  await pane.press({ key: 'sides-three' })
  await pane.press({ key: 'align-center' })
  await pane.press({ key: 'wait-arc' })

  // The sample is drawn again with the look taken: the ring.
  expect(kept.look).toBe('ring:three:center:arc')
  expect(await pane.find({ type: 'Text', text: /^↑/ })).toBeDefined()
  expect(
    await pane.find({
      type: 'Text',
      text: /当前：圆环 · 两侧三个圆点 · 居中 · 加载时圆环走弧/,
    }),
  ).toBeDefined()
  await pane.unmount()

  // The look taken in the pane is the one drawn under an answer.
  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-after-pane',
    props: { text: BODY, isFirstOfReply: true },
  })

  expect(await ui.find({ type: 'Text', text: /^↑/ })).toBeDefined()
  await ui.unmount()
})

test('a look kept by name is taken from the pane with the waiting already chosen', ZH, async ($, on) => {
  const kept = store(on, { look: 'text:none:left:rise' })
  await start($, on)

  const pane = await $.ui.mount(PANE)

  await pane.press({ key: 'preset-dots' })
  expect(kept.look).toBe('ring:trail:center:rise')
  await pane.unmount()
})

test('/top-style with a name takes that look and keeps it', ZH, async ($, on) => {
  const kept = store(on)

  const said = await $.command.run({
    ...TYPED,
    command: 'top-style',
    args: 'rule-fade',
  })

  expect(said.text).toContain('按钮样式已切换为：文字 · 两侧渐隐细线 · 居中')
  expect(kept.look).toBe('text:fade:center:hop')
})

test('/top-style refuses a name that is no look', ZH, async $ => {
  const said = await $.command.run({
    ...TYPED,
    command: 'top-style',
    args: 'neon',
  })

  expect(said.text).toContain('没有叫「neon」的样式')
})

test('in English the button, the commands and the pane all speak English', EN, async ($, on) => {
  const opened = panes(on)
  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-en',
    props: { text: BODY, isFirstOfReply: true },
  })

  expect(await ui.find({ type: 'Text', text: /Back to top\s+↑/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /回到开头/ })).toBeUndefined()
  await ui.unmount()

  const said = await ask($)

  expect(opened).toEqual([{ id: 'top-style', title: 'Back to top · Style' }])
  expect(said.text).toContain('Style panel opened.')
  expect(said.text).toContain(
    'Current style: Text · none beside it · left · hopping dots while loading.',
  )

  const pane = await $.ui.mount(PANE)

  expect(await pane.find({ type: 'Text', text: /^While loading$/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /加载动画/ })).toBeUndefined()
  await pane.unmount()

  const refused = await $.command.run({
    ...TYPED,
    command: 'top-style',
    args: 'neon',
  })

  expect(refused.text).toContain('No style is named "neon"')
})

test('the pane switches the language, at once and for the sessions to come', ZH, async ($, on) => {
  const kept = store(on)
  const opened = panes(on)
  const pane = await $.ui.mount(PANE)

  expect(await pane.find({ type: 'Text', text: /^加载动画$/ })).toBeDefined()

  await pane.press({ key: 'lang-en' })
  expect(kept.lang).toBe('en')
  expect(await pane.find({ type: 'Text', text: /^While loading$/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /Back to top\s+↑/ })).toBeDefined()
  // The pane is opened anew under its title in the language taken.
  expect(opened).toEqual([{ id: 'top-style', title: 'Back to top · Style' }])

  await pane.press({ key: 'lang-zh' })
  expect(kept.lang).toBe('zh')
  expect(await pane.find({ type: 'Text', text: /^加载动画$/ })).toBeDefined()
  await pane.unmount()
})

test('a language kept in the store wins over the one the option names', ZH, async ($, on) => {
  store(on, { lang: 'en' })
  await start($, on)

  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-kept-lang',
    props: { text: BODY, isFirstOfReply: true },
  })

  expect(await ui.find({ type: 'Text', text: /Back to top\s+↑/ })).toBeDefined()
  await ui.unmount()
})

test('in English the ring keeps room for its longer words beneath it', { options: { style: 'dots', language: 'en' } }, async $ => {
  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-en-ring',
    props: { text: BODY, isFirstOfReply: true },
  })

  expect(await ui.find({ type: 'Text', text: /^↑/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^Back to top$/ })).toBeDefined()
  await ui.unmount()
})

test('the answer itself goes to the engine whole, whatever it ends in', ZH, async ($, on) => {
  // The hook here stands for the engine: it draws what it was handed.
  on('ui.render', { component: 'AssistantMessage' }, ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>{`engine drew ${e.props.text.length}`}</Text>
  })

  const text = `${BODY}\n\n\`\`\`\ncode\n\`\`\``
  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-fence',
    props: { text, isFirstOfReply: true },
  })

  expect((await ui.find({ type: 'Text', text: /engine drew/ }))?.text).toBe(
    `engine drew ${text.length}`,
  )
  expect(await ui.find({ type: 'Button', key: 'to-question' })).toBeDefined()
  await ui.unmount()
})

test('a short answer gets none', ZH, async $ => {
  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-short',
    props: { text: '好的。', isFirstOfReply: true },
  })

  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('a summary of text between tool calls gets none', ZH, async $ => {
  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-summary',
    props: { text: BODY, isFirstOfReply: false, isSummary: true },
  })

  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

// What `/top why` says: how the last jump went on its first line, and under
// it, where keys are named, what the helper last said of them.
const whyAll = async ($: Engine) =>
  (await $.command.run({ ...TYPED, command: 'top', args: 'why' })).text ?? ''
// How the last jump went, alone.
const why = async ($: Engine) => (await whyAll($)).split('\n')[0] ?? ''

// A moment, for a helper just wanted to say it is ready.
declare const setTimeout: (run: () => void, after: number) => unknown
const moment = () => new Promise<void>(resolve => setTimeout(resolve, 20))

// The hooks that stand for the script that stays: started, it says it is
// ready and names its folder; each request written there is recorded, and
// answered with what `says` gives for it. Hands back the requests.
const helper = (on: On, says: (asked: string) => string = () => 'ok') => {
  const asked: { path: string; text: string }[] = []
  const said: string[] = ['ready C:/Temp/back-to-top-1']
  let wake: (() => void) | undefined

  on('process.spawn', async function* () {
    for (;;) {
      const line = said.shift()

      if (line === undefined) {
        await new Promise<void>(resolve => {
          wake = resolve
        })
      } else {
        yield { stream: 'stdout' as const, text: `${line}\r\n` }
      }
    }
  })
  // The wait a request gives the helper before giving up on it: never over
  // here, where the helper always answers.
  on('clock.sleep', () => new Promise<never>(() => {}))
  on('fs.write', (_, e) => {
    asked.push({ path: e.path, text: e.text })

    const id = /ask-(\d+)\.txt$/.exec(e.path)?.[1]

    said.push(`done ${id} ${says(e.text)}`)
    wake?.()

    return { value: undefined }
  })

  return asked
}

test('with the helper ready, a press asks it for the jump and starts no script', ZH, async ($, on) => {
  const ran = jumps(on)
  const kept = store(on)
  const asked = helper(on)

  await start($, on)

  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-helped',
    props: { text: BODY, isFirstOfReply: true },
  })

  // The helper was wanted when the button was drawn; a moment for it to say
  // it is ready.
  await moment()
  await ui.press({ key: 'to-question' })

  expect(asked.length).toBe(1)
  expect(asked[0]?.path).toMatch(/back-to-top-1.ask-1\.txt$/)
  expect(asked[0]?.text).toBe('第行文字第行文字第行文字第行文字第行文字\n\n1\nend\n')
  expect(ran.length).toBe(0)

  const said = await why($)
  expect(said).toMatch(/^button #1: helper \d+ms: ok$/)
  expect(kept['last-jump']).toBe(said)
  await ui.unmount()
})

test('what the helper says went wrong is the jump\'s outcome, and no script is tried after it', ZH, async ($, on) => {
  const ran = jumps(on)

  store(on)
  helper(on, () => 'no question, and no such answer, found in the Claude window')
  await start($, on)

  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-lost',
    props: { text: BODY, isFirstOfReply: true },
  })

  await moment()
  await ui.press({ key: 'to-question' })
  expect(await why($)).toMatch(/^button #1: helper \d+ms: no question, and no such answer/)
  expect(ran.length).toBe(0)
  await ui.unmount()
})

test('/top asks the helper too, for the last question', ZH, async ($, on) => {
  const ran = jumps(on)

  store(on)

  const asked = helper(on)

  await start($, on)

  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-top',
    props: { text: BODY, isFirstOfReply: true },
  })

  await moment()
  await $.command.run({ ...TYPED, command: 'top', args: '' })

  expect(asked.map(one => one.text)).toEqual(['\n\n0\nend\n'])
  expect(ran.length).toBe(0)
  await ui.unmount()
})

test('with no helper the fresh script runs, and how the jump went is kept', ZH, async ($, on) => {
  const ran = jumps(on)
  const kept = store(on)

  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-fresh',
    props: { text: BODY, isFirstOfReply: true },
  })

  await ui.press({ key: 'to-question' })
  expect(ran.length).toBe(1)
  expect(ran[0]).not.toContain('-Serve')
  expect(String(kept['last-jump'])).toMatch(/^button #1: no helper; script \d+ms: ok$/)
  await ui.unmount()
})

// The hooks that stand for a script that stays and holds keys, a set for
// each way: each start is recorded with what it was told, and, started, it
// says it is ready and what became of each set it was started with; each
// change of a way's keys written to its folder is recorded and answered with
// what `says` gives for it; and `press` has it say a jump the keys asked for.
// Hands back the starts, the changes and `press`.
const keyed = (
  on: On,
  says: (way: string, keys: string) => string = (way, keys) =>
    keys === '' ? `hotkey ${way} none` : `hotkey ${way} on ${keys}`,
) => {
  const started: string[][] = []
  const told: string[] = []
  const said: string[] = []
  let wake: (() => void) | undefined
  const say = (line: string) => {
    said.push(line)
    wake?.()
  }

  on('process.spawn', async function* (_, e) {
    started.push([...e.argv])
    said.push('ready C:/Temp/back-to-top-1')

    for (const [flag, way] of [['-Hotkey', 'up'], ['-HotkeyDown', 'down']] as const) {
      const at = e.argv.indexOf(flag)

      if (at >= 0) {
        said.push(says(way, e.argv[at + 1] ?? ''))
      }
    }

    for (;;) {
      const line = said.shift()

      if (line === undefined) {
        await new Promise<void>(resolve => {
          wake = resolve
        })
      } else {
        yield { stream: 'stdout' as const, text: `${line}\r\n` }
      }
    }
  })
  // The wait for the helper's word on the keys: never over here, where it
  // always gives one.
  on('clock.sleep', () => new Promise<never>(() => {}))
  on('fs.write', (_, e) => {
    const way = /keys-(up|down)\.txt$/.exec(e.path)?.[1]

    if (way !== undefined) {
      const keys = e.text.split('\n')[0] ?? ''

      told.push(`${way} ${keys}`)
      say(says(way, keys))
    }

    return { value: undefined }
  })

  return { started, told, press: (way: string, how = 'ok') => say(`hot ${way} ${how}`) }
}

// `/top-key` as the person types it, with what follows it.
const key = async ($: Engine, args: string) =>
  (await $.command.run({ ...TYPED, command: 'top-key', args })).text ?? ''

// A short answer drawn by the desktop app, which is when a helper with keys
// to hold is started; and a moment for it to say it is ready.
const drawn = async ($: Engine, requestId: string) => {
  const ui = await $.ui.mount({
    ...ANSWER,
    requestId,
    props: { text: '好的。', isFirstOfReply: true },
  })

  await moment()

  return ui
}

// What `/top-key` says last, in Chinese and in English: how it is used.
const HELP_ZH =
  '向上是跳到上一条提问，向下是跳到下一条。更换：/top-key up ctrl+alt+home 或 /top-key down ctrl+alt+end；关闭：/top-key up off。'
const HELP_EN =
  'Up goes to the question above, down to the one below. Other keys: /top-key up ctrl+alt+home or /top-key down ctrl+alt+end. None: /top-key up off.'

test('with keys named the helper is told both sets as soon as any answer is drawn, and a jump either asks for is remembered', ZH, async ($, on) => {
  store(on)

  const { started, press } = keyed(on)

  await start($, on)

  // A short answer: no button, yet the keys may be pressed.
  const ui = await drawn($, 'msg-keys')

  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  expect(started.length).toBe(1)
  // The keys are the ones the manifest names where the options are left alone.
  expect(started[0]?.slice(-5)).toEqual([
    '-Serve',
    '-Hotkey',
    'alt+1',
    '-HotkeyDown',
    'alt+2',
  ])
  expect(await whyAll($)).toBe(
    'no jump yet\nhotkey up alt+1: on alt+1\nhotkey down alt+2: on alt+2',
  )

  press('up')
  await moment()
  expect(await why($)).toBe('hotkey up: ok')

  press('down', 'no question below the view')
  await moment()
  expect(await why($)).toBe('hotkey down: no question below the view')
  await ui.unmount()
})

test('keys the options write loosely are told the script tidied, and what it says of each set is passed on', { options: { language: 'zh', hotkey: ' Ctrl + Shift + K ', hotkeyDown: 'CTRL+SHIFT+J' } }, async ($, on) => {
  store(on)

  const { started } = keyed(on, (way, keys) =>
    way === 'up' ? `hotkey up busy ${keys}` : `hotkey down on ${keys}`,
  )

  await start($, on)

  const ui = await drawn($, 'msg-loose')

  expect(started[0]?.slice(-4)).toEqual([
    '-Hotkey',
    'ctrl+shift+k',
    '-HotkeyDown',
    'ctrl+shift+j',
  ])
  expect(await whyAll($)).toBe(
    'no jump yet\nhotkey up ctrl+shift+k: busy ctrl+shift+k\nhotkey down ctrl+shift+j: on ctrl+shift+j',
  )
  await ui.unmount()
})

for (const hotkey of ['off', '', 'ctrl+alt+home; calc'] as const) {
  test(`with both keys options "${hotkey}" no keys are told, and a short answer starts no helper`, { options: { language: 'zh', hotkey, hotkeyDown: hotkey } }, async ($, on) => {
    store(on)

    const { started } = keyed(on)

    await start($, on)

    const short = await drawn($, 'msg-off-short')

    expect(started.length).toBe(0)
    await short.unmount()

    // A long one starts it as before, with no keys.
    const long = await $.ui.mount({
      ...ANSWER,
      requestId: 'msg-off-long',
      props: { text: BODY, isFirstOfReply: true },
    })

    await moment()
    expect(started.length).toBe(1)
    expect(started[0]).not.toContain('-Hotkey')
    expect(started[0]).not.toContain('-HotkeyDown')
    expect(await whyAll($)).toBe('no jump yet')
    await long.unmount()
  })
}

test('with one keys option off the helper is told the other set alone', { options: { language: 'zh', hotkey: 'off' } }, async ($, on) => {
  store(on)

  const { started } = keyed(on)

  await start($, on)

  const ui = await drawn($, 'msg-one-set')

  expect(started[0]?.slice(-3)).toEqual(['-Serve', '-HotkeyDown', 'alt+2'])
  expect(await whyAll($)).toBe('no jump yet\nhotkey down alt+2: on alt+2')
  await ui.unmount()
})

test('/top-key with nothing after it says the keys of each way and how they stand', ZH, async ($, on) => {
  store(on)
  keyed(on)
  await start($, on)

  const ui = await drawn($, 'msg-key-say')
  const all = `向上：alt+1（已就绪）\n向下：alt+2（已就绪）\n${HELP_ZH}`

  expect(await key($, '')).toBe(all)
  // A way with nothing after it says the same.
  expect(await key($, 'down')).toBe(all)
  await ui.unmount()
})

test('/top-key with a way and keys tells the helper at once, with no new start, and keeps them', ZH, async ($, on) => {
  const kept = store(on)
  const { started, told } = keyed(on)

  await start($, on)

  const ui = await drawn($, 'msg-key-set')

  expect(await key($, 'up  Ctrl + Alt + Home ')).toBe('向上的快捷键已改为 ctrl+alt+home。')
  expect(await key($, 'down ctrl+alt+end')).toBe('向下的快捷键已改为 ctrl+alt+end。')
  // The way may be said in Chinese.
  expect(await key($, '下 alt+3')).toBe('向下的快捷键已改为 alt+3。')
  expect(told).toEqual(['up ctrl+alt+home', 'down ctrl+alt+end', 'down alt+3'])
  expect(started.length).toBe(1)
  expect(kept.hotkey).toBe('ctrl+alt+home')
  expect(kept['hotkey-down']).toBe('alt+3')
  expect(await whyAll($)).toBe(
    'no jump yet\nhotkey up ctrl+alt+home: on ctrl+alt+home\nhotkey down alt+3: on alt+3',
  )
  await ui.unmount()
})

test('/top-key says so when another program holds the keys it took', ZH, async ($, on) => {
  const kept = store(on)

  keyed(on, (way, keys) =>
    keys === 'alt+9' ? `hotkey ${way} busy alt+9` : `hotkey ${way} on ${keys}`,
  )
  await start($, on)

  const ui = await drawn($, 'msg-key-busy')

  expect(await key($, 'down alt+9')).toContain(
    '向下的快捷键已改为 alt+9，但这组键正被别的程序占着',
  )
  expect(kept['hotkey-down']).toBe('alt+9')
  expect(await key($, '')).toContain('向下：alt+9（这组键正被别的程序占着）')
  await ui.unmount()
})

test('/top-key with a way and off tells the helper to hold none for it, and keeps that', ZH, async ($, on) => {
  const kept = store(on)
  const { told } = keyed(on)

  await start($, on)

  const ui = await drawn($, 'msg-key-off')

  expect(await key($, 'down off')).toBe('向下的快捷键已关闭。')
  expect(told).toEqual(['down '])
  expect(kept['hotkey-down']).toBe('off')
  expect(kept.hotkey).toBeUndefined()
  expect(await key($, '')).toBe(
    `向上：alt+1（已就绪）\n向下：没有设快捷键\n${HELP_ZH}`,
  )
  expect(await whyAll($)).toBe('no jump yet\nhotkey up alt+1: on alt+1')
  await ui.unmount()
})

for (const typed of ['home', 'ctrl+alt', 'ctrl+foo', 'ctrl+a+b', 'alt+1; calc'] as const) {
  test(`/top-key refuses "${typed}" for a way, and the keys stay as they were`, ZH, async ($, on) => {
    const kept = store(on)
    const { told } = keyed(on)

    await start($, on)

    const ui = await drawn($, 'msg-key-bad')

    expect(await key($, `up ${typed}`)).toContain(`「${typed}」不是能用的快捷键`)
    expect(told).toEqual([])
    expect(kept.hotkey).toBeUndefined()
    expect(await key($, '')).toContain('向上：alt+1（已就绪）')
    await ui.unmount()
  })
}

for (const typed of ['alt+3', 'off', 'constructor alt+3'] as const) {
  test(`/top-key refuses "${typed}" with no way before it, rather than guess the set`, ZH, async ($, on) => {
    const kept = store(on)
    const { told } = keyed(on)

    await start($, on)

    const ui = await drawn($, 'msg-key-which')

    expect(await key($, typed)).toContain('要说明改的是哪一组键')
    expect(told).toEqual([])
    expect(kept.hotkey).toBeUndefined()
    expect(kept['hotkey-down']).toBeUndefined()
    await ui.unmount()
  })
}

test('/top-key refuses for one way the keys the other way has', ZH, async ($, on) => {
  const kept = store(on)
  const { told } = keyed(on)

  await start($, on)

  const ui = await drawn($, 'msg-key-same')

  expect(await key($, 'down alt+1')).toBe(
    'alt+1 已经是另一个方向的快捷键了，两个方向要用不同的键。',
  )
  expect(await key($, 'up ALT + 2')).toContain('alt+2 已经是另一个方向的快捷键了')
  expect(told).toEqual([])
  expect(kept['hotkey-down']).toBeUndefined()
  await ui.unmount()
})

test('keys kept by /top-key win over the options, and are what a later session starts with', ZH, async ($, on) => {
  store(on, { hotkey: 'ctrl+shift+k', 'hotkey-down': 'ctrl+shift+j' })

  const { started } = keyed(on)

  await start($, on)

  const ui = await drawn($, 'msg-key-kept')

  expect(started[0]?.slice(-4)).toEqual([
    '-Hotkey',
    'ctrl+shift+k',
    '-HotkeyDown',
    'ctrl+shift+j',
  ])
  await ui.unmount()
})

test('"off" kept by /top-key for both ways wins over the options too: a short answer starts no helper', ZH, async ($, on) => {
  store(on, { hotkey: 'off', 'hotkey-down': 'off' })

  const { started } = keyed(on)

  await start($, on)

  const ui = await drawn($, 'msg-key-kept-off')

  expect(started.length).toBe(0)
  await ui.unmount()
})

test('with no helper running, /top-key keeps the keys and answers without waiting', ZH, async ($, on) => {
  const kept = store(on)

  expect(await key($, 'down alt+3')).toBe('向下的快捷键已改为 alt+3。')
  expect(kept['hotkey-down']).toBe('alt+3')
  expect(await key($, '')).toBe(
    `向上：alt+1（后台脚本启动后生效）\n向下：alt+3（后台脚本启动后生效）\n${HELP_ZH}`,
  )
})

test('in English /top-key speaks English', EN, async ($, on) => {
  store(on)
  keyed(on)
  await start($, on)

  const ui = await drawn($, 'msg-key-en')

  expect(await key($, '')).toBe(`Up: alt+1 (ready)\nDown: alt+2 (ready)\n${HELP_EN}`)
  expect(await key($, 'down alt+3')).toBe('Down shortcut set to alt+3.')
  expect(await key($, 'up off')).toBe('Up shortcut turned off.')
  expect(await key($, '')).toBe(`Up: no shortcut\nDown: alt+3 (ready)\n${HELP_EN}`)
  expect(await key($, 'up home')).toContain('"home" is not a shortcut that can be used')
  expect(await key($, 'alt+4')).toContain('Say which shortcut to change')
  expect(await key($, 'up alt+3')).toContain(
    'alt+3 is already the shortcut for the other way',
  )
  await ui.unmount()
})

test('a helper that leaves because its file was written anew is started again at once, with nothing drawn in between', ZH, async ($, on) => {
  store(on)

  const started: string[][] = []

  // The first one says it is ready, that its file changed, and ends; any
  // after it says it is ready and stays.
  on('process.spawn', async function* (_, e) {
    started.push([...e.argv])
    yield { stream: 'stdout' as const, text: 'ready C:/Temp/back-to-top-1\r\n' }

    if (started.length === 1) {
      yield { stream: 'stdout' as const, text: 'changed\r\n' }

      return { value: { code: 0, signal: null } }
    }

    return await new Promise<never>(() => {})
  })
  await start($, on)

  const ui = await drawn($, 'msg-changed')

  await moment()
  expect(started.length).toBe(2)
  expect(started[1]?.slice(-5)).toEqual([
    '-Serve',
    '-Hotkey',
    'alt+1',
    '-HotkeyDown',
    'alt+2',
  ])
  await ui.unmount()
})
