$ErrorActionPreference = "Stop"

Set-Location (Split-Path $PSScriptRoot -Parent)

$results = [System.Collections.Generic.List[string]]::new()

function Add-Pass($message) {
    Write-Host "PASS: $message" -ForegroundColor Green
    $results.Add("PASS: $message")
}

function Add-Fail($message) {
    Write-Host "FAIL: $message" -ForegroundColor Red
    $results.Add("FAIL: $message")
}

Write-Host "`n========== EDUSPHERE VERIFICATION ==========" -ForegroundColor Cyan

# 1. DOCKER CONTAINERS
Write-Host "`n--- Docker services ---" -ForegroundColor Cyan

$services = @("web", "api", "analytics", "postgres", "redis")

foreach ($service in $services) {
    $container = docker compose --profile fullstack ps --status running --services

    if ($container -contains $service) {
        Add-Pass "Docker service: $service"
    }
    else {
        Add-Fail "Docker service not running: $service"
    }
}

# 2. HTTP CHECKS
Write-Host "`n--- HTTP endpoints ---" -ForegroundColor Cyan

$httpChecks = @(
    @{ Name = "Frontend"; Url = "http://127.0.0.1:3101/" },
    @{ Name = "Admin page"; Url = "http://127.0.0.1:3101/admin" },
    @{ Name = "Instructor page"; Url = "http://127.0.0.1:3101/instructor" },
    @{ Name = "API health"; Url = "http://127.0.0.1:4101/health" },
    @{ Name = "Analytics health"; Url = "http://127.0.0.1:18000/health" },
    @{ Name = "Public courses"; Url = "http://127.0.0.1:4101/api/v1/courses" }
)

foreach ($check in $httpChecks) {
    try {
        $response = Invoke-WebRequest `
            -Uri $check.Url `
            -UseBasicParsing `
            -TimeoutSec 20

        if ($response.StatusCode -eq 200) {
            Add-Pass "$($check.Name): HTTP 200"
        }
        else {
            Add-Fail "$($check.Name): HTTP $($response.StatusCode)"
        }
    }
    catch {
        Add-Fail "$($check.Name): $($_.Exception.Message)"
    }
}

# 3. ADMIN AUTHORIZATION
Write-Host "`n--- Admin authorization ---" -ForegroundColor Cyan

$adminEndpoints = @(
    "/api/v1/admin/overview",
    "/api/v1/admin/users",
    "/api/v1/admin/courses"
)

foreach ($endpoint in $adminEndpoints) {
    try {
        $response = Invoke-WebRequest `
            -Uri "http://127.0.0.1:4101$endpoint" `
            -UseBasicParsing `
            -TimeoutSec 15

        Add-Fail "Anonymous admin request unexpectedly returned HTTP $($response.StatusCode): $endpoint"
    }
    catch {
        $status = [int]$_.Exception.Response.StatusCode

        if ($status -eq 401) {
            Add-Pass "Anonymous access rejected: $endpoint"
        }
        else {
            Add-Fail "Unexpected HTTP ${status}: $endpoint"
        }
    }
}

# 4. API TEST SUITE
Write-Host "`n--- API tests ---" -ForegroundColor Cyan

docker compose exec -T api npm test --workspace @edusphere/api
if ($LASTEXITCODE -eq 0) {
    Add-Pass "API test suite"
}
else {
    Add-Fail "API test suite"
}

# 5. ANALYTICS TEST SUITE
Write-Host "`n--- Analytics tests ---" -ForegroundColor Cyan

docker compose exec -T analytics python -m pytest -q
if ($LASTEXITCODE -eq 0) {
    Add-Pass "Analytics test suite"
}
else {
    Add-Fail "Analytics test suite"
}

# 6. DOCUMENTATION
Write-Host "`n--- Documentation ---" -ForegroundColor Cyan

$requiredFiles = @(
    "README.md",
    "docs/architecture.md",
    "docs/openapi.yaml",
    "postman/EduSphere.postman_collection.json",
    ".github/workflows/ci.yml"
)

foreach ($file in $requiredFiles) {
    if (Test-Path $file) {
        Add-Pass "File exists: $file"
    }
    else {
        Add-Fail "Missing file: $file"
    }
}

# Validate Postman JSON
try {
    Get-Content .\postman\EduSphere.postman_collection.json -Raw |
        ConvertFrom-Json -ErrorAction Stop | Out-Null

    Add-Pass "Postman collection JSON"
}
catch {
    Add-Fail "Postman collection JSON invalid"
}

# 7. FINAL REPORT
Write-Host "`n========== VERIFICATION RESULTS ==========" -ForegroundColor Cyan

$results | ForEach-Object { Write-Host $_ }

$passCount = @($results | Where-Object { $_.StartsWith("PASS:") }).Count
$failCount = @($results | Where-Object { $_.StartsWith("FAIL:") }).Count

Write-Host "`nPassed: $passCount" -ForegroundColor Green
Write-Host "Failed: $failCount" -ForegroundColor $(if ($failCount -eq 0) { "Green" } else { "Red" })

New-Item -ItemType Directory -Force .\artifacts\verification | Out-Null

$results | Set-Content .\artifacts\verification\local-verification.txt
"Passed: $passCount`r`nFailed: $failCount" |
    Add-Content .\artifacts\verification\local-verification.txt

if ($failCount -gt 0) {
    throw "Verification completed with failures. See artifacts/verification/local-verification.txt"
}

Write-Host "`nALL VERIFICATION CHECKS PASSED" -ForegroundColor Green
