@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   导购陪练 · 本地 TTS 服务
echo ============================================
if not exist ".venv\Scripts\python.exe" (
    echo [错误] 未找到虚拟环境，请先执行：
    echo    py -3.10 -m venv .venv
    echo    .venv\Scripts\python.exe -m pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
    pause
    exit /b 1
)
echo 试听台: http://127.0.0.1:9880/
echo 按 Ctrl+C 停止
echo ============================================
".venv\Scripts\python.exe" server.py
pause