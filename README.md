# Back to top

[简体中文](README.zh-CN.md)

A Claude Code plugin for the desktop app on Windows. After a long answer you
have usually scrolled far from your own question. This plugin puts a small
"Back to top" button under every long answer; one click scrolls the
conversation back to the question that answer replied to.

## What you get

- **A button under long answers.** It appears under answers of roughly 24 rows
  or more, so it is in view when you reach the end of an answer and out of the
  way near its start.
- **`/top`** jumps to your most recent question from anywhere.
- **`/top-style`** opens a style panel beside the conversation, with a live
  sample.

## Install

At the prompt of a Claude Code session:

```
/plugin install back-to-top --marketplace yezi201512/back-to-top
```

Answer `y` to add the marketplace, then pick a scope. Or from a shell:

```
claude plugin install back-to-top --marketplace yezi201512/back-to-top
```

## Choosing a style

`/top-style` lets you mix four choices freely. Each change shows at once, under
every answer and in the sample, and is remembered for later sessions.

| Choice | Options |
| --- | --- |
| Button | Text ("Back to top ↑") or a ring with an arrow |
| Beside it | Nothing, a full-width rule, a fading rule, a trail of dots, or three dots |
| Position | Left, center or right |
| While loading | Hopping dots, an orbiting arc, a spinner, or a rising arrow |

Four ready-made combinations are offered as presets. You can also set one
directly, for example `/top-style dots`.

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
- **Some sizes were tuned by eye on one screen** (150% scaling). On other
  setups an element may sit a pixel or two off.
- **While a jump is starting, the words can shift by one pixel** at some window
  widths. This is a known, cosmetic flaw.

## Development

```
claude plugin validate .
claude plugin test .
```

## License

[MIT](LICENSE)
