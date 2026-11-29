$source = "C:\Users\Ilham Wahyudi\.gemini\antigravity\brain\d98ba35d-0860-4a50-9141-e4bf381049c3\.system_generated\logs\transcript.jsonl"
$dest = Join-Path $PSScriptRoot "raw_transcript.jsonl"

if (Test-Path $source) {
  Copy-Item -Path $source -Destination $dest -Force
  Write-Host "Copied verifiable Antigravity session transcript to $dest"
} else {
  Write-Warning "Transcript source not found at $source"
}
