import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import { WindowEntry, TITLEBAR_HEIGHT, MOTIF_HIDE_HINTS } from './types.js';

export class WindowManager {
    private _signals: Map<Meta.Window, WindowEntry> = new Map();
    private _restoreFrames: Map<
        Meta.Window,
        ReturnType<Meta.Window['get_frame_rect']>
    > = new Map();
    private _windowCreatedId: number | null = null;

    isWindowMaximized(win: Meta.Window): boolean {
        return this._restoreFrames.has(win) ||
            win.maximized_horizontally ||
            win.maximized_vertically;
    }

    hasMaximizedWindowInWorkspace(workspace: Meta.Workspace): boolean {
        return workspace.list_windows().some(
            win => !win.minimized && this.isWindowMaximized(win)
        );
    }

    restoreWindow(win: Meta.Window): void {
        const frame = this._restoreFrames.get(win);
        if (!frame) {
            win.unmaximize();
            return;
        }

        this._restoreFrames.delete(win);
        this._restoreWindow(win, frame);
    }

    enable(): void {
        this._windowCreatedId = global.display.connect(
            'window-created',
            (_display: Meta.Display, win: Meta.Window) => this._trackWindow(win)
        );

        global.get_window_actors().forEach((actor: Meta.WindowActor) => {
            if (actor.meta_window) {
                this._trackWindow(actor.meta_window);
            }
        });
    }

    disable(): void {
        if (this._windowCreatedId !== null) {
            global.display.disconnect(this._windowCreatedId);
            this._windowCreatedId = null;
        }

        for (const [win, entry] of this._signals.entries()) {
            if (entry.idleId !== null) {
                GLib.source_remove(entry.idleId);
            }
            entry.ids.forEach((id: number) => win.disconnect(id));
            this._restoreWindow(win);
        }
        this._signals.clear();
    }

    private _trackWindow(win: Meta.Window): void {
        if (win.window_type !== Meta.WindowType.NORMAL || this._signals.has(win)) {
            return;
        }

        const entry: WindowEntry = {
            ids: [],
            idleId: null,
        };

        const scheduleUpdate = (): void => {
            if (entry.idleId !== null) return;
            entry.idleId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                entry.idleId = null;
                this._updateWindow(win);
                return GLib.SOURCE_REMOVE;
            });
        };

        entry.ids = [
            win.connect('shown', scheduleUpdate),
            win.connect('notify::maximized-horizontally', scheduleUpdate),
            win.connect('notify::maximized-vertically', scheduleUpdate),
            win.connect('unmanaging', () => {
                if (entry.idleId !== null) {
                    GLib.source_remove(entry.idleId);
                    entry.idleId = null;
                }
                entry.ids.forEach((id: number) => win.disconnect(id));
                this._signals.delete(win);
                this._restoreFrames.delete(win);
            }),
        ];

        this._signals.set(win, entry);
        scheduleUpdate();
    }

    private _updateWindow(win: Meta.Window): void {
        const actor = win.get_compositor_private() as Meta.WindowActor | null;
        if (!actor) return;

        // X11 windows must not go through the CSD resize-and-clip path.
        if (win.get_client_type() === Meta.WindowClientType.X11) {
            const desc = win.get_description();
            const match = desc?.match(/0x[0-9a-fA-F]+/);
            if (match) {
                const display = GLib.getenv('DISPLAY');
                const displayArg = display ? `-display ${display}` : '';
                const cmd = `xprop ${displayArg} -id ${match[0]} -f _MOTIF_WM_HINTS 32c -set _MOTIF_WM_HINTS "${MOTIF_HIDE_HINTS}"`;
                GLib.spawn_command_line_async(cmd);
            }
            return;
        }

        // Handle Wayland / CSD windows when maximized
        const isMaximized = win.maximized_horizontally && win.maximized_vertically;
        if (!isMaximized) return;

        const workArea = win.get_work_area_current_monitor();

        win.unmaximize();
        const restoreFrame = win.get_frame_rect();
        this._restoreFrames.set(win, restoreFrame);
        win.move_resize_frame(
            true,
            workArea.x,
            workArea.y - TITLEBAR_HEIGHT,
            workArea.width,
            workArea.height + TITLEBAR_HEIGHT
        );

        // Apply clip on the next frame after Mutter updates frame/buffer rects
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            const currentActor = win.get_compositor_private() as Meta.WindowActor | null;
            if (!currentActor) return GLib.SOURCE_REMOVE;

            const frameRect = win.get_frame_rect();
            const bufferRect = win.get_buffer_rect();
            currentActor.set_clip(
                frameRect.x - bufferRect.x,
                (frameRect.y - bufferRect.y) + TITLEBAR_HEIGHT,
                workArea.width,
                workArea.height
            );
            return GLib.SOURCE_REMOVE;
        });
    }

    private _restoreWindow(
        win: Meta.Window,
        frame = this._restoreFrames.get(win)
    ): void {
        const actor = win.get_compositor_private() as Meta.WindowActor | null;
        if (actor) {
            actor.remove_clip();
        }
        if (frame) {
            win.move_resize_frame(
                true,
                frame.x,
                frame.y,
                frame.width,
                frame.height
            );
            this._restoreFrames.delete(win);
        }
    }
}
