@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install node-v24.23.0-x64.msi first.
  echo.
  pause
  exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODEVER=%%v
echo ==========================================
echo  trend-compass one-click deploy
echo  Node: %NODEVER%
echo ==========================================
echo.

if not exist "api\node_modules" (
  echo [setup] installing API dependencies...
  pushd api
  call npm install
  popd
)
if not exist "web\node_modules" (
  echo [setup] installing WEB dependencies...
  pushd web
  call npm install
  popd
)

echo [1/4] building web...
pushd web
call npm run build
if errorlevel 1 goto :buildfail
popd

echo [2/4] building api...
pushd api
call npm run build
if errorlevel 1 goto :buildfail
popd

echo [3/4] preparing admin token...
for /f "tokens=*" %%t in ('node scripts\ensure-token.mjs 2^>nul') do set ADMIN_TOKEN=%%t
echo   token: %ADMIN_TOKEN%
echo   Enter this token via the Access Token button on your phone.
echo.

echo [4/4] starting service on port 3001...
start "trend-compass API" /D "%~dp0api" cmd /k npm start

where cpolar >nul 2>nul
if errorlevel 1 (
  echo [note] cpolar CLI not on PATH.
  echo        Open your cpolar client and map local port 3001 manually.
) else (
  echo [tunnel] starting cpolar http 3001...
  start "cpolar tunnel" cmd /k cpolar http 3001
)

ping -n 6 127.0.0.1 >nul
start "" http://localhost:3001

echo.
echo ==========================================
echo  Local:  http://localhost:3001
echo  Remote: check cpolar client for the https URL
echo  Token:  %ADMIN_TOKEN%
echo ==========================================
echo Close the service window to stop.
echo.
pause
exit /b 0

:buildfail
echo [ERROR] build failed - see output above.
pause
exit /b 1
