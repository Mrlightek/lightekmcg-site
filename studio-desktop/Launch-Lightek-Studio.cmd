@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto check_python
py -3 -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>nul
if errorlevel 1 goto check_python
py -3 studio.py
set "studio_status=%errorlevel%"
goto done
:check_python
where python >nul 2>nul
if errorlevel 1 goto missing
python -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>nul
if errorlevel 1 goto missing
python studio.py
set "studio_status=%errorlevel%"
goto done
:missing
echo Install Python 3.9 or newer and add it to PATH, then reopen this launcher.
set "studio_status=1"
:done
if not "%studio_status%"=="0" pause
exit /b %studio_status%
