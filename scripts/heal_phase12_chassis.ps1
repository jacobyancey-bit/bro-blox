# 1. Wire all phase12_vehicles builders idempotently
python .\scripts\wire_phase12_contracts.py

# 2. Syntax-check all builders + shared contract
$pyFiles = Get-ChildItem .\blender\scripts\phase12_vehicles\build_*.py, .\blender\scripts\_shared\phase12_contract.py, .\scripts\phase12_gate.py
python -m py_compile ($pyFiles.FullName)

# 3. Check every base_chassis_*.glb; force-rebuild only the ones that fail
$chassisGlbs = Get-ChildItem .\public\models\phase12_vehicles\base_chassis_*.glb
foreach ($glb in $chassisGlbs) {
    $aid = [System.IO.Path]::GetFileNameWithoutExtension($glb.Name)
    python .\scripts\phase12_gate.py --asset $aid --skip-loop
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Rebuilding non-compliant chassis: $aid" -ForegroundColor Yellow
        python .\scripts\run_catalog_batch.py `
            --manifest .\assets\catalog_manifest_phase12.json `
            --only $aid `
            --force
        python .\scripts\phase12_gate.py --asset $aid --skip-loop
    }
}
