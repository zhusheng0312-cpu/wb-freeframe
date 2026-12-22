#!/bin/bash
# WorkBuddy FreeFrame launcher for macOS.
# Double-click this file in Finder (Terminal opens), or run: bash start-freeframe.command
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")" || exit 1
echo "Starting WorkBuddy FreeFrame (restart WorkBuddy with debugging port 9444)..."
echo "Keep this window open while using FreeFrame. Press Ctrl+C to stop the host."
echo
node launch.mjs --restart
echo
echo "Host ended. WorkBuddy stays running with the debugging port."
read -n 1 -s -r -p "Press any key to close..."
echo
