
## Start a nested GNOME session

Run this command to start a nested GNOME session:

```sh
dbus-run-session gnome-shell --devkit --wayland
```

## Start a Snap application in the nested session

Run this command to launch LibreOffice Writer:

```sh
DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$(id -u)/bus" libreoffice --writer
```
