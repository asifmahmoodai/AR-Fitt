#!/usr/bin/env bash
set -eu

pc_ip=${1:?Pass the Windows Wi-Fi IP address}
phone_endpoint=${2:?Pass the Android Wireless debugging IP and port}
phone_ip=${phone_endpoint%:*}
adb="$HOME/.local/share/arfitt-flutter/android/platform-tools/adb"
tool_directory=$(cd -- "$(dirname -- "$0")" && pwd)

exec 9>"$HOME/.local/share/arfitt-flutter/local-android.lock"
flock -n 9 || exit 0

proxy_pid=
cleanup() {
  if [[ -n $proxy_pid ]]; then kill "$proxy_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 0' INT TERM

while true; do
  if [[ -z $proxy_pid ]] || ! kill -0 "$proxy_pid" 2>/dev/null; then
    python3 "$tool_directory/wsl_local_proxy.py" "$pc_ip" 9>&- &
    proxy_pid=$!
  fi

  device=
  while read -r serial state; do
    if [[ $serial == "$phone_ip":* && $state == device ]]; then
      device=$serial
      break
    fi
  done < <("$adb" devices 9>&-)
  if [[ -z $device ]]; then
    discovered=
    while read -r name service address; do
      if [[ $service == _adb-tls-connect.* && $address == "$phone_ip":* ]]; then
        discovered=$address
        break
      fi
    done < <("$adb" mdns services 9>&-)
    timeout 5 "$adb" connect "${discovered:-$phone_endpoint}" 9>&- >/dev/null 2>&1 || true
  else
    forwarded=$("$adb" -s "$device" reverse --list 9>&- 2>/dev/null || true)
    for port in 3000 3001; do
      if ! grep -q " tcp:$port tcp:$port$" <<< "$forwarded"; then
        "$adb" -s "$device" reverse "tcp:$port" "tcp:$port" 9>&- >/dev/null 2>&1 || true
      fi
    done
  fi
  sleep 5
done
