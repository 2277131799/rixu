param(
    [Parameter(Mandatory = $true)][int]$Port,
    [Parameter(Mandatory = $true)][string]$WidgetKey,
    [Parameter(Mandatory = $true)][int]$ServiceProcess
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$address = "http://127.0.0.1:$Port/api/focus/desktop"
$headers = @{ 'X-Desk-Widget' = $WidgetKey }
$script:current = $null
$script:stateKey = ''
$script:dragFrom = $null
$script:misses = 0

$form = [Windows.Forms.Form]::new()
$form.Text = '日序番茄钟'
$form.AccessibleName = '日序番茄钟'
$form.FormBorderStyle = 'None'
$form.TopMost = $true
$form.ShowInTaskbar = $false
$form.AutoScaleMode = 'Dpi'
$form.Font = [Drawing.Font]::new('Microsoft YaHei', 12)
$form.ForeColor = [Drawing.Color]::Black
$form.BackColor = [Drawing.Color]::FromArgb(234, 246, 255)
$form.StartPosition = 'Manual'
$form.ClientSize = [Drawing.Size]::new(326, 126)
$area = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form.Location = [Drawing.Point]::new($area.Right - $form.Width - 28, $area.Top + 28)

function New-Label([string]$text, [int]$x, [int]$y, [int]$width, [int]$height) {
    $label = [Windows.Forms.Label]::new()
    $label.Text = $text
    $label.SetBounds($x, $y, $width, $height)
    $label.AutoEllipsis = $true
    $form.Controls.Add($label)
    $label
}
$header = New-Label '日序 · 番茄钟' 14 10 298 24
$header.Cursor = [Windows.Forms.Cursors]::SizeAll
$title = New-Label '' 14 72 298 24
$status = New-Label '' 14 99 298 24
$status.ForeColor = [Drawing.Color]::Black
$clock = New-Label '' 14 35 298 36
$clock.Font = [Drawing.Font]::new('Microsoft YaHei', 21, [Drawing.FontStyle]::Bold)
foreach ($label in @($header, $clock, $title, $status)) {
    $label.Add_MouseDown({
        param($sender, $event)
        if ($event.Button -eq [Windows.Forms.MouseButtons]::Left) {
            $script:dragFrom = [Windows.Forms.Cursor]::Position
            $script:windowFrom = $form.Location
            $sender.Capture = $true
        }
    })
    $label.Add_MouseMove({
        if ($null -eq $script:dragFrom) { return }
        $cursor = [Windows.Forms.Cursor]::Position
        $form.Location = [Drawing.Point]::new(
            ($script:windowFrom.X + $cursor.X - $script:dragFrom.X),
            ($script:windowFrom.Y + $cursor.Y - $script:dragFrom.Y))
    })
    $label.Add_MouseUp({
        param($sender, $event)
        $script:dragFrom = $null
        $sender.Capture = $false
    })
}

function New-Action([string]$text, [string]$action, [int]$x) {
    $button = [Windows.Forms.Button]::new()
    $button.Text = $text
    $button.Tag = $action
    $button.SetBounds($x, 130, 92, 34)
    $button.FlatStyle = 'Flat'
    $button.BackColor = [Drawing.Color]::White
    $button.ForeColor = [Drawing.Color]::Black
    $button.FlatAppearance.BorderColor = [Drawing.Color]::FromArgb(167, 201, 232)
    $button.UseVisualStyleBackColor = $false
    $button.Add_Click({
        param($sender, $event)
        $timer = $script:current
        if ($null -eq $timer -or $timer.status -ne 'choice') { return }
        $command = @{ action = $sender.Tag; args = @{ session = $timer.id; round = $timer.round; phase = $timer.phase } }
        try {
            Invoke-RestMethod -Uri $address -Headers $headers -Method Post -TimeoutSec 2 -ContentType 'application/json' -Body ($command | ConvertTo-Json -Compress) | Out-Null
            Update-Window
        } catch {
            $status.Text = '操作未保存，正在同步状态'
        }
    })
    $form.Controls.Add($button)
    $button
}
$rest = New-Action '休息' 'rest' 14
$next = New-Action '继续' 'next' 117
$end = New-Action '结束' 'end' 220

function Update-Window {
    try {
        $result = Invoke-RestMethod -Uri $address -Headers $headers -TimeoutSec 1
        $script:misses = 0
    } catch {
        $script:misses++
        if ($script:misses -ge 6 -or -not (Get-Process -Id $ServiceProcess -ErrorAction SilentlyContinue)) {
            [Windows.Forms.Application]::ExitThread()
        }
        return
    }
    $timer = $result.timer
    $script:current = $timer
    if ($null -eq $timer) {
        $script:stateKey = ''
        $form.Hide()
        return
    }

    $key = "$($timer.id)/$($timer.round)/$($timer.phase)/$($timer.status)"
    $choice = $timer.status -eq 'choice'
    if ($key -ne $script:stateKey) {
        $script:stateKey = $key
        $title.Text = $timer.task
        $header.Text = if ($choice) { '日序 · 请选择下一步' } else { '日序 · 番茄钟' }
        $rest.Visible = $next.Visible = $end.Visible = $choice
        $rest.Enabled = $choice -and $timer.phase -eq 'focus' -and $timer.rest -gt 0
        $rest.Text = if ($rest.Enabled) { "休息 $($timer.rest)分" } else { '休息' }
        $next.Enabled = $choice -and $timer.round -lt $timer.rounds
        $form.ClientSize = [Drawing.Size]::new(326, $(if ($choice) { 179 } else { 126 }))
        $screen = [Windows.Forms.Screen]::FromControl($form).WorkingArea
        $form.Left = [Math]::Max($screen.Left, [Math]::Min($form.Left, $screen.Right - $form.Width))
        $form.Top = [Math]::Max($screen.Top, [Math]::Min($form.Top, $screen.Bottom - $form.Height))
        if (-not $form.Visible) { $form.Show() }
        $form.Text = if ($choice) { '日序番茄钟 · 请选择下一步' } else { '日序番茄钟' }
        if ($choice) { $form.BringToFront() }
    }
    $phase = if ($timer.phase -eq 'focus') { '专注' } else { '休息' }
    if ($choice) {
        $clock.Text = "${phase}结束"
        $status.Text = "第 $($timer.round) / $($timer.rounds) 轮"
        if ($timer.round -eq $timer.rounds) { $status.Text += ' · 已完成设定轮数' }
    } else {
        $ms = if ($timer.status -eq 'paused') { $timer.remaining } else { $timer.endsAt - $result.now }
        $seconds = [Math]::Max(0, [Math]::Ceiling($ms / 1000))
        $clock.Text = '{0:00}:{1:00}' -f [Math]::Floor($seconds / 60), ($seconds % 60)
        $status.Text = "$phase · 第 $($timer.round) / $($timer.rounds) 轮"
        if ($timer.status -eq 'paused') { $status.Text += ' · 已暂停' }
    }
}

$poll = [Windows.Forms.Timer]::new()
$poll.Interval = 500
$poll.Add_Tick({ Update-Window })
$poll.Start()
try {
    Update-Window
    [Windows.Forms.Application]::Run()
} finally {
    $poll.Dispose()
    $form.Dispose()
}
