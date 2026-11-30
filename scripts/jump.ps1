# Moves the Claude desktop window's conversation so that one of the person's
# questions sits at the top, through the Windows accessibility API (UI
# Automation). It reads the window's structure and sets one scroll position;
# it types nothing and clicks nothing.
#
#   -Answer  the first letters of an answer: go to the question asked right
#            before that answer, or, where none was asked before it (a
#            conversation that holds only answers handed to it, as a
#            subagent's does), to where that answer itself starts; left out
#            for none
#   -Head    the first letters of the question itself, used when no answer
#            is named or found; left out for the last question on screen
#   -Mark    the number the pressed button carries, written into its label
#            and its drawings' names in characters that take no room and draw
#            nothing: the button is found by it, and so the answer it stands
#            under, whatever that
#            answer's text looks like in the window; left out for none
#   -Margin  pixels left above the question
#   -Settle  the longest wait, in milliseconds, for the view to come to rest
#            after it is moved
#   -DryRun  find the place and say which kind it is, without moving the view
#
# Prints "ok" and exits 0 once the view moved; else a reason, and exits 1.
#
#   -Serve   stay, and jump each time one is asked for. Starting a PowerShell
#            and the accessibility API takes about a second, most of what one
#            jump costs; a script that stays has paid it once.
#   -Idle    seconds with nothing asked after which a staying script leaves
#
# A staying script makes a folder of its own, prints "ready <folder>", and
# from then on looks there for files named ask-<id>.txt of four lines: the
# answer's letters, the question's letters, the button's number, and "end".
# It jumps, removes the
# file, and prints "done <id> ok", or "done <id> <reason>".
param(
  [string]$Answer = '',
  [string]$Head = '',
  [int]$Mark = 0,
  [int]$Margin = 16,
  [int]$Settle = 150,
  [switch]$DryRun,
  [switch]$Serve,
  [int]$Idle = 900
)

Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$auto = [System.Windows.Automation.AutomationElement]
$tree = [System.Windows.Automation.TreeScope]
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$types = [System.Windows.Automation.ControlType]
$isText = New-Object System.Windows.Automation.PropertyCondition(
  $auto::ControlTypeProperty, $types::Text)
$isGroup = New-Object System.Windows.Automation.PropertyCondition(
  $auto::ControlTypeProperty, $types::Group)
$isButton = New-Object System.Windows.Automation.PropertyCondition(
  $auto::ControlTypeProperty, $types::Button)
$isImage = New-Object System.Windows.Automation.PropertyCondition(
  $auto::ControlTypeProperty, $types::Image)
$isAny = New-Object System.Windows.Automation.OrCondition(
  $isText, $isGroup, $isButton, $isImage)

# The box that scrolls the conversation, kept from one jump to the next by a
# script that stays.
$script:scroller = $null

function Trace([string]$line) {
  if ($env:BACK_TO_TOP_TRACE) { [Console]::Error.WriteLine($line) }
}

# Letters only: digits and marks differ between what was written (a list's
# "1.", a table's bars) and what the window shows.
function Clean([string]$text) { $text -replace '[^\p{L}]', '' }

function Alike([string]$one, [string]$other) {
  $n = [Math]::Min($one.Length, $other.Length)
  $n -gt 0 -and $one.Substring(0, $n) -eq $other.Substring(0, $n)
}

# What a message says, as letters: the text right under it, less the label a
# screen reader hears first ("You said: ..."). A slash command's row has none.
function MessageLetters($message) {
  $letters = ''
  $child = $walker.GetFirstChild($message)
  while ($child -ne $null) {
    $c = $child.Current
    if ($c.ControlType -eq $types::Text -and $c.ClassName -notlike 'sr-only*') {
      $letters += Clean $c.Name
    }
    if ($letters.Length -ge 24) { break }
    $child = $walker.GetNextSibling($child)
  }
  $letters
}

