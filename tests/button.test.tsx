import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

type Engine = Parameters<TestBody>[0]
type On = Parameters<TestBody>[1]

const ANSWER = {
  plugin: 'back-to-top',
  surface: 'desktop',
  component: 'AssistantMessage',
} as const

// The band above the prompt, where the look is chosen.
const BAND = {
  plugin: 'back-to-top',
  surface: 'desktop',
  component: 'AbovePrompt',
  requestId: 'above-prompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 30,
    bodyColumns: 80,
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
  expect(ran[0]?.slice(-2)).toEqual(['-Answer', '第行文字第行文字第行文字第行文字第行文字'])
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
for (const style of ['rule-full', 'rule-fade'] as const) {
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
      expect(await ui.find({ type: 'Text', text: /^↑$/ })).toBeDefined()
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
      expect(await ui.find({ type: 'Text', text: /^↑$/ })).toBeDefined()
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
  expect(await ui.find({ type: 'Text', text: /^↑$/ })).toBeDefined()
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

// Opens the choosing of the look, or closes it, as the person's command does.
const toggle = ($: Engine) =>
  $.command.run({ ...TYPED, command: 'top-style', args: '' })

test('the band is left alone until the look is being chosen, and again once that is closed', ZH, async $ => {
  const before = await $.ui.mount(BAND)

  expect(await before.find({ type: 'Button' })).toBeUndefined()
  await before.unmount()

  expect((await toggle($)).text).toContain('已在输入框上方打开样式选择')

  const open = await $.ui.mount(BAND)

  expect(await open.find({ type: 'Button', key: 'sample' })).toBeDefined()
  expect(await open.find({ type: 'Button', key: 'form-ring' })).toBeDefined()

  // Its own button closes it.
  await open.press({ key: 'close' })
  expect(await open.find({ type: 'Button' })).toBeUndefined()
  await open.unmount()

  // And so does the command, run again while it is open.
  await toggle($)
  expect((await toggle($)).text).toContain('已收起样式选择')

  const after = await $.ui.mount(BAND)

  expect(await after.find({ type: 'Button' })).toBeUndefined()
  await after.unmount()
})

test('a survey has the band to itself, even while the look is being chosen', ZH, async $ => {
  await toggle($)

  const band = await $.ui.mount({
    ...BAND,
    props: { ...BAND.props, hasSurvey: true },
  })

  expect(await band.find({ type: 'Button' })).toBeUndefined()
  await band.unmount()
})

test('the band shows a sample and a button for each choice, and a press takes and keeps the look', ZH, async ($, on) => {
  const kept = store(on)

  await toggle($)

  const pane = await $.ui.mount(BAND)

  // The sample is the row as it now is: the link, its words and no ring.
  expect(await pane.find({ type: 'Button', key: 'sample' })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /回到开头\s+↑/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /^↑$/ })).toBeUndefined()

  await pane.press({ key: 'form-ring' })
  await pane.press({ key: 'sides-three' })
  await pane.press({ key: 'align-center' })
  await pane.press({ key: 'wait-arc' })

  // The sample is drawn again with the look taken: the ring.
  expect(kept.look).toBe('ring:three:center:arc')
  expect(await pane.find({ type: 'Text', text: /^↑$/ })).toBeDefined()
  await pane.unmount()

  // The look taken in the band is the one drawn under an answer.
  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-after-band',
    props: { text: BODY, isFirstOfReply: true },
  })

  expect(await ui.find({ type: 'Text', text: /^↑$/ })).toBeDefined()
  await ui.unmount()
})

test('a look kept by name is taken from the band with the waiting already chosen', ZH, async ($, on) => {
  const kept = store(on, { look: 'text:none:left:rise' })
  await start($, on)
  await toggle($)

  const band = await $.ui.mount(BAND)

  await band.press({ key: 'preset-dots' })
  expect(kept.look).toBe('ring:trail:center:rise')
  await band.unmount()
})

test('/top-style with nothing after it says the look in use', ZH, async $ => {
  const said = await toggle($)

  expect(said.text).toContain('当前样式：文字 · 两侧无 · 靠左')
})

test('/top-style with a name takes that look and keeps it', ZH, async ($, on) => {
  const kept = store(on)

  const said = await $.command.run({
    ...TYPED,
    command: 'top-style',
    args: 'rule-full',
  })

  expect(said.text).toContain('按钮样式已切换为：文字 · 两侧通栏细线 · 居中')
  expect(kept.look).toBe('text:full:center:hop')
})

test('/top-style refuses a name that is no look', ZH, async $ => {
  const said = await $.command.run({
    ...TYPED,
    command: 'top-style',
    args: 'neon',
  })

  expect(said.text).toContain('没有叫「neon」的样式')
})

test('in English the button, the commands and the band all speak English', EN, async $ => {
  const ui = await $.ui.mount({
    ...ANSWER,
    requestId: 'msg-en',
    props: { text: BODY, isFirstOfReply: true },
  })

  expect(await ui.find({ type: 'Text', text: /Back to top\s+↑/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /回到开头/ })).toBeUndefined()
  await ui.unmount()

  const said = await toggle($)

  expect(said.text).toContain('Style chooser opened above the prompt')
  expect(said.text).toContain(
    'Current style: Text · none beside it · left · hopping dots while loading.',
  )

  const band = await $.ui.mount(BAND)

  expect(await band.find({ type: 'Text', text: /^Button style$/ })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /按钮样式/ })).toBeUndefined()
  await band.unmount()

  const refused = await $.command.run({
    ...TYPED,
    command: 'top-style',
    args: 'neon',
  })

  expect(refused.text).toContain('No style is named "neon"')
})

test('the band switches the language, at once and for the sessions to come', ZH, async ($, on) => {
  const kept = store(on)

  await toggle($)

  const band = await $.ui.mount(BAND)

  expect(await band.find({ type: 'Text', text: /^按钮样式$/ })).toBeDefined()

  await band.press({ key: 'lang-en' })
  expect(kept.lang).toBe('en')
  expect(await band.find({ type: 'Text', text: /^Button style$/ })).toBeDefined()
  expect(await band.find({ type: 'Text', text: /Back to top\s+↑/ })).toBeDefined()

  await band.press({ key: 'lang-zh' })
  expect(kept.lang).toBe('zh')
  expect(await band.find({ type: 'Text', text: /^按钮样式$/ })).toBeDefined()
  await band.unmount()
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

  expect(await ui.find({ type: 'Text', text: /^↑$/ })).toBeDefined()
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
