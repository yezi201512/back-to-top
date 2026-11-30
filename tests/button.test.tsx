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

// How the last jump went, as `/top why` says it.
const why = async ($: Engine) =>
  (await $.command.run({ ...TYPED, command: 'top', args: 'why' })).text ?? ''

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