# The box that scrolls the conversation in the Claude window, or nothing.
function Find-Scroller {
  # (Asked of .NET directly: Get-Process takes a tenth of a second longer.)
  $proc = [System.Diagnostics.Process]::GetProcessesByName('Claude') |
    Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($proc -eq $null) { return $null }

  $win = $auto::FromHandle($proc.MainWindowHandle)
  # Each group's class name comes with the one call that finds the groups.
  $cache = New-Object System.Windows.Automation.CacheRequest
  $cache.Add($auto::ClassNameProperty)
  $cache.Push()
  try { $groups = $win.FindAll($tree::Descendants, $isGroup) }
  finally { $cache.Pop() }

  foreach ($g in $groups) {
    if ($g.Cached.ClassName -like 'h-full overflow-y-auto*') { return $g }
  }
  $null
}

# Every group, text, button and drawing of the conversation, in its order, with what the pass
# over them reads of each fetched in the one call; nothing where the box
# holds none, or is no longer the window's.
function Read-Conversation($scroller) {
  $cache = New-Object System.Windows.Automation.CacheRequest
  $cache.Add($auto::NameProperty)
  $cache.Add($auto::ClassNameProperty)
  $cache.Add($auto::ControlTypeProperty)
  $cache.Push()
  try { $all = $scroller.FindAll($tree::Descendants, $isAny) }
  catch { return $null }
  finally { $cache.Pop() }

  if ($all.Count -eq 0) { return $null }
  , $all
}

# A button's number as its label carries it: a word joiner, then twelve
# zero-width spaces and non-joiners, one for each bit, the highest first.
function Sign([int]$number) {
  $sign = [string][char]0x2060
  for ($bit = 11; $bit -ge 0; $bit--) {
    if (($number -shr $bit) -band 1) { $sign += [char]0x200C }
    else { $sign += [char]0x200B }
  }
  $sign
}

# The conversation's row that holds an element: the one among those it lies
# in whose own holder lies right in the box that scrolls.
function Row-Of($element, $scroller) {
  $row = $element
  foreach ($step in 1..12) {
    $holder = $walker.GetParent($row)
    if ($holder -eq $null) { break }
    $above = $walker.GetParent($holder)
    if ($above -ne $null -and
        [System.Windows.Automation.Automation]::Compare($above, $scroller)) {
      return $row
    }
    $row = $holder
  }
  $element
}

function Find-Parts([string]$answerLetters, [int]$mark) {
  # The box kept from the last jump, while it still holds the conversation:
  # the window makes another when the person opens another conversation.
  $all = $null
  if ($null -ne $script:scroller) {
    $all = Read-Conversation $script:scroller
  }
  if ($null -eq $all) {
    $script:scroller = Find-Scroller
    if ($null -eq $script:scroller) { return $null }
    $all = Read-Conversation $script:scroller
    if ($null -eq $all) { return $null }
  }
  $scroller = $script:scroller

  $letters = New-Object 'string[]' $all.Count
  for ($i = 0; $i -lt $all.Count; $i++) {
    $c = $all[$i].Cached
    if ($c.ControlType -eq $types::Text -and $c.ClassName -notlike 'sr-only*') {
      $letters[$i] = Clean $c.Name
    } else {
      $letters[$i] = ''
    }
  }

  # The question last passed when an answer comes up is the one it replies to;
  # an answer that comes up before any question replies to none, and its own
  # first text is kept as the place to go.
  $questions = @()
  $asked = $null
  $start = $null
  # Where the pressed button stands among them, when its number finds it.
  $pressed = -1
  $sign = ''
  if ($mark -gt 0) { $sign = Sign $mark }
  for ($i = 0; $i -lt $all.Count; $i++) {
    $c = $all[$i].Cached

    # The pressed button's row, by the number in a name there: the button's
    # own while it stands, a drawing's once it is drawn waiting.
    # (Some elements have no name at all, not even an empty one.)
    if ($sign -ne '' -and $pressed -lt 0 -and
        ([string]$c.Name).Contains($sign)) {
      $pressed = $i
    }
    if ($c.ControlType -eq $types::Button -or
        $c.ControlType -eq $types::Image) { continue }

    if ($c.ControlType -eq $types::Group) {
      # A message: a named group that opens with its screen-reader label.
      # Claude's label starts with its name; any other is the person's.
      if ($c.Name -eq '' -or $i + 1 -ge $all.Count) { continue }
      $label = $all[$i + 1].Cached
      if ($label.ControlType -ne $types::Text -or
          $label.ClassName -notlike 'sr-only*' -or
          $label.Name -like 'Claude*') { continue }
      $said = MessageLetters $all[$i]
      if ($said -ne '') {
        $questions += @{ Element = $all[$i]; Letters = $said; Index = $i }
      }
      continue
    }

    # An answer's opening: text that, read on from here, starts as it does.
    if ($answerLetters -eq '') { continue }
    if ($letters[$i] -eq '' -or $letters[$i][0] -ne $answerLetters[0]) { continue }
    $read = ''
    for ($j = $i; $j -lt $all.Count -and $j -lt $i + 40; $j++) {
      $read += $letters[$j]
      if ($read.Length -ge $answerLetters.Length) { break }
    }
    if ($read.Length -ge [Math]::Min(8, $answerLetters.Length) -and
        (Alike $read $answerLetters)) {
      $start = $all[$i]
      if ($questions.Count -gt 0) {
        $asked = $questions[$questions.Count - 1].Element
      } else {
        $asked = $null
      }
      Trace "match at $i of $($all.Count): read=$($read.Length) after question $($questions.Count)"
    }
  }
  Trace "questions=$($questions.Count) items=$($all.Count) pressed=$pressed"

  # The pressed button says for certain which answer is meant, where the
  # answer's text may not: a message handed over from another conversation is
  # drawn as a card, and opens with other words than it was written with.
  # The question is the last one above the button; with none above it, the
  # place is the top of the row the button stands in.
  if ($pressed -ge 0) {
    $asked = $null
    foreach ($question in $questions) {
      if ($question.Index -lt $pressed) { $asked = $question.Element }
    }
    $start = Row-Of $all[$pressed] $scroller
  }

  # Nothing to go to: no question, and no answer found to stand in for one.
  if ($questions.Count -eq 0 -and $start -eq $null) { return $null }
  @{ Scroller = $scroller; Questions = $questions; Asked = $asked; Start = $start }
}

