#!/bin/bash
# Mac entry point — hands off to the real installer inside devchat/.
cd "$(dirname "$0")/devchat" && bash install.sh
