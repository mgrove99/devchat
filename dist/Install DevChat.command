#!/bin/bash
# Mac entry point - double-clickable. Opens in Terminal and hands off to the
# real installer inside devchat/. (.command files run; .sh may open in an editor.)
cd "$(dirname "$0")/devchat" && bash install.sh