# Waits for the view to come to rest after it was moved: until the place has
# left where it was and two looks in a row find it at one height, or $Settle
# milliseconds have gone by. Mostly a third of that.
function Wait-Settled($target, [double]$before) {
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $last = $before
  while ($clock.ElapsedMilliseconds -lt $Settle) {
    Start-Sleep -Milliseconds 25
    $top = [double]$target.Current.BoundingRectangle.Top
    if ($top -ne $before -and $top -eq $last) { return }
    $last = $top
  }
}

# One jump. Gives back "ok" once the view moved, else the reason it did not.
function Invoke-Jump([string]$answer, [string]$head, [int]$mark, [int]$tries) {
  # The window lays its structure out for the accessibility API only once
  # something has asked for it, so the first look can come back empty.
  $answerLetters = Clean $answer
  $parts = $null
  foreach ($try in 1..$tries) {
    $parts = Find-Parts $answerLetters $mark
    if ($parts -ne $null) { break }
    if ($try -lt $tries) { Start-Sleep -Milliseconds 400 }
  }
  if ($parts -eq $null) {
    return 'no question, and no such answer, found in the Claude window'
  }

  $scroller = $parts.Scroller
  $questions = $parts.Questions
  # The question the answer replies to; else, the answer found with none
  # before it, that answer's own start; else a question by its opening, or
  # the last.
  $target = $parts.Asked
  $kind = 'question before the answer'

  if ($target -eq $null -and $parts.Start -ne $null) {
    $target = $parts.Start
    $kind = 'start of the answer'
  }

  if ($target -eq $null) {
    $target = $questions[$questions.Count - 1].Element
    $kind = 'last question'
    $wanted = Clean $head
    if ($wanted -ne '') {
      for ($i = $questions.Count - 1; $i -ge 0; $i--) {
        if (Alike $questions[$i].Letters $wanted) {
          $target = $questions[$i].Element
          $kind = 'question by its opening'
          break
        }
      }
    }
  }

  if ($DryRun) { return "would go to: $kind" }

  $sp = $null
  if (-not $scroller.TryGetCurrentPattern(
      [System.Windows.Automation.ScrollPattern]::Pattern, [ref]$sp)) {
    return 'the conversation does not scroll'
  }

  # The window takes a scroll position as a percent of the conversation's
  # scrollable height, fractions and all, so the place is put exactly $Margin
  # below the view's top. (An earlier version rounded the percent down to a
  # whole one, which in a long conversation is hundreds of pixels: the place
  # landed that far below the top, with as much of what precedes it in view.)
  # The numbers are kept as doubles throughout: [Math]::Max and Min handed a
  # whole number beside a fraction round the fraction away.
  #
  # Several passes, as the heights are estimates and earlier messages can load
  # in while the view moves.
  foreach ($pass in 1..6) {
    $box = $scroller.Current.BoundingRectangle
    $rect = $target.Current.BoundingRectangle
    if ($box.IsEmpty -or $rect.IsEmpty) { return "the $kind is not laid out" }

    $view = [double]$sp.Current.VerticalViewSize
    if ($view -le 0 -or $view -ge 100) { break }
    $max = [double]($box.Height * 100 / $view - $box.Height)
    if ($max -le 0) { break }
    $off = [double]($rect.Top - $box.Top - $Margin)
    $now = [double]$sp.Current.VerticalScrollPercent
    Trace "pass $pass off=$([int]$off) range=$([int]$max) percent=$now"
    # In place, to within a couple of pixels.
    if ([Math]::Abs($off) -le 2) { break }

    $percent = $now + $off * 100 / $max
    $percent = [Math]::Max([double]0, [Math]::Min([double]100, $percent))
    # At an end of the conversation: the view can go no nearer.
    if ([Math]::Abs($percent - $now) * $max / 100 -lt 1) { break }
    $sp.SetScrollPercent(-1, $percent)
    Wait-Settled $target ([double]$rect.Top)
  }

  'ok'
}

