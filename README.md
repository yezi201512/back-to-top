![Back to top](assets/logo.svg)

# Back to top

**English** | [简体中文](README.zh-CN.md)

One press at the end of a long answer, and you are back at your question. One
shortcut, and you step from one of your questions to the next.

A plugin for the **Claude Code desktop app on Windows**.

![You ask a question; the answer grows long and pushes the question out of view; one press on the button under the answer brings the view back to the question. The conversation goes on, and Alt+1 and Alt+2 then step from one of your questions to the next, up and down](assets/demo.svg)

*The animation is an illustration of what the plugin does, not a recording of
the app.*

After a long answer you have usually scrolled far from your own question. This
plugin puts a small "Back to top" button under every long answer; one press
scrolls the conversation back to the question that answer replied to.

In a conversation that has grown long, finding what you asked earlier no
longer means dragging the scroll bar a screen at a time. `Alt+1` goes to the
question before, `Alt+2` to the one after, and pressed again and again they
take you through the whole conversation one question at a time. The answers
between your questions, the commands and what they printed are passed over.

## What you get

- **A button under long answers.** It appears under answers of roughly 24 rows
  or more, so it is in view when you reach the end of an answer and out of the
  way near its start.
- **Shortcuts that step through your questions.** `Alt+1` jumps to the
  nearest question above what is in view, `Alt+2` to the first one below;
  press either again to go one question further. There is no button to find,
  they work under short answers too, and your hands stay on the keyboard.
- **`/top`** jumps to your most recent question from anywhere.
- **`/top-style`** opens a style panel beside the conversation, with a live
  sample.
- **`/top-key`** shows the two shortcuts or changes them.

## Install

There are two ways. Either one ends in the same place; use whichever you are
more at home with.

### In the desktop app

1. In the sidebar, open **Customize**, then **Plugins**. (Where the sidebar
   shows **Plugins** itself, open that.)
2. Select **Add**, then **Add marketplace**, then **Add from a repository**.
3. In the **URL** field enter `yezi201512/back-to-top`, and select **Sync**.
4. Find **back-to-top** among the plugins and add it.
5. Start a new session, or type `/reload-plugins` in one that is open.

If the plugin does not show up in a session afterwards, install it from a
terminal instead.

### From a terminal

In PowerShell, one command:

```
claude plugin install back-to-top --marketplace yezi201512/back-to-top
```

It adds this repository as a plugin source and installs the plugin for your
user account. Then start a new session in the desktop app, or type
`/reload-plugins` in one that is open. The desktop app and the command line
share their plugin settings, so what is installed from the terminal is what
the app loads.

