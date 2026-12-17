#!/bin/bash
# 맥에서 성경필사 앱 열기: bash serve.sh  →  http://localhost:8790
cd "$(dirname "$0")"
( sleep 1; open "http://localhost:8790/" ) &
python3 -m http.server 8790 --bind 127.0.0.1
