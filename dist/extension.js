import GLib from 'gi://GLib';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import { WindowManager } from './windowManager.js';
export default class HideTitlebarExtension extends Extension {
    _indicator = null;
    _controls = null;
    _minimizeButton = null;
    _maximizeButton = null;
    _maximizeIcon = null;
    _closeButton = null;
    _focusedWindow = null;
    _focusedWindowIds = [];
    _windowManager = null;
    _trackedWindow = null;
    _windowSignalId = 0;
    _focusSignalId = 0;
    _controlUpdateIdleId = null;
    enable() {
        this._indicator = new PanelMenu.Button(0.0, this.metadata.name, true);
        this._controls = new St.BoxLayout({
            style_class: 'panel-status-menu-box',
            y_align: Clutter.ActorAlign.CENTER,
        });
        ;
        const [minimizeButton] = this._createControlButton('window-minimize-symbolic', 'Minimize');
        this._minimizeButton = minimizeButton;
        minimizeButton.connect('clicked', () => this._focusedWindow?.minimize());
        const [maximizeButton, maximizeIcon] = this._createControlButton('window-maximize-symbolic', 'Maximize');
        this._maximizeButton = maximizeButton;
        this._maximizeIcon = maximizeIcon;
        maximizeButton.connect('clicked', () => {
            const win = this._focusedWindow;
            if (!win)
                return;
            if (this._windowManager?.isWindowMaximized(win)) {
                this._windowManager.restoreWindow(win);
            }
            else if (win.maximized_horizontally || win.maximized_vertically) {
                win.unmaximize();
            }
            else {
                win.maximize();
            }
            this._updateControlState();
        });
        const [closeButton] = this._createControlButton('window-close-symbolic', 'Close');
        this._closeButton = closeButton;
        closeButton.connect('clicked', () => {
            this._focusedWindow?.['delete'](global.get_current_time());
        });
        this._controls.add_child(minimizeButton);
        this._controls.add_child(maximizeButton);
        this._controls.add_child(closeButton);
        this._indicator.add_child(this._controls);
        // Add to top bar: (role, indicator, position, box: 'left' | 'center' | 'right')
        Main.panel.addToStatusArea(this.uuid, this._indicator, 0, 'right');
        this._focusSignalId = global.display.connect('notify::focus-window', () => this._onFocusChanged());
        this._onFocusChanged();
        this._windowManager = new WindowManager();
        this._windowManager.enable();
    }
    disable() {
        if (this._focusSignalId !== 0) {
            global.display.disconnect(this._focusSignalId);
            this._focusSignalId = 0;
        }
        if (this._controlUpdateIdleId !== null) {
            GLib.source_remove(this._controlUpdateIdleId);
            this._controlUpdateIdleId = null;
        }
        this._disconnectFocusedWindow();
        this._focusedWindow = null;
        if (this._windowManager) {
            this._windowManager.disable();
            this._windowManager = null;
        }
        if (this._controls) {
            this._controls.destroy();
            this._controls = null;
        }
        this._minimizeButton = null;
        this._maximizeButton = null;
        this._maximizeIcon = null;
        this._closeButton = null;
    }
    _createControlButton(iconName, accessibleName) {
        const icon = new St.Icon({
            icon_name: iconName,
            style_class: 'system-status-icon',
        });
        const button = new St.Button({
            style_class: 'panel-button',
            can_focus: true,
            track_hover: true,
            child: icon,
        });
        button.accessible_name = accessibleName;
        return [button, icon];
    }
    _onFocusChanged() {
        this._disconnectFocusedWindow();
        this._focusedWindow = global.display.focus_window;
        if (this._focusedWindow) {
            this._focusedWindowIds = [
                this._focusedWindow.connect('notify::maximized-horizontally', () => this._scheduleControlStateUpdate()),
                this._focusedWindow.connect('notify::maximized-vertically', () => this._scheduleControlStateUpdate()),
            ];
        }
        this._updateControlState();
    }
    _updateControlState() {
        const win = this._focusedWindow;
        const maximized = Boolean(win && (this._windowManager?.isWindowMaximized(win) ??
            (win.maximized_horizontally || win.maximized_vertically)));
        if (this._minimizeButton) {
            this._minimizeButton.reactive = Boolean(win?.can_minimize());
            this._minimizeButton.can_focus = Boolean(win?.can_minimize());
        }
        if (this._maximizeButton) {
            this._maximizeButton.reactive = Boolean(win?.can_maximize());
            this._maximizeButton.can_focus = Boolean(win?.can_maximize());
        }
        if (this._closeButton) {
            this._closeButton.reactive = Boolean(win?.can_close());
            this._closeButton.can_focus = Boolean(win?.can_close());
        }
        if (this._maximizeIcon) {
            this._maximizeIcon.icon_name = maximized
                ? 'window-restore-symbolic'
                : 'window-maximize-symbolic';
        }
        if (this._maximizeButton) {
            this._maximizeButton.accessible_name = maximized ? 'Restore' : 'Maximize';
        }
    }
    _scheduleControlStateUpdate() {
        if (this._controlUpdateIdleId !== null)
            return;
        this._controlUpdateIdleId = GLib.idle_add(GLib.PRIORITY_LOW, () => {
            this._controlUpdateIdleId = null;
            this._updateControlState();
            return GLib.SOURCE_REMOVE;
        });
    }
    _disconnectFocusedWindow() {
        if (this._focusedWindow) {
            this._focusedWindowIds.forEach((id) => {
                this._focusedWindow?.disconnect(id);
            });
        }
        this._focusedWindowIds = [];
    }
}