If PowerShell says `claude` is not recognized, set up the Claude Code command
line first, as its [setup guide](https://code.claude.com/docs/en/setup)
describes, and run the command again.

### Not in the message box

Do not type an install command where you type messages to Claude. In the
desktop app a line that starts with `/plugin` is not a command there; the app
sends it to Claude as an ordinary message, and Claude answers that it cannot
run it.

## Update

Where the plugin is already installed, in PowerShell:

```
claude plugin update back-to-top@back-to-top
```

Then start a new session in the desktop app, or type `/reload-plugins` in one
that is open. Running the install command again does not update: it only says
the plugin is installed.

Without the Claude Code command line but with Node.js, this does the same and
installs nothing:

```
npx -y @anthropic-ai/claude-code@latest plugin update back-to-top@back-to-top
```

From 0.8.0 the two shortcuts are on unless you turn them off. If `Alt+1` and
`Alt+2` already mean something to you, give the plugin other keys with
`/top-key` after updating, or none; see The shortcuts below.

## Choosing a style

Four ready-made looks are kept by name:

![The four looks kept by name: link, rule-fade, dots and three](assets/looks.svg)

`/top-style` also lets you mix four choices freely. Each change shows at once,
under every answer and in the sample, and is remembered for later sessions.

| Choice | Options |
| --- | --- |
| Button | Text ("Back to top ↑") or a ring with an arrow |
| Beside it | Nothing, a full-width rule, a fading rule, a trail of dots, or three dots |
| Position | Left, center or right |
| While loading | Hopping dots, an orbiting arc, a spinner, or a rising arrow |

You can also set a look directly, for example `/top-style dots`.

The interface is available in English and Chinese. It follows your system
language, and you can switch it in the style panel.

## The shortcuts

There are two, one going up and one going down. Both work while the Claude
window is in front:

| Keys, unless you change them | Way | What it does |
| --- | --- | --- |
| `Alt+1` | `up` | Scrolls to the nearest question above what is in view |
| `Alt+2` | `down` | Scrolls to the first question below where you are |

Pressed again and again, each walks the conversation one question at a time.
The last few questions of a conversation cannot be brought to the top, so
there `Alt+2` leaves the view at the conversation's end.

Only messages you sent count as questions. Commands, the lines that start
with `/`, and what they print do not, and are passed over. Where a very long
answer lies between two questions, the view gets there in a few steps before
it settles on the question, which takes a little longer than between two
neighbours. While Claude is still replying the app holds the view at the
conversation's end, so a jump up is pulled back down; it works as usual once
the reply is done.

The plugin holds these keys only while the Claude window is in front. In any
other program they do what they always did. The other way round, while the
Claude window is in front the keys are the plugin's, and anything the app
itself does with them does not reach it.

To use other keys, type `/top-key` in a session with the way first and then
the keys you want:

```
/top-key up ctrl+alt+home
/top-key down ctrl+alt+end
```

The new keys work at once, with no new session, and are remembered for later
sessions. Write one key and at least one of `ctrl`, `alt`, `shift` and `win`,
joined by `+`. The key can be a letter, a digit, `f1` to `f12`, `home`, `end`,
`pageup`, `pagedown`, `up`, `down`, `left`, `right`, `space`, `insert` or
`delete`. The two ways need different keys. `/top-key up off` turns the
shortcut going up off, and `/top-key down off` the one going down.

`/top-key` by itself says which keys each way has and how they stand. If
another program holds the keys you pick, it tells you so on the spot: pressing
them then does nothing, so pick other keys or close the program that holds
them.

## How it works

The button and the shortcuts both have a small PowerShell script use the
Windows accessibility API (UI Automation) to find your question in the Claude
window and set the conversation's scroll position. It reads the window's
structure and scrolls; it types nothing and clicks nothing, and it sends
nothing anywhere.

To be quick, the script stays running. When the desktop app draws the first
answer of a session the plugin starts it in the background, and from then on a
press lands in about 0.3 seconds; starting it afresh for every press takes
about 1.5. With a shortcut on, as both are unless you turn them off, the script
has to be there whenever the keys are pressed, so it stays until the session
ends or the plugin is reloaded. With both shortcuts off it is started when a
button first appears, leaves by itself after 15 minutes without a jump, and is
started again when next needed. While it is not ready, the button falls back
to starting the script once, which works the same and is only slower.

The shortcuts are that same script waiting. It registers the two sets of keys
with Windows, and Windows tells it when those keys are pressed and nothing
else, so it never sees any other key you type.

The script knows which button was pressed by a number the button carries,
written in characters that take no room and draw nothing. From that button it
goes to the question above it, or, in a conversation that holds no question
(one that only shows answers handed over to it), to where that answer starts.

When a jump goes wrong, `/top why` says how the last one was made, how long it
took and how it ended.

## Limitations

- **Windows only.** The jump relies on PowerShell and UI Automation. On other
  systems the button is drawn but the jump fails with a message.
- **Desktop app only.** It looks for the Claude desktop window.
- **It depends on the app's internals.** The script recognises the conversation
  by how the app currently builds its window, so an app update can break it.
- **The plugin API is early access** and may change between Claude Code
  releases.
- **In very long conversations the button and `/top` are slower.** They read
  everything the window has drawn; with over a thousand elements on screen
  that alone takes about a second. The shortcuts read only the level each
  message sits at, and are not slowed by this.
- **A shortcut crossing a very long answer for the first time gets there in
  steps.** The app draws only what is near the view, and a question further
  off is drawn once the view has come near it, so that one jump can be seen
  to pause on the way.
- **Some sizes were tuned by eye on one screen** (150% scaling). On other
  setups an element may sit a pixel or two off.
- **While a jump is starting, the words can shift by one pixel** at some window
  widths. This is a known, cosmetic flaw.

## Feedback

Found a conversation it cannot jump in, or a look that draws wrong? Please
[open an issue](https://github.com/yezi201512/back-to-top/issues), with what
`/top why` says if a jump failed. Ideas are welcome there too.

## Development

```
claude plugin validate .
claude plugin test .
```

## License

[MIT](LICENSE)
