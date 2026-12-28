import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import { WindowManager } from './windowManager.js';

export default class HideTitlebarExtension extends Extension {
    private _controls: St.BoxLayout | null = null;
    private _minimizeButton: St.Button | null = null;
    private _maximizeButton: St.Button | null = null;
    private _maximizeIcon: St.Icon | null = null;
    private _closeButton: St.Button | null = null;
    private _focusedWindow: Meta.Window | null = null;
    private _focusWindowId: number | null = null;
    private _focusedWindowIds: number[] = [];
    private _windowManager: WindowManager | null = null;

    enable(): void {
        this._controls = new St.BoxLayout({
            style_class: 'panel-status-menu-box',
        });

        const [minimizeButton] = this._createControlButton(
            'window-minimize-symbolic',
            'Minimize'
        );
        this._minimizeButton = minimizeButton;
        this._controls.add_child(minimizeButton);
        minimizeButton.connect('clicked', () => this._focusedWindow?.minimize());

        const [maximizeButton, maximizeIcon] = this._createControlButton(
            'window-maximize-symbolic',
            'Maximize'
        );
        this._maximizeButton = maximizeButton;
        this._maximizeIcon = maximizeIcon;
        this._controls.add_child(maximizeButton);
        maximizeButton.connect('clicked', () => {
            const win = this._focusedWindow;
            if (!win) return;

            if (win.maximized_horizontally || win.maximized_vertically) {
                win.unmaximize();
            } else {
                win.maximize();
            }
        });

        const [closeButton] = this._createControlButton(
            'window-close-symbolic',
            'Close'
        );
        this._closeButton = closeButton;
        this._controls.add_child(closeButton);
        closeButton.connect('clicked', () => {
            this._focusedWindow?.['delete'](global.get_current_time());
        });

        const activities = Main.panel.statusArea.activities;
        const leftBox = activities?.get_parent();
        if (!leftBox) {
            throw new Error('GNOME Shell Activities button is unavailable');
        }
        leftBox.insert_child_at_index(this._controls, 0);

        this._focusWindowId = global.display.connect(
            'notify::focus-window',
            () => this._updateFocusedWindow()
        );
        this._updateFocusedWindow();

        this._windowManager = new WindowManager();
        this._windowManager.enable();
    }

    disable(): void {
        if (this._focusWindowId !== null) {
            global.display.disconnect(this._focusWindowId);
            this._focusWindowId = null;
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

    private _createControlButton(iconName: string, accessibleName: string): [St.Button, St.Icon] {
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

    private _updateFocusedWindow(): void {
        this._disconnectFocusedWindow();
        this._focusedWindow = global.display.focus_window;

        if (this._focusedWindow) {
            this._focusedWindowIds = [
                this._focusedWindow.connect(
                    'notify::maximized-horizontally',
                    () => this._updateControlState()
                ),
                this._focusedWindow.connect(
                    'notify::maximized-vertically',
                    () => this._updateControlState()
                ),
            ];
        }

        this._updateControlState();
    }

    private _updateControlState(): void {
        const win = this._focusedWindow;
        const maximized = Boolean(
            win && (win.maximized_horizontally || win.maximized_vertically)
        );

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

    private _disconnectFocusedWindow(): void {
        if (this._focusedWindow) {
            this._focusedWindowIds.forEach((id: number) => {
                this._focusedWindow?.disconnect(id);
            });
        }
        this._focusedWindowIds = [];
    }
}
