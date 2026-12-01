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
#   -Above   go to the nearest question that starts above what is in view,
#            whatever answer or question is named: asked again, it goes to the
#            one before that, and so on up the conversation
#   -Below   the same downward: go to the first question that starts below
#            where a jump puts one, and asked again, to the one after that
#
# Prints "ok" and exits 0 once the view moved; else a reason, and exits 1.
#
#   -Serve   stay, and jump each time one is asked for. Starting a PowerShell
#            and the accessibility API takes about a second, most of what one
#            jump costs; a script that stays has paid it once.
#   -Idle    seconds with nothing asked after which a staying script leaves
#   -Hotkey  keys that, pressed together while the Claude window is the one in
#            front, make a staying script jump as -Above does: one key and at
#            least one of ctrl, alt, shift and win, joined by "+"
#            ("ctrl+alt+home"); left out for none
#   -HotkeyDown  keys that make it jump as -Below does, written the same way
#
# A staying script makes a folder of its own, prints "ready <folder>", and
# from then on looks there for files named ask-<id>.txt of four lines: the
# answer's letters, the question's letters, the button's number, and "end".
# It jumps, removes the
# file, and prints "done <id> ok", or "done <id> <reason>".
#
# Of each set of keys it is given it speaks by the way they go, "up" for
# -Hotkey's and "down" for -HotkeyDown's: "hotkey up on <keys>" once it can
# read them, or "hotkey up off <reason>" where it cannot, and "hot up ok" or
# "hot up <reason>" after each jump the keys asked for. It holds keys only
# while the Claude window is in front, so in any other window they do what
# they always did; and with any to hold it stays past -Idle for as long as
# there is a Claude window to serve. Where another program holds the keys it
# prints "hotkey up busy <keys>", and goes on asking for them.
#
# It prints "changed" and leaves once this file itself has been written anew,
# so that what stays is never an earlier writing of it.
#
# Keys are changed while it stays by a file in its folder named keys-up.txt
# or keys-down.txt, of two lines: the keys, or nothing for none, and "end". It
# lets the old keys go, removes the file, and prints one of the lines above
# for the new ones, or "hotkey up none".
param(
  [string]$Answer = '',
  [string]$Head = '',
  [int]$Mark = 0,
  [int]$Margin = 16,
  [int]$Settle = 150,
  [switch]$DryRun,
  [switch]$Above,
  [switch]$Below,
  [switch]$Serve,
  [int]$Idle = 900,
  [string]$Hotkey = '',
  [string]$HotkeyDown = ''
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

# How the label of a command's row reads: the label's own words, a colon, and
# a slash right after it. The colon is of either width, a Chinese window
# writing the wide one; that one is named by its number, as this file holds
# plain characters only (Windows PowerShell reads it in the machine's own
# code page, and misreads any other).
$commandLabel = '^[^/]{0,30}[:' + [char]0xFF1A + ']\s*/\S'

# What a message says, as letters: the text right under it, less the label a
# screen reader hears first ("You said: ..."). A slash command's row has none.
#
# A command typed with something after it would have some: the window draws
# the command's name as a button and what follows it as text ("/top-key
# alt+1" is a button and " alt+1"). Such a row is no question, so where the
# label reads as a command ($command), a row that opens with a button is
# given no letters either.
function MessageLetters($message, [bool]$command = $false) {
  $letters = ''
  $child = $walker.GetFirstChild($message)
  while ($child -ne $null) {
    $c = $child.Current
    if ($command -and $letters -eq '' -and $c.ControlType -eq $types::Button -and
        $c.ClassName -notlike 'sr-only*') {
      return ''
    }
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
      # A command's label reads "You said: /name ...": a slash right after
      # the colon that ends the label's own words (see $commandLabel).
      $isCommand = [bool]([string]$label.Name -match $commandLabel)
      $said = MessageLetters $all[$i] $isCommand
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

# The conversation's rows as the window has drawn them, read in one call: the
# stretch drawn about the view, and every message's row.
#
# The window draws only the rows near the view, so a question further off is
# not there to be found until the view has come nearer. It also keeps a few
# rows drawn wherever the view is (the last thing the person sent is one),
# tens of thousands of pixels off with nothing drawn in between. So the
# stretch is the run of rows about the view with no gap wider than $gap in it:
# what lies in it has nothing undrawn between it and the view. HasRun says
# whether any row is drawn at the view at all, Top and Bottom where the run
# begins and ends on the screen.
#
# A message's row is a named group. The window names it with the message's
# number in the conversation ("Message 41"), which says what order two rows
# come in whatever the window has made of their places; -1 where it names
# none. Each row comes with that number, its top, whether it lies in the run,
# and an id that is the same the next time it is read.
#
# The rows are what the one group in the box that scrolls holds. Gives back
# nothing where that group is not to be had: the box is no longer the
# window's.
function Read-Rows($scroller, $box, [double]$gap = 400) {
  $kids = $null
  $cache = New-Object System.Windows.Automation.CacheRequest
  $cache.Add($auto::BoundingRectangleProperty)
  $cache.Add($auto::NameProperty)
  $cache.Add($auto::ControlTypeProperty)
  try {
    $holder = $walker.GetFirstChild($scroller)
    while ($holder -ne $null -and $holder.Current.ControlType -ne $types::Group) {
      $holder = $walker.GetNextSibling($holder)
    }
    if ($holder -eq $null) { return $null }
    $cache.Push()
    try {
      $kids = $holder.FindAll($tree::Children,
        [System.Windows.Automation.Condition]::TrueCondition)
    }
    finally { $cache.Pop() }
  }
  catch { return $null }

  # Each row's top and bottom, in their order; what a screen reader alone
  # is given (a couple of pixels tall, set anywhere) is left out.
  $tops = New-Object 'System.Collections.Generic.List[double]'
  $bottoms = New-Object 'System.Collections.Generic.List[double]'
  $rows = New-Object 'System.Collections.Generic.List[object]'
  foreach ($kid in $kids) {
    $c = $kid.Cached
    $rect = $c.BoundingRectangle
    if ($rect.IsEmpty -or $rect.Height -le 4) { continue }
    $tops.Add([double]$rect.Top)
    $bottoms.Add([double]$rect.Bottom)
    if ($c.ControlType -ne $types::Group -or [string]$c.Name -eq '') { continue }
    $number = -1
    if ($c.Name -match '(\d+)\D*$') { $number = [int]$Matches[1] }
    $rows.Add(@{
      Element = $kid; Number = $number; Top = [double]$rect.Top
      Id = ($kid.GetRuntimeId() -join '.'); InRun = $false
    })
  }
  $none = @{ HasRun = $false; Top = [double]0; Bottom = [double]0; Rows = $rows }
  if ($tops.Count -eq 0) { return $none }

  # The first row that reaches the view's top or lies past it.
  $at = $tops.Count - 1
  for ($i = 0; $i -lt $tops.Count; $i++) {
    if ($bottoms[$i] -ge $box.Top) { $at = $i; break }
  }
  # A row off beyond the view is no part of what is drawn at it.
  if ($tops[$at] -gt $box.Bottom + $gap -or $bottoms[$at] -lt $box.Top - $gap) {
    return $none
  }

  $first = $at
  while ($first -gt 0 -and $tops[$first] - $bottoms[$first - 1] -le $gap) { $first-- }
  $last = $at
  while ($last -lt $tops.Count - 1 -and $tops[$last + 1] - $bottoms[$last] -le $gap) { $last++ }

  # A row may end lower than the one after it: the lowest end counts.
  $top = $tops[$first]
  $bottom = $bottoms[$last]
  for ($i = $first; $i -lt $last; $i++) {
    if ($bottoms[$i] -gt $bottom) { $bottom = $bottoms[$i] }
  }
  foreach ($row in $rows) {
    $row.InRun = $row.Top -ge $top - 1 -and $row.Top -le $bottom + 1
  }
  @{ HasRun = $true; Top = $top; Bottom = $bottom; Rows = $rows }
}

# Whether a message's row is a question of the person's: it opens with a
# screen-reader label that is not Claude's, and says something in letters,
# as MessageLetters reads it (a command's row does not). What is under the
# row comes with the one call.
function Test-Question($row) {
  $cache = New-Object System.Windows.Automation.CacheRequest
  $cache.Add($auto::NameProperty)
  $cache.Add($auto::ClassNameProperty)
  $cache.Add($auto::ControlTypeProperty)
  $cache.Push()
  try {
    $kids = $row.FindAll($tree::Children,
      [System.Windows.Automation.Condition]::TrueCondition)
  }
  catch { return $false }
  finally { $cache.Pop() }
  if ($kids.Count -lt 2) { return $false }

  $label = $kids[0].Cached
  if ($label.ControlType -ne $types::Text -or
      $label.ClassName -notlike 'sr-only*' -or
      $label.Name -like 'Claude*') { return $false }
  $command = [bool]([string]$label.Name -match $commandLabel)

  for ($i = 1; $i -lt $kids.Count; $i++) {
    $c = $kids[$i].Cached
    if ($c.ClassName -like 'sr-only*') { continue }
    if ($command -and $c.ControlType -eq $types::Button) { return $false }
    if ($c.ControlType -eq $types::Text -and (Clean $c.Name) -ne '') { return $true }
  }
  $false
}

# Finds the question above the view, or the one below it, moving the view
# that way where the window has not drawn it yet. Gives back the box that
# scrolls and the question's row; or, where there is none, the reason.
#
# The line the two are told apart by is where a jump puts a question, $Margin
# under the view's top: above is the last question that starts over that
# line, below the first that starts under it. The question a jump has just
# put in place is within a couple of pixels of the line and so is neither,
# which is what lets each further press go one question further. (The last
# questions of a conversation cannot be brought that high, the view being at
# its end; a press going down then leaves the view there.)
#
# The window draws only the rows near the view, so the question wanted is
# often not among those it has drawn: a long answer, or a run of commands and
# what they printed, lies between. Then the view is moved that way and the
# rows read again, until a question comes up or the conversation ends. Each
# move goes as far as the rows already drawn reach and no further, so no
# stretch is passed over undrawn.
#
# Where the rows are is only good for the first look. Once the view has
# moved, rows drawn anew take their true heights and push the others about,
# so a question that was above the line when the keys were pressed may come
# up under it. From the first look on, then, a question is known by its row's
# number: the rows on and under the line at the first look give the number
# every question above has to be under (and those on and over it, the number
# every question below has to be over), and a row drawn later is held to that
# number, wherever it stands. Where the window gives a row no number, its
# place is gone by.
#
# Only the rows are read, never what is in them, but for the few that may be
# the question: reading the whole conversation takes five times as long, and
# the view would stand still that long between one move and the next.
function Find-Way([string]$way) {
  $kind = "question $way the view"
  $scroller = $script:scroller
  $target = $null
  $bound = $null
  # Each row's number at the last look, by its id: should the window number
  # the rows anew (it numbers those it has loaded, and loads earlier ones as
  # the view nears them), a row seen twice says by how much.
  $before = @{}
  # What each row turned out to be, by its id, so none is asked twice.
  $known = @{}
  $looking = [Diagnostics.Stopwatch]::StartNew()
  # How long nothing has been drawn past the view to move over.
  $idle = $null

  foreach ($look in 1..400) {
    # The box kept from the last jump, while it still holds the conversation:
    # the window makes another when the person opens another conversation.
    $drawn = $null
    $box = $null
    foreach ($try in 1..2) {
      if ($scroller -ne $null) {
        try {
          $box = $scroller.Current.BoundingRectangle
          if (-not $box.IsEmpty) { $drawn = Read-Rows $scroller $box }
        } catch {}
      }
      if ($drawn -ne $null) { break }
      $scroller = Find-Scroller
      $script:scroller = $scroller
      if ($scroller -eq $null) { break }
    }
    if ($drawn -eq $null) {
      if ($look -eq 1) { return 'no conversation found in the Claude window' }
      return 'the conversation was lost while looking'
    }
    $line = [double]($box.Top + $Margin)

    # The rows numbered anew since the last look: the bound goes with them.
    if ($bound -ne $null) {
      foreach ($row in $drawn.Rows) {
        if ($row.Number -ge 0 -and $before.ContainsKey($row.Id)) {
          $bound += $row.Number - $before[$row.Id]
          break
        }
      }
    }
    $before = @{}
    foreach ($row in $drawn.Rows) {
      if ($row.Number -ge 0) { $before[$row.Id] = $row.Number }
    }

    if ($look -eq 1) {
      # The numbered rows drawn about the view, each on one side of the line
      # or the other.
      $near = $null
      $far = $null
      foreach ($row in $drawn.Rows) {
        if (-not $row.InRun -or $row.Number -lt 0) { continue }
        $off = $row.Top - $line
        if ($way -eq 'above') {
          # On or under the line: the least of these is the bound. All over
          # it: one more than the greatest.
          if ($off -ge -2) {
            if ($near -eq $null -or $row.Number -lt $near) { $near = $row.Number }
          } elseif ($far -eq $null -or $row.Number + 1 -gt $far) {
            $far = $row.Number + 1
          }
        } else {
          if ($off -le 2) {
            if ($near -eq $null -or $row.Number -gt $near) { $near = $row.Number }
          } elseif ($far -eq $null -or $row.Number - 1 -lt $far) {
            $far = $row.Number - 1
          }
        }
      }
      if ($near -ne $null) { $bound = $near } else { $bound = $far }
    }

    # The nearest question that way among the rows drawn about the view:
    # going up they are gone through from the last, going down from the
    # first, and the first that is a question is the one.
    $count = $drawn.Rows.Count
    for ($n = 0; $n -lt $count; $n++) {
      if ($way -eq 'above') { $row = $drawn.Rows[$count - 1 - $n] }
      else { $row = $drawn.Rows[$n] }
      if (-not $row.InRun) { continue }
      if ($bound -ne $null -and $row.Number -ge 0) {
        if ($way -eq 'above') { $fits = $row.Number -lt $bound }
        else { $fits = $row.Number -gt $bound }
      } else {
        $off = $row.Top - $line
        if ($way -eq 'above') { $fits = $off -lt -2 } else { $fits = $off -gt 2 }
      }
      if (-not $fits) { continue }
      if (-not $known.ContainsKey($row.Id)) {
        $known[$row.Id] = Test-Question $row.Element
      }
      if ($known[$row.Id]) {
        $target = $row.Element
        break
      }
    }
    if ($target -ne $null) { break }
    # A dry run moves nothing, so it looks no further than what is drawn.
    if ($DryRun) { break }
    if ($looking.ElapsedMilliseconds -gt 10000) { break }

    $sp = $null
    if (-not $scroller.TryGetCurrentPattern(
        [System.Windows.Automation.ScrollPattern]::Pattern, [ref]$sp)) {
      return 'the conversation does not scroll'
    }
    $view = [double]$sp.Current.VerticalViewSize
    if ($view -le 0 -or $view -ge 100) { break }
    $max = [double]($box.Height * 100 / $view - $box.Height)
    if ($max -le 0) { break }
    $now = [double]$sp.Current.VerticalScrollPercent
    # How far what is drawn about the view reaches past it that way.
    $reach = [double]0
    if ($drawn.HasRun) {
      if ($way -eq 'above') { $reach = [double]($box.Top - $drawn.Top) }
      else { $reach = [double]($drawn.Bottom - $box.Bottom) }
    }
    Trace "look ${look} at $($looking.ElapsedMilliseconds)ms: rows=$count bound=$bound percent=$now reach=$([int]$reach)"

    $atEnd = ($way -eq 'above' -and $now -le 0.001) -or
      ($way -eq 'below' -and $now -ge 99.999)
    $step = [double]0
    if ($atEnd) {
      # The conversation ends here that way, and holds no further question.
      # Going up, the window may yet load earlier messages, so it is given
      # half a second to.
      if ($way -eq 'below') { break }
      if ($idle -eq $null) { $idle = [Diagnostics.Stopwatch]::StartNew() }
      if ($idle.ElapsedMilliseconds -gt 500) { break }
    } elseif ($reach -ge 8) {
      $idle = $null
      $step = $reach * 100 / $max
    } else {
      # Nothing is drawn past the view's edge, short of the end: the rows are
      # only late. Left so for a third of a second, the view is moved half
      # its height, to have them drawn.
      if ($idle -eq $null) { $idle = [Diagnostics.Stopwatch]::StartNew() }
      if ($idle.ElapsedMilliseconds -gt 350) {
        $idle = $null
        $step = ($box.Height / 2) * 100 / $max
      }
    }

    if ($step -gt 0) {
      if ($way -eq 'above') { $percent = [Math]::Max([double]0, $now - $step) }
      else { $percent = [Math]::Min([double]100, $now + $step) }
      try { $sp.SetScrollPercent(-1, $percent) }
      catch { return "the view could not be moved: $($_.Exception.Message)" }
    }
    # A moment for the window to draw what the move brought near; the next
    # look takes as long again, and comes back at once where nothing has.
    Start-Sleep -Milliseconds 25
  }

  if ($target -eq $null) { return "no $kind" }
  @{ Scroller = $scroller; Target = $target }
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
# With $way "above" or "below", the place is the nearest question that starts
# above the view, or the first that starts below where a jump puts one.
function Invoke-Jump([string]$answer, [string]$head, [int]$mark, [int]$tries,
    [string]$way = '') {
  if ($way -ne '') {
    # The question above the view, or below it: found by the rows alone.
    $found = Find-Way $way
    if ($found -is [string]) { return $found }
    $scroller = $found.Scroller
    $target = $found.Target
    $kind = "question $way the view"
  } else {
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
  $way = ''
  if ($Above) { $way = 'above' } elseif ($Below) { $way = 'below' }
  $result = Invoke-Jump $Answer $Head $Mark 5 $way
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

# The keys of -Hotkey as Windows takes them: the modifiers as one number and
# the key as its code. Gives back the reason instead where they cannot be
# read. A key with no modifier is refused: held, it could no longer be typed.
$modifierOf = @{ alt = 1; ctrl = 2; control = 2; shift = 4; win = 8 }
$keyOf = @{
  home = 0x24; end = 0x23; pageup = 0x21; pagedown = 0x22
  up = 0x26; down = 0x28; left = 0x25; right = 0x27
  space = 0x20; insert = 0x2D; delete = 0x2E
}
function Read-Hotkey([string]$keys) {
  $mods = 0
  $code = 0
  foreach ($word in $keys.ToLowerInvariant().Split('+')) {
    $one = $word.Trim()
    if ($modifierOf.ContainsKey($one)) {
      $mods = $mods -bor $modifierOf[$one]
    } elseif ($code -ne 0) {
      return "more than one key in '$keys'"
    } elseif ($keyOf.ContainsKey($one)) {
      $code = $keyOf[$one]
    } elseif ($one -match '^[a-z0-9]$') {
      $code = [int][char]$one.ToUpperInvariant()
    } elseif ($one -match '^f([1-9]|1[0-2])$') {
      $code = 0x6F + [int]$Matches[1]
    } else {
      return "no key is named '$one'"
    }
  }
  if ($code -eq 0) { return "no key in '$keys'" }
  if ($mods -eq 0) { return "no ctrl, alt, shift or win in '$keys'" }
  @{ Mods = $mods; Code = $code }
}

# What Windows is asked for the keys: to hold a set of them for this script
# under a number (0x4000: a key kept down counts once), to let a set go, which
# sets were pressed since last asked (each press waits as a message, 0x0312,
# that carries the set's number, for the thread that holds the keys; they come
# back as one number, a bit to a set), and which window is in front and whose
# it is.
function Add-Keys {
  Add-Type -Namespace BackToTop -Name Keys -MemberDefinition @'
[DllImport("user32.dll")]
static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
[DllImport("user32.dll")]
static extern bool UnregisterHotKey(IntPtr window, int id);
[StructLayout(LayoutKind.Sequential)]
struct Message {
  public IntPtr window; public uint kind; public IntPtr first; public IntPtr second;
  public uint time; public int x; public int y;
}
[DllImport("user32.dll")]
static extern bool PeekMessage(out Message message, IntPtr window, uint from, uint to, uint remove);
[DllImport("user32.dll")]
static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")]
static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);

public static bool Hold(int id, uint modifiers, uint key) {
  return RegisterHotKey(IntPtr.Zero, id, modifiers | 0x4000, key);
}
public static void Release(int id) { UnregisterHotKey(IntPtr.Zero, id); }
public static int Pressed() {
  Message message;
  int sets = 0;
  while (PeekMessage(out message, IntPtr.Zero, 0x0312, 0x0312, 1)) {
    sets |= 1 << (int)message.first;
  }
  return sets;
}
public static IntPtr Front() { return GetForegroundWindow(); }
public static int OwnerOf(IntPtr window) {
  uint process;
  GetWindowThreadProcessId(window, out process);
  return (int)process;
}
'@
}

# Whether the window in front is Claude's. Whose a window is, is looked up
# only when another window has come to the front.
$script:front = [IntPtr]::Zero
$script:frontIsClaude = $false
function Test-ClaudeInFront {
  $window = [BackToTop.Keys]::Front()
  if ($window -ne $script:front) {
    $script:front = $window
    $script:frontIsClaude = $false
    if ($window -ne [IntPtr]::Zero) {
      try {
        $owner = [System.Diagnostics.Process]::GetProcessById(
          [BackToTop.Keys]::OwnerOf($window))
        $script:frontIsClaude = $owner.ProcessName -eq 'Claude'
      } catch {}
    }
  }
  $script:frontIsClaude
}

# The two sets of keys, each with the word it is spoken of by, the number
# Windows knows it by, and the way its jump goes; then the keys as read, once
# there are keys to hold, and as they were named; whether they are held now;
# when they were last asked for and refused (another program holds them, or
# another conversation's script does), and whether that was said.
$sets = @(
  @{ Word = 'up'; Id = 1; Way = 'above'; Keys = $null; Name = ''
     Held = $false; Refused = $null; SaidBusy = $false },
  @{ Word = 'down'; Id = 2; Way = 'below'; Keys = $null; Name = ''
     Held = $false; Refused = $null; SaidBusy = $false }
)

# Whether there are keys to hold at all.
function Test-AnyKeys {
  foreach ($set in $sets) {
    if ($set.Keys -ne $null) { return $true }
  }
  $false
}

# Has a set take the keys named, '' for none, in place of any it had, and
# says what became of them. With Claude in front they are asked for at once,
# so that what is said is how they stand: held, or busy.
function Set-Keys($set, [string]$named) {
  $word = $set.Word
  if ($set.Held) {
    try { [BackToTop.Keys]::Release($set.Id) } catch {}
    $set.Held = $false
  }
  $set.Keys = $null
  $set.Name = $named
  $set.Refused = $null
  $set.SaidBusy = $false

  if ($named -eq '') {
    Say "hotkey $word none"
    return
  }
  $read = Read-Hotkey $named
  if ($read -is [string]) {
    Say "hotkey $word off $read"
    return
  }
  try {
    if (-not ('BackToTop.Keys' -as [type])) { Add-Keys }
    $set.Keys = $read
    if (Test-ClaudeInFront) {
      $set.Held = [BackToTop.Keys]::Hold($set.Id, $read.Mods, $read.Code)
      if (-not $set.Held) {
        $set.Refused = [Diagnostics.Stopwatch]::StartNew()
        $set.SaidBusy = $true
        Say "hotkey $word busy $named"
        return
      }
    }
    Say "hotkey $word on $named"
  } catch {
    $set.Keys = $null
    Say "hotkey $word off $($_.Exception.Message)"
  }
}

try {
  # One look now, before any jump is asked for: it has the window lay its
  # structure out, and finds the box that scrolls.
  try { [void](Find-Parts '' 0) } catch {}
  Say "ready $folder"

  # After "ready", so that reading the keys keeps no jump waiting.
  if ($Hotkey -ne '') { Set-Keys $sets[0] $Hotkey.Trim() }
  if ($HotkeyDown -ne '') { Set-Keys $sets[1] $HotkeyDown.Trim() }
  # Whether a Claude is still running, and when that was last looked into.
  $claudeLives = $true
  $looked = [Diagnostics.Stopwatch]::StartNew()
  # This file as it was when read, by when it was last written; when that
  # was last compared; and, once it is found written anew, how long since.
  $written = [IO.File]::GetLastWriteTimeUtc($PSCommandPath)
  $compared = [Diagnostics.Stopwatch]::StartNew()
  $rewritten = $null

  $asked = [Diagnostics.Stopwatch]::StartNew()
  # With keys to hold, the script stays past its idle time while there is a
  # Claude to serve: the keys ask at any moment, not only after a button.
  while ($asked.Elapsed.TotalSeconds -lt $Idle -or
      ((Test-AnyKeys) -and $claudeLives)) {
    # A script that stays goes on being the file it read at its start. Where
    # the file has been written anew (the plugin's folder is being worked on;
    # a reload of the plugin restarts nothing when its module is unchanged),
    # it says so and leaves, for one that has read the new file to be started
    # in its place. It waits until the file has been left alone a few
    # seconds, so that it is not read half written.
    if ($compared.ElapsedMilliseconds -ge 1000) {
      $compared.Restart()
      $now = $written
      try { $now = [IO.File]::GetLastWriteTimeUtc($PSCommandPath) } catch {}
      if ($now -ne $written) {
        $written = $now
        $rewritten = [Diagnostics.Stopwatch]::StartNew()
      } elseif ($rewritten -ne $null -and $rewritten.Elapsed.TotalSeconds -ge 3) {
        Say 'changed'
        break
      }
    }

    # A change of keys. A file still being written is read on a later round.
    foreach ($set in $sets) {
      $change = Join-Path $folder "keys-$($set.Word).txt"
      if (-not [IO.File]::Exists($change)) { continue }
      $lines = @()
      try { $lines = [IO.File]::ReadAllText($change, $utf8) -split "`n" } catch {}
      if ($lines.Count -ge 2 -and $lines[1].Trim() -eq 'end') {
        try { [IO.File]::Delete($change) } catch {}
        Set-Keys $set $lines[0].Trim()
        $asked.Restart()
      }
    }

    if (Test-AnyKeys) {
      # Keys are held only while Claude is in front, and let go when another
      # window is, so there they do what they always did.
      $inFront = Test-ClaudeInFront
      $anyHeld = $false
      foreach ($set in $sets) {
        if ($set.Keys -eq $null) { continue }
        if ($inFront -and -not $set.Held -and
            ($set.Refused -eq $null -or $set.Refused.ElapsedMilliseconds -ge 1000)) {
          $set.Held = [BackToTop.Keys]::Hold($set.Id, $set.Keys.Mods, $set.Keys.Code)
          if ($set.Held) {
            $set.Refused = $null
            # Said busy before: the keys have come free since.
            if ($set.SaidBusy) {
              Say "hotkey $($set.Word) on $($set.Name)"
              $set.SaidBusy = $false
            }
          } else {
            $set.Refused = [Diagnostics.Stopwatch]::StartNew()
            if (-not $set.SaidBusy) {
              Say "hotkey $($set.Word) busy $($set.Name)"
              $set.SaidBusy = $true
            }
          }
        } elseif (-not $inFront -and $set.Held) {
          [BackToTop.Keys]::Release($set.Id)
          $set.Held = $false
        }
        if ($set.Held) { $anyHeld = $true }
      }

      $pressed = 0
      if ($anyHeld) { $pressed = [BackToTop.Keys]::Pressed() }
      foreach ($set in $sets) {
        if (($pressed -band (1 -shl $set.Id)) -eq 0) { continue }
        $clock = [Diagnostics.Stopwatch]::StartNew()
        try { $result = Invoke-Jump '' '' 0 3 $set.Way }
        catch {
          $script:scroller = $null
          $result = "the jump failed: $($_.Exception.Message)"
        }
        Trace "hotkey $($set.Word) jump took $($clock.ElapsedMilliseconds) ms"
        Say "hot $($set.Word) $result"
        $asked.Restart()
      }
      # Keys pressed while a jump was under way are let go by. Kept, each
      # would start a jump of its own once this one had ended, and the view
      # went on moving after the person had stopped pressing.
      if ($pressed -ne 0) { [void][BackToTop.Keys]::Pressed() }

      if ($looked.Elapsed.TotalSeconds -ge 5) {
        $running = [System.Diagnostics.Process]::GetProcessesByName('Claude')
        $claudeLives = $running.Length -gt 0
        $looked.Restart()
      }
    }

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
  foreach ($set in $sets) {
    if ($set.Held) { try { [BackToTop.Keys]::Release($set.Id) } catch {} }
  }
  try { [IO.Directory]::Delete($folder, $true) } catch {}
}
exit 0
