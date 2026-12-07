@echo off
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (
    python start_server.py %*
    goto :end
)
if exist "C:\Users\honor\AppData\Local\Programs\Python\Python310\python.exe" (
    "C:\Users\honor\AppData\Local\Programs\Python\Python310\python.exe" start_server.py %*
    goto :end
)
for /d %%D in (04_*) do start "" "%%D\index.html"
:end
pause
