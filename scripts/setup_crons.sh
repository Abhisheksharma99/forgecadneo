#!/bin/bash
# Sets up cron jobs for ForgeCadNeo marketing automation
# Run once with: bash setup_crons.sh
# Review installed crons with: crontab -l
# Remove ForgeCadNeo crons: crontab -l | grep -v 'ForgeCadNeo' | grep -v '=== Forge' | crontab -

SCRIPT_DIR="/Users/abhisheksharma/work/forgecadneo/scripts"
PYTHON_PATH=$(which python3)

echo "Setting up ForgeCadNeo marketing automation cron jobs..."
echo ""
echo "Script directory: ${SCRIPT_DIR}"
echo "Python path: ${PYTHON_PATH}"
echo ""

# Create a temporary crontab file
TEMP_CRON=$(mktemp)

# Preserve existing crontab entries
crontab -l 2>/dev/null > "$TEMP_CRON"

# Check if ForgeCadNeo crons already exist
if grep -q "ForgeCadNeo" "$TEMP_CRON" 2>/dev/null; then
    echo "WARNING: ForgeCadNeo cron jobs already exist."
    echo "Remove them first with:"
    echo "  crontab -l | grep -v 'ForgeCadNeo' | grep -v '=== Forge' | crontab -"
    echo ""
    echo "Then re-run this script."
    rm "$TEMP_CRON"
    exit 1
fi

# Add ForgeCadNeo cron jobs
cat >> "$TEMP_CRON" << CRONEOF

# === ForgeCadNeo Marketing Automation ===

# Reddit keyword monitor -- runs every 2 hours during business hours (8 AM - 8 PM)
# Checks target subreddits for relevant keywords and logs matches
0 8,10,12,14,16,18,20 * * * cd ${SCRIPT_DIR} && ${PYTHON_PATH} reddit_monitor.py >> ${SCRIPT_DIR}/cron.log 2>&1 # ForgeCadNeo

# Weekly metrics reminder -- every Sunday at 6 PM
# Reminds you to do your weekly metrics review
0 18 * * 0 echo "[ForgeCadNeo] WEEKLY REVIEW: Time to fill in your metrics spreadsheet for Week \$(date +\\%V)." >> ${SCRIPT_DIR}/cron.log 2>&1 # ForgeCadNeo

# Daily morning block reminder -- every weekday at 7:45 AM
# Reminds you to start your 30-min Reddit + LinkedIn engagement block
45 7 * * 1-5 echo "[ForgeCadNeo] MORNING BLOCK: Start your 30-min Reddit + LinkedIn engagement." >> ${SCRIPT_DIR}/cron.log 2>&1 # ForgeCadNeo

# Directory status check -- every Monday at 9 AM
# Checks that all directory submissions are still live
0 9 * * 1 cd ${SCRIPT_DIR} && bash check_directories.sh >> ${SCRIPT_DIR}/cron.log 2>&1 # ForgeCadNeo

# === End ForgeCadNeo Marketing Automation ===
CRONEOF

# Install the new crontab
crontab "$TEMP_CRON"
rm "$TEMP_CRON"

echo "Cron jobs installed successfully."
echo ""
echo "Installed ForgeCadNeo cron jobs:"
echo "--------------------------------------"
crontab -l | grep "ForgeCadNeo"
echo "--------------------------------------"
echo ""
echo "Log file location: ${SCRIPT_DIR}/cron.log"
echo ""
echo "Useful commands:"
echo "  View all crons:    crontab -l"
echo "  View logs:         tail -f ${SCRIPT_DIR}/cron.log"
echo "  Remove all:        crontab -l | grep -v 'ForgeCadNeo' | grep -v '=== Forge' | crontab -"
