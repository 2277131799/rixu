[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
$message = [Console]::In.ReadToEnd()

try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]::new()
    try {
        $voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.Gender -eq 'Female' -and $_.Language -in 'zh-CN', 'zh-TW' }
        $preferred = $voices | Where-Object DisplayName -match 'Yaoyao|瑶瑶' | Select-Object -First 1
        if (-not $preferred) { $preferred = $voices | Where-Object Language -eq 'zh-CN' | Select-Object -First 1 }
        if (-not $preferred) { $preferred = $voices | Select-Object -First 1 }
        if ($preferred) {
            $voice.Voice = $preferred
            $voice.Options.AudioPitch = 1.12
            $voice.Options.SpeakingRate = 0.96
            $operation = $voice.SynthesizeTextToStreamAsync($message)
            $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
                $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
            } | Select-Object -First 1
            $streamType = [Windows.Media.SpeechSynthesis.SpeechSynthesisStream, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]
            $task = $asTask.MakeGenericMethod($streamType).Invoke($null, @($operation))
            $speech = $task.GetAwaiter().GetResult()
            $stream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($speech)
            $player = [System.Media.SoundPlayer]::new($stream)
            try { $player.PlaySync() } finally { $player.Dispose(); $stream.Dispose() }
            return
        }
    } finally { $voice.Dispose() }
} catch { }

Add-Type -AssemblyName System.Speech
$voice = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
    $preferred = $voice.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Gender -eq 'Female' -and $_.VoiceInfo.Culture.Name -in 'zh-CN', 'zh-TW' } | Select-Object -First 1
    if (-not $preferred) { exit 2 }
    $voice.SelectVoice($preferred.VoiceInfo.Name)
    $language = $preferred.VoiceInfo.Culture.Name
    $escapedMessage = [Security.SecurityElement]::Escape($message)
    $voice.SpeakSsml("<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='$language'><prosody rate='-4%' pitch='+12%'>$escapedMessage</prosody></speak>")
} finally { $voice.Dispose() }
