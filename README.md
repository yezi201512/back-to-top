![Back to top](assets/logo.svg)

# Back to top

**English** | [简体中文](README.zh-CN.md)

One press at the end of a long answer, and you are back at your question.

A plugin for the **Claude Code desktop app on Windows**.

![You ask a question; the answer grows long and pushes the question out of view; one press on the button under the answer brings the view back to the question](assets/demo.svg)

*The animation is an illustration of what the plugin does, not a recording of
the app.*

After a long answer you have usually scrolled far from your own question. This
plugin puts a small "Back to top" button under every long answer; one press
scrolls the conversation back to the question that answer replied to.

## What you get

- **A button under long answers.** It appears under answers of roughly 24 rows
  or more, so it is in view when you reach the end of an answer and out of the
  way near its start.
- **`/top`** jumps to your most recent question from anywhere.
- **`/top-style`** opens a style panel beside the conversation, with a live
  sample.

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

## How it works

The button has a small PowerShell script use the Windows accessibility API (UI
Automation) to find your question in the Claude window and set the
conversation's scroll position. It reads the window's structure and scrolls;
it types nothing and clicks nothing, and it sends nothing anywhere.

To be quick, the script stays running. The first time a button appears in a
session the plugin starts it in the background, and from then on a press lands
in about 0.3 seconds; starting it afresh for every press takes about 1.5. It
leaves by itself after 15 minutes without a jump and is started again when
next needed; it also ends when the session ends or the plugin is reloaded.
While it is not ready, the button falls back to starting the script once,
which works the same and is only slower.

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
- **Very long conversations are slower.** The script reads everything the
  window has drawn; with over a thousand elements on screen that alone takes
  about a second.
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
