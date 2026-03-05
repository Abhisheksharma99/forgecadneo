#!/bin/bash
# Directory Submission Status Checker for ForgeCadNeo
# Checks if your product directories are reachable and reminds you to submit.
# Run with: bash check_directories.sh

APP_NAME="ForgeCadNeo"

echo "============================================"
echo "ForgeCadNeo Directory Submission Status Check"
echo "Date: $(date '+%Y-%m-%d %H:%M:%S')"
echo "============================================"
echo ""

# List of directories: domain|name|category
declare -a DIRECTORIES=(
    "theresanaiforthat.com|There's An AI For That|AI Directory"
    "futuretools.io|Future Tools|AI Directory"
    "aitoolsdirectory.com|AI Tools Directory|AI Directory"
    "toolify.ai|Toolify|AI Directory"
    "topai.tools|TopAI Tools|AI Directory"
    "producthunt.com|Product Hunt|Launch Platform"
    "alternativeto.net|AlternativeTo|Software Directory"
    "capterra.com|Capterra|B2B Software"
    "g2.com|G2|B2B Reviews"
    "saashub.com|SaaSHub|SaaS Directory"
    "betalist.com|BetaList|Startup Directory"
    "launchingnext.com|Launching Next|Startup Directory"
    "startupbase.io|StartupBase|Startup Directory"
    "sideprojectors.com|SideProjectors|Side Projects"
    "dev.to|Dev.to|Technical Blog"
    "hashnode.com|Hashnode|Technical Blog"
    "indiehackers.com|Indie Hackers|Startup Community"
    "grabcad.com|GrabCAD|Engineering Community"
)

echo "Directory Submission Checklist:"
echo "-------------------------------"
echo ""

submitted_count=0
total_count=${#DIRECTORIES[@]}

for entry in "${DIRECTORIES[@]}"; do
    IFS='|' read -r domain name category <<< "$entry"
    # Check if the site is reachable (basic connectivity check)
    http_code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 5 "https://${domain}" 2>/dev/null)
    if [[ "$http_code" =~ ^(200|301|302|303|307|308)$ ]]; then
        status="REACHABLE"
        marker="[OK]"
    else
        status="CHECK (HTTP ${http_code})"
        marker="[??]"
    fi
    printf "  %s %-15s %-30s %s\n" "$marker" "[$category]" "$name" "https://${domain}"
done

echo ""
echo "-------------------------------"
echo ""
echo "Submission description template:"
echo "-------------------------------"
cat << 'TEMPLATE'

ForgeCadNeo converts 2D engineering drawings (scanned paper, PDFs,
photos) into manufacturing-grade STEP files. AI vision reads the
drawing and extracts dimensions. The OpenCASCADE kernel generates
deterministic, mathematically exact 3D geometry. No AI
hallucinations in the output. Free to try.

Category: AI, CAD, Engineering, Manufacturing
Tags: AI, CAD, STEP, Engineering, Drawing Conversion, Manufacturing, OpenCASCADE

TEMPLATE

echo "-------------------------------"
echo "Total directories to check: ${total_count}"
echo ""
echo "Next steps:"
echo "  1. Visit each directory above"
echo "  2. Search for '${APP_NAME}'"
echo "  3. If not listed, submit using the template above"
echo "  4. Track submission dates in your Google Sheet"
echo "============================================"