if (-not $Serve) {
  $result = Invoke-Jump $Answer $Head $Mark 5
  $result
  if ($result -eq 'ok' -or $result -like 'would go to:*') { exit 0 }
  exit 1
}

# From here on, the script that stays.

function Say([string]$line) {
  [Console]::Out.WriteLine($line)
  [Console]::Out.Flush()
}

# The folder's path may hold letters outside the console's own code page.
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $utf8

$temp = [IO.Path]::GetTempPath()
# Folders left by scripts that were stopped before they could tidy up.
foreach ($old in [IO.Directory]::GetDirectories($temp, 'back-to-top-*')) {
  if (([DateTime]::UtcNow - [IO.Directory]::GetLastWriteTimeUtc($old)).TotalHours -gt 24) {
    try { [IO.Directory]::Delete($old, $true) } catch {}
  }
}
$folder = Join-Path $temp "back-to-top-$PID"
[void][IO.Directory]::CreateDirectory($folder)

try {
  # One look now, before any jump is asked for: it has the window lay its
  # structure out, and finds the box that scrolls.
  try { [void](Find-Parts '' 0) } catch {}
  Say "ready $folder"

  $asked = [Diagnostics.Stopwatch]::StartNew()
  while ($asked.Elapsed.TotalSeconds -lt $Idle) {
    foreach ($file in [IO.Directory]::GetFiles($folder, 'ask-*.txt')) {
      # A file still being written is read on a later round.
      try { $lines = [IO.File]::ReadAllText($file, $utf8) -split "`n" }
      catch { continue }
      if ($lines.Count -lt 4 -or $lines[3].Trim() -ne 'end') {
        # One that never ends is no request.
        if (([DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($file)).TotalSeconds -gt 5) {
          try { [IO.File]::Delete($file) } catch {}
        }
        continue
      }
      try { [IO.File]::Delete($file) } catch {}

      $id = [IO.Path]::GetFileNameWithoutExtension($file).Substring(4)
      $clock = [Diagnostics.Stopwatch]::StartNew()
      $number = 0
      [void][int]::TryParse($lines[2].Trim(), [ref]$number)
      try { $result = Invoke-Jump $lines[0].Trim() $lines[1].Trim() $number 3 }
      catch {
        # The window changed under the jump: the box is looked for afresh.
        $script:scroller = $null
        $result = "the jump failed: $($_.Exception.Message)"
      }
      Trace "jump $id took $($clock.ElapsedMilliseconds) ms"
      Say "done $id $result"
      $asked.Restart()
    }
    Start-Sleep -Milliseconds 20
  }
} finally {
  try { [IO.Directory]::Delete($folder, $true) } catch {}
}
exit 0
