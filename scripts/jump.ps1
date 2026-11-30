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
#   -Margin  pixels left above the question
#   -DryRun  find the place and say which kind it is, without moving the view
#
# Prints "ok" and exits 0 once the view moved; else a reason, and exits 1.
param(
  [string]$Answer = '',
  [string]$Head = '',
  [int]$Margin = 16,
  [int]$Settle = 150,
  [switch]$DryRun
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
$isEither = New-Object System.Windows.Automation.OrCondition($isText, $isGroup)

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

function Find-Parts([string]$answerLetters) {
  $proc = Get-Process -Name 'Claude' -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($proc -eq $null) { return $null }

  $win = $auto::FromHandle($proc.MainWindowHandle)
  # The box that scrolls the conversation.
  $scroller = $null
  foreach ($g in $win.FindAll($tree::Descendants, $isGroup)) {
    if ($g.Current.ClassName -like 'h-full overflow-y-auto*') {
      $scroller = $g
      break
    }
  }
  if ($scroller -eq $null) { return $null }

  # Every group and text of the conversation, in its order, with what the
  # pass below reads of each fetched in the one call.
  $cache = New-Object System.Windows.Automation.CacheRequest
  $cache.Add($auto::NameProperty)
  $cache.Add($auto::ClassNameProperty)
  $cache.Add($auto::ControlTypeProperty)
  $cache.Push()
  try { $all = $scroller.FindAll($tree::Descendants, $isEither) }
  finally { $cache.Pop() }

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
  for ($i = 0; $i -lt $all.Count; $i++) {
    $c = $all[$i].Cached

    if ($c.ControlType -eq $types::Group) {
      # A message: a named group that opens with its screen-reader label.
      # Claude's label starts with its name; any other is the person's.
      if ($c.Name -eq '' -or $i + 1 -ge $all.Count) { continue }
      $label = $all[$i + 1].Cached
      if ($label.ControlType -ne $types::Text -or
          $label.ClassName -notlike 'sr-only*' -or
          $label.Name -like 'Claude*') { continue }
      $said = MessageLetters $all[$i]
      if ($said -ne '') { $questions += @{ Element = $all[$i]; Letters = $said } }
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
      if ($env:BACK_TO_TOP_TRACE) {
        [Console]::Error.WriteLine("match at $i of $($all.Count): read=$($read.Length) after question $($questions.Count)")
      }
    }
  }
  if ($env:BACK_TO_TOP_TRACE) {
    [Console]::Error.WriteLine("questions=$($questions.Count) items=$($all.Count)")
  }

  # Nothing to go to: no question, and no answer found to stand in for one.
  if ($questions.Count -eq 0 -and $start -eq $null) { return $null }
  @{ Scroller = $scroller; Questions = $questions; Asked = $asked; Start = $start }
}

# The window lays its structure out for the accessibility API only once
# something has asked for it, so the first look can come back empty.
$answerLetters = Clean $Answer
$parts = $null
foreach ($try in 1..5) {
  $parts = Find-Parts $answerLetters
  if ($parts -ne $null) { break }
  Start-Sleep -Milliseconds 400
}
if ($parts -eq $null) {
  'no question, and no such answer, found in the Claude window'; exit 1
}

$scroller = $parts.Scroller
$questions = $parts.Questions
# The question the answer replies to; else, the answer found with none before
# it, that answer's own start; else a question by its opening, or the last.
$target = $parts.Asked
$kind = 'question before the answer'

if ($target -eq $null -and $parts.Start -ne $null) {
  $target = $parts.Start
  $kind = 'start of the answer'
}

if ($target -eq $null) {
  $target = $questions[$questions.Count - 1].Element
  $kind = 'last question'
  $wanted = Clean $Head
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

if ($DryRun) { "would go to: $kind"; exit 0 }

$sp = $null
if (-not $scroller.TryGetCurrentPattern(
    [System.Windows.Automation.ScrollPattern]::Pattern, [ref]$sp)) {
  'the conversation does not scroll'; exit 1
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
  if ($box.IsEmpty -or $rect.IsEmpty) { "the $kind is not laid out"; exit 1 }

  $view = [double]$sp.Current.VerticalViewSize
  if ($view -le 0 -or $view -ge 100) { break }
  $max = [double]($box.Height * 100 / $view - $box.Height)
  if ($max -le 0) { break }
  $off = [double]($rect.Top - $box.Top - $Margin)
  $now = [double]$sp.Current.VerticalScrollPercent
  if ($env:BACK_TO_TOP_TRACE) {
    "pass $pass off=$([int]$off) range=$([int]$max) percent=$now"
  }
  # In place, to within a couple of pixels.
  if ([Math]::Abs($off) -le 2) { break }

  $percent = $now + $off * 100 / $max
  $percent = [Math]::Max([double]0, [Math]::Min([double]100, $percent))
  # At an end of the conversation: the view can go no nearer.
  if ([Math]::Abs($percent - $now) * $max / 100 -lt 1) { break }
  $sp.SetScrollPercent(-1, $percent)
  Start-Sleep -Milliseconds $Settle
}

'ok'
exit 0
